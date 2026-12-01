import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import type { EntryDeps } from './jobs-summary-entry';

function fixture() {
  const events: string[] = [];
  const env: Record<string, string | undefined> = { NOTIFICATION_WEBHOOK_SECRET: 'mock-secret', JOBS_SUMMARY_EMAILS_ENABLED: 'true' };
  const readEnv = vi.fn((name: string) => { events.push(name); return env[name]; });
  const now = vi.fn(() => { events.push('now'); return new Date('2026-01-07T14:00:00Z'); });
  const enumerate = vi.fn(async (_set: { daily: boolean; weekly: boolean }): Promise<Array<{ recipient: string; frequency: 'daily' | 'weekly' }>> => { events.push('enumerate'); return []; });
  const invoke = vi.fn(async (_recipient: string, _frequency: 'daily' | 'weekly'): Promise<{ status: string }> => { events.push('invoke'); return { status: 'sent' }; });
  const deps: EntryDeps = { readEnv, now, enumerate, invoke, budgetMs: 1000 };
  const fetch = vi.fn(() => { throw new Error('Unexpected fetch'); });
  const source = readFileSync(resolve('supabase/functions/_shared/jobs-summary-entry.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  runInNewContext(compiled, { module, exports: module.exports, require: () => { throw new Error('Unexpected import'); }, fetch, Request, Response, TextEncoder, TextDecoder, Intl }, { filename: 'jobs-summary-entry.ts' });
  const imported = module.exports as { createJobsSummaryEntry(deps: EntryDeps): (req: Request) => Promise<Response> };
  const request = (body?: string, secret = 'mock-secret', method = 'POST') => new Request('https://example.test/', { method, headers: { 'x-internal-webhook-secret': secret }, ...(method === 'POST' && body !== undefined ? { body } : {}) });
  return { events, env, readEnv, now, enumerate, invoke, deps, fetch, imported, request };
}

describe('entry request gates', () => {
  it('does no work at module load or construction', () => {
    const f = fixture(); f.imported.createJobsSummaryEntry(f.deps);
    expect(f.readEnv).not.toHaveBeenCalled(); expect(f.now).not.toHaveBeenCalled(); expect(f.enumerate).not.toHaveBeenCalled(); expect(f.fetch).not.toHaveBeenCalled();
  });
  it('rejects non-POST before auth', async () => {
    const f = fixture(); const result = await f.imported.createJobsSummaryEntry(f.deps)(f.request(undefined, 'wrong', 'GET'));
    expect(await result.json()).toEqual({ noop: true, reason: 'method' }); expect(f.events).toEqual(['now']);
  });
  it.each(['wrong', 'missing_configuration'])('rejects authentication before subsequent work: %s', async variant => {
    const f = fixture(); if (variant === 'missing_configuration') f.env.NOTIFICATION_WEBHOOK_SECRET = undefined;
    const result = await f.imported.createJobsSummaryEntry(f.deps)(f.request('{invalid', 'wrong'));
    expect(await result.json()).toEqual({ noop: true, reason: 'auth' }); expect(f.events).toEqual(['now', 'NOTIFICATION_WEBHOOK_SECRET']); expect(f.enumerate).not.toHaveBeenCalled();
  });
  it.each(['x'.repeat(257), '{', 'null', '[]', '4', '"text"', 'true', '{"recipient":"x"}', '{"other":1}'])('rejects body %s', async body => {
    const f = fixture(); const result = await f.imported.createJobsSummaryEntry(f.deps)(f.request(body));
    expect(await result.json()).toEqual({ noop: true, reason: 'body' }); expect(f.enumerate).not.toHaveBeenCalled();
  });
  it.each([undefined, '  \n ', '{}'])('accepts empty body form %s', async body => {
    const f = fixture(); await f.imported.createJobsSummaryEntry(f.deps)(f.request(body)); expect(f.enumerate).toHaveBeenCalledTimes(1);
  });
  it.each([NaN, -1, Infinity])('rejects invalid budget %s before gates', async budget => {
    const f = fixture(); f.deps.budgetMs = budget; const result = await f.imported.createJobsSummaryEntry(f.deps)(f.request());
    expect(await result.json()).toEqual({ noop: true, reason: 'budget' }); expect(f.events).toEqual(['now', 'NOTIFICATION_WEBHOOK_SECRET']); expect(f.enumerate).not.toHaveBeenCalled(); expect(f.invoke).not.toHaveBeenCalled();
  });
  it.each([['false', 'true'], [undefined, 'false'], [undefined, undefined]])('stops at kill gates', async (global, jobs) => {
    const f = fixture(); f.env.NOTIFICATION_EMAILS_ENABLED = global; f.env.JOBS_SUMMARY_EMAILS_ENABLED = jobs;
    expect(await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).json()).toEqual({ noop: true, reason: 'gates' }); expect(f.enumerate).not.toHaveBeenCalled(); expect(f.invoke).not.toHaveBeenCalled();
  });
  it('reads gates on every request', async () => {
    const f = fixture(); const handler = f.imported.createJobsSummaryEntry(f.deps);
    await handler(f.request()); f.env.JOBS_SUMMARY_EMAILS_ENABLED = 'false'; await handler(f.request());
    expect(f.enumerate).toHaveBeenCalledTimes(1); expect(f.readEnv.mock.calls.filter(([name]) => name === 'JOBS_SUMMARY_EMAILS_ENABLED')).toHaveLength(2);
  });
});

describe('clock and enumeration', () => {
  it('stops outside 09 New York time', async () => {
    const f = fixture(); f.now.mockReturnValue(new Date('2026-01-07T15:00:00Z'));
    expect(await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).json()).toEqual({ noop: true, reason: 'clock' }); expect(f.enumerate).not.toHaveBeenCalled();
  });
  it.each([
    ['2026-01-07T14:00:00Z', false], ['2026-01-05T14:00:00Z', true],
    ['2026-07-08T13:00:00Z', false], ['2026-07-06T13:00:00Z', true],
  ])('uses New York time at %s', async (instant, weekly) => {
    const f = fixture(); f.now.mockReturnValue(new Date(instant)); await f.imported.createJobsSummaryEntry(f.deps)(f.request());
    expect(f.enumerate).toHaveBeenCalledWith({ daily: true, weekly });
  });
  it('stops if enumeration rejects', async () => {
    const f = fixture(); f.enumerate.mockRejectedValue(new Error('enumerate'));
    expect(await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).json()).toEqual({ noop: true, reason: 'enumeration_error' }); expect(f.invoke).not.toHaveBeenCalled();
  });
  it.each([{ recipient: 'a', frequency: 'weekly' }, { recipient: '', frequency: 'daily' }])('rejects invalid enumeration before invocation', async row => {
    const f = fixture(); f.enumerate.mockResolvedValue([row]);
    expect(await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).json()).toEqual({ noop: true, reason: 'invalid-enumeration' }); expect(f.invoke).not.toHaveBeenCalled();
  });
  it('deduplicates recipients and accepts both frequencies on Monday', async () => {
    const f = fixture(); f.now.mockReturnValue(new Date('2026-01-05T14:00:00Z'));
    f.enumerate.mockResolvedValue([{ recipient: 'a', frequency: 'daily' }, { recipient: 'a', frequency: 'weekly' }, { recipient: 'b', frequency: 'weekly' }]);
    const body = await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).json();
    expect(body.skippedDuplicates).toBe(1); expect(f.invoke.mock.calls).toEqual([['a', 'daily'], ['b', 'weekly']]);
  });
});

