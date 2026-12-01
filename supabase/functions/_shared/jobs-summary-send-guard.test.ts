import { describe, expect, it, vi } from 'vitest';
import { createSendGuard } from './jobs-summary-send-guard';

const id = 'delivery';
const owner = 'owner';
const acquired = (deliveryId = id) => ({ data: { outcome: 'acquired', delivery_id: deliveryId }, error: null });
const recorded = (deliveryId = id) => ({ data: { outcome: 'recorded', delivery_id: deliveryId }, error: null });
const invalidData = [null, 'scalar', [], {}, { outcome: 'acquired' }, { outcome: 'acquired', delivery_id: 'other' }, { outcome: 'acquired', delivery_id: id, extra: true }, { outcome: 'already_started', extra: true }];

describe('send guard acquisition', () => {
  it('acquires with exact RPC arguments and four-key result', async () => {
    const rpc = vi.fn().mockResolvedValue(acquired()); const guard = createSendGuard(rpc);
    await expect(guard.beginAttempt({ deliveryId: id, ownerToken: owner })).resolves.toEqual({ outcome: 'acquired', deliveryId: id, ownerToken: owner, attemptNumber: 1 });
    expect(rpc).toHaveBeenCalledOnce(); expect(rpc).toHaveBeenCalledWith('begin_jobs_email_send_attempt', { p_delivery_id: id, p_owner_token: owner });
  });
  it('returns already_started', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { outcome: 'already_started' }, error: null });
    await expect(createSendGuard(rpc).beginAttempt({ deliveryId: id, ownerToken: owner })).resolves.toEqual({ outcome: 'already_started' });
  });
  it.each(invalidData)('rejects malformed acquisition data %j', async data => {
    const rpc = vi.fn().mockResolvedValue({ data, error: null });
    await expect(createSendGuard(rpc).beginAttempt({ deliveryId: id, ownerToken: owner })).rejects.toThrow();
  });
  it.each([null, 'scalar', { data: null, error: null }, { data: { outcome: 'acquired', delivery_id: id }, error: 'error' }])('rejects invalid acquisition response %j', async response => {
    const rpc = vi.fn().mockResolvedValue(response);
    await expect(createSendGuard(rpc).beginAttempt({ deliveryId: id, ownerToken: owner })).rejects.toThrow();
  });
  it.each([{ deliveryId: '', ownerToken: owner }, { deliveryId: id, ownerToken: '' }, { deliveryId: id, ownerToken: owner, extra: true }])('rejects invalid input %j without calling RPC', async input => {
    const rpc = vi.fn();
    await expect(createSendGuard(rpc).beginAttempt(input)).rejects.toThrow(); expect(rpc).not.toHaveBeenCalled();
  });
  it('propagates an RPC rejection', async () => {
    const rpc = vi.fn().mockRejectedValue(new Error('rpc'));
    await expect(createSendGuard(rpc).beginAttempt({ deliveryId: id, ownerToken: owner })).rejects.toThrow();
  });
});

