# BIR POS Accreditation Evidence Backlog

Source: `CHECKLIST-OF-REQUIREMENTS-OF-POS-ACCREDITATION-2026.pdf`, items 5–8 and 13.

## Rules for every ticket

- Use persisted, company-scoped data only. Never create accreditation samples from mock data.
- Retain the link to the originating sales invoice/receipt and, where applicable, the canonical journal entry.
- Use the Philippine business date and `Asia/Manila` timestamps.
- Every generation, reprint, export, and correction must write an immutable audit event.
- Seed only clearly labelled demonstration data. Production evidence must be generated from the company’s actual records.
- Generated output must be printable and must show the company identity, source references, date/time generated, and document/report number.

## Recommended order

1. `QBY-POS-ACCRED-001` — Adjustment-document printouts
2. `QBY-POS-ACCRED-002` — X-Reading and Z-Reading print copies
3. `QBY-POS-ACCRED-003` — Other POS reports and statutory discount reports
4. `QBY-POS-ACCRED-004` — Complete e-journal TXT export
5. `QBY-POS-ACCRED-005` — Printable audit-trail evidence

---

## QBY-POS-ACCRED-001 — Printable sales-adjustment documents

**Priority:** P0  
**Routes:** `/accounting/void-transactions`, `/accounting/refund-transactions`, `/accounting/sales-return`  
**Checklist item:** 5

### User story

As a POS administrator, I need a print-ready adjustment document for each cancel, void, return, and refund so that BIR can see the exact receipt/invoice being adjusted and the approved financial reversal.

### Scope

- Add a persistent adjustment-document record and sequential document number for each posted adjustment.
- Support document types: Cancelled Sale, Void, Sales Return/Credit Memo, and Refund.
- Snapshot the original sale at posting time: original document type/number, transaction date, customer, terminal/MIN, branch, item lines, original total, and source journal reference.
- Snapshot adjustment data: adjustment document number, reason, approver, posting date/time, adjusted lines/quantities, VAT reversal, discount reversal, refund method, and resulting balance.
- Add `Print` and `Export PDF` actions from each adjustment detail page. The output must visibly state: “Adjusts [original invoice/receipt number]”.
- Do not permit deletion or changes to monetary fields after posting. Corrections must be a new reversing/corrective document linked to the original adjustment.
- Include the adjustment document number and original document number in the Sales Book, General Journal, General Ledger, X-Reading, Z-Reading, and audit trail drilldowns.

### Acceptance criteria

- [ ] A posted void, refund, return, and cancelled sale each produces a unique printable document.
- [ ] Each document shows the number of the original receipt/invoice being adjusted.
- [ ] The printed totals, VAT, discounts, and item quantities reconcile to the persisted adjustment and its journal entry.
- [ ] A document cannot be printed for a draft, rejected, or unposted adjustment.
- [ ] Reprinting/exporting creates an audit event without changing the financial record.
- [ ] A full correction creates a new linked document; it does not overwrite the original evidence.

### Tests

- [ ] Unit tests for number assignment, immutable snapshot creation, and original-document linkage.
- [ ] Integration tests for void, refund, return, cancel, reversal/correction, and blocked unposted print.
- [ ] UI tests for print preview and PDF export containing the original invoice/receipt number.

---

## QBY-POS-ACCRED-002 — Formal X-Reading and Z-Reading print copies

**Priority:** P0  
**Routes:** `/accounting/x-reading`, `/accounting/z-reading`  
**Checklist item:** 6

### User story

As a cashier or supervisor, I need a formal print copy of each automatic X-Reading and Z-Reading so that the cashier’s end-of-shift accountability and the end-of-day close can be submitted as BIR evidence.

### Scope

