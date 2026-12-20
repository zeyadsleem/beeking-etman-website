// Narrow local declaration instead of @cloudflare/workers-types globals
// (which override DOM lib types such as Response.json() in client code).
// Only hooks.server.ts imports this module; see #lib/server/env.ts.
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
  export function waitUntil(promise: Promise<unknown>): void;
}
