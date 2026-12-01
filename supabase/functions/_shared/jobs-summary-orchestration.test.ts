import { describe, expect, it, vi } from 'vitest';
import { createJobsSummaryOrchestration, type OrchestrationDeps } from './jobs-summary-orchestration';

function fixture() {
  const calls: string[] = []; let count = 0;
  const acquireRun = vi.fn(async (frequency: string) => { calls.push('acquire'); return { outcome: 'acquired', period_key: `${frequency}:period`, frequency, cursor: null as string | null }; });
  const pageRun = vi.fn(async (_period: string, frequency: string) => ({ outcome: 'page', period_key: `${frequency}:period`, frequency, rows: [{ recipient: frequency === 'daily' ? 'a' : 'b', frequency }] }));
  const advanceRun = vi.fn(async (_period: string, _frequency: string, _owner: string, _cursor: string | null, recipient: string, _disposition: string, _reason: string | null) => { calls.push('advance'); return { outcome: 'advanced', cursor: recipient }; });
  const releaseRun = vi.fn().mockResolvedValue({ outcome: 'released' });
  const loadGeneration = vi.fn(async () => { calls.push('generation'); return null; });
  const loadDeliveryByPeriod = vi.fn(async () => { calls.push('delivery'); return null; });
  const guard = { beginAttempt: vi.fn().mockResolvedValue({ outcome: 'acquired' }), recordResult: vi.fn() };
  const client = { acquireRun, pageRun, advanceRun, releaseRun, loadGeneration, loadDeliveryByPeriod, guard };
  const createDbClient = vi.fn(() => client);
  const newToken = vi.fn(() => `run-${++count}`);
  const runSummary = vi.fn(async (_recipient: string, _frequency: string, _deps: unknown) => { calls.push('fresh'); return { status: 'no_items', stage: 'claim' }; });
  const resumeAuthorized = vi.fn(async (_recipient: string, _id: string, _owner: string, _deps: unknown) => { calls.push('resume'); return { status: 'sent', stage: 'provider' }; });
  const deps = { createDbClient, newToken, runSummary, resumeAuthorized } as unknown as OrchestrationDeps;
  return { calls, acquireRun, pageRun, advanceRun, releaseRun, loadGeneration, loadDeliveryByPeriod, guard, createDbClient, runSummary, resumeAuthorized, orchestration: createJobsSummaryOrchestration(deps) };
}
const delivery = { id: 'delivery', status: 'composing', attempts: 0, first_attempt_at: null, authorized_at: 'authorized', owner_token: 'delivery-owner', payload_digest: 'digest', to_address: 'to', from_address: 'from', subject: 'subject', html: 'html' };

