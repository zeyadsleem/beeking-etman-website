import { fail, redirect } from "@sveltejs/kit";
import { getEnv } from "#lib/server/env.ts";
import { db } from "#lib/server/db/index.ts";
import { clearCartCookie, getCartSecret, readCartCookie } from "#lib/server/cart-cookie.ts";
import { getOrderAccessSecret, setOrderAccessCookie } from "#lib/server/order-access.ts";
import { issueCheckoutNonce, verifyCheckoutNonce } from "#lib/server/checkout-nonce.ts";
import { createCheckoutSchema, formatZodErrors } from "#lib/server/checkout-schema.ts";
import { createAddress, listAddressSummaries } from "#lib/server/addresses.ts";
import { createOrder } from "#lib/server/orders.ts";
import {
  availablePaymentMethods,
  isPaymentMethodAvailable,
  holdDeadline,
  settlementConfig,
} from "#lib/server/settlement/config.ts";
import { clientAddressKey, createDbRateLimiter } from "#lib/server/rate-limit.ts";
import { resolveCartItems } from "#lib/server/store.ts";
import { computeTotals } from "#lib/cart.ts";
import { GOVERNORATE_ORDER, DEFAULT_GOVERNORATE } from "#lib/shipping.ts";
import { t } from "#lib/i18n/messages.ts";
import { getLang } from "#lib/server/lang.ts";
import { sendOrderConfirmation } from "#lib/server/email.ts";
import type { Actions, PageServerLoad } from "./$types";

const CHECKOUT_LIMIT = createDbRateLimiter(db, { windowMs: 60_000, max: 10 });

export type CheckoutFail = {
  errors: Record<string, string>;
  values: Record<string, FormDataEntryValue>;
};

export const load: PageServerLoad = async (event) => {
  const lang = getLang(event);
  event.setHeaders({ "cache-control": "private, no-store" });
  const lines = readCartCookie(event.cookies, getCartSecret(getEnv()));
  if (lines.length === 0) redirect(302, "/cart");
  const { items, missing } = await resolveCartItems(db, lines, lang);
  if (items.length === 0) redirect(302, "/cart");
  let savedAddresses: Awaited<ReturnType<typeof listAddressSummaries>> = [];
  if (event.locals.user) {
    savedAddresses = await listAddressSummaries(db, event.locals.user.id);
  }
  const settlement = settlementConfig(getEnv());
  return {
    nonce: await issueCheckoutNonce(event.cookies, getOrderAccessSecret(getEnv())),
    items,
    missingVariantIds: missing,
    totals: computeTotals(items),
    governorates: GOVERNORATE_ORDER,
    defaultGovernorate: DEFAULT_GOVERNORATE,
    savedAddresses,
    isLoggedIn: Boolean(event.locals.user),
    paymentMethods: availablePaymentMethods(settlement),
  };
};

export const actions: Actions = {
  submit: async (event) => {
    const { request, cookies, locals } = event;
    const lang = getLang(event);
    const form = Object.fromEntries(await request.formData());

    if (!(await CHECKOUT_LIMIT.allow(`checkout:${clientAddressKey(event)}`))) {
      const errors: Record<string, string> = { cart: t(lang, "errors.tooManyAttempts") };
      return fail(429, { errors, values: form } satisfies CheckoutFail);
    }

    const parsed = createCheckoutSchema(lang).safeParse(form);
    if (!parsed.success) {
      return fail(400, {
        errors: formatZodErrors(parsed.error),
        values: form,
      } satisfies CheckoutFail);
    }

    if (!(await verifyCheckoutNonce(cookies, parsed.data.nonce, getOrderAccessSecret(getEnv())))) {
      const errors: Record<string, string> = { cart: t(lang, "schema.nonce") };
      return fail(403, {
        errors,
        values: form,
      } satisfies CheckoutFail);
    }

    if (!isPaymentMethodAvailable(settlementConfig(getEnv()), parsed.data.paymentMethod)) {
      const errors: Record<string, string> = {
        paymentMethod: t(lang, "checkout.methodUnavailable"),
      };
      return fail(400, { errors, values: form } satisfies CheckoutFail);
    }

    const lines = readCartCookie(cookies, getCartSecret(getEnv()));
    const result = await createOrder(
      db,
      lines,
      {
        email: parsed.data.email,
        name: parsed.data.name,
        phone: parsed.data.phone,
        address: parsed.data.address,
        city: parsed.data.city,
        governorate: parsed.data.governorate,
      },
      parsed.data.nonce,
      locals.user?.id,
      lang,
      {
        method: parsed.data.paymentMethod,
        holdExpiresAt: holdDeadline(parsed.data.paymentMethod, getEnv()),
      },
    );

    if (!result.ok) {
      const errors: Record<string, string> = {
        cart: lines.length === 0 ? t(lang, "checkout.cartEmpty") : result.message,
      };
      return fail(409, { errors, values: form } satisfies CheckoutFail);
    }

    await setOrderAccessCookie(cookies, result.orderId, getOrderAccessSecret(getEnv()));
    if (result.outcome === "replayed") {
      redirect(303, `/checkout/success/${result.orderId}?replayed=1`);
    }
    clearCartCookie(cookies);
    if (locals.user && form.saveAddress === "on") {
      // Best-effort only: a thrown DB error here must never surface as a
      // failed request — the order already exists and the cart is cleared,
      // so an error page would invite a duplicate-order retry. The redirect
      // deliberately stays outside the try so it always propagates.
      try {
        const saved = await createAddress(db, locals.user.id, {
          label: `${parsed.data.city} — ${parsed.data.name}`.slice(0, 40),
          name: parsed.data.name,
          phone: parsed.data.phone,
          address: parsed.data.address,
          city: parsed.data.city,
        });
        if (!saved.ok) console.error("post-checkout address save failed:", saved.error);
      } catch (cause) {
        console.error("post-checkout address save failed:", cause);
      }
    }

    // Best-effort order confirmation email — never block the redirect.
    try {
      await sendOrderConfirmation(db, result.orderId);
    } catch (e) {
      console.error("[checkout] order confirmation email failed", e);
    }

    redirect(303, `/checkout/success/${result.orderId}`);
  },
};
