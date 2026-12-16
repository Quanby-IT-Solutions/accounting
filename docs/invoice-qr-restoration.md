# Printed QR codes on imported invoices

Short invoice documents fill the printable A4 page height and retain the detailed item grid, tax summaries, totals, acknowledgement and signature sections. A small QR sits flush with the left edge at the bottom of the left summary, above the permit footer, without a visible caption. On newly issued invoices it opens a public copy of that one invoice through a signed code, without a sign-in, and does not expire in practice (100 years from the invoice date). The code cannot be changed to open another invoice. Staff who scan it inside the application open the invoice in their workspace, where company and branch permissions apply. Copies saved earlier keep the authenticated staff lookup; saving a new QR copy of one gives it the public code. The codes depend on `BUYER_SHARE_SIGNING_SECRET` (or `BETTER_AUTH_SECRET` when unset), so that key must not change. This QR is separate from an optional buyer sharing link.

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

## Detailed invoice content

The live preview and PDF use the same full-height printable body. Four ruled item rows remain visible for short invoices; unused rows contain no invented quantities, prices or amounts. Longer item lists retain every recorded line and paginate naturally. Draft previews and exports display their draft watermark. There is no separate invoice-numbering panel.

The boxed VAT summary and VAT-inclusive totals remain visible for VAT invoices. Non-VAT invoices retain their recorded SSPT/exempt split, including zero balances; unclassified legacy invoices retain their combined Non-VAT sales amount. The discount row, withholding and total due remain visible. Recorded branch identity, buyer business style, account number and terms print when present. No seller registration, tax calculation, source metadata or recorded value is changed.

The BIR [RMC No. 77-2024 Annex A1–B6 sample formats](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Annex%20A1-B6.pdf) remain the reference for applicable VAT and Non-VAT layouts. A paper/CAS permit is not invented for an electronic invoice, and archived documents do not borrow current profile facts.

The create form waits for a template matching both the selected company and invoice layout. It does not temporarily reuse VAT-template branding for a Non-VAT layout while that template loads. A missing, failed or mismatched template blocks preview and creation until corrected or retried.

## Verification

On 4 December 2026 all **866 issued invoices** in the approved 86-company Keystar/Quanby cohort received the restored detailed layout with the small bottom-left QR. The ruled item grid, boxed tax/total sections and original header spacing are retained. Short invoices fill the printable A4 height; longer documents and additional recorded evidence paginate naturally without removing details. Rendition v6 creates a new saved copy instead of reusing an earlier layout. Versions v1–v5 remain available, and repeats reuse a matching v6 copy. The 13 drafts retain their separate document rules.

All 866 PDFs were ready with valid PDF headers, byte lengths, checksums and matching frozen-source snapshots; none remained pending. All 7,050 pre-existing archived rows and eight checked financial tables remained unchanged. No schema command or financial posting was run.

Actual VAT and Non-VAT samples were checked on one A4 page each: the forms fill the page, all four ruled item rows and applicable tax/total sections remain visible, and the 56px QR sits below the acknowledgement without a caption. Both QR codes decoded to their correct authenticated invoice lookups. Original seller, buyer, number and amount fields were retained. Fresh browser sessions automatically fetched the exact v6 PDF bytes for both samples in the document-only modal.

Targeted template, preview, export and viewer checks passed 163 tests; backend QR checks passed 62 tests. The renderer regression passed 20 actual PDF cases: 15 QR documents across five layouts, four short/long draft cases and one evidence-rich pagination case. Checks cover restored header spacing, item grid, retained footer text, full-height ordinary pages, small QR placement, draft watermark and final content. Contract/backend builds and web typechecking passed.

Five focused form checks passed for draft status, edit serial preservation, historical-source behavior and blank/priced items. Two broader readiness failures (registry error wording and a historical-ledger `ownBilling: false` expectation) and four broader watermark-fixture failures (mixed bucket, two default-logo expectations and EXEMPT wording) were independently reproduced against the unchanged HEAD source. Those unrelated expectations were left unchanged.