describe('orchestration dispositions', () => {
  it.each([
    { row: null, result: 'sent', disposition: 'sent_skip', status: 'sent', reason: 'sent_skip:sent:claim:unspecified' },
    { row: null, result: 'no_items', disposition: 'no_items', status: 'no_items', reason: 'no_items:no_items:claim:unspecified' },
    { row: null, result: 'failed', disposition: 'fresh_result', status: 'failed', reason: 'fresh_result:failed:claim:unspecified' },
    { row: { ...delivery, status: 'sent' }, result: '', disposition: 'sent_skip', status: 'already_sent', reason: 'sent_skip' },
    { row: { ...delivery, attempts: 1 }, result: '', disposition: 'attempted_reconcile', status: 'reconciled', reason: 'attempted_reconcile' },
    { row: { ...delivery, first_attempt_at: 'set' }, result: '', disposition: 'attempted_reconcile', status: 'reconciled', reason: 'attempted_reconcile' },
    { row: delivery, result: 'sent', disposition: 'sent_skip', status: 'sent', reason: 'sent_skip:sent:provider:unspecified' },
    { row: delivery, result: 'failed', disposition: 'resumed', status: 'failed', reason: 'resumed:failed:provider:unspecified' },
    { row: { ...delivery, authorized_at: null }, result: '', disposition: 'deferred_authorized_unresumable', status: 'deferred', reason: 'deferred_authorized_unresumable:unspecified' },
  ])('advances $disposition for $status', async ({ row, result, disposition, status, reason }) => {
    const f = fixture(); f.loadDeliveryByPeriod.mockResolvedValue(row as never);
    f.runSummary.mockResolvedValue({ status: result, stage: 'claim' }); f.resumeAuthorized.mockResolvedValue({ status: result, stage: 'provider' });
    await f.orchestration.enumerate({ daily: true, weekly: false }); expect(await f.orchestration.invoke('a', 'daily')).toEqual({ status });
    expect(f.advanceRun).toHaveBeenCalledWith('daily:period', 'daily', 'run-1', null, 'a', disposition, reason);
  });
  it.each([{ field: 'payload_digest' }, { field: 'owner_token' }, { field: 'to_address' }, { field: 'from_address' }, { field: 'subject' }, { field: 'html' }])('defers missing and empty $field', async ({ field }) => {
    for (const value of [null, '']) { const f = fixture(); f.loadDeliveryByPeriod.mockResolvedValue({ ...delivery, [field]: value } as never); await f.orchestration.enumerate({ daily: true, weekly: false }); await f.orchestration.invoke('a', 'daily'); expect(f.resumeAuthorized).not.toHaveBeenCalled(); expect(f.advanceRun.mock.calls[0][5]).toBe('deferred_authorized_unresumable'); }
  });
  it('uses the delivery owner for resume', async () => {
    const f = fixture(); f.loadDeliveryByPeriod.mockResolvedValue(delivery as never); await f.orchestration.enumerate({ daily: true, weekly: false }); await f.orchestration.invoke('a', 'daily');
    expect(f.resumeAuthorized).toHaveBeenCalledWith('a', 'delivery', 'delivery-owner', expect.any(Object));
  });
  it.each([{ mode: 'throw' }, { mode: 'malformed' }])('defers uncertain lookup $mode without fresh claim', async ({ mode }) => {
    const f = fixture(); if (mode === 'throw') f.loadDeliveryByPeriod.mockRejectedValue(new Error('lookup')); else f.loadDeliveryByPeriod.mockResolvedValue({} as never);
    await f.orchestration.enumerate({ daily: true, weekly: false }); await f.orchestration.invoke('a', 'daily'); expect(f.runSummary).not.toHaveBeenCalled(); expect(f.advanceRun.mock.calls[0][5]).toBe('invocation_error'); expect(f.advanceRun.mock.calls[0][6]).toBe('invocation_error:load');
  });
  it.each([{ mode: 'throw' }, { mode: 'malformed' }])('advances after sender $mode', async ({ mode }) => {
    const f = fixture(); if (mode === 'throw') f.runSummary.mockRejectedValue(new Error('sender')); else f.runSummary.mockResolvedValue(null as never);
    await f.orchestration.enumerate({ daily: true, weekly: false }); await expect(f.orchestration.invoke('a', 'daily')).resolves.toEqual({ status: 'deferred' }); expect(f.advanceRun.mock.calls[0][5]).toBe('invocation_error'); expect(f.advanceRun.mock.calls[0][6]).toBe('invocation_error:claim');
  });
});

