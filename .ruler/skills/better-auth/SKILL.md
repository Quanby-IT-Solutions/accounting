---
name: better-auth
description: Better Auth authentication patterns for this monorepo. Use when working on sign-in, sessions, two-factor, cookies, the auth proxy, auth hardening flags, or @repo/auth. Triggers on tasks involving authentication, sessions, cookies, auth middleware, or user identity. Authorization here is page grants, not roles or permission keys.
frameworks:
  - better-auth
  - nestjs
  - nextjs
languages:
  - typescript
category: auth
updated: 2026-12-07
---

# Better Auth Skill

> Accounting: rewritten from the template for accounting's `@repo/auth`. Sign-up, password reset and account self-service are disabled; there is no template mailer, email verification flow, account deletion (D8), template auth screens or session handling (D21), RBAC guard (D6) or expired-row cleanup job (D13). Hardening is opt-in behind flags (AUTH-1 to AUTH-5).

## Quick Reference

**When to Use**: Sign-in, session resolution, two-factor, cookie and origin settings, the backend auth route, the web auth client, or the AUTH-* flags.

**Package**: `@repo/auth` — shared Better Auth configuration used by the backend (and read by the web app through the API).

**Version**: Better Auth 1.7.x with the Drizzle adapter, email/password (sign-up disabled), optional Google sign-in for existing users, and the two-factor plugin.

## Architecture Overview

```
packages/auth/src/
  ├── index.ts              # createAuth, getAuth, authEnv, AUTH_BASE_PATH, AuthSession; re-exports better-auth types
  ├── config.ts             # authEnv + betterAuth() init + lazy singleton
  ├── deployment.ts         # @repo/auth/deployment: cookie prefix, on-prem settings, client-address mode, mail transport
  ├── workspace-session.ts  # workspaceSessionPlugin: projects company/branch workspace onto the session
  ├── secret-schema.ts      # @repo/auth/secret-schema (AUTH-1)
  ├── origin-list.ts        # @repo/auth/origin-list (AUTH-5)
  ├── client-address.ts     # @repo/auth/client-address (AUTH-2)
  ├── auth-logger.ts        # @repo/auth/auth-logger (AUTH-4)
  ├── safe-database-errors.ts
  └── auth-cli.config.ts    # for `pnpm auth:generate` only
packages/auth/test/*.test.mjs   # node --test after pnpm build

apps/backend/src/config/auth.config.ts       # Express middleware: /api/v1/auth/* → Better Auth, with an actor precheck
apps/backend/src/config/auth-log-hooks.ts    # AUTH-4, imported first in main.ts
apps/web/services/better-auth/
  ├── auth-client.ts        # createAuthClient() on the same-origin proxy + twoFactorClient()
  ├── auth-server.ts        # server-side session lookup with timeout and retryable errors
  └── lib/utils.ts          # getAuthUrl()
```

Each hardening concern is a separate module under `packages/auth/src/`; `config.ts` changes only to import it, one line per concern (`docs/DOMAIN-MODEL.md` ownership rules).

## Shared Auth Config (`packages/auth/src/config.ts`)

Key facts (read the file before changing anything):

- `drizzleAdapter(createDBClient(), { provider: "pg", schema: { users, sessions, accounts, verifications, twoFactors }, usePlural: true })` over the **shared** database. Do not add or alter auth tables.
- `basePath: AUTH_BASE_PATH` (`"/auth"`); the backend rewrites `/api/v1/auth/*` to it.
- `emailAndPassword: { enabled: true, disableSignUp: true, requireEmailVerification: false }`, and `databaseHooks.user.create.before` returns `false`: **no self sign-up**. Accounts are created by the authorised users service in the backend.
- `disabledPaths` turns off `/sign-up/email`, `/change-password`, `/set-password`, `/request-password-reset`, `/reset-password`, `/update-user`, `/delete-user`, `/change-email`, `/link-social`, `/unlink-account`. Credential changes go through the backend users module and its email (`apps/backend/src/modules/v1/users/email.service.ts`).
- Google sign-in (off on-premise) has `disableSignUp` and `disableImplicitSignUp`; account linking is disabled.
- Session: `expiresIn` 30 days of inactivity, `updateAge` 5 minutes, `deferSessionRefresh: true` (only browser POST refreshes renew), `cookieCache` **off** (a cached cookie would outlive revocation).
- Rate limit: 60/min default, `/sign-in/email` 10/min, `/get-session` exempt (it is session verification, not a credential attempt).
- Hooks: suspended or locked users get the generic "Invalid username and/or password" error; three failed sign-ins lock the account; sign-in, failure, lock and sign-out are written to `security_events` and the audit log.
- Cookies: prefix `quanby-accounting` (`getAuthCookieSettings`), secure-cookie handling for on-prem in `deployment.ts`.
- `trustedOrigins` from `BETTER_AUTH_TRUSTED_ORIGINS` (comma list, trimmed).
- Plugins: `workspaceSessionPlugin(db)` and `twoFactor(...)` (OTP by email).

