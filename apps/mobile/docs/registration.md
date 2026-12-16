# Registration (ACC-4)

**Create account** on the sign-in screen opens `/register`, which is reachable
only while signed out. No capability key: this is before sign-in.

## Flow

1. Name, email, password and confirmation. The confirmation is checked on the
   device and is not sent: the server accepts exactly `{name, email, password}`.
2. `POST /api/v1/registration`, once. The button and fields are disabled while
   it runs, and a second submit is ignored. No `Idempotency-Key` and no resend
   ([`write-operations.md`](write-operations.md)).
3. An explicit sign-in with the email the server answered. The router then
   applies the usual rules (workspace, setup onboarding). A new account gets
   only what the server grants; registration names no company or client.

If step 3 fails for any reason, the sign-in screen opens with the email filled
in and says the account was created. Registration is not repeated. The email is
held in memory (`signInPrefillProvider`), never in the route.

## Refusals

The password rules on screen are hints; they don't block submission, so the
server's own message is what the user reads.

| Answer | Shown |
| ------ | ----- |
| 400 with validation issues, or `error.details.field` | each message under the field it names (name, email, password), until that field is edited; the rest at the end of the form |
| 400 (breached password), 409 (email taken, with **Go to sign in**), 429, 503 | the server's message |
| No usable answer (timeout, lost connection, other 5xx, a 2xx that is not the server's) | "We could not confirm that your account was created…", with **Go to sign in** |
| Connection never opened | "Could not reach the server…" |

Server text that is over 300 characters or carries a URL is replaced by a fixed
sentence (P14).

## Layout (RON-373)

The pair of sign-in (mockup 01): the logo, one card with the heading, the
fields and **Create account**, then the links. While the keyboard is up the
button is pinned above it, unless less than `SectionedFormLayout.compactHeight`
is left. The agreement line carries the screen's Terms and Privacy links, so
the links under it don't repeat them. `test/ron_373_register_test.dart`.

## Release

Account deletion (ACC-5) must ship in the same store release (PRD D2).
