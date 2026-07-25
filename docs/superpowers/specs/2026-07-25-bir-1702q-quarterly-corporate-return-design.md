# BIR Form No. 1702Q Quarterly Corporate Income Tax Return Design

## Objective

Add the January 2018 ENCS BIR Form No. 1702Q workflow to
`/accounting/bir-forms` using the approved BIR modal standard. Every printable
entry on pages 1 and 2 of the supplied three-page flattened PDF is editable or
calculated, prefilled for immediate testing, and drawn inside the corresponding
printed box in the live preview and downloaded PDF. Page 3 remains the official
ATC and filing-instruction reference page.

## Modal and Data Flow

The editor uses the established 40% form / 60% PDF preview desktop split and no
more than two controls per input row. Sections follow the printed return:

1. Return details
2. Part I - Background information
3. Part II - Total tax payable
4. Declaration and signatories
5. Part III - Details of payment
6. Part IV Schedule 1 - Exempt and special-rate income
7. Part IV Schedule 2 - Regular/normal-rate income
8. Part IV Schedule 3 - Minimum Corporate Income Tax
9. Part IV Schedule 4 - Tax credits and payments

One `Bir1702QFormData` object drives the controls, calculations, preview, saved
records, seed records, and filled download. Exclusive printed choices use one
selected value. All identity, election, amount, representative, payment, and
receipt fields have meaningful defaults.

## Calculations

The model reproduces the printed schedules:

- Schedule 1 independently calculates exempt and special-rate gross income,
  deductions, taxable income to date, income tax, other-agency share, and net
  income tax due.
- Schedule 2 calculates regular taxable income, normal income tax, compares it
  with Schedule 3 MCIT, and uses the greater amount.
- Schedule 3 totals regular-rate gross income for the first three quarters and
  applies the printed 2% MCIT rate.
- Schedule 4 totals prior-year credits, quarterly payments, MCIT payments,
  withholding credits, amended-return payments, and two described other
  credits.
- Part II deducts unexpired prior-year MCIT from regular tax due, adds
  special-rate tax, subtracts total credits, adds surcharge, interest, and
  compromise, and produces the total amount payable or overpayment.

All printed amounts are rounded to whole pesos.

## PDF Rendering

The supplied template has three 612 x 936 point pages, no AcroForm, and no
JavaScript. A dedicated `pdf-lib` renderer draws on measured rectangles:

- TIN, year, ZIP, RDO, dates, and attachment counts use centered characters in
  their printed cells.
- Calendar/fiscal, quarter, amended-return, deduction, and treaty choices
  receive centered `X` marks.
- Registered identity, treaty basis, signatories, and payment details are
  fitted and bottom-aligned inside the printed fields.
- Schedule and Part II amounts are right-aligned in the printed amount columns.
- Page 3 is copied unchanged as the official ATC/reference page.

The populated template pages are copied into a clean static PDF with no
interactive form tree. The same renderer produces the debounced live preview
and final download.

## Integration and Persistence

The BIR Forms page adds a dedicated create action, record card, edit/save flow,
preview state, and download action for 1702Q. Two complete records are seeded
through the existing `bir_form_records` table. The generic table already stores
the form payload, version, taxpayer identity, period, template path, output
path, and status, so no schema migration is required.

## Verification

Focused Playwright coverage proves modal identity, printed section order,
prefilled controls, 40/60 layout, two-column maximum, exclusive choices,
literal quarterly calculations, live preview regeneration, static three-page
download, and two persisted seed records. Final QA includes TypeScript,
formatting, targeted linting, PDF structural inspection, high-resolution
rendering, and an in-app Chrome interaction with console checks.
