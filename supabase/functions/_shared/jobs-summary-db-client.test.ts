import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

function fixture() {
  const env: Record<string, string | undefined> = { SUPABASE_URL: 'mock-url', SUPABASE_SERVICE_ROLE_KEY: 'mock-service' };
  const read = vi.fn((name: string) => env[name]);
  const calls: unknown[][] = [];
  let response: { data: unknown; error: unknown } = { data: { email_notifications: true, jobs_email_frequency: 'daily' }, error: null };
  const select = (table: string, columns: string) => {
    calls.push(['select', table, columns]);
    const query = {
      eq(column: string, value: unknown) { calls.push(['eq', column, value]); return query; },
      async maybeSingle() { calls.push(['maybeSingle']); return response; },
      async in(column: string, values: unknown[]) { calls.push(['in', column, values]); return response; },
    };
    return query;
  };
  const client = {
    rpc: vi.fn(async (fn: string, args: unknown) => { calls.push(['rpc', fn, args]); return response; }),
    from: vi.fn((table: string) => ({ select: (columns: string) => select(table, columns) })),
    auth: { admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: { email: 'auth@example.test' } }, error: null }) } },
  };
  const rendered = { to: 'rendered-to', from: 'rendered-from', subject: 'rendered-subject', html: 'rendered-html' };
  const renderJobsSummary = vi.fn().mockReturnValue(rendered);
  const provider = { send: vi.fn(), prepare: vi.fn() };
  const createSummaryProvider = vi.fn(() => provider);
  const createClient = vi.fn(() => client);
  const fetch = vi.fn(() => { throw new Error('Unexpected fetch'); });
  const load = (path: string, require: (name: string) => unknown) => {
    const source = readFileSync(resolve(path), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} };
    runInNewContext(compiled, { module, exports: module.exports, require, Deno: { env: { get: read } }, fetch, crypto: { randomUUID: () => 'mock-id' } }, { filename: path });
    return module.exports;
  };
  const db = load('supabase/functions/_shared/jobs-summary-db.ts', () => { throw new Error('Unexpected import'); });
  const guard = load('supabase/functions/_shared/jobs-summary-send-guard.ts', () => { throw new Error('Unexpected import'); });
  const imported = load('supabase/functions/_shared/jobs-summary-db-client.ts', name => {
    if (name === 'https://esm.sh/@supabase/supabase-js@2') return { createClient };
    if (name === './jobs-summary-db.ts') return db;
    if (name === './jobs-summary-send-guard.ts') return guard;
    if (name === './jobs-summary-render.ts') return { renderJobsSummary };
    if (name === './jobs-summary-provider.ts') return { createSummaryProvider };
    throw new Error('Unexpected import');
  }) as typeof import('./jobs-summary-db-client');
  return { env, read, calls, client, createClient, fetch, imported, rendered, renderJobsSummary, provider, setResponse: (value: typeof response) => { response = value; } };
}

