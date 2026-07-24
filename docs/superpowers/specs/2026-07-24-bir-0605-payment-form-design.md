# BIR Form No. 0605 Payment Form Modal Design

## Objective

Create a complete BIR Form No. 0605 Payment Form modal at `/accounting/bir-forms`. The modal must present every printable field from the supplied `0605version1999_09.02.2022_copy.pdf` in the same top-to-bottom order as the form and overlay entered values precisely onto the fixed PDF in both the live preview and downloaded file.

The supplied PDF is a flattened, two-page, 612 x 936 point Microsoft Excel export with no AcroForm fields. Values therefore must be drawn onto page 1 by coordinate. Page 2 must remain unchanged.

## Scope

The modal includes every printable text, number, date, amount, and selection blank:

- Official-use fields: DLN, PSIC, and PSOC.
- Return details: Calendar or Fiscal, Year Ended Month, Year Ended Year, Quarter, Due Date, number of sheets attached, ATC, Return Period, Tax Type Code, and BCS No./Item No.
- Background information: TIN, RDO Code, taxpayer classification, line of business or occupation, taxpayer name, telephone number, registered address, and ZIP Code.
- Manner and type of payment: all voluntary-payment choices, all audit or delinquent-account choices, installment, installment number, partial payment, and full payment.
- Computation of tax: Basic Tax/Deposit/Advance Payment, Surcharge, Interest, Compromise, calculated Total Penalties, and calculated Total Amount Payable.
- Signatory fields: taxpayer or authorized representative printed name, title or position, and head-of-office printed name.
- Details of payment: Cash amount; Check bank/agency, number, date, and amount; Tax Debit Memo number, date, and amount; Others bank/agency or supporting detail, number, date, and amount; and Machine Validation/Revenue Official Receipt Details.

Physical receiving-office stamps and handwritten signature images are excluded. The corresponding printed-name and title fields remain included.

## Chosen Approach

Use a structured digital twin rather than a literal HTML copy of the compact gray PDF grid.

The left panel follows the PDF's sections, numbering, row order, and field relationships while keeping controls readable, accessible, and responsive. The right panel remains a sticky live PDF preview on desktop. On smaller screens, the form and preview stack vertically.

This approach preserves the one-to-one mental model requested by the user without making the web form as cramped as the paper original.

## Modal Layout

The left panel is arranged in this order:

1. Official Use
2. Return Details
3. Part I - Background Information
4. Part I - Manner and Type of Payment
5. Part II - Computation of Tax
6. Signatory Information
7. Part III - Details of Payment

Within each section, fields use the same row and column relationships as the PDF:

- Calendar/Fiscal sits beside the separate Month and Year controls.
- Quarter sits beside Due Date, number of sheets, and ATC.
- Return Period, Tax Type Code, and BCS No./Item No. follow on the next row.
- TIN, RDO, classification, and line of business share the first background row.
- Taxpayer name and registered address use full-width rows with telephone and ZIP fields aligned to their printed positions.
- Voluntary, audit/delinquent, and installment/payment coverage selections are presented as three visible groups, not simplified dropdowns.
- Part III displays all four payment rows at once rather than selecting a single row.
- The Machine Validation/Revenue Official Receipt Details control follows the four payment rows and maps to the large printed box at the bottom of page 1.

The modal header and footer stay fixed while its central content scrolls. The footer retains Download Blank PDF, Cancel, Save Draft, and Fill & Download PDF actions.

## Field Behavior

Year Ended uses two adjacent controls:

- Month: a January-through-December selector stored as a two-digit value from `01` through `12`.
- Year: a four-digit numeric input.

The two values are combined only for PDF rendering and record display.

Other behavior:

- Calendar and Fiscal are mutually exclusive.
- Quarter choices are mutually exclusive but may remain empty.
- Voluntary-payment and audit/delinquent-account choices are represented by their own checkboxes because the PDF prints them independently.
- Partial and Full are mutually exclusive.
- Amount fields accept non-negative decimal values and render with two decimal places.
- Total Penalties is the sum of Surcharge, Interest, and Compromise and cannot be edited directly.
- Total Amount Payable is Basic Tax plus Total Penalties and cannot be edited directly.
- Segmented PDF fields enforce their printed capacity: Month 2 digits, Year 4 digits, dates 8 digits, TIN 12 digits, RDO 3 digits, ZIP 4 digits, and number-of-sheets 2 digits.
- Text fields use explicit maximum lengths derived from their printed box widths.
- Empty optional fields render nothing.

## Data Model

Replace the current simplified selection model with a field model that maps directly to the PDF.

Key changes include:

- Replace `yearEnded` with `yearEndedMonth` and `yearEndedYear`.
- Replace the simplified manner/type dropdown state with explicit booleans for each printed checkbox.
- Replace the single selected payment-method row with separate values for every Part III row.
- Add omitted official-use and signatory fields.

The same form-state object drives the left-side controls, live preview, saved draft, records table summary, and downloaded PDF.

## PDF Rendering

Maintain a single coordinate map for the 612 x 936 point page. Each entry defines the PDF position, field capacity, and rendering strategy:

- Plain text for free-form boxes.
- Centered per-cell digits for segmented fields.
- Centered `X` marks for checkboxes.
- Right-aligned, two-decimal text for amount boxes.

The coordinate map is the sole source of positioning for live preview and download so the two outputs cannot drift apart.

The preview flow is:

1. Load and cache the original template once.
2. Debounce form-state changes briefly.
3. Copy the cached PDF bytes.
4. Draw all non-empty page 1 values through the coordinate map.
5. Preserve page 2 without modification.
6. Replace the preview URL and revoke the superseded object URL.

The download action uses the same renderer.

## Component Boundaries

- Page component: records table, modal open/edit/save state, and page-level actions.
- Form model module: field types, defaults, normalization, validation, totals, and record-summary helpers.
- PDF renderer module: template loading, coordinate map, drawing helpers, and filled-PDF generation.
- Modal component: ordered sections, accessible controls, preview state, inline errors, fullscreen preview, and footer actions.

These boundaries keep PDF coordinates testable without rendering the entire page and keep the form layout understandable without reading PDF-generation internals.

## Error Handling

- Show a visible preview error when the template cannot load or the overlay cannot be generated.
- Keep all entered values when preview or download generation fails.
- Disable Fill & Download PDF while a generation is running.
- Reject or prevent invalid segmented values at the control boundary.
- Display inline validation for an incomplete Month/Year pair and other malformed values.
- Never silently show a stale preview as though it represented the latest inputs.

## Accessibility and Responsive Behavior

- Every control has a unique label and stable accessible name.
- Checkbox groups use fieldset/legend semantics or an equivalent labelled grouping.
- Input errors are associated with their controls and announced.
- Keyboard focus remains inside the modal and visible.
- Desktop uses a form/preview split with a sticky preview.
- Narrow screens stack panels and use horizontal containment only for field rows that cannot be meaningfully collapsed.
- The modal footer remains reachable without covering the last form controls.

## Testing and Verification

Implementation follows test-driven development:

1. Add a failing browser test for separate Year Ended Month and Year controls.
2. Add failing coverage for every mapped printable field and section order.
3. Add failing interaction coverage for selection exclusivity, input normalization, calculated total, and live preview regeneration.
4. Implement the minimum code needed to pass each test.

Final verification includes:

- Type checking and linting for changed files.
- Relevant Playwright tests at the existing `http://localhost:3001` application.
- Page identity, non-blank rendering, framework-overlay, and console-error checks.
- Desktop and mobile modal screenshots.
- A fully populated sample PDF generated through the production renderer.
- High-resolution Poppler rendering of page 1 to PNG.
- Visual inspection of every text, digit, checkbox, date, and amount overlay against the supplied template.
- Confirmation that the generated PDF still contains two pages and page 2 remains unchanged.

The feature is complete only when all mapped values fit inside their intended printed boxes without clipping, overlap, or incorrect row placement.
