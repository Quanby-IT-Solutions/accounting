# Acceptance tests and implementation evidence

Version 1 · 3 November 2026

[Implementation specification](implementation-spec.md) · [Machine-readable calculation examples](calculation-fixtures.json) · [Release gates](release-gates.md)

## What has and has not been tested

The accompanying validator checks document coverage, local references, assignment coverage, fixture arithmetic and template hashes. It does **not** execute the future adapters, certify a tax rule or visually approve generated PDFs. The numerical examples are reproducible engineering fixtures under explicit assumptions. Tax reviewer approval is still required for each production scenario. Do not report these examples as passing application integration tests.

Each form owner must convert the fixtures into tests against the actual shared calculator and backend adapter. Expand each case to full typed model input using explicit verified-zero/not-applicable coverage for inactive branches; no invisible default values. Retain the source packet, profile/rule IDs and expected printed values in the test. The JSON includes logical inputs and calculation steps; the individual form contract supplies their model-field mapping.

## Common acceptance cases

| ID | Arrange and action | Required result |
|---|---|---|
| C01 | Valid registered entity, closed period, approved scenario/packet; generate through API and scheduler | Same source mapping/calculation, saved generated revision, eventually downloadable draft PDF; no filing/payment action |
| C02 | Omit a required source; repeat with an approved nil close | Missing source blocks with a field/source code; nil produces an explicit zero return if applicable |
| C03 | Submit another tenant's source, packet, revision or artifact ID; use a restricted branch actor | Denied without leaked taxpayer fields; service and worker enforce scope, not only page navigation |
| C04 | Send 20 concurrent identical generation requests and overlap two worker leases | One obligation/revision per unique input; losing requests reuse result; expired lease cannot finalize another worker's job |
| C05 | Preview, then change a posted source or draft; generate/edit with old hash/version | 409 source/version conflict; no lost edits, mixed snapshots or overwritten manual override |
| C06 | Change sources after review/finalization/submission | Existing approved data/PDF unchanged; stale dependency notice and explicit proposed amendment |
| C07 | Include invoice, payment, book row and GL entry for one economic event; include a supported reversal | One canonical event, explicit reversal trace and no double-counted revenue/tax |
| C08 | Concurrently allocate one credit/remittance to incompatible obligations | Net consumption cannot exceed available; same-year cumulative references do not consume the same claim again |
| C09 | Include source at period start, last instant of period, and next day Manila midnight | First two included, next day excluded; DST/timezone conversion does not shift local dates |
| C10 | Exercise 0619 month three, income-tax Q4, pre-registration periods and corporate fiscal dates | Unsupported candidates blocked/skipped; correct period boundaries and no spurious forms |
| C11 | Test amounts .49/.50/.51 on whole-peso forms and .004/.005 tax rounding on cent forms; invalid numbers | Approved half-up line policy, exact displayed totals, invalid/overflow values rejected; no NaN or zero fallback |
| C12 | For every array/tuple, use exact capacity and capacity+1; use long names/addresses | No lost rows/text; complete supported output or named capacity/overflow blocker with preserved review support |
| C13 | Stop worker after snapshot commit, after upload and before completion; simulate transient storage failure | Recover using same immutable input; one valid final artifact; ready response only after checksum metadata exists |
| C14 | Change template bytes/rules/profile after an earlier draft; download old artifact | Old version still reproducible/auditable; new version needs explicit new snapshot; unapproved template/rules cannot activate |
| C15 | Try to save finalized status, computed totals, declaration consent or bank stamps directly through legacy endpoints | Server rejects bypasses; only authorized workflow/evidence actions can set protected fields |
| C16 | Reopen prior quarter/replace certificate/void an unfiled proposal; inspect downstream annual/payment records | Staleness propagates by dependency, reservations release appropriately, committed filed claims remain until lawful replacement workflow |

Use real database transactions for C03–C08/C13/C16. An in-memory fake cannot demonstrate SQL uniqueness, leases or allocation safety. Test the scheduler with an injected clock; do not wait real months. Test source readers against representative posted books/AP/GL records and approved packet fixtures, not only mapper mocks.

## Calculation and reconciliation suite

The 21 cases in calculation-fixtures.json provide at least one numerical scenario per catalog form, including two distinct outputs for 0619-F. All rates/eligibility are explicit fixture assumptions. Corporate rates, treaty rates and deduction eligibility must never be inferred merely because a fixture contains that number.

Additional required cases per relevant form:

- Positive, verified nil, overpayment, amendment, reversal and missing evidence.
- Each supported calculation branch (e.g. graduated/8%, itemized/OSD, regular/MCIT, treaty/non-treaty), including threshold boundaries. Unsupported branches must return `UNSUPPORTED_TAX_TREATMENT` or `RULE_UNAPPROVED`.
- Whole-peso graduated-table boundaries at 250,000, 400,000, 800,000, 2,000,000 and 8,000,000, plus/minus one peso, under the approved table version. Historical tables use separate versioned fixtures.
- Aggregation rounding: two source taxes rounded individually may differ from tax recomputed on their combined base. Preserve actual withholding, split rows or block unrepresentable output; never rewrite history to make it fit.
- Native source total → classified source packet → form line → calculation result → printed field. Preserve raw cents, rounded display values and explanations for adjustments.
- Cumulative returns: current-quarter revenue stays separate from prior cumulative taxable income; carried credit references are not new consumptive claims.

## PDF and UI acceptance

Render completed example PDFs with the same server renderer used by the worker. Compare page count, template SHA-256, required printed values and the field manifest to saved model/calculation output. Visually inspect every page at readable resolution; include long values, row limits, negative amounts where permitted, checkbox choices and both taxpayer/spouse columns. Byte equality is not the only PDF test: creation metadata may vary, so compare semantic manifests and a normalized visual result too.

The UI must show source origin, readiness blockers, review status, PDF state and last generation time. The user can open source evidence, correct/import a workpaper, approve completeness, generate/refresh and download the exact revision reviewed. A failed PDF job offers retry; a stale approved draft offers an amendment action. No success toast may claim “filed” or “paid.”

Draft PDFs have a clear review label/watermark without obscuring required fields. Supporting employee/payee pages remain private. If the form is incomplete for filing, show that status before download and on the review package. Browser and worker renderers must produce the same monetary values and selected options.

## Evidence to attach to each completed ticket

1. Supported scenario/rule/template IDs, exact commit and migration identifiers.
2. Source packet and expected-output fixtures with synthetic or appropriately de-identified records.
3. Calculator, adapter, authorization/concurrency and PDF test results relevant to the change.
4. Reconciliation report and reviewed rendered pages; capacity/overflow demonstration.
5. Remaining unsupported scenarios and their visible blocker codes.
6. Peer developer review and tax reviewer approval for production scope; team lead/company activation decision.

The current documentation change needs documentation checks only. Application test evidence is a deliverable of implementation, not a prerequisite to honestly completing this specification.
