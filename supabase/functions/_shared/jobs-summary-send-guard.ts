// Transport is Supabase RPC; the caller wires the service-role client.
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
export type SendGuard = {
  beginAttempt(input: { deliveryId: string; ownerToken: string }): Promise<unknown>;
  recordResult(deliveryId: string, result: { status: 'sent' | 'failed' | 'send_outcome_unknown'; providerMessageId?: string }): Promise<unknown>;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

function dataFor(response: unknown): Record<string, unknown> {
  if (!isObject(response) || response.error != null || !isObject(response.data)) throw new Error('Invalid RPC response');
  return response.data;
}

export function createSendGuard(rpc: Rpc): SendGuard {
  const bindings = new Map<string, string>();
  return {
    async beginAttempt(input) {
      if (!isObject(input) || Object.keys(input).length !== 2 || !Object.prototype.hasOwnProperty.call(input, 'deliveryId') || !Object.prototype.hasOwnProperty.call(input, 'ownerToken') || !nonempty(input.deliveryId) || !nonempty(input.ownerToken)) throw new Error('Invalid attempt input');
      const { deliveryId, ownerToken } = input;
      const data = dataFor(await rpc('begin_jobs_email_send_attempt', { p_delivery_id: deliveryId, p_owner_token: ownerToken }));
      if (Object.keys(data).length === 1 && Object.prototype.hasOwnProperty.call(data, 'outcome') && data.outcome === 'already_started') return { outcome: 'already_started' };
      if (Object.keys(data).length !== 2 || !Object.prototype.hasOwnProperty.call(data, 'outcome') || !Object.prototype.hasOwnProperty.call(data, 'delivery_id') || data.outcome !== 'acquired' || typeof data.delivery_id !== 'string' || data.delivery_id !== deliveryId) throw new Error('Invalid acquisition result');
      bindings.set(deliveryId, ownerToken);
      return { outcome: 'acquired', deliveryId, ownerToken, attemptNumber: 1 };
    },
    async recordResult(deliveryId, result) {
      if (!isObject(result) || !Object.prototype.hasOwnProperty.call(result, 'status')) throw new Error('Invalid result');
      const sent = result.status === 'sent';
      if (sent ? Object.keys(result).length !== 2 || !Object.prototype.hasOwnProperty.call(result, 'providerMessageId') || !nonempty(result.providerMessageId) : (result.status !== 'failed' && result.status !== 'send_outcome_unknown') || Object.keys(result).length !== 1 || Object.prototype.hasOwnProperty.call(result, 'providerMessageId')) throw new Error('Invalid result');
      const ownerToken = bindings.get(deliveryId);
      if (ownerToken === undefined) throw new Error('No acquired attempt');
      bindings.delete(deliveryId);
      const data = dataFor(await rpc('record_jobs_email_send_result', { p_delivery_id: deliveryId, p_owner_token: ownerToken, p_status: result.status, p_provider_message_id: sent ? result.providerMessageId : null }));
      if (Object.keys(data).length !== 2 || !Object.prototype.hasOwnProperty.call(data, 'outcome') || !Object.prototype.hasOwnProperty.call(data, 'delivery_id') || data.outcome !== 'recorded' || typeof data.delivery_id !== 'string' || data.delivery_id !== deliveryId) throw new Error('Invalid record result');
    },
  };
}
