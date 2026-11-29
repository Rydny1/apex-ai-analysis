// The one place the pipeline talks to Claude.
//   verdict       (after the ladder) -> BET or SKIP, stake, reasons. Top 10 matches only, max_tokens 600.
//   soft factors  FALLBACK ONLY: Gemini scores them inside the S3 research call; Claude is asked
//                 for a match only when every Gemini model failed for it.
// Structured output via forced tool use, validated with Zod. A bad reply is retried
// once, then the caller falls back to a labelled code default. Nothing here throws
// out of a run.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { config } from '../config';
import { APEX_RULES_BLOCK, buildSoftFactorsPrompt, buildVerdictPrompt } from './prompts';

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: config.anthropic.apiKey, timeout: 60_000, maxRetries: 2 });
  return client;
}

export interface LlmCost {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export const emptyLlmCost = (): LlmCost => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });

// Estimate only (the API does not return prices): Sonnet-class list prices, check the
// Anthropic pricing page before trusting the dollar figure.
const USD_PER_INPUT_TOKEN = 3 / 1_000_000;
const USD_PER_OUTPUT_TOKEN = 15 / 1_000_000;
const USD_PER_CACHE_READ_TOKEN = 0.3 / 1_000_000;
const USD_PER_CACHE_WRITE_TOKEN = 3.75 / 1_000_000;

export function estimateClaudeUsd(cost: LlmCost): number {
  return (
    cost.inputTokens * USD_PER_INPUT_TOKEN +
    cost.outputTokens * USD_PER_OUTPUT_TOKEN +
    cost.cacheReadTokens * USD_PER_CACHE_READ_TOKEN +
    cost.cacheWriteTokens * USD_PER_CACHE_WRITE_TOKEN
  );
}

// --- schemas ---------------------------------------------------------------------------

const statEnum = z.enum(['goals', 'corners', 'sot', 'cards', 'fouls']);
const factorEnum = z.enum(['motivation', 'injuries', 'morale', 'manager', 'fatigue', 'tactical']);

const factorScoreSchema = z.object({
  factor: factorEnum,
  score: z.number().int().min(-3).max(3),
  evidence: z.string().max(300),
  stats: z.array(statEnum).min(1),
});

export const softFactorsSchema = z.object({
  home: z.array(factorScoreSchema),
  away: z.array(factorScoreSchema),
  volatility: z.object({ score: z.number().int().min(0).max(3), evidence: z.string().max(300) }),
});

export const verdictSchema = z.object({
  line_index: z.number().int().min(0).max(2),
  verdict: z.enum(['BET', 'SKIP']),
  stake: z.number().min(0).max(3),
  reasons: z.array(z.string().max(300)).length(3),
  case_against: z.string().max(400),
  confidence: z.number().min(0).max(100),
  skip_reason: z.string().max(300).nullish(),
});

function toInputSchema(schema: z.ZodType): Anthropic.Tool['input_schema'] {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json as Anthropic.Tool['input_schema'];
}

// --- call helper ---------------------------------------------------------------------------

async function callTool<T>(userPrompt: string, toolName: string, schema: z.ZodType<T>, cost: LlmCost, maxTokens: number): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await getClient().messages.create({
        model: config.anthropic.model,
        max_tokens: maxTokens,
        system: [{ type: 'text', text: APEX_RULES_BLOCK, cache_control: { type: 'ephemeral' } }],
        // this model rejects forced tool_choice, so ask for the tool in the prompt and
        // let the zod parse + one retry catch a reply that skips it
        messages: [{ role: 'user', content: `${userPrompt}\n\nAnswer only by calling the ${toolName} tool. Do not write any other text.` }],
        tools: [{ name: toolName, description: `Return your answer through ${toolName}.`, input_schema: toInputSchema(schema) }],
        tool_choice: { type: 'auto' },
      });
      cost.inputTokens += response.usage.input_tokens;
      cost.outputTokens += response.usage.output_tokens;
      cost.cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
      cost.cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;

      const block = response.content.find((b) => b.type === 'tool_use');
      if (!block || block.type !== 'tool_use') throw new Error(`no ${toolName} tool call in reply`);
      return schema.parse(block.input);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(lastError instanceof Error ? lastError.message.slice(0, 300) : String(lastError));
}

export type SoftFactorsOutput = z.infer<typeof softFactorsSchema>;
export type VerdictOutput = z.infer<typeof verdictSchema>;

export function getSoftFactors(dataBlock: string, cost: LlmCost): Promise<SoftFactorsOutput> {
  return callTool(buildSoftFactorsPrompt(dataBlock), 'submit_soft_factors', softFactorsSchema, cost, 1200);
}

export function getVerdict(dataBlock: string, cost: LlmCost): Promise<VerdictOutput> {
  return callTool(buildVerdictPrompt(dataBlock), 'submit_verdict', verdictSchema, cost, 600);
}
