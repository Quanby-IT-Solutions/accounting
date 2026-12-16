# Credit memos and refunds (CRD-1, RON-415, RON-407)

The Credit Memos tab (`/credit-memos`) is the web's Credit Memo page: what it
is for, the CWT note, "New credit memo", "View template" and the register of
the workspace's credit memos. One invoice's credits and refunds open from a
memo's menu.

## Who sees it

`credit.memo.view` is either invoice grant, `/accounting/sales-invoice` or
`/accounting/sales-invoice-official-receipt`. This is the server's rule:
`InvoiceCreditsController` requires `/accounting/sales-invoice`, which
`isRouteAllowedByUser` opens for either grant. The web opens its Credit Memo
page the same way. The `/accounting/credit-memo` grant alone opens nothing
(`docs/DOMAIN-MODEL.md`, capability table). The write keys
(`credit.memo.request`, `approve`, `post`, `credit.refund.manage`) are
unchanged and belong to their own tickets.

## Screens

| Route | Screen | Data |
| --- | --- | --- |
| `/credit-memos` | `CreditMemosScreen`: the register, with a search | `GET /invoice-credits` with no invoice (see "Credit memo register" below) |
| `/credit-memos/memos/:memoId` | `CreditMemoDocumentScreen`: one memo as its document | see "A memo as its document" below |
| `/credit-memos/invoices/:id` | `InvoiceCreditsScreen`: credit memos, refunds and the credit writes | `GET /invoice-credits?salesInvoiceId=` (`invoiceCredits.listCreditMemos`) and `GET /invoice-credits/refunds?salesInvoiceId=` (`listRefunds`) |
| `/credit-memos/invoices/:id/memos/:memoId` | `CreditMemoDetailScreen`: one memo's facts | the memo history just loaded (there is no single-memo read) |
| `/credit-memos/memos/:memoId/pdf` | `CreditMemoPdfScreen`: full-screen PDF, share and print | `GET /invoice-credits/{id}/pdf` (`creditMemoPdf`); base64 decoded, checked to be a `%PDF-` file, shown with INV-2's `PdfPages` |

`GET /invoice-credits/refunds` answers one invoice only, so there is no list
of every refund. Each memo and refund row shows its status
(a memo: Not posted, Posted or Rejected; a refund: Pending, Approved,
Rejected or Posted) and the source
invoice number (`originalReceiptNo`, leading zeros kept). Amounts are decimal
strings shown with `formatMoney`; a number where money is expected fails the
whole answer (P05). Instants (requested, posted) are shown as Manila wall
time.

## Writes wait for the histories (AC2, P11, RF-7)

`InvoiceCreditsScreen` shows "New credit memo" (CRD-2) and "Record refund"
(CRD-5). Each takes its availability from
`actionAvailability(access, key, revalidation:, history:)`.
`creditHistoryReadiness(memos, refunds)` is `loading` while either history
loads or reloads, `failed` when either failed, and `ready` only when both are
settled. For every key in `creditWriteCapabilities`, a loading or failed
history gives `historyLoading` or `historyFailed`, so the action is disabled
and its reason is shown (`historyLoadingReason`, `historyFailedReason`). A
missing grant still hides the action, and a read-only workspace still says
read-only. A reload shows the loading state, not the earlier rows. Until
their tickets land, an enabled action only says when it arrives.

## PDF (AC3)

Only a posted memo with its issued document (`postingStatus = posted` and an
`adjustmentDocumentId`) offers "Open credit memo PDF". An unposted memo says
it has no PDF and asks for none. The PDF is never cached and never rendered
on the device: the bytes are the server's. A 403 or 404 shows denied.

## Refusals (AC4)

Without `credit.memo.view` the tab is hidden, and an old link shows denied
without asking the server. If the server refuses a history (403 or 404), the
screen shows only denied. A forced read gets 403. Each such refusal of
`listCreditMemos`, `listRefunds` or `creditMemoPdf` is audited once in
`audit_logs` (`module invoice-credits`, `action read`; opt-in page-denial
audit on the three read handlers). The writes are not marked.

## Not cached

Credit histories are financial state that must be fresh. They are not
written to `WorkspaceCacheStore`, and offline shows the offline state
(P12: credits never work offline).

## Tests

- `test/credit_history_test.dart`: capability rule, history readiness,
  parsing, requests, every screen state, search, PDF, accessibility.
- `integration_test/credit_history_test.dart` with
  `integration_test/support/credits_seed.mjs` (sandbox only).
- `apps/backend/test/invoice-credits-view.e2e-spec.ts` (harness only).

