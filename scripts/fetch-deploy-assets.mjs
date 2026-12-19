#!/usr/bin/env node
// Generated WebP imagery and some font files ship in the Cloudflare Pages
// deploy assets but are not in git (snapshot pushes are text-only). A fresh
// CI checkout therefore builds a site with broken images/fonts, which fails
// E2E geometry checks — and a CI deploy would overwrite production without
// those assets. Fetch any missing file from the live site before building.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const BASE = process.env.ASSET_BASE_URL ?? "https://beeking-etman-website.pages.dev";

const FILES = [
  "fonts/cairo-latin-wght-normal.woff2",
  "fonts/tajawal-arabic-400-normal.woff2",
  "fonts/tajawal-arabic-500-normal.woff2",
  "fonts/tajawal-arabic-700-normal.woff2",
  "fonts/tajawal-arabic-800-normal.woff2",
  "fonts/tajawal-latin-400-normal.woff2",
  "fonts/tajawal-latin-500-normal.woff2",
  "fonts/tajawal-latin-700-normal.woff2",
  "fonts/tajawal-latin-800-normal.woff2",
  "images/generated/hero-apiary.webp",
  "images/generated/honey-jars.webp",
  "images/generated/beekeeper-work.webp",
  "images/generated/honeycomb-close.webp",
  ...[
    "bee-suit",
    "blackseed-jar",
    "cartons",
    "citrus-jar",
    "comb-honey",
    "empty-jars",
    "extractor",
    "feeder",
    "frames",
    "gloves",
    "hive-box",
    "hive-tools",
    "jar-1kg-glass",
    "jar-500g",
    "jerrycan-30kg",
    "nuts-honey-jar",
    "plastic-jar-1kg",
    "pollen-jar",
    "propolis-bottle",
    "queen-cage",
    "royal-jelly-pot",
    "sidr-dark-jar",
    "smoker",
    "squeeze-bottle",
  ].map((name) => `images/generated/products/${name}.webp`),
  ...[
    "hero-honey-pour",
    "hero-apiary-dawn",
    "comb-macro",
    "jars-lifestyle",
    "beekeeper-frame",
    "honey-breakfast",
    "sidr-dark",
    "nuts-honey",
    "equipment-flatlay",
    "tea-honey",
  ].map((name) => `images/luxury/${name}.webp`),
];

let fetched = 0;
for (const file of FILES) {
  const dest = `static/${file}`;
  if (existsSync(dest)) continue;
  const res = await fetch(`${BASE}/${file}`);
  if (!res.ok) throw new Error(`fetch ${file}: HTTP ${res.status}`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  fetched++;
}
console.log(`fetch-deploy-assets: ${fetched} missing file(s) restored from ${BASE}`);
