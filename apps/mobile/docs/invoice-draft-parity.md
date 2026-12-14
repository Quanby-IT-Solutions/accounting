# Draft parity with the web (INV-16 to INV-19)

Owner decision (2026-12-14): the phone edits and posts every draft the web
can, with the web's rules. Nothing here exists only on the phone.

## INV-16: edit and post every draft

- **Eligible drafts** (`draftEditBlock`): see `invoice-draft-edit.md`. The
  editor is the create editor; every section is reused.
- **Facts kept on save.** The update body carries everything loaded: sale
  type, due date, terms, invoice type, withholding and its split, each line's
  tax code, discount, VAT-inclusive flag and benefit exclusion (`carry`), and
  the record's terminal, business style, buyer email, send-on-post flag and
  cardholder signature. A free-text line (no catalog item) stays free text.
- **Statutory benefit.** As on the web: when not in recorded mode the body
  always names `statutoryBenefitVerification` (the verification or `null`),
  the beneficiary pair (or `null`), and `oscaPwdIdNo: ""` when the record had
  one. A saved verification is loaded into the benefit form.
- **Recorded benefit.** A draft whose SC/PWD discount was recorded (a
  verification, OSCA/PWD number or breakdown) opens locked, like the web:
  buyer, lines, tax and benefit can't change, no preview is asked, and a
  save sends the saved date, discount and beneficiary with no verification
  key (the server keeps the recorded benefit; it refuses on another day).
  "Reverify / Recalculate benefits" or "Review without statutory benefits"
  unlocks it and
  restores each line's original tax code and discount from the proof
  (`statutoryDiscountBreakdown`, matched by line number, tax type and rate).
  Review without needs the ordinary-inputs confirmation and sends
  `statutoryBenefitClearConfirmed: true`.
- **Post from the detail.** A draft's detail offers **Post invoice** exactly
  when the web's `canPost` holds (`canPostDraft`): a draft with no paper
  serial whose review finds nothing missing (`incompleteDraftFields`, the
  web's list: seller, issuing branch, customer, invoice date, line items,
  item description, positive quantity, unit price, tax treatment), or a
  historical draft with confirmed original-invoice evidence; and
  `invoice.post.write`. Otherwise the detail lists what is missing. Post is
  confirmed, saved as an `operation_record` (`invoice.post`, `{id}`, not
  replay-safe) and sent with its UUID as `Idempotency-Key`; a lost answer
  shows Outcome unknown and Try again resends the same key and payload.
- **Register filters.** The status filter adds the web's **Incomplete
  drafts** (asks for `status=draft`, keeps rows the review flags) and
  **Submitted** (asks for `status=posted`, keeps rows with
  `paymentStatus: unpaid`). Rows are narrowed on the phone as the web
  narrows them; up to three extra pages are read so a first screen is not
  empty. The cache key names the filter.

## INV-17: the invoice type

The Sale section shows **Invoice type** (Sales Invoice, Service Invoice,
Commercial Invoice, with the web's help text). The types offered follow the
company's issuing scope from `/workspace-data/products-services`
(`goods_only`: sales and commercial; `services_only`: service;
`goods_and_services`: all), read only when the type sheet or item picker
opens. A service invoice picks services and fees; the others products and
fees. Changing the type turns lines the new type doesn't take into free-text
lines with the same description and price. A numbered draft or a recorded
benefit keeps its type. The server refuses a type outside the scope.

## INV-18: withholding by tax class

When the invoice has a withholding tax and its priced lines span two or more
tax classes (VATable, VAT-exempt, zero-rated) of a VAT seller, the Tax
section shows **Withholding by tax class**, one field per class. The rules
are the web's `resolveInvoiceWithholdingAllocation`, in exact cents: each
amount within its class's sales net of VAT and discounts, and the amounts
adding up to the withholding. Left blank, nothing is sent; on an edited
draft a blank split clears the saved one (`null`).

## INV-19: edit a historical record

See `historical-records.md`.

## Tests

`test/inv16_draft_full_edit_test.dart`, `test/inv17_document_type_test.dart`,
`test/inv18_withholding_allocation_test.dart`,
`test/inv19_historical_edit_test.dart`.
