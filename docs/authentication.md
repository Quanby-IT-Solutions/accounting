# Accounting authentication

Accounting uses Better Auth with database-backed sessions. The browser holds an opaque, signed session identifier in an HttpOnly cookie. Passwords, session tokens and authorization decisions do not belong in local storage or React state.

```mermaid
flowchart LR
    B[Browser] -->|Same-origin /api/v1 requests| P[Next.js API proxy]
    P --> A[Backend: Better Auth]
    A --> D[(Users and sessions database)]
    A -->|Sign-in or renewal: Set-Cookie| P
    P -->|HttpOnly Accounting cookie| B
    P --> G[Protected API guards]
    G -->|Live session, account and workspace checks| D
```

## Sign-in and session storage

1. The browser sends credentials to `/api/v1/auth/sign-in/email` on the same origin as the Accounting page. The [auth client](../apps/web/services/better-auth/auth-client.ts) and [sign-in mutation](../apps/web/features/auth/login/api/login.hooks.ts) use this path. Remembered sign-in is explicit, so the cookie survives a normal browser restart.
2. The [Next.js proxy](../apps/web/app/api/v1/[...path]/route.ts) forwards the request to the configured backend. It preserves every `Set-Cookie` response header, does not cache authentication responses, and does not redirect the browser to an internal backend address.
3. The backend normalizes the versioned route to Better Auth's internal `/auth` path. [Auth configuration](../packages/auth/src/config.ts) checks credentials, account restrictions and any required second factor, then stores the session in the existing `sessions` table.
4. The browser receives an Accounting-specific cookie such as `quanby-accounting.session_token`, or its secure-prefixed variant on HTTPS. [Cookie configuration](../packages/auth/src/deployment.ts) applies this namespace to all Better Auth cookie purposes, including two-factor and remember-device cookies. Host-only scope, HttpOnly and production HTTPS protections remain in place.

Browsers share cookies across ports on the same hostname. Giving Accounting its own cookie namespace prevents accidental cookie-name collisions with other applications on `localhost`. Production and staging should also have their own hostnames. Keep the backend's auth secret stable across restarts and consistent across replicas of one deployment.

## Changing public hostnames

Production uses `https://qaccounting.quanbyit.com`; staging uses `https://qcas.quanbyit.com`. Staging can also expose the separate API hostname `https://qcas-be.quanbyit.com`. Browser login posts to `/api/v1/auth/sign-in/email` on the current frontend origin. The frontend proxy forwards the browser's `Origin` header to the backend, so the backend must allow its environment's frontend origin even when it has a separate hostname.

The response `Request origin is not permitted` comes from the backend's `CORS_ORIGINS` check. Better Auth separately checks `BETTER_AUTH_TRUSTED_ORIGINS`. For this repository's Docker Compose deployment, the production default in the root `.env` is:

```dotenv
APP_URL=https://qaccounting.quanbyit.com
```

Staging sets `APP_URL=https://qcas.quanbyit.com` in its own root `.env`. Leave the optional origin lists unset to derive them from `APP_URL`. If staging also exposes its separate API hostname, set the exact staging origins explicitly:

```dotenv
APP_URL=https://qcas.quanbyit.com
CORS_ORIGINS=https://qcas.quanbyit.com,https://qcas-be.quanbyit.com
BETTER_AUTH_TRUSTED_ORIGINS=https://qcas.quanbyit.com,https://qcas-be.quanbyit.com
```

Each entry is an origin, with its scheme and no `/api` path or trailing slash. Compose's explicit `environment` values override the corresponding entries in `apps/backend/.env`. An omitted `CORS_ORIGINS` defaults to `APP_URL`; an omitted `BETTER_AUTH_TRUSTED_ORIGINS` uses `CORS_ORIGINS`, then `APP_URL`. Compose also derives `FRONTEND_URL` and the web's public URLs from `APP_URL`.

Keep the Compose web service's server-only `API_BASE_URL=http://backend:3000/api` and `API_VERSION=v1`. The external HTTPS reverse proxy routes the frontend hostname and its `/api/v1/*` paths to the working gateway on port `3001`. A separately published API hostname can use gateway port `3000` when that listener is present. Both gateway ports retain the Next.js API adapters. Pointing the Compose web upstream back to either public gateway hostname would return requests to the frontend proxy.

After changing `APP_URL`, rebuild the web image and recreate the affected services:

```sh
docker compose build web
docker compose up -d --no-deps web backend gateway
```

For an origin-list correction when the web image already uses the right frontend URL, recreate only the backend:

```sh
docker compose up -d --no-deps --force-recreate backend
```

