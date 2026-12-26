# Quanby E-Invoicing implementation tickets

Source: the [December 1, 2026 TWG meeting minutes](https://docs.google.com/document/d/1K_d3QT7LUMCqSKKb8DUKM_QJLDrZxgfGldgA0vtUHIM/edit?tab=t.0) and the invoice-only branch review.

Work proceeds in ticket order. Each completed implementation has its own commit and GitHub push, identified by its QEI ticket number. A ticket with unresolved external requirements stays blocked or partial; documentation and scaffolding do not establish production readiness.

## Constraints

- Preserve the shared database schema and existing business records.
- Do not run database push, seed, reset, migration, repair, or live database test commands.
- Preserve unrelated working changes in `apps/web/next.config.ts`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml`.
- Use mocked or isolated, database-free verification for application behavior. Do not send real buyer email or transmit to BIR during implementation.
- Preserve immutable issued document/archive evidence. Keep manual-paper facts and offline capture provenance distinct from electronic issuance.

## Backlog

| Ticket  | Scope                            | Status                                                       | Acceptance / dependencies                                                                                                                                                                                  |
| ------- | -------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| QEI-001 | Server-controlled issuance date  | Implemented                                                  | Philippine issuance date is server-controlled; issued records are immutable; original paper/history dates remain separate.                                                                                 |
| QEI-002 | Preserve issued invoice numbers  | Implemented                                                  | Late/offline synchronization and retries never renumber an issued document or reuse a final number. Unresolved offline issuance claims remain gated.                                                       |
| QEI-003 | Safe branch numbering            | Implemented                                                  | Counter administration and allocation serialize; stale edits cannot rewind counters; branch ranges/prefixes cannot collide.                                                                                |
| QEI-004 | Consistent branch identity       | Implemented                                                  | New previews, PDFs, buyer copies and archive captures use the issuing branch's registered identity; existing archived evidence stays unchanged.                                                            |
| QEI-005 | Electronic ATP presentation      | Implemented                                                  | Electronic invoice inputs/rendering omit ATP; existing schema and manual-paper records remain intact.                                                                                                      |
| QEI-006 | Independent buyer sharing        | Implemented                                                  | Buyer link creation is independent of email; copy-link and public QR allow authenticated-by-token viewing/download without a buyer account.                                                                |
| QEI-007 | Invoice-only onboarding          | Implemented                                                  | Customer-facing accounting mappings are removed while internal posting behavior, custom mappings and VAT/benefit validation remain correct.                                                                |
| QEI-008 | Consistent Version 1 identity    | Implemented                                                  | One product/release identity is used throughout current UI, previews, mail and documentation; historical evidence and API version identities remain distinct.                                              |
| QEI-009 | Delivery lifecycle and bounces   | Implemented: SMTP basics                                     | User selected existing SMTP and basic tracking first. Submission lifecycle is separate from payment; actual delivery/bounces remain unavailable without provider events. Existing schema preserved.        |
| QEI-010 | Invoice-linked credit memos      | Implemented                                                  | Partial returns/refunds and amount reductions reference the original invoice; duplicate/excess credits are rejected; original records stay intact. Reuse existing adjustment structures where sufficient.  |
| QEI-011 | Validated BIR JSON               | Gate implemented; validation blocked                         | User explicitly requested gating until the approved standalone schema and authorized sandbox access are available. Do not claim validated output or transmit using an unverified profile.                  |
| QEI-012 | Manual-paper recovery            | Implemented approved non-posting workflow                    | Paper original remains authoritative; its authenticated source-record copy creates no new invoice or posting. Financial replacement and final offline issuance remain unavailable.                         |
| QEI-013 | Invoice dashboard/reports        | Implemented                                                  | Invoice totals, period/branch/status/delivery filters, focused exports and downtime reporting; no general accounting workspace.                                                                            |
| QEI-014 | Retention and archive access     | Application safeguards implemented; operations/terms pending | Five-year taxpayer retention/retrieval is distinct from public-link expiry; subscriber/termination access terms must be confirmed.                                                                         |
| QEI-015 | Encrypted backups/recovery proof | File tooling implemented; operational proof pending          | Encrypted joint-file capture/verification and disabled schedule examples are supplied. Production daily execution, key recovery and measured 8-hour RTO / 24-hour RPO proof remain unverified.             |
| QEI-016 | Demonstration evidence pack      | Pack implemented; external evidence pending                  | Current standalone architecture/process, capability matrix and reproducible fixture/demo checklist. IP filing, formal regulator checklist, deployment and actual demonstration evidence remain unverified. |
| QEI-017 | Pricing/offboarding terms        | Decision packet prepared; activation blocked                 | Concrete pricing/counting, buyer/subscriber access, notice, handoff and preservation decisions await business confirmation. No commercial automation or notification was activated.                        |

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

An additional response-loss guard prevents an already-attempted live write from becoming a new offline operation with a fresh key. Invoice creation explicitly disables automatic mutation retries; an unconfirmed outcome keeps the form open and asks the user to refresh records before creating another invoice. Known-offline drafts and explicitly persisted queue replay retain their existing behavior. Follow-up verification: 22 replay tests and three form cases passed, with typecheck/lint; no database operation was performed.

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

### QEI-006

Added an authenticated, scoped buyer-link action independent of email. Only confirmed issued system invoices can be shared; drafts, historical imports, void/cancelled/refunded records and unconfirmed records are rejected. Existing permissions block read-only users from creating links. Links retain the existing seven-day lifetime; only token hashes are stored in the link table, and audit records omit tokens/URLs. Configured public URLs are validated, including base paths.

The invoice QR and Copy buyer link actions open one shared dialog, generating a link only on user request and reusing it while valid. The QR opens the anonymous buyer view with PDF download; its black/white contrast and quiet margin support phone scanning. Expiry, retry and selectable-copy fallback are visible. Invoice-switch/close races cannot display or automatically copy another invoice's response. Staff scanning accepts public buyer routes locally and retains legacy invoice QR support.

The buyer page remains outside workspace authentication, requests no indexing/referrer disclosure, and embeds invoice HTML in a sandbox. Frozen invoice identity/labels remain the source when available. QR sharing is presented in the sharing dialog; existing archived PDFs are not stamped, rewritten or repaired. Public link expiry is separate from taxpayer retention.

Database-free verification: 49 backend sharing/identity tests, 34 QR helper/component tests and nine focused register tests passed. Contracts build, backend/web typechecks, lint and formatting passed. The broader register suite retains its two documented baseline failures. No actual email or database operation was performed.

### QEI-007

Invoice catalog/company/tax screens omit chart mappings and chart lookups. Tax onboarding no longer asks for output VAT accounts or filing/payment mappings. Tax treatments, rates, dates, registered seller regime and statutory-benefit classification remain validated. Actual onboarding/checklist readiness no longer requires output VAT mappings, chart setup or opening journals for the invoice workspace.

Create/edit/status payloads omit hidden mapping fields. Product and tax handlers preserve existing custom IDs and tax-payment references when omitted, including product-to-service edits; explicitly supplied legacy mappings remain validated. Company discount mappings stay preserved. Existing invoice posting already supplies standard accounts transactionally when mappings are absent and validates configured custom IDs; that behavior was not broadened or repaired.

Database-free verification: 167 backend tests and 63 setup/preset UI tests passed; backend/web typechecks, targeted lint and formatting passed. The optional PostgreSQL readiness fixture was adapted for the new projection and is explicitly **unrun**. No database connection, schema change, preset application or other database operation was performed.

### QEI-008

The canonical current identity is **Quanby E-Invoicing — Version 1**, with application package version `1.0.0`. Shared constants drive active branding, metadata, offline headers, security/buyer email attribution, and current software metadata. Provider and taxpayer rows remain unchanged on reads; current software name/version do not inherit stale CAS/custom software identity from those rows. Accreditation references remain source configuration, not newly asserted approval.

New electronic documents and generated payment captures save an explicit software attribution. Rendering uses that captured string; missing/blank attribution preserves legacy bytes and existing captured identities remain verbatim. Manual/historical original invoice presentation is not relabeled. Seller legal names, TINs and logos, authentication issuer value, internal storage keys, API routes and payload profile identifiers remain separate.

The README names the release and states the BIR integration gate. Matching a product name/version does not verify an IP filing or accreditation; supporting evidence remains part of QEI-016.

Database-free verification passed: 111 receipt identity tests; 239 archive/provider tests excluding the documented refund-title baseline; 82 provider/setup/mail/auth tests; and 86 focused web identity/sample/offline/recovery/onboarding tests. Contracts build, web/backend/auth typechecks, lint and formatting passed. The two documented invoice-readiness baseline assertions remain. No database or real email operation was performed.

### QEI-009

Each scoped send records a pending start before recipient validation, document preparation and submission, followed by sent or failed evidence. Missing configuration, invalid recipients, PDF errors and automatic-send failures are recorded with safe categories. **Email sent** means the transport accepted the message. **Email failed** records a send failure or a bounce or delivery failure reported by the provider. **Email received** records a visit to the emailed invoice link. **Invoice viewed** records successful access through email, a direct link, or a QR code.

Existing event rows and audit JSON hold attempt IDs, method, recipient, optional message ID and failure category. Short transactions lock the invoice while recording events; PDF/SMTP work runs outside those transactions. Immutable start IDs keep older completions from overwriting a newer attempt summary. An unconfirmed terminal tracking write returns pending and triggers no automatic resend. History is invoice/company scoped; legacy unattributed metadata remains unknown rather than inferred. Recorded legacy sent/failed summaries remain available.

The register and details show delivery separately from payment. The first eligible posting attempts email automatically when the invoice has a buyer email. The archive PDF check leaves delivery free to use the saved issuance snapshot. A posting retry does not send another email. For an explicit resend, the app requires a live connection and reconciles a lost response against delivery history before allowing another attempt. Old queued direct-email requests retain their payloads for review.

Database-free verification: 89 backend tests, 11 delivery UI cases and all 20 offline replay tests passed; contracts build, backend/web typechecks, lint and formatting passed. The broad register suite retains its two documented baseline failures. No real SMTP, database or provider operation was performed.

### QEI-010

Added invoice-scoped credit memo and recorded-refund actions inside the issued invoice view. Quantity returns reserve physical quantities and financial value separately; explicit price reductions have zero returned quantity and cannot restock. Saved line/invoice amounts and VAT govern pending and posted caps, including a physical return after a price credit. Ambiguous original line/tax allocations require evidence review rather than a new tax calculation. Credit alone does not mark an invoice refunded.

New requests retain actor/invoice/payload-bound request hashes in existing JSON-capable fields. The original invoice lock serializes requests, reservations and posting; identical retries reuse the saved request, while conflicting reuse is rejected. These actions stay online and are never converted into offline operations. The UI retains a submitted request ID across reloads and offers explicit review/retry after an uncertain response.

Refunds settle a posted linked credit memo and record cash/bank movement; they do not initiate an external payment. Actual posted tender, pending refunds and remaining credit cap settlement. Withholding is excluded from cash and remains account credit when applicable. Linked refunds have zero VAT and do not reverse revenue/VAT twice. Original invoice numbers, issue dates, totals and issued archive evidence remain intact; separate immutable credit memo evidence/PDFs record adjustments.

New invoice snapshots retain original per-line posting costs and account identities. Restocking reverses verified original cost, independently of a prior price reduction. Legacy invoices allow financial credits without restocking; ambiguous legacy inventory costs require review. No current catalog cost is substituted or backfilled. Missing standard credit/bank accounts are provisioned narrowly; existing invalid accounts are preserved and block posting.

Database-free verification passed: 89 focused backend tests and 59 contract/UI/offline/output tests; both application typechecks, contracts build, targeted lint and formatting. New archive cost tests also pass. Normal and four-page stress PDF fixtures were rendered and visually checked. Broader suites retain the documented two readiness failures, refund-title assertion and eleven manual-line fixture/assertion failures. No schema changes, live database operations, real buyer email, bank transfers or BIR transmission were performed. Optional PostgreSQL suites were not run. Their permission/archive setup was adapted in code; legacy positive-flow fixtures still need modernization for linked credit/tender and original posting evidence before those suites can validate this workflow. Operational validation against the existing shared database remains separate from these checks.

### QEI-011

Implemented the user's explicit BIR integration gate. A frozen code-owned policy records that the approved standalone schema and authorized sandbox access are unavailable. Environment flags, legacy `cas-v2.1` configuration, historical acceptance and injected ready configuration cannot grant approval. Configuration returns no signing/credential settings while gated.

The gate stops new BIR capture/enqueue, scheduled processing, queue mutations, manual retry, submit-ID allocation, authentication, submit and inquiry before SQL/network effects. Ordinary invoice archives remain independent; existing queue and certification attempt evidence remain available for scoped, read-only history. The UI labels those outcomes as recorded sandbox results and exposes no retry action. The health contract cannot claim readiness while gated.

The new standalone gate checklist documents the evidence required to reopen through a reviewed code change. Legacy setup/environment examples are explicitly superseded and cannot authorize activation. Existing mechanical adapter tests use isolated test-only policy mocks; they do not demonstrate an approved standalone mapping or live acceptance.

Database-free verification: 90 backend tests, six contract tests, eleven panel tests and one focused integration UI test passed; contracts build, typechecks and targeted lint/format checks passed. The optional PostgreSQL queue fixture was adapted in code but not run. No schema/database operation, credential-file access in the gated path, endpoint probing, authentication or BIR transmission was performed. Validated standalone JSON and actual sandbox acceptance remain blocked on the missing external evidence.

### QEI-012

Kept the report-only downtime paper register separate from electronic issuance. New paper registrations require an original source date or actual UTC timestamp, preserve explicit date-only precision, validate recorded amounts and require accounting write authority. Identical company/serial retries return saved facts; changed facts conflict without overwriting. Existing legacy paper invoice matches require review.

Pending an approved replacement policy, new manual-paper financial creation/posting, metadata washing, new paper buyer-link/email minting, new offline final-number reservations and finalization of unposted legacy reserved drafts are blocked before numbering or financial effects. Historical imports, ordinary free-text lines, ordinary OFF drafts, staff history, existing issued copies and already-posted idempotent retries remain supported. Existing number/date/archive facts are not changed.

The manual and reservation pages now show their gates with retained history. Paper registration is online-only with explicit same-facts retry/review. The runtime prevents new paper/recovery queueing and holds old matching queued requests unchanged for review, including retry-failed synchronization. It cannot misclassify paper evidence as an electronic invoice creation or serial-sync request. The [recovery boundary](paper-invoice-recovery-policy.md) records the pending decisions; no replacement relationship or accounting policy is invented.

Database-free verification: 136 focused invoice backend tests, four manual-line boundary checks and 68 paper/offline backend tests passed. Contract/runtime tests passed 34 checks; focused page tests passed 15 checks, with application typechecks, formatting and targeted lint. The full manual-line suite retains its eleven documented baseline failures. No schema or live database operation was performed. Actual paper-to-electronic replacement remains blocked until its policy is confirmed.

### QEI-013

Added an invoice-only report panel and scoped overview/CSV endpoints. Applied civil-date, branch, status, recorded SMTP-state and search filters drive the same totals, preview and export. Full-filter totals are computed before the 100-row preview; CSV returns all matching rows up to 10,000 and rejects larger exports without silently truncating.

Financial admission requires a confirmed electronic invoice and matching original posted journal. Draft, void, cancelled, historical/manual-paper and unconfirmed records cannot inflate sales. Original invoiced, posted credits, net invoiced and outstanding are separate; linked cash refunds settle an existing credit rather than deducting it again. Verified tender refunds remain separate across filtered states. Applied withholding can settle a charge but is not cash. Ambiguous links or posting evidence require review. Captured buyer/branch labels are preferred, with legacy directory fallback.

Server company/branch authorization governs all reads. Monetary values remain exact decimal cents; exported labels are spreadsheet-formula safe and CSV-escaped. The interface scopes cached queries by user/company, discards late exports on scope/filter changes, and hides stale/error/offline totals. Report endpoints bypass offline snapshots and fallback; both backend responses request private/no-store caching. SMTP sent is labelled accepted by SMTP, while absent legacy tracking means no recorded send status.

The old register summary was replaced to avoid unfiltered draft/void values being presented as invoiced sales. [Report definitions](invoice-report-definitions.md) explain each measure. Database-free verification passed: 33 backend tests, 35 contract/money/CSV tests, 24 report UI tests and 34 runtime tests; contracts build, application typechecks and targeted lint/format checks. Full readiness retains its two documented baseline failures. No database/schema operation was performed.

### QEI-012 — approved linked copy

The user selected **retain the paper original and link a non-posting electronic copy**. Added a stable staff-authenticated PDF read for an actual saved paper-register record. The document clearly identifies its original serial/date, captured buyer/tax facts and source provenance, and states that the paper original remains authoritative. It is generated from retained source facts; it does not claim to be an uploaded scan or a new legal invoice. Missing seller identity and unknown legacy date precision remain explicit.

Opening or copying the link performs no invoice, numbering, financial, payment, inventory, token or source-data writes. Actual paper-register IDs are exposed separately from legacy manual invoice IDs, with distinct display keys to avoid collisions. The source resolver checks immutable envelope hashes against persisted facts; legacy copies disclose their limitations. Staff sign-in and access to the source workspace are required. Copy reads bypass offline snapshots/fallback and use private/no-store responses.

The approved workflow does not authorize financial replacement of the paper original or final offline issuance; those gates remain closed. Source facts and existing issued evidence remain intact. Database-free verification passed: 39 copy/financial-boundary backend tests, 85 source/paper/offline checks, 26 page tests and 35 runtime tests; contracts build, both application typechecks, targeted lint and formatting. Date-only, timestamp and legacy PDF fixtures were rendered and visually checked with embedded fonts. No database/schema or external-service operation was performed.

### QEI-014

Added company/branch/workspace archive authorization before list, content/storage, repair or retry. Live invoice/payment relationships and retained source provenance are checked. New snapshots capture validated source IDs in existing JSON; legacy archives are not rewritten. Restricted callers cannot use ambiguous legacy codes to access orphan archives; authorized company-wide review remains available for owned retained copies. Read-only access supports retrieval, while explicit preparation retry requires accounting write authority.

Saved metadata now exposes a five-year-from-capture engineering minimum, independent of public-link expiry and with no automatic purge or age cutoff. The original issued copy remains available alongside recent history within the 100-record bound. Original IDs, snapshots, hashes and PDF bytes remain intact. The viewer receives authenticated user/company scope, prevents stale or denied-copy fallback, preserves explicit version selection, and shows retention targets without promising post-termination access. Archive reads/retries bypass offline snapshot substitution and replay.

[Retention definitions](archive-retention-policy.md) state the operational boundary: deployed storage lifecycle/protection, physical preservation, key recovery and restore proof are unverified, and subscriber/offboarding access terms remain unconfirmed. No database/schema change, purge or storage operation is performed by this ticket.

QEI-014 database-free verification passed: 191 archive/source/retention/content tests and 38 access/controller tests; 85 viewer/wrapper/runtime checks plus a focused main-page scope check. Backend/web typechecks, targeted lint and formatting passed. The known refund-title baseline remains excluded from the archive regression set. No live database/storage checks were run.

### QEI-015

Added file-only preparation, encrypted backup and exact-snapshot recovery verification using a separately installed Restic binary. The operator supplies an already-prepared full shared-database export plus original PDFs, repaired PDFs and attachments. The tool does not produce, connect to or restore a database. Private read-only capture manifests bind capture identity/time, every relative path, file size and SHA-256; source changes, unsafe paths, links, missing roles and secret/repository overlap fail validation. Operator consistency claims remain explicitly unverified.

Protected credential files are pinned outside captures, inherited Restic overrides are removed and errors omit secrets, raw provider output and private paths. Backup requires a complete successful result. File verification binds the full snapshot ID, capture ID and independently retained manifest hash, checks all repository data and restores into a new private directory before comparing every file. It never overwrites an existing target or deletes snapshots.

The [runbook](encrypted-backup-recovery.md), disabled daily/cron examples and pending drill template distinguish working file tooling from deployed daily execution, offsite preservation, key escrow and a complete timed database/object/application recovery. The 8-hour RTO and 24-hour RPO remain targets with no production proof. No production schedule, repository, database export/restore, storage lifecycle or notification was activated.

Verification passed: 34 default file/manifest/credential/CLI checks with the real-tool test explicitly skipped; 35/35 passed when that test was explicitly enabled with the checksum-verified temporary Restic 0.20.0 binary. The real test ran actual Node CLI backup and exact-snapshot verification against newly allocated synthetic local files, including a fake database text file. An independent wrapper/CLI round trip and confinement review also passed. Formatting, syntax, shell syntax and diff checks passed. No live database, customer-file, remote repository or scheduler operation occurred; file recovery explicitly reports `databaseRestoreVerified: false`.

### QEI-016

Prepared a current [Version 1 evidence guide](e-invoicing-demo-evidence.md) and [presentation checklist](e-invoicing-demo-checklist.md) with the standalone architecture, invoice-to-buyer process, source/spec capability matrix and reproducible database-free fixture commands. The checklist separates source checks and synthetic output from deployed behavior, a witnessed demonstration, official regulator review, IP filing and operational recovery proof. Missing external evidence remains pending rather than inferred from the release name.

Active setup help now treats optional taxpayer/provider references as source information without CAS registration advice or approval implications. Company setup describes invoice treatment rather than removed filing modules. The register and details say **SMTP accepted** and **No recorded send**; neither asserts buyer receipt or proves that an untracked message was never sent. Login describes offline drafting. These wording changes preserve handlers, stored metadata and payloads.

The current README describes embedded invoice credits, recorded refunds and reports accurately. The November 29 CAS pack is marked historical/superseded; its original screenshots, PDFs, Word documents and observations remain intact. Its old routes and migration instructions do not apply to this branch.

Database-free verification passed: 94 source/contract/UI/offline smoke checks, 167 backend tests across 11 focused suites and 98 focused setup/brand/delivery checks. Web typecheck, scoped lint, formatting and diff checks passed. Existing broader baseline failures remain documented in earlier tickets. No server, live database, real buyer email, BIR transmission, deployment, IP filing or actual regulator demonstration was performed.

### QEI-017

Prepared the [commercial decision packet](e-invoicing-commercial-decisions.md) with specific pending price/tax/volume, billable-event/retry, collection, buyer/subscriber access, notice, nonpayment, BIR-channel, export/handoff and preservation decisions. Its approval record has no default price, entitlement or deadline; named owners, concrete values, effective dates and authority references remain to be supplied. The discussed 90-day notice is not treated as an approved policy.

Source review distinguishes unmounted legacy billing structures from the active invoice `ownBilling` classification. Existing manual membership/workspace controls and the enabled-by-default 90-day security dormancy job are documented separately; they are not a commercial lifecycle. Saved records retained by soft deletion do not guarantee subscriber retrieval. Public-link expiry, archive preservation, regulator access and backup recovery remain distinct decisions, with no perpetual-access or automatic-deletion promise.

No runtime commercial policy, price, subscription charge, access change, termination, data deletion or customer/BIR notification was implemented or activated. Actual commercial automation remains blocked on the unanswered business decisions; the independent BIR gate remains closed. A reviewable acceptance sequence is ready for a later implementation of approved terms.

Database-free verification passed: 93 existing mocked workspace/scheduler/background-job tests across three suites. They verify the current manual access/data-retention and security-job boundaries; source module/route inspection supports the commercial-scope observations without certifying external deployments. Documentation formatting, links, historical-fact preservation and diff checks passed. No schema, live database, workspace, scheduler or notification operation was performed.

### Dashboard page follow-up

Moved invoice reporting out of Sales Invoice into the dedicated `/dashboard` page, reachable through the first sidebar item. The invoice page retains its register, filters and invoice actions. The dashboard shows financial cards and full-result status counts first, followed by the applied report filters, matching-record preview and same-filter CSV export. It reuses the existing exact-money report API without adding general accounting modules or deriving totals from the preview rows.

The server requires the existing invoice grant and an assigned company. The client also verifies the live session and workspace identity before mounting the keyed report; changed, switching or stale contexts hide it. Directory/cache keys include user/company. Dashboard branch reads are online-only and cannot substitute saved labels after a failed refresh, while the separate prepared branch endpoint remains available for offline invoice drafting. Report error/offline states continue to hide old financial data and disable export.

Verification passed: 55 focused dashboard/report/scope tests, 41 offline replay/cache tests, full web typecheck, scoped lint/formatting and diff checks. The broader scope/readiness run passed 264 of 266 tests; the same two previously documented readiness baseline failures remain. Synthetic renders of the actual components/shared styles were checked at desktop and mobile widths, including empty/error/offline/scope-change/large-money states, without page overflow or unlabeled controls. This was component/CSS verification, not a live app/database session. Shared schema and unrelated working files remain unchanged; no database operation was performed.

### Sidebar and Credit Memo follow-up

The sidebar's module list now contains only **Dashboard**, **Invoice**, and **Credit Memo**, filtered by existing access. Removed the setup group and separate Create Invoice shortcut. Supporting setup/downtime routes, header search, account controls and workspace switching remain available without deleting records or changing existing grants.

Added `/accounting/credit-memo` as an invoice-scoped page. It selects an eligible issued invoice, verifies its current company/branch/source facts online and reuses the existing linked credit/refund panel. The page derives access from the existing canonical or legacy invoice grant; a Credit Memo grant alone cannot expose invoice data. Session/workspace changes and uncertain reads hide the workflow, and viewer/read-only access cannot enable financial actions. No new financial backend module or posting calculation was introduced.

Selector reads reject saved offline substitution before parsing data. Credit/refund history reads also bypass generic offline snapshots and fallback; ordinary invoice offline reads and existing credit mutation/replay safeguards are preserved. Verification passed: 111 focused navigation/route/workspace/offline tests, contracts build, backend/web typechecks, scoped lint/formatting and diff checks. Eight synthetic desktop/mobile renders verified the actual navigation/picker and access/offline states; the existing credit-panel body, account/workspace widgets and mobile portal were fixture stubs. No shared schema, live database, financial record, grant or external-service operation was performed.

### Printed QR and saved-copy follow-up

Added a locally generated, black-and-white invoice QR to the bottom-right footer
across all five invoice templates. It opens the existing authenticated invoice
lookup and is labeled **View invoice · Sign-in required**. Drafts and payment
receipts omit it. Future issued captures retain the URL with their document
facts. Buyer sharing still uses its separate seven-day link.

Added an authorized document-copy endpoint and an explicitly company-scoped
preview/apply command. QR copies clone retained source facts and append a new
archive row with source ID/hash and rendition provenance; they do not invoke
invoice save/post, payments or number allocation. The viewer defaults to the
latest QR copy and keeps the original selectable. Current void/refund/cancel
presentation remains conspicuous. Schema inspection now compares Windows/Unix
line endings equally while continuing to reject a changed immutability guard.

Print verification uses the actual backend HTML/font builder. Its 15-case
matrix checks all five layouts with one, three and 36 lines, including saved
discount evidence and both footers. Short invoices stay on one page; longer
invoices retain their complete contents. QR PDFs use natural content flow and
a shared compliance/QR footer to prevent an isolated QR page. Earlier diagnostic
copies remain retained; corrected copies use rendition version 2.

Focused validation passed: 100 QR/preview/export/viewer checks, 84 document
rendition/worker/command checks, 120 authorization/sharing/PDF/capture checks,
and the contracts build plus both application typechecks. Existing unrelated
readiness and legacy-label/page-fixture failures remain unchanged. The requested
live document refresh is scoped to Quanby Solutions Inc.; verification compares
the original archive identities/hashes and invoice/line/payment fingerprints.
No schema push, seed, reset, migration, financial repost or buyer email is part
of this operation.

Requested live refresh completed: all 81 Quanby Solutions Inc. invoices have a
ready version-2 QR copy, uploaded and read back with verified size/hash. A saved
sample was rendered and its bottom-right QR decoded to the matching invoice.
Comparison confirmed all 267 invoice/line/payment records and all 320 original
archive identities, snapshots and PDF hashes unchanged. No other company's QR
copies were created by this operation.

### Existing-record loading and document-only View

Fixed an archive-list failure caused by raw PostgreSQL timestamps containing a
space, microsecond precision and a short timezone offset. The archive adapter
now converts valid driver timestamps to ISO before history sorting and retention
validation. Invalid dates still fail validation; source, company and branch
authorization are unchanged. A read-only check loaded metadata for all 81 Quanby
invoices and confirmed a ready latest QR copy for each, without storage access,
worker startup, document regeneration or database writes.

The invoice **View** modal now loads the saved document directly by invoice ID.
It shows only the PDF and a visible close control, with an accessible hidden
title. Removed its delivery, BIR, tax, amount, credit and archive-information
panels, visible header/footer and PDF toolbars. Loading, unavailable and retry
states remain minimal and cannot substitute a live reconstruction for a saved
document. Other document viewers retain their existing controls and history.
Desktop/mobile fixtures verified visible PDF rendering under the existing CSP,
plus offline, denied-access and scope-change cleanup; no CSP change was needed.

Verification passed: 67 focused backend checks, 76 focused View/viewer/export
checks, both application typechecks and scoped lint/formatting. The complete
readiness run passed 230 of 232 tests, retaining only its two documented baseline
failures. No database or invoice-document write was performed for this fix.
