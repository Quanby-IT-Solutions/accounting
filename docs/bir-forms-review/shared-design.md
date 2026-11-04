# Shared data and scheduling design for BIR forms

Reviewed 3 November 2026 · Repository baseline `c676a6e5` · Proposed implementation guidance

[Back to the 21-form inventory](README.md)

**Implementation update:** This file preserves the baseline design assessment. The concrete [implementation specification](implementation-spec.md), [source contracts](data-contracts.md), [acceptance requirements](acceptance-tests.md) and each form's Implementation contract v1 now define the engineering decisions. The confirmed output is saved drafts **and** downloadable server-generated PDFs for human review. Where this assessment lists alternatives or open engineering decisions, follow those new contracts. Tax/data approvals remain explicit [release gates](release-gates.md).

## What the system already has

The source folders contain 21 cataloged forms, 21 data models, 21 form modals, 21 PDF adapters and 21 matching PDF assets. The route resolves registered forms for the selected company. Seven forms have dedicated workspaces; the other fourteen share `bir-forms-workspace.tsx`. Having a PDF adapter is evidence of an export implementation, not evidence that all input data can be generated.

`BirComplianceService.generateReport` supports automatic tax-return reports for 2550Q and 2551Q. It also supports statutory sales reports, which should not be confused with payroll or income-tax sources. `prefillForm` supports the two tax returns and report-linked 0605; for the other 18 it returns `supported: false` with company details. The shared withholding create flows use identity prefill, but financial values remain manual. Dedicated corporate/DST workspaces use manual records. Individual income-tax forms need explicit personal identity adapters rather than assuming company details describe the taxpayer/spouse.

## Source map

| Existing source | Useful data | What it does not establish |
|---|---|---|
| `companies` | TIN/branch, legal/trade name, registered address, RDO, contacts, tax regime, taxpayer classification, registration rows and filing start | Employee/spouse identity, verified tax elections, full incentive or treaty entitlement |
| `taxConfigurations` | Effective tax rules, rates, default selection and 0605 payment-code mapping | A complete EWT/FWT/payroll/DST rule engine or proof that a manually configured code is correct |
| `salesInvoices`, `salesInvoiceLines` | Posted invoices, line net/VAT, tax configuration, dates, customer links, amount paid and balance | Payee-level outgoing withholding, complete certificate evidence, or all personal taxable income |
| `salesPayments` and PaymentsService | Customer collections, invoice links, references, reconciliation/refund state | Payments to BIR or government remittances |
| `apSupplierInvoices`, `apSupplierInvoiceLines`, `apVouchers` | Supplier documents, VAT amounts, approval/posting, source totals, paid amounts and payment references | Structured EWT/FWT events, deductible cost classification, treaty proof, or tax remittance allocations |
| `looseleafSourceDocuments` | Posted sales/purchase/cash book rows, dates, gross, tax treatment, source IDs and canonical journal links | Complete tax classifications for every adjustment or all statutory schedules |
| `glJournalEntries`, `glJournalEntryLines`, `financeChartAccounts`, `glPeriods` | Canonical posted financial movements, accounts, periods and reconciliation | Automatic tax deductibility, exempt/special activity allocation, employee data or certificate validity |
| `trialBalanceRuns`, financial statement runs/lines | Accounting summaries and income-statement evidence | An approved tax return or book-to-tax reconciliation by themselves |
| `birReportRuns`, `birReportLines`, `birFormRecords` | Source snapshots/hashes, calculation summaries, form JSON, statuses, periods and output references | Proof of payment, external filing acceptance or a recurring generation worker |

Schema search found only a scalar `salesInvoices.withholdingTax`, not dedicated payroll, employee, withholding event, tax-certificate or taxable-instrument tables. This is a finding about the reviewed repository schema, not a claim that no external HR/payroll integration could exist. Verify any external integration before designing new storage.

## Avoid duplicate and incorrect sources

Use the canonical posted transaction path. An invoice, payment, looseleaf row and GL entry can be different representations of the same economic event; do not sum all four. Sales tax generally uses the existing posted books/invoice detail path. Customer collections can support settlement history but are not additional revenue automatically. Purchases and supplier payments are not synonymous with deductible expense or cost of sales.