- Keep X-Reading and Z-Reading generation automatic; do not add manual “create reading” controls to the UI.
- Produce a stable print/PDF layout for both reports, not only an on-screen detail view.
- X-Reading must show business date, terminal/MIN, shift, cashier, period covered, receipt range, transaction count, sales/VAT totals, discounts, voids, refunds, returns, tender breakdown, opening/declared/expected cash, variance, and generated/reviewed timestamps.
- Z-Reading must show business date, terminal/MIN, receipt range, reset counter, closed transaction count, sales/VAT totals, adjustments, tender breakdown, closing cash, variance, locked-record count, and generated/reviewed/filed timestamps.
- Print copies must preserve the exact snapshot used at generation; later sales changes must not alter the output.
- Add a clear no-record/failed-generation state and an administrator-visible job health indicator for the automatic schedules.

### Acceptance criteria

- [ ] X-Readings are automatically refreshed from eligible POS sales and posted adjustments.
- [ ] Z-Readings automatically close completed business days with activity and lock included source transactions.
- [ ] Print/PDF outputs are readable on A4 and contain all required report fields and receipt ranges.
- [ ] A reprint shows the same stored values and adds only a reprint audit event.
- [ ] Filters support business-date range, terminal, branch, status, and search by report number.
- [ ] No manual Add X-Reading/Add Z-Reading button appears in the user interface.

### Tests

- [ ] Unit tests for roll-up totals and the Asia/Manila business-day boundary.
- [ ] Integration tests from posted sale/void/refund/return/payment to reading totals and Z lock.
- [ ] UI/PDF tests asserting the required headings and values on each print copy.

---

## QBY-POS-ACCRED-003 — BIR sales summary and statutory sales reports

**Priority:** P0  
**Route:** `/accounting/bir-reports`  
**Checklist item:** 7

### User story

As a compliance officer, I need a report catalogue with printable, source-backed POS reports so that every report requested by BIR can be listed and demonstrated.

### Scope

- Replace display-only/sample BIR report records with persisted report runs and saved report snapshots.
- Add a report catalogue with at minimum:
  - BIR Sales Summary Report
  - Senior Citizen Sales Report
  - PWD Sales Report
  - National Athletes and Coaches Sales Report
  - Solo Parent Sales Report
  - Void Transactions Report
  - Refund Transactions Report
  - Sales Return Report
  - Discount Summary Report
  - VAT Output Sales Summary
- Extend the discount/beneficiary data model only where needed so National Athletes and Coaches and Solo Parent transactions have eligibility identity, discount basis, and reference evidence comparable to SC/PWD records.
- For every report run, store filters, period, branch/terminal scope, source-record count, totals, generated-by user, generated date/time, and a source snapshot/hash.
- Add filter controls: date range, branch, terminal, report type, tax treatment, payment/sales status, and beneficiary category when applicable.
- Add print and PDF export to every report, with a generated-on timestamp and a source-record appendix or drilldown.

### Acceptance criteria

- [ ] Each report is calculated from posted system records and excludes drafts/rejected records.
- [ ] Sales summary totals reconcile with the Sales Book and Z-Reading for the same scope.
- [ ] Each statutory-beneficiary report lists the associated invoice/receipt number, beneficiary information permitted for display, discount, VAT treatment, and net sale.
- [ ] Void/refund/return reports link each entry to its original invoice/receipt and adjustment document.
- [ ] Generated reports can be reopened later with the exact saved values and filters.
- [ ] Every generated, printed, and exported report has audit evidence.

### Tests

- [ ] Unit tests for each report’s inclusion/exclusion and total calculations.
- [ ] Integration tests proving report totals reconcile with books/readings.
- [ ] UI tests for filters, empty states, source drilldowns, and PDF output.

---

## QBY-POS-ACCRED-004 — Complete e-journal TXT export

**Priority:** P0  
**Routes:** `/accounting/sales-book-journal`, `/accounting/cash-receipts-journal`, `/accounting/purchases-book-journal`, `/accounting/cash-disbursements-journal`, `/accounting/general-journal`, `/accounting/general-ledger`  
**Checklist item:** 8

### User story

As a compliance officer, I need one complete, machine-readable e-journal `.txt` export covering original sales documents and all adjustments so that it can be submitted as accreditation evidence.

### Scope

