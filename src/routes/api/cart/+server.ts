import { json, type RequestHandler } from "@sveltejs/kit";
import { getEnv } from "#lib/server/env.ts";
import { db } from "#lib/server/db/index.ts";
import { getLang } from "#lib/server/lang.ts";
import { clientAddressKey, createDbRateLimiter } from "#lib/server/rate-limit.ts";
import { resolveCartItems } from "#lib/server/store.ts";
import {
  getCartSecret,
  sanitizeCartLines,
  readCartCookie,
  setCartCookie,
} from "#lib/server/cart-cookie.ts";

const CART_LIMIT = createDbRateLimiter(db, { windowMs: 60_000, max: 30 });

export const GET: RequestHandler = async (event) => {
  if (!(await CART_LIMIT.allow(`cart:${clientAddressKey(event)}`))) {
    return json({ items: [] }, { status: 429 });
  }
  const lines = readCartCookie(event.cookies, getCartSecret(getEnv()));
  const { items } = await resolveCartItems(db, lines, getLang(event));
  return json({
    items: items.map((i) => ({ variantId: i.variantId, name: i.name, variantName: i.variantName })),
  });
};

export const POST: RequestHandler = async (event) => {
  if (!(await CART_LIMIT.allow(`cart:${clientAddressKey(event)}`))) {
    return json({ ok: false }, { status: 429 });
  }
  let body: unknown = null;
  try {
    body = await event.request.json();
  } catch {
    body = null;
  }
  const items = (body as { items?: unknown } | null)?.items;
  setCartCookie(event.cookies, getCartSecret(getEnv()), sanitizeCartLines(items));
  return json({ ok: true });
};
