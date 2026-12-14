# ACC-7 verification record

Ticket: **ACC-7 Change password and manage email two-factor** (QUANBY-191).
Recorded 2026-12-11. Client tests only, against a stub adapter: no backend, no
phone run yet. How it works: [`../account-security.md`](../account-security.md).

| # | Criterion | Verdict | Proof (`test/account_security_test.dart`) |
| - | --------- | ------- | ----- |
| AC1 | Password change applies the server policy, ends other sessions, shows the result | Pass (client) | "password change (AC1)". Revocation is the server's rule (`users.service.ts` `resetPassword`). |
| AC2 | Turning on asks for a code with `purpose: "enable"`, verifies, shows on | Pass (client) | "turning two-factor on (AC2)" |
| AC3 | Turning off needs a code with `purpose: "disable"` | Pass in the app; **not enforced by the server** | "turning two-factor off (AC3)" |
| AC4 | Session status; a temporary failure reads differently from an ended session | Pass (client) | "session status (AC4)" |
| AC5 | Without `account.profile.manage` a forced change gets 403 and is audited | **Not met by the server**; the app hides the section | "account.profile.manage (AC5)" |

Not done: replay e2e rows, a run on a phone, and a run against the sandbox.
