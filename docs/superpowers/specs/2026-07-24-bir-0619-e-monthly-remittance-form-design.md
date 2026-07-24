# BIR Form No. 0619-E Monthly Remittance Form Design

## Objective

Add a complete BIR Form No. 0619-E (January 2018 revision) workflow to
`/accounting/bir-forms`, following the approved Form 0605 interaction and visual
standard. Every printable field in the supplied flattened one-page PDF must be
available in the modal, prefilled for immediate testing, and rendered inside its
printed box in the live preview and downloaded PDF.

## Modal and Data Flow

The form editor uses the existing 40% form / 60% PDF preview split at desktop
widths and never exceeds two input columns per row. Fields follow the PDF from
top to bottom:

1. Return details (month, due date, amended status, taxes withheld, ATC, tax type)
2. Part I - Background Information
3. Part II - Tax Remittance
4. Signatory Information
5. Part III - Details of Payment

One `Bir0619EFormData` object drives the controls, live preview, saved draft,
record summary, and filled download. All printable controls receive meaningful
test defaults. Yes/no pairs and withholding-agent category are mutually
exclusive. Derived values are calculated from editable remittance amounts:

- Net Remittance = Amount of Remittance - Previously Remitted Amount
- Total Penalties = Surcharge + Interest + Compromise
- Total Amount of Remittance = Net Remittance + Total Penalties

## PDF Rendering

The supplied template is a flattened 612 x 792 point PDF. A dedicated renderer
uses measured field boundaries and a single coordinate map for both preview and
download:

- segmented dates, TIN, RDO, ZIP, and payment-row cells render one centered
  character per printed cell;
- checkbox values render centered `X` marks;
- free text is fitted within its box and bottom-aligned consistently;
- monetary values are right-aligned with two decimal places;
- template decimal-marker bullets are masked before amounts are drawn.

The renderer modifies only the existing page and preserves all original form
content outside masked marker glyphs.

## Integration

The BIR Forms page keeps the existing 0605 workflow unchanged and adds:

- a `Create BIR Form 0619-E` action;
- a separate 0619-E records card with Open Form support;
- independent form, preview, save, and download state for 0619-E.

The source PDF is copied to `apps/web/public/bir-forms/` so browser preview and
downloads use the exact supplied template.

## Verification

Playwright coverage must prove:

- the 0619-E modal opens from its dedicated action;
- all printable controls are present and prefilled;
- the desktop split stays at approximately 40/60 and field grids use at most
  two columns;
- mutually exclusive choices behave correctly;
- derived totals update;
- downloaded PDFs contain all expected values;
- segmented characters are centered within measured cells;
- amount overlays sit inside their boxes and template marker bullets are gone;
- the live preview changes after editing a field.

Final verification includes the focused Playwright suite, TypeScript, ESLint,
Prettier, high-resolution Poppler rendering, visual inspection, and an in-app
browser interaction with console checks.
