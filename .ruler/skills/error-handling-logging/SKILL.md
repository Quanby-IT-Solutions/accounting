---
name: error-handling-logging
description: Error handling, logging, and health-check patterns for this monorepo. Use when touching the exception filter, oRPC error mapping, public error messages, structured logs and redaction (LOG_FORMAT=json), request IDs, frontend error states, or the health endpoint. Triggers on tasks involving error responses, exception handling, log formats, redaction, health endpoints, or observability.
frameworks:
  - nestjs
  - nextjs
  - nestjs-pino
languages:
  - typescript
category: observability
updated: 2026-12-07
---

# Error Handling & Logging

> Accounting: rewritten from the template. Accounting has **one** catch-all `HttpExceptionFilter` and a public-error policy (`describeApiError`, `withHttpErrors`). Structured logs are opt-in (`LOG_FORMAT=json`, OBS-1); default mode keeps the Nest logger exactly as before. Sentry (OBS-3), OpenTelemetry (OBS-4) and PostHog (OBS-5) are **not ported yet**; there is no `instrument.ts`, `SentryExceptionFilter` or DSN to configure. Do not add them outside those tickets.

## Quick Reference

| Layer | Error handling | Location |
|-------|---------------|----------|
| Backend filter | `HttpExceptionFilter` (`@Catch()`, all exceptions) | `apps/backend/src/common/filters/http-exception.filter.ts` |
| Public error policy | `describeApiError()` (status, code, safe message; Postgres codes mapped) | `apps/backend/src/common/security/api-error.ts` |
| Handler errors | `withHttpErrors()` / `toPublicORPCError()` | `apps/backend/src/common/security/orpc-http-error.ts` |
| Validation | Global `ZodValidationPipe` / `ZodSerializerInterceptor` | `apps/backend/src/app.module.ts` |
| Malformed bodies | Opt-in JSON client errors (`CLIENT_ERROR_JSON=true`, API-3) | `apps/backend/src/common/filters/client-request-error.ts` |
| Logging (default) | Nest `Logger` (`new Logger(Context)`) | everywhere |
| Logging (opt-in) | `LOG_FORMAT=json`: nestjs-pino, one redacted line per request, `X-Request-Id` | `apps/backend/src/config/pino-logger.config.ts` |
| Redaction | `@repo/observability` (`redact`, `sanitizeLogUrl`, `redactHeaders`, `redactSqlParams`, `logBody`) | `packages/observability/src/redaction.ts` |
| Web error decoding | `decodeNestApiError`, `getApiErrorMessage` | `apps/web/services/orpc/error-decoder.ts`, `apps/web/core/lib/api-error.ts` |
| Web mutation feedback | `notifyMutationError` / `getReadableErrorMessage` (sonner toasts) | `apps/web/services/tanstack-query/mutation-toast.ts` |
| Health | `GET /api/v1/health` (`@AllowAnonymous`) | `apps/backend/src/modules/v1/health/` |

## Backend error handling

### Error shape

`HttpExceptionFilter` renders every error the same way:

```json
{
  "success": false,
  "error": { "code": "NOT_FOUND", "message": "…", "details": {} },
  "timestamp": "2026-12-07T00:00:00.000Z"
}
```

`details` appears only when `publicHttpErrorDetails()` returns safe detail. Unknown errors and 5xx are logged server-side with the stack; the response carries a generic message. `ZodSerializationException` logs the Zod issue tree server-side only. If headers were already sent (a streaming PDF), the filter just ends the response.

### Errors inside oRPC handlers

oRPC turns an unrecognised exception into a generic 500. Wrap handler bodies:

```typescript
return implement(v1.invoiceReports.overview).handler(({ input }) =>
	withHttpErrors(() => this.service.overview(input, session.user.id))
)
```

Services may then throw NestJS exceptions (`NotFoundException`, `ForbiddenException`, `ConflictException`, ...) or `ORPCError`; `toPublicORPCError()` keeps the status and a safe message. Database errors (23505, 23503, 23502, 22P02, connection failures, ...) become specific public messages via `describeApiError()`; never return the driver message. Guards run outside the handler and throw NestJS exceptions normally.

Classify errors by status or code, never by message text (on both sides).

### Global providers

