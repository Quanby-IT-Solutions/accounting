# Invoice Setup (SET-3)

`/more/invoice-setup` shows the current company, branch and saved invoice
series (read only), links to company, tax and branch setup, and edits the
invoice template (M17).

## Reads and writes

| Action | Request | Write register |
| --- | --- | --- |
| Verify the seller | `GET /workspace-data/issuing-scope` | none |
| Load the template | `GET /sales-invoice-official-receipt/receipt-template/{companyId}?templateType=` | none |
| Series overview | `GET /einvoice/branches` | none |
| Save Template | `PUT /sales-invoice-official-receipt/receipt-template/{companyId}` | `setup.saveTemplate` |
| Choose logo | `POST /upload/single?folder=receipt-template-logos` | none (never resent) |
| Preview PDF | `POST /accounting/invoice-pdf` with an example receipt | none (saves nothing) |
| Footer series (SET-13) | `GET /workspace-data/resolve-document-series?documentType=` | none |
| Save footer details (SET-13) | `PATCH /workspace-data/document-series` `{id, looseLeafPermitNo, looseLeafPermitIssuedAt, looseLeafPermitValidUntil}` | `series.footerSave` |

## Rules

- Nothing is editable until the server reports the workspace's company as the
  seller. SET-12 (owner decision 2026-12-14): every seller chooses from the
  web's five layouts (VAT, Non-VAT, VAT Exempt Sales, Zero-Rated Sale, Non-VAT
  Mixed Sales), as the web's template editor offers them; the default follows
  the registration (VAT or Non-VAT).
- The form is the web's "Invoice design" card (RON-404): Document, Branding
  and Seller details, with the web's labels and help, a Draft or Saved badge,
  the logo as a picture and the company name read-only. The TIN label follows
  the chosen format. A number length that the next saved number doesn't fit
  is explained under the field and not saved.
- Fields the screen does not edit (subtitle, footer, VAT breakdown, draft
  badge) are saved as loaded.
- Saving writes the template and the company's invoice number length only. It
  never issues or resets a number, and saved invoice PDFs are not rewritten.
- The "Preview" section below the form is always open (RON-402) and is drawn
  on the phone from the entries on screen, saved or not, with the web's sample
  sale (`InvoicePaper`, after the web's `buildReceiptDocumentMarkup`). A tap
  opens it larger. A logo that can't be loaded is said in words.
- "Preview PDF" is the server's PDF of the saved template. With unsaved
  changes it offers to save first, or to show the saved version.

## Invoice footer details (SET-13)

With the Invoice Template grant, the screen shows the loose-leaf permit
printed in the footer of invoices with the title on screen (sales, service or
commercial), as the web's Invoice Template page does.

- A company series: the permit number, date issued and valid until are
  edited and saved alone; the series' numbers never change. The web's rules
  run first: a date needs the permit number, a valid-until needs the date
  issued and can't be earlier than it.
- A branch series supplies its own permit: the screen says so and links to
  Branch & Numbering when the account may open it.
- No series (404/409): the section is the three number fields instead, with no
  footer heading (see "Set up invoice numbering").
- The save's answer has no valid-until (the column is outside the Drizzle
  schema); the app keeps the value it sent.
- The route is marked `@AuditPageDenial({ module: "receipt-template",
  entityName: "Invoice footer" })`.

## Access (G08)

- The screen opens with the web's Invoice Setup rule (`destinations.dart`).
- Editing needs `setup.invoice.manage` and the Invoice Template page grant
  (`/accounting/receipt-template`), which the server checks on save.
- A refused save answers 403 and is audited (module `receipt-template`).

## Set up invoice numbering (SET-18, RON-403)

When the invoice type on screen has no series, the screen shows the web's
"Set up … invoice numbering" card: starting, next unused and last allowed
number, each with the web's digit counter. It has no branch series, prefix or
BIR reference fields; those stay in Branch & Numbering. The write is
`series.create` (not replay-safe: a lost answer is shown and the next tap
sends the same key).

- Typed numbers are kept per document type while the title or layout changes,
  and count as unsaved changes.
- A new "Invoice number digits" choice rewrites complete entries to the new
  length. It is saved before the range, because the server checks the range
  against the saved length; if that fails, no range is sent.
- On the normal page the card has its own "Save invoice numbering" button.
- In setup it has none: "Save and Open Invoices" saves the numbers, then the
  template (unless it already went with a new length, or is saved and
  unchanged), then finishes onboarding. A wrong number stays on the page with
  the reason on its field. Empty fields are left for later. A saved range is
  confirmed as "Invoice numbering is saved" and never created again, and the
  "Current numbering" card is not shown.

Covered by `test/ron_403_setup_numbering_test.dart` and
`test/set18_invoice_setup_series_test.dart`.
