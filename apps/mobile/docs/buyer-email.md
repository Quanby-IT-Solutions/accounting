# Email an invoice and show delivery history (DLV-2)

A user with `invoice.delivery.send` emails an issued invoice to the buyer,
and sees what happened to each attempt (guide M13).

- The email goes through the company's existing SMTP: the invoice PDF, plus
  a buyer link that expires in 7 days.
- SMTP accepted only means the mail server took the email. It is not proof
  it reached the buyer's inbox, and nothing in the app says "delivered".

## Who and where

- **Send:** `invoice.delivery.send`, which is write on `/accounting/sales-invoice`
  (the server's rule for `sendToBuyer`). Same key and eligibility as the buyer
  link (DLV-1): only for `canShareWithBuyer` (issued, electronic, not
  historical, paper or awaiting payment confirmation).
- **History:** `buyerDeliveryHistory` needs only the invoice grant
  (`invoice.register.view`).
- **Placement:** on the invoice detail, under the saved PDFs, so the PDFs
  stay in reach on a long invoice.
- **Availability:** `actionAvailability(..., invoice.delivery.send,
  revalidation:, history:)`. Sending waits while the delivery history loads
  or after it failed (P11).

## Delivery states (AC2)

| Server value | Shown as | Meaning shown |
| --- | --- | --- |
| `pending` | Pending | Sending started; the outcome is not recorded yet. |
| `sent` | SMTP accepted | The mail server accepted the email. That is not proof it reached the buyer's inbox. |
| `failed` | Failed | The email was not sent, plus the reason (`errorCategory`: the address, the email settings, the PDF, the mail server, …). |
| `unknown` | Unknown | The outcome of this attempt was not recorded. |

The history groups the events of one attempt (`attemptId`). It shows each
attempt's latest status, its start time in Philippine time, and the
recipient. It is read fresh every time and never cached.

## Sending (AC1, AC3, RF-3)

- **Confirmed first.** The dialog says the PDF and a 7-day link go to the
  buyer's address on file, once.
- **Saved first.** The `operation_record` (kind `invoice.email`, payload
  `{id}`) is saved before dispatch. Its UUID is the `Idempotency-Key`.
- **One call, one attempt.** The server records `pending`, then the outcome.
  The app then re-reads the history.
- **A 4xx is a failed attempt.** The server recorded it and refuses with a
  4xx. The app shows a fixed message, never the server's text, and the
  history shows the failure and its reason.
- **A timeout is unknown, never resent** (AC3):
  - The record is `unknown`, and the app offers **Check again**, not a
    resend.
  - Check again re-reads the history. A newer attempt than the one before
    the send is this send, and settles it (SMTP accepted or pending:
    confirmed; failed: refused).
  - Only when Check again finds nothing is **Send again** offered. It sends
    the same UUID and payload. If the first send was accepted, the server
    returns the answer it kept under that key and sends no second email.
- **403:** shows denied; the record is `refused`.

## Server (additive)

- No contract change.
- **Audit:** `sendToBuyer` (entity "Buyer invoice email") and
  `buyerDeliveryHistory` (entity "Buyer delivery history") carry the opt-in
  page-denial audit (`module sales-invoice`, `SetMetadata` form, as DLV-1).
- **No schema change.** The server's wire value for SMTP accepted is `sent`;
  DOMAIN-MODEL now says so.

## Tests

- `test/buyer_email_test.dart`
- `integration_test/buyer_email_test.dart` with
  `integration_test/support/buyer_email_seed.mjs` (sandbox only; its Mailpit
  accepts the email)
- `apps/backend/test/buyer-email.e2e-spec.ts` (harness only; no SMTP there, so
  the attempt fails)

## Buyer access (DLV-5)

The same `buyerDeliveryHistory` answer also records the buyer's openings
(`status: accessed`) and the shares made (`status: created`). Before DLV-5 the
app refused a history with either as malformed; now `parseBuyerHistory`
splits it into email events (shown as before), openings and shares.

- Under the email attempts, **Buyer access** lists the openings, newest
  first, with the web's words: "Link accessed", "QR accessed", "Email link
  accessed", "Link / QR accessed" (older records), otherwise "Invoice
  accessed". The format is "Invoice page" (`html`) or "Invoice PDF" (`pdf`)
  when the server records it. Times are Manila. The first 10 are shown, then
  "Show all N".
- Nothing about a share (no token, no URL) is shown; shares only feed the
  active-link lookup (`buyer-link.md`, DLV-5).
- No openings: no group. Still fresh, never cached.
