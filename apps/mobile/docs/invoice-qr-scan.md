# Scan a printed invoice QR (DLV-3)

A user with `invoice.register.view` scans a printed invoice's QR to open its
record quickly (M13, M28). The QR is an authenticated lookup, not a key: the
right session, company and branch are still needed, and a numeric invoice ID
never grants access (RF-6).

## Where

- **Entry:** "Scan invoice QR" on the invoice register opens `/invoices/scan`
  (`InvoiceScanScreen`, registered before `/invoices/:id`).
- **Camera:** a live QR-only camera view (`mobile_scanner`), behind
  `qrCameraProvider` so tests use a stand-in.
- **Number search:** "Invoice number" search is always at the bottom of the
  screen.

## What a QR is (AC1, AC3)

The printed QR is the web's `invoiceQrUrl`:
`https://<web host>/accounting/sales-invoice/scan/<invoice id>`.
`classifyScannedCode` uses only the app-link allowlist (`app_links.dart`,
ACC-3 and DLV-4):

| Scanned | Result |
| --- | --- |
| `https://<APP_LINK_HOSTS host>/accounting/sales-invoice/scan/<id>` | A staff invoice: checked by the server first (below) |
| `https://<APP_LINK_HOSTS host>/buyer-invoice/<token>` | The public buyer view (DLV-4); no staff details and no staff lookup |
| Anything else (another host, `http`, another route, an altered path, plain text) | "This QR code is not an invoice from this app. Nothing was opened." Retry scans again |

## The server decides (AC1, AC2, AC5)

`salesInvoices.scanLookup` (`GET
/sales-invoice-official-receipt/invoices/{id}/scan`, new in DLV-3, additive)
answers only `{id}`. It requires the `/accounting/sales-invoice` grant, and
the invoice must be in the account's company and branch scope (the same rule
as `get`). The workspace headers grant nothing (P02).

| Answer | App |
| --- | --- |
| 200 with the same ID | Opens `/invoices/<id>`, which reads the facts with `salesInvoices.get` (INV-2) |
| 403 (no invoice grant; audited, `module sales-invoice`, entity "Sales invoice scan") | Denied: "Your account can’t open invoices in this workspace." |
| 400 or 404 (another company's or branch's invoice, an altered or unknown ID), or an answer for another ID | "This invoice can’t be opened in your current company and branch." Nothing about the invoice is shown |
| 5xx or no answer | Failed, with Retry |

The app asks the server even when the account lacks the key, so the server
decides and audits, as INV-1's register does. `get` is unchanged: the web
still uses it as a shared read.

## Without the camera (AC4)

When camera access is refused or there is no camera, the screen says so and
the "Invoice number" search stays. It opens the register filtered by that
number (`invoiceRegisterFiltersProvider`); the register's search box shows it.

## Store and privacy

- Android already declares `CAMERA` (INV-12), and iOS already has
  `NSCameraUsageDescription`.
- `mobile_scanner` decodes on the device: Apple Vision on iOS, and the
  bundled Google ML Kit barcode scanner on Android. No image leaves the
  phone. For the Play Data Safety form, ML Kit may send anonymous
  usage/diagnostic metrics to Google; record it there
  (`mobile-store-release`).
- **`pubspec.lock`:** only the `mobile_scanner` entry was added. The local
  Flutter SDK is older than the committed lock's, so a local `pub get`
  downgrades two iOS/macOS plugins; that drift is not committed.

## Tests

- `test/invoice_scan_test.dart`
- `integration_test/invoice_scan_test.dart` with
  `integration_test/support/invoice_scan_seed.mjs` (sandbox only)
- `apps/backend/test/invoice-scan.e2e-spec.ts` (harness only)
