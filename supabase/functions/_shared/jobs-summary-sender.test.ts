import { describe, expect, it, vi } from 'vitest';
import { resumeAuthorized, runSummary, type Delivery, type QueueRow } from './jobs-summary-sender';
import { createSendGuard } from './jobs-summary-send-guard';

const recipient = 'recipient';
const owner = 'owner';
const id = 'delivery';
const payload = { to: 'to', from: 'from', subject: 'subject', html: 'html' };
const emptyDelivery = (): Delivery => ({ recipient_id: recipient, status: 'composing', owner_token: owner, member_ids: ['first', 'second'], item_count: 2, authorized_at: null, to_address: null, from_address: null, subject: null, html: null, payload_digest: null });
const rows = (): QueueRow[] => [
  { id: 'second', recipient_id: recipient, status: 'claimed', delivery_id: id, item_snapshot: { value: 2 } },
  { id: 'first', recipient_id: recipient, status: 'claimed', delivery_id: id, item_snapshot: { value: 1 } },
];
// The guard fake models a contract, not a durable guarantee.
function fixtures() {
  const delivery = emptyDelivery();
  const deps = {
    gate: { read: vi.fn().mockResolvedValue({ globalEnabled: true, emailNotifications: true, frequency: 'daily' }) },
    db: {
      sweep: vi.fn().mockResolvedValue({ swept: 0, skipped_normal: 0, anomalies: 0 }),
      claim: vi.fn().mockResolvedValue({ outcome: 'claimed', delivery_id: id }),
      loadDelivery: vi.fn().mockResolvedValue(delivery),
      loadQueueRows: vi.fn().mockResolvedValue(rows()),
      persist: vi.fn().mockResolvedValue({ outcome: 'persisted', delivery_id: id }),
      authorize: vi.fn().mockResolvedValue({ outcome: 'authorized', delivery_id: id }),
    },
    render: vi.fn().mockReturnValue(payload),
    guard: {
      beginAttempt: vi.fn().mockResolvedValue({ outcome: 'acquired', deliveryId: id, ownerToken: owner, attemptNumber: 1 }),
      recordResult: vi.fn().mockResolvedValue(undefined),
    },
    provider: { send: vi.fn().mockResolvedValue({ kind: 'accepted', id: 'provider-id' }) },
    newToken: vi.fn().mockReturnValue(owner),
  };
  return { deps, delivery };
}

