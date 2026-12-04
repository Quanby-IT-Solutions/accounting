# Invoice application source cleanup

Completed 4 December 2026 on `electronic-invoicing`, against the pre-cleanup source at `a087eb6e`.

## Removed source

The cleanup physically removes **681 tracked files** rather than merely hiding modules from the sidebar:

| Area                             | Files removed | Scope                                                                                                                                                                              |
| -------------------------------- | ------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend source/tests             |           232 | Unused Accounts Payable/Receivable, General Ledger, trial balance, financial statements, tax filing, treasury, procurement/supporting CAS modules and detached controllers/helpers |
| Legacy backend E2E tests         |            10 | Tests for removed CAS-only workflows                                                                                                                                               |
| Frontend pages/components/assets |           288 | Retired CAS pages, ledgers/books, filing forms, inventory/procurement, analytics and their unused components/assets                                                                |
| Shared contracts/tests           |           120 | Unused feature contracts, schemas, filing helpers and related tests                                                                                                                |
| Legacy seed files                |             3 | Full CAS seed and old empty/demo account scripts, including password-reset demo commands                                                                                           |
| Root test suites                 |            28 | Tests solely for retired modules; mixed suites retain their invoice, tax setup, authentication and document assertions                                                             |

The public contract registry now contains the **nine actually mounted API groups**, with 65 procedures: health, users, security events, invoices, functional invoicing, invoice credits, invoice reports, notifications and gated BIR EIS. This removes 73 unused router groups. BIR and notifications remain because their controllers are imported through retained modules.

Stale imports, route/loading registries, offline refresh sources, CAS cache invalidations, build aliases, Jest mappings and compiled outputs corresponding to deleted sources were also cleaned up. Unsupported old CAS queue operations are rejected without deleting their queued/persisted facts.

## Retained dependencies and data structures

Dashboard, Invoice and Credit Memo remain the main product pages. Authentication, client/branch/team setup, tax configuration, customer/product setup, OCR, offline invoice drafting, paper-source copies, saved PDFs, QR/buyer links, SMTP submission and invoice reporting remain.

Internal posting, settlement, invoice-linked return/refund providers and immutable adjustment/archive evidence are required invoice dependencies. Their retained implementations are not standalone accounting modules. The BIR gate remains closed.

The shared database schema and every migration file were verified unchanged. The current additive invoice import, original-account restoration and invoicing demo seed commands remain available. No database push, migration, reset, seed, worker startup, buyer email or BIR dispatch was run during this cleanup.

## Verification

- Contracts, database and authentication packages build; backend build and typecheck pass; frontend production build and typecheck pass.
- Import audit: **2,015 project imports across 777 TypeScript files**, with no missing project source imports.
- Retained contract tests: **161 passed**.
- Database tests: **173 passed, 25 optional checks skipped**.
- Backend mocked regression set: **346 passed across 26 suites**; separate focused authorization/archiving checks also passed.
- Broad root Node tests: **1,712 passed, 4 skipped, 5 failed**. All five failures reproduce against the isolated pre-cleanup source at `a087eb6e`: one NON-VAT line-label assertion, two statutory-discount label assertions, the existing branch-readiness message assertion and the historical `ownBilling` expectation. The baseline subset had 258 passes and the same five failures. They are not introduced by file removal.
- Independent review found no critical or important deletion-related regressions in invoice posting, credits/refunds, archive access, tax defaults, offline retries, dynamic frontend entrypoints or mounted contracts.
- Protected-file hashes confirm the schema, migrations and the three unrelated working files remain byte-for-byte unchanged.

The earlier architecture/ERD remains applicable: legacy database structures are retained while the unused application source is removed. See [system flow, architecture and ERD](system-flow-architecture-erd.md).
