---
name: NestJS Validation Pipeline
version: 2.0.0
description: How request/response validation works in accounting's backend — Zod schemas in @repo/contracts bound by oRPC contracts, enforced by the global ZodValidationPipe and ZodSerializerInterceptor. Replaces the class-validator/DTO model, which this repo does not use.
updated: 2026-12-07
---

# Validation Pipeline (accounting)

> Accounting: examples now come from `invoice-reports`; the template's todos schemas and `createZodDto` DTOs are not used here.

There are NO class-validator DTOs, no `@ApiProperty`, no `createZodDto` / `@ZodSerializerDto`, no `@Body(ValidationPipe)`. Validation is contract-driven with Zod and two global providers.

## The two global providers (`app.module.ts`)

```typescript
{ provide: APP_PIPE, useClass: ZodValidationPipe }               // nestjs-zod — validates INPUT
{ provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor } // validates/serializes OUTPUT
```

- **Input**: the oRPC contract's `.input(schema)` is enforced. A malformed body, query or path param is rejected before the handler runs.
- **Output**: the contract's `.output(schema)` is enforced on the returned value. A mismatch raises `ZodSerializationException`; `HttpExceptionFilter` logs the issue tree and returns a public error.

Controllers never call a validation pipe themselves, and services never re-validate shape. Business rules that a schema can't express (date range length, branch scope, report limits) live next to the service, as in `invoice-reports/invoice-report-policy.ts`.

## Where schemas live

`packages/contracts/src/modules/v1/<feature>/<feature>.schema.ts`: plain Zod, no `@orpc` import. Real example (`invoice-reports.schema.ts`):

```typescript
const day = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(value => /* a real calendar date */ true, "Enter a real calendar date.")
const money = z.string().regex(/^\d+\.\d{2}$/) // decimal string, never a number (P05)

export const InvoiceReportInputSchema = z
	.object({
		from: day,
		to: day,
		branchId: z.number().int().positive().optional(),
		status: InvoiceReportStatusSchema.optional(),
		search: z.string().trim().max(100).optional(),
	})
	.strict()
```

## Contract binds schema to route

```typescript
// invoice-reports.contract.ts
const tags = ["Invoice reports"]
export const invoiceReportsContract = {
	overview: oc
		.route({ method: "GET", path: "/invoice-reports", tags })
		.input(InvoiceReportInputSchema)
		.output(InvoiceReportOverviewSchema),
} as const
```

## Service types come FROM the contract

```typescript
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
type ReportRow = V1Outputs["invoiceReports"]["overview"]["rows"][number]
```

`V1Inputs` / `V1Outputs` are inferred from `v1Contract` plus the internal service contracts (`payments`, `refundTransactions`, `salesReturns`). Never hand-write a request/response interface.

## Validation rules (authoring)

- Bound every string: `.min()` / `.max()`, `.trim()` for search text.
- IDs: `.int().positive()`; coerce path/query params with `z.coerce.number()`.
- Money is a decimal string (`/^\d+\.\d{2}$/` or the shared helpers), never `z.number()` (P05). Invoice numbers are strings that keep leading zeros (P07).
- Business dates are `YYYY-MM-DD` Asia/Manila calendar dates, validated as real dates (P06).
- Prefer `.strict()` on inputs so unknown keys are rejected.
- Defaults in the schema, not in the service signature.
- **Do not change an existing schema's shape.** Older clients and the other application depend on it. Add optional fields only when the ticket says so.

## Error response shape

A validation failure is rendered by `HttpExceptionFilter` as:

```json
{
	"success": false,
	"error": { "code": "BAD_REQUEST", "message": "...", "details": {} },
	"timestamp": "2026-12-07T00:00:00.000Z"
}
```

The web app classifies errors by status or oRPC code (`core/lib/api-error.ts`, `services/orpc/error-decoder.ts`), never by message text.

## Boundaries validation does NOT cover

- Authorization: `FreshActorGuard` + page grants (`@RequireAnyPage`, `assertActionPageAccess`).
- Scope: the resolved actor's company and branch, enforced in the query (`company-branch-scope.ts`), never taken from headers or body alone (P02).
- Auth presence: Better Auth session / `@AllowAnonymous()`.

See: `orpc-contracts` (schema → contract → types), `drizzle-postgres` (existing tables), `error-handling-logging` (how failures are rendered and logged).
