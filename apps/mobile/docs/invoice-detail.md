# Invoice detail and the saved PDF (INV-2, RON-420)

Opening an invoice (from the register, or an old link `/invoices/:id`) shows its saved facts and opens its saved PDF (M11, P13). **View PDF** opens it full-screen with every page, and can be shared (which also saves it to Files) or printed. The app never rebuilds an issued invoice from today's company profile or catalog: what it shows comes from the server, as saved.

## Where everything comes from

| What                    | Endpoint                                                                         | Notes                                                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saved facts             | `salesInvoices.get` (`GET /api/v1/sales-invoice-official-receipt/invoices/{id}`) | Loaded fresh for the current workspace (`Cache-Control: no-store`). The server checks company and branch; another branch's invoice is refused (404 or 403) and shows the denied state. |
| Saved PDFs              | `GET /api/v1/accounting/documents?invoiceId={id}`                                | The invoice's saved copies, newest first, as the server sends them. The app picks one (below).                                                                                         |
| The saved PDF's bytes   | `GET /api/v1/accounting/documents/{id}/content`                                  | Exactly the archived bytes, the same endpoint the web viewer uses. The app checks they start with `%PDF-` and shows them unchanged.                                                    |
| A draft's preview       | `POST /api/v1/accounting/invoice-pdf` with `{id}`                                | Rendered by the server and watermarked "DRAFT - NOT ISSUED"; the screen also labels it "DRAFT – NOT ISSUED". Previewing saves nothing and is never cached.                             |

All four need `invoice.register.view` (grant `/accounting/sales-invoice`). Without it the screen shows the denied state and asks nothing. The server refuses a forced call on its own: the document archive answers 403 and audits it (below).

## The screen

- **Header:** "Invoice {number}" (leading zeros kept), the document label when it isn't plain "Invoice" (for example "Sales Invoice"), the source label (as in the register) and **"Invoice: {status}"**, the financial status.
- **Facts:** date and due date (Asia/Manila business dates), buyer, payment status, then gross, discount, VAT, net, withholding (when not zero), total due, paid and balance. Every amount is the server's decimal string, shown with `formatMoney` (P05); a value that isn't a decimal string fails the screen rather than being guessed.
- **View PDF** (issued invoices) or **Preview draft PDF** (drafts), above the facts.
- A notice about the saved PDF, only while it can't be opened (below).
- Pull to refresh reloads the facts and the saved PDF's state.

Credits against the invoice (credit memos) are not part of `salesInvoices.get`; the balance shown is the server's. Credit detail belongs to the credit tickets (CRD-*).

## Which PDF opens (RON-420)

The server keeps a copy for each event of an invoice. `selectInvoicePdf` picks one with the web's rule (`selected` in `stored-document-viewer.tsx`), so the phone and the web open the same PDF:

1. the copy with the buyer QR (`invoice_qr_updated`);
2. the issued PDF (`invoice_posted`, or `posted` on older records);
3. the first copy that is not a payment event (`payment_recorded`, `payment_reversed`);
4. the first copy.

"First" is the server's order, newest first. The other copies are not listed, so a failed draft or payment copy shows nothing.

## Document status (RF-4, P13)

Only the chosen PDF's state shows, apart from the invoice's own status, and only while it can't be opened. A pending or failed PDF is never a failed posting: the record is saved either way. While it is pending the screen reads the list again every 5 seconds, at most 12 times, as the web does. Reading never retries anything.

| Archive (`/accounting/documents`) | Shown as                                                                                               | Opens? |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ |
| `ready`                           | Nothing; View PDF is on                                                                                | Yes    |
| `pending`, no `lastErrorCode`     | "The saved invoice PDF is being prepared."                                                             | No     |
| `pending` with a `lastErrorCode`  | "PDF preparation failed. The record is saved. Preparing its PDF failed and will be retried.", with retry | No     |
| no saved copy                     | "No saved invoice PDF is available for this record."                                                   | No     |

The archive table has `pending`, `processing` and `ready`; the list collapses everything not ready to `pending` and adds `attempts` and `lastErrorCode`. The app's "failed" is a pending copy whose last attempt failed: the archive keeps retrying it. An explicit retry is INV-3.

Opening a PDF that is not ready (an old link) asks the server, which answers 503 with a code in `error.details.code`. The app reads the code, never the message:

| Code                                                        | Shown                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `DOCUMENT_PDF_PENDING`                                      | "PDF being prepared", Retry                                               |
| `DOCUMENT_PDF_UNAVAILABLE`, `DOCUMENT_PDF_INTEGRITY_FAILED` | "PDF preparation failed": the original saved PDF could not be read, Retry |

## Refused means refused (AC4)

A 403 or 404 from any of the endpoints shows "You don't have access" and nothing else. The app never renders a refused document locally, never falls back to a template rendering, and deletes any copy it had kept of it.

## The viewer

- Every page is rasterised by the `printing` package (`Printing.raster`, 144 dpi) and shown at the screen's width, at the page's own aspect ratio (A4 for invoices). Pages appear as they are rendered; each has the label "Page n of N".
- **Share or save** hands the exact bytes to the OS share sheet (`Printing.sharePdf`), which also offers saving to Files.
- **Print** opens the OS print dialog with the exact bytes (`Printing.layoutPdf`).
- The platform calls sit behind `pdfPlatformProvider`, so tests use a fake.
- `printing` collects no data and adds no tracking, so the privacy manifest (`ios/Runner/PrivacyInfo.xcprivacy`) is unchanged.

