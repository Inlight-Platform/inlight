import type { Frequency } from './jobs-summary-sender.ts';

export interface EntryDeps {
  readEnv(name: string): string | undefined;
  now(): Date;
  enumerate(set: { daily: boolean; weekly: boolean }): Promise<Array<{ recipient: string; frequency: Frequency }>>;
  invoke(recipient: string, frequency: Frequency): Promise<{ status: string }>;
  budgetMs: number;
}

const response = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const noOp = (reason: string, status = 200): Response => response({ noop: true, reason }, status);

async function emptyBody(req: Request): Promise<boolean> {
  if (!req.body) return true;
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0; let text = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 256) { await reader.cancel(); return false; }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    if (text.trim() === '') return true;
    return text === '{}';
  } catch { return false; }
}

export function createJobsSummaryEntry(deps: EntryDeps): (req: Request) => Promise<Response> {
  return async req => {
    // Assumes now() is non-decreasing; a backwards clock can extend work, not fabricate a result.
    const start = deps.now().getTime();
    if (req.method !== 'POST') return noOp('method', 405);
    const expected = deps.readEnv('NOTIFICATION_WEBHOOK_SECRET');
    if (!expected || req.headers.get('x-internal-webhook-secret') !== expected) return noOp('auth', 401);
    if (!await emptyBody(req)) return noOp('body', 400);
    if (typeof deps.budgetMs !== 'number' || !Number.isFinite(deps.budgetMs) || deps.budgetMs < 0) return noOp('budget', 400);
    const global = deps.readEnv('NOTIFICATION_EMAILS_ENABLED');
    const jobs = deps.readEnv('JOBS_SUMMARY_EMAILS_ENABLED');
    if (global === 'false' || jobs !== 'true') return noOp('gates');
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23', weekday: 'long' }).formatToParts(deps.now());
    const hour = parts.find(part => part.type === 'hour')?.value;
    const weekday = parts.find(part => part.type === 'weekday')?.value;
    if (hour !== '09') return noOp('clock');
    const set = { daily: true, weekly: weekday === 'Monday' };
    let rows: Array<{ recipient: string; frequency: Frequency }>;
    try { rows = await deps.enumerate(set); } catch { return noOp('enumeration_error', 500); }
    if (!Array.isArray(rows) || !rows.every(row => typeof row === 'object' && row !== null && typeof row.recipient === 'string' && row.recipient.length > 0 && (row.frequency === 'daily' || (set.weekly && row.frequency === 'weekly')))) return noOp('invalid-enumeration', 400);
    const seen = new Set<string>();
    const unique = rows.filter(row => { if (seen.has(row.recipient)) return false; seen.add(row.recipient); return true; });
    const skippedDuplicates = rows.length - unique.length;
    const statuses = new Map<string, number>(); let invokeErrors = 0; let started = 0;
    for (const row of unique) {
      if (deps.now().getTime() - start >= deps.budgetMs) break;
      started++;
      try {
        const result = await deps.invoke(row.recipient, row.frequency);
        if (typeof result?.status !== 'string') { invokeErrors++; continue; }
        statuses.set(result.status, (statuses.get(result.status) ?? 0) + 1);
      } catch { invokeErrors++; }
    }
    return response({ statuses: Object.fromEntries(statuses), invokeErrors, notStarted: unique.length - started, skippedDuplicates });
  };
}
