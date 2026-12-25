/**
 * Durable notification outbox (`store_notification`) delivery engine.
 *
 * Rows are inserted in the SAME D1 batch as the state transition that caused
 * them (see `outboxInsertStatement`, gated on `changes() = 1`), so a crash
 * between transition and notification can no longer lose the message, and a
 * replayed transition inserts nothing. Delivery claims each row atomically
 * with a lease (`status='sending'`, `locked_at`), so two concurrent runners
 * never send the same row; a runner that dies mid-send leaves a lease that
 * expires and the row is reclaimed. Failures back off exponentially with
 * jitter and go `dead` after a bounded number of attempts — never an
 * unbounded retry loop, never silently marked `sent`.
 */
import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "#lib/server/db/schema.ts";

export interface OutboxRowInput {
  type: string;
  recipient: string;
  subject: string;
  html: string;
  text: string;
  /** Stable per logical message; unique index dedupes replays. */
  idempotencyKey: string;
}

export type OutboxBatchStatement = Parameters<LibSQLDatabase<typeof schema>["batch"]>[0][number];

/**
 * Batch statement inserting one outbox row only when the immediately
 * preceding statement in the batch changed a row (`changes() = 1`). Chain
 * several after a transition UPDATE (and its payment-event insert): each
 * successful insert leaves `changes() = 1` for the next, and a transition
 * that matched nothing leaves `changes() = 0`, so no notification is queued
 * for a transition that never happened. Plain INSERT on purpose: the row is
 * atomic with its transition, so a duplicate idempotency key can only mean
 * the transition itself already committed — rolling the batch back is the
 * correct replay outcome.
 */
export function outboxInsertStatement(
  db: LibSQLDatabase<typeof schema>,
  row: OutboxRowInput,
  now: number = Date.now(),
): OutboxBatchStatement {
  return db.insert(schema.notification).select(sql`
    SELECT ${crypto.randomUUID()}, ${row.type}, 'email', ${row.recipient}, '',
           ${row.subject}, ${JSON.stringify({ html: row.html, text: row.text })},
           'pending', 0, ${now}, NULL, NULL, NULL, ${row.idempotencyKey}, ${now}, NULL
    WHERE changes() = 1
  `) as OutboxBatchStatement;
}

/** Standalone enqueue (no causing transition); dedupes on the idempotency key. */
export async function enqueueOutboxRow(
  db: LibSQLDatabase<typeof schema>,
  row: OutboxRowInput,
  now: number = Date.now(),
): Promise<void> {
  await db
    .insert(schema.notification)
    .values({
      type: row.type,
      channel: "email",
      recipient: row.recipient,
      subject: row.subject,
      body: JSON.stringify({ html: row.html, text: row.text }),
      status: "pending",
      nextAttemptAt: now,
      idempotencyKey: row.idempotencyKey,
      createdAt: now,
    })
    .onConflictDoNothing();
}

export const OUTBOX_BATCH_LIMIT = 25;
export const OUTBOX_LEASE_MS = 2 * 60_000;
export const OUTBOX_MAX_ATTEMPTS = 8;
export const OUTBOX_SEND_TIMEOUT_MS = 10_000;

export interface OutboxSendResult {
  providerMessageId?: string | null;
}

export type OutboxSender = (message: {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string | null;
}) => Promise<OutboxSendResult | void>;

export interface FlushResult {
  claimed: number;
  sent: number;
  failed: number;
  dead: number;
}

