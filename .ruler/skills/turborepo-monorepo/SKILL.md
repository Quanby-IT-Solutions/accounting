---
name: turborepo-monorepo
description: Accounting's Turborepo monorepo structure and pnpm workspace conventions. Use when adding packages, configuring build pipelines, managing dependencies, running scripts, or working with the monorepo root config. Triggers on tasks involving workspace setup, package management, turbo.json, pnpm-workspace.yaml, catalogs, or cross-package dependencies.
frameworks:
  - turborepo
languages:
  - typescript
category: tooling
updated: 2026-12-07
---

# Turborepo Monorepo Skill (accounting)

> Accounting: ported for AGT-2. The template's Flutter app, `dev:mobile`, `test:e2e:web` scripts, Sentry catalog entries and "push schema / run migrations" database scripts are not accounting's; the guarded `db:*` commands are described below instead.

## Quick Reference

**When to Use**: Adding workspace packages, configuring build pipelines, managing dependencies, or cross-package operations

**Package Manager**: pnpm (version pinned in root `package.json` `packageManager`; NEVER npm, yarn or npx; use `pnpm dlx` for one-off binaries)

**Runtime**: Node.js per `.nvmrc` and root `engines`

## Workspace Structure

```
accounting/
├── apps/
│   ├── web/              # @repo/web — Next.js 16 frontend (port 3001)
│   ├── backend/          # @repo/backend — NestJS 11 API server (port 3000, /api/v1)
│   └── ocr-worker/       # private OCR service (port 8001, Python; not a pnpm workspace package)
├── packages/
│   ├── auth/             # @repo/auth — Better Auth config, workspace session, deployment
│   ├── db/               # @repo/db — Drizzle schema + client (shared database; sub-path exports only)
│   ├── contracts/        # @repo/contracts — oRPC contracts, Zod schemas, app routes, invoice maths
│   ├── observability/    # @repo/observability — shared log redaction (OBS-1)
│   └── e2e-web/          # @repo/e2e-web — Playwright suite and default-mode diff baseline
├── scripts/              # .mjs scripts (guard-db.mjs, ci-unit-tests.sh, tickets-to-issues.mjs), __tests__
├── tooling/
│   ├── eslint/           # @repo/eslint-config — eslint.config.mjs, nest.mjs, next.mjs, pkg.mjs
│   ├── prettier/         # @repo/prettier-config
│   └── typescript/       # @repo/tsconfig — next.json, nest.json, pkg, tool
├── turbo.json            # Task pipeline configuration
├── pnpm-workspace.yaml   # Workspace definition + catalogs
└── package.json          # Root scripts
```

## pnpm Workspace Config (`pnpm-workspace.yaml`)

```yaml
packages:
  - apps/*
  - packages/*
  - tooling/*

catalog:            # shared versions; read the file for the current list and versions
  better-auth: ...
  drizzle-orm: ...  # beta; upgraded only by DEP-3 with a zero schema-diff proof (D14)
  next: ...
  zod: ...
  # comments name the ticket that added an entry (e.g. "# API-4: ...", "# OBS-1: ...")

catalogs:
  react19: { "@types/react": ..., "@types/react-dom": ..., react: ..., react-dom: ... }

linkWorkspacePackages: true
onlyBuiltDependencies: [...]   # allow-list for dependency build scripts
overrides: {...}               # bounded security overrides (DEP-2), each commented
patchedDependencies: {...}
publicHoistPattern: ["@ianvs/prettier-plugin-sort-imports", prettier-plugin-tailwindcss]
```

- Reference a catalogued version with `"dep": "catalog:"`, or a named catalog with `"dep": "catalog:react19"`.
- Dependency tickets (DEP-*) own versions and overrides. Feature tickets only **add** catalog entries, with a comment naming the ticket (`docs/DOMAIN-MODEL.md` "Cross-epic ownership risks").
- `pnpm lint:ws` (sherif) runs on every install, including Docker builds. A new package or dependency must pass it.

## Common Scripts

### Development
```bash
pnpm --filter @repo/contracts build   # once, before pnpm dev
pnpm dev              # turbo watch dev --continue (all apps)
pnpm dev:web          # web (+deps)
pnpm dev:backend      # backend (+deps)
```

### Build & Quality
```bash
pnpm build            # turbo run build
pnpm start            # turbo run start
pnpm lint             # ESLint, check only (cached)
pnpm lint:fix
pnpm format           # Prettier, check only (cached)
pnpm format:fix       # rewrites every package; prefer pnpm exec prettier --write <changed files> (D19)
pnpm typecheck        # tsc --noEmit across packages
pnpm lint:ws          # workspace dependency check (sherif)
```

### Test
```bash
pnpm test             # turbo run test: Jest (backend), Vitest (web), node --test (packages)
pnpm test:cov
bash scripts/ci-unit-tests.sh          # exactly what CI's "Unit tests" job runs; no database
pnpm --filter @repo/e2e-web e2e        # Playwright with a harness-owned Postgres container
pnpm --filter @repo/e2e-web backend-e2e  # backend test/*.e2e-spec.ts on the same throwaway database
```

### Database (read `project-rules.md` §1 first)
```bash
pnpm db:push | db:seed | db:fresh | db:migrate   # guarded: scripts/guard-db.mjs runs first
pnpm db:generate | db:studio                     # not guarded; only when the user asks
```

The four guarded commands refuse a database named in `SEED_PROTECTED_DATABASES` (default `invoicing`) or `NODE_ENV=production`. Even so, run them only against a disposable database; the configured `invoicing` database is shared and in production. Never set `SEED_ALLOW_PROTECTED_DATABASE` (an operator decision). The package-level `pnpm --filter @repo/db push|seed|fresh|drop|migrate`, `bootstrap:onprem`, `module-schema`, `apply-custom-migrations` and `repair:*` are **not guarded**: never run them against a configured database. Schema changes are out of scope for agents.

