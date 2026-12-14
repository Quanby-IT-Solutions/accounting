# Draft parity with the web (INV-16 to INV-20)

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

## INV-20: group (shared-bill) discount

The web's **Shared-bill statutory discount** (RMC 38-2012) is in the editor,
after the statutory benefit, shown as on the web: when a line is a food item
(the catalog's `isFood`), or while a saved group needs its date review.

- **Form.** Computation (By number of persons, Exclusive items / most
  expensive meal, Separate invoice per beneficiary), Head count, and per
  beneficiary Category (Senior Citizen, PWD, NAAC, Solo Parent, MOV awardee,
  MOV dependent), Name, ID no., Signature and Exclusive share, with Remove
  beneficiary and Add beneficiary. Words and help text are the web's
  (`invoice_group_discount.dart`, `invoice_group_discount_section.dart`).
- **Payload.** The web's: `groupHeadCount`, `groupDiscountMode` and
  `groupBeneficiaries` only with a food line and at least one complete row
  (category, name, ID); unfinished rows left out; `exclusiveShare` only in
  exclusive-items mode, as the JSON number the contract takes
  (`z.number()`, the web's `Number(text)`). While the group is ready, no
  single-beneficiary verification is sent. The remarks
  (`groupDiscountRemarks`, ported word for word) are added to the notes on
  their own line unless already there.
- **Opening a saved group.** `editorDraftBlock` lets it open (the INV-16
  `draftEditBlock` still names `groupDiscount`, kept for its tests). The form
  loads as the web's `buildFormFromInvoice` (head count, mode, each
  allocation's category, name, ID, signature and saved share). A saved line
  has no food flag, so the editor reads the catalog; until it has, nothing
  is previewed or saved ("Loading the item list…", with Try again if it
  failed). Knowing the food lines leaves the draft unchanged (not dirty).
  Without a food line the group is cleared, as the web clears it.
- **Refusals (the web's words).** An unfinished row; a group and one
  verified beneficiary together; a group prepared for another Manila day
  until **Reverify group discount for today** (offered once the server
  priced the current entries) — the body then carries
  `groupDiscountReviewedForDate`, and any change to the buyer, group, lines
  or CWT asks again. The server's allocation refusals (filed under the
  benefit fields) show in the group section.
- **Figures.** The server allocates and prices the group in the totals
  preview; the phone shows the remarks and the preview's statutory discount,
  digit for digit. Difference from the web: the web also shows "Amount due
  for the qualified shares" from its own client calculation; the preview
  does not return that figure, so the phone leaves it out rather than
  compute money (P05).
- **New invoices** take a group the same way once a food item is picked.

## Tests

`test/inv16_draft_full_edit_test.dart`, `test/inv17_document_type_test.dart`,
`test/inv18_withholding_allocation_test.dart`,
`test/inv19_historical_edit_test.dart`, `test/inv20_group_discount_test.dart`.
