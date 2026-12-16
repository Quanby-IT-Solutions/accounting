# Prepare the device for offline capture (OFF-1)

A user with `invoice.draft.write` prepares the phone online, so they can keep
drafting invoices during an outage (M24, F6). Only explicitly prepared,
supported draft work may run offline (P12). Capture is OFF-2; sync is OFF-3.

## Where

Invoices → More actions → "Prepare for offline" opens
`/more/offline-queue/prepare` (`OfflinePreparationScreen`).

The screen shows whether offline capture is ready. When prepared, it shows:

- the user (the server's display name);
- the company and branch;
- the lease end, in Philippine time;
- the revision.

## Preparing (AC1)

- **Request:** `GET /offline/prepare`, always fresh (`no-store`). It answers
  exactly what `GET /offline/context` answers (`offline-protocol.md` §1):
  - `userId`, `companyId` and a concrete `branchId`;
  - `name` and `allowedRoutes`;
  - `expiresAt`, the lease end: the earlier of the session expiry and now
    + 24 h;
  - `lastInvoiceNumber`, informational only (P07).
- **Stored only when it matches.** The answer is stored only when it names
  exactly the current user, company and branch. Otherwise nothing is stored
  and the screen says so.
- **Where it goes:** the context's `prepared_snapshot` row (DOMAIN-MODEL
  columns: `env`, `user_id`, `company_id`, `branch_id`, `revision`,
  `lease_expires_at`, `snapshot_json`). It lives in the user's encrypted
  `LocalDatabase(env,user)`, the same database as the WSP-2 cache, added by
  drift migration 3.
- **Revisions:** each preparation of a context is the next revision.

## Refused (AC2, AC4)

| Case | App | Server (`GET /offline/prepare`) |
| --- | --- | --- |
| All branches | "Prepare" disabled with the All branches reason; the notifier also refuses before any request | 409 "Choose a branch before preparing offline capture." |
| Read-only workspace or account | Disabled with the read-only reason | 403 with the reason, audited (`read_only_workspace` or `read_only_company_access`) |
| No invoice grant (`invoice.draft.write`) | The button stays, so the server decides; its 403 shows "Your account can’t prepare offline capture…" and nothing is stored | 403, audited (`module sales-invoice`, entity "Offline preparation") |
| No session | "Your session has ended. Sign in again, then prepare." | 401 |

## When capture is off (AC3)

`offlineCaptureReadyProvider` is the only gate OFF-2 uses. It is true only
when all of these hold:

- the user is signed in;
- the account has `invoice.draft.write`;
- the branch is concrete;
- there is a live lease for exactly this user, company and branch.

So capture is off in these cases:

- **The lease ends:** the next check deletes the row and the screen says the
  preparation expired.
- **The session ends:** sign-out removes the user's database, and with it
  the lease.
- **Another context:** a lease never carries over to another branch,
  company or user.
- **The database can't be opened:** no lease (fail closed).

## Server (additive, owner decision)

- `GET /offline/prepare` is a new route in `offline.controller.ts`. It has
  `@RequireAnyPage("/accounting/sales-invoice")` and
  `@AuditPageDenial({ module: "sales-invoice", entityName: "Offline
  preparation" })`.
- It also audits its own read-only refusals: the guard doesn't refuse a GET
  for missing write authority, so the route does.
- `GET /offline/context` is unchanged; the web keeps using it.
- No schema change on the server.

## Tests

- `test/offline_preparation_test.dart`
- `integration_test/offline_preparation_test.dart` (sandbox only, no seed)
- `apps/backend/test/offline-prepare.e2e-spec.ts` (harness only)
