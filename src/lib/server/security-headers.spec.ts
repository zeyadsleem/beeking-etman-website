import { describe, expect, it } from "vite-plus/test";
import { applySecurityHeaders } from "./security-headers";

describe("applySecurityHeaders", () => {
  it("sets HSTS, nosniff, frame and report-only CSP headers", () => {
    const response = applySecurityHeaders(new Response("ok"));
    expect(response.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("content-security-policy-report-only")).toContain(
      "frame-ancestors 'none'",
    );
    expect(response.headers.get("content-security-policy")).toBeNull();
  });

  it("does not overwrite headers a route already set", () => {
    const response = applySecurityHeaders(
      new Response("ok", { headers: { "x-frame-options": "SAMEORIGIN" } }),
    );
    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });
});
