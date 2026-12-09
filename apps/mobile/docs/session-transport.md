# Session transport

How the native app holds, renews and loses its server session (FND-3, guide §7 "Session transport", gap G01, risky flow RF-1). For the security owner's review.

The app uses the **same opaque, database-backed Better Auth session as the web**. There is no bearer JWT, no token of our own, and no WebView cookie scraping.

## 1. Cookie storage

| Item                                                                                                            | Where                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Session cookie `quanby-accounting.session_token` (HttpOnly, SameSite=Lax, Secure on HTTPS; signed opaque token) | `PersistCookieJar` over `SecureCookieStorage`: iOS Keychain, Android Keystore-encrypted storage (`services/storage/secure_cookie_storage.dart`) |
| Session token copy                                                                                              | `SecureStorageService` (same store), only so a launch can tell whether a session was stored                                                     |
| Password                                                                                                        | **Never stored.** It is sent once to `POST /api/v1/auth/sign-in/email`                                                                          |

One cookie store, one serializer (`dio_cookie_manager`). The cookie is never written to files, shared preferences or logs (P14); debug logging prints statuses and types only.

## 2. `Origin` handling

Better Auth checks `Origin` against `BETTER_AUTH_TRUSTED_ORIGINS` on every POST (sign-in, renewal, sign-out). Native HTTP clients send no `Origin`, so `createDio` sends the **API host's origin** (`Uri.parse(API_BASE_URL).origin`, for example `https://qcas-be.quanbyit.com`) on every request.

- Production already lists the API host in `CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS` (`docs/authentication.md`).
- A request from an origin that isn't listed is refused (403) and gets no cookie. `apps/backend/test/native-session.e2e-spec.ts` proves both cases.
- The sandbox allows the simulator, emulator and `SANDBOX_EXTRA_ORIGINS` (`accounts.md`).

## 3. Renewal

Server settings (`packages/auth/src/config.ts`): `expiresIn` 30 days of inactivity, `updateAge` 5 minutes, `deferSessionRefresh: true`.

- `GET /api/v1/auth/get-session` **never writes**. Once `updateAge` has passed it answers `needsRefresh: true`.
- `POST /api/v1/auth/get-session` is the only renewal path. It extends the expiry to a full window and sends a fresh cookie.

The app follows that protocol:

1. `AuthRepository.getSession()` sends the GET. On `needsRefresh: true` it sends the POST, and the cookie manager stores the fresh cookie in the same jar.
2. `SessionInterceptor` (`services/api/session_interceptor.dart`) watches successful API calls. At most once every 5 minutes it asks `AuthState.renewIfDue()` to run that check, so **a session renews while the user works** without a timer or background job.
3. A renewal that gets **no answer** (timeout, no connection, 5xx) keeps the session; the next activity tries again. A renewal the server **refuses** (401, 403, empty) is a revocation (§4).
4. Renewal never replaces the signed-in state, so it never rebuilds the workspace (P03).

An idle app does not renew. After 30 days without activity the session expires and the next launch shows sign-in.

## 4. Revocation

The server ends sessions on sign-out elsewhere (`/revoke-other-sessions`, `/revoke-sessions`), password change, suspension or lock, and assignment changes.

| Where it shows                                                  | What the app does                                                      |
| --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| An authenticated API call answers **401**                       | `SessionInterceptor` reports it once; `AuthState.handleRevoked()` runs |
| A session check or renewal answers 401, 403 or an empty session | Same                                                                   |

`handleRevoked()`:

- clears the analytics identity;
- drops **only** the dead cookie and session token (`AuthRepository.clearRevokedSession()`);
- sets the state to signed out. The router shows sign-in, and the workspace controller rebuilds for no user, which cancels in-flight requests and clears workspace data from view (WSP-2).

It doesn't call the server (the session is already gone), and it **keeps unsynced drafts and their keys** on the device for the same user's next sign-in (PRD D3). A user-initiated sign-out still ends the server session first (`AuthRepository.signOut()`); PRD D3's draft prompt belongs to OFF-4.

Backend fix found by FND-3: a suspended or locked account's session used to make `FreshActorGuard` answer **500**. It now answers **401** (`fresh-actor.guard.ts`, `readSession`), so web and app both treat it as revocation.

## 5. No answer is not a sign-out (P01)

The session states follow DOMAIN-MODEL "Session": `checking → active | signed_out | temporarily_unavailable` (`SessionStatus` in `auth_provider.dart`).

- A launch check that gets no answer is `temporarily_unavailable`. The startup screen offers **Retry** and keeps the stored session.
- A renewal check that gets no answer leaves the user `active`.
- Only a server answer (401, 403, empty session) means `signed_out`.

## 6. Restart

The jar lives in Keychain/Keystore, so a killed and reopened app finds the cookie and resumes after one `get-session` check, **without a password**. If the server has ended or expired the session, that check answers empty and the app shows sign-in.

## 7. Second factor and reset-link returns

- **Email OTP (Better Auth `twoFactor` plugin).** Sign-in for an account with two-factor answers `{ twoFactorRedirect: true }` and **no session**. Until ACC-1 adds the OTP screen, the app purges the device and shows the web-only notice (`WebOnlyStepRequired.twoFactor`). Nothing is kept. ACC-1 completes the challenge over the same cookie transport (`/two-factor/send-otp`, `/two-factor/verify-otp`).
- **Forced password change.** A session for a user with `mustChangePassword` is ended at once and the web-only notice is shown (`WebOnlyStepRequired.passwordChange`) until ACC-2.
- **Password reset links.** `users.requestForgotPassword` emails `FRONTEND_URL/reset-password?email=…&token=…`. The generic Better Auth reset paths are disabled. The link opens the **web** reset page today; ACC-3 turns it into a verified app link to the native reset screen, which calls `users.completeForgotPassword`. The link never carries or creates a session.

## 8. Evidence

| Check                                                                                                                                                                        | Where                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Cookie sign-in without a browser; trusted vs untrusted origin; POST-only renewal; sign-out elsewhere and suspension end the session (401); no server errors                  | `apps/backend/test/native-session.e2e-spec.ts` (`pnpm --filter @repo/e2e-web backend-e2e`) |
| Renewal protocol, revocation handling, D3 storage kept, session states                                                                                                       | `apps/mobile/test/session_transport_test.dart`                                             |
| On a device against the sandbox: resume after restart; revoked elsewhere goes to sign-in; no answer stays `temporarily_unavailable`; working past 5 minutes renews by itself | `apps/mobile/integration_test/session_transport_test.dart`                                 |

## Security owner sign-off

| Reviewer                     | Decision | Date       |
| ---------------------------- | -------- | ---------- |
| SeanPalacay (security owner) | Approved | 2026-12-09 |
