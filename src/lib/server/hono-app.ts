import { Hono } from "hono";

/**
 * Hono API adapter (essential-stack backend layer): small JSON endpoints are
 * served by a Hono app mounted from SvelteKit `+server.ts` routes, so routing,
 * middleware and typed JSON responses come from the ready library instead of
 * hand-rolled handlers. oRPC remains the contract layer for search; Better
 * Auth remains the auth layer. Dependencies are injected for unit tests.
 */
export function createHonoApp(deps: { checkDb: () => Promise<void> }) {
  const app = new Hono();
  app.get("/api/health", async (c) => {
    try {
      await deps.checkDb();
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false }, 503);
    }
  });
  app.notFound((c) => c.json({ ok: false, error: "not_found" }, 404));
  return app;
}
