#!/usr/bin/env node
// Layer boundaries (~/AGENTS.md): domain pure (knows nobody) ->
// services depend on domain+db -> api/routes on top;
// frontend: UI SDK wrappers -> features -> pages. Fail closed in CI.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
const root = new URL("..", import.meta.url).pathname;
const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|svelte)$/.test(e) && !/\.spec\.ts$/.test(e)) files.push(p);
  }
})(join(root, "src"));
const violations = [];
for (const file of files) {
  const rel = relative(root, file);
  const src = readFileSync(file, "utf8");
  const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
  if (/from\s+["']bits-ui["']/.test(src))
    violations.push(`${rel}: bits-ui is retired, use #lib/components/ui (UI SDK)`);
  for (const imp of imports) {
    if (rel.startsWith("src/lib/domain/") && !imp.startsWith("./") && imp !== "zod")
      violations.push(`${rel}: domain must know nobody, imports ${imp}`);
    if (rel.startsWith("src/lib/domain/") && /(server|components|routes|features|db)/.test(imp))
      violations.push(`${rel}: domain imports upper layer ${imp}`);
    if (
      rel.startsWith("src/lib/components/ui/") &&
      /(server\/|routes\/|features\/)/.test(imp) &&
      !imp.includes("@ui-sdk")
    )
      violations.push(`${rel}: UI wrapper imports upper layer ${imp}`);
    if (rel.startsWith("src/lib/features/") && imp.includes("routes/"))
      violations.push(`${rel}: feature imports page layer ${imp}`);
    if (
      !rel.startsWith("src/routes/") &&
      !rel.startsWith("src/lib/server/") &&
      rel !== "src/hooks.server.ts" &&
      !/^src\/lib\/features\/[^/]+\/(context|router)\.ts$/.test(rel) &&
      imp.includes("server/db")
    )
      violations.push(`${rel}: only services/api may import db (${imp})`);
  }
}
if (violations.length) {
  console.error(violations.join("\n"));
  process.exit(1);
}
console.log(`architecture boundaries OK (${files.length} files)`);
