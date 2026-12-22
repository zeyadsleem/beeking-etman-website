/// <reference types="node" />
import { defineConfig } from "@playwright/test";
import path from "node:path";

// Single source of truth for the isolated miniflare D1 directory: the
// webServer chain and test-process helpers (clearRateLimitRows, setUserRole)
// must target the same database.
const E2E_PORT = Number(process.env.E2E_PORT ?? 4173);
const E2E_RUN_ID = process.env.E2E_RUN_ID ?? `${process.pid}-${Date.now()}`;
const E2E_STATE = path.resolve(".wrangler/state/e2e", E2E_RUN_ID);
process.env.E2E_RUN_ID = E2E_RUN_ID;
process.env.E2E_D1_STATE = E2E_STATE;
process.env.E2E_PORT ??= String(E2E_PORT);

export default defineConfig({
  use: {
    baseURL: `http://localhost:${E2E_PORT}`,
    // Capture a trace on the first retry so a transient CI failure (workerd
    // preview crash/restart, rate-limit window) is diagnosable from the
    // uploaded playwright-report artifact instead of a bare exit code.
    trace: "on-first-retry",
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `http://127.0.0.1:${E2E_PORT}/api/health`,
    stdout: "pipe",
    stderr: "pipe",
    reuseExistingServer: false,
    timeout: 300_000,
  },
  testMatch: "**/*.e2e.{ts,js}",
  workers: 1,
  // CI run 50844760611 failed the whole job on a single transient E2E
  // timeout (same code green in the two prior runs; full suite passes
  // locally). The suite already documents workerd preview crashes and
  // rate-limit windows as transient hazards, so retry in CI only — a
  // deterministic failure still fails after retries and is reported.
  retries: process.env.CI ? 2 : 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
});