## PDF cache (WSP-2)

The opened PDF's bytes are kept in the workspace's PDF directory (`WorkspaceCacheStore.pdfDirectory(CacheContext.of(workspace))`, file `{documentId}.pdf`), which is purged with the workspace on a switch, sign-out or access loss.

- The server is always asked first.
- Only when the server **cannot be reached** (no connection or a timeout) is the kept copy shown, with the banner "You're offline. Showing the copy saved on this phone."
- A refusal (403 or 404) deletes the kept copy and shows denied.
- A pending, unavailable or integrity answer shows that state, never the kept copy.

## Retrying a failed PDF (INV-3)

When the chosen PDF is `failed` (still pending, with an error code), its notice has **Retry PDF preparation**, for a user with `invoice.document.retry` (write on `/accounting/sales-invoice`). It is hidden in a read-only workspace or without the grant, and disabled with a reason while access is being checked or the phone is offline.

- One tap sends one `POST /accounting/documents/{id}/retry` (`WriteOperation.documentRetry`, replay-safe, 70 s receive timeout because the server renders before it answers). The button is disabled while the request is in flight.
- The answer is `ready` or `pending`. Either way the app reloads the list. While the server keeps the old error code, the PDF is shown as "PDF being prepared" with "Retry requested. The record is saved; its PDF is being prepared." Up to three read-only checks follow (3 s, 6 s, 12 s). They never send another retry. If it is still not ready, the notice says so and Retry is offered again.
- A lost answer is resent once with the same key by `sendWrite`. If that is lost too, the notice says it could not be confirmed. The next tap first reloads the list and sends a new retry only if the PDF is still failed.
- 403 shows "You do not have permission to retry this PDF." and refreshes access. 404 shows the PDF is gone. 409 means a retry is already running. Only fixed wording is shown, never the server's text.
- The backend is unchanged (no contract, schema or behaviour change). The archive worker's own backoff applies; the app does not add a delay between taps.

## Data downloads (INV-15)

An issued invoice (the web's `canExportJson`) shows a "Data downloads" group
after the totals: its JSON, and for an administrator its audit history. See [`invoice-data-downloads.md`](invoice-data-downloads.md).

## Logs (P14)

No PDF URL, document key or bytes are logged by the app. Requests and failures are classified by status and code only.

## Denial audit on the archive (backend)

The document archive controller (`apps/backend/src/modules/document-archive/document-archive.controller.ts`) is marked `@AuditPageDenial({ module: "document-archive", entityName: "Saved document" })` (from DSH-1). A user without `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` who calls any archive endpoint gets 403, and `FreshActorGuard` writes one masked `audit_logs` row: `action read` (GET), `module document-archive`, in the user's company, with `{outcome: "denied", status: 403, method, path, requiredPages}` and no query string. Users with the grant see no change.

`audit-page-denial.ts` now loads `page-access` lazily inside `recordPageDenial`, so importing the decorator doesn't pull `@repo/contracts` into every spec that imports a marked controller.

## Tests

- `test/invoice_detail_test.dart`: parsers, statuses, failure codes, requests, the PDF cache, and the screen (states, viewer, draft, accessibility, 200% text).
- `test/ron_420_invoice_pdf_test.dart` (RON-420): which PDF opens, its notices, the checks while it is pending, and the retry.
- `test/invoice_document_retry_test.dart` (INV-3): the repository, replay with the same key, every refusal, unconfirmed answers, and the screen.
- `integration_test/invoice_detail_test.dart`: the device proof against the sandbox. Seed with `node apps/mobile/integration_test/support/documents_seed.mjs` (also applies `register_seed.sql`).
- `apps/backend/test/document-archive-retry.e2e-spec.ts` (INV-3): replay with the same key does not process again; unknown id 404; no grant 403.
- `apps/backend/test/document-archive-denial.e2e-spec.ts`: exact bytes, 503 pending, the audited 403, and the long draft preview (needs poppler's `pdftotext` and `pdfinfo`).

## Summary and facts (UIUX-P4)

- Total due is the largest figure on the summary card; Balance follows it.
- Every fact is a `FactRow`: the value ends at the right edge in tabular
  figures, and the label and value are one node for a screen reader, as
  before.
- The status pills carry an icon.
- Not changed: Collect payment stays an outlined button under Create buyer
  link (`integration_test/collection_test.dart` finds it as one).

## Details with no connection (owner, 2026-12-17)

- Every invoice opened is kept in the encrypted workspace cache
  (`invoice-detail/<id>`). The saved first page of the register also holds its
  rows in full, so an invoice on it opens even if it was never opened before.
- The newest copy is shown only when the server can't be reached. The page says
  when it was saved and offers no action but Retry.
- A 403 or 404 replaces the copy, and hides an older register row too. Any other
  server failure shows its own state, never a copy.
- An invoice that is neither on the saved page nor opened before still shows
  the offline state. A workspace switch and sign-out delete the copies.
- A draft captured offline has its own page, "View details" in "Waiting to
  sync": buyer, details, lines, notes and the estimate, read from the phone.

Tests: `test/offline_invoice_details_test.dart`.
