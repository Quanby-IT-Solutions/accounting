# Decisions, release gates and confirmed limits

Version 1 · 3 November 2026

[Implementation specification](implementation-spec.md) · [Developer assignment](developer-assignment.md)

## Decisions already made

- User-approved output: saved drafts and downloadable PDFs for human review.
- All 21 forms receive an adapter and explicit completeness checks. Native sources are used where verified; missing sources use typed approved workpapers/imports.
- No automatic filing, payment, signature or declaration consent. No inferred zero activity.
- Daily candidate scan at 02:00 Asia/Manila; per-entity/form opt-in, source-close requirements and bounded backfill.
- Exact decimal arithmetic, versioned rules/templates, immutable snapshots, optimistic edit checks and durable worker leases.
- Private taxpayer artifacts and authenticated downloads. Sharing these planning notes does not make tax records public.
- Overflow never truncates rows. Unsupported layouts produce a blocked, clearly labeled review package with complete support.
- A owns 11 forms and orchestration/remittances/withholding/payroll; B owns 10 forms and profiles/credits/income/DST/shared PDF infrastructure.

These decisions allow engineering to begin. The following gates control production applicability; they are not undocumented tasks for a developer to guess.

## Required external evidence before activation

| Gate | Owner providing evidence | Required recorded answer | Fail-closed behavior |
|---|---|---|---|
| G01: actual company obligations | Company preparer + tax reviewer | Entity identity/authorization, registered forms, scope, filing start, year-end, income/deduction elections | PROFILE_MISSING / FORM_NOT_REGISTERED |
| G02: form and scenario rules | Tax reviewer; form developer records tests | Applicable official issuances and effective dates, approved ATCs/rates/bases, eligibility and calculation examples | RULE_UNAPPROVED; no production schedule |
| G03: source availability/completeness | Company data owner; A/B adapter owner | Native source reconciliation or approved packet, all expected documents/payees/employees, explicit nil/N/A decisions | SOURCE_NOT_CLOSED / SOURCE_MISSING |
| G04: payment/credit authenticity | Finance preparer + reviewer | Principal/penalty split, proof, allowable uses, prior claims and remaining balances | CREDIT_OVERALLOCATED / unverified allocation blocker |
| G05: return version/layout | Tax reviewer + form developer | Template/platform version valid for period, all required schedules and continuation formats, rendered output approval | TEMPLATE_UNAPPROVED / PDF_CAPACITY_EXCEEDED |
| G06: annual external dependencies | Tax reviewer + A | Complete 1606/1602Q/1603Q evidence or explicit non-applicability; alphalist/certificate support decision | Missing dependency blocker; cover-only output is not filing-ready |
| G07: corporate relief/loss/MCIT and personal special cases | Tax reviewer + B | Entity-specific rate/exemption, activity allocation, allowed NOLCO/MCIT utilization/expiry, treaty/foreign tax/installment election rules | Unsupported branch blocked; base fixture does not authorize the scenario |
| G08: operational activation | Team lead + company administrator | Application acceptance evidence, monitoring owner, first supported period and rollback switch | Settings remain disabled |

No production database, actual taxpayer record, external payroll integration or electronic filing platform was tested during this documentation work. None of G01–G08 is claimed approved solely by these notes. “Implementation-ready” here means the engineering contracts, task ownership and acceptance criteria are explicit for the bounded draft/PDF product; it does not mean every tax scenario is legally certified or every needed source exists today.

## Material discrepancies and fixed implementation direction

**0619-F:** Keep separate WB and WF obligations and PDFs. The reviewed official circular provides category routing and requires separate forms when both apply. The remaining task is entity/period rule confirmation and tests, not choosing whether to combine them. [BIR RMC 73-2018](https://bir-cdn.bir.gov.ph/local/pdf/RMC%2073-2018.pdf).

**1701-MS:** Correct the title, enforce the activity/regime restriction, and support up to two overpayment choices with amounts. Select the tax table by filing period. The official form supports these requirements; profile eligibility and later issuance checks remain scenario approvals. [BIR RMC 34-2025, Annex A](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2034-2025%20Annex%20A.pdf).

**2550Q settlement field:** Keep nonzero `settledUnpaidInputVat` blocked until the tax reviewer records the approved treatment and a numerical regression case. The current local code follows a printed addition in the deductions area; do not silently reverse the sign based on the field name. [BIR 2550Q April 2024 form](https://bir-cdn.bir.gov.ph/BIR/pdf/2550Q%20%20April%202024%20ENCS_Final.pdf).

**0605:** Use approved remaining obligation principal and penalties rather than the raw VAT/PT report's basic liability. It remains a proposal until payment evidence is recorded.

**1702-MX:** Introduce activity-level sources/calculation, retain compatible printed regime aggregates, and block unrepresentable mixed-rate layouts pending approved continuation support. Three regime columns alone are not a complete activity model.

## How a gate is closed

Record `{gateId, company/entity scope, form/scenario, validPeriod, decision, evidenceIds, officialReferenceUrls, reviewerId, approvedAt, rule/templateVersion, fixtureIds}`. These are release records in the proposed rule/profile/template infrastructure, not a checkbox added to Markdown. A replacement decision creates a version and invalidates affected unfiled drafts. It never rewrites historical approved outputs.

The team lead can prioritize one registered form scenario at a time. A complete implementation of a form includes explicit behavior for unsupported scenarios and a working review path; broader statutory coverage is added only with new approved rules, sources and tests.
