import { bindings, defineConfig } from "cf/config";

/**
 * Cloudflare configuration for adapter-cloudflare 10 (Kit 3 migration).
 *
 * Production still deploys to the existing Cloudflare Pages project
 * `beeking-etman-website` (scripts/assemble-pages-output.mjs reshapes the
 * adapter's Workers build output into the Pages layout the CI workflow and
 * `wrangler pages deploy` expect, so Pages env vars/secrets and the D1/KV
 * bindings configured there stay authoritative). This file declares the
 * same resources so `vp dev`/`vp build` get correct local bindings and a
 * future Workers deploy (`cf deploy`) is possible without re-deriving them.
 *
 * Secrets are declared only — real values live in the Pages project
 * settings, never in this repo.
 */
export default defineConfig({
  worker: {
    name: "beeking-etman-website",
    compatibilityDate: "2026-08-18",
    compatibilityFlags: ["nodejs_als", "nodejs_compat"],
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "beeking", id: "93fc332c-83b9-4cc0-abbc-5b08d5ccfbbc" }),
      MEDIA: bindings.kv({ id: "8b48e8ac78804d37bd07d229de466821" }),
      ORIGIN: bindings.text("https://beeking-etman-website.pages.dev"),
      BETTER_AUTH_SECRET: bindings.secret(),
      ORDER_ACCESS_SECRET: bindings.secret(),
      CART_SIGNING_SECRET: bindings.secret(),
      ADMIN_EMAIL: bindings.secret(),
      ADMIN_NOTIFY_EMAILS: bindings.secret(),
      EMAIL_FROM: bindings.secret(),
      WHATSAPP_NUMBER: bindings.secret(),
      PAYMENT_INSTAPAY_ADDRESS: bindings.secret(),
      PAYMENT_WALLET_NUMBER: bindings.secret(),
    },
  },
});
