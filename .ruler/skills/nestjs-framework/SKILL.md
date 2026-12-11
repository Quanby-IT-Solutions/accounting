---
name: NestJS Framework
version: 2.0.0
framework_versions:
  min: 11.0.0
  max: 11.x
  recommended: 11.x
compatible_agents:
  backend-developer: ">=3.0.0"
description: Accounting's NestJS 11 backend (apps/backend) — contract-first oRPC controllers with @Implement, services over the existing Drizzle schema via createDBClient(), Better Auth sessions, page-grant access (FreshActorGuard, @RequireAnyPage) and workspace scope. NOT a generic NestJS guide.
frameworks:
  - nestjs
  - orpc
  - drizzle-orm
  - better-auth
languages:
  - typescript
category: backend
updated: 2026-12-07
---

# NestJS Framework Skill (accounting)

> Accounting: rewritten for AGT-2 from the template skill. The template's todos/examples module, `RbacGuard`/`@RequirePermissions`, `@StrictThrottle`, `shared/` folders, Sentry filter, Redis module and `pnpm db:push` steps do not exist here and are removed.

Read `.ruler/backend-rules.md` and `.ruler/project-rules.md` first. They are binding; this skill shows how to apply them.

## What this backend actually is

`apps/backend` is NestJS 11, but it does NOT use the conventional NestJS data/DTO stack:

| Concern | Accounting uses | NOT |
|---------|-----------------|-----|
| Routing | oRPC `@Implement(v1.<router>.<procedure>)` + `implement(...).handler()` | `@Get`/`@Post`/`@Body` REST, `createZodDto`/`@ZodSerializerDto` |
| Input/output validation | Zod contracts + global `ZodValidationPipe` / `ZodSerializerInterceptor` (nestjs-zod) | class-validator DTOs, `@ApiProperty` |
| DB access | `createDBClient()` from `@repo/db/client` (or the `db` singleton in `@/common/database/database.client`), queried in services | `@Inject(DB)`, TypeORM, repositories, entities |
| Schema | the existing tables in `@repo/db/schema` — **never changed** | new tables, columns, indexes, migrations |
| Auth | Better Auth cookie sessions, `@Session()` / `@AllowAnonymous()` from `@thallesp/nestjs-better-auth` | Passport, JWT strategy |
| Authorization | global `FreshActorGuard` + page grants via `@RequireAnyPage(...)` (route paths from `app-routes.ts`) | permission keys, `RbacGuard`, `@Roles`, role-name checks |
| Workspace scope | actor resolved from the session; company/branch scope from `common/security/*` | trusting `x-workspace-*` headers or body IDs (P02) |
| Errors | NestJS exceptions in services, wrapped by `withHttpErrors()` in the controller; `ORPCError` where a handler needs a specific code | raw errors leaking to oRPC's generic 500 |
| Idempotency | accounting's global `IdempotencyInterceptor` (`Idempotency-Key` UUID header) | the template's interceptor (PRD D7) |
| Rate limit | off by default; `THROTTLE_ENABLED=true` adds `ThrottlerGuard` (API-4) | `@StrictThrottle()` |
| Codegen | hand-written, following the templates in this skill | `nest g` |

Sibling skills: `orpc-contracts`, `drizzle-postgres`, `better-auth`, `security-hardening`, `error-handling-logging`, `testing-strategies`.

## Module Structure

```
apps/backend/src/
├── app.module.ts            # global guard/pipe/interceptors/filter; V1Module, S3, Upload, Ocr
├── main.ts / bootstrap.ts   # middleware order is binding (docs/DOMAIN-MODEL.md)
├── common/                  # NOT shared/
│   ├── database/database.client.ts   # `db` singleton
│   ├── dates/                        # philippine-business-date.ts (P06)
│   ├── filters/                      # HttpExceptionFilter, client-request-error (API-3)
│   ├── interceptors/                 # IdempotencyInterceptor, CollectionRealtimeInterceptor
│   ├── orpc/ realtime/ scheduling/ throttle/ audit/ pipes/ decorators/
│   └── security/                     # FreshActorGuard, page-access, require-any-page,
│                                     # actor-policy, company-branch-scope, workspace-context,
│                                     # orpc-http-error (withHttpErrors), platform-administration
├── config/                  # env.config, app.config, api-versions.config, contract-types,
│                            # auth.config, pino-logger.config, security-headers.config, swagger
└── modules/
    ├── v1/<feature>/        # versioned feature modules, registered in v1.module.ts
    └── <service>/           # unversioned infrastructure (ocr, upload, s3, storage-*, bir-eis, ...)
```

### Feature module (real: `modules/v1/invoice-reports/`)

```typescript
// invoice-reports.module.ts
@Module({
	controllers: [InvoiceReportsController],
	providers: [InvoiceReportsService],
})
export class InvoiceReportsModule {}
```

Register it in `modules/v1/v1.module.ts`. No barrels (`no-barrel-files.md`), types co-located, imports use the `@/` alias.

## Controller — contract-first oRPC

```typescript
// modules/v1/invoice-reports/invoice-reports.controller.ts (real)
import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { InvoiceReportsService } from "./invoice-reports.service"

@Controller() // no path — oRPC derives routes from the contract
@RequireAnyPage("/accounting/sales-invoice") // page grant, not a permission key
export class InvoiceReportsController {
	constructor(private readonly service: InvoiceReportsService) {}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.invoiceReports.overview)
	overview(@Session() session: UserSession) {
		return implement(v1.invoiceReports.overview).handler(({ input }) =>
			withHttpErrors(() => this.service.overview(input, session.user.id))
		)
	}
}
```

