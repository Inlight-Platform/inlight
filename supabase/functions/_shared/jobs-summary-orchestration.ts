import type { createSummaryDbClient } from './jobs-summary-db-client.ts';
import type { Dependencies, Frequency, SenderResult } from './jobs-summary-sender.ts';

type Client = ReturnType<typeof createSummaryDbClient>;
type Context = { periodKey: string; frequency: Frequency; runOwnerToken: string };
export type OrchestrationDeps = {
  createDbClient(runContext?: Context): Client;
  newToken(): string;
  runSummary(recipient: string, frequency: Frequency, deps: Dependencies): Promise<SenderResult>;
  resumeAuthorized(recipient: string, deliveryId: string, ownerToken: string, deps: Dependencies): Promise<SenderResult>;
  leaseSeconds?: number;
  pageSize?: number;
};
type Run = { periodKey: string; frequency: Frequency; runToken: string; expectedCursor: string | null; rows: string[]; position: number; lost: boolean; client: Client; marker?: string };
type Owned = { periodKey: string; frequency: Frequency; runToken: string; owned: boolean };
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const bounded = (value: number | undefined, fallback: number, max: number) => typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.min(max, Math.trunc(value))) : fallback;
const stages = new Set(['gate', 'sweep', 'claim', 'load', 'payload', 'persist', 'authorize', 'begin_attempt', 'gate_after_authorize', 'prepare', 'provider', 'record_result']);
const outcomes = new Set(['preference_unavailable', 'needs_sweep', 'slot_missing', 'period_authorized', 'multiple_attempts', 'attempt_changed', 'owned', 'incomplete_attempt', 'fresh_owner_required', 'candidates_changed', 'bind_shortfall', 'attempt_not_found', 'unstamped_needs_sweep', 'identity_anomaly', 'cancelled', 'already_authorized', 'stale_refused', 'stale_cancelled', 'lease_expired', 'membership_refused', 'attestation_mismatch', 'partial_payload', 'digest_present', 'payload_missing', 'digest_mismatch', 'already_started', 'invalid_payload', 'run_unavailable', 'run_refused_unknown']);
const statuses = new Set(['stopped', 'no_items', 'sent', 'failed', 'send_outcome_unknown', 'result_unrecorded']);
const safe = (value: unknown, allowed: Set<string>) => typeof value === 'string' && allowed.has(value) ? value : 'unspecified';

