import { fail, redirect } from "@sveltejs/kit";
import { APIError } from "better-auth/api";
import { auth } from "#lib/server/auth.ts";
import { db } from "#lib/server/db/index.ts";
import { getLang } from "#lib/server/lang.ts";
import { safeRedirectTarget } from "#lib/server/login-redirect.ts";
import { AUTH_RATE_LIMITS, clientAddressKey, createDbRateLimiter } from "#lib/server/rate-limit.ts";
import { t } from "#lib/i18n/messages.ts";
import type { Actions, PageServerLoad } from "./$types";

const registerLimiter = createDbRateLimiter(db, AUTH_RATE_LIMITS.register);

export const load: PageServerLoad = (event) => {
  const redirectTo = event.url.searchParams.get("redirectTo");
  if (event.locals.user) redirect(302, safeRedirectTarget(redirectTo));
  return { redirectTo: safeRedirectTarget(redirectTo) };
};

export const actions: Actions = {
  register: async (event) => {
    const lang = getLang(event);
    if (!(await registerLimiter.allow(`register:${clientAddressKey(event)}`))) {
      return fail(429, { message: t(lang, "errors.tooManyAttempts") });
    }
    const form = Object.fromEntries(await event.request.formData());
    const name = typeof form.name === "string" ? form.name : "";
    const email = typeof form.email === "string" ? form.email : "";
    const password = typeof form.password === "string" ? form.password : "";
    if (!name.trim()) return fail(400, { message: t(lang, "errors.enterName") });
    try {
      await auth.api.signUpEmail({ body: { name, email, password } });
    } catch (error) {
      if (error instanceof APIError) return fail(400, { message: t(lang, "errors.signupFailed") });
      return fail(500, { message: t(lang, "errors.unexpected") });
    }
    redirect(302, safeRedirectTarget(event.url.searchParams.get("redirectTo")));
  },
};