/** Exponential backoff with full jitter, capped at 1h. */
export function outboxBackoffMs(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(60 * 60_000, 30_000 * 2 ** Math.max(0, attempt - 1));
  return Math.floor(random() * ceiling);
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`outbox send timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Claim and deliver up to `limit` due rows. The claim is a single conditional
 * UPDATE per row (pending/failed-and-due, or sending with an expired lease),
 * so concurrent runners partition the queue instead of duplicating sends.
 * Finalization is conditional on still holding the lease token, so a runner
 * whose lease was reclaimed cannot overwrite the new owner's outcome.
 */
export async function flushOutboxRows(
  db: LibSQLDatabase<typeof schema>,
  send: OutboxSender,
  opts: { now?: number; limit?: number; random?: () => number } = {},
): Promise<FlushResult> {
  const now = opts.now ?? Date.now();
  const limit = Math.min(Math.max(1, opts.limit ?? OUTBOX_BATCH_LIMIT), 100);
  const due = await db
    .select({ id: schema.notification.id })
    .from(schema.notification)
    .where(
      or(
        and(
          or(eq(schema.notification.status, "pending"), eq(schema.notification.status, "failed")),
          or(
            isNull(schema.notification.nextAttemptAt),
            lte(schema.notification.nextAttemptAt, now),
          ),
        ),
        and(
          eq(schema.notification.status, "sending"),
          lte(schema.notification.lockedAt, now - OUTBOX_LEASE_MS),
        ),
      ),
    )
    .orderBy(asc(schema.notification.createdAt), asc(schema.notification.id))
    .limit(limit);

  const result: FlushResult = { claimed: 0, sent: 0, failed: 0, dead: 0 };
  for (const { id } of due) {
    // Lease token = claim instant. The conditional UPDATE is the claim: a
    // concurrent runner's UPDATE matches nothing once status='sending' with
    // a fresh lease, and a reclaimer (after lease expiry) stamps a strictly
    // later instant, so finalization can require holding this exact token.
    const leaseToken = Date.now();
    const claim = await db
      .update(schema.notification)
      .set({
        status: "sending",
        lockedAt: leaseToken,
        attemptCount: sql`${schema.notification.attemptCount} + 1`,
      })
      .where(
        and(
          eq(schema.notification.id, id),
          or(
            and(
              or(
                eq(schema.notification.status, "pending"),
                eq(schema.notification.status, "failed"),
              ),
              or(
                isNull(schema.notification.nextAttemptAt),
                lte(schema.notification.nextAttemptAt, now),
              ),
            ),
            and(
              eq(schema.notification.status, "sending"),
              lte(schema.notification.lockedAt, now - OUTBOX_LEASE_MS),
            ),
          ),
        ),
      )
      .returning({
        recipient: schema.notification.recipient,
        subject: schema.notification.subject,
        body: schema.notification.body,
        attemptCount: schema.notification.attemptCount,
        idempotencyKey: schema.notification.idempotencyKey,
      });
    const row = claim[0];
    if (!row) continue; // another runner won this row
    result.claimed += 1;

    try {
      const payload = JSON.parse(row.body) as { html?: string; text?: string };
      const sent = await withTimeout(
        send({
          to: row.recipient,
          subject: row.subject,
          html: payload.html ?? "",
          text: payload.text ?? "",
          idempotencyKey: row.idempotencyKey,
        }),
        OUTBOX_SEND_TIMEOUT_MS,
      );
      const done = await db
        .update(schema.notification)
        .set({
          status: "sent",
          sentAt: Date.now(),
          lockedAt: null,
          lastError: null,
          providerMessageId: sent?.providerMessageId ?? null,
        })
        .where(and(eq(schema.notification.id, id), eq(schema.notification.lockedAt, leaseToken)))
        .returning({ id: schema.notification.id });
      if (done[0]) result.sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const exhausted = row.attemptCount >= OUTBOX_MAX_ATTEMPTS;
      const done = await db
        .update(schema.notification)
        .set({
          status: exhausted ? "dead" : "failed",
          lockedAt: null,
          lastError: message.slice(0, 500),
          nextAttemptAt: exhausted
            ? null
            : Date.now() + outboxBackoffMs(row.attemptCount, opts.random),
        })
        .where(and(eq(schema.notification.id, id), eq(schema.notification.lockedAt, leaseToken)))
        .returning({ id: schema.notification.id });
      if (done[0]) {
        if (exhausted) result.dead += 1;
        else result.failed += 1;
      }
      console.error("[outbox] send failed", id, message);
    }
  }
  return result;
}
