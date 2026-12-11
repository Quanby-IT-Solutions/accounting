# Invoice tax review (INV-9)

The editor's tax section (`InvoiceTaxReviewSection`,
`lib/features/invoices/presentation/widgets/invoice_tax_section.dart`) lets the
user review and set VAT, discounts and withholding before Create & Post. The
server prices everything; the phone works out no amount (P05).

## What the user can set

- **Tax treatment per line (AC1):** only the treatments the seller's VAT
  registration allows. A non-VAT seller gets zero-rate Non-VAT, VAT-exempt and
  out-of-scope treatments; any other seller gets every active one. Leaving it
  on "Item's tax setting" lets the item's saved tax code decide. A new line
  defaults to its item's tax code when that treatment is allowed.
- **Price includes VAT:** a switch per line, shown only for VAT sellers.
  Non-VAT sellers keep it on; at a 0% rate this changes no amount.
- **Discount per line.**
- **CWT (AC3):** one recorded amount for the invoice, with its own errors and
  the help "Withheld by the buyer. It lowers the amount to collect; sales and
  VAT stay the same."

## What the server shows (AC2)

Each line shows the treatment and amounts the preview returns. Totals, VAT
and the amount to collect are the server's figures.

## Stale totals (AC4)

While an answer for the current entries is on its way, the totals on screen
are labelled as an estimate (they are the server's answer to earlier
entries). Create & Post stays off until the preview is ready for the current
entries.

## Where the treatments come from

A separate `GET /workspace-data/products-services` (field `taxOptions`) loads
them: one extra request, sent when the first item is added (opening the editor
sends nothing). If it fails, the section says so, offers Retry, and
lines use their item's tax setting.

## Request body

Each line sends `taxConfigId` and `discountAmount` when set, and
`vatInclusive`; the invoice sends `withholdingTax` when entered. The
`linePreviewFields` list is unchanged. A line with none of these sends the
INV-6 body unchanged.

## Tests

- `test/invoice_tax_review_test.dart` (new): FND-5 VAT, exempt, zero-rated,
  non-VAT, mixed, discount and CWT fixtures, the options by seller type, the
  stale label and the request body.
- `apps/backend/test/invoice-tax-review.e2e-spec.ts` (new, not run here):
  covers AC5, a caller without invoice write access gets 403 and an audit row.

## Write register

No new write. See [`write-operations.md`](write-operations.md).
