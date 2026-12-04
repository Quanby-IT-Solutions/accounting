# Printed QR codes on imported invoices

Short invoice documents fill the printable A4 page height. A small QR sits flush with the left edge at the bottom of the left summary, above the permit footer, without a visible caption. The acknowledgement and signature line retain their positions. It opens the configured application's authenticated invoice lookup. Access still requires the correct company and branch permissions. This QR is separate from an optional buyer sharing link.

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

## Invoice reference

The layout is compared with the BIR [RMC No. 77-2024 Annex A1–B6 sample formats](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Annex%20A1-B6.pdf). B2 (PDF page 5) is the ordinary Non-VAT sample; B5 (PDF page 8) is the mixed-sales sample. New ordinary previews do not show a mixed SSPT/exempt breakdown. Recorded mixed categories, pending mixed amounts and unclassified legacy sales totals retain their appropriate detail. The correction preserves recorded tax treatments and values.

The create form waits for a template matching both the selected company and invoice layout. It does not temporarily reuse VAT-template branding for a Non-VAT layout while that template loads. A missing, failed or mismatched template blocks preview and creation until corrected or retried.

## Verification

On 4 December 2026 all **866 issued invoices** in the approved 86-company Keystar/Quanby cohort received the full-height layout with a small QR flush with the left summary edge, anchored at its bottom below the received-amount/signature line and above the permit footer. No visible QR caption is printed. Short invoices fill the printable A4 height; longer documents grow and paginate naturally. Rendition v5 creates a new saved copy instead of reusing an earlier layout. Earlier versions remain available, and repeats reuse a matching v5 copy. The 13 drafts retain their separate document rules.

All 866 PDFs were ready with valid PDF signatures, byte lengths, checksums and matching frozen-source snapshots; none remained pending. All 6,184 pre-existing archived rows and eight checked financial tables remained unchanged. No schema command or financial posting was run.

Actual VAT and Non-VAT samples were checked on one A4 page each: the forms fill the page, the 56px QR sits at the lower-left of the body below the acknowledgement, and the former visible caption is absent. Both QR codes decoded to their correct authenticated invoice lookups. Original seller, buyer, number and amount fields were retained. Fresh browser sessions automatically fetched the exact v5 PDF bytes for both samples in the document-only modal.

Viewer/template checks passed 128 tests, backend QR checks passed 61 tests, and the renderer regression generated 15 PDFs across five templates. Geometry checks cover short-page height, footer position, small QR dimensions, caption absence and alignment with the left summary edge and bottom. Long-document checks preserve pagination and final content. Contract/backend builds and web typechecking passed.

Ten focused template-readiness checks passed, including pending, failed and mismatched layout templates. The full readiness suite passed 237 of 239 tests. The two failures (registry error wording and a historical-ledger `ownBilling: false` expectation) were independently reproduced against the unchanged HEAD page and test harness.
