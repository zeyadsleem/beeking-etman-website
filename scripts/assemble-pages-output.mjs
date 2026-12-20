#!/usr/bin/env node
/**
 * Reshape adapter-cloudflare 10's Workers build output into the Cloudflare
 * Pages layout this project deploys (Kit 3 migration, 2026-12-20).
 *
 * Adapter 10 emits `.cloudflare/output/v1/workers/default/{assets,bundle}`
 * for a Workers deploy. Production is the existing Pages project
 * `beeking-etman-website` — its env vars/secrets and D1/KV bindings live in
 * Pages settings — and the CI workflow (which the snapshot-push route
 * cannot edit) uploads `.svelte-kit/cloudflare` + `.svelte-kit/output/server`
 * + `.svelte-kit/cloudflare-tmp` and runs `wrangler pages deploy
 * .svelte-kit/cloudflare`. This script recreates exactly that layout:
 *
 *   .cloudflare/.../assets  -> .svelte-kit/cloudflare/   (static + _headers)
 *   .cloudflare/.../bundle  -> .svelte-kit/cloudflare-tmp/ (server.js + server/)
 *   bundle/index.js         -> .svelte-kit/cloudflare/_worker.js
 *                              (import rewritten to ../cloudflare-tmp/server.js;
 *                              wrangler bundles the advanced-mode worker and
 *                              resolves the sibling import, as adapter 7 did)
 *
 * The generated worker entry reads bindings via `cloudflare:workers` and
 * static files via `env.ASSETS`, both of which Pages advanced mode provides.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const bundleDir = ".cloudflare/output/v1/workers/default/bundle";
const assetsDir = ".cloudflare/output/v1/workers/default/assets";
const pagesDir = ".svelte-kit/cloudflare";
const tmpDir = ".svelte-kit/cloudflare-tmp";

for (const dir of [bundleDir, assetsDir]) {
  if (!existsSync(dir)) {
    throw new Error(
      `assemble-pages-output: ${dir} missing — run \`vp build\` (adapter-cloudflare 10) first`,
    );
  }
}

rmSync(pagesDir, { recursive: true, force: true });
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(pagesDir, { recursive: true });
mkdirSync(tmpDir, { recursive: true });

cpSync(assetsDir, pagesDir, { recursive: true });
cpSync(bundleDir, tmpDir, { recursive: true });

const entry = readFileSync(join(bundleDir, "index.js"), "utf8");
if (!entry.includes("./server.js")) {
  throw new Error("assemble-pages-output: bundle/index.js does not import ./server.js");
}
writeFileSync(
  join(pagesDir, "_worker.js"),
  entry.replaceAll("./server.js", "../cloudflare-tmp/server.js"),
);
// The bundle entry now lives in cloudflare-tmp as a duplicate; remove it so
// only server.js + server/ remain, matching the adapter 7 artifact shape.
rmSync(join(tmpDir, "index.js"), { force: true });

// CI artifact also carries .svelte-kit/output/server; Kit 3's build already
// writes it, but guarantee the path exists either way.
if (!existsSync(".svelte-kit/output/server")) {
  cpSync(join(bundleDir, "server"), ".svelte-kit/output/server", { recursive: true });
}

for (const required of [
  join(pagesDir, "_worker.js"),
  join(pagesDir, "_headers"),
  join(tmpDir, "server.js"),
]) {
  if (!existsSync(required)) throw new Error(`assemble-pages-output: ${required} missing`);
}
console.log("assemble-pages-output: Pages layout ready in .svelte-kit/cloudflare");
