import { and, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "#lib/server/db/schema.ts";
import { affectedRowCount } from "#lib/server/sqlite.ts";
import { outboxInsertStatement, type OutboxRowInput } from "#lib/server/outbox.ts";

export type { OutboxRowInput };
import {
  allowedTransitions,
  type OrderStatus,
  type PaymentEventActor,
  type PaymentEventType,
  type PaymentMethod,
  type PaymentStatus,
} from "#lib/settlement/types.ts";

export { parseOrderStatus, parsePaymentStatus } from "#lib/settlement/types.ts";

// --- Transition guards ---

const PAYMENT_TRANSITIONS: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> = {
  unpaid: ["pending_review", "paid", "failed"],
  pending_review: ["paid", "failed"],
  // A rejected claim reopens through a corrected customer claim; the admin
  // never verifies a rejected claim directly.
  failed: ["pending_review"],
  paid: ["refunded"],
  refunded: [],
  // Pre-pivot rows are settled history; v1 services never move them.
  simulated: [],
};

export function allowedPaymentTransitions(status: PaymentStatus): readonly PaymentStatus[] {
  return PAYMENT_TRANSITIONS[status];
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return allowedTransitions(from).includes(to);
}

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to);
}

// --- Fulfillment transitions ---

/** Stored values that read as the given canonical status (legacy aliases included). */
export function storedOrderStatusValues(status: OrderStatus): string[] {
  return status === "confirmed" ? ["confirmed", "placed", "paid"] : [status];
}

/** A missing row and a moved-on row both report `invalid_transition`. */
export type TransitionResult = { ok: true } | { ok: false; reason: "invalid_transition" };

/**
 * Conditional fulfillment transition. The caller passes the statuses it
 * believes the order may hold; the conditional UPDATE makes concurrent writes
 * and replayed requests safe. Legacy stored values are matched for `confirmed`.
 */
export async function applyOrderTransition(
  db: LibSQLDatabase<typeof schema>,
  params: {
    orderId: string;
    from: readonly OrderStatus[];
    to: OrderStatus;
    /** Outbox rows inserted in the same batch, only if the flip matched. */
    notifications?: readonly OutboxRowInput[];
    now?: number;
  },
): Promise<TransitionResult> {
  // Only statuses that may legally reach `to` take part in the match; a mixed
  // `from` array can never move an illegal stored state.
  const validFrom = params.from.filter((from) => canTransitionOrder(from, params.to));
  if (validFrom.length === 0) {
    return { ok: false, reason: "invalid_transition" };
  }
  const stored = [...new Set(validFrom.flatMap(storedOrderStatusValues))];
  const statements: BatchStatement[] = [
    db
      .update(schema.order)
      .set({ status: params.to })
      .where(
        and(
          eq(schema.order.id, params.orderId),
          inArray(schema.order.status, stored),
          // A paid order must be refunded before it can be cancelled; this
          // closes the cancel-vs-verify race in both directions.
          params.to === "cancelled" ? ne(schema.order.paymentStatus, "paid") : undefined,
        ),
      ) as BatchStatement,
    ...(params.notifications ?? []).map((row) => outboxInsertStatement(db, row, params.now)),
  ];
  const [flip] = await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  if (affectedRowCount(flip) !== 1) {
    return { ok: false, reason: "invalid_transition" };
  }
  return { ok: true };
}

// --- Payment transitions ---

export interface PaymentTransitionInput {
  orderId: string;
  from: readonly PaymentStatus[];
  to: PaymentStatus;
  /** Transfer reference or admin note recorded with the decision. */
  reference?: string | null;
  reviewedBy?: string | null;
  /** Injectable clock for tests. */
  now?: number;
  /**
   * Settlement event appended in the same transaction as the status change,
   * so a partial failure can never leave a state change without its trail.
   */
  event?: Omit<PaymentEventInput, "orderId" | "now">;
  /**
   * ABA guard: the exact claim/payment identity the actor saw when deciding.
   * Status alone is not identity — claim A can be rejected and claim B opened
   * (same `pending_review`), and a stale admin page must not verify B while
   * intending A. Each provided field is matched inside the UPDATE; `null`
   * means "must be NULL".
   */
  expected?: {
    claimedAt?: number | null;
    reference?: string | null;
    paidAt?: number | null;
    reviewedAt?: number | null;
  };
  /** Outbox rows inserted in the same batch, only if the flip matched. */
  notifications?: readonly OutboxRowInput[];
}

/**
 * Conditional payment transition with the settlement stamps. `paid` is only
 * reachable through this function's callers (admin verification); customer
 * claims may only reach `pending_review`.
 */
