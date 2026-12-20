import type { auth } from "#lib/server/auth.ts";

type AuthSession = typeof auth.$Infer.Session;

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
//
// Kit 3 / adapter-cloudflare 10 removed `event.platform` / `App.Platform`:
// Cloudflare bindings (DB, MEDIA, EMAIL) and secrets are read through
// `getEnv()` in #lib/server/env.ts, registered once by hooks.server.ts from
// the `cloudflare:workers` module.

declare global {
  namespace App {
    interface Locals {
      user?: AuthSession["user"];
      session?: AuthSession["session"];
    }

    // interface Error {}
    // interface PageData {}
    // interface PageState {}
  }
}

export {};
