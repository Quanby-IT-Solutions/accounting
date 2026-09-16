# Workspace page health — 16 September 2026

## Scope

Browser smoke checks cover all static workspace page routes plus the 21 BIR form routes. Checks look for HTTP errors, browser exceptions, blank content, unexpected login redirects, and local API server failures. Retired/unavailable routes that redirect are distinguished from active pages; a redirect is not evidence that a retired module is functional.

Transactional regression checks use the isolated local `accounting_astra_qa_20260916` database. The live application is checked through read-only list APIs using Joseph's account. No live financial records are created or changed.

## Fix

Legacy accounting routes are now resolved in middleware before layout permission checks and streamed redirects:

- `/accounting/accounting-engine` → `/accounting/general-journal`
- `/accounting/users-roles` → `/accounting/user-management`
- `/accounting/branch-setup` and `/accounting/pos-terminals` → `/accounting/company-profile`

The destination still enforces session, setup completion, and page permissions. This prevents the old Accounting Engine link from falling back to the dashboard and avoids redundant streamed redirects.

A reusable `apps/web/e2e/page-health.spec.ts` smoke suite now enumerates workspace routes, waits for rendered content, and verifies canonical destinations for aliases and registered pages.

## Results

- Browser navigation: 165 distinct workspace URLs checked. Initial run had 160 successful page checks and five failures. All five passed on recheck after canonical redirect handling and waiting for rendered content; two additional alias checks passed as well (7/7 final rechecks).
- Isolated QA: registered GET/list API sweep passed.
- Functional regressions: 8/8 passed, covering real dashboard totals and empty states; inline product/service creation; product invoicing without cost/inventory inputs; issuing-scope enforcement; PDF preview/download; stored invoice PDF ownership; saving without POS hardware; and cash invoice posting/payment with configured accounts.
- One concurrent browser run was interrupted after the development server became resource-constrained. The full functional suite was then rerun sequentially and passed in 45.7 seconds.
- Backend: 100 tests passed in 19 suites.
- Frontend TypeScript: passed.
- Middleware lint: passed.
- Live company: all 53 registered GET endpoints without required parameters returned successful responses.

## Limits

Page loading and read APIs do not establish that every button or external integration works. External email, OCR, and object-storage operations are not covered by this check. Hidden manual BIR form pages remain implemented but are not automatic tax-return workflows.