function realGuardFixtures() {
  const { deps: base, delivery } = fixtures(); const order: string[] = [];
  base.gate.read.mockImplementation(async () => { order.push('gate'); return { globalEnabled: true, emailNotifications: true, frequency: 'daily' }; });
  base.db.sweep.mockImplementation(async () => { order.push('sweep'); return { swept: 0, skipped_normal: 0, anomalies: 0 }; });
  base.db.claim.mockImplementation(async () => { order.push('claim'); return { outcome: 'claimed', delivery_id: id }; });
  base.db.loadDelivery.mockImplementation(async () => { order.push('delivery'); return delivery; });
  base.db.loadQueueRows.mockImplementation(async () => { order.push('queue'); return rows(); });
  base.render.mockImplementation(() => { order.push('render'); return payload; });
  base.db.persist.mockImplementation(async () => { order.push('persist'); return { outcome: 'persisted', delivery_id: id }; });
  base.db.authorize.mockImplementation(async () => { order.push('authorize'); return { outcome: 'authorized', delivery_id: id }; });
  base.provider.send.mockImplementation(async () => { order.push('provider'); return { kind: 'accepted', id: 'provider-id' }; });
  const rpc = vi.fn<(name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>>(async (name, _args) => {
    if (name === 'begin_jobs_email_send_attempt') { order.push('acquire'); return { data: { outcome: 'acquired', delivery_id: id }, error: null }; }
    order.push('record'); return { data: { outcome: 'recorded', delivery_id: id }, error: null };
  });
  return { deps: { ...base, guard: createSendGuard(rpc) }, delivery, rpc, order };
}

describe('runSummary outcome gates', () => {
  it.each(['claimed', 'recovered', 'existing'])('continues for %s', async outcome => {
    const { deps } = fixtures(); deps.db.claim.mockResolvedValue({ outcome, delivery_id: id });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('sent');
    expect(deps.provider.send).toHaveBeenCalledTimes(1);
    expect(deps.render).toHaveBeenCalledWith([{ value: 1 }, { value: 2 }], recipient);
  });
  it('finishes without sending for no_items', async () => {
    const { deps } = fixtures(); deps.db.claim.mockResolvedValue({ outcome: 'no_items' });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('no_items');
    expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each(['preference_unavailable', 'needs_sweep', 'slot_missing', 'period_authorized', 'multiple_attempts', 'attempt_changed', 'owned', 'incomplete_attempt', 'fresh_owner_required', 'candidates_changed', 'bind_shortfall', 'unlisted'])('stops claim %s', async outcome => {
    const { deps } = fixtures(); deps.db.claim.mockResolvedValue({ outcome, delivery_id: id });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped');
    expect(deps.db.persist).not.toHaveBeenCalled(); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each([null, {}, { outcome: 3 }, { outcome: 'claimed' }, { outcome: 'claimed', delivery_id: '' }])('rejects malformed claim %j', async value => {
    const { deps } = fixtures(); deps.db.claim.mockResolvedValue(value);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each([null, {}, { swept: 0, skipped_normal: 0, anomalies: 1 }, { swept: -1, skipped_normal: 0, anomalies: 0 }, { swept: 0.5, skipped_normal: 0, anomalies: 0 }])('rejects sweep %j', async value => {
    const { deps } = fixtures(); deps.db.sweep.mockResolvedValue(value);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.db.claim).not.toHaveBeenCalled();
  });
  it.each(['attempt_not_found', 'unstamped_needs_sweep', 'slot_missing', 'identity_anomaly', 'cancelled', 'already_authorized', 'owned', 'stale_refused', 'stale_cancelled', 'lease_expired', 'membership_refused', 'attestation_mismatch', 'partial_payload', 'digest_present', 'unlisted'])('stops persist %s for new payload', async outcome => {
    const { deps } = fixtures(); deps.db.persist.mockResolvedValue({ outcome, delivery_id: id });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.db.authorize).not.toHaveBeenCalled(); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each([null, {}, { outcome: 4 }, { outcome: 'persisted' }, { outcome: 'persisted', delivery_id: 'other' }])('rejects malformed persist %j', async value => {
    const { deps } = fixtures(); deps.db.persist.mockResolvedValue(value);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each(['attempt_not_found', 'unstamped_needs_sweep', 'slot_missing', 'identity_anomaly', 'cancelled', 'owned', 'stale_refused', 'stale_cancelled', 'preference_unavailable', 'lease_expired', 'membership_refused', 'payload_missing', 'digest_mismatch', 'period_authorized', 'unlisted'])('stops authorize %s', async outcome => {
    const { deps } = fixtures(); deps.db.authorize.mockResolvedValue({ outcome, delivery_id: id });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.guard.beginAttempt).not.toHaveBeenCalled(); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each([null, {}, { outcome: 4 }, { outcome: 'authorized' }, { outcome: 'authorized', delivery_id: 'other' }])('rejects malformed authorize %j', async value => {
    const { deps } = fixtures(); deps.db.authorize.mockResolvedValue(value);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each(['authorized', 'already_authorized_same_owner'])('permits %s only through the guard', async outcome => {
    const { deps } = fixtures(); deps.db.authorize.mockResolvedValue({ outcome, delivery_id: id });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('sent'); expect(deps.guard.beginAttempt).toHaveBeenCalledTimes(1); expect(deps.provider.send).toHaveBeenCalledTimes(1);
  });
  it.each([{ globalEnabled: false, emailNotifications: true, frequency: 'daily' }, { globalEnabled: true, emailNotifications: false, frequency: 'daily' }, { globalEnabled: true, emailNotifications: true, frequency: 'weekly' }])('stops at the initial gate', async gate => {
    const { deps } = fixtures(); deps.gate.read.mockResolvedValue(gate);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.db.sweep).not.toHaveBeenCalled();
  });
});

describe('membership, payload and attempt guard', () => {
  it.each(['persisted', 'digest_present'])('reuses stored payload for %s', async outcome => {
    const { deps, delivery } = fixtures(); Object.assign(delivery, { to_address: ' TO ', from_address: ' FROM ', subject: ' S ', html: ' H ', payload_digest: 'digest' });
    deps.db.persist.mockResolvedValue(outcome === 'digest_present' ? { outcome } : { outcome, delivery_id: id });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('sent');
    expect(deps.render).not.toHaveBeenCalled();
    expect(deps.db.persist).toHaveBeenCalledWith(recipient, id, owner, ' TO ', ' FROM ', ' S ', ' H ', ['first', 'second']);
    expect(deps.provider.send).toHaveBeenCalledWith({ to: ' TO ', from: ' FROM ', subject: ' S ', html: ' H ' });
    expect(deps.provider.send).toHaveBeenCalledTimes(1);
  });
  it('stops a partial payload', async () => {
    const { deps, delivery } = fixtures(); delivery.subject = 'partial';
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.render).not.toHaveBeenCalled(); expect(deps.db.persist).not.toHaveBeenCalled();
  });
  it.each(['duplicate_members', 'missing', 'extra', 'duplicate_rows', 'wrong_status', 'wrong_recipient', 'wrong_delivery'])('rejects membership %s', async variant => {
    const { deps, delivery } = fixtures(); const queue = rows();
    if (variant === 'duplicate_members') delivery.member_ids = ['first', 'first'];
    if (variant === 'missing') queue.pop();
    if (variant === 'extra') queue.push({ ...queue[0], id: 'extra' });
    if (variant === 'duplicate_rows') queue[1] = { ...queue[0] };
    if (variant === 'wrong_status') queue[0].status = 'pending';
    if (variant === 'wrong_recipient') queue[0].recipient_id = 'other';
    if (variant === 'wrong_delivery') queue[0].delivery_id = 'other';
    deps.db.loadQueueRows.mockResolvedValue(queue);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.db.persist).not.toHaveBeenCalled(); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each([{ outcome: 'already_started' }, { outcome: 'refused' }, { outcome: 'acquired', deliveryId: 'other', ownerToken: owner, attemptNumber: 1 }, { outcome: 'acquired', deliveryId: id, ownerToken: 'other', attemptNumber: 1 }, { outcome: 'acquired', deliveryId: id, ownerToken: owner, attemptNumber: 2 }, { outcome: 'acquired' }, null])('stops guard %j', async value => {
    const { deps } = fixtures(); deps.guard.beginAttempt.mockResolvedValue(value);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled(); expect(deps.guard.recordResult).not.toHaveBeenCalled();
  });
  it('stops when the guard throws', async () => {
    const { deps } = fixtures(); deps.guard.beginAttempt.mockRejectedValue(new Error('guard'));
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it('does not send an already-authorized result when the guard refuses', async () => {
    const { deps } = fixtures(); deps.db.authorize.mockResolvedValue({ outcome: 'already_authorized_same_owner', delivery_id: id }); deps.guard.beginAttempt.mockResolvedValue({ outcome: 'refused' });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it('stops on stale authorization and on a disabled post-authorize global gate', async () => {
    const first = fixtures(); first.deps.db.authorize.mockResolvedValue({ outcome: 'stale_cancelled' });
    expect((await runSummary(recipient, 'daily', first.deps)).status).toBe('stopped'); expect(first.deps.provider.send).not.toHaveBeenCalled();
    const second = fixtures(); second.deps.gate.read.mockResolvedValueOnce({ globalEnabled: true, emailNotifications: true, frequency: 'daily' }).mockResolvedValueOnce({ globalEnabled: false, emailNotifications: true, frequency: 'daily' });
    expect((await runSummary(recipient, 'daily', second.deps)).status).toBe('stopped'); expect(second.deps.guard.beginAttempt).not.toHaveBeenCalled();
  });
  it('resumes only a complete already-authorized delivery', async () => {
    const { deps, delivery } = fixtures(); delivery.authorized_at = 'set';
    expect((await resumeAuthorized(recipient, id, owner, deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
    Object.assign(delivery, { to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    deps.db.authorize.mockResolvedValue({ outcome: 'already_authorized_same_owner', delivery_id: id });
    expect((await resumeAuthorized(recipient, id, owner, deps)).status).toBe('sent'); expect(deps.db.claim).not.toHaveBeenCalled(); expect(deps.db.persist).not.toHaveBeenCalled(); expect(deps.provider.send).toHaveBeenCalledTimes(1);
  });
});

describe('provider result recording', () => {
  it.each([
    [{ kind: 'accepted', id: 'provider-id' }, 'sent'],
    [{ kind: 'accepted' }, 'send_outcome_unknown'],
    [{ kind: 'accepted', id: '' }, 'send_outcome_unknown'],
    [{ kind: 'rejected', definite: true }, 'failed'],
    [{ kind: 'rejected' }, 'send_outcome_unknown'],
    [{ kind: 'failure' }, 'send_outcome_unknown'],
    [null, 'send_outcome_unknown'],
  ])('maps provider response %#', async (response, expected) => {
    const { deps } = fixtures(); deps.provider.send.mockResolvedValue(response);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe(expected);
    expect(deps.provider.send).toHaveBeenCalledTimes(1); expect(deps.guard.recordResult).toHaveBeenCalledTimes(1);
    expect(deps.guard.recordResult).toHaveBeenCalledWith(id, expected === 'sent' ? { status: 'sent', providerMessageId: 'provider-id' } : { status: expected });
  });
  it('records an unknown result when the provider throws', async () => {
    const { deps } = fixtures(); deps.provider.send.mockRejectedValue(new Error('provider'));
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('send_outcome_unknown'); expect(deps.provider.send).toHaveBeenCalledTimes(1); expect(deps.guard.recordResult).toHaveBeenCalledWith(id, { status: 'send_outcome_unknown' });
  });
  it('returns result_unrecorded without a second send when recording throws', async () => {
    const { deps } = fixtures(); deps.guard.recordResult.mockRejectedValue(new Error('record'));
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('result_unrecorded'); expect(deps.provider.send).toHaveBeenCalledTimes(1); expect(deps.guard.recordResult).toHaveBeenCalledTimes(1);
  });
});

describe('additional grouped sender cases', () => {
  it.each(['other', id])('checks digest_present delivery id %s on reuse', async returnedId => {
    const { deps, delivery } = fixtures();
    Object.assign(delivery, { to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    deps.db.persist.mockResolvedValue({ outcome: 'digest_present', delivery_id: returnedId });
    const result = await runSummary(recipient, 'daily', deps);
    if (returnedId === id) { expect(result.status).toBe('sent'); expect(deps.provider.send).toHaveBeenCalledTimes(1); }
    else { expect(result).toMatchObject({ status: 'stopped', stage: 'persist' }); expect(deps.db.authorize).not.toHaveBeenCalled(); expect(deps.provider.send).not.toHaveBeenCalled(); }
  });
  it.each([
    { swept: 0, skipped_normal: 0, anomalies: 0, outcome: 'x' },
    { swept: 0, anomalies: 0 },
    { swept: '0', skipped_normal: 0, anomalies: 0 },
  ])('rejects an invalid sweep shape %j', async value => {
    const { deps } = fixtures(); deps.db.sweep.mockResolvedValue(value);
    expect(await runSummary(recipient, 'daily', deps)).toMatchObject({ status: 'stopped', stage: 'sweep' });
    expect(deps.db.claim).not.toHaveBeenCalled();
  });
  it.each(['recipient', 'owner', 'count', 'empty', 'non_string', 'null_delivery', 'non_array_rows'])('rejects delivery shape %s', async variant => {
    const { deps, delivery } = fixtures();
    if (variant === 'recipient') delivery.recipient_id = 'other';
    if (variant === 'owner') delivery.owner_token = 'other';
    if (variant === 'count') delivery.item_count = 3;
    if (variant === 'empty') delivery.member_ids = [];
    if (variant === 'non_string') delivery.member_ids = ['first', 42 as unknown as string];
    if (variant === 'null_delivery') deps.db.loadDelivery.mockResolvedValue(null);
    if (variant === 'non_array_rows') deps.db.loadQueueRows.mockResolvedValue(null);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped');
    expect(deps.db.persist).not.toHaveBeenCalled(); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each([{ to: 'to', from: 'from', subject: 'subject' }, { ...payload, html: '' }])('rejects invalid renderer result %j', async value => {
    const { deps } = fixtures(); deps.render.mockReturnValue(value);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.db.persist).not.toHaveBeenCalled();
  });
  it('stops when rendering throws', async () => {
    const { deps } = fixtures(); deps.render.mockImplementation(() => { throw new Error('render'); });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.db.persist).not.toHaveBeenCalled();
  });
  it.each(['gate', 'sweep', 'claim', 'loadDelivery', 'loadQueueRows', 'persist', 'authorize'])('stops when %s rejects', async name => {
    const { deps } = fixtures();
    const calls = { gate: deps.gate.read, sweep: deps.db.sweep, claim: deps.db.claim, loadDelivery: deps.db.loadDelivery, loadQueueRows: deps.db.loadQueueRows, persist: deps.db.persist, authorize: deps.db.authorize };
    calls[name as keyof typeof calls].mockRejectedValue(new Error('dependency'));
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it('stops for an empty owner value and invalid run frequency', async () => {
    const first = fixtures(); first.deps.newToken.mockReturnValue('');
    expect((await runSummary(recipient, 'daily', first.deps)).status).toBe('stopped'); expect(first.deps.provider.send).not.toHaveBeenCalled();
    const second = fixtures();
    expect((await runSummary(recipient, 'off' as 'daily', second.deps)).status).toBe('stopped'); expect(second.deps.provider.send).not.toHaveBeenCalled();
  });
  it('rejects an acquired guard result with an extra key', async () => {
    const { deps } = fixtures(); deps.guard.beginAttempt.mockResolvedValue({ outcome: 'acquired', deliveryId: id, ownerToken: owner, attemptNumber: 1, extra: true });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it.each([
    { globalEnabled: true, emailNotifications: 'true', frequency: 'daily' },
    { globalEnabled: true, emailNotifications: true, frequency: 'off' },
    { globalEnabled: 1, emailNotifications: true, frequency: 'daily' },
  ])('rejects an initial gate shape %j', async gate => {
    const { deps } = fixtures(); deps.gate.read.mockResolvedValue(gate);
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('stopped'); expect(deps.db.sweep).not.toHaveBeenCalled();
  });
  it.each([
    { globalEnabled: true, emailNotifications: false, frequency: 'daily' },
    { globalEnabled: true, emailNotifications: true, frequency: 'off' },
    { globalEnabled: false, emailNotifications: true, frequency: 'daily' },
  ])('stops on the post-authorize gate %j', async gate => {
    const { deps } = fixtures(); deps.gate.read.mockResolvedValueOnce({ globalEnabled: true, emailNotifications: true, frequency: 'daily' }).mockResolvedValueOnce(gate);
    expect(await runSummary(recipient, 'daily', deps)).toMatchObject({ status: 'stopped', stage: 'gate_after_authorize', deliveryId: id });
    expect(deps.guard.beginAttempt).not.toHaveBeenCalled(); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it('records unknown for an accepted response with a non-string id', async () => {
    const { deps } = fixtures(); deps.provider.send.mockResolvedValue({ kind: 'accepted', id: 123 });
    expect((await runSummary(recipient, 'daily', deps)).status).toBe('send_outcome_unknown');
    expect(deps.provider.send).toHaveBeenCalledTimes(1); expect(deps.guard.recordResult).toHaveBeenCalledWith(id, { status: 'send_outcome_unknown' });
  });
  it.each([[{ kind: 'accepted', id: 'provider-id' }, 'sent'], [{ kind: 'failure' }, 'send_outcome_unknown']])('retains the provider status if recording rejects', async (response, outcome) => {
    const { deps } = fixtures(); deps.provider.send.mockResolvedValue(response); deps.guard.recordResult.mockRejectedValue(new Error('record'));
    expect(await runSummary(recipient, 'daily', deps)).toMatchObject({ status: 'result_unrecorded', stage: 'record_result', deliveryId: id, outcome });
    expect(deps.provider.send).toHaveBeenCalledTimes(1); expect(deps.guard.recordResult).toHaveBeenCalledTimes(1);
  });
  it.each(['unauthorized', 'owner', 'payload', 'authorized_outcome', 'missing_id', 'different_id', 'gate_off', 'frequency_off', 'email_off', 'guard'])('refuses resume %s', async variant => {
    const { deps, delivery } = fixtures();
    Object.assign(delivery, { authorized_at: 'set', to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    deps.db.authorize.mockResolvedValue({ outcome: 'already_authorized_same_owner', delivery_id: id });
    if (variant === 'unauthorized') delivery.authorized_at = null;
    if (variant === 'owner') delivery.owner_token = 'other';
    if (variant === 'payload') delivery.html = null;
    if (variant === 'authorized_outcome') deps.db.authorize.mockResolvedValue({ outcome: 'authorized', delivery_id: id });
    if (variant === 'missing_id') deps.db.authorize.mockResolvedValue({ outcome: 'already_authorized_same_owner' });
    if (variant === 'different_id') deps.db.authorize.mockResolvedValue({ outcome: 'already_authorized_same_owner', delivery_id: 'other' });
    if (variant === 'gate_off') deps.gate.read.mockResolvedValue({ globalEnabled: false, emailNotifications: true, frequency: 'daily' });
    if (variant === 'frequency_off') deps.gate.read.mockResolvedValue({ globalEnabled: true, emailNotifications: true, frequency: 'off' });
    if (variant === 'email_off') deps.gate.read.mockResolvedValue({ globalEnabled: true, emailNotifications: false, frequency: 'daily' });
    if (variant === 'guard') deps.guard.beginAttempt.mockResolvedValue({ outcome: 'refused' });
    expect((await resumeAuthorized(recipient, id, owner, deps)).status).toBe('stopped'); expect(deps.provider.send).not.toHaveBeenCalled();
  });
  it('records an unknown provider result on resume', async () => {
    const { deps, delivery } = fixtures();
    Object.assign(delivery, { authorized_at: 'set', to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    deps.db.authorize.mockResolvedValue({ outcome: 'already_authorized_same_owner', delivery_id: id }); deps.provider.send.mockResolvedValue({ kind: 'unknown' });
    expect((await resumeAuthorized(recipient, id, owner, deps)).status).toBe('send_outcome_unknown');
    expect(deps.provider.send).toHaveBeenCalledTimes(1); expect(deps.guard.recordResult).toHaveBeenCalledWith(id, { status: 'send_outcome_unknown' });
  });
});

describe('sender with the real guard adapter and fake RPC', () => {
  it.each(['already_started', 'error', 'malformed'])('stops before provider on acquisition %s', async variant => {
    const f = realGuardFixtures();
    f.rpc.mockResolvedValueOnce(variant === 'already_started' ? { data: { outcome: 'already_started' }, error: null } : variant === 'error' ? { data: null, error: 'error' } : { data: { outcome: 'acquired' }, error: null });
    expect((await runSummary(recipient, 'daily', f.deps)).status).toBe('stopped'); expect(f.deps.provider.send).not.toHaveBeenCalled();
  });
  it.each(['refused', 'rejected', 'malformed'])('reports an unrecorded result for %s', async variant => {
    const f = realGuardFixtures(); f.rpc.mockResolvedValueOnce({ data: { outcome: 'acquired', delivery_id: id }, error: null });
    if (variant === 'rejected') f.rpc.mockRejectedValueOnce(new Error('rpc'));
    else f.rpc.mockResolvedValueOnce({ data: variant === 'refused' ? { outcome: 'record_refused' } : { outcome: 'recorded' }, error: null });
    expect((await runSummary(recipient, 'daily', f.deps)).status).toBe('result_unrecorded'); expect(f.deps.provider.send).toHaveBeenCalledTimes(1);
  });
  it('records the exact fresh-send stage order and sent arguments', async () => {
    const f = realGuardFixtures(); await runSummary(recipient, 'daily', f.deps);
    expect(f.order).toEqual(['gate', 'sweep', 'claim', 'delivery', 'queue', 'render', 'persist', 'authorize', 'gate', 'acquire', 'provider', 'record']);
    expect(f.rpc).toHaveBeenNthCalledWith(1, 'begin_jobs_email_send_attempt', { p_delivery_id: id, p_owner_token: owner });
    expect(f.rpc).toHaveBeenNthCalledWith(2, 'record_jobs_email_send_result', { p_delivery_id: id, p_owner_token: owner, p_status: 'sent', p_provider_message_id: 'provider-id' });
  });
  it('records resume order without sweep, claim or persist and maps unknown to null', async () => {
    const f = realGuardFixtures(); Object.assign(f.delivery, { authorized_at: 'set', to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    f.deps.db.authorize.mockImplementation(async () => { f.order.push('authorize'); return { outcome: 'already_authorized_same_owner', delivery_id: id }; });
    f.deps.provider.send.mockImplementation(async () => { f.order.push('provider'); return { kind: 'unknown' }; });
    await resumeAuthorized(recipient, id, owner, f.deps);
    expect(f.order).toEqual(['gate', 'delivery', 'queue', 'authorize', 'gate', 'acquire', 'provider', 'record']);
    expect(f.deps.db.sweep).not.toHaveBeenCalled(); expect(f.deps.db.claim).not.toHaveBeenCalled(); expect(f.deps.db.persist).not.toHaveBeenCalled();
    expect(f.rpc).toHaveBeenNthCalledWith(2, 'record_jobs_email_send_result', { p_delivery_id: id, p_owner_token: owner, p_status: 'send_outcome_unknown', p_provider_message_id: null });
  });
  it('does not acquire or send after failed resume reauthorization', async () => {
    const f = realGuardFixtures(); Object.assign(f.delivery, { authorized_at: 'set', to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    f.deps.db.authorize.mockResolvedValue({ outcome: 'owned' }); await resumeAuthorized(recipient, id, owner, f.deps);
    expect(f.rpc).not.toHaveBeenCalled(); expect(f.deps.provider.send).not.toHaveBeenCalled();
  });
});

describe('asynchronous rendering and provider preparation', () => {
  it('awaits a fresh renderer and forwards the recipient', async () => {
    const f = realGuardFixtures(); f.deps.render.mockResolvedValue(payload);
    await runSummary(recipient, 'daily', f.deps);
    expect(f.deps.render).toHaveBeenCalledWith([{ value: 1 }, { value: 2 }], recipient);
    expect(f.deps.db.persist).toHaveBeenCalledWith(recipient, id, owner, payload.to, payload.from, payload.subject, payload.html, ['first', 'second']);
  });
  it.each(['throws', 'rejects'])('stops before persist when rendering %s', async variant => {
    const f = realGuardFixtures();
    if (variant === 'throws') f.deps.render.mockImplementation(() => { throw new Error('render'); });
    else f.deps.render.mockRejectedValue(new Error('render'));
    expect((await runSummary(recipient, 'daily', f.deps)).status).toBe('stopped'); expect(f.deps.db.persist).not.toHaveBeenCalled();
  });
  it('continues when prepare is absent', async () => {
    const f = realGuardFixtures(); await runSummary(recipient, 'daily', f.deps);
    expect(f.rpc).toHaveBeenCalledTimes(2); expect(f.deps.provider.send).toHaveBeenCalledTimes(1);
  });
  it.each([null, 'not a function'])('stops before acquisition for non-function prepare', async value => {
    const f = realGuardFixtures(); Reflect.set(f.deps.provider, 'prepare', value);
    expect(await runSummary(recipient, 'daily', f.deps)).toMatchObject({ status: 'stopped', stage: 'prepare' });
    expect(f.rpc).not.toHaveBeenCalled(); expect(f.deps.provider.send).not.toHaveBeenCalled();
  });
  it('continues after exactly one successful preparation', async () => {
    const f = realGuardFixtures(); const prepare = vi.fn().mockResolvedValue({ ok: true });
    await runSummary(recipient, 'daily', { ...f.deps, provider: { ...f.deps.provider, prepare } });
    expect(prepare).toHaveBeenCalledTimes(1); expect(f.rpc).toHaveBeenCalledTimes(2); expect(f.deps.provider.send).toHaveBeenCalledTimes(1);
  });
  it.each(['false', 'non_object', 'string', 'throws'])('stops before acquisition when prepare is %s', async variant => {
    const f = realGuardFixtures(); const prepare = vi.fn();
    if (variant === 'throws') prepare.mockRejectedValue(new Error('prepare'));
    else prepare.mockResolvedValue(variant === 'false' ? { ok: false } : variant === 'string' ? { ok: 'true' } : null);
    expect(await runSummary(recipient, 'daily', { ...f.deps, provider: { ...f.deps.provider, prepare } })).toMatchObject({ status: 'stopped', stage: 'prepare' });
    expect(prepare).toHaveBeenCalledTimes(1); expect(f.rpc).not.toHaveBeenCalled(); expect(f.deps.provider.send).not.toHaveBeenCalled();
  });
  it('prepares after resume reauthorization and sends the stored payload', async () => {
    const f = realGuardFixtures(); Object.assign(f.delivery, { authorized_at: 'set', to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    f.deps.db.authorize.mockImplementation(async () => { f.order.push('authorize'); return { outcome: 'already_authorized_same_owner', delivery_id: id }; });
    const prepare = vi.fn(async () => { f.order.push('prepare'); return { ok: true }; });
    await resumeAuthorized(recipient, id, owner, { ...f.deps, provider: { ...f.deps.provider, prepare } });
    expect(f.order).toEqual(['gate', 'delivery', 'queue', 'authorize', 'gate', 'prepare', 'acquire', 'provider', 'record']);
    expect(prepare).toHaveBeenCalledTimes(1); expect(f.deps.render).not.toHaveBeenCalled(); expect(f.deps.provider.send).toHaveBeenCalledWith(payload);
  });
  it('does not prepare on an unauthorized resume response', async () => {
    const f = realGuardFixtures(); Object.assign(f.delivery, { authorized_at: 'set', to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    f.deps.db.authorize.mockResolvedValue({ outcome: 'authorized', delivery_id: id }); const prepare = vi.fn().mockResolvedValue({ ok: true });
    expect((await resumeAuthorized(recipient, id, owner, { ...f.deps, provider: { ...f.deps.provider, prepare } })).status).toBe('stopped');
    expect(prepare).not.toHaveBeenCalled(); expect(f.rpc).not.toHaveBeenCalled(); expect(f.deps.provider.send).not.toHaveBeenCalled();
  });
});

describe('saved payload acquisition refusals', () => {
  it.each([{ scenario: 'saved frequency mismatch' }, { scenario: 'Off then On old payload' }])('stops on mocked acquisition refusal: $scenario', async () => {
    const f = realGuardFixtures();
    Object.assign(f.delivery, { authorized_at: 'set', to_address: payload.to, from_address: payload.from, subject: payload.subject, html: payload.html, payload_digest: 'digest' });
    const saved = { ...f.delivery, member_ids: [...f.delivery.member_ids] };
    const recordResult = vi.fn(f.deps.guard.recordResult);
    const deps = { ...f.deps, guard: { ...f.deps.guard, recordResult } };
    f.deps.db.authorize.mockResolvedValue({ outcome: 'already_authorized_same_owner', delivery_id: id });
    f.rpc.mockResolvedValueOnce({ data: { outcome: 'already_started' }, error: null });
    expect(await resumeAuthorized(recipient, id, owner, deps)).toMatchObject({ status: 'stopped', stage: 'begin_attempt', outcome: 'already_started' });
    expect(f.deps.gate.read).toHaveBeenCalledTimes(2);
    expect(f.rpc).toHaveBeenCalledTimes(1);
    expect(f.deps.provider.send).not.toHaveBeenCalled();
    expect(recordResult).not.toHaveBeenCalled();
    expect(f.delivery).toEqual(saved);
  });
});
