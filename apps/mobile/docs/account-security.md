# Account security (ACC-7)

Account → **Security** (`/more/account/security`): session status, email
two-factor and password change, for users with `account.profile.manage` (the
`/account` page grant). The code is in `lib/features/security/`.
`SecuritySection` does not scroll, so the Account screen (ACC-6) can mount it.

## Session status

Read from `GET /auth/get-session?disableRefresh=true`: "Signed in since" is the
session's `createdAt`, "Expires" its `expiresAt`, both in Manila time.

| Answer | Shown |
| --- | --- |
| A session | The two times. |
| Timeout, no connection, 5xx or an unusable body | "Could not be checked … You are still signed in" and Retry (P01). |
| 401, 403 or an empty session | "Your session ended", and sign-in (`handleRevoked`). |

## Change password

`users.resetPassword` with the current and new passwords. The server applies
its policy, breach and history checks (its words are shown), keeps this session
and ends the others. The app then reads the session again, so a session the
server did end goes to sign-in.

## Email two-factor

| Step | Call |
| --- | --- |
| Ask for a code | `POST /auth/two-factor/send-otp` with `purpose: "enable"` or `"disable"` |
| Turn on | `POST /auth/two-factor/verify-otp` with `{code}`. A correct code turns it on and replaces the session. |
| Turn off | `verify-otp`, then `POST /auth/two-factor/disable` with `{password}`. It replaces the session. |

Things to know about today's server:

- `/two-factor/disable` checks the password, **not** a code. The code step for
  turning it off is enforced by the app only.
- The auth plugin strips `purpose` from the body before the email is written.
  `trustDevice: true` goes with `enable` (as the web sends it) so that email is
  titled "Enable Two-Factor Authentication"; the code for turning it off arrives
  titled "Login Verification Code".
- A failed email send still answers success. Use Resend.

## Writes

No automatic retry and no `Idempotency-Key`; see
[`write-operations.md`](write-operations.md#account-security-writes-acc-7).
Changes are disabled while access is rechecked after a resume (WSP-4), because
the Dio write pause does not cover `/auth` routes.

## Access

The app hides the section without the capability. The server does not yet check
the `/account` grant on these routes.