describe('run order, loss and hygiene', () => {
  it('renews before delivery and chains the original cursor', async () => {
    const f = fixture(); f.pageRun.mockResolvedValue({ outcome: 'page', period_key: 'daily:period', frequency: 'daily', rows: [{ recipient: 'a', frequency: 'daily' }, { recipient: 'b', frequency: 'daily' }] });
    await f.orchestration.enumerate({ daily: true, weekly: false }); f.acquireRun.mockResolvedValue({ outcome: 'renewed', period_key: 'daily:period', frequency: 'daily', cursor: 'ignored' }); await f.orchestration.invoke('a', 'daily'); await f.orchestration.invoke('b', 'daily');
    expect(f.calls.indexOf('acquire', 1)).toBeLessThan(f.calls.indexOf('generation')); expect(f.advanceRun.mock.calls[0][3]).toBeNull(); expect(f.advanceRun.mock.calls[1][3]).toBe('a');
    expect(f.acquireRun).toHaveBeenCalledWith('daily', 'run-1', 60);
  });
  it('marks the run lost for out-of-order recipients', async () => {
    const f = fixture(); await f.orchestration.enumerate({ daily: true, weekly: false }); expect(await f.orchestration.invoke('other', 'daily')).toEqual({ status: 'run_lost' }); expect(f.loadGeneration).not.toHaveBeenCalled();
  });
  it.each([{ mode: 'period' }, { mode: 'outcome' }, { mode: 'throw' }])('halts on renewal $mode', async ({ mode }) => {
    const f = fixture(); await f.orchestration.enumerate({ daily: true, weekly: false });
    if (mode === 'throw') f.acquireRun.mockRejectedValueOnce(new Error('renew')); else f.acquireRun.mockResolvedValueOnce({ outcome: mode === 'outcome' ? 'busy' : 'renewed', period_key: mode === 'period' ? 'other' : 'daily:period', frequency: 'daily', cursor: null });
    expect(await f.orchestration.invoke('a', 'daily')).toEqual({ status: 'run_lost' }); expect(f.loadGeneration).not.toHaveBeenCalled();
  });
  it.each([{ mode: 'lease_lost' }, { mode: 'cursor_changed' }, { mode: 'throw' }, { mode: 'malformed' }, { mode: 'mismatch' }])('halts future work after advance $mode', async ({ mode }) => {
    const f = fixture(); f.pageRun.mockResolvedValue({ outcome: 'page', period_key: 'daily:period', frequency: 'daily', rows: [{ recipient: 'a', frequency: 'daily' }, { recipient: 'b', frequency: 'daily' }] });
    await f.orchestration.enumerate({ daily: true, weekly: false });
    if (mode === 'throw') f.advanceRun.mockRejectedValueOnce(new Error('advance')); else f.advanceRun.mockResolvedValueOnce({ outcome: mode === 'mismatch' ? 'advanced' : mode, cursor: mode === 'mismatch' ? 'other' : 'a' });
    expect(await f.orchestration.invoke('a', 'daily')).toEqual({ status: 'run_lost' }); expect(await f.orchestration.invoke('b', 'daily')).toEqual({ status: 'run_lost' }); expect(f.loadGeneration).toHaveBeenCalledTimes(1); expect(f.advanceRun).toHaveBeenCalledTimes(1);
  });
  it.each([{ outcome: 'run_unavailable', expected: 'run_unavailable' }, { outcome: 'external-secret', expected: 'run_refused_unknown' }])('records allowlisted guard refusal $expected', async ({ outcome, expected }) => {
    const f = fixture(); f.guard.beginAttempt.mockRejectedValue(Object.assign(new Error('refusal'), { name: 'JobsSummaryRunRefusalError', outcome }));
    f.runSummary.mockImplementation(async (_r, _f, deps) => { try { await (deps as { guard: typeof f.guard }).guard.beginAttempt({ deliveryId: 'd', ownerToken: 'owner' }); } catch { /* sender stops */ } return { status: 'stopped', stage: 'begin_attempt' }; });
    await f.orchestration.enumerate({ daily: true, weekly: false }); const result = await f.orchestration.invoke('a', 'daily');
    expect(result.status).toBe('stopped'); expect(f.advanceRun.mock.calls[0][6]).toBe(`fresh_result:stopped:begin_attempt:${expected}`); expect(f.advanceRun.mock.calls[0][6]).not.toContain('already_started'); if (outcome !== expected) expect(f.advanceRun.mock.calls[0][6]).not.toContain(outcome);
  });
  it('does not persist unknown stage or outcome strings', async () => {
    const f = fixture(); f.runSummary.mockResolvedValue({ status: 'stopped', stage: 'external-secret', outcome: 'external-secret' } as never);
    await f.orchestration.enumerate({ daily: true, weekly: false }); const result = await f.orchestration.invoke('a', 'daily');
    expect(f.advanceRun.mock.calls[0][6]).toContain('unspecified'); expect(JSON.stringify([result, f.advanceRun.mock.calls[0][6]])).not.toContain('external-secret'); expect(JSON.stringify([result, f.advanceRun.mock.calls[0][6]])).not.toContain('run-1');
  });
});

describe('enumeration and cleanup', () => {
  it('interleaves bounded daily and weekly pages', async () => {
    const f = fixture(); f.pageRun.mockImplementation(async (_p, frequency) => ({ outcome: 'page', period_key: `${frequency}:period`, frequency, rows: [{ recipient: `${frequency}-1`, frequency }, { recipient: `${frequency}-2`, frequency }] }));
    expect(await f.orchestration.enumerate({ daily: true, weekly: true })).toEqual([{ recipient: 'daily-1', frequency: 'daily' }, { recipient: 'weekly-1', frequency: 'weekly' }, { recipient: 'daily-2', frequency: 'daily' }, { recipient: 'weekly-2', frequency: 'weekly' }]);
  });
  it.each([{ mode: 'acquire' }, { mode: 'page' }])('releases acquired runs after second $mode throws', async ({ mode }) => {
    const f = fixture(); if (mode === 'acquire') f.acquireRun.mockRejectedValueOnce(new Error('second')); else f.pageRun.mockRejectedValueOnce(new Error('second'));
    // Queue the failure after the daily call.
    if (mode === 'acquire') { f.acquireRun.mockReset().mockResolvedValueOnce({ outcome: 'acquired', period_key: 'daily:period', frequency: 'daily', cursor: null }).mockRejectedValueOnce(new Error('second')); }
    else { f.pageRun.mockReset().mockResolvedValueOnce({ outcome: 'page', period_key: 'daily:period', frequency: 'daily', rows: [{ recipient: 'a', frequency: 'daily' }] }).mockRejectedValueOnce(new Error('second')); }
    await f.orchestration.enumerate({ daily: true, weekly: true }); await f.orchestration.releaseRuns(); await f.orchestration.releaseRuns(); expect(f.releaseRun).toHaveBeenCalledTimes(mode === 'acquire' ? 1 : 2);
  });
  it('rejects cross-frequency overlap while retaining both releases', async () => {
    const f = fixture(); f.pageRun.mockImplementation(async (_p, frequency) => ({ outcome: 'page', period_key: `${frequency}:period`, frequency, rows: [{ recipient: 'same', frequency }] }));
    expect(await f.orchestration.enumerate({ daily: true, weekly: true })).toEqual([]); expect(f.advanceRun).not.toHaveBeenCalled(); expect(f.loadGeneration).not.toHaveBeenCalled();
    await f.orchestration.releaseRuns(); expect(f.releaseRun).toHaveBeenCalledTimes(2);
  });
});

