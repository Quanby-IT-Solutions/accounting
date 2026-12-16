# Buyer link (DLV-1)

For an issued electronic invoice, a user with `invoice.delivery.send` creates
a buyer link that does not expire (owner, 2026-12-17) and copies or shares it (guide M13, F7). Link
creation and email (DLV-2) are separate operations. The app never promises
permanent access.

## Where

- **Invoice detail** (`/invoices/:id`): "Create buyer link" (`BuyerLinkButton`),
  shown only when `canShareWithBuyer(invoice)`. This is the server's own rule
  (`buyerInvoiceIsShareable`): posted, paid or partly paid; electronic (not a
  draft, historical import or paper record); payment not awaiting
  confirmation.
- **Register row menu**: the INV-1 item "Share buyer link" on an issued
  electronic row runs the same flow (`createAndShowBuyerLink`).

Both take their availability from `actionAvailability(access,
invoice.delivery.send, revalidation:)`. The action is hidden without the key.
It is disabled, with the reason, in a read-only workspace or while access is
rechecked (WSP-4).

## The request

`POST /einvoice/buyer-link` with `{id}` (`einvoiceFunctional.createBuyerLink`).
The answer is `buyerUrl`, `expiresAt` and `invoiceNo`. `parseBuyerLink` accepts
only an `http(s)` URL with no credentials that ends in `/buyer-invoice/<token>`,
plus a valid expiry; anything else is a failure.

- **No `Idempotency-Key`.** The backend's idempotency receipt stores the whole
  answer, and so would store the bearer token in plain text, while
  `buyer_invoice_links` keeps only `token_hash` (P14). Write register: not
  replay-safe, never resent.
- **One request per tap.** A tap while one is on its way does nothing (P08).
- **Failures by status, never by text:**
  - 403: denied.
  - 400, 404 or 409: "This invoice can't be shared with a buyer."
  - Writes paused (WSP-4): checking.
  - No answer: "No link was confirmed… Each try makes a new link".
  - Anything else: failed.

## The sheet

`BuyerLinkSheet` shows:

- the link (selectable);
- "This link does not expire." (a link made before 2026-12-17 shows "Expires
  <Manila time>, Philippine time");
- the note that anyone with the link can view the invoice;
- **Copy link** (clipboard);
- **Share link** (OS share sheet, `share_plus`, the link as text, subject
  "Invoice <number>").

Copy and share go through `buyerLinkSharerProvider`.

## Never logged (AC2, P14)

The link is held only in memory, in `buyerLinkCreationProvider(invoiceId)`,
which starts over for every workspace. It is never cached. `BuyerLink.toString`
and `MalformedBuyerLink.toString` leave it out, and no failure message
includes it. If a link did reach a report, the scrubbers remove the token:

- `/buyer-invoice/<token>` path redaction in `sanitizeLogUrl` and
  `sanitizeExportUrl`;
- URL-keyed values (`buyerUrl`, `href`);
- free text in messages and exceptions;
- `buyerLinkUrl`.

`test/buyer_link_test.dart` covers Sentry events, breadcrumbs and analytics.

## Server

`createBuyerLink` requires `/accounting/sales-invoice`. A page-grant or
read-only refusal answers 403 and writes one `audit_logs` row
(`module sales-invoice`, entity "Buyer invoice link"; opt-in page-denial
audit on that handler only). A draft or other unshareable record answers 400.

## Tests

- `test/buyer_link_test.dart`: eligibility, parsing, scrubbers, the request
  without a key, the sheet, copy and share, every refusal, the never-resent
  failure branch, accessibility.
- `integration_test/buyer_link_test.dart` with
  `integration_test/support/buyer_link_seed.mjs` (sandbox only).
- `apps/backend/test/buyer-link.e2e-spec.ts` (harness only).

## QR codes (QR-1)

Owner request, 2026-12-13: the app showed no QR for an invoice.

- **Buyer QR.** `createBuyerLink` already answers with `buyerQrUrl`: the
  same invoice under its own token, so the server tells a scan from a tap.
  The buyer link sheet now draws it above the link ("Buyer QR code for
  invoice …"), as the web's Share invoice dialog does. It is held like the
  link: in memory only, never written as text, cached or logged. With no
  `buyerQrUrl`, or one that is not a buyer link, the sheet is the link
  alone.
- **Invoice QR (RON-413).** An issued invoice shows the row "Invoice QR
  code", as the web's side panel (`InvoiceCardQr`). Opening it on an invoice
  that can be shared (`canShareWithBuyer`) asks
  `GET /einvoice/printed-qr/{id}` (`einvoiceFunctional.printedInvoiceQr`,
  `no-store`) for the public address printed on the invoice and draws it with
  "Opens without sign-in". When the server answers `url: null`, or the
  invoice can't be shared (voided, for example), it draws the staff code,
  `https://<APP_LINK_HOSTS first host>/accounting/sales-invoice/scan/<id>`,
  with "Needs sign-in": the link grants nothing and the server decides
  (DLV-3). A failed load says so and offers "Try again"; a 403 shows denied.
  The row is hidden on a draft, and when there is neither a public code to
  ask for nor an `APP_LINK_HOSTS` host. The public address is a secret like
  the buyer link: it lives only in the open sheet, and is never written as
  text, cached, logged or put in an error (P14).
- **Drawing.** `QrCodeView` (`shared/widgets/display/qr_code_view.dart`),
  with the `qr` package (pure Dart, already locked through `pdf`): black
  on white with a four-module quiet zone in both themes
  (`BrandColors.qrInk`).
- **Tests:** `test/invoice_qr_test.dart`, `test/ron_413_public_qr_test.dart`.
  **Device (QR-1, before RON-413):** both codes seen on
  `emulator-5554` against the sandbox (run with
  `--dart-define=APP_LINK_HOSTS=demo.invoices.test`); not scanned with a
  second phone.
- No backend, contract or web change.

## The active link is shown again (DLV-5)

As on the web (`findActiveBuyerQrShare`), a tap on "Create buyer link"
first looks for the invoice's active link and shows it, and only makes a new
one when there is none:

1. Read `buyerDeliveryHistory` (fresh). Its `created` events are the shares
   the server recorded (one per channel, sharing the share's ID), with
   `expiresAt` and `canReveal`.
2. For each `qr` share, newest first, that the server can reveal and that
   has not expired on the phone's clock (`buyerLinkClockProvider`), ask
   `GET /einvoice/buyer-shares/{invoiceId}/{shareId}`
   (`einvoiceFunctional.getBuyerShare`, `no-store`). The first answer with a
   QR link and an expiry still in the future is shown, with its own expiry.
   `null` moves to the next share.
3. With none, `POST /einvoice/buyer-link` as before (one new link).

The revealed link follows every DLV-1 rule: held only in memory, never
cached, logged or put in an error (P14). A failure of the history or the
reveal fails the tap the same way (403 denied, no answer unconfirmed); no new
link is made then. The unconfirmed message now says a try shows the active
link again or makes a new one.

**Server:** `getBuyerShare` requires `/accounting/sales-invoice`; its
page-grant refusals are now audited (`module sales-invoice`, entity "Buyer
invoice share", `SetMetadata` form, DLV-5).

Tests: `test/buyer_access_reuse_test.dart`.