The current VAT engine reconstructs mixed-invoice components from source lines and validates source totals. It handles supported full reversals by reversing verified original tax components. Unsupported adjustments are blocked. Some direct-book rows still fall back to their coarse tax treatment and rate; verify whether that is adequate before expanding automation.

All timestamps defining source inclusion must use Asia/Manila boundaries. Snapshot the taxpayer, source IDs, amounts, calculation version, configuration version and adjustments used for a run. Never silently recompute a reviewed return against later live values.

## Shared capabilities to add or integrate

These are proposed logical records, not currently implemented table names:

1. **Taxpayer and election profile:** entity/individual identity, authorized preparation scope, personal/spouse ownership, filing forms, year-end, effective tax/deduction elections and exemption/relief evidence.
2. **Withholding event register:** company/branch, source document, payee TIN/status, EWT/FWT/compensation/interest/fringe category, recognition date, income type, ATC, base, effective rate, tax amount, treaty/exemption evidence and reversal chain.
3. **Government remittance register:** return/obligation/category, reporting period, bank/payment channel, paid date, reference, amount, proof and allocations. Distinguish accrued liability, generated payment form and actual remittance.
4. **Certificate and credit register:** certificate type/number, issuer and recipient TINs, covered period, base, withheld amount, proof, claimed amount, remaining amount and return allocation. Support received credits separately from certificates issued as withholding agent.
5. **Payroll tax results:** employee identity, employment period, components, exempt amounts, taxable compensation, annualization, taxes withheld and refund adjustments. Prefer an approved payroll integration if available.
6. **Book-to-tax mapping and adjustment register:** account-to-tax-line mapping, deductible/non-deductible classifications, activity/regime allocation, evidence and approval. Preserve both accounting and tax values.
7. **Carryforward register:** origin return/year, credit or loss type, availability, expiry, utilization restrictions, amounts applied and remaining balances. Invalidate dependents after approved amendments.
8. **VAT adjustment and asset support:** capital goods, import/nonresident treatment, input credit eligibility, unpaid/uncollected claim history, later settlement/recovery and evidence.
9. **Taxable instrument register:** DST event type/date, parties, amount, term, applicable rule, stamp/affixture evidence and reversals.

## Recurring generation design

The backend already initializes `ScheduleModule`, with cron usage in other modules. No BIR-specific recurring generation job was found in the reviewed module/search. Add a BIR worker using established infrastructure after the relevant source adapter is approved.

1. Resolve tenant/branch and registered form; verify filing start, applicability, authorized service actor and tax profile. Do not bypass company checks to run a job.
2. Resolve the obligation period. 0619-E/F cover only months one and two of each calendar quarter; 1701Q/1702Q cover only Q1–Q3; 0605 is obligation-based. Other periods follow each note. Do not generate all 21 forms for every company.
3. Require the appropriate source close and readiness checks. An elapsed month is not evidence that payroll, certificates or invoices are complete. Differentiate verified nil activity from missing records.
4. Collect a consistent source snapshot and prepare a validation report. Preserve blocker reasons and manual inputs instead of silently substituting zero.
5. Use an idempotency key containing company, filing entity/branch scope, form, tax category where needed, period and original/amendment version. Enforce database uniqueness plus transaction/job locking; an in-memory UI save lock is not sufficient across workers.
6. Repeated runs may refresh only eligible draft/generated records under a defined policy. They must not overwrite reviewed/finalized/submitted returns. Record source changes and initiate a review/amendment flow.
7. Save calculated form data and source evidence. Keep reviewer approval, finalization, filing and payment as separate actions with audit records.
8. Record job attempts, last success, failure reason, source version and retries. Support controlled backfill and recovery after downtime.

Current source-report hashing/reuse and linked-0605 uniqueness provide useful foundations but are not universal period/job idempotency. Do not reuse the existing 0605 key for split 0619-F obligations or amended returns without modeling their extra identity dimensions.

## Deadlines and versions

`bir-filing.ts` calculates base rules. `bir-deadline-adjustments.ts` adds versioned eFPS/weekend/holiday/extension logic and can return `needs_review`; it is a reviewed snapshot, not a live rules feed. Preserve its supported-year/locality limits and separate filing/payment dates. A generic “every quarter” scheduler must not overwrite these distinctions.

The form record currently commonly receives `formVersion: "current"`. Before durable background outputs, persist actual template revision/hash and calculation/rule version. A 2018 template may coexist with newer rate rules; neither its age nor a successful model calculation proves current compliance.