- Build an export wizard for company, branch/terminal scope, and inclusive date range.
- Export a UTF-8 plain-text file using a documented, versioned layout agreed with the accountant/BIR reviewer before production submission. Do not invent a proprietary “BIR format” without that confirmation.
- Include all issued sales invoices/receipts and their line-level or prescribed journal-level data, plus voids, refunds, returns, cancellations, discount adjustments, payments, and reversal/corrective documents for the selected period.
- Include the source document number, original-document number for adjustments, journal reference, transaction date/time, tax treatment, taxable amount, VAT, discount, debit, credit, and status.
- Add file header/trailer fields: taxpayer TIN, registered name, export period, generation timestamp, software name/version, row counts, and SHA-256 checksum.
- Save an immutable export manifest: filter set, source count, checksum, file version, generated user, generated time, and audit event. Do not store raw exports in the database unless storage/retention policy authorizes it.
- Block export if source data is inconsistent, such as an adjustment with no original invoice or an unbalanced journal entry; show the blocked records.

### Acceptance criteria

- [ ] The file downloads with a `.txt` extension and UTF-8 encoding.
- [ ] Every record in the selected period can be traced back to a persisted source document and journal entry.
- [ ] A void, return, refund, cancellation, and correction identify the original invoice/receipt number.
- [ ] Header/trailer counts equal the actual exported content and the saved manifest.
- [ ] A repeated export of unchanged data has a matching checksum; changed source data produces a new manifest/version.
- [ ] Export is blocked with actionable errors when data is incomplete or unbalanced.

### Tests

- [ ] Fixture tests for TXT layout, UTF-8 encoding, totals, row count, and checksum.
- [ ] Integration tests for complete original-and-adjustment coverage and blocked invalid data.
- [ ] UI tests for scope selection, preview, download, manifest history, and errors.

---

## QBY-POS-ACCRED-005 — Printable system audit-trail evidence

**Priority:** P0  
**Route:** `/accounting/audit-trail`  
**Checklist item:** 13

### User story

As an auditor, I need a printable audit-trail report showing timestamps, user identity, activity, and changed values so that I can verify the history of POS and accounting records.

### Scope

- Keep audit events append-only. There must be no user-facing create, edit, or delete operation for audit records.
- Add a detail view showing: Date/Time in Asia/Manila, User Name, User ID, role if available, module, entity type/ID, source document reference, activity/action, terminal/IP metadata where available, reason/notes, and before/after values.
- Safely format before/after values as a field comparison; mask credentials, access tokens, bank-account details, and other protected values.
- Add filters for date range, user, role, module, action, source/reference number, branch, terminal, and free-text search.
- Add a print/PDF report and CSV export. Each export must include the filters used, generated time, record count, and page numbering.
- Add direct source drilldown where the viewer has access to the linked record.
- Add a database-level or service-level integrity control preventing audit-log mutation by normal application operations.

### Acceptance criteria

- [ ] A printed audit report contains Date and Time Stamp, User Name/ID, Activity Performed, and Values of Data Involved for every included row.
- [ ] The user can inspect a safe field-by-field before/after comparison for an event.
- [ ] Audit entries are company/branch scoped and cannot be changed or deleted through the API/UI.
- [ ] Print/PDF/CSV results honour the selected filters and record count.
- [ ] Sensitive data is masked in all list, detail, print, and export views.
- [ ] Sales, adjustments, X/Z readings, report generation, e-journal export, and reprints create traceable events.

### Tests

- [ ] Unit tests for value masking and field-diff formatting.
- [ ] Integration tests for audit-event creation and rejection of mutation attempts.
- [ ] UI/PDF tests for filters, detail view, source drilldown, and printable fields.

## Definition of done for the accreditation package

- [ ] A user can generate the required sample documents from a clean, seeded demonstration company without editing the database.
- [ ] Every sample is traceable to real persisted records and has a matching audit event.
- [ ] A compliance administrator can download one evidence package containing the five outputs and their manifests.
- [ ] The completed outputs are reviewed by the taxpayer’s accountant/compliance officer before BIR submission.
