---
description: Shared packages and tooling conventions
globs: ["packages/**/*.ts", "packages/**/*.mjs", "tooling/**/*.ts", "tooling/**/*.js", "tooling/**/*.mjs"]
alwaysApply: false
---

# Shared Packages & Tooling Rules

## Overview

- **`packages/`** - Shared code consumed by apps
- **`tooling/`** - ESLint, Prettier and TypeScript configs

## Packages (`packages/`)

### Current Packages

| Package           | Import                                                    | Purpose                                                        |
| ----------------- | --------------------------------------------------------- | -------------------------------------------------------------- |
| `@repo/auth`      | `import { getAuth } from "@repo/auth"`                    | Better Auth configuration, workspace session, deployment       |
| `@repo/db`        | `import { createDBClient } from "@repo/db/client"`        | Drizzle schema, client, production bootstrap and repair tools  |
| `@repo/contracts` | `import { v1Contract } from "@repo/contracts"`            | oRPC contracts, Zod schemas, app route catalog, invoice maths  |
| `@repo/e2e-web`   | — (test package, not imported)                            | Playwright suite and SYNC-2 baseline (`pnpm --filter @repo/e2e-web e2e`) |

Packages are ESM, compile with `tsc` to `dist/`, and expose sub-paths in `package.json` `exports` (and `typesVersions`). Build `@repo/contracts` before `pnpm dev`.

### `@repo/auth`

```
packages/auth/src/
├── index.ts              # createAuth, getAuth, authEnv, AUTH_BASE_PATH, auth types
├── config.ts             # Better Auth configuration and env schema
├── deployment.ts         # exported as @repo/auth/deployment
└── workspace-session.ts
```

- Each hardening concern is a **separate module** under `packages/auth/src/`. `config.ts` changes only to import it, with a one-line diff per concern (`docs/DOMAIN-MODEL.md` ownership rules).

### `@repo/db` - the shared database

```
packages/db/src/
├── schema.ts             # all tables (one file) — never modified
├── client.ts             # createDBClient
├── migrations/           # never modified
├── workspace-access.ts, audit-log.ts, invoice-schema.ts, schema-capability.ts, ...
├── bootstrap-onprem.ts, module-schema*.ts, apply-custom-migrations.ts   # production paths — never modified
├── seed-*.ts, drop.ts, repair-*.ts   # write to a database; never run against the configured one
└── seed-guard.ts         # E2E-1 guard used by scripts/guard-db.mjs
```

> Accounting: there is no `src/index.ts` and no `schema/` folder. Import sub-paths (`@repo/db/client`, `@repo/db/schema`, `@repo/db/workspace-access`, ...). Never add a table, column, index or migration (`project-rules.md` §1).

### `@repo/contracts`

```
packages/contracts/src/
├── index.ts              # package entrypoint
├── contracts.ts          # v1Contract registry
├── app-routes.ts         # page-grant route catalog (access model)
├── app-roles.ts
├── invoice-calculation.ts, statutory-benefits.ts, offline-invoice.ts, ...   # shared domain logic, many exposed as sub-paths
└── modules/v1/[feature]/
    ├── [feature].schema.ts    # Zod schemas and inferred types
    └── [feature].contract.ts  # oRPC routes
```

Contract file pattern:

```typescript
// [feature].contract.ts
import { oc } from "@orpc/contract"

import { CreateThingSchema, ThingSchema } from "./[feature].schema.js"

export const thingsContract = {
	create: oc
		.route({ method: "POST", path: "/things", summary: "Create a thing", tags: ["Things"] })
		.input(CreateThingSchema)
		.output(ThingSchema),
}
```

> Accounting: contracts are oRPC `oc` routes with Zod schemas, not `createZodDto` classes, and the template's `dto-generator` and common contract refactors are not ported (PRD D24).

- Relative imports inside packages use the `.js` extension (ESM output).
- Money fields are decimal strings in schemas (P05). Do not change an existing schema's shape; older clients and the other app depend on it.
- Do not add or rename route paths in `app-routes.ts` unless the ticket says so (D6).
- `fixtures/calculation/` and `fixtures/documents/` are generated from the real backend (FND-5, `pnpm --filter @repo/backend fixtures:calculation` / `fixtures:documents`). Never hand-edit them. A changed expected value needs the `calculation-fixtures-approved` label on the pull request (`.github/workflows/calculation-fixtures.yml`).

### Tests

- Package tests are `test/*.test.mjs` run with `node --test` after `pnpm build`. They never connect to a database.
- Existing tests stay unmodified.

---

## Tooling (`tooling/`)

```
tooling/
├── eslint/               # @repo/eslint-config: eslint.config.mjs, nest.mjs, next.mjs, pkg.mjs
├── prettier/             # @repo/prettier-config
└── typescript/           # @repo/tsconfig: nest.json, next.json, pkg.json, tool.json
```

- **ESLint**: `import nestConfig from "@repo/eslint-config/nest.mjs"`
- **TypeScript**: `"extends": "@repo/tsconfig/next.json"`; also `@repo/tsconfig/nest.json`, `@repo/tsconfig/pkg`, `@repo/tsconfig/tool` (the package exports)
- **Prettier**: `"prettier": "@repo/prettier-config"`

> Accounting: do not port the template's `tooling/eslint/next.mjs` or `tooling/typescript/next.json` tweaks (PRD D25). Lint and format apply to changed files only; no repo-wide reformat (D19).

---

## Creating a New Package

Only when a ticket names it in `docs/DOMAIN-MODEL.md` "Files and packages added".

1. `packages/[name]/` with `src/index.ts`, `package.json`, `tsconfig.json`.
2. `package.json`: `"name": "@repo/[name]"`, `"private": true`, `"type": "module"`, `exports` pointing at `dist/`, `build: tsc`, `typecheck: tsc --noEmit`.
3. Extend `@repo/tsconfig/pkg`.
4. Use `catalog:` versions and `workspace:*` for internal packages; `pnpm lint:ws` must pass.
5. If a production image needs it, check the Dockerfiles' copy lists; Dockerfiles are production paths, so changes need the ticket's say-so.

---

## Rules

### Package Exports

- One `index.ts` entrypoint per package that has a root export. Sub-paths are listed explicitly in `exports`.
- Export only the public API. Keep internal modules private.

### Type Definitions

- `packages/contracts/` may have schema- and type-focused files (exception to co-locate rule).
- `packages/db/src/schema.ts` holds the Drizzle schema (allowed exception; never modified).
- Other packages co-locate types with implementation.

### Dependencies

- Minimize external dependencies. Prefer peer dependencies for framework-specific packages.
- Use `workspace:*` for internal dependencies and `catalog:` for shared versions.
