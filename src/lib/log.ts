import { hideSecrets } from './secrets';
import { type Result, succeeded } from './types';

export function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export const size = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

export const time = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);

/** The log as text to share, oldest first, without passwords and tokens */
export function toText(results: Result[]): string {
  return hideSecrets(results)
    .map((r) => {
      const list = (headers: [string, string][]) => headers.map(([k, v]) => `  ${k}: ${v}`).join('\n');
      const parts = [
        `${succeeded(r) ? 'OK    ' : 'FAILED'}  ${new Date(r.at).toLocaleString()}  ${r.name}`,
        `${r.sent.method} ${r.sent.url}`,
        `Request headers:\n${list(r.sent.headers)}`,
      ];
      if (r.sent.body) parts.push(`Request body:\n${pretty(r.sent.body)}`);
      if (r.error) parts.push(`Error: ${r.error}`);
      if (r.answer) {
        const a = r.answer;
        parts.push(`Status: ${a.status} ${a.statusText}, ${time(a.ms)}, ${size(a.size)}`);
        parts.push(`Response headers:\n${list(a.headers)}`, `Response body:\n${a.binary ? '(not text)' : pretty(a.body) || '(empty)'}`);
      }
      return parts.join('\n\n');
    })
    .join(`\n\n${'='.repeat(80)}\n\n`);
}