describe('summary database client composition', () => {
  it('imports without reading configuration, constructing a client or querying', () => {
    const f = fixture(); expect(f.read).not.toHaveBeenCalled(); expect(f.createClient).not.toHaveBeenCalled();
    expect(f.client.from).not.toHaveBeenCalled(); expect(f.client.rpc).not.toHaveBeenCalled(); expect(f.fetch).not.toHaveBeenCalled();
    expect(Object.keys(f.imported).sort()).toEqual(['JobsSummaryRunRefusalError', 'createSummaryDbClient'].sort());
  });
  it('constructs the client only when invoked', () => {
    const f = fixture(); f.imported.createSummaryDbClient();
    expect(f.createClient).toHaveBeenCalledWith('mock-url', 'mock-service'); expect(f.client.from).not.toHaveBeenCalled(); expect(f.client.rpc).not.toHaveBeenCalled();
  });
  it.each([['SUPABASE_URL', undefined], ['SUPABASE_URL', ''], ['SUPABASE_SERVICE_ROLE_KEY', undefined], ['SUPABASE_SERVICE_ROLE_KEY', '']])('rejects missing or empty %s', (name, value) => {
    const f = fixture(); f.env[name] = value;
    expect(() => f.imported.createSummaryDbClient()).toThrow(`Missing ${name}`); expect(f.createClient).not.toHaveBeenCalled();
  });
  it('passes selection arguments and returned rows through the documented wrappers', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient();
    await adapter.gate.read('recipient');
    expect(f.calls).toEqual([['select', 'profiles', 'email_notifications,jobs_email_frequency'], ['eq', 'user_id', 'recipient'], ['maybeSingle']]);
    f.calls.length = 0; await adapter.db.loadDelivery('delivery');
    expect(f.calls).toEqual([['select', 'jobs_email_summary_delivery', '*'], ['eq', 'id', 'delivery'], ['maybeSingle']]);
    f.calls.length = 0; f.setResponse({ data: [], error: null }); await adapter.db.loadQueueRows(['a', 'b']);
    expect(f.calls).toEqual([['select', 'jobs_email_summary_queue', '*'], ['in', 'id', ['a', 'b']]]); expect(f.fetch).not.toHaveBeenCalled();
  });
  it('passes all four RPC names and arguments unchanged', async () => {
    const f = fixture(); const db = f.imported.createSummaryDbClient().db;
    await db.sweep('r'); await db.claim('r', 'daily', 'o'); await db.persist('r', 'd', 'o', 'to', 'from', 'subject', 'html', ['m']); await db.authorize('r', 'd', 'o');
    expect(f.calls).toEqual([
      ['rpc', 'sweep_jobs_email_summary', { p_recipient_id: 'r' }],
      ['rpc', 'claim_jobs_email_summary', { p_recipient_id: 'r', p_frequency: 'daily', p_owner_token: 'o' }],
      ['rpc', 'persist_jobs_email_summary', { p_recipient_id: 'r', p_delivery_id: 'd', p_owner_token: 'o', p_to_address: 'to', p_from_address: 'from', p_subject: 'subject', p_html: 'html', p_attestation: ['m'] }],
      ['rpc', 'authorize_jobs_email_summary', { p_recipient_id: 'r', p_delivery_id: 'd', p_owner_token: 'o' }],
    ]);
  });
  it('propagates database errors and missing profiles', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient();
    f.setResponse({ data: null, error: 'error' }); await expect(adapter.db.sweep('r')).rejects.toThrow(); await expect(adapter.gate.read('r')).rejects.toThrow();
    f.setResponse({ data: null, error: null }); await expect(adapter.gate.read('r')).rejects.toThrow();
  });
  it.each([
    ['false', 'true', false], [undefined, 'true', true], ['', 'true', true], ['TRUE', 'true', true], ['arbitrary', 'true', true],
    ['true', undefined, false], ['true', '', false], ['true', ' ', false], ['true', 'TRUE', false], ['true', ' true ', false],
    ['true', '1', false], ['true', 'yes', false], ['true', 'on', false], ['true', 'true', true], ['false', undefined, false],
  ])('maps both gate values exactly', async (global, jobs, expected) => {
    const f = fixture(); f.env.NOTIFICATION_EMAILS_ENABLED = global; f.env.JOBS_SUMMARY_EMAILS_ENABLED = jobs;
    const gate = await f.imported.createSummaryDbClient().gate.read('r'); expect(gate.globalEnabled).toBe(expected);
    expect(f.read).toHaveBeenCalledWith('NOTIFICATION_EMAILS_ENABLED'); expect(f.read).toHaveBeenCalledWith('JOBS_SUMMARY_EMAILS_ENABLED');
  });
  it('reads both gate settings again on consecutive calls', async () => {
    const f = fixture(); const gate = f.imported.createSummaryDbClient().gate;
    f.env.JOBS_SUMMARY_EMAILS_ENABLED = 'true'; expect((await gate.read('r')).globalEnabled).toBe(true);
    f.env.NOTIFICATION_EMAILS_ENABLED = 'false'; expect((await gate.read('r')).globalEnabled).toBe(false);
    expect(f.read.mock.calls.filter(([name]) => name === 'JOBS_SUMMARY_EMAILS_ENABLED')).toHaveLength(2);
  });
  it.each(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NOTIFICATION_EMAILS_ENABLED', 'JOBS_SUMMARY_EMAILS_ENABLED'])('propagates a thrown read for %s', async name => {
    const f = fixture(); f.read.mockImplementation(key => { if (key === name) throw new Error('read failed'); return f.env[key]; });
    if (name.startsWith('SUPABASE_')) expect(() => f.imported.createSummaryDbClient()).toThrow('read failed');
    else await expect(f.imported.createSummaryDbClient().gate.read('r')).rejects.toThrow('read failed');
  });
});

