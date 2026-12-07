---
description: Accounting-wide rules (shared database, money, dates, access, offline, template ports) and monorepo conventions
globs: ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx", "**/*.mjs"]
alwaysApply: true
---

# Quanby E-Invoicing - AI Agent Rules

The P-rules below are the shared screen rules in `docs/mobile-app-implementation-handoff.md` §3. They bind the web and backend too. Cite them by ID in reviews.

## 1. The shared database

The configured `invoicing` Postgres database is shared with another application and runs in production (`docs/PRD.md` zero-impact rule 2, `docs/DOMAIN-MODEL.md` "Shared database").

- **Never write its schema.** No migration file, no change to `packages/db/src/schema.ts`, no `drizzle.config` change, no data write or repair.
- **Never run seed, push, fresh, drop, migrate or repair against it.** Seed and push run only against a disposable database (the e2e harness container or PGlite).
- The root `pnpm db:push`, `db:seed`, `db:fresh` and `db:migrate` run `scripts/guard-db.mjs` first (E2E-1, PRD D18) and refuse a protected database (`SEED_PROTECTED_DATABASES`, default `invoicing`) or `NODE_ENV=production`. **The package-level commands are not guarded**: `pnpm --filter @repo/db push|fresh|drop|seed|migrate`, `bootstrap:onprem`, `module-schema`, `apply-custom-migrations`, `repair:*`. Never run them against a configured database.
- Never set `SEED_ALLOW_PROTECTED_DATABASE`. That override is an operator decision.
- `pnpm db:generate` and `pnpm db:studio` are not guarded either. Do not run them unless the user asks.
- Never modify (`docs/DOMAIN-MODEL.md` "Never modified"): `packages/db/src/migrations/**`, `packages/db/src/schema.ts`, `packages/db/src/{bootstrap-onprem,module-schema*,apply-custom-migrations,seed-invoicing,invoicing-demo-config,drop}.ts`, `apps/backend/start-production.mjs`, `docker-compose*.yml`, `docker/nginx/default.conf`, every `Dockerfile`, `apps/web/AGENTS.md`, `apps/web/app/offline-worker.js/route.ts`, `.vscode/settings.json`, and existing test files.

## 2. Money (P05)

- Money is a **decimal string** end to end. Preserve exact cents and the original precision. Never parse money into a JavaScript `number` for an authoritative total, VAT or remaining credit.
- Use the shared calculation in `packages/contracts/src/invoice-calculation.ts` (scaled `bigint`). Do not write a second implementation.
- Invoice numbers are strings. Keep leading zeros.

## 3. Business dates (P06)

- Business issue and collection dates are **Asia/Manila** calendar dates. UTC instants (`createdAt`, log and telemetry timestamps) are a different field.
- On the backend, use `apps/backend/src/common/dates/philippine-business-date.ts`. Never derive a business date from `new Date().toISOString().slice(0, 10)` or the device clock.
- The server decides the electronic issuance day. Device time is only offline capture provenance.

## 4. Invoice numbering (P07)

- The **server allocates** official invoice numbers and enforces ranges, locks and collisions.
- A "next number" shown in the UI is informational. Never increment it on the client and never reuse the number a failed request appeared to get.

## 5. Workspace and identity (P01, P02)

- Resolve a live session, effective user, company and branch before enabling protected work. A timeout is a retryable failure, not a sign-out or a denial (P01).
- Requests carry `x-workspace-user-id`, `x-workspace-company-id` and `x-workspace-branch-id` (a branch ID or `all`). They bind a request to its original context. **They never grant access**: the backend resolves the actor from the session (P02).
- "All branches" is a reporting context. It cannot issue an invoice (P04).
- On a workspace switch, clear the previous workspace's records, PDFs and caches. Namespace caches and drafts by environment, user, company and branch (P03).

## 6. Access: page grants only (PRD D6)

- Accounting authorises by **page grants**: route paths in `packages/contracts/src/app-routes.ts`, stored in `user_page_access`, enforced by the global `FreshActorGuard` (`apps/backend/src/common/security/fresh-actor.guard.ts`) and `page-access.ts`, declared with `@RequireAnyPage(...)` (`require-any-page.ts`).
- **Add no permission keys.** There are no `module.submodule.action` keys and no template RBAC. Do not port the template's RBAC, permission cache, role guards or RBAC audit (PRD D6, D7).
- Do not add or change grants or route paths unless the ticket says so. Page visibility is not permission to post, change a series or manage users; the backend rechecks on every protected operation.
- Never unlock behaviour from a displayed role name. Platform administration needs the backend allowlist (`actor-policy.ts`).

## 7. Writes, idempotency and issued records (P08, P09, P10)

- Disable duplicate submission. When a write loses its response, keep the entered values, refresh, and reconcile before retrying (P08).
- Retry the same intent with the same request UUID and payload. A changed payload is a new intent. Use accounting's `IdempotencyInterceptor` (`apps/backend/src/common/interceptors/idempotency.interceptor.ts`), not the template's (PRD D7) (P09).
- Issued invoice identity, amounts, line tax facts and archived bytes are never rewritten. Corrections go through the credit memo and refund workflow (P10).

## 8. Offline scope (P12)

- Only explicitly prepared, supported **draft invoice** work may run offline (`apps/web/features/offline/`, the service worker at `apps/web/app/offline-worker.js/route.ts`).
- Collections, credits, refunds, master-data changes, buyer delivery and archive reads must **never** become an automatic offline mutation queue.
- Do not replace the offline worker or port the template's offline cache (PRD D7). E2E-3 tests it as is.

## 9. Secrets, documents, audit (P13, P14, P15)

- Keep credentials, buyer-link tokens and PDF URLs out of logs, analytics and error reports (P14).
- A pending PDF is not a failed posting. Retrying PDF preparation never repeats the financial transaction (P13).
- Sensitive actions use the server-side actor identity, a reason and durable evidence. Respect disabled features (BIR, official offline numbers) even when a contract or button exists (P15).

## 10. Porting from turbo-template (zero-impact rule)

Every change that ports template code follows the zero-impact rule in [`docs/PRD.md`](../docs/PRD.md) and is recorded in [`docs/TEMPLATE-SYNC.md`](../docs/TEMPLATE-SYNC.md):

1. **Default = today.** With no new env key set, responses, UI, logs, database and deploy scripts are identical to the merge base.
2. **Database untouched.**
3. **Existing code is kept.** Template code is added beside accounting's and wired in behind a flag. Accounting wins every conflict.
4. **Production paths untouched** (`bootstrap-onprem.ts`, `module-schema-command`, `apply-custom-migrations`, `start-production.mjs`, `repair:*`, compose files, nginx `default.conf`, Dockerfiles).
5. **No forced churn.** No repo-wide reformat or rename.
6. **Reversible.** One concern per PR.

Do not port what the PRD skips: the template mailer and account deletion (D8; accounting has its own SMTP in `apps/backend/src/modules/v1/users/email.service.ts` and `users/email/`), RBAC and idempotency (D6, D7), demo modules (todos, examples), AWS deploy workflows and Terraform. New setting keys, headers and files go in `docs/DOMAIN-MODEL.md` first.

## Monorepo Structure

```
accounting/
├── apps/
│   ├── web/              # Next.js frontend (port 3001)
│   ├── backend/          # NestJS API server (port 3000)
│   └── ocr-worker/       # Private OCR service (port 8001)
├── packages/
│   ├── auth/             # Better Auth configuration
│   ├── db/               # Drizzle schema, client, production bootstrap scripts
│   ├── contracts/        # oRPC contracts, Zod schemas, app route catalog
│   └── e2e-web/          # Playwright suite and default-mode diff baseline
├── scripts/              # Node .mjs scripts, guard-db.mjs, __tests__ (node --test)
└── tooling/              # eslint, prettier, typescript configs
```

## Cross-App Package Usage

```typescript
import { getAuth } from "@repo/auth"
import { v1Contract, type AppRoutePath } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { userPageAccess } from "@repo/db/schema"
```

> Accounting: `@repo/db` has no root entrypoint; import a sub-path (`/client`, `/schema`, `/workspace-access`, ...). The template's `import { db } from "@repo/db"` does not resolve here.

## Development Workflow

1. Use `pnpm` for all package management.
2. Run `pnpm lint && pnpm typecheck` before committing.
3. Format only the files you changed (`pnpm exec prettier --write <files>`). Never run `pnpm format:fix`, which rewrites the whole repo (PRD D19).
4. Update `.env.example`, env validation and `docs/DOMAIN-MODEL.md` when adding environment variables.
5. Keep changes small and on one concern. PRs target `electronic-invoicing`.

## Common Scripts

```bash
pnpm dev | dev:web | dev:backend   # watch mode
pnpm build | start
pnpm lint | lint:fix | format | format:fix | typecheck | lint:ws
pnpm test | test:cov | test:e2e
```

### Database (see section 1 before running any)

```bash
pnpm db:push | db:seed | db:fresh | db:migrate   # guarded; refuse protected databases and production
pnpm db:generate | db:studio                     # not guarded; only when asked
```

> Accounting: the template's "run `pnpm db:push` after a schema change" does not apply. Schema changes are out of scope for this repo's agents.

## TypeScript Standards

- TypeScript for app and package source. Node scripts and their tests are `.mjs` (`scripts/`, `packages/*/test/*.test.mjs`).
- Define proper types for all data structures. Prefer inferring from schemas.
- Co-locate types with their usage (see `co-locate-types.md`).

## File Naming Conventions

| Context    | Convention | Examples                                           |
| ---------- | ---------- | -------------------------------------------------- |
| TypeScript | kebab-case | `credit-memo-workspace.tsx`, `workspace-sql.ts`    |
| Folders    | kebab-case | `branch-workspaces/`, `sales-invoice-official-receipt/` |
| Hooks      | kebab-case | `use-realtime-refresh.ts`, `users.hooks.ts`        |
| Scripts    | kebab-case | `guard-db.mjs`, `ci-unit-tests.sh`                 |