`getAuth()` is a lazy singleton around `createAuth()`.

## Opt-in hardening flags (all default to today's behaviour)

| Key | Default | When set | Ticket |
|-----|---------|----------|--------|
| `AUTH_SECRET_ENFORCE` | unset: a missing, short (< 32) or placeholder `BETTER_AUTH_SECRET` only **warns** at startup | `true`: the backend exits 1 (`enforceAuthSecretPolicy` in `bootstrap.ts`) | AUTH-1 |
| `BETTER_AUTH_TRUSTED_ORIGINS`, `CORS_ORIGINS` | used exactly as written; malformed entries are only warned about (`warnAboutOriginLists`) | — | AUTH-5 |
| `AUTH_CLIENT_ADDRESS_MODE` | `legacy`: today's `extractRequestIp` (X-Forwarded-For, X-Real-IP, CF-Connecting-IP) | `trusted`: only `x-auth-client-address`, stamped by the backend from `req.ip` under `TRUSTED_PROXY_CIDRS`; inbound values dropped | AUTH-2 |
| `FORWARD_CLIENT_ADDRESS` (web) | `false` | `true` with `trusted` | AUTH-2 |
| `AUTH_BODY_LIMIT_BYTES` | unset: no extra cap | cap on auth request bodies (middleware slot ⑥) | AUTH-3 |
| `LOG_FORMAT=json` | off | auth errors logged with SQL parameters and secrets redacted (`auth-log-hooks.ts`, `@repo/auth/auth-logger`) | AUTH-4 |

New keys go in `docs/DOMAIN-MODEL.md` first, with a default equal to today, and in the env validation. Never turn a flag on by default.

## Backend auth route

```typescript
// apps/backend/src/config/auth.config.ts (shape)
import { fromNodeHeaders, toNodeHandler } from "better-auth/node"

import { AUTH_BASE_PATH, getAuth } from "@repo/auth"

// /api/v1/auth/... → /auth/... ; for non-public auth paths, first resolve the session with
// disableRefresh and run requireCurrentActor() so suspended/locked users get 401/403 (503 on failure).
```

`AuthModule.forRoot({ auth: getAuth(), disableControllers: true })` in `app.module.ts` provides `@Session()` and `@AllowAnonymous()`.

## Sessions in controllers and guards

```typescript
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

@Implement(v1.invoiceReports.overview)
overview(@Session() session: UserSession) {
	return implement(v1.invoiceReports.overview).handler(({ input }) =>
		withHttpErrors(() => this.service.overview(input, session.user.id))
	)
}
```

- The global `FreshActorGuard` (`common/security/fresh-actor.guard.ts`) resolves the session itself, checks the account is still usable, validates the `x-workspace-*` headers and binds the actor (`workspace-context.ts`). Do not add another auth or role guard.
- Authorisation is **page grants** (`@RequireAnyPage(...)`, `app-routes.ts`, `user_page_access`). No permission keys (D6). Never unlock behaviour from a displayed role name.
- The workspace headers bind a request to its context; they never grant access (P02).
- If you write a guard that needs the session, resolve it with `getAuth().api.getSession({ headers: fromNodeHeaders(request.headers) })` rather than relying on global guard order, and fail closed.

## Web

- Browser client (`services/better-auth/auth-client.ts`): `createAuthClient()` with `baseURL` set to `<window.location.origin>/api/v1/auth` and `plugins: [twoFactorClient()]`. It uses the **same-origin proxy**, so cookies are written for the web domain.
- Server components use `services/better-auth/auth-server.ts` with `getAuthUrl()`. A session lookup timeout or 5xx is a retryable `SessionVerificationError`, not a sign-out (P01).
- Available actions: `authClient.signIn.email(...)`, `authClient.signOut()`, `authClient.twoFactor.*`, `authClient.useSession()`. There is no sign-up, forgot-password or verify-email screen to call; do not port them (D21).

## Testing

- `pnpm --filter @repo/auth test` builds and runs `node --test test/*.test.mjs` (no database).
- Sign-in journeys run in the Playwright suite with harness-created accounts: `pnpm --filter @repo/e2e-web e2e` (own Postgres container; see `packages/e2e-web/README.md`).
- After a Better Auth upgrade, `pnpm auth:generate` writes `packages/auth/auth-schema.generated.ts` (git-ignored) without connecting to a database. Compare it with `packages/db/src/schema.ts` and report differences; never change the schema.

## Secrets (P14)

Never log or commit `BETTER_AUTH_SECRET`, passwords, OTPs, session tokens or cookies. Use `AUTH_SECRET_ENFORCE=true` guidance only as operator advice.
