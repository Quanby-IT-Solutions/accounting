---
name: security-hardening
description: Security patterns and hardening practices for this monorepo. Use when touching authentication, access checks, CORS or origins, input validation, secrets, security headers, rate limiting, proxy trust, or reviewing code for security. Triggers on tasks involving security, auth guards, page grants, env validation, CORS, CSP, rate limiting, or OWASP compliance.
frameworks:
  - nestjs
  - nextjs
  - better-auth
  - zod
languages:
  - typescript
category: security
updated: 2026-12-07
---

# Security Hardening

> Accounting: rewritten from the template. Accounting keeps its own access model (page grants, D6), idempotency (D7), CSP, `TRUSTED_PROXY_CIDRS` and deployment (PRD non-goals). Template hardening was ported **beside** it as opt-in flags that default to today's behaviour (zero-impact rule). There is no template RBAC, no Redis-backed throttler or permission cache (RED-1/RED-2 not done), no Sentry (OBS-3 not done), and no AWS deployment guidance (D10).

## Quick Reference

| Layer | Mechanism | Location |
| --- | --- | --- |
| Input validation | Zod schemas via oRPC contracts | `packages/contracts/src/modules/v1/` |
| Request / response validation | Global `ZodValidationPipe` / `ZodSerializerInterceptor` | `apps/backend/src/app.module.ts` |
| Authentication | Better Auth cookie sessions (prefix `quanby-accounting`), two-factor | `packages/auth/`, `apps/backend/src/config/auth.config.ts` |
| Actor and workspace | Global `FreshActorGuard`, `WorkspaceContextMiddleware` | `apps/backend/src/common/security/` |
| Authorisation | Page grants: `@RequireAnyPage(...)`, `page-access.ts`, `user_page_access`; platform allowlist `actor-policy.ts` | `common/security/require-any-page.ts`, `@repo/contracts` `app-routes.ts` |
| Company/branch scope | `company-branch-scope.ts`, `workspace-sql.ts` | `common/security/` |
| Idempotent writes | `IdempotencyInterceptor` (global) | `common/interceptors/idempotency.interceptor.ts` |
| Origin check + four headers | `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Cache-Control: private, no-store`; non-GET requests from an origin not in `CORS_ORIGINS` get 403 | `apps/backend/src/config/app.config.ts` |
| CORS | `CORS_ORIGINS` allowlist, `credentials: true` | `config/app.config.ts` |
| Proxy trust | `TRUSTED_PROXY_CIDRS` (explicit IPs/CIDRs only) | `common/security/trusted-proxies.ts` |
| Env validation | `@t3-oss/env-core` / `@t3-oss/env-nextjs` | `apps/backend/src/config/env.config.ts`, `apps/web/env.ts` |
| Error masking | `HttpExceptionFilter` (`@Catch()`), `describeApiError`, `withHttpErrors` | `common/filters/`, `common/security/api-error.ts`, `orpc-http-error.ts` |
| Web page CSP | Next.js `headers()` | `apps/web/next.config.ts` (do not replace) |

## Opt-in hardening (off by default)

Each flag is listed in `docs/DOMAIN-MODEL.md` "Setting keys" with default = today. Never change a default in a port.

| Key | Default (= today) | When set | Ticket |
| --- | --- | --- | --- |
| `AUTH_SECRET_ENFORCE` | weak/missing `BETTER_AUTH_SECRET` only warns | `true`: backend exits 1 at startup | AUTH-1 |
| `CORS_ORIGINS`, `BETTER_AUTH_TRUSTED_ORIGINS` | used as written; malformed entries warned (`warnAboutOriginLists`) | — | AUTH-5 |
| `AUTH_CLIENT_ADDRESS_MODE` (+ web `FORWARD_CLIENT_ADDRESS`) | `legacy` | `trusted`: one client address from `req.ip` under `TRUSTED_PROXY_CIDRS`, stamped as `x-auth-client-address` | AUTH-2 |
| `AUTH_BODY_LIMIT_BYTES` | no extra cap | 413 above the cap on `/api/v*/auth/*` | AUTH-3 |
| `LOG_FORMAT=json` | Nest logger | redacted JSON logs, `X-Request-Id`, auth errors redacted | OBS-1, AUTH-4 |
| `SECURITY_HEADERS_PROFILE` (+ `ENABLE_HSTS`) | `current`: the four headers | `strict`: helmet with `default-src 'none'` CSP and CORP; PDF responses exempt from CSP; HSTS only with `ENABLE_HSTS=true` | API-1 |
| `ENABLE_API_DOCS`, `HEALTH_DETAILS` | docs on, full health body | `false` → docs 404; `minimal` health body | API-2 |
| `CLIENT_ERROR_JSON` | today's body-parser errors | JSON `{ statusCode, code, message }` for 400/413 | API-3 |
| `THROTTLE_ENABLED` (+ `THROTTLE_*`) | no global throttler | 600/min default; offline sync, OCR, upload and health exempt; refuses to turn on unless `AUTH_CLIENT_ADDRESS_MODE=trusted` | API-4 |

Middleware order in `bootstrap.ts` is binding (slots ① to ⑪, `docs/DOMAIN-MODEL.md`). Add new middleware at its named slot, registered only when its flag is on; never move existing middleware.

