#!/usr/bin/env node
// Bundle size report for the adapter-cloudflare output. No extra deps:
// walks .svelte-kit/cloudflare/_app/immutable after `pnpm run build`,
// prints the largest JS/CSS assets (raw + gzip) and totals.
// Optional budget: BUNDLE_BUDGET_KB=<n> fails (exit 1) when total gzip
// JS+CSS exceeds n KiB, so CI can enforce a ceiling once a baseline is set.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

const ROOT = process.env.BUNDLE_DIR ?? ".svelte-kit/cloudflare/_app/immutable";
const TOP = Number(process.env.BUNDLE_TOP ?? 20);

if (!existsSync(ROOT)) {
  console.error(`No build output at ${ROOT} — run \`pnpm run build\` first.`);
  process.exit(2);
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const assets = walk(ROOT)
  .filter((path) => /\.(js|css)$/.test(path))
  .map((path) => {
    const raw = statSync(path).size;
    const gzip = gzipSync(readFileSync(path)).length;
    return { path: relative(ROOT, path), raw, gzip, kind: path.endsWith(".css") ? "css" : "js" };
  })
  .sort((a, b) => b.gzip - a.gzip);

const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
const totals = { js: { raw: 0, gzip: 0, count: 0 }, css: { raw: 0, gzip: 0, count: 0 } };
for (const asset of assets) {
  totals[asset.kind].raw += asset.raw;
  totals[asset.kind].gzip += asset.gzip;
  totals[asset.kind].count += 1;
}

console.log(`Top ${Math.min(TOP, assets.length)} assets by gzip size (${ROOT}):`);
for (const asset of assets.slice(0, TOP)) {
  console.log(
    `  ${kib(asset.gzip).padStart(10)} gzip  ${kib(asset.raw).padStart(10)} raw  ${asset.path}`,
  );
}
for (const kind of ["js", "css"]) {
  const t = totals[kind];
  console.log(
    `${kind.toUpperCase()} total: ${t.count} files, ${kib(t.raw)} raw, ${kib(t.gzip)} gzip`,
  );
}
const totalGzip = totals.js.gzip + totals.css.gzip;
console.log(`JS+CSS total gzip: ${kib(totalGzip)}`);

const budgetKb = Number(process.env.BUNDLE_BUDGET_KB ?? 0);
if (budgetKb > 0 && totalGzip > budgetKb * 1024) {
  console.error(`Over budget: ${kib(totalGzip)} > ${budgetKb} KiB (BUNDLE_BUDGET_KB)`);
  process.exit(1);
}