A restart alone retains the container's old environment. Existing explicit origin lists must also be updated when an environment's `APP_URL` changes. Keep the authentication secret unchanged. Production and staging cookies stay scoped to their respective hostnames; sign in separately on each environment.

For a web deployment hosted separately from the backend, set the web runtime's server-only upstream to that environment's backend hostname. The following example is for staging only:

```dotenv
API_BASE_URL=https://qcas-be.quanbyit.com/api
API_VERSION=v1
NEXT_PUBLIC_APP_URL=https://qcas.quanbyit.com
NEXT_PUBLIC_API_BASE_URL=https://qcas.quanbyit.com/api
NEXT_PUBLIC_API_VERSION=v1
```

In that topology, the backend hostname must reach the backend service without returning requests to this frontend proxy. Keep browser authentication on the frontend `/api` route so its host-only cookies remain available during server rendering. A shared parent-domain cookie is unnecessary.

## Production API routing repair

A known routing mismatch leaves production pages and Socket.IO working while `/api/v1/*`, including login, returns an nginx HTML `502`. The host-nginx error is connection refused at `127.0.0.1:3000`, while `http://127.0.0.1:3001/api/v1/auth/ok` returns `200`. This means the production API location still targets the old listener instead of the confirmed working gateway.

From the deployed repository, inspect the proposed repair, then apply it:

```sh
sudo python3 scripts/repair-production-api-routing.py
sudo python3 scripts/repair-production-api-routing.py --apply
```

The default run makes no changes. `--apply` creates a private backup, changes only the production API route to gateway port `3001`, validates with `nginx -t`, and reloads nginx. It leaves staging untouched and preserves the existing `qaccounting-hybrid` project and containers. No environment-file sourcing, image rebuild, or Docker recreation is required. Existing legacy snippets using port `8080` are not part of this targeted repair.

## Renewal and expiration

Remembered sessions have a **30-day rolling expiration**. When renewal is due after five minutes, an authenticated browser POST refreshes the database expiry and returns the renewed cookie together. The session is not permanent: explicit sign-out, password/security changes, account suspension, administrator revocation, browser cookie removal, or expiry still require authentication again.

The [session activity component](../apps/web/features/auth/components/session-activity.tsx) renews on trusted user interaction. The first interaction after a reload or client switch can renew immediately; repeated interactions are throttled. A renewal request has a 15-second deadline. Temporary failures can retry on later activity after a short delay, and unmounting aborts the old request. Offline or hidden tabs do not run an idle keepalive.

Server rendering, API guards and socket checks read sessions without renewing them. Those requests cannot reliably deliver a renewed cookie to the browser. Keeping renewal in the browser prevents the database expiration from moving forward while the browser cookie silently expires. The workspace session plugin preserves the request method and renewal response headers.

## Authentication and authorization

Authentication answers **who is signed in**. Authorization answers **what that account may do in the selected client workspace**.

The browser's AuthProvider supplies display state. Protected server layouts obtain a verified session; an unavailable backend shows a recovery screen rather than pretending that a timeout means sign-out. The backend remains the authority for every protected request:

- Validate the signed session cookie and the live, unexpired database session.
- Load the current account and enforce suspension, password-change and other security restrictions.
- Resolve the session's selected company against current client membership and role.
- Enforce page/action permissions and read-only workspace restrictions.
- Compare workspace/user request hints with the verified identity. These hints bind work to a workspace; they never grant access.

[FreshActorGuard](../apps/backend/src/common/security/fresh-actor.guard.ts) and the actor/workspace helpers enforce these boundaries. Losing access to one client does not turn the browser's stale company selection into permission to access another client's data.

Ordinary profile edits and saves containing unchanged security values must preserve sessions. Real security changes and password resets retain their session-revocation behavior. A temporary network or database failure must produce a retryable error; it must not delete a session, clear authentication cookies, or create an anonymous fallback with accounting access.

## Applying this update

Rebuild and restart the Accounting backend and frontend, then sign in **once** to obtain the new namespaced cookie. Legacy `better-auth.*` cookies are not imported or deleted: they may belong to another application. This deliberately avoids treating another local app's cookie as an Accounting credential.

No database migration, reset, seed, auth-secret rotation or business-data cleanup is required. Do not test sign-out or revocation against real users as a regression test. The auth regression suites use synthetic accounts, isolated adapters and mocked storage.

The underlying session and cookie mechanisms are documented in [Better Auth session management](https://www.better-auth.com/docs/concepts/session-management) and [cookie configuration](https://www.better-auth.com/docs/concepts/cookies).
