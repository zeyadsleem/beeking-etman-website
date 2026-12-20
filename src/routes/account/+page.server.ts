import { fail, redirect } from "@sveltejs/kit";
import { APIError } from "better-auth/api";
import { auth } from "#lib/server/auth.ts";
import { db } from "#lib/server/db/index.ts";
import { clientAddressKey, createDbRateLimiter } from "#lib/server/rate-limit.ts";
import { getLang } from "#lib/server/lang.ts";
import { loginRedirectPath } from "#lib/server/login-redirect.ts";
import { nameSchema } from "#lib/server/name-schema.ts";
import { t } from "#lib/i18n/messages.ts";
import type { Actions, PageServerLoad } from "./$types";

const accountLimiter = createDbRateLimiter(db, { windowMs: 60_000, max: 15 });

export const load: PageServerLoad = (event) => {
  if (!event.locals.user) redirect(302, loginRedirectPath(event.url));
  return {
    lang: getLang(event),
    user: { name: event.locals.user.name, email: event.locals.user.email },
  };
};

export const actions: Actions = {
  updateName: async (event) => {
    const lang = getLang(event);
    if (!(await accountLimiter.allow(`acct:${clientAddressKey(event)}`))) {
      return fail(429, { nameError: t(lang, "errors.tooManyAttempts") });
    }
    const form = Object.fromEntries(await event.request.formData());
    const parsed = nameSchema(lang).safeParse(typeof form.name === "string" ? form.name : "");
    if (!parsed.success) {
      return fail(400, { nameError: t(lang, "schema.name") });
    }
    try {
      await auth.api.updateUser({
        body: { name: parsed.data },
        headers: event.request.headers,
      });
    } catch (error) {
      if (error instanceof APIError) return fail(400, { nameError: t(lang, "errors.unexpected") });
      return fail(500, { nameError: t(lang, "errors.unexpected") });
    }
    return { nameSaved: true };
  },

  signOut: async (event) => {
    await auth.api.signOut({ headers: event.request.headers });
    redirect(302, "/");
  },
};
