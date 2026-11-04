# Detailed review of the BIR forms in this system

Reviewed 3 November 2026 · Repository baseline `c676a6e5` · For team lead review before implementation

## Scope and result

This is the repository-specific assessment and implementation specification for **all 21 forms** found in the two requested folders. Each form has its own baseline review, current input-contract appendix and **Implementation contract v1** covering owner, source mode, mappings, required code changes, blockers, numerical examples and PDF acceptance requirements.

The scope is the forms in this system, not every form published by BIR. Related certificates and missing dependent forms are called out where they affect completeness; they are not claimed to be implemented here.

**Finding:** 2550Q has automatic base-data preparation, 2551Q has a conditional PT010 path, and 0605 can link to selected finalized tax reports. The other 18 forms have manual financial input paths. None should be described as having proven end-to-end unattended filing. No BIR-specific recurring generation worker was found. Available schemas do not prove a particular company has populated complete data.

The user confirmed **automatic saved drafts and downloadable PDFs for human review**. Start with [implementation-spec.md](implementation-spec.md), then [data-contracts.md](data-contracts.md) and the relevant form's Implementation contract v1. These new contracts take precedence over engineering choices left open in the earlier [baseline shared-design assessment](shared-design.md). This update changes documentation only.

For engineering allocation, see the [two developer assignment plan](developer-assignment.md): A owns 11 forms and B owns 10, with named foundation and FORM tickets. [Acceptance tests](acceptance-tests.md) and [21 calculation fixtures](calculation-fixtures.json) define expected results. The [template manifest](template-manifest.json) pins the 21 reviewed assets by SHA-256.

**Readiness:** engineering contracts are specified for the bounded draft/PDF scope. Production activation still requires the explicit [release gates](release-gates.md): actual source completeness, applicable rule/template approval and implemented test/output evidence. These notes do not certify every tax scenario or claim that missing payroll, withholding and tax workpapers already exist in the system.

## Form inventory and individual notes

| Form | Note | Frequency or trigger | Current assessment | Local PDF pages |
|---|---|---|---|---:|
| 0605 | [Payment Form](0605.md) | As needed | Conditional report-linked draft | 2 |
| 0619-E | [Monthly Remittance of Expanded Withholding Tax](0619-e.md) | Months 1 and 2 of each calendar quarter | Manual financial data; identity prefill | 1 |
| 0619-F | [Monthly Remittance of Final Withholding Tax](0619-f.md) | Months 1 and 2 of each calendar quarter | Manual financial data; split-return rule needs review | 1 |
| 1601-C | [Monthly Withholding Tax on Compensation](1601-c.md) | Monthly | Manual; payroll source not found | 2 |
| 1601-EQ | [Quarterly Expanded Withholding Tax Return](1601-eq.md) | Quarterly | Manual; EWT register and remittance history needed | 2 |
| 1601-FQ | [Quarterly Final Withholding Tax Return](1601-fq.md) | Quarterly | Manual; regular and treaty sources needed | 2 |
| 1604-C | [Annual Information Return of Compensation Withholding](1604-c.md) | Annual | Manual; payroll annual detail required | 1 |
| 1604-E | [Annual Information Return of Expanded Withholding](1604-e.md) | Annual | Manual; annual payee detail and additional return dependency | 2 |
| 1604-F | [Annual Information Return of Final Withholding](1604-f.md) | Annual | Manual; multiple tax streams and payee schedules required | 2 |
| 1700 | [Annual Individual Compensation Income Tax Return](1700.md) | Annual | Manual; individual and employer-certificate data needed | 2 |
| 1701 | [Annual Individual Business and Mixed Income Tax Return](1701.md) | Annual | Partial book-data potential; manual tax adjustments | 4 |
| 1701-MS | [Annual Individual Income Tax Return for Micro or Small Taxpayers](1701-ms.md) | Annual | Partial book-data potential; eligibility and naming correction needed | 2 |
| 1701A | [Annual Individual Business Income Return using OSD or 8 Percent](1701a.md) | Annual | Partial revenue-data potential; election and credits needed | 2 |
| 1701Q | [Quarterly Individual Income Tax Return](1701q.md) | First three taxable quarters | Partial book-data potential; cumulative tax source needed | 2 |
| 1702Q | [Quarterly Corporate Income Tax Return](1702q.md) | First three taxable quarters | Partial GL-data potential; tax regime and cumulative schedules needed | 3 |
| 1702-EX | [Annual Return for Exempt Non Individual Taxpayers](1702-ex.md) | Annual | Partial GL-data potential; exemption evidence is essential | 3 |
| 1702-RT | [Annual Corporate Return at Regular Income Tax Rate](1702-rt.md) | Annual | Partial GL-data potential; book-to-tax and carryforwards needed | 4 |
| 1702-MX | [Annual Corporate Return with Multiple Tax Regimes](1702-mx.md) | Annual | Partial aggregate data only; activity-level source redesign needed | 4 |
| 2000-DST | [Monthly Documentary Stamp Tax Declaration and Return](2000-dst.md) | Monthly | Manual; taxable instrument register not found | 2 |
| 2550Q | [Quarterly Value Added Tax Return](2550q.md) | Quarterly | Existing automatic base draft; full-return data remains partial | 2 |
| 2551Q | [Quarterly Percentage Tax Return](2551q.md) | Quarterly | Conditional automatic PT010 base draft; other categories manual | 2 |

