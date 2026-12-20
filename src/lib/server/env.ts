/**
 * Runtime environment access (Kit 3 + adapter-cloudflare 10).
 *
 * `event.platform` no longer exists; bindings and secrets come from the
 * `cloudflare:workers` module. Only `src/hooks.server.ts` imports that
 * module (the adapter stubs it in `vp dev`, workerd/Pages provide it in
 * production) and registers the bindings here via {@link registerEnv}, so
 * the rest of the server code — and plain Node scripts/tests, which never
 * load hooks — can read env without a Workers-only static import.
 * `process.env` is the fallback layer (local dev, tests, e2e .dev.vars via
 * wrangler); registered worker bindings/secrets win over it.
 */
import { building, dev } from "$app/env";
import type { KvLikeNamespace } from "#lib/server/admin/upload.ts";
import { normalizeWhatsappNumber } from "#lib/server/settlement/whatsapp.ts";

/** Minimal structural view of D1 (the shape Drizzle's D1 driver exercises);
 * kept local so workers-types globals don't leak into client code. */
export interface D1DatabaseLike {
  prepare(query: string): {
    bind(...values: unknown[]): unknown;
    first<T = unknown>(colName?: string): Promise<T | null>;
    run<T = unknown>(): Promise<{ results?: unknown[]; success: boolean; meta: unknown }>;
    all<T = unknown>(): Promise<{ results?: T[]; success: boolean; meta: unknown }>;
    raw<T = unknown>(): Promise<T[]>;
  };
  exec(query: string): Promise<{ results?: unknown[]; success: boolean; meta: unknown }>;
  batch<T extends readonly unknown[]>(statements: T): Promise<unknown[]>;
  dump(): Promise<ArrayBuffer>;
}

/** Minimal structural view of the Cloudflare Email Service send() binding. */
export interface EmailSendBinding {
  send(options: {
    to: string | string[];
    from: string | { email: string; name: string };
    subject: string;
    html?: string;
    text?: string;
    cc?: string | string[];
    bcc?: string | string[];
    replyTo?: string | { email: string; name: string };
  }): Promise<{ messageId: string }>;
}

export interface BeekingEnv {
  DB?: D1DatabaseLike;
  MEDIA?: KvLikeNamespace;
  EMAIL?: EmailSendBinding;
  ASSETS?: { fetch(input: string | Request): Promise<Response> };
  BETTER_AUTH_SECRET?: string;
  ORDER_ACCESS_SECRET?: string;
  CART_SIGNING_SECRET?: string;
  ORIGIN?: string;
  ADMIN_EMAIL?: string;
  ADMIN_NOTIFY_EMAILS?: string;
  EMAIL_FROM?: string;
  WHATSAPP_NUMBER?: string;
  DATABASE_URL?: string;
  PAYMENT_INSTAPAY_ADDRESS?: string;
  PAYMENT_WALLET_NUMBER?: string;
  PAYMENTS_COD_ENABLED?: string;
  COD_HOLD_MINUTES?: string;
  ORDER_HOLD_MINUTES?: string;
  [key: string]: unknown;
}

type WaitUntil = (promise: Promise<unknown>) => void;

const globalRef = globalThis as typeof globalThis & {
  __beeking_env?: BeekingEnv;
  __beeking_wait_until?: WaitUntil;
  __beeking_env_validated?: boolean;
};

/** Called once from hooks.server.ts with the `cloudflare:workers` env. */
export function registerEnv(env: BeekingEnv | undefined | null, waitUntil?: WaitUntil): void {
  if (env && Object.keys(env).length) globalRef.__beeking_env = env;
  if (waitUntil) globalRef.__beeking_wait_until = waitUntil;
}

/** Test seam: drop registered bindings so specs start from process.env. */
export function clearRegisteredEnv(): void {
  globalRef.__beeking_env = undefined;
  globalRef.__beeking_wait_until = undefined;
  globalRef.__beeking_env_validated = undefined;
}

