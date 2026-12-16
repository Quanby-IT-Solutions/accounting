# Invoice and credit memo data downloads (INV-15, CRD-7)

Owner decision (2026-12-14): the app gets parity with the web, only for
features the web has. The web's sales invoice page offers an issued invoice's
JSON, its sales-data JSON and, to an administrator, its audit history; its
credit panel offers a posted memo's JSON. The app offers the same files from
the invoice detail and the credit memo detail. BIR gate 1 stays closed: the
web's "BIR JSON preview" and "BIR JSON files" downloads
(`/invoice-json/{id}/eis-preview`, `/files`) and everything under `bir-eis`
are never asked for and have no action (REL-1, `gated-features.md`).

## What is offered, and when

| Action | Endpoint | Shown on | When | Capability |
| --- | --- | --- | --- | --- |
| Download invoice data (JSON) | `GET /invoice-json/{id}` | invoice detail, "Data downloads" | `canDownloadInvoiceData`: status `posted`, `paid`, `partially_paid` or `refunded`, not a historical record, and `postingStatus` absent or `posted` (the web's `canExportJson`) | `invoice.register.view` (the server accepts either invoice grant) |
| Download sales data (JSON) | `GET /invoice-json/{id}/sales-data` | the same | the same | the same |
| Download audit history (JSON) | `POST /invoice-audit/{id}` | the same | the same | `invoice.audit.download`: write on `/accounting/sales-invoice` and administrator authority (the server requires a company administrator who is not a viewer; the web shows it to administrators outside a read-only workspace) |
| Download credit memo data (JSON) | `GET /invoice-credits/{id}/json` | credit memo detail, "Data downloads" | the memo is posted (`postingStatus == posted`, the web's rule) | `credit.memo.view` |

Each action also waits while access is being checked again after a resume
(`actionAvailability(..., revalidation:)`, WSP-4); a disabled row says why.
The server decides every time: the capabilities only drive the UI.

## How a download runs

`DataDownloader` (`lib/features/invoices/presentation/providers/data_download_provider.dart`),
one request per tap, one download at a time per record:

1. Asks the endpoint online, `Cache-Control: no-store`, bytes as they come.
2. Drops the answer if the workspace changed meanwhile (P03).
3. Refuses anything that is not `application/json` and strict UTF-8 holding
   one JSON object (`isJsonObject`), up to 10 MB. Nothing is shared then.
4. Writes the bytes unchanged to the workspace's export folder
   (`csvExportDirectoryProvider`, WSP-2), clearing any file left from an
   interrupted download, under a name the app builds:
   `invoice-<number>.json`, `sales-data-<number>.json`,
   `invoice-audit-<number>.json`, `credit-memo-<number>.json`. The number
   keeps letters, digits, `_` and `-`; anything else becomes `-`. A server
   `Content-Disposition` name is never used.
5. Opens the share sheet (`JsonSharePlatform`, `application/json`; tests use
   a fake) and deletes the file afterwards, whatever happened.

## Outcomes

Every outcome has one fixed message (`dataDownloadMessage`). No server text,
file name or URL is shown or logged (P14).

| Outcome | When | Message |
| --- | --- | --- |
| shared, dismissed | the sheet opened (closing it is not an error) | none |
| denied | 403 or 404 (refusals are audited by the server) | "This invoice’s data isn’t available to your account in this workspace. No file was made." (the audit history says a company administrator is needed) |
| review | 409: the saved data needs review | "This invoice’s saved data needs review before it can be downloaded. No file was made." |
| offline | no connection or no answer in time | "No connection. Check it and try again. No file was made." |
| paused | the audit POST was refused on the device while access is rechecked (WSP-4) | "Access is being checked again. Try again in a moment." |
| unsafe | the answer was not UTF-8 JSON | "The download failed a safety check and was not shared." |
| failed | anything else | "The download couldn’t be prepared. Try again." |
| discarded | the workspace changed | none |

## The audit history is a POST, not a write

`POST /invoice-audit/{id}` only reads and exports. The app sends it through
the shared Dio **without** an `Idempotency-Key` and not as a `WriteOperation`:
a key would make the backend `IdempotencyInterceptor` store the whole audit
export as a receipt in `gam_page_collections`. It is never resent
automatically; the user taps again. Because it is a POST,
`ContextGenerationInterceptor` refuses it while writes are paused (WSP-4),
and the server needs accounting write authority for it. Recorded in
`write-operations.md`.

## Audit of refusals (P15)

The handlers are marked with the opt-in page-denial audit
(`SetMetadata(AUDIT_PAGE_DENIAL, …)`):

- `GET /invoice-json/{id}` and `/sales-data`: `module document-archive`,
  entity "Invoice data download". The BIR preview routes stay unmarked.
- `POST /invoice-audit/{id}`: `module sales-invoice`, entity "Invoice audit
  history".
- `GET /invoice-credits/{id}/json`: `module invoice-credits`, entity "Credit
  memo data download".

`apps/backend/src/modules/document-archive/invoice-data-download-audit.spec.ts`
checks the markers.

## Tests

`test/invoice_data_download_test.dart`: the visibility rules (web parity, and
administrator-only audit), file names, the JSON check, each outcome, the file
deleted after sharing, the audit POST without a key, and that no gated
operation or BIR preview path is ever requested. `gated_operations_test.dart`
stays unchanged: no label matches "Export JSON".
