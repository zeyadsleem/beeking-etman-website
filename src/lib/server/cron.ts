/**
 * Legacy cron skeleton (abandoned-cart recovery, not implemented).
 *
 * Hold expiry + outbox delivery are wired for real in `#lib/server/jobs.ts`,
 * ticked by the standalone `workers/beeking-jobs-cron/` Worker (Pages has no
 * cron runtime) and opportunistically from hooks. This handler remains only
 * as the abandoned-cart placeholder.
 */

import type { ScheduledEvent, ExecutionContext } from "@cloudflare/workers-types";

interface ScheduledEnv {
  DB: unknown;
  EMAIL: unknown;
}

/**
 * Entry point for the cron-triggered Worker. Currently logs and no-ops.
 * Phase 6 will implement abandoned-cart detection and recovery emails here.
 */
export async function handleCronTrigger(
  event: ScheduledEvent,
  env: ScheduledEnv,
  ctx: ExecutionContext,
): Promise<void> {
  console.log("[cron] scheduled event received at", new Date(event.scheduledTime).toISOString());

  // Phase 6: abandoned-cart recovery
  // 1. Query D1 for carts last updated > 2 hours ago with no completed order
  // 2. For each abandoned cart, send a recovery email via the EMAIL binding
  // 3. Log results: carts found, emails sent, errors
  ctx.waitUntil(
    (async () => {
      console.log("[cron] no-op — abandoned-cart recovery not yet implemented");
    })(),
  );
}
