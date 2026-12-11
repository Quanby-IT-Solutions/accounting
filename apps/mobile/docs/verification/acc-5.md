# ACC-5 verification record

Ticket: **ACC-5 Request account deletion** (QUANBY-192). Mobile part only; the
backend endpoint is not built. How it works:
[`../account-deletion.md`](../account-deletion.md).

## Checked

`apps/mobile/test/account_deletion_test.dart`, against a stub server:

| Acceptance criterion | Mobile check |
| --- | --- |
| Explains what is kept; needs email and password | screen tests |
| Server suspends, revokes, records, emails | **not checked**: backend not built |
| Success purges the phone (after the D3 warning) and returns to sign-in | purge tests with a real cache database, cookie jar and secure storage; warning tests |
| 403 / wrong password changes nothing | repository, screen and purge tests (the audit is server work) |
| Last administrator refused with a clear message | repository and screen tests of the answer; the rule is server work |

## Not run

No emulator or device run, and no real backend: there is no endpoint to call.