## Facts (UIUX-P4)

- A memo's or refund's Status is a pill with a word and an icon; the other
  facts are `FactRow`s, with values at the right edge.
- Not changed: in the history rows the status is part of the title
  ("RET-… · Posted"), which the tests read.

## Credit memo JSON (CRD-7)

A posted memo's detail offers "Download credit memo data (JSON)"
(`GET /invoice-credits/{id}/json`, `credit.memo.view`), as the web's credit
panel does. See [`invoice-data-downloads.md`](invoice-data-downloads.md).

## Credit memo register (CRD-8, RON-415)

The register is the tab itself. `/credit-memos/register`, its address before
RON-415, redirects to `/credit-memos`. The By invoice view, the list of issued
invoices, the summary figures, the status chips and the month groups were
removed: the web has none of them.

- **Data:** `GET /invoice-credits` with no invoice (`listCreditMemos`), and
  `branchId` in a branch workspace; the app keeps only that branch's memos,
  as the web does. In All branches it is the company's register. Fresh
  (`no-store`) and never cached; pull to refresh reads it again.
- **Search** is on the phone, over the loaded rows, as on the web: memo
  number (or return number), return number, original invoice number and
  customer, ignoring case. It never asks the server again.
- **Each row:** memo number (the document number once posted, else the
  return number), customer, original invoice number and memo date (Manila:
  the day it was posted, else the day it was requested), the memo kind, the
  total (`formatMoney`) and the status ("Not posted", "Posted", "Rejected").
  A tap opens the memo as its document. The row's menu has "View" and "Credits and refunds",
  which opens the original invoice's credits (`/credit-memos/invoices/:id`).
  "Show more credit memos" pages the loaded list.
- **New credit memo** opens the form (`/credit-memos/new`), where the issued
  invoice is picked ([`credit-request.md`](credit-request.md)).
- On an expanded window a memo, or an invoice's credits, opens beside the
  register (RON-382).
- **Access:** `credit.memo.view`, the same rule and the same audited
  `listCreditMemos` handler as CRD-1. 403/404 shows denied with no rows.

## A memo as its document (RON-407)

A register row, or its "View", opens `/credit-memos/memos/:memoId`, the web's
credit memo dialog. The memo comes from the register just loaded.

| The memo | Shows | Offers |
| --- | --- | --- |
| Posted | The issued PDF (`creditMemoPdf`), the server's bytes | Share or save, Print |
| Not posted | "Not posted yet. It has no official number." and a draft page (`CreditMemoPaper`) with a blank issue date | "Post or reject", which opens `/credit-memos/invoices/:id/memos/:memoId`; not in a read-only workspace |
| Rejected | "Rejected. This credit memo was never issued." and the draft page with no resulting balance | Nothing |

- **One read per opening.** The server audits every read of an issued memo, so
  a live update, a register refresh or a recheck of access doesn't read the
  open PDF again. Access taken away closes it.
- The draft page is drawn from `GET /invoice-credits/source`, the invoice line
  the memo credits (`salesInvoices.get`) and the company's template logo, with
  the memo's own amount and VAT. A missing line is a failed load.
- A failed load says "This credit memo could not be loaded." with Try again;
  403 and 404 show denied.
- "Credits and refunds" stays a separate action of the row. The memo's facts,
  its JSON download and the refunds are there.

## Credit memo template (CRD-9)

"View template" opens `/credit-memos/template` (`CreditMemoTemplateScreen`),
the web's "Preview template" dialog: the company's credit memo layout with
example data.

- **Data:** `GET /adjustment-documents/credit-memo-template.pdf`
  (`invoiceCredits.creditMemoTemplatePreview`), `Accept: application/pdf`,
  `no-store`. The answer must be `application/pdf`, not the offline worker's
  stand-in (`x-qacctg-offline-data: 1`), and start with `%PDF-`; anything
  else is failed with Retry. The bytes are shown unchanged with `PdfPages`,
  with share and print (`credit-memo-template.pdf`) through
  `pdfPlatformProvider`. Never cached.
- The screen says it is the layout with example data, not a credit memo.
- **Access:** shown with `credit.memo.view`; the server requires
  `/accounting/sales-invoice`. A refusal shows denied and is audited
  (`module invoice-credits`, entity "Credit memo template", `SetMetadata`
  form, added with CRD-9).

Tests: `test/credit_memo_register_test.dart`,
`test/credit_memo_document_test.dart`;
`apps/backend/src/modules/v1/einvoice-functional/parity-round2-audit.spec.ts`
for the audit marker.
