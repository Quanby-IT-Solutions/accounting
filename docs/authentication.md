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
