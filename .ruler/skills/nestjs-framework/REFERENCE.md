---
name: NestJS Framework Reference
version: 2.0.0
framework_versions:
  min: 11.0.0
  max: 11.x
  recommended: 11.x
compatible_agents:
  backend-developer: ">=3.0.0"
description: Deep-dive on accounting's NestJS 11 backend — FreshActorGuard and page grants, the exception filter, idempotency, the binding middleware order, opt-in hardening flags and logging. NOT a generic NestJS/TypeORM/GraphQL reference.
updated: 2026-12-07
---

# NestJS Backend — Reference (accounting)

> Accounting: rewritten for AGT-2. The template's RBAC (guard, service, permission cache), Sentry filter and `instrument.ts`, Redis throttler storage, maintenance sweep and `shared/` folders are not in accounting (PRD D6, D7, D13; OBS-3 to OBS-5 and RED-1/RED-2 are not done yet).

Scope: the cross-cutting machinery in `apps/backend/src`. For routing and services see SKILL.md; for validation see VALIDATION.md. This backend does NOT use TypeORM, Passport, GraphQL, microservices or class-validator.

## Startup (`main.ts` → `bootstrap.ts`)

1. `main.ts` loads `dotenv/config`, `reflect-metadata`, then `@/config/auth-log-hooks` (AUTH-4; a no-op unless `LOG_FORMAT=json`), then calls `bootstrap()`.
2. `config/env.config.ts` validates env at module load with `@t3-oss/env-core` (fail-fast).
3. `bootstrap()` runs the startup checks before anything listens: `enforceAuthSecretPolicy` (AUTH-1, warns; exits only with `AUTH_SECRET_ENFORCE=true`), `warnAboutOriginLists` (AUTH-5), the client-address warning (AUTH-2) and the throttle warning (API-4).
4. `NestFactory.create(AppModule, { bodyParser: false })`; with `LOG_FORMAT=json` it buffers logs and uses the nestjs-pino logger.
5. `configureApp(app)` → `setupVersioning(app)` (`/api`, URI versioning) → `setupBetterAuth(app)` → `setupSwagger(app)`.

## Binding middleware order (`docs/DOMAIN-MODEL.md`, owned by API-1)

In default mode the chain is exactly: trust proxy → origin check with the four headers → body parsers → CORS → versioning → Better Auth. New middleware sits at a numbered slot and is registered **only when its flag is on**:

① trust proxy → ② client-address stamp (AUTH-2, `AUTH_CLIENT_ADDRESS_MODE=trusted`) → ③ request ID and pino-http (OBS-1, `LOG_FORMAT=json`) → ④ helmet (API-1, `SECURITY_HEADERS_PROFILE=strict`) → ⑤ origin check with the four headers → ⑥ auth body cap (AUTH-3, `AUTH_BODY_LIMIT_BYTES`) → ⑦ body parsers, then the client-error handler (API-3, `CLIENT_ERROR_JSON=true`) → ⑧ CORS → ⑨ versioning → ⑩ Better Auth → ⑪ Nest guards: throttler (API-4, `THROTTLE_ENABLED=true`).

Insert at the named slot only; never move existing middleware. The comment block in `bootstrap.ts` is the source of truth.

## Global providers (`app.module.ts`)

```typescript
{ provide: APP_GUARD, useClass: FreshActorGuard }
{ provide: APP_PIPE, useClass: ZodValidationPipe }
{ provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor }
{ provide: APP_INTERCEPTOR, useClass: CollectionRealtimeInterceptor }
{ provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor }
{ provide: APP_FILTER, useClass: HttpExceptionFilter }
// ...(throttle.enabled ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }] : [])
```

`WorkspaceContextMiddleware` (`common/security/workspace-context.ts`) is applied to every route in `AppModule.configure`.

## FreshActorGuard and page grants (`common/security/`)

- `FreshActorGuard` is the only global auth guard. It skips `@AllowAnonymous()` routes, resolves the session (reading `request.session`, else `getAuth().api.getSession(...)`), loads the home actor, checks the live session row, and checks the `x-workspace-user-id` / `x-workspace-company-id` / `x-workspace-branch-id` headers against what the actor may use. A mismatch is `403 "Workspace changed. Reload before continuing."`. The headers **bind** a request to its context; they never grant access (P02).
- Page requirements are metadata (`require-any-page.ts`): `@RequireAnyPage(...routes)`, `@RequireSetupPage(field, source)`, `@RequireCustomerMutationPage()`. Route paths are `AppRoutePath` values from `@repo/contracts` `app-routes.ts`; grants are stored in `user_page_access`. Services re-check with `assertActionPageAccess(actor, requirement, request)` (`page-access.ts`).
- `@PlatformAdministration()` (`platform-administration.ts`) is for legacy shared records with no provable company owner; it checks the backend allowlist in `actor-policy.ts`, never a role name.
- Actor and scope helpers: `requireCompanyActor`, `assertCompanyAccess`, `isCompanyAdministrator`, `canWriteCompanyAccounting` (`actor-policy.ts`); `resolveCompanyBranchScope`, `requireCompanyBranchScope`, `assertRecordBranch`, `parseWorkspaceBranchHeader` (`company-branch-scope.ts`); `workspaceCompanySql` (`workspace-sql.ts`).

