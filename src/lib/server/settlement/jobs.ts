import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "#lib/server/db/schema.ts";
import { buildHoldExpiredNotifications } from "#lib/server/email.ts";
import { releaseExpiredHolds, type ReleasedHold } from "./expiry";

/**
 * Settlement expiry with atomic notifications. Production wiring lives in
 * `#lib/server/jobs.ts` (D1 lease + outbox drain, ticked from hooks and the
 * beeking-jobs-cron Worker); this entry stays for tests/callers that want
 * expiry only. The optional `onReleased` callback is kept for compatibility
 * but notifications no longer depend on it — they commit with the cancel.
 */
export async function runSettlementJobs(
  db: LibSQLDatabase<typeof schema>,
  now: number = Date.now(),
  onReleased?: (released: readonly ReleasedHold[]) => Promise<void>,
): Promise<ReleasedHold[]> {
  return releaseExpiredHolds(db, now, onReleased, (order, previous) =>
    buildHoldExpiredNotifications(order, previous),
  );
}