## Priority findings for the team lead

1. **1701-MS naming and eligibility:** The catalog calls it “main and supplemental.” The actual form is for micro/small individuals and contains activity/regime restrictions. Correct the description and add eligibility checks when implementation is approved. See [1701-MS](1701-ms.md).
2. **0619-F split obligations:** Current arithmetic adds WMF10 and WMF20, but reviewed BIR guidance requires separate returns when both apply. Resolve the form/category identity and payment allocations first. See [0619-F](0619-f.md).
3. **0605 amount basis:** It reads the basic VAT/percentage-tax report liability, not necessarily the completed form's amount after credits and adjustments. Reconcile the intended payment amount before scheduling. See [0605](0605.md).
4. **2550Q coverage:** The automatic path does not populate the complete VAT return. Purchase eligibility/import classification, credits, carryforwards, capital goods and settlement adjustments still need evidence and adapters. The line-58/59 treatment question is documented for tax review, not declared a confirmed legal bug. See [2550Q](2550q.md).
5. **Annual dependencies outside the catalog:** 1604-E references 1606; 1604-F references 1602Q and 1603Q. 1604-C also needs employee-level support not represented by its cover-return model. They need external/imported evidence or explicit not-applicable decisions.
6. **PDF capacity:** Some payee schedules hold only three or four rows. Some adapters guard capacity; others slice fixed rows. Preserve all data through supported attachments/pagination or explicit errors before using production-volume sources.
7. **Scheduled output:** The backend form export is JSON; completed PDFs are built in the browser. A recurring draft worker and unattended PDF generation are separate implementation tasks.

## Suggested implementation order

1. **Foundation and existing paths:** Agree on applicability, review states, true template versions, source snapshots, remittance/credit evidence and scheduling idempotency. Address the documented 2550Q/2551Q/0605 limitations before treating these paths as complete.
2. **Expanded withholding:** Build one EWT event and remittance source; implement 0619-E, then 1601-EQ, then 1604-E and supporting certificates/alphalists.
3. **Compensation:** Integrate approved payroll results; implement 1601-C, then 1604-C and employee supporting records. Enable 1700 only with personal taxpayer authorization and complete employer evidence.
4. **Final withholding:** Build category/treaty-aware events; resolve 0619-F split returns, implement 1601-FQ, and integrate the additional streams required by 1604-F.
5. **Individual income tax:** Build tax-line mapping, annual elections and credit/carryforward sources; implement 1701Q, then the applicable annual form among 1701, 1701A and 1701-MS.
6. **Corporate income tax:** Add corporate rates/eligibility, book-to-tax adjustments and activity allocation; implement 1702Q then 1702-RT/EX/MX as applicable.
7. **DST:** Implement 2000-DST after the taxable-instrument and stamp/remittance sources are defined. It may be developed independently if the business has an urgent DST requirement.

This is dependency-based sequencing, not an effort estimate. The current request authorizes preparation of implementation-ready notes; it does not request application coding. Choose the first implementation ticket using the business's registered obligations and filing priorities.

## Evidence and verification limits

- Reviewed route/catalog/workspace/model/PDF source files for the 21 forms, backend prefill/generation/persistence/validation paths, relevant schema and payment/book/GL services, and shared filing-date logic.
- Extracted text and page counts from all 21 local PDFs; visually checked the 1701-MS cover to confirm its title and applicability wording. This was not a visual certification of every completed PDF export.
- Consulted selected official BIR references linked in individual notes to check material discrepancies and dependencies. This is not an exhaustive review of all later issuances, current filing-platform versions or tax rules. Period-specific legal verification remains an explicit implementation gate.
- Did not connect to production data, run the application, calculate a real taxpayer return or modify application code. No filled form or live end-to-end source reconciliation was tested.
- Documentation verification checks the 21-to-21 catalog/model/template/fixture coverage, note sections, two-developer assignment, local links, template hashes and numerical example arithmetic. Run `python docs/bir-forms-review/verify_specifications.py` from the repository root. Acceptance checks are requirements for future application implementation, not application tests claimed to have passed now.

## How to turn a note into an implementation ticket

Use the note's **Implementation contract v1** as the FORM ticket body and the preceding assessment as baseline context. Implement its declared scenario, explicit blockers and shared contracts, then execute its acceptance requirements. Record approved rule/template versions and actual test/visual evidence before production activation. The data-contracts workpaper path is the defined fallback for missing native sources; it does not permit invented values. Keep drafting, review, finalization, filing and payment distinct.
