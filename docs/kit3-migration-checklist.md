# Kit 3 + Vite+ 1.x migration checklist (prep, 2026-12-20)

Status: DONE 2026-12-20. Kit 3.5.3 + adapter-cloudflare 10.0.1 + Vite+ 1.11.1
deployed to production Pages (deployment 290bb78b) after preview staging
(kit3-preview branch) proved `cloudflare:workers` on real Pages. Gates:
svelte-check 0 errors, vp check 0 errors, unit 643/643, coverage green,
e2e 68/68, mobile audit 80/80 (320/360/390/414/1280, ar/en, light/dark).
Key adaptations: env seam in src/lib/server/env.ts (hooks registers
cloudflare:workers env; plain_text Pages vars are NOT exposed there — all
production vars are secret_text, keep them that way), lazy auth/db proxies,
scripts/assemble-pages-output.mjs reshapes adapter-10 Workers output into
the Pages advanced-mode layout CI deploys. HoneyScene/gsap/three/lottie
deps removed; honey-studio.ts is a stub (files remain, snapshot cannot
delete). Rollback: previous production deployment a24b1d0e.
Plan: `~/workspace/research/stack-upgrade-plan-2026-12-20.md`.

## Current → target

| Piece                        | Now                                | Target (as proven in Mawid/Delivery) |
| ---------------------------- | ---------------------------------- | ------------------------------------ |
| @sveltejs/kit                | ^2.63.0                            | ^3.5.3                               |
| @sveltejs/adapter-cloudflare | ^7.2.9                             | ^10.0.x                              |
| @sveltejs/vite-plugin-svelte | ^7.1.2                             | ^7.3.x                               |
| vite-plus (catalog)          | 0.2.9                              | 1.11.x                               |
| vite (catalog alias)         | @voidzero-dev/vite-plus-core@0.2.9 | vite-plus 1.x core                   |
| vitest (catalog)             | 4.1.10                             | version pinned by vite-plus 1.x      |
| svelte                       | ^5.56.1                            | ^5.61.x                              |
| better-auth / auth           | ^1.7.1                             | ^1.7.31                              |
| drizzle-orm / drizzle-kit    | ^0.45.2 / ^0.31.10                 | ^0.45.4 / latest 0.31.x              |
| zod                          | ^4.4.3                             | ^4.6.x                               |
| bits-ui                      | ^2.18.1                            | ^2.24.x (check vite peer warning)    |

## Breaking-change surface in this codebase (audited 2026-12-20)

- `$lib` imports: 179 files → Kit 3 `#lib/...` with explicit extensions
  (`.ts` / `.svelte`). Mechanical codemod; verify no extensionless leftovers,
  including `$lib/server/...` type imports in components and spec mocks.
- `$app/environment` (`browser`, `building`): 9 files → `$app/env` in Kit 3.
  `$app/state` (7), `$app/navigation` (7), `$app/forms` (14) mostly unchanged.
- `event.platform` / `App.Platform`: adapter-cloudflare 10 removes `platform`;
  bindings come from `cloudflare:workers` `env`. Touch points:
  `src/app.d.ts` (Platform interface), `src/lib/server/db/index.ts`
  (`platform.env.DB`), `src/lib/server/auth.ts`, `src/lib/server/email.ts`
  (`platform.env.EMAIL`), `src/lib/server/admin/product-form.ts` and
  `src/routes/admin/products/[id]/+page.server.ts` (`platform.env.MEDIA`),
  plus specs fabricating `platform` (admin product page specs, email.spec,
  catalog-cleanup.spec). Decide one `getEnv()` seam so tests keep injecting.
- `$env/dynamic/private`: 17 files (incl. `vi.mock` in specs). Kit 3 env
  handling changes — re-check each secret read (auth, cart-cookie,
  order-access, checkout, login) against the new module shape; keep mocks in
  sync or tests silently read real env.
- Config: no `svelte.config.js` today — Kit options already live in
  `vite.config.ts` `sveltekit({...})` (runes compilerOptions, adapter,
  typescript config hook). Kit 3 keeps this shape; add `cloudflare.config.ts`
  for adapter-cloudflare 10 (bindings DB/MEDIA, compat flags) and retire the
  Pages-specific parts of `wrangler.jsonc` (`pages_build_output_dir`).
  `csrf.trustedOrigins` replaces the old csrf origin check — set explicitly
  for the production origin + localhost, then test form actions + Better
  Auth POSTs (rate limiter in hooks.server.ts) end to end.
- Vite+ 0.2.9 → 1.11: catalog entries + `minimumReleaseAgeExclude` list in
  `pnpm-workspace.yaml` must be rewritten; `overrides` (vite/vitest catalog,
  `@sveltejs/kit>cookie`, lodash, esbuild) re-validated — drop what Kit 3 /
  vite-plus 1.x makes unnecessary. `vite.config.ts` uses `lazyPlugins`,
  `staged`, `fmt`, `lint.jsPlugins` (vite-plus oxlint plugin) and the
  `vite-plus/test/browser-playwright` import — all need re-checking against
  1.x APIs. Keep `check` script = svelte-check (`vp check` typecheck is not
  svelte-check). `.vite-hooks` + `vp config` in `prepare` re-verify.
- CI (`.github/workflows/ci.yml`): pnpm 11.21.0 + Node 22, `vp check`,
  coverage floor, drizzle migrate on throwaway SQLite, build, Playwright,
  artifact hand-off to migrate-production + deploy-production (Pages).
  Adapter 10 output layout may change the artifact paths
  (`.svelte-kit/cloudflare`, `output/server`, `cloudflare-tmp`) — update and
  prove a staging deploy before production. Workflow files cannot be
  snapshot-pushed; CI edits need a real git push or the GitHub UI.
- Unused deps: `gsap` and `lottie-web` have zero imports — drop.
  `three` IS used (`src/lib/components/landing/honey-studio.ts`, lazy-loaded
  by HoneyScene) — keep or replace deliberately, do not drop blindly.
- `scripts/fetch-deploy-assets.mjs` runs before `vp build` (deploy-only
  binaries restored from production). Keep working through the migration;
  a CI build without those assets overwrites production imagery.
- Service worker (`static/sw.js`, `/sw.js` no-cache header) + `_headers`:
  re-verify both survive adapter 10 output; CSP is report-only since
  2026-12-20 — collect violations before ever enforcing.

## Migration order (single PR/branch, gates at each step)

1. Fresh D1 backup (native export is blocked by the FTS5 virtual table —
   use the manual dump method; verify restore + integrity + FTS backfill).
   Note: 2026-12-20 backup in `backups/` (git-excluded), 188 products.
2. Bump better-auth/drizzle/zod/bits-ui/svelte within Kit 2; gates green.
3. Vite+ 0.2.9 → 1.11 on Kit 2 if supported, else combine with step 4 and
   accept the bigger diff. Gates: `vp check`, svelte-check, unit, coverage
   floor, build, Playwright, `analyze:bundle` vs baseline.
4. Kit 3 + adapter-cloudflare 10: codemod `#lib`, `$app/env`, platform →
   `cloudflare:workers`, `cloudflare.config.ts`, csrf.trustedOrigins.
5. Staging deploy (separate Pages project / preview branch) against a
   restored copy of the D1 backup: home, products (188), search (FTS),
   cart, checkout, login/register, admin product image upload (KV MEDIA),
   order flow, RTL/EN, mobile 320–414px, light/dark.
6. Production: merge → CI test → migrate (no schema change expected) →
   environment-approved deploy → live smoke + headers check → rollback plan
   is the previous Pages deployment + D1 backup restore.