describe('send guard result recording', () => {
  it('records sent with the provider message id', async () => {
    const rpc = vi.fn().mockResolvedValueOnce(acquired()).mockResolvedValueOnce(recorded()); const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: id, ownerToken: owner });
    await expect(guard.recordResult(id, { status: 'sent', providerMessageId: 'message' })).resolves.toBeUndefined();
    expect(rpc).toHaveBeenNthCalledWith(2, 'record_jobs_email_send_result', { p_delivery_id: id, p_owner_token: owner, p_status: 'sent', p_provider_message_id: 'message' });
  });
  it.each(['failed', 'send_outcome_unknown'] as const)('records %s with a null provider id', async status => {
    const rpc = vi.fn().mockResolvedValueOnce(acquired()).mockResolvedValueOnce(recorded()); const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: id, ownerToken: owner });
    await expect(guard.recordResult(id, { status })).resolves.toBeUndefined();
    expect(rpc).toHaveBeenNthCalledWith(2, 'record_jobs_email_send_result', { p_delivery_id: id, p_owner_token: owner, p_status: status, p_provider_message_id: null });
  });
  it('rejects a foreign result without calling RPC', async () => {
    const rpc = vi.fn(); const guard = createSendGuard(rpc);
    await expect(guard.recordResult(id, { status: 'failed' })).rejects.toThrow(); expect(rpc).not.toHaveBeenCalled();
  });
  it('consumes the binding after recording', async () => {
    const rpc = vi.fn().mockResolvedValueOnce(acquired()).mockResolvedValueOnce(recorded()); const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: id, ownerToken: owner }); await guard.recordResult(id, { status: 'failed' });
    await expect(guard.recordResult(id, { status: 'failed' })).rejects.toThrow(); expect(rpc).toHaveBeenCalledTimes(2);
  });
  it.each([null, 'scalar', [], {}, { outcome: 'record_refused' }, { outcome: 'recorded' }, { outcome: 'recorded', delivery_id: 'other' }, { outcome: 'recorded', delivery_id: id, extra: true }])('rejects invalid recording data %j and consumes the binding', async data => {
    const rpc = vi.fn().mockResolvedValueOnce(acquired()).mockResolvedValueOnce({ data, error: null }); const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: id, ownerToken: owner });
    await expect(guard.recordResult(id, { status: 'failed' })).rejects.toThrow();
    await expect(guard.recordResult(id, { status: 'failed' })).rejects.toThrow(); expect(rpc).toHaveBeenCalledTimes(2);
  });
  it.each([null, 'scalar', { data: recorded().data, error: 'error' }])('rejects invalid record response %j', async response => {
    const rpc = vi.fn().mockResolvedValueOnce(acquired()).mockResolvedValueOnce(response); const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: id, ownerToken: owner });
    await expect(guard.recordResult(id, { status: 'failed' })).rejects.toThrow();
  });
  it('propagates a recording RPC rejection and consumes the binding', async () => {
    const rpc = vi.fn().mockResolvedValueOnce(acquired()).mockRejectedValueOnce(new Error('rpc')); const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: id, ownerToken: owner });
    await expect(guard.recordResult(id, { status: 'failed' })).rejects.toThrow();
    await expect(guard.recordResult(id, { status: 'failed' })).rejects.toThrow(); expect(rpc).toHaveBeenCalledTimes(2);
  });
  it.each([{ status: 'unknown' }, { status: 'failed', providerMessageId: 'message' }, { status: 'sent' }, { status: 'sent', providerMessageId: '' }, { status: 'failed', extra: true }])('rejects invalid result shape %j before calling RPC', async result => {
    const rpc = vi.fn().mockResolvedValue(acquired()); const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: id, ownerToken: owner });
    await expect(guard.recordResult(id, result as Parameters<typeof guard.recordResult>[1])).rejects.toThrow(); expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('tracks interleaved deliveries independently', async () => {
    const rpc = vi.fn().mockResolvedValueOnce(acquired('a')).mockResolvedValueOnce(acquired('b')).mockResolvedValueOnce(recorded('b')).mockResolvedValueOnce(recorded('a'));
    const guard = createSendGuard(rpc);
    await guard.beginAttempt({ deliveryId: 'a', ownerToken: 'owner-a' }); await guard.beginAttempt({ deliveryId: 'b', ownerToken: 'owner-b' });
    await guard.recordResult('b', { status: 'failed' }); await guard.recordResult('a', { status: 'sent', providerMessageId: 'message-a' });
    expect(rpc).toHaveBeenNthCalledWith(3, 'record_jobs_email_send_result', { p_delivery_id: 'b', p_owner_token: 'owner-b', p_status: 'failed', p_provider_message_id: null });
    expect(rpc).toHaveBeenNthCalledWith(4, 'record_jobs_email_send_result', { p_delivery_id: 'a', p_owner_token: 'owner-a', p_status: 'sent', p_provider_message_id: 'message-a' });
  });
});
