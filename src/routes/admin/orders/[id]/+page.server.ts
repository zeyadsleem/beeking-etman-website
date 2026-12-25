import { error, fail, type ActionFailure } from "@sveltejs/kit";
import { asc, eq } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import {
  allowedTransitions,
  getOrderWithItems,
  parseOrderStatus,
  transitionOrderStatus,
  type TransitionResult,
} from "#lib/server/admin/orders.ts";
import {
  cleanSettlementText,
  extendHold,
  rejectClaim,
  refundPayment,
  verifyPayment,
  type SettlementActionResult,
} from "#lib/server/admin/settlement.ts";
import { HOLD_EXTENSION_HOURS } from "#lib/settlement/types.ts";
import { logAdminAction } from "#lib/server/admin/audit.ts";
import { t } from "#lib/i18n/messages.ts";
import { db } from "#lib/server/db/index.ts";
import * as schema from "#lib/server/db/schema.ts";
import { getLang } from "#lib/server/lang.ts";
import { isAdminRole } from "#lib/server/admin/roles.ts";
import {
  buildOrderStatusNotifications,
  buildPaymentConfirmedNotifications,
  buildPaymentFailedNotifications,
  buildRefundNotifications,
} from "#lib/server/email.ts";
import {
  adminOrderWhatsappText,
  normalizeWhatsappNumber,
  whatsappLink,
} from "#lib/server/settlement/whatsapp.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