### Auth
```bash
pnpm auth:generate    # writes packages/auth/auth-schema.generated.ts (git-ignored) to compare with packages/db/src/schema.ts
```

## Turbo Pipeline (`turbo.json`)

```json
{
	"tasks": {
		"topo": { "dependsOn": ["^topo"] },
		"build": { "dependsOn": ["^build", "^typecheck"], "outputs": [".cache/tsbuildinfo.json", "dist/**"], "cache": true },
		"dev": { "dependsOn": ["^build"], "cache": false, "persistent": false },
		"start": { "dependsOn": ["^build", "build"], "cache": false, "persistent": true },
		"format": { "outputs": [".cache/.prettiercache"], "outputLogs": "new-only" },
		"format:fix": { "cache": false },
		"lint": { "dependsOn": ["^topo", "^build"], "outputs": [".cache/.eslintcache"], "cache": true },
		"lint:fix": { "cache": false, "dependsOn": ["^topo", "^build"] },
		"typecheck": { "dependsOn": ["^topo", "^build"], "outputs": [".cache/tsbuildinfo.json"], "cache": true },
		"test": { "dependsOn": ["^build", "^test"], "cache": true, "outputs": ["coverage/**", "dist/**"] },
		"test:cov": { "dependsOn": ["^build", "^test:cov"], "cache": true, "outputs": ["coverage/**"] },
		"test:e2e": { "cache": false, "persistent": false, "passThroughEnv": ["E2E_*", "PLAYWRIGHT_*", "CI"] },
		"push": { "cache": false, "interactive": true },
		"studio": { "cache": false, "persistent": true }
	},
	"globalEnv": [],
	"globalPassThroughEnv": ["NODE_ENV", "CI", "VERCEL", "VERCEL_ENV", "VERCEL_URL", "npm_lifecycle_event"]
}
```

**Key points:**
- `topo` is a synthetic anchor task that lint/typecheck depend on to force topological ordering without a build side effect.
- `build` depends on `^build` and `^typecheck`; `dev`, `test:e2e`, `push` and `studio` are uncached.
- Root `pnpm test:e2e` would include the backend's `test:e2e`, which refuses to run outside the harness on purpose; use the `@repo/e2e-web` commands above.

## Package Cross-References

```json
// consumer package.json
{ "dependencies": { "@repo/auth": "workspace:*", "@repo/contracts": "workspace:*", "@repo/db": "workspace:*" } }
```

```typescript
import { getAuth } from "@repo/auth"
import { v1Contract, type AppRoutePath } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"      // @repo/db has no root entry
import { userPageAccess } from "@repo/db/schema"
import { sanitizeLogUrl } from "@repo/observability"
```

The web app never imports `@repo/db` in source; all data goes through the backend API.

### Next.js transpilePackages

```typescript
// apps/web/next.config.ts
transpilePackages: ["@repo/auth", "@repo/backend", "@repo/contracts", "@repo/db", "@t3-oss/env-core", "@t3-oss/env-nextjs"]
```

## Creating a New Package

Only when a ticket names it in `docs/DOMAIN-MODEL.md` "Files and packages added". See `.ruler/packages-rules.md`.

1. `packages/[name]/` with `src/index.ts`, `package.json`, `tsconfig.json`.
2. Manifest (model: `packages/observability/package.json`):
   ```json
   { "name": "@repo/[name]", "private": true, "type": "module",
     "main": "./dist/index.js", "types": "./dist/index.d.ts",
     "exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } },
     "scripts": { "build": "tsc", "dev": "tsc --watch", "typecheck": "tsc --noEmit",
                  "lint": "...", "format": "...", "test": "pnpm build && node --test test/*.test.mjs" } }
   ```
3. TypeScript config: `{ "extends": "@repo/tsconfig/pkg", "include": ["src"] }`.
4. Tests are `test/*.test.mjs` run with `node --test` against `dist/`, never Vitest, never a database.
5. Add to consumers with `"@repo/[name]": "workspace:*"`. Use `catalog:` versions; `pnpm lint:ws` must pass.
6. If a production image needs it, check the Dockerfiles' copy lists. Dockerfiles are production paths, so changes need the ticket's say-so (zero-impact rule 4).

## Tooling Config Sharing

```javascript
// eslint.config.mjs
import nestConfig from "@repo/eslint-config/nest.mjs"
export default [...nestConfig]
```
```json
// tsconfig.json  (apps/web -> next.json, apps/backend -> nest.json, packages -> pkg, scripts -> tool)
{ "extends": "@repo/tsconfig/next.json" }
```
```json
// package.json
{ "prettier": "@repo/prettier-config" }
```

Do not port the template's `tooling/eslint/next.mjs` or `tooling/typescript/next.json` tweaks (D25).

## Key Rules

1. Always `pnpm`; never `npm`, `yarn` or `npx`.
2. `workspace:*` for internal deps; `catalog:` / `catalog:react19` for shared versions.
3. Packages with a root export have one `index.ts`; apps add no new barrels (`no-barrel-files.md`).
4. Run `pnpm lint && pnpm typecheck` before committing; format only the files you changed (D19).
5. Add workspace packages the web app needs to `transpilePackages` (`next.config.ts`).
6. New env vars: the app's `.env.example`, its env validation, and `docs/DOMAIN-MODEL.md` with a default equal to today.
7. Never run a database write command against the configured database.
