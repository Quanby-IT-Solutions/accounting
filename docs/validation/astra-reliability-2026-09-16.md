# Accounting reliability and login verification — September 16, 2026

The checks below used a separately created local PostgreSQL database (`accounting_astra_qa_20260916`) and application ports 3100/3101. The configured remote database was not reset. Only the two requested empty accounts were added there, using the non-destructive account seed; both credentials were then verified against the configured API, with `companyId: null` and incomplete setup.

## Fixes

- **Connection exhaustion:** database clients created independent pools for services and incoming web requests. Repeated navigation reproduced PostgreSQL's “too many clients” failure. Pools now share a process-wide registry keyed by connection string, survive development module reloads, and are recreated after closure. Repeated navigation and writes stayed within a small pool after the fix.
- **POS saving:** the series upsert referenced a nonexistent terminal/document unique index. It now follows the current company-primary series model, serializes series changes per company, preserves advancing sequence counters, and saves terminal plus series in one transaction. Edits require a valid ID and restrict the target terminal to the current company. Partial/invalid sequence ranges return 400.
- **False save success:** customer, product, branch, and terminal edits return 404 if no owned row was updated; missing or invalid edit IDs return 400 instead of accidentally creating a new record.
- **Misleading reads:** customer, product, branch, and terminal list failures return 500 rather than a successful empty result.
- **API response contracts:** restored supplier-invoice approval, posting, and discrepancy fields that output validation was stripping. Added the seed completion security event to its output enum, fixing the security-events list failure.
- **API documentation:** the published contract now reflects the registered accounting modules, excluding unregistered legacy procurement/property modules. This does not activate those retired modules.
- **Build errors:** server receipt tests import the shared receipt contract instead of browser storage helpers. Payments/receipts share a feature component instead of exporting an unsupported named component from a Next.js page.
- **Login and onboarding:** removed Google sign-in, redesigned the login with dashboard colors and panels, kept mobile sizing usable, and disabled inputs until initialization to prevent pre-hydration input loss. New users receive blank company identity fields; explicitly named setup demos retain their demonstration values.

## Empty accounts

| Email             | Password         | Initial state                                                       |
| ----------------- | ---------------- | ------------------------------------------------------------------- |
| fresh1@quanby.com | QuanbyStart2026! | Super Administrator; no assigned company or seeded business records |
| fresh2@quanby.com | QuanbyStart2026! | Super Administrator; no assigned company or seeded business records |

Run `pnpm db:seed:empty` to add missing accounts without resetting passwords, company assignments, or work. The full demo seed also includes them, but the existing full seed clears the database. Authentication/security metadata is expected after login; “empty” refers to company and business records.

## Verification

- Backend: 15 unit suites / 77 tests passed.
- Database pooling: 2 regression tests passed, covering 250 client constructions, module reload reuse, distinct databases, and recreating a closed pool.
- Browser/API integration: 12 checks passed across workspace reliability, purchase-invoice attachment persistence, and the unified accounting flow.
- General journal: all 12 tests passed, including creation, editing, balance validation, review, posting, reversal, and closed-period rejection.
- Authenticated list sweep: 53 published GET endpoints without required path/query parameters responded successfully.
- Navigation smoke: dashboard plus 47 accounting root pages loaded without browser exceptions or failing API responses. The unified workflow also checked the 2550Q form page.
- Login: desktop and 390px mobile screenshots inspected; mobile document width was 390px, Google buttons were absent, and an untouched account reached company setup with blank identity fields.
- Backend and frontend type checks, backend build, frontend production build, targeted frontend lint, and whitespace diff checks passed.

The end-to-end suite exercises company/account/tax setup and completion, opening balances, persistent customer/product/branch/terminal edits, invoice creation, receipts/payments, sales adjustments, supplier payment reversal, canonical GL and official books, BIR snapshots/forms, report exports, and audit records. Older test selectors and assumptions were aligned with the current UI and contracts (including automatic purchase posting and manually authored 0605 forms).

Run the integration checks against isolated servers:

```sh
PLAYWRIGHT_BASE_URL=http://localhost:3101 pnpm --filter @repo/web exec playwright test workspace-reliability general-journal unified-accounting-flow accounts-payable-purchase-invoice
pnpm --filter @repo/backend test --runInBand
pnpm --filter @repo/db test
```

`workspace-reliability` skips unless an explicit `PLAYWRIGHT_BASE_URL` is supplied because it writes into the local test account. Start that server with its own `DATABASE_URL`, API URL, trusted origins, and `NEXT_DIST_DIR=.next-qa`; do not point write tests at an account you want to keep empty.

## Limits

This is evidence for the tested paths, not a guarantee for every parameter combination or every older module. The entire historical end-to-end directory was not run. Live SMTP delivery, S3 uploads, AWS OCR, and external integrations were not exercised; the purchase attachment test mocks file upload. No production deployment was performed. These checks also do not establish tenant isolation for legacy finance endpoints with global data models.

[Desktop login preview](astra-login-desktop.png) · [Mobile login preview](astra-login-mobile.png)
