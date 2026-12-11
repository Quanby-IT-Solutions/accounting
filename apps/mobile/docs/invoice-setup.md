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

## Rules

- Nothing is editable until the server reports the workspace's company as the
  seller. The layout then follows the company's registration: VAT sellers have
  the VAT layout; Non-VAT sellers have the Non-VAT and Mixed Sales layouts.
- Fields the screen does not edit (subtitle, footer, VAT breakdown, draft
  badge) are saved as loaded.
- Saving writes the template and the company's invoice number length only. It
  never issues or resets a number, and saved invoice PDFs are not rewritten.
- The preview prints the saved seller details and logo. The document title and
  number length shown are the ones on screen.

## Access (G08)

- The screen opens with the web's Invoice Setup rule (`destinations.dart`).
- Editing needs `setup.invoice.manage` and the Invoice Template page grant
  (`/accounting/receipt-template`), which the server checks on save.
- A refused save answers 403 and is audited (module `receipt-template`).
