# Printed QR codes on imported invoices

Short invoice documents fill the printable A4 page height. A small QR sits directly below the received-amount line in the left acknowledgement area, without a visible caption. It opens the configured application's authenticated invoice lookup. Access still requires the correct company and branch permissions. This QR is separate from an optional buyer sharing link.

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

On 4 December 2026 all **866 issued invoices** in the approved 86-company Keystar/Quanby cohort received the full-height layout with a small QR below the received-amount/signature line and no visible QR caption. Short invoices fill the printable A4 height; longer documents grow and paginate naturally. Rendition v4 creates a new saved copy instead of reusing an earlier layout. Earlier versions remain available, and repeats reuse a matching v4 copy. The 13 drafts retain their separate document rules.

All regenerated PDF checksums and frozen-source snapshots passed verification. All 5,318 pre-existing archived rows and eight checked financial tables remained unchanged. No schema command or financial posting was run.

Actual VAT and Non-VAT samples were checked on one A4 page each: the forms fill the page, the 56px QR remains below the acknowledgement, and the former visible caption is absent. Both smaller QR codes decoded to their correct authenticated invoice lookups. Original seller, buyer, number and amount fields were retained. Fresh browser sessions automatically opened both new copies in the document-only modal. The running API preview renderer also produced the full-height, small-QR layout.

Viewer/template checks passed 70 tests, backend QR checks passed 60 tests, and the renderer regression generated 15 PDFs across five templates. Geometry checks cover short-page height, footer position, small QR dimensions, caption absence and placement beneath the acknowledgement. Long-document checks preserve pagination and final content. Contract/backend builds and web typechecking passed.
