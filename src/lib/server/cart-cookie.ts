import { createHmac, timingSafeEqual } from "node:crypto";
import { dev } from "$app/env";
import type { BeekingEnv } from "#lib/server/env.ts";
import type { Cookies } from "@sveltejs/kit";
import type { CartLine } from "#lib/cart.ts";

export const CART_COOKIE_NAME = "beeking_cart";
// Pre-rename cookie name, still read (and retired on write) so carts created
// before the rename keep working until their 30-day lifetime expires.
const LEGACY_CART_COOKIE_NAME = "honey_cart";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

// Domain-separated fallback key so the raw auth secret is not used directly
// for cart signatures (T12). Full closure sets CART_SIGNING_SECRET; until
// then the derived key at least separates the two signing domains.
function deriveCartKey(secret: string): string {
  return createHmac("sha256", secret).update("beeking:cart-signing:v1").digest("base64url");
}

function splitPayload(raw: string): { body: string; sig: string } {
  const dot = raw.indexOf(".");
  if (dot <= 0 || dot === raw.length - 1) return { body: "", sig: "" };
  return { body: raw.slice(0, dot), sig: raw.slice(dot + 1) };
}

function sanitizeRegularLine(entry: Record<string, unknown>): CartLine[] {
  const { variantId, quantity } = entry;
  if (typeof variantId !== "string" || variantId.length === 0) return [];
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0) return [];
  return [{ variantId, quantity: Math.floor(quantity) }];
}

export function sanitizeCartLines(input: unknown): CartLine[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    return sanitizeRegularLine(entry as Record<string, unknown>);
  });
}

export interface CartCookieState {
  lines: CartLine[];
  /** Monotonic client sequence; legacy array cookies read as version 0. */
  version: number;
}

export function sanitizeCartVersion(input: unknown): number {
  return typeof input === "number" && Number.isSafeInteger(input) && input > 0 ? input : 0;
}

export function signCartCookie(secret: string, lines: CartLine[], version = 0): string {
  const body = JSON.stringify({
    version: sanitizeCartVersion(version),
    items: sanitizeCartLines(lines),
  });
  return `${body}.${sign(secret, body)}`;
}

export function readCartStateFromString(raw: string, secret: string): CartCookieState {
  const { body, sig } = splitPayload(raw);
  if (!body || !sig) return { lines: [], version: 0 };
  const expected = sign(secret, body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { lines: [], version: 0 };
  try {
    const parsed: unknown = JSON.parse(body);
    if (Array.isArray(parsed)) return { lines: sanitizeCartLines(parsed), version: 0 };
    if (typeof parsed === "object" && parsed !== null) {
      const record = parsed as { version?: unknown; items?: unknown };
      return {
        lines: sanitizeCartLines(record.items),
        version: sanitizeCartVersion(record.version),
      };
    }
    return { lines: [], version: 0 };
  } catch {
    return { lines: [], version: 0 };
  }
}

export function readCartFromString(raw: string, secret: string): CartLine[] {
  return readCartStateFromString(raw, secret).lines;
}

export function readCartCookieState(cookies: Cookies, secret: string): CartCookieState {
  const raw = cookies.get(CART_COOKIE_NAME) ?? cookies.get(LEGACY_CART_COOKIE_NAME);
  if (!raw) return { lines: [], version: 0 };
  return readCartStateFromString(raw, secret);
}

export function readCartCookie(cookies: Cookies, secret: string): CartLine[] {
  return readCartCookieState(cookies, secret).lines;
}

/**
 * A snapshot may replace the cookie only when it is newer, or when it is an
 * exact replay of the current version (idempotent retry). Legacy clients
 * without a version are accepted once and stamped with the next version.
 */
export function cartVersionDecision(
  current: CartCookieState,
  incomingVersion: number,
  incomingLines: CartLine[],
): { accept: boolean; version: number } {
  if (incomingVersion === 0) return { accept: true, version: current.version + 1 };
  if (incomingVersion > current.version) return { accept: true, version: incomingVersion };
  if (
    incomingVersion === current.version &&
    JSON.stringify(sanitizeCartLines(incomingLines)) === JSON.stringify(current.lines)
  ) {
    return { accept: true, version: current.version };
  }
  return { accept: false, version: current.version };
}

export function setCartCookie(
  cookies: Cookies,
  secret: string,
  lines: CartLine[],
  version = 0,
): void {
  cookies.set(CART_COOKIE_NAME, signCartCookie(secret, lines, version), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: COOKIE_MAX_AGE,
  });
  cookies.delete(LEGACY_CART_COOKIE_NAME, { path: "/" });
}

export function clearCartCookie(cookies: Cookies): void {
  cookies.delete(CART_COOKIE_NAME, { path: "/" });
  cookies.delete(LEGACY_CART_COOKIE_NAME, { path: "/" });
}

export function getCartSecret(env: BeekingEnv): string {
  if (env.CART_SIGNING_SECRET) return env.CART_SIGNING_SECRET;
  if (env.BETTER_AUTH_SECRET) return deriveCartKey(env.BETTER_AUTH_SECRET);
  if (dev) return "dev-cart-signing-secret";
  throw new Error("BETTER_AUTH_SECRET is required to sign the cart cookie");
}
