---
name: drizzle-postgres
description: Drizzle ORM with PostgreSQL patterns for this monorepo. Use when writing queries against existing tables, reading the schema, working with @repo/db, or when a task seems to need a schema change or migration (it is out of scope here). Triggers on tasks involving database queries, table definitions, relations, transactions, or the db package.
frameworks:
  - drizzle-orm
languages:
  - typescript
category: database
updated: 2026-12-07
---

# Drizzle ORM + PostgreSQL Skill

> Accounting: the configured `invoicing` database is **shared with another application and runs in production**. This skill covers reading the schema and querying existing tables. Adding or changing a table, column, index, enum or migration is out of scope (`.ruler/project-rules.md` §1, PRD zero-impact rule 2, D14, D23). The template's "add a table, then `db:push`" workflow does not apply.

## Quick Reference

**When to Use**: Writing queries over existing tables, reading `packages/db/src/schema.ts`, transactions, or any read-only work in `packages/db/`.

**Package**: `@repo/db`. There is **no root entrypoint**. Import a sub-path listed in `packages/db/package.json` `exports`:

| Sub-path | Contents |
|---|---|
| `@repo/db/schema` | All tables, enums, `relations`, `schema` |
| `@repo/db/client` | `createDBClient()`, `DBClient`, `PooledDBClient` |
| `@repo/db/workspace-access` | Workspace membership and access helpers |
| `@repo/db/audit-log` | `recordAuditEvent()`, `maskAuditValues()` |
| `@repo/db/invoice-schema`, `@repo/db/invoice-retirement`, `@repo/db/schema-capability` | Invoice schema helpers |

**Version**: Drizzle ORM 1.0 (beta), PostgreSQL dialect. DEP-3 upgrades it last, with a zero schema-diff proof (D14).

## Package Structure

```
packages/db/
├── drizzle.config.ts          # drizzle-kit config: schemaFilter public, tablesFilter excludes mirror and legacy invoice tables
├── src/
│   ├── schema.ts              # all tables, enums, relations, schema (one file) — never modified
│   ├── client.ts              # createDBClient(): pooled, reused per connection string
│   ├── connection-options.ts  # SSL and URL handling
│   ├── utils/table.ts         # createTable = pgTableCreator(name => name)
│   ├── migrations/            # never modified
│   ├── workspace-access.ts, audit-log.ts, invoice-schema.ts, schema-capability.ts, ...
│   ├── bootstrap-onprem.ts, module-schema*.ts, apply-custom-migrations.ts   # production paths — never modified
│   ├── seed-*.ts, drop.ts, repair-*.ts, fix-enum.ts   # write to a database; never run against the configured one
│   └── seed-guard.ts          # E2E-1 guard used by scripts/guard-db.mjs
└── test/*.test.mjs            # node --test after pnpm build; no database connection
```

## Reading the schema

Tables use `createTable` (no prefix) and the column builder callback:

```typescript
// packages/db/src/schema.ts (excerpt, read-only)
export const userRoleEnum = pgEnum("user_role", ["super_administrator", "accountant"])

export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	role: userRoleEnum("role").default("super_administrator").notNull(),
	companyId: t.text("company_id"),
	branchId: t.integer("branch_id"),
	email: t.text("email").unique().notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	// ...
}))
```

Things to know when reading it:

- **Money columns are `numeric`** (`t.numeric("net_amount", { precision: 16, scale: 2 })`). Drizzle returns them as **strings**. Keep them strings end to end and use `@repo/contracts/invoice-calculation` for arithmetic (P05). Never `Number(...)` an authoritative total.
- **Postgres enums exist** (`pgEnum`, for example `user_role`, `company_status`). Their value sets are part of the shared database; do not add values.
- Better Auth tables (`users`, `sessions`, `accounts`, `verifications`, `two_factors`) carry accounting columns (company, branch, lockout, password policy). Do not alter them.
- Page grants live in `user_page_access` (the access model, D6). There are no role, permission or role-permission tables to use.
- Many legacy CAS tables (`gl_*`, `ap_*`, `billing_*`) are retained for the other application. Their presence does not mean this app exposes them.
- `relations` is built with `defineRelations(...)` near the end of `schema.ts`, and `schema` combines tables and relations.

## Database Client

