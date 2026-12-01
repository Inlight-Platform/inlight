import type { SendGuard } from './jobs-summary-send-guard.ts';

export type Frequency = 'daily' | 'weekly';
export type Payload = { to: string; from: string; subject: string; html: string };
export type Delivery = {
  recipient_id: string; status: string; owner_token: string; member_ids: string[];
  item_count: number; authorized_at: string | null; to_address: string | null;
  from_address: string | null; subject: string | null; html: string | null;
  payload_digest: string | null;
};
export type QueueRow = { id: string; recipient_id: string; status: string; delivery_id: string | null; item_snapshot: unknown };
export type SenderResult = { status: 'stopped' | 'no_items' | 'sent' | 'failed' | 'send_outcome_unknown' | 'result_unrecorded'; stage: string; outcome?: string; deliveryId?: string };
export type Dependencies = {
  gate: { read(recipient: string): Promise<{ globalEnabled: unknown; emailNotifications: unknown; frequency: unknown }> };
  db: {
    sweep(recipient: string): Promise<unknown>;
    claim(recipient: string, frequency: Frequency, ownerToken: string): Promise<unknown>;
    loadDelivery(id: string): Promise<unknown>;
    loadQueueRows(ids: string[]): Promise<unknown>;
    persist(recipient: string, deliveryId: string, ownerToken: string, to: string, from: string, subject: string, html: string, attestation: string[]): Promise<unknown>;
    authorize(recipient: string, deliveryId: string, ownerToken: string): Promise<unknown>;
  };
  render(items: unknown[], recipient: string): Payload | Promise<Payload>;
  guard: SendGuard;
  provider: { send(payload: Payload): Promise<unknown>; prepare?(): Promise<{ ok: boolean }> };
  newToken(): string;
};

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const stopped = (stage: string, outcome?: string, deliveryId?: string): SenderResult => ({ status: 'stopped', stage, ...(outcome ? { outcome } : {}), ...(deliveryId ? { deliveryId } : {}) });
const outcomeOf = (value: unknown): string | undefined => object(value) && nonempty(value.outcome) ? value.outcome : undefined;
const payloadOk = (value: unknown): value is Payload => object(value) && nonempty(value.to) && nonempty(value.from) && nonempty(value.subject) && nonempty(value.html);

async function load(recipient: string, deliveryId: string, ownerToken: string, deps: Dependencies): Promise<{ delivery: Delivery; rows: QueueRow[] } | undefined> {
  const raw = await deps.db.loadDelivery(deliveryId);
  if (!object(raw) || raw.recipient_id !== recipient || raw.owner_token !== ownerToken || !Array.isArray(raw.member_ids) || raw.member_ids.length === 0 || !raw.member_ids.every(nonempty) || new Set(raw.member_ids).size !== raw.member_ids.length || raw.item_count !== raw.member_ids.length) return;
  const ids = raw.member_ids as string[];
  const rows = await deps.db.loadQueueRows([...ids]);
  if (!Array.isArray(rows) || rows.length !== ids.length) return;
  const byId = new Map<string, QueueRow>();
  for (const row of rows) {
    if (!object(row) || !nonempty(row.id) || !ids.includes(row.id) || byId.has(row.id) || row.recipient_id !== recipient || row.status !== 'claimed' || row.delivery_id !== deliveryId || !('item_snapshot' in row)) return;
    byId.set(row.id, row as QueueRow);
  }
  if (byId.size !== ids.length) return;
  return { delivery: raw as Delivery, rows: ids.map(id => byId.get(id)!) };
}

function stored(delivery: Delivery): Payload | undefined {
  const payload = { to: delivery.to_address, from: delivery.from_address, subject: delivery.subject, html: delivery.html };
  return nonempty(delivery.payload_digest) && payloadOk(payload) ? payload : undefined;
}

async function sendOnce(recipient: string, deliveryId: string, ownerToken: string, payload: Payload, deps: Dependencies): Promise<SenderResult> {
  // This recheck narrows the window; SQL acquisition revalidates saved
  // preferences, but Off can still commit after acquisition and before
  // provider dispatch.
  const gate = await deps.gate.read(recipient);
  if (!object(gate) || gate.globalEnabled !== true || gate.emailNotifications !== true || (gate.frequency !== 'daily' && gate.frequency !== 'weekly')) return stopped('gate_after_authorize', undefined, deliveryId);
  const prepare = deps.provider.prepare;
  if (prepare !== undefined) {
    if (typeof prepare !== 'function') return stopped('prepare', undefined, deliveryId);
    try {
      const prepared = await prepare.call(deps.provider);
      if (!object(prepared) || prepared.ok !== true) return stopped('prepare', undefined, deliveryId);
    } catch { return stopped('prepare', undefined, deliveryId); }
  }
  // createSummaryDbClient composes the send-guard RPC adapter; injected fakes are not a durable guarantee.
  const acquired = await deps.guard.beginAttempt({ deliveryId, ownerToken });
  if (!object(acquired) || Object.keys(acquired).length !== 4 || acquired.outcome !== 'acquired' || acquired.deliveryId !== deliveryId || acquired.ownerToken !== ownerToken || acquired.attemptNumber !== 1) return stopped('begin_attempt', outcomeOf(acquired), deliveryId);
  let result: { status: 'sent' | 'failed' | 'send_outcome_unknown'; providerMessageId?: string } = { status: 'send_outcome_unknown' };
  try {
    const response = await deps.provider.send(payload);
    if (object(response) && response.kind === 'accepted' && nonempty(response.id)) result = { status: 'sent', providerMessageId: response.id };
    else if (object(response) && response.kind === 'rejected' && response.definite === true) result = { status: 'failed' };
  } catch { /* A thrown provider error has an unknown outcome. */ }
  try { await deps.guard.recordResult(deliveryId, result); }
  catch { return { status: 'result_unrecorded', stage: 'record_result', deliveryId, outcome: result.status }; }
  return { status: result.status, stage: 'provider', deliveryId };
}

