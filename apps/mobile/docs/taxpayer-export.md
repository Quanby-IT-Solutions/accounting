# Taxpayer data export (SET-17)

The web's Taxpayer Data Export page (`apps/web/features/taxpayer-export/`),
under More → Setup → Taxpayer Data Export (`/more/taxpayer-export`).

## Who

`setup.taxpayer.export`: write on `/accounting/sales-invoice` and company
administrator authority, the server's rule for `POST /taxpayer-export`
(`@RequireAnyPage("/accounting/sales-invoice")`, then the service: a company
administrator, not a viewer, in **All branches**). The web shows its page to a
session administrator with the `/accounting/taxpayer-export` grant; that grant
alone opens nothing on the server, so the app follows the server (grant
mismatch, standing decision). Without the key the screen says "Company
administrator access is required."

In a concrete branch the screen offers **Switch to All branches** (the usual
workspace switch confirmation) instead of the downloads, when the account can
switch branch.

## Downloads

- **Download invoice records (JSON)**: `POST /taxpayer-export?mode=records`.
- **Download with archived PDFs**: `POST /taxpayer-export`.

As on the web (`download-export.ts`), the answer must be a JSON attachment with
a plain file name, not the offline worker's data (`X-QAcctg-Offline-Data`), and
for records `X-Export-Mode: records`. The bytes' SHA-256 must equal
`X-Export-Sha256`; otherwise "The downloaded bytes failed the export checksum.
Try again." and nothing is shared.

A verified file is written to the workspace's export folder (WSP-2) under the
app's own name (`taxpayer-records-<Manila date>.json` or
`taxpayer-export-<date>.json`, never the server's), shared through the JSON
share sheet and deleted. The SHA-256 is shown afterwards. An answer that
arrives after a workspace switch is dropped (P03).

It is an export, not a registered write: no `Idempotency-Key` (a receipt would
keep the export), one request per tap, never resent. 403, 409 (another export
running, or an archived PDF missing or unverified), 503 and no connection each
have one fixed message.

## Server

`TaxpayerExportController.download` is marked
`SetMetadata(AUDIT_PAGE_DENIAL, { module: "taxpayer-export", entityName:
"Taxpayer data export" })`: a page-grant or read-only refusal is audited
(`taxpayer-export-audit.spec.ts`). The service's administrator and All
branches refusals are unchanged and not audited by the guard. The BIR officer
export stays unmarked and gated.

## Tests

`test/taxpayer_export_test.dart`,
`apps/backend/src/modules/v1/taxpayer-export/taxpayer-export-audit.spec.ts`.