```typescript
// packages/db/src/client.ts (shape)
export type DBClient = NodePgDatabase<typeof schema>
export type PooledDBClient = DBClient & { $client: Pool }
export function createDBClient(connectionString?: string): PooledDBClient
```

`createDBClient()` reads `DATABASE_URL` (then `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `POSTGRES_URL_NON_POOLING`, `SUPABASE_DATABASE_URL`), falling back to `.env` files outside production. It builds one `pg` pool per connection string and reuses it, with an `error` listener so an idle-socket drop doesn't crash the API.

### Backend usage

```typescript
// Either the backend singleton...
import { db } from "@/common/database/database.client"
// ...or a client from the package (the common pattern in services)
import { createDBClient } from "@repo/db/client"

@Injectable()
export class PaymentsService {
	private readonly db = createDBClient()
}
```

> Accounting: there is no `@Inject(DB)` provider. Use `createDBClient()` or the `db` singleton.

The web app never imports `@repo/db`; all data goes through the backend API.

## Common Queries

```typescript
import { and, desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { customers, userPageAccess } from "@repo/db/schema"

const db = createDBClient()

// Page grants for a user
const grants = await db.select().from(userPageAccess).where(eq(userPageAccess.userId, actor.id))

// Always scope by the resolved actor's company (and branch where relevant), never by a body or header value (P02)
const rows = await db
	.select()
	.from(customers)
	.where(eq(customers.companyId, scope.companyId))
	.orderBy(desc(customers.updatedAt))
```

- Resolve the company and branch with `resolveCompanyBranchScope()` / `requireCompanyBranchScope()` (`apps/backend/src/common/security/company-branch-scope.ts`) and `workspace-sql.ts`. Put the scope **in the `where` clause** (filter, don't fetch-then-check).
- Multi-row financial writes run in one transaction: `await db.transaction(async tx => { ... })`. Write the audit row in the same transaction with `recordAuditEvent(tx, ...)` from `@repo/db/audit-log`.
- Writes go to existing tables only and follow the P-rules: server-allocated invoice numbers (P07), issued records never rewritten (P10), the existing `IdempotencyInterceptor` for retried writes (P09).

## Commands and the database guard

| Command | Status |
|---------|--------|
| `pnpm db:push`, `db:seed`, `db:fresh`, `db:migrate` | Guarded by `scripts/guard-db.mjs` (E2E-1, D18). Refuses any database named in `SEED_PROTECTED_DATABASES` (default `invoicing`) and `NODE_ENV=production`. Run only against a **disposable** database, and only when the task needs it. |
| `pnpm --filter @repo/db push\|seed\|fresh\|drop\|migrate`, `bootstrap:onprem`, `module-schema`, `apply-custom-migrations`, `repair:*` | **Not guarded.** Never run them against a configured database. |
| `pnpm db:generate`, `pnpm db:studio` | Not guarded. Only when the user asks. |

- Never set `SEED_ALLOW_PROTECTED_DATABASE`. That override is an operator decision.
- To exercise queries against a real Postgres, use the e2e harness, which owns a throwaway container: `pnpm --filter @repo/e2e-web e2e` (web) or `pnpm --filter @repo/e2e-web backend-e2e` (backend `test:e2e` specs). Running `pnpm --filter @repo/backend test:e2e` directly fails on purpose.
- For migration-shape checks without a server, follow the PGlite pattern in `apps/backend/src/modules/v1/schema-capability.pglite.*` (opt-in with `WORKSPACE_TEST_PGLITE_MODULE`).
- Unit tests never connect: backend specs mock `@repo/db/client` (`createDBClient: jest.fn(() => { throw ... })`), and `scripts/ci-unit-tests.sh` forces an unreachable `DATABASE_URL`.

## When a task seems to need a schema change

Stop and say so. Do not edit `schema.ts`, add a migration or change `drizzle.config.ts`. If the need is real, record it as a proposal for the database owner (as D23 does for the template's two `verifications` indexes).

## Better Auth schema check

After a Better Auth upgrade, `pnpm auth:generate` writes `packages/auth/auth-schema.generated.ts` (git-ignored) without connecting to a database (`DATABASE_URL` points at an unreachable port). Compare its columns with `packages/db/src/schema.ts` and report differences; do not copy it over the schema and do not change the schema.
