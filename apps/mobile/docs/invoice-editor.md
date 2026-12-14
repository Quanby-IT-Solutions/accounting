# Invoice editor (INV-5)

Invoices › **New invoice** opens `/invoices/new`, the new-invoice editor. INV-4
built the buyer and item pickers ([`invoice-pickers.md`](invoice-pickers.md)).
INV-5 adds the header, quantities and unit prices, notes and the server's
totals preview. Nothing here saves. INV-6 adds create and post.

## Where it opens and when it can't (AC4)

- The route opens `InvoiceEditorScreen`
  (`lib/features/invoices/presentation/screens/invoice_editor_screen.dart`). The
  screen gates itself, so a deep link meets the same rules as the button:
  `actionAvailability(access, invoice.draft.write, revalidation:, readiness:)`
  with the resume check (WSP-4) and `issueReadinessOf(setupReadinessProvider)`
  (WSP-3).
- **All branches**, a read-only workspace, setup not finished, setup still
  checking, setup that could not be loaded (with Retry), or a resume check in
  progress: the editor does not open and the reason is shown. None of these
  uses denial wording (P11).
- Without the grant, the route shows the denied state. `InvoiceDraftScreen`
  keeps its own grant check too, in case it is opened on its own.
- The route is still registered before `/invoices/:id`.

## Template and header (AC1)

- `GET /sales-invoice-official-receipt/receipt-template/{companyId}?templateType=vat_invoice`
  (`salesInvoices.getTemplate`). It carries the seller's
  `sellerVatRegistrationType`. A `non_vat` seller then gets `non_vat_invoice`.
- While it loads, a loading state with no branding is shown. A workspace switch
  starts from loading again, and a template for another company is never shown.
- The header shows the document title, brand, registered name and seller TIN.
  The **branch** is read-only: the workspace sets it.

## Sections

`InvoiceDraftScreen` is a list of section widgets
(`presentation/widgets/invoice_editor_sections.dart`) over one
`InvoiceDraftController` (`presentation/providers/invoice_draft_controller.dart`).
The sections hold no invoice state. Later tickets (INV-6 to INV-14) add a
section and the controller fields it needs.

| Section | What it shows |
| --- | --- |
| Header | Template branding, branch (read-only) |
| Buyer | Typed name or picked customer (INV-4 rules), with the picked customer's TIN and address |
| Lines | Each item's name as plain text, SKU and saved price, quantity (starts at 1) and unit price (starts at the saved price) |
| Notes | Optional notes |
| Preview | The server's totals, labelled "Preview only. Nothing is saved." |

A buyer typed without a customer record has no TIN or address field: the
schema keeps those on the customer (or on historical records only).

## Server preview (AC2, AC3)

- `POST /sales-invoice-official-receipt/totals-preview`
  (`salesInvoices.previewTotals`). The body is the draft-save body
  (`CreateSalesInvoiceSchema`): company, branch, `customerId` when one was picked,
  `lineItems` with `productServiceId`, description, unit, and quantity and unit
  price **as typed**. The server replaces `transactionDate` with its own
  Philippine business date (P06).
- **When:** only once there is a buyer name and at least one line, 600 ms after
  the last change. Opening the editor sends nothing.
- **Not a write:** nothing is saved and no number is allocated, so it has no
  idempotency key and no row in [`write-operations.md`](write-operations.md).
- **Money:** every amount is the server's decimal string, shown as sent. The
  phone never adds, rounds or recomputes (P05).
- **Stale answers:** an answer to an older request, or one that arrives after a
  workspace switch, is dropped (P03).
- **Refusals:** a 400 is read from `data.fieldErrors` (`{line, field, message}`,
  1-based line) and from `data.issues` (`path: ["lineItems", i, field]`).
  Quantity and unit-price reasons show under that line's field. Other line
  reasons show under the line, buyer reasons under the buyer, and the rest in
  the preview. The entries stay as typed.
- **Failure:** offline or a server error shows "The preview could not be
  loaded." with Retry preview.

## Unsaved changes (RF-2)

The editor marks `unsavedChangesProvider` while it holds any input and clears it
when the input is gone, on a switch and when it closes. A workspace switch with
input asks "Discard and switch" (`confirmWorkspaceSwitch`).

## Tests

`test/invoice_editor_test.dart` (new). `test/invoice_pickers_test.dart` is
unchanged and still passes.

## Create & Post (INV-6)

The editor ends with Create & Post (`InvoiceSubmitSection`, `lib/features/invoices/presentation/widgets/invoice_submit_section.dart`). It is on only with a ready server preview and `invoice.post.write`. The controller saves an `operation_record` first, then sends `salesInvoices.create` once with the record UUID as its `Idempotency-Key`, locks the entries while it is out, and shows the posted invoice (official number, date, link to `/invoices/{id}`) or "Outcome unknown" with Try again. See [`invoice-create-post.md`](invoice-create-post.md).

## Tax, discount and CWT (INV-9)

Each line can carry a tax treatment, a price basis and a discount, and the invoice a recorded CWT. See [`invoice-tax-review.md`](invoice-tax-review.md).

## Statutory benefit (INV-10)

A verified statutory benefit for eligible items: beneficiary, programme verification and reverification. See [`invoice-statutory-benefit.md`](invoice-statutory-benefit.md).

## Free-text lines and inline items (INV-11)

The lines section has three ways to add a line: **Add item** (INV-4's picker),
**Free-text line**, and **New catalog item** (only with `setup.catalog.manage`).
Details: [`invoice-lines.md`](invoice-lines.md).
