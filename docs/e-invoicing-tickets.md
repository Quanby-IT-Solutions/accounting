# Quanby E-Invoicing implementation tickets

Source: the December 1, 2026 TWG meeting minutes and the invoice-only branch review.

Work proceeds in ticket order. Each completed implementation has its own commit and GitHub push, identified by its QEI ticket number. A ticket with unresolved external requirements stays blocked or partial; documentation and scaffolding do not establish production readiness.

## Constraints

- Preserve the shared database schema and existing business records.
- Do not run database push, seed, reset, migration, repair, or live database test commands.
- Preserve unrelated working changes in `apps/web/next.config.ts`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml`.
- Use mocked or isolated, database-free verification for application behavior. Do not send real buyer email or transmit to BIR during implementation.
- Preserve immutable issued document/archive evidence. Keep manual-paper facts and offline capture provenance distinct from electronic issuance.

## Backlog

| Ticket | Scope | Status | Acceptance / dependencies |
| --- | --- | --- | --- |
| QEI-001 | Server-controlled issuance date | Implemented | Philippine issuance date is server-controlled; issued records are immutable; original paper/history dates remain separate. |
| QEI-002 | Preserve issued invoice numbers | Implemented | Late/offline synchronization and retries never renumber an issued document or reuse a final number. Unresolved offline issuance claims remain gated. |
| QEI-003 | Safe branch numbering | Implemented | Counter administration and allocation serialize; stale edits cannot rewind counters; branch ranges/prefixes cannot collide. |
| QEI-004 | Consistent branch identity | Implemented | New previews, PDFs, buyer copies and archive captures use the issuing branch's registered identity; existing archived evidence stays unchanged. |
| QEI-005 | Electronic ATP presentation | Implemented | Electronic invoice inputs/rendering omit ATP; existing schema and manual-paper records remain intact. |
| QEI-006 | Independent buyer sharing | Pending | Buyer link creation is independent of email; copy-link and public QR allow authenticated-by-token viewing/download without a buyer account. |
| QEI-007 | Invoice-only onboarding | Pending | Customer-facing accounting mappings are removed while internal posting behavior, custom mappings and VAT/benefit validation remain correct. |
| QEI-008 | Consistent Version 1 identity | Pending | One product/release identity is used throughout current UI, previews, mail and documentation; historical evidence and API version identities remain distinct. |
| QEI-009 | Delivery lifecycle and bounces | Pending provider decision | Delivery method/status/history is distinct from payment; provider events are authenticated, correlated and idempotent. Extra storage requirements must be reviewed before any schema change. |
| QEI-010 | Invoice-linked credit memos | Pending design review | Partial returns/refunds and amount reductions reference the original invoice; duplicate/excess credits are rejected; original records stay intact. Reuse existing adjustment structures where sufficient. |
| QEI-011 | Validated BIR JSON | Blocked on current specification | Obtain current standalone BIR schema and approved fixtures before claiming validated output; authorized sandbox credentials/permission are separate from code readiness. |
| QEI-012 | Manual-paper recovery | Pending policy | Original paper number/date links to the subsequent electronic record without duplicate recording; agreed downtime numbering rules and reconciliation evidence are required. |
| QEI-013 | Invoice dashboard/reports | Pending | Invoice totals, period/branch/status/delivery filters, focused exports and downtime reporting; no general accounting workspace. |
| QEI-014 | Retention and archive access | Pending policy | Five-year taxpayer retention/retrieval is distinct from public-link expiry; subscriber/termination access terms must be confirmed. |
| QEI-015 | Encrypted backups/recovery proof | Pending operational requirements | Daily encrypted joint database/attachment backups, key recovery and a measured restore drill against presented 8-hour RTO / 24-hour RPO targets. Tooling alone is not proof of deployment. |
| QEI-016 | Demonstration evidence pack | Pending preceding tickets | Current standalone architecture/process, capability matrix, checklist references, Version 1/IP alignment evidence and a reproducible demo script. |
| QEI-017 | Pricing/offboarding terms | Blocked on business confirmation | Confirm low-volume pricing, buyer access and termination/BIR notification rules before activating billing or offboarding automation. |

## Implementation notes

### QEI-001

Electronic create/update/post boundaries select the Philippine calendar day from the server clock after numbering locks. The existing transaction-date field keeps its civil-day encoding; creation/posting timestamps retain the actual instant. Posted retries preserve the original issue date. Historical and manual-paper original dates remain validated source facts, and an existing electronic draft cannot switch to manual mode to bypass the date control.

Previous-day statutory/group discount drafts require fresh review. The current UI and offline draft shell show read-only electronic date previews; the server controls the final issue day.

Database-free verification: 94 backend tests across issuance, save, atomic posting, beneficiary identity and adjustment capture passed; seven focused current-UI tests and seven offline-shell tests passed; web typecheck passed. Two existing failures in the broader invoice-readiness suite were reproduced against the previous commit (registry message and historical payload expectation). No database schema or live records have been modified.

### QEI-002

Removed the active global offline reconciliation/renumbering algorithm. Serial synchronization acknowledges one saved invoice under its row lock and preserves the exact server-allocated number, including its prefix. It cannot change invoice/receipt numbers, other invoices or series counters. Client watermarks cannot allocate or rewind numbers. Complete retries of issued/locked invoices perform no writes.

New requests bind actor/company, normalized payload, device, operation key and capture provenance using the existing request-hash column. Conflicts and unverifiable legacy requests require review of the existing record rather than repair or resubmission under a new key. Initial creation and acknowledgement are separate recoverable transactions; this does not promise atomic attachment of provenance to an earlier draft archive. Existing notices remain readable.

The browser displays offline draft references and verifies the server's identity/number acknowledgement before mapping temporary IDs or releasing dependent requests. Unconfirmed responses stay queued. Original queued payloads and numeric compatibility metadata are preserved.

Database-free verification: 15 backend sync regression tests, 40 focused offline/invoice UI tests, one opt-in browser test against local mock endpoints, and web typecheck passed. Focused lint checks passed. No live database, email, or BIR operation was performed.

### QEI-003

Branch configuration and reservations now serialize with company configuration admission and re-read the same counter rows locked by invoice allocation. Counter changes cannot go backwards. Prefix/start identities remain fixed after consumption or reservation, and recorded issued/reserved high-water marks constrain changes. Permit metadata saves atomically with the configuration. Exhausted cursors can remain immediately after the last number without resetting them.

Configuration checks compare actual printed namespaces, including numeric-prefix/leading-zero aliases, selected serial width and retired ranges. The existing head-office invoice formatter ignores its configured prefix; its numeric ranges are compared accordingly. New head-office ranges and expansions use the same admission lock so they cannot bypass branch collision checks. Existing data is neither repaired nor renumbered.

The selected registered branch controls allocation. Conflicting branch overrides, ambiguous three/five-digit aliases, and missing non-head series are rejected. Reserved claims must belong to the selected branch. A legacy draft without a number uses its branch allocator when posted. Branch forms reject invalid or excessive serials before sending and retain inputs on failed saves.

Database-free verification: 163 backend tests and 34 setup UI tests passed, covering configuration/allocator interleaving, stale cursors, retired overlaps, distinct prefixes, reserved high-water marks, atomic rollback, aliases and branch binding. Contracts build, backend/web typechecks and targeted lint passed. No schema changes or live database operations were performed.

### QEI-004

New invoice previews and captures use the selected branch's registered address and TIN suffix while retaining company legal identity. Explicit three-to-five-digit registered suffixes normalize to five digits; current internal series codes are never substituted. Recognized company TINs with an existing branch suffix are qualified with the selected suffix exactly once. A legitimate head-office record can use the company address.

Incomplete or missing non-head branch identity blocks new invoice capture, including drafts, with setup guidance. The UI also hides draft PDFs and prevents saving for a missing/incomplete selected branch. Older databases retain their explicit legacy five-digit TIN-code interpretation only when the newer branch identity columns are absent; no schema update is performed.

Buyer HTML, generated PDF copies and invoice email reuse a company-scoped issued snapshot when available, keeping captured identity and document labels through later directory edits. This freezes source fields; it does not claim a regenerated PDF is byte-identical to the retained original. Existing snapshots/PDF bytes are not rewritten or repaired. Legacy records without an issued snapshot use validated live data. Payment and historical-source behavior remains compatible.

Database-free verification: 293 backend tests, 92 receipt identity tests and 15 focused branch UI tests passed; contracts build, typechecks, formatting and targeted lint passed. One refund-title assertion and four broader PDF assertions were reproduced against pre-ticket sources. The two previously documented invoice-readiness failures remain. No database, email or BIR operation was performed.

### QEI-005

Current electronic invoice setup and previews omit paper-only ATP controls and printed ATP details. New electronic PDF inputs/captures carry an explicit presentation marker; missing markers preserve historical rendering. Manual-paper/historical invoice inputs and payment receipts retain their presentation. Approved series and existing permit information remain visible.

Electronic setup requests omit ATP fields rather than blanking them. Branch configuration preserves stored ATP when omitted, while explicit legacy/manual API updates remain supported. Head-office numbering changes do not validate or clear untouched paper-only ATP metadata. Hidden ATP dates do not block electronic setup. Database columns and saved archive snapshots remain intact.

Database-free verification passed: 74 head-series tests, 27 capture/admin tests, 123 provider/preview regression tests, 103 receipt identity tests, 39 setup/sample tests and three focused ATP UI tests. Contracts build, backend/web typechecks, lint and formatting passed. Full invoice-readiness retains its two documented baseline failures. No database operation was performed.
