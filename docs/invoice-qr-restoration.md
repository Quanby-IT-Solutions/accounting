# Printed QR codes on imported invoices

The QR belongs inside the invoice document, at the bottom right beside the compliance footer. It opens the configured application's authenticated invoice lookup. Access still requires the correct company and branch permissions. This QR is separate from an optional buyer sharing link.

An imported PDF retains the exact document saved by the old system. Importing or restoring company access does not rewrite those bytes. A company-scoped QR refresh creates a new saved rendition from the original issued snapshot, retaining the earlier PDF. The document viewer automatically selects the QR rendition when one is available.

## After importing a backup

Run the existing document-only refresh explicitly for each approved seller company. Configure `apps/backend/.env` for the intended database, storage and public application URL first. `FRONTEND_URL` must be the correct application address for the scanned lookup. Start with a read-only preview:

```sh
pnpm --filter @repo/backend exec node dist/modules/document-archive/invoice-qr-refresh-command.js --expected-database invoicing --company-id SELLER_COMPANY_ID --actor-id AUTHORIZED_OPERATOR
```

Add `--apply` to create QR renditions for that seller. This requires a compatible existing archive schema, a valid frozen issued snapshot and a working PDF renderer and storage service. The command does not apply schema changes, reissue invoices or post payments or journals. Repeat runs reuse the matching saved rendition; pending PDFs remain retryable.

The renderer uses the Chromium version installed for the backend's Playwright dependency. Restore it after a dependency update when necessary:

```sh
pnpm --filter @repo/backend exec playwright install chromium
```

An explicitly configured `INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH` is also supported. Application startup alone does not refresh every imported PDF. New eligible issued invoices capture their QR URL as part of the saved document snapshot. Draft, manual and historical-source documents retain their separate document rules.

## Verification

Invoice `000298` for 4M-JAR Trucking Services was traced to a retained imported PDF without a QR rendition. A new rendition was created from its frozen issued snapshot. The resulting one-page A4 document has the QR at the bottom right and retains the invoice number, seller, buyer, amounts and original archived document.

On 4 December 2026 the approved 86-company Keystar/Quanby cohort was refreshed: all **866 issued invoices** have ready QR PDFs. This created 785 new renditions and reused 81 matching copies. The 13 drafts retain the draft-document rules. All PDF checksums and regenerated snapshots passed verification; all 3,667 pre-existing archived rows and eight checked financial tables were unchanged.

The actual rendered QR on invoice `000298` decoded to the configured authenticated lookup for invoice ID `836`. A live Keystar browser session selected the new PDF automatically in the document-only modal. Viewer/template checks passed 69 tests, backend QR checks passed 57 tests, and the pagination regression rendered 15 PDFs across five templates. The missing Playwright Chromium dependency was restored locally. No schema command or financial posting was run.
