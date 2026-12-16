# Historical invoice records (INV-14)

The editor's historical mode records **evidence of a past sale** (M29). It is
opened from the new-invoice editor ("Record a historical invoice instead") at
`/invoices/historical/new`.

## What it saves

**Save Historical Draft** is `salesInvoices.create`
(`POST /sales-invoice-official-receipt/invoices`) with
`recordOrigin: "historical"`. The body carries:

- the source customer (name, TIN, address), as written on the source;
- the evidence type (`client_ledger_extract` or `original_invoice`) and the
  source reference (workbook, sheet and cell, or where the original is kept);
- the original invoice number and date, and the seller's VAT registration on
  the original;
- the source lines (description, quantity, unit price, discount, recorded tax
  treatment, recorded VAT). Amounts are sent as typed; the server keeps the
  source precision or refuses it.

Both `historicalFactsConfirmed` and `historicalReceivableConfirmed` are always
`false` (AC1): mobile has no evidence-confirmation step (out of scope for
INV-14), exactly like the web editor today. No current adjustments
(withholding, SC/PWD, extra VAT) are sent; the server refuses them for
historical capture. No catalog item is linked: the server requires source
descriptions.

The write is saved on the phone first (`operation_record`, `invoice.create`)
and sent once with its UUID as `Idempotency-Key`, as in INV-6. A lost answer
shows **Outcome unknown**; only the user's **Try again** resends, with the same
key and stored payload. `invoice.create` is not replay-safe, so nothing is sent
automatically.

## What the server does

- The record stays a **draft** with no new official number (the original number
  is kept as recorded), no payment, no journal entry and no electronic issue
  (AC4). `create` never auto-posts a historical record.
- A user without `invoice.draft.write` gets 403 and one audit row (module
  `sales-invoice`, "Sales invoice draft"), with no body copied (AC5; INV-4).
- The register and the invoice detail show the record as **Historical import**.
  Share buyer link, Email to buyer and credit memo actions are never offered
  for it (AC3; INV-1).

## Posting

The saved view has a **Post** button (AC2). The server's guard refuses an
unconfirmed historical draft with a 400 until the original invoice evidence,
the seller's VAT status, the facts and the outstanding balance are confirmed.
The app shows the server's reason: "Historical records remain unconfirmed
drafts until original invoice, VAT and outstanding-balance facts are
reviewed." Nothing is written by a refused post.

The post attempt is **not in the write register** and is sent **without an
`Idempotency-Key`**, once per tap, never resent. Why: the register's list of
not-replay-safe writes is asserted exactly by `setup_readiness_test.dart`
(an existing test, which INV-14 may not edit), and a replay e2e can't run
without Docker. Repeating the tap is harmless: the post is keyed by the record
ID, the server returns an already posted invoice unchanged, and a refused
historical post changes nothing. INV-8 owns the real draft post and its
register row.

## Editing a saved record (INV-19)

A historical draft's detail offers **Edit historical record**
(`/invoices/historical/:id/edit`, with `invoice.draft.write`). The screen reads
the record fresh (`GET .../invoices/{id}`, `no-store`) and opens it only when
it is a draft, `recordOrigin: "historical"`, of the current company
(`historicalEditBlock`); anything else shows why. The form is the INV-14 form
filled from the record (`parseHistoricalDraft`), and **Save changes** is
offered only after a change.

Save is `salesInvoices.update` (`PATCH .../invoices/{id}`) with the INV-14
body plus `id` and the record's `terminalId` and `customerId`, as the web's
edit sends them. It is the registered `invoice.update` write (not
replay-safe): the `operation_record` is saved first and its UUID is the
`Idempotency-Key`; a lost answer shows Outcome unknown and only Try again
resends the same key and payload. The record stays an unconfirmed draft.

The form also shows the invoice type (INV-17): Sales, Service or Commercial
invoice for an original invoice, and "Unconfirmed" for a ledger extract
("The ledger does not establish whether the original was an invoice or an
official receipt."), as the web shows it.

## Not in INV-14 or INV-19

An evidence-confirmation workflow (it needs its own reviewed feature),
offline capture, and buyer sharing.

## Tests

`test/historical_record_test.dart` (body, controller, repository, saved view);
`test/inv19_historical_edit_test.dart` (load, eligibility, update);
backend `historical-capture-body.spec.ts` (the same fixture through the
server's schema and rules); `historical-invoice-capture.e2e-spec.ts` (written,
not run: no Docker).
