import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createSummaryDb } from './jobs-summary-db.ts';
import { createSendGuard, type Rpc } from './jobs-summary-send-guard.ts';
import { renderJobsSummary } from './jobs-summary-render.ts';
import { createSummaryProvider } from './jobs-summary-provider.ts';

export class JobsSummaryRunRefusalError extends Error {
  constructor(readonly outcome: string) { super('Jobs summary run refused'); this.name = 'JobsSummaryRunRefusalError'; }
}

export function createSummaryDbClient(runContext?: { periodKey: string; frequency: 'daily' | 'weekly'; runOwnerToken: string }) {
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) throw new Error('Missing SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceRoleKey) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY');
  const client = createClient(url, serviceRoleKey);
  const rpc: Rpc = async (name, params) => {
    if (!runContext || name !== 'begin_jobs_email_send_attempt') return await client.rpc(name, params);
    const result = await client.rpc('begin_jobs_email_send_attempt_for_run', { p_period_key: runContext.periodKey, p_frequency: runContext.frequency, p_run_owner_token: runContext.runOwnerToken, p_delivery_id: params.p_delivery_id, p_delivery_owner_token: params.p_owner_token });
    if (result.error != null) return result;
    const data: unknown = result.data;
    const obj = typeof data === 'object' && data !== null && !Array.isArray(data) ? data as Record<string, unknown> : null;
    const alreadyStarted = obj !== null && Object.keys(obj).length === 1 && Object.prototype.hasOwnProperty.call(obj, 'outcome') && obj.outcome === 'already_started';
    const acquired = obj !== null && Object.keys(obj).length === 2 && Object.prototype.hasOwnProperty.call(obj, 'outcome') && Object.prototype.hasOwnProperty.call(obj, 'delivery_id') && obj.outcome === 'acquired' && typeof obj.delivery_id === 'string' && obj.delivery_id === params.p_delivery_id;
    if (alreadyStarted || acquired) return result;
    // Safety comes from stopping; the typed error preserves the outcome without conflating run and delivery refusals.
    throw new JobsSummaryRunRefusalError(typeof obj?.outcome === 'string' ? obj.outcome : 'invalid_response');
  };
  const adapter = createSummaryDb({
    rpc,
    async selectOne(table, columns, match) {
      let query = client.from(table).select(columns);
      for (const [key, value] of Object.entries(match)) query = query.eq(key, value);
      return await query.maybeSingle();
    },
    async selectMany(table, columns, matchIn) {
      return await client.from(table).select(columns).in(matchIn.column, matchIn.values);
    },
    async readGlobalEnabled() {
      const global = Deno.env.get('NOTIFICATION_EMAILS_ENABLED');
      const jobs = Deno.env.get('JOBS_SUMMARY_EMAILS_ENABLED');
      return global !== 'false' && jobs === 'true';
    },
  });
  return {
    ...adapter,
    async acquireRun(p_frequency: string, p_run_owner_token: string, p_lease_seconds: number) {
      const result = await rpc('acquire_jobs_email_summary_run', { p_frequency, p_run_owner_token, p_lease_seconds });
      if (result.error != null) throw new Error('Jobs summary run request failed'); return result.data;
    },
    async pageRun(p_period_key: string, p_frequency: string, p_run_owner_token: string, p_page_size: number) {
      const result = await rpc('page_jobs_email_summary_run', { p_period_key, p_frequency, p_run_owner_token, p_page_size });
      if (result.error != null) throw new Error('Jobs summary run request failed'); return result.data;
    },
    async advanceRun(p_period_key: string, p_frequency: string, p_run_owner_token: string, p_expected_cursor: string | null, p_recipient_id: string, p_disposition: string, p_defer_reason: string | null) {
      const result = await rpc('advance_jobs_email_summary_run', { p_period_key, p_frequency, p_run_owner_token, p_expected_cursor, p_recipient_id, p_disposition, p_defer_reason });
      if (result.error != null) throw new Error('Jobs summary run request failed'); return result.data;
    },
    async releaseRun(p_period_key: string, p_frequency: string, p_run_owner_token: string) {
      const result = await rpc('release_jobs_email_summary_run', { p_period_key, p_frequency, p_run_owner_token });
      if (result.error != null) throw new Error('Jobs summary run request failed'); return result.data;
    },
    // An absent generation row remains null; callers interpret it as generation zero.
    async loadGeneration(recipient: string) {
      const result = await client.from('jobs_email_generation_state').select('*').eq('recipient_id', recipient).maybeSingle();
      if (result.error != null) throw new Error('Jobs summary generation lookup failed'); return result.data;
    },
    async loadDeliveryByPeriod(recipient: string, periodKey: string, generation: number) {
      const result = await client.from('jobs_email_summary_delivery').select('*').eq('recipient_id', recipient).eq('period_key', periodKey).eq('delivery_generation', generation).maybeSingle();
      if (result.error != null) throw new Error('Jobs summary delivery lookup failed'); return result.data;
    },
    guard: createSendGuard(rpc),
    async render(items: unknown[], recipient: string) {
      const { data: profile, error: profileError } = await client.from('profiles').select('email').eq('user_id', recipient).maybeSingle();
      if (profileError) throw new Error('Recipient profile lookup failed');
      let to = profile?.email;
      if (!to) {
        const { data, error } = await client.auth.admin.getUserById(recipient);
        if (error || !data.user?.email) throw new Error('Recipient email unavailable');
        to = data.user.email;
      }
      const siteUrl = (Deno.env.get('SITE_URL') || 'https://inlight.social').replace(/\/+$/, '');
      return renderJobsSummary(items, { to, from: 'Inlight <notifications@inlight.social>', siteUrl });
    },
    provider: createSummaryProvider(),
  };
}
