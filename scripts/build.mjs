#!/usr/bin/env node
import { spawnSync } from "node:child_process";
for (const [cmd, args] of [
  ["node", ["scripts/fetch-deploy-assets.mjs"]],
  ["node_modules/.bin/vp", ["build"]],
  ["node", ["scripts/assemble-pages-output.mjs"]],
]) {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