/** Display label for the reviewing admin; falls back to the stored user id. */
async function resolveReviewerLabel(
  db: LibSQLDatabase<typeof schema>,
  userId: string | null,
): Promise<string | null> {
  if (!userId) return null;
  const reviewer = await db
    .select({ name: schema.user.name, email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get();
  return reviewer?.name || reviewer?.email || userId;
}

export const load: PageServerLoad = async (event) => {
  const detail = await getOrderWithItems(db, event.params.id);
  if (!detail) error(404, t(getLang(event), "order.notFound"));
  const lang = getLang(event);

  const events = await db
    .select({
      id: schema.paymentEvent.id,
      type: schema.paymentEvent.type,
      reference: schema.paymentEvent.reference,
      note: schema.paymentEvent.note,
      createdAt: schema.paymentEvent.createdAt,
    })
    .from(schema.paymentEvent)
    .where(eq(schema.paymentEvent.orderId, detail.order.id))
    .orderBy(asc(schema.paymentEvent.createdAt), asc(schema.paymentEvent.id));

  const paymentStatus = detail.order.paymentStatus;
  const status = detail.order.status;
  const customerNumber = normalizeWhatsappNumber(detail.order.phone);
  return {
    order: detail.order,
    items: detail.items,
    events,
    reviewerLabel: await resolveReviewerLabel(db, detail.order.paymentReviewedBy),
    settlement: {
      canVerify: paymentStatus === "unpaid" || paymentStatus === "pending_review",
      canReject: paymentStatus === "pending_review",
      canRefund: paymentStatus === "paid",
      canExtendHold:
        status === "pending_confirmation" || status === "confirmed" || status === "processing",
    },
    transitions: allowedTransitions(detail.order.status),
    customerWhatsappUrl: customerNumber
      ? whatsappLink(
          customerNumber,
          adminOrderWhatsappText({ number: detail.order.number, name: detail.order.name }, lang),
        )
      : null,
    lang,
  };
};

interface SettlementPlan {
  run: (actorUserId: string | null, now: number) => Promise<SettlementActionResult>;
  auditDetails: Record<string, unknown>;
}

/**
 * ABA identity fields rendered as hidden inputs. `undefined` = field absent
 * or malformed (stale/foreign form) — the action must 409, never guess.
 * Empty string is the rendered form of a NULL column.
 */
function expectedTimestamp(form: FormData, name: string): number | null | undefined {
  const raw = form.get(name);
  if (typeof raw !== "string") return undefined;
  if (raw === "") return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function expectedText(form: FormData, name: string): string | null | undefined {
  const raw = form.get(name);
  if (typeof raw !== "string") return undefined;
  return raw === "" ? null : raw;
}

// The failure payload stays concrete: `ReturnType<typeof fail>` would widen it
// to `ActionFailure<unknown>`, which collapses the generated `ActionData` to {}.
async function runSettlementAction(
  event: RequestEvent,
  action: "mark_paid" | "reject_claim" | "refund" | "extend_hold",
  plan: (form: FormData) => SettlementPlan | null,
): Promise<{ success: string } | ActionFailure<{ message: string }>> {
  // Defense-in-depth: the /admin layout guard only covers page loads, not
  // POSTs, so every mutating action re-checks the role before reading the body.
  const lang = getLang(event);
  if (!isAdminRole(event.locals.user?.role)) {
    return fail(403, { message: t(lang, "errors.unexpected") });
  }
  const planned = plan(await event.request.formData());
  if (!planned) {
    // Missing ABA identity: this form was not rendered from current state.
    return fail(409, { message: t(lang, "admin.order.invalidTransition") });
  }
  const { run, auditDetails } = planned;

  let result: SettlementActionResult;
  try {
    result = await run(event.locals.user?.id ?? null, Date.now());
  } catch (e) {
    console.error(`[admin/order] ${action} failed`, e);
    return fail(500, { message: t(lang, "errors.unexpected") });
  }
  if (!result.ok) {
    return fail(result.reason === "invalid_input" ? 400 : 409, {
      message: t(
        lang,
        result.reason === "invalid_input"
          ? "admin.order.invalidInput"
          : "admin.order.invalidTransition",
      ),
    });
  }

  // The customer notification already committed atomically with the
  // transition (outbox row in the same batch); delivery is the jobs drain.
  logAdminAction(db, {
    action: `order.payment_${action}`,
    targetType: "order",
    targetId: event.params.id,
    details: auditDetails,
    userId: event.locals.user?.id,
  });
  return { success: t(lang, "admin.order.paymentRecorded") };
}

export const actions: Actions = {
  update: async (event) => {
    if (!isAdminRole(event.locals.user?.role))
      return fail(403, { message: t(getLang(event), "errors.unexpected") });

    const form = await event.request.formData();
    const id = event.params.id;
    const next = parseOrderStatus(String(form.get("status") ?? ""));
    const expectedFrom = parseOrderStatus(String(form.get("expectedStatus") ?? ""));
    if (!next) return fail(400, { message: t(getLang(event), "errors.unexpected") });
    if (!expectedFrom)
      return fail(409, { message: t(getLang(event), "admin.order.invalidTransition") });

    let result: TransitionResult;
    try {
      const notifications = await buildOrderStatusNotifications(
        db,
        id,
        next,
        `${id}:${expectedFrom}->${next}`,
      );
      result = await transitionOrderStatus(db, id, next, { expectedFrom, notifications });
    } catch (e) {
      console.error("[admin/order] status transition failed", e);
      return fail(500, { message: t(getLang(event), "errors.unexpected") });
    }
    if (!result.ok) {
      if (result.reason === "not_found") error(404, t(getLang(event), "order.notFound"));
      if (result.reason === "inventory_reconciliation_required") {
        return fail(409, {
          message:
            getLang(event) === "ar"
              ? "يجب ربط أصناف هذا الطلب القديم بالمخزون قبل إلغائه. تواصل مع مسؤول النظام لمراجعة الأصناف."
              : "This legacy order needs its inventory items reconciled before cancellation. Contact the system administrator.",
        });
      }
      return fail(409, { message: t(getLang(event), "admin.order.invalidTransition") });
    }

    logAdminAction(db, {
      action: "order.status_change",
      targetType: "order",
      targetId: id,
      details: { to: next },
      userId: event.locals.user?.id,
    });

    return { success: t(getLang(event), "admin.order.updated") };
  },

  mark_paid: (event) =>
    runSettlementAction(event, "mark_paid", (form) => {
      const reference = String(form.get("reference") ?? "");
      const note = String(form.get("note") ?? "");
      const claimedAt = expectedTimestamp(form, "expectedClaimedAt");
      const claimReference = expectedText(form, "expectedReference");
      if (claimedAt === undefined || claimReference === undefined) return null;
      return {
        run: async (actorUserId, now) =>
          verifyPayment(db, {
            orderId: event.params.id,
            reference,
            note,
            actorUserId,
            now,
            expected: { claimedAt, reference: claimReference },
            notifications: await buildPaymentConfirmedNotifications(
              db,
              event.params.id,
              `${event.params.id}:paid:${claimedAt ?? "unpaid"}`,
            ),
          }),
        auditDetails: {
          to: "paid",
          reference: cleanSettlementText(reference),
          note: cleanSettlementText(note),
        },
      };
    }),

  reject_claim: (event) =>
    runSettlementAction(event, "reject_claim", (form) => {
      const note = String(form.get("note") ?? "");
      const claimedAt = expectedTimestamp(form, "expectedClaimedAt");
      const claimReference = expectedText(form, "expectedReference");
      if (claimedAt === undefined || claimReference === undefined) return null;
      return {
        run: async (actorUserId, now) =>
          rejectClaim(db, {
            orderId: event.params.id,
            note,
            actorUserId,
            now,
            expected: { claimedAt, reference: claimReference },
            notifications: await buildPaymentFailedNotifications(
              db,
              event.params.id,
              `${event.params.id}:failed:${claimedAt ?? "none"}`,
            ),
          }),
        auditDetails: { to: "failed", note: cleanSettlementText(note) },
      };
    }),

  refund: (event) =>
    runSettlementAction(event, "refund", (form) => {
      const reference = String(form.get("reference") ?? "");
      const note = String(form.get("note") ?? "");
      const paidAt = expectedTimestamp(form, "expectedPaidAt");
      if (paidAt === undefined) return null;
      return {
        run: async (actorUserId, now) =>
          refundPayment(db, {
            orderId: event.params.id,
            reference,
            note,
            actorUserId,
            now,
            expected: { paidAt },
            notifications: await buildRefundNotifications(
              db,
              event.params.id,
              cleanSettlementText(reference) ?? "",
              `${event.params.id}:refund:${paidAt ?? "none"}`,
            ),
          }),
        auditDetails: {
          to: "refunded",
          reference: cleanSettlementText(reference),
          note: cleanSettlementText(note),
        },
      };
    }),

  extend_hold: (event) =>
    runSettlementAction(event, "extend_hold", (form) => {
      const expectedHoldExpiresAt = expectedTimestamp(form, "expectedHoldExpiresAt");
      if (expectedHoldExpiresAt === undefined) return null;
      return {
        run: (actorUserId, now) =>
          extendHold(db, { orderId: event.params.id, actorUserId, now, expectedHoldExpiresAt }),
        auditDetails: { hours: HOLD_EXTENSION_HOURS },
      };
    }),
};
