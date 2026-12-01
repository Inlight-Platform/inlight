import { createJobsSummaryEntry } from '../_shared/jobs-summary-entry.ts';
import { createJobsSummaryOrchestration } from '../_shared/jobs-summary-orchestration.ts';
import { createSummaryDbClient } from '../_shared/jobs-summary-db-client.ts';
import { runSummary, resumeAuthorized } from '../_shared/jobs-summary-sender.ts';

export async function handler(req: Request): Promise<Response> {
  let orchestration: ReturnType<typeof createJobsSummaryOrchestration> | undefined;
  const lazy = () => orchestration ??= createJobsSummaryOrchestration({ createDbClient: createSummaryDbClient, newToken: () => crypto.randomUUID(), runSummary, resumeAuthorized });
  try {
    const entry = createJobsSummaryEntry({
      readEnv: name => Deno.env.get(name), now: () => new Date(),
      enumerate: set => lazy().enumerate(set),
      invoke: (recipient, frequency) => lazy().invoke(recipient, frequency),
      budgetMs: 100000,
    });
    return await entry(req);
  } finally {
    if (orchestration) { try { await orchestration.releaseRuns(); } catch { /* Lease expiry remains the backstop. */ } }
  }
}

Deno.serve(handler);