## Environment validation

- Backend (`config/env.config.ts`): `createEnv` from `@t3-oss/env-core`, validated at module load. New flags are `z.string().optional()` and parsed by a small resolver that returns today's behaviour when unset (for example `resolveSecurityHeadersProfile`, `resolveThrottleSettings`).
- Web (`apps/web/env.ts`): `@t3-oss/env-nextjs`; `NEXT_PUBLIC_*` keys are baked in at build time.
- Both skip validation when `CI` is set or under `lint` (existing behaviour; don't change it in a port).
- Adding a key: `.env.example`, the env schema, and `docs/DOMAIN-MODEL.md`, with a default equal to today.

## Authentication and identity

- Sessions are Better Auth HTTP-only cookies; see the `better-auth` skill. Sign-up and self-service credential paths are disabled.
- Take the user from `@Session()`, never from the body. Resolve the actor, company and branch on the server (`requireCompanyActor`, `resolveCompanyBranchScope`).
- The `x-workspace-user-id`, `x-workspace-company-id`, `x-workspace-branch-id` headers bind a request to its context; **they never grant access** (P02). Editing them must produce 403, as `packages/e2e-web/tests/workspace-isolation.spec.ts` proves.
- "All branches" is reporting only; it cannot issue an invoice (P04).
- A session lookup timeout is retryable, not a sign-out or denial (P01).

## Authorisation: page grants (D6)

```typescript
@Controller()
@RequireAnyPage("/accounting/sales-invoice")
export class InvoiceReportsController { /* ... */ }
```

- Route paths come from `@repo/contracts` `app-routes.ts`. **Add no permission keys** and do not port the template's RBAC, permission cache, role guards or RBAC audit (D6, D7).
- Page visibility is not permission to post or manage users; services recheck (`assertActionPageAccess`, `canWriteCompanyAccounting`). Platform administration needs the backend allowlist (`PLATFORM_ADMIN_USER_IDS`, `@PlatformAdministration()`), never a displayed role name.
- `@AllowAnonymous()` only on endpoints that are public today (health, buyer links, sign-in flows).
- Scope queries in the `where` clause by the resolved company and branch (filter, don't fetch-then-check).

## Input validation

- Validate in contracts (Zod): bound strings (`.max()`), `.int().positive()` IDs, `.strict()` inputs where extra keys must fail.
- Money as decimal strings (P05), business dates as Manila `YYYY-MM-DD` (P06), invoice numbers as strings.
- Never trust raw `req.body`; never accept a user, company or branch ID as authority.
- Drizzle parameterises values; when using the `sql` template tag, interpolate values, never concatenate strings.

## Errors

- `HttpExceptionFilter` renders `{ success: false, error: { code, message, details? }, timestamp }`. `describeApiError` maps Postgres errors (23505, 23503, ...) to safe public messages; 5xx are logged server-side with stack, never returned.
- Wrap oRPC handlers in `withHttpErrors(() => ...)` so NestJS exceptions keep their status.
- Never put stack traces, SQL, connection strings or internal paths in a response.

## Secrets and sensitive data (P13, P14, P15)

- Never commit secrets; `.env.example` holds placeholders only.
- Keep passwords, tokens, cookies, buyer-link tokens, PDF/document URLs, TINs and contact details out of logs, analytics and error reports. With `LOG_FORMAT=json` they are redacted by `@repo/observability`; in default mode, don't log them at all.
- Sensitive actions record the server-side actor, a reason and durable evidence (`recordAuditEvent`, `security_events`).
- Never set `SEED_ALLOW_PROTECTED_DATABASE` or run unguarded database commands against a configured database (`.ruler/project-rules.md` §1).

## Proxy and network

- `TRUSTED_PROXY_CIDRS` sets Express `trust proxy` to explicit addresses only; trusting every address is refused at startup.
- Do not edit `docker/nginx/default.conf`; opt-in nginx changes ship as `.example` snippets (D10). Compose files and Dockerfiles are production paths.

## Supply chain

- `pnpm` only; `pnpm lint:ws` (sherif) must pass. Shared versions use `catalog:`.
- Every third-party GitHub Action is pinned to a full commit SHA with the version in a comment; workflows declare least-privilege `permissions` (CI-3). CodeQL runs on PRs.
- Dependency bumps are one PR each with evidence (impact class D).

## Security checklist for new work

1. [ ] Input validated by a Zod schema in the contract
2. [ ] Session required by default; `@AllowAnonymous()` only for routes public today
3. [ ] Page grant decorator on the controller or action; no permission keys
4. [ ] User from `@Session()`; company/branch resolved server-side and applied in the `where` clause
5. [ ] Retried writes go through the existing `IdempotencyInterceptor` (P09)
6. [ ] Handlers wrapped in `withHttpErrors`; no internals in responses
7. [ ] No secrets, tokens or PDF URLs logged (P14)
8. [ ] New hardening is behind a flag whose default is today's behaviour, listed in `docs/DOMAIN-MODEL.md`
9. [ ] `packages/e2e-web` security-header and workspace-isolation specs still pass (`pnpm --filter @repo/e2e-web e2e`)
