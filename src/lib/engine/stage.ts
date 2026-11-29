// The runner logs progress as "[ 25%] S3 researching matches"; the failure email reports the last stage seen.
export function parseStage(logLine: string): string | null {
  const m = logLine.match(/^\[\s*\d+%\]\s*(.*)$/);
  return m ? m[1] : null;
}
