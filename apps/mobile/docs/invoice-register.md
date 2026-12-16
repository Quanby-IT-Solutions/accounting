# Invoice register (INV-1)

The Invoices tab lists the workspace's invoices from the server, newest first, page by page (M06). It has a search and status, source and date filters, and shows each invoice's number, date, buyer, branch, source, status, saved total and balance.

## Where the rows come from

- **The endpoint.** Rows come from `salesInvoices.list` (`GET /api/v1/sales-invoice-official-receipt/invoices`) in **register mode**, that is with `limit` (25 per page) and `offset`. The legacy "official receipt" in the path doesn't change what a primary invoice is.
- **Server-side filtering.** In register mode the server:
  - pages the result;
  - applies `status`, `source` and `from`/`to` (Philippine dates, as the invoice report);
  - applies `search`: invoice, receipt or transaction number, status, customer ID and buyer name.
- **Two extra fields per row:** `source` and `buyerName`.
- **Unchanged default.** Without `limit` the list behaves exactly as before (the web uses it that way).
- **Workspace scope.** The company and branch come from the workspace headers. Staff see only their assigned branch.
- **Values as sent.**
  - Numbers are strings, leading zeros kept (`0000770001`). A draft without an invoice number shows its document number.
  - Totals (`totalAmountDue`) and balances (`balanceDue`) are decimal strings, shown with `formatMoney` (P05). Malformed values fail the page; they are never guessed.
- **Credits (RON-408).** A row with posted credit memos carries `creditedAmount`, the server's sum. The row shows "Credited ₱…" under the total and a tag: "Credited" when the credits reach the invoice's `netAmount` (VAT included, before withholding; the web's `registerCreditLabel`), otherwise "Partly credited". They are compared in exact cents (P05). The total and the status don't change. Without the field, as on a page saved by an older version, the row shows nothing.
- **Infinite scroll.** The next page loads as the list nears its end. A failed page keeps the rows above it and offers Retry; the end of the list says so.

## Sources

`source` is decided by the server and shown as a label on every row, in this order of precedence:

| Source       | Rule (server)                              | Label             |
| ------------ | ------------------------------------------ | ----------------- |
| `historical` | `record_origin = 'historical'`             | Historical import |
| `manual`     | a `manual_serial` (paper invoice recovery) | Paper (manual)    |
| `draft`      | `status = 'draft'`                         | Draft             |
| `electronic` | everything else                            | Electronic        |

A visible row is not automatically eligible for any action:

- Only an **issued electronic** row (source `electronic`, and status posted, paid, partially paid or refunded) can show credit (CRD-2), buyer link (DLV-1) or email (DLV-2).
- Each of those still needs its key: `credit.memo.request` or `invoice.delivery.send`.
- A read-only workspace shows them disabled with the reason.
- Draft, historical and paper rows, and void or cancelled ones, show none of them (`registerRowActions`).

## Opening a row

A row, or an old link `/invoices/:id`, opens with `salesInvoices.get`. The server checks the company and the branch. An invoice from another branch is refused with **404** ("not found in this company and branch workspace"; the server does not confirm it exists), and the app shows the denied state. The detail and its saved PDFs are described in [`invoice-detail.md`](invoice-detail.md) (INV-2).

## Access

- **The tab** shows with `invoice.register.view` (the `/accounting/sales-invoice` grant).
- **Register mode** is checked by the server against `/accounting/sales-invoice` **or** `/accounting/credit-memo` (the web pages that list invoices). A refusal is **403**, and one masked `audit_logs` row is written:
  - `module = sales-invoices`, `outcome = denied`;
  - the required grants are stored, but not the filters.
- **The unpaged list** stays a shared read, as before (an existing backend spec keeps it unguarded). This is a known pre-existing gap, recorded in the verification record.
- **Without the key,** a link to the register still asks the server, which decides and audits. The app shows only the denied state, whatever the answer.

## Cache (WSP-2)

- **What is saved.** The live first page for the current filters goes into the encrypted workspace cache: a `cache_entry` row keyed by the filters.
- **When it shows:**
  - while a fresh page loads, marked "Showing the saved first page while it refreshes";
  - when there is no connection, marked "You’re offline. Showing the first page saved …", with Retry.
- **Never otherwise.** Cached rows have no actions. A refused register never shows them. The cache is purged with the workspace (switch, sign-out, access loss).

## Tests

| What                                                                                                                                                                                                                                                                                                  | Where                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Rows, query, source rules, row actions, cache save and refusal, every acceptance criterion through the screen, offline cached page, accessibility (row read as one sentence, labelled filters, keyboard, 320 px at 200 % text)                                                                        | `test/invoice_register_test.dart`                            |
| Credited and partly credited rows, the withholding case, exact cents, older saved rows, 360x640 at 200 % text | `test/ron_408_credited_tag_test.dart` |
| On a device against the sandbox (seeded with `integration_test/support/register_seed.sql`): paged rows, every source labelled, filters applied by the server, actions only on the electronic row, cached page offline, another branch's invoice refused, register refused with 403 without the grants | `integration_test/invoice_register_test.dart`                |
| Backend: paging and order, filters and search in the query, source and buyer, staff branch scope, another branch's invoice is 404, 403 with one audit row without the grants, unpaged list unchanged                                                                                                  | `apps/backend/test/invoice-register.e2e-spec.ts`             |
| Contract: new input and output fields optional and bounded                                                                                                                                                                                                                                            | `packages/contracts/test/invoice-register-contract.test.mjs` |

## Row layout (UIUX-P4)

- An invoice number is never cut. When it would not fit beside the total, it
  takes the row's whole width and the total and status sit under it, at the
  right edge (`EntityRowTile`).
- The status is a pill with a word and an icon.
- New invoice is the only button (UX-021). Post invoice is in the title's ⋯
  menu, with the same gating; when it can't be used (read-only, All branches,
  access being rechecked) it is disabled there with the reason under it. Both
  open the same editor.
- Opening an invoice moves along the shared axis; with reduced motion it
  just opens.
