import type { Dependencies } from './jobs-summary-sender.ts';

// Unwired: rpc wraps supabase-js .rpc; selectOne wraps
// .from(table).select(columns).eq(...).maybeSingle(); selectMany wraps
// .from(table).select(columns).in(...); readGlobalEnabled wraps the caller's
// kill-switch configuration. Integration supplies these seams.
export type DbClient = {
  rpc(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
  selectOne(table: string, columns: string, match: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
  selectMany(table: string, columns: string, matchIn: { column: string; values: unknown[] }): Promise<{ data: unknown; error: unknown }>;
  readGlobalEnabled(): Promise<unknown>;
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
function dataFrom(response: unknown): unknown {
  if (!isObject(response) || response.error != null) throw new Error('Database request failed');
  return response.data;
}

export function createSummaryDb(client: DbClient): { gate: Dependencies['gate']; db: Dependencies['db']; newToken(): string } {
  return {
    gate: {
      async read(recipient) {
        const data = dataFrom(await client.selectOne('profiles', 'email_notifications,jobs_email_frequency', { user_id: recipient }));
        if (!isObject(data)) throw new Error('Invalid profile data');
        return { globalEnabled: await client.readGlobalEnabled(), emailNotifications: data.email_notifications, frequency: data.jobs_email_frequency };
      },
    },
    db: {
      async sweep(recipient) { return dataFrom(await client.rpc('sweep_jobs_email_summary', { p_recipient_id: recipient })); },
      async claim(recipient, frequency, ownerToken) { return dataFrom(await client.rpc('claim_jobs_email_summary', { p_recipient_id: recipient, p_frequency: frequency, p_owner_token: ownerToken })); },
      async loadDelivery(id) { return dataFrom(await client.selectOne('jobs_email_summary_delivery', '*', { id })); },
      async loadQueueRows(ids) { return dataFrom(await client.selectMany('jobs_email_summary_queue', '*', { column: 'id', values: ids })); },
      async persist(recipient, deliveryId, ownerToken, to, from, subject, html, attestation) {
        return dataFrom(await client.rpc('persist_jobs_email_summary', { p_recipient_id: recipient, p_delivery_id: deliveryId, p_owner_token: ownerToken, p_to_address: to, p_from_address: from, p_subject: subject, p_html: html, p_attestation: attestation }));
      },
      async authorize(recipient, deliveryId, ownerToken) { return dataFrom(await client.rpc('authorize_jobs_email_summary', { p_recipient_id: recipient, p_delivery_id: deliveryId, p_owner_token: ownerToken })); },
    },
    newToken() { return crypto.randomUUID(); },
  };
}
