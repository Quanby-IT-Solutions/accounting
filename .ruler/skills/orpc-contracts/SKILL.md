---
name: orpc-contracts
description: oRPC contract-first API design for this monorepo. Use when creating API endpoints, defining schemas, implementing controllers, building frontend hooks, or working with @repo/contracts, @orpc/contract, @orpc/server, @orpc/nest, or @orpc/client. Triggers on tasks involving API routes, Zod schemas for contracts, type-safe RPC, or end-to-end type safety.
frameworks:
  - orpc
  - nestjs
  - nextjs
languages:
  - typescript
category: api
updated: 2026-12-07
---

# oRPC Contract-First API Design Skill

> Accounting: rewritten from the template for accounting's real files. There are no todos/examples, `me`, `rbac` or `tickets` contracts, no `@RequirePermissions` or `@StrictThrottle`, and the web app **does** use a typed oRPC client (not raw `apiFetch`). The template's dto-generator and common contract refactors are not ported (PRD D24).

## Quick Reference

**When to Use**: Creating or changing API endpoints, Zod schemas for contracts, backend controllers, or frontend query hooks.

**Key Principle**: Contract-first. Define schemas and routes in `@repo/contracts`, then implement on the backend and consume on the web with full type safety.

**Packages**: `@orpc/contract` (contracts), `@orpc/server` + `@orpc/nest` (backend), `@orpc/client` + `@orpc/openapi-client` + `@orpc/tanstack-query` (web).

**Compatibility**: contracts are shared with older clients and the other application on the shared database. Do not change an existing schema's shape, and do not add or rename paths in `app-routes.ts`, unless the ticket says so.

## Complete Flow: Schema → Contract → Implementation → Consumption

```
packages/contracts/src/modules/v1/[feature]/
  ├── [feature].schema.ts     ← 1. Zod schemas (no oRPC dependency)
  └── [feature].contract.ts   ← 2. oRPC routes

packages/contracts/src/modules/v1/
  └── v1.contract.ts          ← 3. Version router (/v1 prefix, explicit V1Contract type)

packages/contracts/src/
  ├── contracts.ts            ← 4. Central registry (re-exports v1Contract)
  └── index.ts                ← 5. Package entrypoint (+ app-routes, invoice-calculation, ...)

apps/backend/src/config/
  ├── api-versions.config.ts  ← 6. `v1` alias + API_VERSIONS (active invoicing surface for docs/auth)
  └── contract-types.ts       ← 7. V1Inputs / V1Outputs (+ internal service contracts)

apps/backend/src/modules/v1/[feature]/
  ├── [feature].controller.ts ← 8. @Implement + implement().handler() + withHttpErrors
  └── [feature].service.ts    ← 9. Typed service, scoped by the resolved actor

apps/web/
  ├── services/orpc/client.ts          ← 10. `orpc` client + TanStack Query utils
  └── features/[feature]/api/*.hooks.ts ← 11. queryOptions / mutationOptions hooks
```

## Layer 1: Schema (`.schema.ts`)

Real example: `packages/contracts/src/modules/v1/invoice-reports/invoice-reports.schema.ts`.

```typescript
import { z } from "zod"

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/) // Asia/Manila business date (P06)
const money = z.string().regex(/^\d+\.\d{2}$/)       // decimal string, never a number (P05)

export const InvoiceReportInputSchema = z
	.object({
		from: day,
		to: day,
		branchId: z.number().int().positive().optional(),
		search: z.string().trim().max(100).optional(),
	})
	.strict()
```

**Rules:**
- No `@orpc` imports; schemas are framework-agnostic.
- Derive input schemas from a base with `.pick()`, `.partial()`, `.extend()`. Infer types with `z.infer<typeof Schema>`.
- Money is a decimal string (P05). Business dates are `YYYY-MM-DD` strings in Asia/Manila (P06). Invoice numbers are strings (keep leading zeros).
- Bound every string (`.max()`), use `.strict()` on inputs where extra keys must be rejected.
- Relative imports use the `.js` extension (ESM output).

## Layer 2: Contract (`.contract.ts`)

```typescript
// packages/contracts/src/modules/v1/invoice-reports/invoice-reports.contract.ts
import { oc } from "@orpc/contract"

import { InvoiceReportCsvSchema, InvoiceReportInputSchema, InvoiceReportOverviewSchema } from "./invoice-reports.schema.js"

const tags = ["Invoice reports"]
export const invoiceReportsContract = {
	overview: oc
		.route({ method: "GET", path: "/invoice-reports", tags })
		.input(InvoiceReportInputSchema)
		.output(InvoiceReportOverviewSchema),
	exportCsv: oc
		.route({ method: "GET", path: "/invoice-reports/csv", tags })
		.input(InvoiceReportInputSchema)
		.output(InvoiceReportCsvSchema),
} as const
```

- One procedure = one HTTP method + path. Paths have no `/v1` (the version router adds it). `{id}` path params come from the input schema.
- Access is **not** declared in the contract. It is declared on the controller with page grants (Layer 8).

## Layer 3: Version router