export async function runSummary(recipient: string, frequency: Frequency, deps: Dependencies): Promise<SenderResult> {
  let stage = 'gate';
  let deliveryId: string | undefined;
  try {
    if (!nonempty(recipient) || (frequency !== 'daily' && frequency !== 'weekly')) return stopped(stage);
    const gate = await deps.gate.read(recipient);
    if (!object(gate) || gate.globalEnabled !== true || gate.emailNotifications !== true || gate.frequency !== frequency) return stopped(stage);
    stage = 'sweep';
    const sweep = await deps.db.sweep(recipient);
    if (!object(sweep) || Object.getPrototypeOf(sweep) !== Object.prototype || Object.keys(sweep).length !== 3 || !['swept', 'skipped_normal', 'anomalies'].every(key => typeof sweep[key] === 'number' && Number.isInteger(sweep[key]) && (sweep[key] as number) >= 0) || sweep.anomalies !== 0) return stopped(stage);
    stage = 'claim';
    const ownerToken = deps.newToken();
    if (!nonempty(ownerToken)) return stopped(stage);
    const claim = await deps.db.claim(recipient, frequency, ownerToken);
    const claimOutcome = outcomeOf(claim);
    if (claimOutcome === 'no_items') return { status: 'no_items', stage, outcome: claimOutcome };
    if (!object(claim) || !['claimed', 'recovered', 'existing'].includes(claimOutcome ?? '') || !nonempty(claim.delivery_id)) return stopped(stage, claimOutcome);
    deliveryId = claim.delivery_id;
    stage = 'load';
    const loaded = await load(recipient, deliveryId, ownerToken, deps);
    if (!loaded) return stopped(stage, undefined, deliveryId);
    stage = 'payload';
    let payload = stored(loaded.delivery);
    const reuse = payload !== undefined;
    if (!payload) {
      if ([loaded.delivery.payload_digest, loaded.delivery.to_address, loaded.delivery.from_address, loaded.delivery.subject, loaded.delivery.html].some(value => value !== null)) return stopped(stage, 'partial_payload', deliveryId);
      payload = await deps.render(loaded.rows.map(row => row.item_snapshot), recipient);
      if (!payloadOk(payload)) return stopped(stage, 'invalid_payload', deliveryId);
    }
    stage = 'persist';
    const persisted = await deps.db.persist(recipient, deliveryId, ownerToken, payload.to, payload.from, payload.subject, payload.html, [...loaded.delivery.member_ids]);
    const persistOutcome = outcomeOf(persisted);
    // persisted and digest_present follow SQL return shapes; digest_present returns outcome only.
    if (!object(persisted) || !((persistOutcome === 'persisted' && persisted.delivery_id === deliveryId) || (reuse && persistOutcome === 'digest_present' && (persisted.delivery_id === undefined || persisted.delivery_id === deliveryId)))) return stopped(stage, persistOutcome, deliveryId);
    stage = 'authorize';
    const authorized = await deps.db.authorize(recipient, deliveryId, ownerToken);
    const authOutcome = outcomeOf(authorized);
    if (!object(authorized) || !['authorized', 'already_authorized_same_owner'].includes(authOutcome ?? '') || authorized.delivery_id !== deliveryId) return stopped(stage, authOutcome, deliveryId);
    stage = 'begin_attempt';
    return await sendOnce(recipient, deliveryId, ownerToken, payload, deps);
  } catch { return stopped(stage, undefined, deliveryId); }
}

// Delivery has no frequency field, so its stored frequency is not compared here.
export async function resumeAuthorized(recipient: string, deliveryId: string, ownerToken: string, deps: Dependencies): Promise<SenderResult> {
  let stage = 'gate';
  try {
    if (!nonempty(recipient) || !nonempty(deliveryId) || !nonempty(ownerToken)) return stopped(stage);
    const gate = await deps.gate.read(recipient);
    if (!object(gate) || gate.globalEnabled !== true || gate.emailNotifications !== true || (gate.frequency !== 'daily' && gate.frequency !== 'weekly')) return stopped(stage, undefined, deliveryId);
    stage = 'load';
    const loaded = await load(recipient, deliveryId, ownerToken, deps);
    if (!loaded || !nonempty(loaded.delivery.authorized_at)) return stopped(stage, undefined, deliveryId);
    const payload = stored(loaded.delivery);
    if (!payload) return stopped('payload', undefined, deliveryId);
    stage = 'authorize';
    const auth = await deps.db.authorize(recipient, deliveryId, ownerToken);
    if (!object(auth) || auth.outcome !== 'already_authorized_same_owner' || auth.delivery_id !== deliveryId) return stopped(stage, outcomeOf(auth), deliveryId);
    stage = 'begin_attempt';
    return await sendOnce(recipient, deliveryId, ownerToken, payload, deps);
  } catch { return stopped(stage, undefined, deliveryId); }
}