describe('token hygiene across dispositions', () => {
  it.each([
    { mode: 'fresh_sent' }, { mode: 'fresh_no_items' }, { mode: 'fresh_failed' },
    { mode: 'already_sent' }, { mode: 'attempted_count' }, { mode: 'attempted_time' },
    { mode: 'resume_sent' }, { mode: 'resume_failed' }, { mode: 'unresumable' },
    { mode: 'guard_unavailable' }, { mode: 'guard_unknown' },
    { mode: 'lookup_throw' }, { mode: 'lookup_malformed' },
    { mode: 'sender_throw' }, { mode: 'sender_malformed' },
  ])('keeps identifiers and non-allowlisted outcomes out of result and reasons: $mode', async ({ mode }) => {
    const f = fixture(); const recipient = 'recipient-private-unique'; const rawOutcome = 'external-secret';
    f.pageRun.mockResolvedValue({ outcome: 'page', period_key: 'daily:period', frequency: 'daily', rows: [{ recipient, frequency: 'daily' }] });
    if (mode === 'fresh_sent') f.runSummary.mockResolvedValue({ status: 'sent', stage: 'claim' });
    if (mode === 'fresh_failed') f.runSummary.mockResolvedValue({ status: 'failed', stage: 'claim' });
    if (mode === 'already_sent') f.loadDeliveryByPeriod.mockResolvedValue({ ...delivery, status: 'sent' } as never);
    if (mode === 'attempted_count') f.loadDeliveryByPeriod.mockResolvedValue({ ...delivery, attempts: 1 } as never);
    if (mode === 'attempted_time') f.loadDeliveryByPeriod.mockResolvedValue({ ...delivery, first_attempt_at: 'set' } as never);
    if (mode === 'resume_sent' || mode === 'resume_failed') {
      f.loadDeliveryByPeriod.mockResolvedValue(delivery as never);
      f.resumeAuthorized.mockResolvedValue({ status: mode === 'resume_sent' ? 'sent' : 'failed', stage: 'provider' });
    }
    if (mode === 'unresumable') f.loadDeliveryByPeriod.mockResolvedValue({ ...delivery, authorized_at: null } as never);
    if (mode === 'lookup_throw') f.loadDeliveryByPeriod.mockRejectedValue(new Error('lookup'));
    if (mode === 'lookup_malformed') f.loadDeliveryByPeriod.mockResolvedValue({} as never);
    if (mode === 'sender_throw') f.runSummary.mockRejectedValue(new Error('sender'));
    if (mode === 'sender_malformed') f.runSummary.mockResolvedValue(null as never);
    if (mode === 'guard_unavailable' || mode === 'guard_unknown') {
      const outcome = mode === 'guard_unavailable' ? 'run_unavailable' : rawOutcome;
      f.guard.beginAttempt.mockRejectedValue(Object.assign(new Error('refusal'), { name: 'JobsSummaryRunRefusalError', outcome }));
      f.runSummary.mockImplementation(async (_r, _f, deps) => {
        try { await (deps as { guard: typeof f.guard }).guard.beginAttempt({ deliveryId: delivery.id, ownerToken: delivery.owner_token }); } catch { /* sender stops */ }
        return { status: 'stopped', stage: 'begin_attempt' };
      });
    }
    await f.orchestration.enumerate({ daily: true, weekly: false });
    const result = await f.orchestration.invoke(recipient, 'daily');
    expect(f.advanceRun).toHaveBeenCalledTimes(1);
    const serialized = JSON.stringify([result, ...f.advanceRun.mock.calls.map(call => call[6])]);
    for (const forbidden of ['run-1', delivery.owner_token, delivery.id, recipient, rawOutcome]) expect(serialized).not.toContain(forbidden);
  });
});
