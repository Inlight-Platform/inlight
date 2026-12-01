import { describe, expect, it, vi } from 'vitest';
import { createSummaryDb } from './jobs-summary-db';

function fixtures() {
  const client = {
    rpc: vi.fn().mockResolvedValue({ data: {}, error: null }),
    selectOne: vi.fn().mockResolvedValue({ data: {}, error: null }),
    selectMany: vi.fn().mockResolvedValue({ data: [], error: null }),
    readGlobalEnabled: vi.fn().mockResolvedValue(true),
  };
  return { client, adapter: createSummaryDb(client) };
}

describe('summary database gate', () => {
  it('maps profile columns into the exact gate shape', async () => {
    const { client, adapter } = fixtures();
    client.selectOne.mockResolvedValue({ data: { email_notifications: true, jobs_email_frequency: 'daily', extra: 1 }, error: null });
    await expect(adapter.gate.read('recipient')).resolves.toEqual({ globalEnabled: true, emailNotifications: true, frequency: 'daily' });
    expect(client.selectOne).toHaveBeenCalledWith('profiles', 'email_notifications,jobs_email_frequency', { user_id: 'recipient' });
    expect(client.readGlobalEnabled).toHaveBeenCalledOnce();
  });
  it.each([{ data: {}, error: 'error' }, null, 'scalar', { data: null, error: null }, { data: [], error: null }])('rejects invalid profile response %j', async response => {
    const { client, adapter } = fixtures(); client.selectOne.mockResolvedValue(response);
    await expect(adapter.gate.read('recipient')).rejects.toThrow(); expect(client.readGlobalEnabled).not.toHaveBeenCalled();
  });
  it('propagates global flag read rejection', async () => {
    const { client, adapter } = fixtures(); client.readGlobalEnabled.mockRejectedValue(new Error('flag'));
    await expect(adapter.gate.read('recipient')).rejects.toThrow();
  });
});

describe('summary database RPCs', () => {
  const cases = [
    { name: 'sweep', fn: 'sweep_jobs_email_summary', args: { p_recipient_id: 'recipient' }, call: (db: ReturnType<typeof createSummaryDb>['db']) => db.sweep('recipient') },
    { name: 'claim', fn: 'claim_jobs_email_summary', args: { p_recipient_id: 'recipient', p_frequency: 'daily', p_owner_token: 'owner' }, call: (db: ReturnType<typeof createSummaryDb>['db']) => db.claim('recipient', 'daily', 'owner') },
    { name: 'persist', fn: 'persist_jobs_email_summary', args: { p_recipient_id: 'recipient', p_delivery_id: 'delivery', p_owner_token: 'owner', p_to_address: 'to', p_from_address: 'from', p_subject: 'subject', p_html: 'html', p_attestation: ['member'] }, call: (db: ReturnType<typeof createSummaryDb>['db']) => db.persist('recipient', 'delivery', 'owner', 'to', 'from', 'subject', 'html', ['member']) },
    { name: 'authorize', fn: 'authorize_jobs_email_summary', args: { p_recipient_id: 'recipient', p_delivery_id: 'delivery', p_owner_token: 'owner' }, call: (db: ReturnType<typeof createSummaryDb>['db']) => db.authorize('recipient', 'delivery', 'owner') },
  ];
  it.each(cases)('$name sends exact arguments and returns the identical data', async ({ fn, args, call }) => {
    const { client, adapter } = fixtures(); const data = { outcome: 'unchanged', delivery_id: 'delivery' };
    client.rpc.mockResolvedValue({ data, error: null });
    expect(await call(adapter.db)).toBe(data); expect(client.rpc).toHaveBeenCalledWith(fn, args);
  });
  it.each(cases)('$name throws on an error response', async ({ call }) => {
    const { client, adapter } = fixtures(); client.rpc.mockResolvedValue({ data: null, error: 'error' });
    await expect(call(adapter.db)).rejects.toThrow();
  });
  it.each(cases)('$name propagates RPC rejection', async ({ call }) => {
    const { client, adapter } = fixtures(); const error = new Error('rpc'); client.rpc.mockRejectedValue(error);
    await expect(call(adapter.db)).rejects.toBe(error);
  });
});

describe('summary database selections and IDs', () => {
  it('loads the delivery unchanged with exact selection arguments', async () => {
    const { client, adapter } = fixtures(); const data = { id: 'delivery', recipient_id: 'recipient' };
    client.selectOne.mockResolvedValue({ data, error: null });
    expect(await adapter.db.loadDelivery('delivery')).toBe(data);
    expect(client.selectOne).toHaveBeenCalledWith('jobs_email_summary_delivery', '*', { id: 'delivery' });
  });
  it('loads queue rows unchanged, including an empty array', async () => {
    const { client, adapter } = fixtures(); const data: unknown[] = []; const ids = ['one', 'two'];
    client.selectMany.mockResolvedValue({ data, error: null });
    expect(await adapter.db.loadQueueRows(ids)).toBe(data);
    expect(client.selectMany).toHaveBeenCalledWith('jobs_email_summary_queue', '*', { column: 'id', values: ids });
  });
  it.each(['delivery', 'queue'] as const)('%s selection throws on error and propagates rejection', async which => {
    const { client, adapter } = fixtures(); const mock = which === 'delivery' ? client.selectOne : client.selectMany;
    const call = () => which === 'delivery' ? adapter.db.loadDelivery('delivery') : adapter.db.loadQueueRows(['one']);
    mock.mockResolvedValueOnce({ data: null, error: 'error' }); await expect(call()).rejects.toThrow();
    const error = new Error('select'); mock.mockRejectedValueOnce(error); await expect(call()).rejects.toBe(error);
  });
  it('generates distinct UUID-shaped values', () => {
    const { adapter } = fixtures(); const first = adapter.newToken(); const second = adapter.newToken();
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(first).toMatch(uuid); expect(second).toMatch(uuid); expect(first).not.toBe(second);
  });
});
