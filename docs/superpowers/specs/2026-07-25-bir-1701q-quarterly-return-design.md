# BIR Form No. 1701Q Quarterly Income Tax Return Design

## Objective

Add the January 2018 ENCS BIR Form No. 1701Q workflow to
`/accounting/bir-forms` using the approved BIR modal standard. Every printable
field in the supplied two-page flattened PDF is editable or calculated,
prefilled for immediate testing, and rendered inside its printed box in the
live preview and downloaded PDF.

## Modal and Data Flow

The editor uses the established 40% form / 60% PDF preview desktop split and no
more than two controls per input row. Sections follow the printed form:

1. Return details and taxpayer/filer background
2. Spouse background information
3. Total tax payable
4. Details of payment
5. Graduated income-tax computation
6. Eight-percent income-tax computation
7. Tax credits/payments and penalties

One `Bir1701QFormData` object drives the controls, calculations, preview, saved
records, seed records, and filled download. Exclusive printed choices use one
selected value. All text, date, amount, and payment fields have meaningful test
defaults.

## Calculations

Taxpayer and spouse calculations are independent and roll into the aggregate
amount:

- Graduated computation uses sales less cost of sales, the selected itemized or
  optional-standard deduction, prior-quarter taxable income, non-operating
  income, and GPP income.
- Graduated tax uses the printed 2018-2022 or 2023-onward tax table based on the
  filing year.
- Eight-percent computation uses current-quarter income, prior-quarter
  cumulative income, and the printed allowable reduction.
- Credits total items 55-61.
- Penalties total surcharge, interest, and compromise.
- Total payable equals tax due less credits plus penalties.
- Aggregate payable is the taxpayer plus spouse total.

## PDF Rendering

The supplied template has no interactive fields. A dedicated `pdf-lib`
renderer draws on measured rectangles:

- TIN, year, dates, ZIP, RDO, and attachment counts use centered characters in
  the printed cells.
- Choice boxes receive centered `X` marks.
- Free text is fitted and bottom-aligned inside the printed line.
- Amounts are right-aligned within the taxpayer and spouse columns.
- The populated pages are copied into a clean static PDF with no AcroForm or
  JavaScript.

The same renderer produces both the debounced live preview and final download.

## Integration and Persistence

The BIR Forms page adds a dedicated create action, record card, edit/save flow,
preview state, and download action for 1701Q. Two complete records are seeded
through the existing `bir_form_records` table, so no schema migration is
required.

## Verification

Focused Playwright coverage proves modal identity, printed section order,
prefilled controls, 40/60 layout, two-column maximum, exclusive choices,
quarterly calculations, live preview regeneration, static two-page download,
and seed records. Final QA includes TypeScript, formatting, PDF structural
inspection, high-resolution rendering, and an in-app browser interaction with
console checks.
