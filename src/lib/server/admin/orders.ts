import { and, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "#lib/server/db/schema.ts";
import {
  allowedTransitions,
  ORDER_STATUSES,
  parseOrderStatus,
  parsePaymentMethod,
  parsePaymentStatus,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "#lib/settlement/types.ts";
import {
  applyOrderTransition,
  canTransitionOrder,
  storedOrderStatusValues,
  type BatchStatement,
  type OutboxRowInput,
} from "#lib/server/settlement/lifecycle.ts";
import { affectedRowCount, retryOnBusy } from "#lib/server/sqlite.ts";
import { outboxInsertStatement } from "#lib/server/outbox.ts";

export { allowedTransitions, ORDER_STATUSES, parseOrderStatus };
export type { OrderStatus };

export interface AdminOrderRow {
  id: string;
  number: string;
  email: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  total: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus | null;
  paymentMethod: PaymentMethod | null;
  createdAt: number;
}

export interface AdminOrderItemRow {
  id: string;
  productId: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitPrice: number;
}

export const ORDERS_PAGE_SIZE = 20;

function toOrderStatus(raw: string): OrderStatus {
  const parsed = parseOrderStatus(raw);
  if (!parsed) {
    console.error(`[admin/orders] unknown order status stored in database: "${raw}"`);
    throw new Error(`[admin/orders] unknown order status stored in database: "${raw}"`);
  }
  return parsed;
}

const orderColumns = {
  id: schema.order.id,
  number: schema.order.number,
  email: schema.order.email,
  name: schema.order.name,
  phone: schema.order.phone,
  address: schema.order.address,
  city: schema.order.city,
  total: schema.order.total,
  status: schema.order.status,
  paymentStatus: schema.order.paymentStatus,
  paymentMethod: schema.order.paymentMethod,
  createdAt: schema.order.createdAt,
} as const;

function toAdminOrderRow(row: {
  id: string;
  number: string;
  email: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  total: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  createdAt: number;
}): AdminOrderRow {
  return {
    ...row,
    status: toOrderStatus(row.status),
    paymentStatus: parsePaymentStatus(row.paymentStatus),
    paymentMethod: parsePaymentMethod(row.paymentMethod),
  };
}

export async function listOrders(
  db: LibSQLDatabase<typeof schema>,
  opts?: { status?: OrderStatus; paymentStatus?: PaymentStatus; page?: number; query?: string },
): Promise<{ items: AdminOrderRow[]; total: number }> {
  const page = Math.max(1, Math.trunc(opts?.page ?? 1));
  const conditions: SQL[] = [];
  if (opts?.status) {
    conditions.push(inArray(schema.order.status, storedOrderStatusValues(opts.status)));
  }
  if (opts?.paymentStatus) {
    conditions.push(eq(schema.order.paymentStatus, opts.paymentStatus));
  }
  const needle = opts?.query?.trim() ?? "";
  if (needle !== "") {
    const pattern = `%${needle.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    conditions.push(
      or(
        sql`${schema.order.number} LIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.order.email} LIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.order.name} LIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.order.phone} LIKE ${pattern} ESCAPE '\\'`,
      )!,
    );
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const rows = await db
    .select(orderColumns)
    .from(schema.order)
    .where(where)
    .orderBy(desc(schema.order.createdAt), desc(schema.order.id))
    .limit(ORDERS_PAGE_SIZE)
    .offset((page - 1) * ORDERS_PAGE_SIZE);

  const totalRows = await db
    .select({ total: sql<number>`count(*)` })
    .from(schema.order)
    .where(where);

  return {
    items: rows.map(toAdminOrderRow),
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export interface AdminOrderSettlement {
  paymentReference: string | null;
  paymentReviewedBy: string | null;
  paymentClaimedAt: number | null;
  paymentReviewedAt: number | null;
  holdExpiresAt: number | null;
  paidAt: number | null;
}

export async function getOrderWithItems(
  db: LibSQLDatabase<typeof schema>,
  id: string,
): Promise<{
  order: AdminOrderRow & { shippingCost: number } & AdminOrderSettlement;
  items: AdminOrderItemRow[];
} | null> {
  const row = await db
    .select({
      ...orderColumns,
      shippingCost: schema.order.shippingCost,
      paymentReference: schema.order.paymentReference,
      paymentReviewedBy: schema.order.paymentReviewedBy,
      paymentClaimedAt: schema.order.paymentClaimedAt,
      paymentReviewedAt: schema.order.paymentReviewedAt,
      holdExpiresAt: schema.order.holdExpiresAt,
      paidAt: schema.order.paidAt,
    })
    .from(schema.order)
    .where(eq(schema.order.id, id))
    .get();
  if (!row) return null;

  const items = await db
    .select({
      id: schema.orderItem.id,
      productId: schema.orderItem.productId,
      productName: schema.orderItem.productName,
      variantName: schema.orderItem.variantName,
      quantity: schema.orderItem.quantity,
      unitPrice: schema.orderItem.unitPrice,
    })
    .from(schema.orderItem)
    .where(eq(schema.orderItem.orderId, id));

  return {
    order: {
      ...toAdminOrderRow(row),
      shippingCost: row.shippingCost,
      paymentReference: row.paymentReference,
      paymentReviewedBy: row.paymentReviewedBy,
      paymentClaimedAt: row.paymentClaimedAt,
      paymentReviewedAt: row.paymentReviewedAt,
      holdExpiresAt: row.holdExpiresAt,
      paidAt: row.paidAt,
    },
    items,
  };
}

export type TransitionResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "invalid_transition" | "inventory_reconciliation_required" };

async function cancelLegacyOrder(
  db: LibSQLDatabase<typeof schema>,
  orderId: string,
  currentStatus: string,
  notifications?: readonly OutboxRowInput[],
): Promise<TransitionResult> {
  const items = await db
    .select({ variantId: schema.orderItem.variantId })
    .from(schema.orderItem)
    .where(eq(schema.orderItem.orderId, orderId));

  if (items.some((item) => item.variantId === null)) {
    return { ok: false, reason: "inventory_reconciliation_required" };
  }

  const statusUpdate = db
    .update(schema.order)
    .set({ status: "cancelled" })
    .where(and(eq(schema.order.id, orderId), eq(schema.order.status, currentStatus)));

  // The restock gates itself on the status flip (`changes() = 1`), so a stale
  // or replayed cancel never restocks twice. Built through the update builder
  // (not raw `db.run`) because the D1 batch implementation only binds
  // statements carrying a prepared `stmt`.
  const restock = items.length
    ? db
        .update(schema.productVariant)
        .set({
          stock: sql`stock + COALESCE((
            SELECT SUM(quantity)
            FROM store_order_item
            WHERE order_id = ${orderId} AND variant_id = store_product_variant.id
          ), 0)`,
        })
        .where(
          sql`id IN (SELECT variant_id FROM store_order_item WHERE order_id = ${orderId} AND variant_id IS NOT NULL) AND (SELECT changes()) = 1`,
        )
    : null;

  // Notification inserts must directly follow the flip (changes() chain);
  // the restock update is gated on the flip too and goes last — its own
  // changes() result is not read by anything after it. When restock exists
  // it must still see changes()=1 from the flip, so notifications (which
  // also leave changes()=1 on success) sit between flip and restock.
  const notificationStatements = (notifications ?? []).map((row) => outboxInsertStatement(db, row));
  const statements: [BatchStatement, ...BatchStatement[]] = [
    statusUpdate as BatchStatement,
    ...notificationStatements,
    ...(restock ? [restock as BatchStatement] : []),
  ];
  const [flip] = await retryOnBusy(() => db.batch(statements));
  if (affectedRowCount(flip) !== 1) {
    return { ok: false, reason: "invalid_transition" };
  }
  return { ok: true };
}

export async function transitionOrderStatus(
  db: LibSQLDatabase<typeof schema>,
  orderId: string,
  next: OrderStatus,
  opts: {
    /** Status the admin page rendered; a stale page 409s instead of acting blind. */
    expectedFrom?: OrderStatus;
    notifications?: readonly OutboxRowInput[];
  } = {},
): Promise<TransitionResult> {
  const current = await db
    .select({
      id: schema.order.id,
      status: schema.order.status,
      stockVersion: schema.order.stockVersion,
    })
    .from(schema.order)
    .where(eq(schema.order.id, orderId))
    .get();
  if (!current) return { ok: false, reason: "not_found" };

  const from = parseOrderStatus(current.status);
  if (!from || !canTransitionOrder(from, next)) {
    return { ok: false, reason: "invalid_transition" };
  }
  if (opts.expectedFrom !== undefined && opts.expectedFrom !== from) {
    return { ok: false, reason: "invalid_transition" };
  }

  if (next === "cancelled" && current.stockVersion === "legacy") {
    return cancelLegacyOrder(db, orderId, current.status, opts.notifications);
  }

  return retryOnBusy(() =>
    applyOrderTransition(db, {
      orderId,
      from: [from],
      to: next,
      notifications: opts.notifications,
    }),
  );
}
