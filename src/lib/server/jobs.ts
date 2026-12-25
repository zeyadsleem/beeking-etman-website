/**
 * Background jobs: hold expiry + outbox drain.
 *
 * Cloudflare Pages has no cron runtime, so jobs run opportunistically from
 * `hooks.server.ts` (background, after the response) and are guaranteed a
 * tick every 5 minutes by the standalone cron Worker in
 * `workers/beeking-jobs-cron/` which simply fetches the site. The authority
 * against duplicate/concurrent runs is a D1 lease row claimed with one
 * conditional upsert — isolate memory only throttles how often we *try* to
 * claim, it is never the guard itself. Expiry notifications are inserted in
 * the same batch as each cancellation; the outbox drain then delivers due
 * rows under per-row claim/lease (see outbox.ts). A missing EMAIL binding
 * leaves rows pending, never marked sent.
 */
import { and, gte, ne, sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "#lib/server/db/schema.ts";
import {
  buildHoldExpiredNotifications,
  buildOrderConfirmationNotifications,
  enqueueNotifications,
  flushOutbox,
  type FlushResult,
} from "#lib/server/email.ts";
import { releaseExpiredHolds, type ReleasedHold } from "#lib/server/settlement/expiry.ts";

/** Minimum spacing between job runs, enforced by the D1 lease. */
export const JOBS_INTERVAL_MS = 4 * 60_000;
/** Per-isolate attempt throttle (the DB lease stays authoritative). */
const CLAIM_ATTEMPT_THROTTLE_MS = 60_000;

let lastClaimAttemptAt = 0;

export interface JobsResult {
  ran: boolean;
  released: ReleasedHold[];
  flush: FlushResult & { skippedNoBinding: boolean };
}

/**
 * Atomically claim the jobs lease. Returns true for exactly one runner per
 * interval window, across all isolates: the upsert only updates when the
 * previous lease has expired, and RETURNING reports whether we won.
 */
export async function claimJobsLease(
  db: LibSQLDatabase<typeof schema>,
  now: number,
  intervalMs: number = JOBS_INTERVAL_MS,
): Promise<boolean> {
  const won = await db
    .insert(schema.jobLease)
    .values({ name: "settlement-outbox", lockedUntil: now + intervalMs })
    .onConflictDoUpdate({
      target: schema.jobLease.name,
      set: { lockedUntil: now + intervalMs },
      setWhere: sql`${schema.jobLease.lockedUntil} <= ${now}`,
    })
    .returning({ name: schema.jobLease.name });
  return won.length === 1;
}

/** Run expiry + outbox drain once (caller holds the lease or tests directly). */
export async function runJobs(
  db: LibSQLDatabase<typeof schema>,
  now: number = Date.now(),
): Promise<Omit<JobsResult, "ran">> {
  const released = await releaseExpiredHolds(db, now, undefined, (order, previous) =>
    buildHoldExpiredNotifications(order, previous),
  );
  // Reconcile order confirmations lost to a crash between order creation
  // and enqueue (checkout cannot build the email inside its stock batch).
  // Idempotency keys make this a no-op when the row already exists; the
  // 48h window keeps legacy orders from getting stale confirmations.
  const recent = await db
    .select({ id: schema.order.id })
    .from(schema.order)
    .where(
      and(
        gte(schema.order.createdAt, now - 48 * 60 * 60_000),
        ne(schema.order.status, "cancelled"),
      ),
    )
    .limit(25);
  for (const order of recent) {
    await enqueueNotifications(db, await buildOrderConfirmationNotifications(db, order.id));
  }
  const flush = await flushOutbox(db, { now });
  return { released, flush };
}

/**
 * Opportunistic entry point from hooks: cheap no-op unless the DB lease is
 * claimable. Never throws into the request path.
 */
export async function maybeRunJobs(
  db: LibSQLDatabase<typeof schema>,
  now: number = Date.now(),
): Promise<JobsResult> {
  const idle: JobsResult = {
    ran: false,
    released: [],
    flush: { claimed: 0, sent: 0, failed: 0, dead: 0, skippedNoBinding: false },
  };
  if (now - lastClaimAttemptAt < CLAIM_ATTEMPT_THROTTLE_MS) return idle;
  lastClaimAttemptAt = now;
  try {
    if (!(await claimJobsLease(db, now))) return idle;
    const { released, flush } = await runJobs(db, now);
    if (released.length > 0 || flush.claimed > 0) {
      console.log("[jobs] released holds", released.length, "outbox", flush);
    }
    return { ran: true, released, flush };
  } catch (error) {
    console.error("[jobs] run failed", error);
    return idle;
  }
}
