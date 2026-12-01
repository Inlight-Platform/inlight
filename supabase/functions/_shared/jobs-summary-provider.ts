import { Resend } from 'npm:resend@4.0.0';
import type { Dependencies } from './jobs-summary-sender.ts';

export type SummaryProvider = Dependencies['provider'] & { prepare(): Promise<{ ok: boolean }> };

export function createSummaryProvider(): SummaryProvider {
  return {
    async prepare() {
      const key = Deno.env.get('RESEND_API_KEY');
      return { ok: typeof key === 'string' && key.length > 0 };
    },
    async send(payload) {
      const key = Deno.env.get('RESEND_API_KEY');
      if (typeof key !== 'string' || key.length === 0) return { kind: 'rejected', definite: true };
      const resend = new Resend(key);
      const result: unknown = await resend.emails.send({ from: payload.from, to: [payload.to], subject: payload.subject, html: payload.html });
      if (typeof result === 'object' && result !== null && !Array.isArray(result)) {
        const response = result as Record<string, unknown>;
        if (response.error === null && typeof response.data === 'object' && response.data !== null && !Array.isArray(response.data)) {
          const id = (response.data as Record<string, unknown>).id;
          if (typeof id === 'string' && id.length > 0) return { kind: 'accepted', id };
        }
      }
      return { kind: 'unknown' };
    },
  };
}
