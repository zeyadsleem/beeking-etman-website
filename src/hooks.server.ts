import type { Handle } from "@sveltejs/kit";
import { building } from "$app/environment";
import { auth } from "$lib/server/auth";
import { db } from "$lib/server/db";
import { getLang } from "$lib/server/lang";
import { clientAddressKey, createDbRateLimiter, AUTH_RATE_LIMITS } from "$lib/server/rate-limit";
import { getDir, t } from "$lib/i18n/messages";
import { applySecurityHeaders } from "$lib/server/security-headers";
import { svelteKitHandler } from "better-auth/svelte-kit";

// Better Auth's JSON API (POST /api/auth/sign-in/email, /api/auth/sign-up/email)
// is served by the svelteKitHandler below and would otherwise bypass the
// rate limiter that guards the form actions. Limit the same paths here, with
// the same windows/keys as the matching form actions so both entry points
// share one bucket per endpoint (login 10/60s, register 5/1h).
const loginLimiter = createDbRateLimiter(db, AUTH_RATE_LIMITS.login);
const registerLimiter = createDbRateLimiter(db, AUTH_RATE_LIMITS.register);
const resetLimiter = createDbRateLimiter(db, AUTH_RATE_LIMITS.reset);

const AUTH_RATE_LIMITED_PATHS = new Map<string, (ip: string) => Promise<boolean>>([
  ["/sign-in/email", (ip) => loginLimiter.allow(`login:${ip}`)],
  ["/sign-up/email", (ip) => registerLimiter.allow(`register:${ip}`)],
  // Both path names are mapped because the endpoint has been renamed across
  // Better Auth versions; whichever path the runtime serves is throttled (T3).
  ["/request-password-reset", (ip) => resetLimiter.allow(`reset:${ip}`)],
  ["/forget-password", (ip) => resetLimiter.allow(`reset:${ip}`)],
]);

const handleBetterAuth: Handle = async ({ event, resolve }) => {
  const session = await auth.api.getSession({ headers: event.request.headers });

  if (session) {
    event.locals.session = session.session;
    event.locals.user = session.user;
  }

  if (!building && event.request.method === "POST" && event.url.pathname.startsWith("/api/auth/")) {
    const limiter = AUTH_RATE_LIMITED_PATHS.get(event.url.pathname.slice("/api/auth".length));
    if (limiter && !(await limiter(clientAddressKey(event)))) {
      return new Response(
        JSON.stringify({ message: t(getLang(event), "errors.tooManyAttempts") }),
        {
          status: 429,
          headers: { "content-type": "application/json" },
        },
      );
    }
  }

  return svelteKitHandler({ event, resolve, auth, building });
};

// app.html is authored ar/rtl (the primary audience). Rewrite lang/dir on
// the server for English visitors so first paint is already LTR — otherwise
// hydration flips direction after paint, shifting the whole layout (CLS).
export const handle: Handle = async ({ event, resolve }) => {
  const lang = getLang(event);
  const response = await handleBetterAuth({
    event,
    resolve: (e, opts) =>
      resolve(e, {
        ...opts,
        transformPageChunk: ({ html }) =>
          html.replace('<html lang="ar" dir="rtl">', `<html lang="${lang}" dir="${getDir(lang)}">`),
      }),
  });
  return applySecurityHeaders(response);
};