export function createJobsSummaryOrchestration(deps: OrchestrationDeps) {
  const lease = bounded(deps.leaseSeconds, 60, 120); const pageSize = bounded(deps.pageSize, 100, 100);
  const base = deps.createDbClient(); const registry: Owned[] = []; const cache = new Map<Frequency, Run>();

  async function enumerate(set: { daily: boolean; weekly: boolean }): Promise<Array<{ recipient: string; frequency: Frequency }>> {
    for (const frequency of ['daily', 'weekly'] as const) {
      if (!set[frequency]) continue;
      let runToken: string; let acquired: unknown;
      try { runToken = deps.newToken(); if (!nonempty(runToken)) continue; acquired = await base.acquireRun(frequency, runToken, lease); } catch { continue; }
      if (!object(acquired) || (acquired.outcome !== 'acquired' && acquired.outcome !== 'renewed') || !nonempty(acquired.period_key)) continue;
      const owned: Owned = { periodKey: acquired.period_key, frequency, runToken, owned: true }; registry.push(owned);
      if (acquired.frequency !== frequency || !(acquired.cursor === null || nonempty(acquired.cursor))) continue;
      try {
        const page = await base.pageRun(owned.periodKey, frequency, runToken, pageSize);
        if (!object(page) || page.outcome !== 'page' || page.period_key !== owned.periodKey || page.frequency !== frequency || !Array.isArray(page.rows) || page.rows.length > pageSize || !page.rows.every((row: unknown) => object(row) && nonempty(row.recipient) && row.frequency === frequency)) continue;
        const rows = page.rows.map((row: { recipient: string }) => row.recipient);
        if (new Set(rows).size !== rows.length) continue;
        const client = deps.createDbClient({ periodKey: owned.periodKey, frequency, runOwnerToken: runToken });
        cache.set(frequency, { periodKey: owned.periodKey, frequency, runToken, expectedCursor: acquired.cursor, rows, position: 0, lost: false, client });
      } catch { /* Ownership remains registered for release. */ }
    }
    const daily = cache.get('daily'); const weekly = cache.get('weekly');
    if (daily && weekly && daily.rows.some(recipient => weekly.rows.includes(recipient))) { cache.delete('daily'); cache.delete('weekly'); }
    const result: Array<{ recipient: string; frequency: Frequency }> = [];
    const a = cache.get('daily')?.rows ?? []; const b = cache.get('weekly')?.rows ?? [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) { if (i < a.length) result.push({ recipient: a[i], frequency: 'daily' }); if (i < b.length) result.push({ recipient: b[i], frequency: 'weekly' }); }
    return result;
  }

  async function invoke(recipient: string, frequency: Frequency): Promise<{ status: string }> {
    const run = cache.get(frequency);
    if (!run || run.lost) return { status: 'run_lost' };
    if (run.rows[run.position] !== recipient) { run.lost = true; return { status: 'run_lost' }; }
    try {
      const renewal = await base.acquireRun(frequency, run.runToken, lease);
      if (!object(renewal) || (renewal.outcome !== 'acquired' && renewal.outcome !== 'renewed') || renewal.period_key !== run.periodKey) throw new Error('Run unavailable');
    } catch { run.lost = true; return { status: 'run_lost' }; }
    run.position++; run.marker = undefined;
    const senderDeps: Dependencies = { ...run.client, guard: {
      ...run.client.guard,
      async beginAttempt(input) {
        try { return await run.client.guard.beginAttempt(input); }
        catch (error) {
          if (object(error) && error.name === 'JobsSummaryRunRefusalError') run.marker = error.outcome === 'run_unavailable' ? 'run_unavailable' : 'run_refused_unknown';
          throw error;
        }
      },
    } };
    let disposition = 'invocation_error'; let reason = 'invocation_error:load'; let status = 'deferred'; let errorStage = 'load';
    try {
      const state: unknown = await run.client.loadGeneration(recipient);
      if (state !== null && (!object(state) || !Number.isInteger(state.jobs_email_generation) || (state.jobs_email_generation as number) < 0)) throw new Error('Invalid generation');
      const generation = state === null ? 0 : (state as { jobs_email_generation: number }).jobs_email_generation;
      const row: unknown = await run.client.loadDeliveryByPeriod(recipient, run.periodKey, generation);
      if (row !== null && !object(row)) throw new Error('Invalid delivery');
      if (row !== null && (!nonempty(row.id) || typeof row.status !== 'string' || !Number.isInteger(row.attempts) || (row.attempts as number) < 0 || !(row.first_attempt_at === null || nonempty(row.first_attempt_at)) || !(row.authorized_at === null || nonempty(row.authorized_at)))) throw new Error('Invalid delivery');
      let result: SenderResult | undefined; let senderRan = false;
      if (row === null) {
        errorStage = 'claim'; senderRan = true; result = await deps.runSummary(recipient, frequency, senderDeps);
        disposition = 'fresh_result';
      } else if (row.status === 'sent') { disposition = 'sent_skip'; status = 'already_sent'; }
      else if ((row.attempts as number) > 0 || row.first_attempt_at !== null) { disposition = 'attempted_reconcile'; status = 'reconciled'; }
      else if (row.authorized_at !== null && ['payload_digest', 'owner_token', 'to_address', 'from_address', 'subject', 'html'].every(key => nonempty(row[key]))) {
        errorStage = 'authorize'; senderRan = true; result = await deps.resumeAuthorized(recipient, row.id as string, row.owner_token as string, senderDeps); disposition = 'resumed';
      } else { disposition = 'deferred_authorized_unresumable'; reason = 'deferred_authorized_unresumable:unspecified'; }
      if (senderRan) {
        if (!object(result) || typeof result.status !== 'string' || !statuses.has(result.status) || !nonempty(result.stage)) throw new Error('Invalid sender result');
        status = result.status;
        if (result.status === 'sent') disposition = 'sent_skip';
        else if (disposition === 'fresh_result' && result.status === 'no_items') disposition = 'no_items';
        const detail = run.marker ? `begin_attempt:${run.marker}` : `${safe(result.stage, stages)}:${safe(result.outcome, outcomes)}`;
        reason = `${disposition}:${safe(result.status, statuses)}:${detail}`;
      } else if (disposition !== 'deferred_authorized_unresumable') reason = disposition;
    } catch { disposition = 'invocation_error'; reason = `invocation_error:${errorStage}`; status = 'deferred'; }
    try {
      const advanced = await base.advanceRun(run.periodKey, frequency, run.runToken, run.expectedCursor, recipient, disposition, reason);
      if (!object(advanced) || advanced.outcome !== 'advanced' || advanced.cursor !== recipient) throw new Error('Advance unavailable');
      run.expectedCursor = recipient;
    } catch { run.lost = true; return { status: 'run_lost' }; }
    return { status };
  }

  // The later endpoint calls releaseRuns in finally; a crash relies on lease expiry.
  async function releaseRuns(): Promise<void> {
    for (const owned of registry) {
      if (!owned.owned) continue;
      owned.owned = false;
      try { await base.releaseRun(owned.periodKey, owned.frequency, owned.runToken); } catch { /* Lease expiry remains the backstop. */ }
    }
  }
  return { enumerate, invoke, releaseRuns };
}
