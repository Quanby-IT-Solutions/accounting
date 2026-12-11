<!--
  Root AGENTS.md is GENERATED from .ruler/ by `pnpm dlx @intellectronica/ruler apply`.
  Do not edit the root AGENTS.md (or CLAUDE.md, .clinerules) by hand. Edit .ruler/*.md and re-run ruler.
-->

# AGENTS.md — Quanby E-Invoicing

This is the primary instruction file for AI coding agents. Ruler concatenates it first, followed by the modular rule files in `.ruler/`. Global rules live here. Detailed rules live in the files listed under [Detailed Rules](#detailed-rules).

> **Do not edit generated files** (root `AGENTS.md`, `CLAUDE.md`, `.clinerules`). Edit the sources in `.ruler/`, then run `pnpm dlx @intellectronica/ruler apply`. `apps/web/AGENTS.md` is written by `next dev`, not by Ruler. Leave it alone.

## Project Overview

A **Turborepo + pnpm** monorepo for Quanby E-Invoicing (branch `electronic-invoicing`). It was copied from `turbo-template` at `453b7fa4` and has diverged. Template changes are ported selectively under the zero-impact rule (`docs/PRD.md`).

| Layer          | Technology                                     | Location               |
| -------------- | ---------------------------------------------- | ---------------------- |
| Web frontend   | Next.js 16 (App Router), React                 | `apps/web/`            |
| Backend API    | NestJS 11 + oRPC (contract-first)              | `apps/backend/`        |
| OCR worker     | Private OCR service (port 8001)                | `apps/ocr-worker/`     |
| Mobile         | Flutter, outside the pnpm workspace            | `apps/mobile/`         |
| Database       | Drizzle ORM + PostgreSQL (**shared database**) | `packages/db/`         |
| Auth           | Better Auth (two-factor plugin)                | `packages/auth/`       |
| API contracts  | oRPC contracts, Zod schemas, route catalog     | `packages/contracts/`  |
| Web E2E tests  | Playwright, harness-owned database             | `packages/e2e-web/`    |
| Styling        | Tailwind CSS v4 + shadcn/ui                    | `apps/web/`            |
| Data fetching  | TanStack Query + oRPC client                   | `apps/web/`            |
| Shared tooling | ESLint, Prettier, TS configs                   | `tooling/`             |

Local dev ports: web `:3001`, backend `:3000` (API at `/api/v1`), OCR worker `:8001`.

## Global Rules

### The shared database (read this first)

- The configured `invoicing` database is **shared with another application and runs in production**. Never write its schema, never run push, seed, fresh, drop, migrate or repair against it, and never add a migration. See `project-rules.md`.

### Package management

- **Always use `pnpm`. Never use `npm`, `yarn`, or `npx`.** Use `pnpm dlx` for one-off binaries.
- Target a workspace with `pnpm --filter @repo/<name> <script>` (or `pnpm -F`).
- Reference internal packages as `"@repo/<name>": "workspace:*"`. Use `catalog:` versions from `pnpm-workspace.yaml` for shared dependencies.
- Run `pnpm lint:ws` (sherif) after changing dependencies. It also runs on every install, including Docker builds.

### Monorepo conventions

- Import shared code through `@repo/*` aliases (`@repo/contracts`, `@repo/db/schema`, `@repo/db/client`, `@repo/auth`). Never use relative paths across workspace boundaries.
- API contracts are the single source of truth. Define or change endpoints in `packages/contracts/src/modules/v1/` first, then implement them on the backend and consume them on the web.
- Keep features in their own folders (`apps/web/features/<name>/`, `apps/backend/src/modules/v1/<name>/`).

### Type safety

- TypeScript for app and package source. Node scripts and their tests in `scripts/` are `.mjs`.
- Infer types from schemas (`z.infer<typeof Schema>`, `V1Inputs` / `V1Outputs`) instead of duplicating them.
- Avoid `any`. Validate external data with Zod at the boundary.
- Co-locate types with the code that uses them. See `co-locate-types.md`.
- No new barrel files in `apps/`. See `no-barrel-files.md`.

### Naming

- TypeScript files and folders use kebab-case (`credit-memo-workspace.tsx`, `use-sales-invoice-official-receipt.ts`).

### Environment and secrets

- Never commit secrets, real credentials, buyer-link tokens or PDF URLs (P14).
- When adding an env var, update the app's `.env.example` and its env validation (`apps/backend/src/config/env.config.ts`, `apps/web/env.ts`), and list the key in `docs/DOMAIN-MODEL.md` with a default equal to today's behaviour.

### Before you finish

Run the checks that cover what you touched and fix every failure. None of these touch the database:

```bash
pnpm lint && pnpm typecheck
pnpm format              # check only; pnpm format:fix rewrites, and only on files you changed
pnpm test                # when you touched logic covered by tests
bash scripts/ci-unit-tests.sh   # exactly what the CI "Unit tests" job runs
```

The targeted commands are in the README "Verification" section. Existing tests (`scripts/__tests__/**`, `packages/*/test/**`, `apps/backend/**/*.spec.ts`) must pass **unmodified**. If a test blocks your change, change your code, not the test.

## Common Commands

```bash
pnpm dev                 # all apps (watch)   | pnpm dev:web / dev:backend
pnpm build               # build everything
pnpm lint | lint:fix     # ESLint
pnpm format | format:fix # Prettier
pnpm typecheck           # tsc across workspaces
pnpm test | test:cov     # unit tests
pnpm --filter @repo/e2e-web e2e   # Playwright web E2E (own throwaway Postgres, Docker required)
pnpm --filter @repo/contracts build   # build contracts before pnpm dev
pnpm auth:generate       # Better Auth types
```

`pnpm db:*` commands are listed in `project-rules.md` with the rules for running them.

## Detailed Rules

Ruler appends these files after this one. Read the file for the area you are working in.

| File                 | Scope                                                                    |
| -------------------- | ------------------------------------------------------------------------ |
| `project-rules.md`   | Accounting rules: shared database, money, dates, access, offline, ports |
| `web-rules.md`       | `apps/web/`: folders, oRPC + TanStack Query, workspace, offline          |
| `backend-rules.md`   | `apps/backend/`: NestJS modules, oRPC implement, guards, scope           |
| `packages-rules.md`  | `packages/` and `tooling/` conventions                                   |
| `tailwind.md`        | `size-*` utility preference in `apps/web/`                               |
| `no-barrel-files.md` | Ban on new re-export `index.ts` files in apps                            |
| `co-locate-types.md` | Keep types next to their usage                                           |
| `mobile-rules.md`    | `apps/mobile/`: Flutter app outside the workspace, auth and session      |
| `agent-skill-utilization.md` | Which skill or agent to load for a task                          |

Workflow and stack skills live in `.ruler/skills/` (AGT-2); `ruler apply` copies them into each agent's native skills folder. Mobile rules are in `mobile-rules.md` (MOB-1).
