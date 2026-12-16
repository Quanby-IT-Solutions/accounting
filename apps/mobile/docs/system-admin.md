# System administration (RON-368)

The web's `/system-admin` pages on the phone, view only: an overview, and the
companies, invoices, customers, users and audit trail of every company. The
web source is `apps/web/features/system-admin/components/`. Nothing is added.

## Who sees it

The server decides. It accepts only a dedicated onboarding reviewer whose ID
is also in `SYSTEM_ADMIN_USER_IDS` (`docs/DOMAIN-MODEL.md`), and says so in the
session check with `isOnboardingAdmin` and `canViewSystemData`.

- `canViewSystemData(user)` needs both facts. No role name and no
  `isPlatformAdmin` opens the pages: the server refuses an ordinary platform
  administrator here, and reports `isPlatformAdmin: false` for a reviewer.
- The router holds a reviewer on `/onboarding-review` and keeps everyone else
  off it, so the pages live under that path. A reviewer without the second
  fact sees only "You don't have access", and no request is sent.
- These accounts have no workspace, and no `x-workspace-*` header is sent.
- After a fresh sign-in the server refuses the account's company list. The
  workspace controller then reads the session again once, which names the
  reviewer (`test/reviewer_sign_in_test.dart`).

## Screens

| Path under `/onboarding-review/system` | Screen | Request |
| -------------------------------------- | ------ | ------- |
| (none) | System overview | `GET /system-admin/overview`, `GET /onboarding/branch-requests` (the count only) |
| `/companies` | Companies | `GET /system-admin/companies` |
| `/invoices` | Invoices | `GET /system-admin/invoices`, `GET /system-admin/invoices/{id}` |
| `/customers` | Customers | `GET /system-admin/customers` |
| `/users` | Users | `GET /system-admin/users` |
| `/activity` | System audit trail | `GET /system-admin/audit-trail` |

- The way in is "System overview" at the top of the review queue.
- The system audit trail is not the company's own audit trail
  (`/more/audit-trail`).
- The overview is read again every 30 seconds while the app is in front, as on
  the web. Branch requests show a count only: the app has no screen for them.
- All lists use `SystemDirectory`: the server searches (after a 300 ms pause),
  filters and pages (25 rows). `?company=<id>` shows one company until it is
  cleared; a company's details link to its invoices, customers, users and
  activity. Invoices can also be filtered by status.
- Amounts are the server's decimal strings. A number is refused, and the list
  shows as failed (P05). Instants are shown in Manila time; business dates are
  never shifted (P06).

## Data never stays

Every answer spans all companies, so it is never cached: no
`WorkspaceCacheStore` row, file, preference or log (P03, P14).

- The providers are `autoDispose`, so closing the pages drops the records.
- A record's details read the list's own page and hold no copy.
- `SystemAdminGate` wraps every page and every open record. On sign-out, on an
  account change, or when any read is refused (403), it removes the content of
  all of them, including those covered by another screen. The refusal lasts
  until the pages are closed.

## Tests

`test/system_admin_*_test.dart` (shared setup in
`test/support/system_admin_harness.dart`): the states, paging, filters, access
loss, and 360x640 at 200 % text in light and dark.

The device sweep (`integration_test/accessibility_sweep_test.dart`) visits the
pages only when `SANDBOX_CREDENTIALS` has a `systemAdminAccount` (`email`,
`password`). The sandbox does not create one: the backend must be started with
that account's ID in `ONBOARDING_ADMIN_USER_IDS` and `SYSTEM_ADMIN_USER_IDS`.
