# NestJS Backend Examples (accounting)

> Accounting: the template's todos CRUD example and its RBAC session-guard example were removed (PRD D6, D24). Accounting has one global `FreshActorGuard` and page grants; do not add guards.

Real patterns from `apps/backend`: NestJS 11 with oRPC, Drizzle over the existing shared schema, and Better Auth. NOT TypeORM, Passport/JWT or class-validator.

## Available Examples

### 1. contract-first-read.example.ts

A workspace-scoped read endpoint, shaped like `modules/v1/invoice-reports/`:
- Zod schema → oRPC contract → service over an existing table → `@Implement` controller
- `implement().handler()` wrapped in `withHttpErrors` (no `@Get/@Post/@Body`)
- Types inferred from `V1Inputs`/`V1Outputs`
- `createDBClient()` in the service (no repository, no `@Inject(DB)`)
- Page grant with `@RequireAnyPage(...)`; actor from `@Session()`; company scope in the `where` clause
- Money as decimal strings (P05)

Use when: building any endpoint over existing data.

## Real files to read next

- `apps/backend/src/modules/v1/invoice-reports/*` — controller, service, policy, query, specs
- `apps/backend/src/modules/v1/health/*` — the simplest (anonymous) module
- `apps/backend/src/common/security/fresh-actor.guard.ts` — session, actor and workspace binding
- `apps/backend/src/common/security/require-any-page.ts`, `page-access.ts` — page grants
- `apps/backend/src/common/security/company-branch-scope.ts` — company and branch scope
- `apps/backend/src/config/api-versions.config.ts` — the `v1` contract alias

## Commands (pnpm + turbo — no `nest g`)

```bash
pnpm --filter @repo/backend dev
pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/<path>.spec.ts
pnpm --filter @repo/backend lint
pnpm --filter @repo/backend typecheck
```

There is no schema step: accounting never pushes or migrates the shared database.

## Related

- [SKILL.md](../SKILL.md) — quick reference
- [REFERENCE.md](../REFERENCE.md) — guard, page grants, errors, idempotency, middleware order, logging
- [VALIDATION.md](../VALIDATION.md) — the Zod validation pipeline
- [templates/](../templates/) — controller/service/module/contract/spec templates
- sibling skills: `orpc-contracts`, `drizzle-postgres`, `better-auth`, `security-hardening`, `error-handling-logging`