`packages/contracts/src/modules/v1/v1.contract.ts` lists each feature contract in `oc.router({...})` under `oc.prefix("/v1")`, **and** in the explicit `V1FeatureContracts` type (kept so declaration emit doesn't expand every schema). Add a new feature to both.

## Layers 4-5: Package export

`contracts.ts` re-exports `v1Contract` / `V1Contract`; `index.ts` re-exports `contracts.js` plus shared domain modules (`app-routes.js`, `app-roles.js`, `invoice-calculation.js`, ...). Other modules are sub-path exports in `packages/contracts/package.json` (for example `@repo/contracts/invoice-calculation`). A backend test importing a new sub-path may need a `moduleNameMapper` entry in `apps/backend/package.json`.

Build contracts before running the apps: `pnpm --filter @repo/contracts build`.

## Layers 6-7: Backend config

```typescript
// apps/backend/src/config/api-versions.config.ts
import { v1Contract } from "@repo/contracts"
export { v1Contract as v1 } // controllers: @Implement(v1.invoiceReports.overview)
// API_VERSIONS filters v1Contract down to the active invoicing surface (docs and auth config).

// apps/backend/src/config/contract-types.ts
export type V1Inputs = InferContractRouterInputs<BackendContracts>   // v1Contract + internal payments/refunds/returns
export type V1Outputs = InferContractRouterOutputs<BackendContracts>
```

Register a route in `API_VERSIONS` only if it should be active in this app.

## Layer 8: Backend controller

```typescript
// apps/backend/src/modules/v1/invoice-reports/invoice-reports.controller.ts
import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { InvoiceReportsService } from "./invoice-reports.service"

@Controller()
@RequireAnyPage("/accounting/sales-invoice")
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

**Pattern:**
- `@Implement(v1.path.procedure)` registers the route; `implement(v1.path.procedure).handler(...)` is the typed handler.
- The controller does not validate: the global `ZodValidationPipe` and `ZodSerializerInterceptor` enforce the contract.
- The user comes from `@Session()`; the backend resolves the actor, company and branch from the session (P02). Never trust a user, company or branch ID taken from the input or the `x-workspace-*` headers alone.

**Access (page grants, PRD D6):**
- The global `FreshActorGuard` (`common/security/fresh-actor.guard.ts`) requires a fresh session and binds the workspace.
- Declare required pages with `@RequireAnyPage("/accounting/...")`, `@RequireSetupPage(...)` or `@RequireCustomerMutationPage()` (`common/security/require-any-page.ts`), using route paths from `@repo/contracts` `app-routes.ts`. Platform-only endpoints use `@PlatformAdministration()`.
- **Add no permission keys.** There is no RBAC guard and no `@RequirePermissions`.
- `@AllowAnonymous()` is only for endpoints that are public today (health, buyer links, sign-in flows).
- Retried writes use the existing global `IdempotencyInterceptor` (P09).

## Layer 9: Backend service

```typescript
import { Injectable } from "@nestjs/common"

import { createDBClient } from "@repo/db/client"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import type { V1Inputs } from "@/config/contract-types"

type OverviewInput = V1Inputs["invoiceReports"]["overview"]

@Injectable()
export class InvoiceReportsService {
	private readonly db = createDBClient()
	async overview(input: OverviewInput, userId: string) {
		// resolve the actor's company/branch scope, then filter in the where clause
	}
}
```

- Type inputs from `V1Inputs["feature"]["procedure"]`, outputs from `V1Outputs`.
- Query existing tables only (see `drizzle-postgres`). No schema change.

### Errors inside handlers

oRPC turns an unrecognised exception into a generic 500. Accounting handles this with `withHttpErrors()` (`common/security/orpc-http-error.ts`): services may throw NestJS exceptions (`NotFoundException`, `ForbiddenException`, `ConflictException`, ...) or `ORPCError`, and `withHttpErrors` converts them with `toPublicORPCError()` so the status and a safe public message survive (database errors are mapped by `describeApiError()`; 5xx are logged server-side). Wrap every handler body in `withHttpErrors(() => ...)`.

`ORPCError` codes map to status: `BAD_REQUEST` 400, `UNAUTHORIZED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `INTERNAL_SERVER_ERROR` 500. Guards run outside the handler, so their NestJS exceptions map normally and are rendered by `HttpExceptionFilter`.

## Layers 10-11: Web consumption (typed oRPC client)

`apps/web/services/orpc/client.ts` creates the client with `OpenAPILink(v1Contract, ...)` and `decodeNestApiError`, and exports `orpc` (TanStack Query utils). Server components use `services/orpc/orpc-server.ts`, which forwards the cookie and workspace headers. Requests go through the same-origin proxy `app/api/v1/[...path]/route.ts`.

```typescript
// apps/web/features/users/api/users.hooks.ts
"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

export function useUserQuery(id: string) {
	return useQuery(orpc.users.get.queryOptions({ input: { id }, enabled: !!id }))
}
```

- Use `orpc.<router>.<procedure>.queryOptions()` / `.mutationOptions()`; invalidate with `.key()`.
- The query client scopes keys by the branch workspace (`queryKeyHashFn` in `services/tanstack-query/query-client.ts`). Don't bypass it.
- Classify errors by status or oRPC code (`core/lib/api-error.ts`, `services/orpc/error-decoder.ts`), never by message text.
- No persisted query cache or offline mutation queue (P12, D7). See `tanstack-query-orpc` and `.ruler/web-rules.md`.

## Adding an endpoint checklist

1. Schema in `packages/contracts/src/modules/v1/[feature]/[feature].schema.ts` (decimal-string money, Manila dates).
2. Route in `[feature].contract.ts`.
3. Register in `v1.contract.ts` (router and `V1FeatureContracts` type) if it's a new feature.
4. `pnpm --filter @repo/contracts build`, then add a `node --test` case in `packages/contracts/test/*.test.mjs` if the schema has logic.
5. Controller with `@Implement`, `withHttpErrors`, and the page grant decorator; service scoped by the resolved actor.
6. Register the module in `modules/v1/v1.module.ts`; add to `API_VERSIONS` only if it should be active.
7. A `*.spec.ts` next to the service (Jest, mocking `@repo/db/client`).
8. Web hook in `features/[feature]/api/`.
9. Verify: `pnpm --filter @repo/contracts typecheck`, `pnpm --filter @repo/backend typecheck`, `pnpm --filter @repo/web typecheck`, `bash scripts/ci-unit-tests.sh`.
