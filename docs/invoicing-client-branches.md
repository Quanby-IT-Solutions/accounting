# Invoicing client accounts and branch workspaces

Each client is an independent company account. Client administrators can access all active branches in their company. Staff have one active branch assignment. The main navigation remains Dashboard, Invoice and Credit Memo; company setup, branches and team management are available from the account menu.

Branch selection is tab-local. The API validates `x-workspace-branch-id` on every request against the authenticated user's current company and branch assignment. `all` is available to client administrators for company-wide reads; issuing an invoice requires a concrete branch. Offline queries and cached data are isolated by user, company and branch. Changing a staff assignment invalidates their sessions.

Normal client accounts cannot switch to another client, create additional companies or grant platform privileges. An unassigned newly registered owner may onboard their first company. Platform client management requires a user ID explicitly listed in server-side `PLATFORM_ADMIN_USER_IDS`; the legacy administrator role alone does not grant that access.

## Apply schema and seed the invoicing database

Run these commands only after configuring `packages/db/.env` and the app environment to point to the intended `invoicing` database:

```sh
pnpm --filter @repo/db push
pnpm --filter @repo/db seed:invoicing --credentials-file /private/tmp/quanby-invoicing-demo-accounts.json
```

The invoicing seed checks the connected database name before writing and refuses any database other than `invoicing`. It is additive: existing passwords, branch assignments, invoice serials and business records are preserved. The retired CAS seed and legacy password-reset demo commands have been removed. The current invoice import, original-account restoration and invoicing demo seed remain explicit commands; routine startup never runs them.

The seed creates two synthetic clients with two branches each, plus a platform demo account and its own company. It also configures customers, a service, tax codes, posting accounts, templates and separate branch series. North Trading Demo is VAT registered; South Services Demo is Non-VAT. Permit and registration values are explicitly synthetic, and templates identify demo invoices as test data. BIR integration stays gated.

| Login                                 | Access                                              |
| ------------------------------------- | --------------------------------------------------- |
| platform@demo.quanby.example          | Platform administrator; explicit allowlist required |
| admin@north.demo.quanby.example       | North client administrator, all North branches      |
| head-office@north.demo.quanby.example | North Head Office staff                             |
| branch-1@north.demo.quanby.example    | North Branch staff                                  |
| admin@south.demo.quanby.example       | South client administrator, all South branches      |
| head-office@south.demo.quanby.example | South Head Office staff                             |
| branch-1@south.demo.quanby.example    | South Branch staff                                  |

Unique random passwords are delivered only to the requested private credentials file (mode `0600`); plaintext passwords are not committed or printed. Reruns preserve the original passwords. Add the returned platform user ID to `PLATFORM_ADMIN_USER_IDS` in both backend and web server environments, then restart those processes. Keep demo accounts separate from real client registrations and remove their platform allowlist entry when no longer needed.

## Verification on December 3, 2026

The schema was applied to the verified `invoicing` database (124 tables), and all seven demo accounts signed in through the real API. Forty-seven live read-only checks passed for branch directories, invoice lists, manual/offline reads, reports and cross-client restrictions. Browser checks covered administrator switching, fixed staff workspaces, Team permissions, explicit issuing-branch selection and mobile layout. The repeat seed preserved passwords, assignments and counters. No financial test invoices were posted.

Backend access checks passed 466 tests; authentication passed 25 tests with four optional database checks skipped, and first-sign-in checks passed all three cases. Database tests passed 114 with 25 optional checks skipped. The changed frontend test files passed 254 checks with one optional check skipped. Backend build and backend/web/contracts type checks passed.

Broader legacy suites retain four unrelated assertion failures: two supplier contract fixtures omit the existing required company ID, and two invoice-readiness assertions expect an older setup-error message and omit the existing `ownBilling: false` default. The new branch, proxy, offline and Team checks pass; these legacy failures do not change the active invoicing route catalog.
