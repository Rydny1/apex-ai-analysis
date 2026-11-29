// Tavily search: the "find the pages" half of S3. APEX writes the queries, Gemini reads
// what comes back. Basic depth costs 1 credit per search (verified live 2026-11-29).
import { config } from '../config';

export interface TavilyPage {
  url: string;
  title: string;
  text: string; // raw page text when Tavily has it, else the snippet
}

export async function tavilySearch(query: string, opts: { news?: boolean; maxResults?: number } = {}): Promise<TavilyPage[]> {
  if (!config.tavily.apiKey) throw new Error('TAVILY_API_KEY is not set');
  const response = await fetch(`${config.tavily.baseUrl}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.tavily.apiKey}` },
    body: JSON.stringify({
      query,
      search_depth: 'basic',
      max_results: opts.maxResults ?? 3,
      include_raw_content: 'text',
      ...(opts.news ? { topic: 'news', days: 3 } : {}),
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    detail?: { error?: string } | string;
    results?: { url: string; title?: string; content?: string; raw_content?: string | null }[];
  };
  if (!response.ok) {
    const detail = typeof body.detail === 'string' ? body.detail : (body.detail?.error ?? 'request failed');
    throw new Error(`Tavily ${response.status}: ${detail}`.slice(0, 200));
  }
  return (body.results ?? []).map((r) => ({ url: r.url, title: r.title ?? '', text: (r.raw_content && r.raw_content.length > (r.content?.length ?? 0) ? r.raw_content : (r.content ?? '')).trim() }));
}
