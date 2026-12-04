# Printed QR codes on imported invoices

The QR belongs inside the invoice document, directly below the received-amount line in the left acknowledgement area. It opens the configured application's authenticated invoice lookup. Access still requires the correct company and branch permissions. This QR is separate from an optional buyer sharing link.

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

On 4 December 2026 all **866 issued invoices** in the approved 86-company Keystar/Quanby cohort received the layout with the QR below the received-amount/signature line in the left acknowledgement area. Rendition v3 creates a new saved copy instead of reusing a PDF with the earlier footer placement. Earlier versions remain available; repeats reuse the matching v3 copy. The 13 drafts retain their separate document rules.

All regenerated PDF checksums and frozen-source snapshots passed verification. All 4,452 pre-existing archived rows and eight checked financial tables remained unchanged. No schema command or financial posting was run.

The actual invoice `000298` was checked on one A4 page: its QR is in the left acknowledgement, above the separate compliance footer, with the original number, seller, buyer and amounts. The rendered QR decoded to the configured authenticated lookup for that invoice. A fresh browser session automatically opened the new copy in the document-only modal.

Viewer/template checks passed 70 tests, backend QR checks passed 58 tests, and the renderer regression generated 15 PDFs across five templates. Geometry checks cover placement below the received label and amount/signature line, within the left column and above the compliance footer. Contract/backend builds and web typechecking passed.
