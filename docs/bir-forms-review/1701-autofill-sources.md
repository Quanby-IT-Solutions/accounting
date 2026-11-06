# Form 1701 source review

Form 1701 uses the existing BIR prefill endpoint. It reads a company-scoped,
repeatable-read snapshot without creating accounting or tax transactions. New
returns request the selected full calendar year. Saved returns retain their
original source snapshot and manual changes.

## Field and source coverage

| Form fields                                                                          | Source checked                                                     | Automatic behavior                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Filing year                                                                          | Selected return year                                               | Uses the selected year; the January 2018 template supports 2018 onwards.                                                                                                                                                         |
| Taxpayer TIN and branch, RDO                                                         | Saved company registration                                         | Copies valid registration values; preserves leading zeroes and the branch code.                                                                                                                                                  |
| Taxpayer name, registered address, ZIP, email, telephone                             | Saved company registration                                         | Copies valid values, preserving complete text. Personal name order and phone accuracy remain subject to review.                                                                                                                  |
| Part IX, net income per books                                                        | Posted company GL journals, including reversal entries             | Copies annual income less contra revenue and expenses after checking all journal balances and company account mappings. Rounds the final exact-cent total once to whole pesos.                                                   |
| Schedule 3 sales, returns, cost of sales, other income                               | Company invoices, receipts and annual account totals               | Shows available evidence for review. Tax-line mappings and accounting method must be established before copying tax schedule amounts. Collections settle receivables and are not added again to book revenue.                    |
| Ordinary and special deductions, NOLCO, reconciliation adjustments                   | Company account totals and supporting tax records                  | Requires reviewed tax classifications, legal eligibility, loss schedules and supporting documents. Book expense classification alone does not establish deductibility.                                                           |
| Taxpayer category, ATC, annual rate election and deduction method                    | Company registration and same-year income-tax returns              | Requires verified filing-year facts. Non-VAT registration, default company size and a prior-year election are not substitutes.                                                                                                   |
| Date of birth, citizenship, civil status, personal name parts, spouse facts          | Taxpayer-specific supporting records                               | Remains blank when those facts have not been established. Login-user personal details and TIN issuance date are not taxpayer evidence.                                                                                           |
| Employer details, compensation, non-taxable compensation, compensation tax withheld  | Verified taxpayer/spouse Form 2316 and payroll evidence            | Requires an attributable, year-specific source. Multiple certificates require reconciliation of previous-employer amounts to avoid duplicate credits.                                                                            |
| First three quarter income-tax payments                                              | Same-year 1701Q returns and attributable payment evidence          | Reviews return/payment candidates. Calculated tax due and customer receipts are not automatically treated as payments.                                                                                                           |
| First three/fourth-quarter creditable tax withheld                                   | Received Form 2307 certificates                                    | Requires matching payee, year/quarter, income-tax ATC and evidence of claim. Invoice withholding amounts alone do not establish a credit. Vendor withholding remittances and VAT/percentage-tax credits have different purposes. |
| Prior-year excess credit                                                             | Prior annual return and carryover evidence                         | Requires the original carryover election and proof the amount remains available. A prior return's total credit is not copied wholesale.                                                                                          |
| Previously filed payment, foreign/special/other credits and tax relief               | Supporting filed returns, payment proof and entitlement records    | Requires explicit evidence and reconciliation. Draft returns, quarterly sales-tax reports and unowned treasury transactions do not establish these facts.                                                                        |
| Signatory, attachments, installment choice, penalties and payment instrument details | Confirmed signer, actual attachment set, liability/payment records | Requires explicit review. The login name, source record count and a receipt for a customer payment are not substituted.                                                                                                          |
| Calculated totals                                                                    | Confirmed form inputs                                              | Recalculates compensation, business schedules, deductions, credits, tax, reconciliation and payable totals. An incomplete preview is marked as an unconfirmed draft.                                                             |

The source review records checked sources, counts and reasons for unresolved
facts. Missing records do not establish zero income, zero credits or a nil return.
The source hash identifies the annual ledger inputs; it is not a filing or payment
verification signature.

## Preservation and PDF checks

- An in-flight source request cannot overwrite a manually changed or deliberately
  cleared field. Year changes invalidate the old request. Short-period returns
  do not receive full-year financial amounts.
- Changing the primary taxpayer TIN detaches automatic book income. Saves reject
  another taxpayer's TIN or a source snapshot from a different company or year.
- Source reviews are optional on older saved drafts. Opening a saved return does
  not silently refresh its facts.
- Blank employer TINs remain blank. Legacy three-digit branch codes are expanded
  to five digits on the left of the branch, preserving the base TIN.
- The taxpayer and spouse telephone grids use their actual printed capacities.
  An explicit Philippine international prefix can be converted to its equivalent
  domestic form when necessary; subscriber digits are never removed.
- Text that cannot fit produces a review error instead of silent truncation.
  Shared description rows preserve distinct taxpayer and spouse descriptions.
- Only applicable business schedules are printed. Switching elections retains
  draft inputs for correction while preventing inactive schedules from appearing
  on the PDF. Blank financial inputs remain distinct from an explicitly entered
  zero; book income alone does not confirm the tax reconciliation.

## Official references

- [Form 1701, January 2018, including instructions and schedules](https://bir-cdn.bir.gov.ph/local/pdf/1701%20Jan%202018%20final%20with%20rates.pdf)
- [Revenue Regulations No. 8-2018, annual elections and mixed-income rules](https://bir-cdn.bir.gov.ph/local/pdf/RR%20No.%208-2018.pdf)

Form selection and filing-year-specific simplified filing options still require
review; the application does not infer their eligibility from a default company
classification.