```typescript
providers: [
	{ provide: APP_GUARD, useClass: FreshActorGuard },
	{ provide: APP_PIPE, useClass: ZodValidationPipe },
	{ provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
	{ provide: APP_INTERCEPTOR, useClass: CollectionRealtimeInterceptor },
	{ provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
	{ provide: APP_FILTER, useClass: HttpExceptionFilter },
]
```

Do not reorder or replace these. Additions are flag-gated and appended (as API-4's throttler guard is).

## Logging

### Default mode (no `LOG_FORMAT`)

Logs are exactly as before: `const logger = new Logger("Context")` from `@nestjs/common`. Do not change default-mode log lines in a port; the SYNC-2 default-mode diff compares the backend startup log.

### Structured mode (`LOG_FORMAT=json`, OBS-1, off by default)

- `LoggerModule.forRoot({ pinoHttp: buildPinoHttpOptions({ level, autoLogging: false }) })` is imported only in json mode, and `app.useLogger(PinoLogger)` routes existing `new Logger(...)` calls through pino.
- Middleware slot ③ writes one line per request: `requestId`, `method`, `route` (template, not the raw URL), `status`, `durationMs`.
- `X-Request-Id`: an inbound value matching `^[A-Za-z0-9._-]{8,128}$` (`REQUEST_ID_PATTERN`) is reused, otherwise a UUID is generated; it is echoed on every response.
- Redaction (`@repo/observability`): passwords, tokens, cookies, buyer-link tokens, document/PDF URLs, TINs and contact details become `[redacted]`; invoice, credit and refund bodies are logged only as a byte count (`logBody`); SQL parameters are redacted from auth errors (AUTH-4).
- `LOG_LEVEL` (default `info`) applies only in json mode.
- Web (OBS-2): the proxy carries `X-Request-Id`; `NEXT_PUBLIC_SHOW_ERROR_REFERENCE=true` (default `false`) shows a 5xx's reference in the error toast.

### Rules

- Log context, not secrets (P14): never log `DATABASE_URL`, `BETTER_AUTH_SECRET`, session tokens, cookies, OTPs, buyer-link tokens or PDF URLs, in either mode.
- Log timestamps are UTC; business dates are Asia/Manila and are a different field (P06).
- Use the Nest `Logger`, not `console.*`, in backend code.
- A new redaction class goes in `packages/observability` with a `node --test` case (`pnpm --filter @repo/observability test`).

## Frontend error handling

```tsx
const report = useQuery(orpc.invoiceReports.overview.queryOptions({ input }))

if (report.isPending) return <Spinner />
if (report.isError) return <ErrorState message={getApiErrorMessage(report.error)} />
if (!report.data.rows.length) return <EmptyState />
```

- Loading, empty, denied (403), failed, offline and unconfirmed are distinct states (P11). A session lookup timeout is retryable, not a sign-out (P01).
- Disable financial mutations while authority is pending or failed, and disable duplicate submission (P08). When a write loses its response, keep the entered values, refresh and reconcile before retrying; retry with the same request UUID (P09).
- A pending PDF is not a failed posting (P13).
- Mutation feedback goes through `services/tanstack-query/mutation-toast.ts` (sonner). Forms use TanStack Form field errors (`field.state.meta.errors`).
- Route error boundaries already exist (`app/(site)/error.tsx`, `app/(site)/(workspace)/error.tsx`). The template's `global-error.tsx` and visible error references are deferred (D20); no new error UI or copy without product sign-off.

## Health check

`GET /api/v1/health` is public (`@AllowAnonymous()`). It runs `select 1`.

- Default (`HEALTH_DETAILS` unset = `full`, today): `status`, `timestamp`, `uptime`, `version`, `environment`, `moduleSchema`, `checks.database`.
- `HEALTH_DETAILS=minimal` (API-2, opt-in): `status`, `timestamp`, `checks.database.status` only; same HTTP status.

Do not change the default body; deployments and the other application may read it.

## Rules

1. Wrap oRPC handler bodies in `withHttpErrors`; let `describeApiError` produce public messages.
2. Never expose stack traces, SQL, driver messages or internal paths.
3. Default-mode logs and responses stay byte-for-byte as today; new behaviour sits behind a flag (zero-impact rule).
4. Log context, not secrets; rely on `@repo/observability` redaction in json mode and log nothing sensitive in default mode.
5. Frontend: handle every state (P11) and classify errors by status or code.
6. Health: keep it a single `select 1`; don't add checks that write.
