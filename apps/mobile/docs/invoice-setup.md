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
- Fields the screen does not edit (subtitle, footer, VAT breakdown, draft
  badge) are saved as loaded.
- Saving writes the template and the company's invoice number length only. It
  never issues or resets a number, and saved invoice PDFs are not rewritten.
- The preview prints the saved seller details and logo. The document title and
  number length shown are the ones on screen.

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
- No series (404/409): a sentence says none is configured. Creating a series
  stays in Branch & Numbering (the web's inline series form is not ported).
- The save's answer has no valid-until (the column is outside the Drizzle
  schema); the app keeps the value it sent.
- The route is marked `@AuditPageDenial({ module: "receipt-template",
  entityName: "Invoice footer" })`.

## Access (G08)

- The screen opens with the web's Invoice Setup rule (`destinations.dart`).
- Editing needs `setup.invoice.manage` and the Invoice Template page grant
  (`/accounting/receipt-template`), which the server checks on save.
- A refused save answers 403 and is audited (module `receipt-template`).

## Set up invoice numbering (SET-18)

When the invoice type on screen has no series, the footer section offers the
web's "Set up … invoice numbering": the branch series form and, with template
write, the company series form. See the SET-18 ticket for the rules. The
company write is `series.create` (not replay-safe: a lost answer is shown and
the next tap sends the same key). Covered by
`test/set18_invoice_setup_series_test.dart`.