Do not add another auth guard, a role guard or permission keys (PRD D6).

## Errors

- Services throw NestJS exceptions (`ForbiddenException`, `ConflictException`, `BadRequestException`, ...). Controllers wrap the call in `withHttpErrors(() => ...)` (`orpc-http-error.ts`), which converts it with `toPublicORPCError` so oRPC keeps the status and public message instead of a generic 500. 5xx causes are logged with their stack.
- `describeApiError` (`api-error.ts`) maps Postgres error codes (`23505` → 409, `23503` → 409, `23502`/`23514`/`22P02` → 400, connection failures, ...) to public messages, so table names and connection strings never reach the client.
- `HttpExceptionFilter` (`common/filters/http-exception.filter.ts`, `@Catch()`) renders `{ success: false, error: { code, message, details? }, timestamp }`, logs `ZodSerializationException` issue trees and unexpected 5xx stacks, and ends an already-streaming response without a second body.
- With `CLIENT_ERROR_JSON=true` (API-3, off by default), malformed or oversized bodies get a JSON error from `common/filters/client-request-error.ts` at slot ⑦.

## IdempotencyInterceptor (`common/interceptors/idempotency.interceptor.ts`)

Global. Active only for `POST`/`PUT`/`PATCH`/`DELETE` with an `Idempotency-Key` header that is a UUID and a resolved actor with a company. The receipt key hashes `userId:companyId:key`; the request hash covers method, URL and body. The same key with a different payload is `409` ("already used with different details"); the same key and payload replays the stored response (P09). Retry the same intent with the same UUID and payload; a changed payload is a new intent. Do not port the template's interceptor (D7).

## Throttling (API-4)

Off by default. `resolveThrottleSettings(env)` (`common/throttle/throttle.config.ts`) enables `ThrottlerModule` and the global `ThrottlerGuard` only when `THROTTLE_ENABLED=true` **and** `AUTH_CLIENT_ADDRESS_MODE=trusted`; otherwise it stays off with one startup warning. When on, it defaults to `THROTTLE_LIMIT` per `THROTTLE_TTL` (600 per 60 s) with offline sync, OCR, upload and health exempt (D12). Counters are in memory (Redis-backed counters are RED-2, not done yet).

## Logging (`config/pino-logger.config.ts`, OBS-1)

Without `LOG_FORMAT`, logs are exactly as before (Nest's default logger). With `LOG_FORMAT=json`: one JSON line per request (`requestId`, `method`, `route`, `status`, `durationMs`), `X-Request-Id` on every response (an inbound one matching `^[A-Za-z0-9._-]{8,128}$` is reused), and redaction from `@repo/observability`. `LOG_LEVEL` sets the level (default `info`). Use `new Logger(Context)` from `@nestjs/common`, never `console.*`, and never log credentials, buyer-link tokens or PDF URLs (P14).

## Scheduled work

`ScheduleModule.forRoot()` is registered; jobs check `backgroundJobsEnabled()` (`common/scheduling/background-jobs.ts`, `BACKGROUND_JOBS_ENABLED`). The template's expired-row cleanup job is not ported (D13): it deletes rows from the shared `verifications` table.

## Config surface (`config/`)

| File | Purpose |
|------|---------|
| `env.config.ts` | typed env, fail-fast; new keys appended in ticket order with a default equal to today |
| `app.config.ts` | `configureApp`: trust proxy, origin check, body parsers, CORS |
| `api-versions.config.ts` | `v1` alias for `@Implement`; `API_VERSIONS` (API docs and auth config surface) |
| `contract-types.ts` | `V1Inputs` / `V1Outputs`, including internal service contracts |
| `auth.config.ts`, `auth-log-hooks.ts` | Better Auth routes; AUTH-4 log hooks |
| `security-headers.config.ts` | API-1 strict header profile (off by default) |
| `pino-logger.config.ts` | OBS-1 JSON logs (off by default) |
| `swagger.config.ts`, `scalar-bundle.ts` | API docs |

## Anti-patterns (in THIS repo)

- ❌ `@Get()/@Post()/@Body()` REST handlers, `createZodDto`, `@ZodSerializerDto` — ✅ `@Implement(contract)` + `implement().handler()`
- ❌ class-validator DTOs / `@ApiProperty` — ✅ Zod contract schemas
- ❌ `@Inject(DB)`, `@InjectRepository`, entities — ✅ `createDBClient()` / `db` in the service
- ❌ new guards, `@Roles`, permission keys, role-name checks — ✅ `FreshActorGuard` + `@RequireAnyPage` (D6)
- ❌ trusting `x-workspace-*` headers or body IDs for scope — ✅ resolve the actor from the session (P02)
- ❌ a raw throw escaping the handler — ✅ `withHttpErrors(...)` or `ORPCError`
- ❌ `console.*` — ✅ `new Logger(...)`
- ❌ `shared/` folders — ✅ `common/`
- ❌ `nest g` — ✅ hand-write from templates; `pnpm --filter @repo/backend ...`
- ❌ schema changes, `pnpm db:push`, migrations — ✅ existing tables only (project-rules §1)
- ❌ ownership by fetch-then-compare — ✅ scope in the `where` clause