## Amounts and validation

Retain the existing exact-cent and decimal helpers. Income-tax models validate whole-peso form inputs; preserve original cents in evidence and explicitly define rounding when mapping into those forms. Percentage fields use percentage units while some configuration rates are fractions. Validate both representation and monetary reconciliation.

Backend `validatePersistedBirData` validates amount types, ranges and selected relationships, but it is not a complete per-form business/eligibility validator. Drafts can intentionally be incomplete. Background readiness and review/finalization must enforce required evidence and applicable fields, not merely numeric validity.

## PDF and output delivery

The existing filled-PDF builders run in the web layer. `BirComplianceService.exportForm` returns JSON, not a filled PDF. Therefore a scheduled database draft is not automatically a scheduled downloadable PDF. Decide whether phase one generates drafts for later user export or whether a server-capable renderer, template/font resolution, artifact storage and authorized download route are required. Document that decision for each implementation ticket.

Persist an artifact hash and link it to the exact approved form version. Render-test full outputs and overflow pages. Preserve 1701-MS's deliberate malformed-widget workaround. Do not represent generated filenames, manual “submitted” status or machine-validation text as external BIR acceptance. Electronic QAP/alphalist files and their validation are separate from painting a PDF.

## Review gates

- Tax reviewer: correct form, current period rules, rate/election/exemption/treaty eligibility and expected calculations.
- Data owner: source completeness, missing-data policy and reconciliation to books/payments/certificates.
- Engineering reviewer: source authorization, idempotency, locks, amendment dependencies, exact arithmetic and artifact traceability.
- User acceptance: readable full PDF/attachments, explicit exceptions, preserved manual overrides where permitted, and predictable retry behavior.

No tax-return implementation, schema migration, scheduler, public-sharing change or external filing was performed as part of this documentation review.

## Source files inspected

- [packages/db/src/schema.ts](<../../packages/db/src/schema.ts>)
- [apps/web/features/accounting-fmis/bir-form-catalog.ts](<../../apps/web/features/accounting-fmis/bir-form-catalog.ts>)
- [apps/backend/src/modules/v1/bir-compliance/bir-compliance.service.ts](<../../apps/backend/src/modules/v1/bir-compliance/bir-compliance.service.ts>)
- [apps/backend/src/modules/v1/bir-compliance/bir-compliance.sources.ts](<../../apps/backend/src/modules/v1/bir-compliance/bir-compliance.sources.ts>)
- [apps/backend/src/modules/v1/bir-compliance/bir-compliance.rules.ts](<../../apps/backend/src/modules/v1/bir-compliance/bir-compliance.rules.ts>)
- [apps/backend/src/modules/v1/bir-compliance/bir-compliance.form-validation.ts](<../../apps/backend/src/modules/v1/bir-compliance/bir-compliance.form-validation.ts>)
- [apps/backend/src/modules/v1/payments/payments.service.ts](<../../apps/backend/src/modules/v1/payments/payments.service.ts>)
- [apps/backend/src/modules/v1/general-ledger/general-ledger.service.ts](<../../apps/backend/src/modules/v1/general-ledger/general-ledger.service.ts>)
- [apps/backend/src/modules/v1/financial-statements/financial-statements.service.ts](<../../apps/backend/src/modules/v1/financial-statements/financial-statements.service.ts>)
- [apps/web/features/bir-compliance/lib/form-draft.ts](<../../apps/web/features/bir-compliance/lib/form-draft.ts>)
- [apps/web/features/bir-compliance/lib/tax-arithmetic.ts](<../../apps/web/features/bir-compliance/lib/tax-arithmetic.ts>)
- [apps/web/features/bir-compliance/api/use-bir-form-workspace.ts](<../../apps/web/features/bir-compliance/api/use-bir-form-workspace.ts>)
- [apps/web/features/bir-compliance/api/use-manual-bir-records.ts](<../../apps/web/features/bir-compliance/api/use-manual-bir-records.ts>)
- [packages/contracts/src/bir-filing.ts](<../../packages/contracts/src/bir-filing.ts>)
- [packages/contracts/src/bir-deadline-adjustments.ts](<../../packages/contracts/src/bir-deadline-adjustments.ts>)
- [apps/backend/src/app.module.ts](<../../apps/backend/src/app.module.ts>)
