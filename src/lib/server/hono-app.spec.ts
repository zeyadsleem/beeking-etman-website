import { describe, expect, it } from "vite-plus/test";
import { createHonoApp } from "./hono-app.ts";

describe("hono api adapter", () => {
  it("health is ok when db check passes", async () => {
    const app = createHonoApp({ checkDb: async () => {} });
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
  it("health is 503 when db check fails", async () => {
    const app = createHonoApp({
      checkDb: async () => {
        throw new Error("down");
      },
    });
    const res = await app.request("/api/health");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
  });
});