describe('guard composition', () => {
  it('constructs without issuing an RPC', () => {
    const f = fixture(); f.imported.createSummaryDbClient(); expect(f.client.rpc).not.toHaveBeenCalled();
  });
  it('uses the same client for acquisition and result recording', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient();
    f.setResponse({ data: { outcome: 'acquired', delivery_id: 'd' }, error: null });
    await adapter.guard.beginAttempt({ deliveryId: 'd', ownerToken: 'o' });
    f.setResponse({ data: { outcome: 'recorded', delivery_id: 'd' }, error: null });
    await adapter.guard.recordResult('d', { status: 'sent', providerMessageId: 'p' });
    expect(f.client.rpc).toHaveBeenNthCalledWith(1, 'begin_jobs_email_send_attempt', { p_delivery_id: 'd', p_owner_token: 'o' });
    expect(f.client.rpc).toHaveBeenNthCalledWith(2, 'record_jobs_email_send_result', { p_delivery_id: 'd', p_owner_token: 'o', p_status: 'sent', p_provider_message_id: 'p' });
    expect(f.fetch).not.toHaveBeenCalled();
  });
});

describe('renderer and provider composition', () => {
  it('does not resolve an address, read SITE_URL, render or call the provider at construction', () => {
    const f = fixture(); f.imported.createSummaryDbClient();
    expect(f.client.from).not.toHaveBeenCalled(); expect(f.client.auth.admin.getUserById).not.toHaveBeenCalled();
    expect(f.read).not.toHaveBeenCalledWith('SITE_URL'); expect(f.renderJobsSummary).not.toHaveBeenCalled();
    expect(f.provider.send).not.toHaveBeenCalled(); expect(f.provider.prepare).not.toHaveBeenCalled();
  });
  it('renders with the profile address and current site URL', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(); const items = [{ item: 1 }];
    f.env.SITE_URL = 'https://site.example.test/path/'; f.setResponse({ data: { email: 'profile@example.test' }, error: null });
    expect(await adapter.render(items, 'recipient')).toBe(f.rendered);
    expect(f.calls).toEqual([['select', 'profiles', 'email'], ['eq', 'user_id', 'recipient'], ['maybeSingle']]);
    expect(f.renderJobsSummary).toHaveBeenCalledWith(items, { to: 'profile@example.test', from: 'Inlight <notifications@inlight.social>', siteUrl: 'https://site.example.test/path' });
    expect(f.client.auth.admin.getUserById).not.toHaveBeenCalled();
  });
  it.each([null, { email: '' }])('falls back to auth for profile %j', async profile => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(); f.setResponse({ data: profile, error: null });
    await adapter.render([], 'recipient'); expect(f.client.auth.admin.getUserById).toHaveBeenCalledWith('recipient');
    expect(f.renderJobsSummary).toHaveBeenCalledWith([], { to: 'auth@example.test', from: 'Inlight <notifications@inlight.social>', siteUrl: 'https://inlight.social' });
  });
  it('rejects a profile error without auth fallback', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(); f.setResponse({ data: null, error: 'error' });
    await expect(adapter.render([], 'recipient')).rejects.toThrow(); expect(f.client.auth.admin.getUserById).not.toHaveBeenCalled(); expect(f.renderJobsSummary).not.toHaveBeenCalled();
  });
  it.each([{ data: { user: null }, error: 'error' }, { data: { user: {} }, error: null }])('rejects an auth error or missing address', async response => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(); f.setResponse({ data: null, error: null }); f.client.auth.admin.getUserById.mockResolvedValue(response);
    await expect(adapter.render([], 'recipient')).rejects.toThrow(); expect(f.renderJobsSummary).not.toHaveBeenCalled();
  });
  it('reads SITE_URL at render time and defaults when unset', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(); f.setResponse({ data: { email: 'profile@example.test' }, error: null });
    f.env.SITE_URL = 'https://later.example.test/'; await adapter.render([], 'recipient');
    expect(f.renderJobsSummary).toHaveBeenLastCalledWith([], { to: 'profile@example.test', from: 'Inlight <notifications@inlight.social>', siteUrl: 'https://later.example.test' });
    f.env.SITE_URL = undefined; await adapter.render([], 'recipient');
    expect(f.renderJobsSummary).toHaveBeenLastCalledWith([], { to: 'profile@example.test', from: 'Inlight <notifications@inlight.social>', siteUrl: 'https://inlight.social' });
  });
  it('does not resolve an address for other returned properties', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient();
    await adapter.db.sweep('recipient'); adapter.newToken();
    f.setResponse({ data: { outcome: 'already_started' }, error: null }); await adapter.guard.beginAttempt({ deliveryId: 'delivery', ownerToken: 'owner' });
    expect(f.client.from).not.toHaveBeenCalled(); expect(f.client.auth.admin.getUserById).not.toHaveBeenCalled(); expect(f.renderJobsSummary).not.toHaveBeenCalled();
  });
});