describe('sequential orchestration and budget', () => {
  it('awaits the first invocation before starting the second and keeps errors separate from failed status', async () => {
    const f = fixture(); f.enumerate.mockResolvedValue([{ recipient: 'a', frequency: 'daily' }, { recipient: 'b', frequency: 'daily' }]);
    let release!: () => void; let started!: () => void;
    const startedPromise = new Promise<void>(resolve => { started = resolve; });
    const first = new Promise<{ status: string }>((_, reject) => { release = () => reject(new Error('invoke')); });
    f.invoke.mockImplementationOnce(() => { started(); return first; }).mockResolvedValueOnce({ status: 'failed' });
    const pending = f.imported.createJobsSummaryEntry(f.deps)(f.request()); await startedPromise;
    expect(f.invoke).toHaveBeenCalledTimes(1); release();
    const body = await (await pending).json(); expect(f.invoke.mock.calls).toEqual([['a', 'daily'], ['b', 'daily']]);
    expect(body.statuses.failed).toBe(1); expect(body.invokeErrors).toBe(1);
  });
  it('counts time spent enumerating against the budget', async () => {
    const f = fixture(); const start = new Date('2026-01-07T14:00:00Z'); let current = start;
    f.now.mockImplementation(() => current); f.deps.budgetMs = 1000;
    f.enumerate.mockImplementation(async () => { current = new Date(start.getTime() + 1000); return [{ recipient: 'a', frequency: 'daily' }, { recipient: 'b', frequency: 'daily' }]; });
    const body = await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).json(); expect(body.notStarted).toBe(2); expect(f.invoke).not.toHaveBeenCalled();
  });
  it('stops after a settled first invocation when the budget expires', async () => {
    const f = fixture(); const start = new Date('2026-01-07T14:00:00Z'); let current = start;
    f.now.mockImplementation(() => current); f.deps.budgetMs = 1000; f.enumerate.mockResolvedValue([{ recipient: 'a', frequency: 'daily' }, { recipient: 'b', frequency: 'daily' }]);
    f.invoke.mockImplementation(async () => { current = new Date(start.getTime() + 1000); return { status: 'failed' }; });
    const body = await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).json(); expect(body.notStarted).toBe(1); expect(body.statuses.failed).toBe(1); expect(f.invoke).toHaveBeenCalledTimes(1);
  });
  it('does not serialize recipient identifiers and counts special status keys', async () => {
    const f = fixture(); f.enumerate.mockResolvedValue([{ recipient: 'private-a', frequency: 'daily' }, { recipient: 'private-b', frequency: 'daily' }]);
    f.invoke.mockResolvedValueOnce({ status: '__proto__' }).mockResolvedValueOnce({ status: 'constructor' });
    const raw = await (await f.imported.createJobsSummaryEntry(f.deps)(f.request())).text(); const body = JSON.parse(raw);
    expect(raw).not.toContain('private-a'); expect(raw).not.toContain('private-b'); expect(body.statuses['__proto__']).toBe(1); expect(body.statuses.constructor).toBe(1);
  });
});