**Rules:**
- `@Implement(contract)` on the method, `implement(contract).handler(...)` returned inside.
- Wrap service calls in `withHttpErrors(...)` so NestJS exceptions keep their status and public message.
- The controller does NOT validate: the global `ZodValidationPipe` and `ZodSerializerInterceptor` enforce the contract.
- The actor ID always comes from `session.user.id`, never from input or headers.
- Access: `@RequireAnyPage(...)`, `@RequireSetupPage(...)`, `@RequireCustomerMutationPage()` or `@PlatformAdministration()`. Do not add a guard, permission key or role check (D6).
- `@AllowAnonymous()` only on endpoints that are public today (health, buyer links, sign-in flows), and only when the ticket says so.

## Service — existing schema, scoped queries

```typescript
// shape of modules/v1/invoice-reports/invoice-reports.service.ts
import { ForbiddenException, Injectable } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { customers } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

@Injectable()
export class ThingsService {
	private readonly db = createDBClient()

	async list(input: V1Inputs["things"]["list"], actorId: string): Promise<V1Outputs["things"]["list"]> {
		const actor = await requireCompanyActor(actorId) // throws ForbiddenException
		// Scope IN the where clause by the resolved actor's company (and branch where it applies).
		return this.db
			.select()
			.from(customers)
			.where(and(eq(customers.companyId, actor.companyId), eq(customers.isActive, true)))
	}
}
```

**Rules:**
- Types come from `V1Inputs[...]` / `V1Outputs[...]` (`config/contract-types.ts`).
- Import tables from `@repo/db/schema` and the client from `@repo/db/client`; `@repo/db` has no root entry.
- Read and write existing tables only. If a feature seems to need a schema change, stop and ask (project-rules §1).
- Resolve scope with `requireCompanyActor`, `resolveCompanyBranchScope` / `requireCompanyBranchScope`, `assertRecordBranch`, `workspace-sql.ts` and `assertActionPageAccess`. "All branches" is reporting only (P04).
- Money stays a decimal string; use `@repo/contracts/invoice-calculation` (P05). Business dates use `common/dates/philippine-business-date.ts` (P06). Official numbers are server-allocated (P07).
- Multi-row financial writes use `db.transaction(...)`. Issued records are never rewritten (P10).

## Root wiring (`app.module.ts`)

```typescript
providers: [
	{ provide: APP_GUARD, useClass: FreshActorGuard },
	{ provide: APP_PIPE, useClass: ZodValidationPipe },
	{ provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
	{ provide: APP_INTERCEPTOR, useClass: CollectionRealtimeInterceptor },
	{ provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
	{ provide: APP_FILTER, useClass: HttpExceptionFilter },
	// API-4: ThrottlerGuard appended only when THROTTLE_ENABLED=true
]
```

Do not reorder or replace these. `WorkspaceContextMiddleware` runs for every route. Opt-in modules (`ThrottlerModule`, `LoggerModule` for `LOG_FORMAT=json`) register only when their flag is on.

`config/api-versions.config.ts` exports `v1` for `@Implement` and `API_VERSIONS`, which filters the contract shown in the API docs and used by the auth config. Add a router there only when the ticket says the route belongs in that surface.

## Testing

Jest via ts-jest, specs next to the file (`[topic].spec.ts`, `rootDir: src`). Specs construct the service directly and `jest.mock(...)` the boundaries; `@repo/db/client` is mocked so `createDBClient` throws if a test tries to connect (see `invoice-reports.service.spec.ts`). Use `@nestjs/testing` only where you need the DI container. A spec importing a new `@repo/contracts/<sub-path>` may need a `moduleNameMapper` entry in `apps/backend/package.json`. Never edit an existing spec to make a change pass. See `templates/service.spec.template.ts`.

Integration specs (`test/*.e2e-spec.ts`) run only through `pnpm --filter @repo/e2e-web backend-e2e`, which owns a throwaway Postgres container. Running `test:e2e` directly fails on purpose.

## Commands (pnpm + turbo — NO `nest g`)

```bash
pnpm --filter @repo/backend dev          # nest start --watch (build @repo/contracts first)
pnpm --filter @repo/backend build        # nest build
pnpm --filter @repo/backend typecheck    # tsc --noEmit
pnpm --filter @repo/backend lint
pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/<path>.spec.ts
pnpm --filter @repo/e2e-web backend-e2e  # integration specs on a harness-owned database
bash scripts/ci-unit-tests.sh            # what CI runs
```

There is no schema step. Never run `pnpm db:push`, `db:generate`, `db:migrate` or any `pnpm --filter @repo/db ...` write command as part of backend work.

## Adding a feature (checklist)

1. Zod schema + oRPC contract in `packages/contracts/src/modules/v1/<feature>/` (see `orpc-contracts`), registered in `modules/v1/v1.contract.ts`.
2. `<feature>.service.ts` over existing tables, typed from `V1Inputs`/`V1Outputs`, scoped by the resolved actor.
3. `<feature>.controller.ts` with `@Implement` methods, `withHttpErrors`, and the page-grant decorator.
4. `<feature>.module.ts`; register in `V1Module`.
5. `<topic>.spec.ts` next to the code, with the database mocked.
6. New env key? `config/env.config.ts` (appended in ticket order, default = today), `.env.example`, `docs/DOMAIN-MODEL.md`.
7. `pnpm --filter @repo/backend typecheck`, `pnpm --filter @repo/backend lint`, the focused spec, then `bash scripts/ci-unit-tests.sh`.

## See Also

- [REFERENCE.md](./REFERENCE.md) — guard, filter, idempotency, middleware order, logging, config
- [VALIDATION.md](./VALIDATION.md) — Zod validation pipeline specifics
- [templates/](./templates/) — controller/service/module/contract/spec templates
- [examples/](./examples/) — a contract-first, page-granted, workspace-scoped read endpoint
