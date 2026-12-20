import { z } from "zod";
import { listOrders, ORDERS_PAGE_SIZE, parseOrderStatus } from "#lib/server/admin/orders.ts";
import { parsePaymentStatus } from "#lib/settlement/types.ts";
import { db } from "#lib/server/db/index.ts";
import { getLang } from "#lib/server/lang.ts";
import type { PageServerLoad } from "./$types";

// URL search params are untrusted input: normalize `page` here so a malformed
// value (e.g. "?page=abc" → NaN) can never reach listOrders, whose offset
// math cannot recover from a NaN page.
const MAX_SAFE_INTEGER = 2 ** 53 - 1;
const pageParam = z.coerce
  .number()
  .finite()
  .catch(1)
  .transform((value) => Math.min(Math.max(1, Math.trunc(value)), MAX_SAFE_INTEGER));

export const load: PageServerLoad = async (event) => {
  const statusParam = event.url.searchParams.get("status");
  const status = statusParam === null ? undefined : parseOrderStatus(statusParam);
  const paymentParam = event.url.searchParams.get("payment");
  const paymentStatus = paymentParam === null ? undefined : parsePaymentStatus(paymentParam);
  const q = event.url.searchParams.get("q")?.trim() || undefined;
  const lang = getLang(event);
  const requestedPage = pageParam.parse(event.url.searchParams.get("page"));
  const listAt = (p: number) =>
    listOrders(db, {
      status: status ?? undefined,
      paymentStatus: paymentStatus ?? undefined,
      query: q,
      page: p,
    });

  let { items, total } = await listAt(requestedPage);
  let page = requestedPage;
  if (items.length === 0 && page > 1 && total > 0) {
    // An out-of-range page (stale deep link, or a float64-huge value that
    // survived zod as an integer) must not render as a false "No orders."
    // dead end with no way back — clamp to the last page, matching the
    // /account/orders pagination behavior.
    page = Math.ceil(total / ORDERS_PAGE_SIZE);
    ({ items } = await listAt(page));
  }
  // `pageSize` feeds the view's next-page visibility check without importing
  // the server module into client code.
  return {
    items,
    total,
    page,
    pageSize: ORDERS_PAGE_SIZE,
    status: status ?? null,
    payment: paymentStatus ?? null,
    q,
    lang,
  };
};
