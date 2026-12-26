# Email an invoice and show delivery history (DLV-2)

A buyer email is sent automatically the first time an eligible invoice is
posted. The app uses the saved customer email if the invoice field is blank.
The invoice's delivery history shows what happened to each attempt.

- The email contains the invoice PDF and a link to view the invoice.
- **Email sent** means the email transport accepted the message.
- **Email received** is recorded when the buyer clicks the invoice link in
  the email.
- **Email failed** means the send failed or the provider reported a bounce.
- **Invoice viewed** is recorded when the invoice opens through email, a QR
  code, or a direct link. The register shows the channel beside the status.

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

| Server value | Shown as     | Meaning shown                                                                                                            |
| ------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `pending`    | Pending      | Sending started. The outcome is pending.                                                                                 |
| `sent`       | Email sent   | The email transport accepted the message.                                                                                |
| `failed`     | Email failed | The attempt failed. The app shows the reason when recorded (`errorCategory`).                                             |
| `unknown`    | Unknown      | The outcome of this attempt is unknown.                                                                                  |

The history groups the events of one attempt (`attemptId`). It shows each
attempt's latest status, its start time in Philippine time, and the
recipient. A provider-reported failure appears as a separate **Email failed**
event at the time it was reported. History is fetched fresh each time.

## Manual resend (AC1, AC3, RF-3)

- **Confirmed first.** The dialog says the PDF and link go to the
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
    the send is this send, and settles it (sent or pending:
    confirmed; failed: refused).
  - Only when Check again finds nothing is **Send again** offered. It sends
    the same UUID and payload. If the first send was accepted, the server
    returns the answer it kept under that key and sends no second email.
- **403:** shows denied; the record is `refused`.

## Server (additive)

- The register can receive `buyerEmailReceived` separately from
  `buyerAccessModes`. On older servers, an email invoice opening also records
  that the emailed link was used.
- **Audit:** `sendToBuyer` (entity "Buyer invoice email") and
  `buyerDeliveryHistory` (entity "Buyer delivery history") carry the opt-in
  page-denial audit (`module sales-invoice`, `SetMetadata` form, as DLV-1).
- **No schema change.** The server's wire value for email accepted by the transport is `sent`;
  DOMAIN-MODEL now says so.

## Tests

- `test/buyer_email_test.dart`
- `integration_test/buyer_email_test.dart` with
  `integration_test/support/buyer_email_seed.mjs` (sandbox only; its Mailpit
  accepts the email)
- `apps/backend/test/buyer-email.e2e-spec.ts` (harness only; no SMTP there, so
  the attempt fails)

## Buyer access (DLV-5)

The same `buyerDeliveryHistory` answer records emailed link clicks
(`status: received`), successful invoice openings (`status: accessed`), and
shares (`status: created`).

- Under the email attempts, **Buyer access** lists **Email received** and
  **Invoice viewed**, newest first. Each view shows the channel and, when
  recorded, the format, either "Invoice page" (`html`) or "Invoice PDF"
  (`pdf`). Older views with an unknown channel show "Link / QR". Times are
  Manila. The first 10 are shown, then "Show all N".
- Nothing about a share (no token, no URL) is shown; shares only feed the
  active-link lookup (`buyer-link.md`, DLV-5).
- The group appears when the invoice has a recorded click or view. History
  is fetched fresh each time.