export function getEnv(): BeekingEnv {
  const fromProcess: BeekingEnv =
    typeof process !== "undefined" && process.env ? (process.env as BeekingEnv) : {};
  const merged: BeekingEnv = { ...fromProcess };
  for (const [key, value] of Object.entries(globalRef.__beeking_env ?? {})) {
    if (value !== undefined && value !== "") merged[key] = value;
  }
  return merged;
}

/**
 * Background work after the response (edge-cache fills). Uses the
 * `cloudflare:workers` waitUntil registered by hooks; elsewhere the promise
 * is simply observed so rejections never go unhandled.
 */
export function background(promise: Promise<unknown>): void {
  const observed = promise.catch((error: unknown) =>
    console.error("background task failed", error),
  );
  try {
    globalRef.__beeking_wait_until?.(observed);
  } catch (error) {
    console.error("background task failed", error);
  }
}

const MIN_SECRET_LENGTH = 32;
// Plausibility, not RFC completeness: one @ separating local part from a
// dotted domain, no whitespace anywhere (so empty/blank values never pass).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isPlausibleEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

/**
 * Pure production-env contract, exercised directly by unit tests and by
 * ensureEnvValidated() below. Throws on any misconfiguration so production fails
 * fast at startup instead of misbehaving per-request. Optional vars must be
 * well-formed when present; absent vars stay legal.
 */
export function validateProductionEnv(vars: Record<string, string | undefined>): void {
  const secret = vars.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set (required in production)");
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `BETTER_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters in production`,
    );
  }
  const orderAccessSecret = vars.ORDER_ACCESS_SECRET;
  if (!orderAccessSecret)
    throw new Error("ORDER_ACCESS_SECRET is not set (required in production)");
  if (orderAccessSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `ORDER_ACCESS_SECRET must be at least ${MIN_SECRET_LENGTH} characters in production`,
    );
  }
  // Optional dedicated cart-signing key (T12). When present it must be
  // strong like the other secrets.
  const cartSecret = vars.CART_SIGNING_SECRET;
  if (cartSecret !== undefined && cartSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `CART_SIGNING_SECRET must be at least ${MIN_SECRET_LENGTH} characters when set`,
    );
  }
  if (!vars.ORIGIN) throw new Error("ORIGIN is not set (required in production)");
  // A typo'd ORIGIN silently changes the Better Auth base URL and the host in
  // password-reset links, so require an absolute https URL (T10). Loopback
  // over plain HTTP is allowed for the local preview and the e2e suite
  // (scripts/e2e-setup.mjs sets ORIGIN=http://localhost:<port>).
  let originOk = false;
  try {
    const origin = new URL(vars.ORIGIN);
    originOk =
      origin.protocol === "https:" ||
      (origin.protocol === "http:" &&
        (origin.hostname === "localhost" || origin.hostname === "127.0.0.1"));
  } catch {
    originOk = false;
  }
  if (!originOk) {
    throw new Error("ORIGIN must be an absolute https URL in production");
  }
  // Bootstrap admin promotion compares this against sign-in emails; a typo'd
  // value would silently never promote anyone, so fail fast instead.
  const adminEmail = vars.ADMIN_EMAIL;
  if (adminEmail !== undefined && !isPlausibleEmail(adminEmail)) {
    throw new Error("ADMIN_EMAIL must be a plausible email address when set");
  }
  // A malformed shop number would silently hide every WhatsApp CTA, so it must
  // at least normalize to a plausible international number when set.
  const whatsappNumber = vars.WHATSAPP_NUMBER;
  if (whatsappNumber !== undefined && normalizeWhatsappNumber(whatsappNumber) === null) {
    throw new Error("WHATSAPP_NUMBER must be a plausible international number when set");
  }
}

/**
 * Boot-time production contract check, run once from hooks.server.ts on the
 * first request (registration must happen first, so this can no longer be a
 * module side effect). Skipped while building and in dev.
 */
export function ensureEnvValidated(): void {
  if (globalRef.__beeking_env_validated) return;
  globalRef.__beeking_env_validated = true;
  if (building || dev) return;
  validateProductionEnv(getEnv() as Record<string, string | undefined>);
}