describe('run-aware database client seams', () => {
  const context = { periodKey: 'daily:period', frequency: 'daily' as const, runOwnerToken: 'run-owner' };
  it('sends the four run RPCs with exact parameters and returns the same data', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(); const data = { outcome: 'example' };
    f.setResponse({ data, error: null });
    expect(await adapter.acquireRun('daily', 'run-owner', 30)).toBe(data);
    expect(await adapter.pageRun('period', 'daily', 'run-owner', 40)).toBe(data);
    expect(await adapter.advanceRun('period', 'daily', 'run-owner', null, 'recipient', 'fresh_result', 'fresh_result:stopped')).toBe(data);
    expect(await adapter.releaseRun('period', 'daily', 'run-owner')).toBe(data);
    expect(f.calls).toEqual([
      ['rpc', 'acquire_jobs_email_summary_run', { p_frequency: 'daily', p_run_owner_token: 'run-owner', p_lease_seconds: 30 }],
      ['rpc', 'page_jobs_email_summary_run', { p_period_key: 'period', p_frequency: 'daily', p_run_owner_token: 'run-owner', p_page_size: 40 }],
      ['rpc', 'advance_jobs_email_summary_run', { p_period_key: 'period', p_frequency: 'daily', p_run_owner_token: 'run-owner', p_expected_cursor: null, p_recipient_id: 'recipient', p_disposition: 'fresh_result', p_defer_reason: 'fresh_result:stopped' }],
      ['rpc', 'release_jobs_email_summary_run', { p_period_key: 'period', p_frequency: 'daily', p_run_owner_token: 'run-owner' }],
    ]);
  });
  it('reads generation and delivery using exact match keys and preserves null', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(); f.setResponse({ data: null, error: null });
    expect(await adapter.loadGeneration('recipient')).toBeNull();
    expect(await adapter.loadDeliveryByPeriod('recipient', 'period', 0)).toBeNull();
    expect(f.calls).toEqual([
      ['select', 'jobs_email_generation_state', '*'], ['eq', 'recipient_id', 'recipient'], ['maybeSingle'],
      ['select', 'jobs_email_summary_delivery', '*'], ['eq', 'recipient_id', 'recipient'], ['eq', 'period_key', 'period'], ['eq', 'delivery_generation', 0], ['maybeSingle'],
    ]);
  });
  it('passes begin and recording names and parameters unchanged without run context', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient();
    f.setResponse({ data: { outcome: 'acquired', delivery_id: 'd' }, error: null }); await adapter.guard.beginAttempt({ deliveryId: 'd', ownerToken: 'delivery-owner' });
    f.setResponse({ data: { outcome: 'recorded', delivery_id: 'd' }, error: null }); await adapter.guard.recordResult('d', { status: 'failed' });
    expect(f.calls).toEqual([
      ['rpc', 'begin_jobs_email_send_attempt', { p_delivery_id: 'd', p_owner_token: 'delivery-owner' }],
      ['rpc', 'record_jobs_email_send_result', { p_delivery_id: 'd', p_owner_token: 'delivery-owner', p_status: 'failed', p_provider_message_id: null }],
    ]);
  });
  it('reroutes only begin with distinct run and delivery arguments', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(context);
    f.setResponse({ data: { outcome: 'acquired', delivery_id: 'd' }, error: null }); await adapter.guard.beginAttempt({ deliveryId: 'd', ownerToken: 'delivery-owner' });
    f.setResponse({ data: { outcome: 'recorded', delivery_id: 'd' }, error: null }); await adapter.guard.recordResult('d', { status: 'failed' });
    const data = { outcome: 'unchanged' }; f.setResponse({ data, error: null }); expect(await adapter.db.sweep('recipient')).toBe(data); expect(await adapter.acquireRun('daily', 'run-owner', 30)).toBe(data);
    expect(f.calls).toEqual([
      ['rpc', 'begin_jobs_email_send_attempt_for_run', { p_period_key: context.periodKey, p_frequency: context.frequency, p_run_owner_token: context.runOwnerToken, p_delivery_id: 'd', p_delivery_owner_token: 'delivery-owner' }],
      ['rpc', 'record_jobs_email_send_result', { p_delivery_id: 'd', p_owner_token: 'delivery-owner', p_status: 'failed', p_provider_message_id: null }],
      ['rpc', 'sweep_jobs_email_summary', { p_recipient_id: 'recipient' }],
      ['rpc', 'acquire_jobs_email_summary_run', { p_frequency: 'daily', p_run_owner_token: 'run-owner', p_lease_seconds: 30 }],
    ]);
  });
  it.each([{ outcome: 'run_unavailable' }, { outcome: 'future_refusal' }])('preserves the raw refusal $outcome in a typed error', async ({ outcome }) => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(context); f.setResponse({ data: { outcome }, error: null });
    try { await adapter.guard.beginAttempt({ deliveryId: 'd', ownerToken: 'delivery-owner' }); throw new Error('Expected refusal'); }
    catch (error) {
      expect(error).toBeInstanceOf(f.imported.JobsSummaryRunRefusalError); expect(error).toMatchObject({ outcome });
      expect(error).not.toMatchObject({ outcome: 'already_started' }); expect(error).not.toMatchObject({ outcome: 'acquired' });
    }
  });
  it('preserves already_started with run context', async () => {
    const f = fixture(); const adapter = f.imported.createSummaryDbClient(context); f.setResponse({ data: { outcome: 'already_started' }, error: null });
    await expect(adapter.guard.beginAttempt({ deliveryId: 'd', ownerToken: 'delivery-owner' })).resolves.toEqual({ outcome: 'already_started' });
  });
});
