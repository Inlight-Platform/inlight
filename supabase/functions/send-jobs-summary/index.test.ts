import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

function fixture() {
  const enumerate = vi.fn().mockResolvedValue([]); const invoke = vi.fn().mockResolvedValue({ status: 'stopped' });
  const releaseRuns = vi.fn().mockResolvedValue(undefined); const orchestration = { enumerate, invoke, releaseRuns };
  const createJobsSummaryOrchestration = vi.fn(() => orchestration);
  const createSummaryDbClient = vi.fn(); const runSummary = vi.fn(); const resumeAuthorized = vi.fn();
  const env: Record<string, string | undefined> = {}; const readEnv = vi.fn((name: string) => env[name]);
  const entryHandler = vi.fn().mockResolvedValue(new Response('entry'));
  const createJobsSummaryEntry = vi.fn((_deps: { readEnv(name: string): string | undefined; enumerate(set: { daily: boolean; weekly: boolean }): Promise<unknown>; invoke(recipient: string, frequency: string): Promise<unknown> }) => entryHandler);
  const serve = vi.fn(); const fetch = vi.fn(() => { throw new Error('Unexpected fetch'); });
  const source = readFileSync(resolve('supabase/functions/send-jobs-summary/index.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  runInNewContext(compiled, {
    module, exports: module.exports, fetch, Response, Request, Date,
    Deno: { serve, env: { get: readEnv } }, crypto: { randomUUID: () => 'mock-id' },
    require: (name: string) => {
      if (name === '../_shared/jobs-summary-entry.ts') return { createJobsSummaryEntry };
      if (name === '../_shared/jobs-summary-orchestration.ts') return { createJobsSummaryOrchestration };
      if (name === '../_shared/jobs-summary-db-client.ts') return { createSummaryDbClient };
      if (name === '../_shared/jobs-summary-sender.ts') return { runSummary, resumeAuthorized };
      throw new Error('Unexpected import');
    },
  }, { filename: 'send-jobs-summary/index.ts' });
  const imported = module.exports as { handler(req: Request): Promise<Response> };
  return { imported, enumerate, invoke, releaseRuns, orchestration, createJobsSummaryOrchestration, createJobsSummaryEntry, createSummaryDbClient, runSummary, resumeAuthorized, entryHandler, env, readEnv, serve, fetch };
}

describe('Jobs summary endpoint wiring', () => {
  it('passes the same orchestration closures to the entry factory', async () => {
    const f = fixture(); const req = new Request('https://example.test/', { method: 'POST' });
    f.entryHandler.mockImplementation(async () => { const deps = f.createJobsSummaryEntry.mock.calls[0][0]; await deps.enumerate({ daily: true, weekly: false }); await deps.invoke('recipient', 'daily'); return new Response('entry'); });
    expect(f.serve).toHaveBeenCalledWith(f.imported.handler); await f.imported.handler(req);
    expect(f.enumerate).toHaveBeenCalledWith({ daily: true, weekly: false }); expect(f.invoke).toHaveBeenCalledWith('recipient', 'daily');
    expect(f.createJobsSummaryOrchestration).toHaveBeenCalledTimes(1); expect(f.releaseRuns).toHaveBeenCalledTimes(1);
    expect(f.createJobsSummaryOrchestration).toHaveBeenCalledWith(expect.objectContaining({ createDbClient: f.createSummaryDbClient, runSummary: f.runSummary, resumeAuthorized: f.resumeAuthorized }));
    expect(f.entryHandler).toHaveBeenCalledWith(req); expect(f.fetch).not.toHaveBeenCalled();
  });
  it('awaits exactly one release before returning the entry response', async () => {
    const f = fixture(); const expected = new Response('entry'); f.entryHandler.mockImplementation(async () => { await f.createJobsSummaryEntry.mock.calls[0][0].enumerate({ daily: true, weekly: false }); return expected; });
    let release!: () => void; f.releaseRuns.mockImplementation(() => new Promise<void>(resolve => { release = resolve; }));
    let settled = false; const pending = f.imported.handler(new Request('https://example.test/', { method: 'POST' })).then(value => { settled = true; return value; });
    await vi.waitFor(() => expect(f.releaseRuns).toHaveBeenCalledTimes(1)); expect(settled).toBe(false); expect(f.createJobsSummaryOrchestration).toHaveBeenCalledTimes(1); release(); expect(await pending).toBe(expected);
  });
  it('awaits release after a handler error without replacing that error', async () => {
    const f = fixture(); const original = new Error('entry'); f.entryHandler.mockImplementation(async () => { await f.createJobsSummaryEntry.mock.calls[0][0].enumerate({ daily: true, weekly: false }); throw original; });
    let release!: () => void; f.releaseRuns.mockImplementation(() => new Promise<void>((_resolve, reject) => { release = () => reject(new Error('release')); }));
    const pending = f.imported.handler(new Request('https://example.test/', { method: 'POST' }));
    const assertion = expect(pending).rejects.toBe(original);
    await vi.waitFor(() => expect(f.releaseRuns).toHaveBeenCalledTimes(1)); expect(f.createJobsSummaryOrchestration).toHaveBeenCalledTimes(1); release(); await assertion;
  });
  it('preserves an entry secret-failure response without enumerating or invoking', async () => {
    const f = fixture(); const rejected = new Response(JSON.stringify({ noop: true, reason: 'auth' }), { status: 401 }); f.entryHandler.mockResolvedValue(rejected);
    expect(await f.imported.handler(new Request('https://example.test/', { method: 'POST' }))).toBe(rejected);
    expect(f.enumerate).not.toHaveBeenCalled(); expect(f.invoke).not.toHaveBeenCalled(); expect(f.createJobsSummaryOrchestration).not.toHaveBeenCalled(); expect(f.createSummaryDbClient).not.toHaveBeenCalled(); expect(f.releaseRuns).not.toHaveBeenCalled();
  });
  it('releases once after an accepted empty page', async () => {
    const f = fixture(); f.entryHandler.mockImplementation(async () => { await f.createJobsSummaryEntry.mock.calls[0][0].enumerate({ daily: true, weekly: false }); return new Response('empty'); });
    await f.imported.handler(new Request('https://example.test/', { method: 'POST' }));
    expect(f.enumerate).toHaveBeenCalledTimes(1); expect(f.createJobsSummaryOrchestration).toHaveBeenCalledTimes(1); expect(f.releaseRuns).toHaveBeenCalledTimes(1);
  });
  it('passes environment reads through by name', async () => {
    const f = fixture(); await f.imported.handler(new Request('https://example.test/', { method: 'POST' }));
    const deps = f.createJobsSummaryEntry.mock.calls[0][0]; deps.readEnv('NOTIFICATION_WEBHOOK_SECRET');
    expect(f.readEnv).toHaveBeenCalledWith('NOTIFICATION_WEBHOOK_SECRET');
  });
});