export async function applyPaymentTransition(
  db: LibSQLDatabase<typeof schema>,
  input: PaymentTransitionInput,
): Promise<TransitionResult> {
  const validFrom = input.from.filter((from) => canTransitionPayment(from, input.to));
  if (validFrom.length === 0) {
    return { ok: false, reason: "invalid_transition" };
  }
  const now = input.now ?? Date.now();
  const set: Partial<typeof schema.order.$inferInsert> = { paymentStatus: input.to };
  if (input.reference !== undefined) set.paymentReference = input.reference;
  if (input.reviewedBy !== undefined) set.paymentReviewedBy = input.reviewedBy;
  // Timestamps record the latest action of their kind; re-claiming a failed
  // order updates the claim time.
  if (input.to === "pending_review") set.paymentClaimedAt = now;
  if (input.to === "paid") {
    set.paidAt = now;
    set.paymentReviewedAt = now;
  }
  // `payment_reviewed_at` records the latest settlement decision.
  if (input.to === "failed" || input.to === "refunded") set.paymentReviewedAt = now;

  const expectedConditions: SQL[] = [];
  const matchNullable = (
    column: Parameters<typeof isNull>[0],
    value: number | string | null | undefined,
  ) => {
    if (value === undefined) return;
    expectedConditions.push(value === null ? isNull(column) : eq(column, value as never));
  };
  matchNullable(schema.order.paymentClaimedAt, input.expected?.claimedAt);
  matchNullable(schema.order.paymentReference, input.expected?.reference);
  matchNullable(schema.order.paidAt, input.expected?.paidAt);
  matchNullable(schema.order.paymentReviewedAt, input.expected?.reviewedAt);

  const statements: BatchStatement[] = [
    db
      .update(schema.order)
      .set(set)
      .where(
        and(
          eq(schema.order.id, input.orderId),
          inArray(schema.order.paymentStatus, validFrom),
          ...expectedConditions,
          // Claims/verifications/rejections can never land on a cancelled
          // order. Refund is the explicit exception: a paid order that was
          // cancelled under legacy/manual handling still needs its refund.
          input.to === "refunded" ? undefined : ne(schema.order.status, "cancelled"),
        ),
      ) as BatchStatement,
  ];
  if (input.event) {
    statements.push(paymentEventStatement(db, { ...input.event, orderId: input.orderId, now }));
  }
  for (const row of input.notifications ?? []) {
    statements.push(outboxInsertStatement(db, row, now));
  }
  const results: readonly unknown[] = await db.batch(
    statements as unknown as Parameters<typeof db.batch>[0],
  );
  if (affectedRowCount(results[0]) !== 1) {
    return { ok: false, reason: "invalid_transition" };
  }
  return { ok: true };
}

// --- Settlement event log ---

export interface PaymentEventInput {
  orderId: string;
  type: PaymentEventType;
  actor: PaymentEventActor;
  actorUserId?: string | null;
  method?: PaymentMethod | null;
  reference?: string | null;
  note?: string | null;
  now?: number;
}

export type BatchStatement = Parameters<LibSQLDatabase<typeof schema>["batch"]>[0][number];

/**
 * Batch statement that appends a settlement event only when the immediately
 * preceding UPDATE in the same batch matched a row (`changes()`): the ledger
 * and the state stay consistent in both directions. The column list mirrors
 * `store_payment_event` in src/lib/server/db/schema.ts. Built through the
 * insert builder (not raw `db.run`) because the D1 batch implementation only
 * binds statements carrying a prepared `stmt`.
 */
export function paymentEventStatement(
  db: LibSQLDatabase<typeof schema>,
  event: PaymentEventInput,
): BatchStatement {
  return db.insert(schema.paymentEvent).select(sql`
    SELECT ${crypto.randomUUID()}, ${event.orderId}, ${event.type}, ${event.actor},
           ${event.actorUserId ?? null}, ${event.method ?? null},
           ${event.reference ?? null}, ${event.note ?? null}, ${event.now ?? Date.now()}
    WHERE changes() = 1
  `) as BatchStatement;
}

/**
 * Appends a settlement event as a standalone statement. Transitions that must
 * stay atomic write their event inside `applyPaymentTransition` instead; the
 * 0019 triggers reject updates and deletes with `PAYMENT_EVENT_APPEND_ONLY`
 * (covered by the migration replay test).
 */
export async function recordPaymentEvent(
  db: LibSQLDatabase<typeof schema>,
  event: PaymentEventInput,
): Promise<void> {
  await db.insert(schema.paymentEvent).values({
    orderId: event.orderId,
    type: event.type,
    actor: event.actor,
    actorUserId: event.actorUserId ?? null,
    method: event.method ?? null,
    reference: event.reference ?? null,
    note: event.note ?? null,
    createdAt: event.now ?? Date.now(),
  });
}
