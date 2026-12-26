# Editing drafts and recovering saved-unposted invoices (INV-8)

Ticket: [QUANBY-179](https://linear.app/quanby/issue/QUANBY-179). Risky flow
RF-3 (write safety), F3, P08-P10.

## What the phone does

- **Recovery (AC1).** If `salesInvoices.create` answers with `status: "draft"`
  (saved but not posted), the repository raises `SavedUnpostedDraft(id)`. The
  editor keeps that record ID and switches to Save & Post. Create & Post is no
  longer offered, so a second invoice can't be made.
- **Edit (AC2).** `/invoices/:id/edit` loads the record fresh
  (`salesInvoices.get`). Save sends `salesInvoices.update`
  (`PATCH /sales-invoice-official-receipt/invoices/{id}`), which keeps the ID.
- **Save & Post (AC3).** Saves first only if the entries changed since the
  last save, then sends `salesInvoices.post` for the same record. If the post
  fails, the record ID and the entries stay, and the next tap posts the same
  record.
- **Posted (AC4, P10).** Posted, paid or partially paid invoices have no Edit
  action. The detail screen and the edit route say corrections go through a
  credit memo.
- **Refusal (AC5).** Without `invoice.post.write` the edit action is hidden and
  the route is refused. A forced update or post gets 403 from the server and is
  audited once (`Sales invoice draft` for update, `Sales invoice post` for
  post).

## Which drafts are eligible

INV-16 widened the list to every draft the web edits (`draftEditBlock`):
`status` draft, not historical (INV-19 edits those in their own form), no
manual paper serial, no offline reference or provisional number, the current
company and branch. Since INV-20 a group discount (`groupDiscountAllocation`
with allocations) opens too (`editorDraftBlock`), with the web's form.
Charge sales with due date and terms, line discounts and tax codes, free-text
lines, withholding and its split (INV-18), a statutory benefit, and every
invoice type (INV-17) open in the editor. INV-8's stricter `draftEditBlockOf`
is kept for its tests but no longer used. The full rules, including how a
recorded SC/PWD benefit is kept or reviewed, are in `invoice-draft-parity.md`.

The server's update replaces the invoice from the body, so the editor sends
back every fact it loaded: the sale, due date and terms, each line's tax
code, discount, VAT-inclusive flag and benefit exclusion, and the record's
terminal, business style, buyer email, send-on-post flag and cardholder
signature, which the editor does not show.

The Sales Channel field offers **Online store**, **Physical store**, and
**Unclassified** for system invoices. The choice is retained when a draft is
saved, reopened, or synced from offline capture. Choosing **Unclassified**
clears the channel on an existing draft. Historical invoices use their own
editor.

## Writes

Both writes are in the register (`write-operations.md`) and are never resent
automatically (`replaySafe: false`): `invoice.update` and `invoice.post`. Each
attempt is an `operation_record` saved before dispatch; its UUID is the
`Idempotency-Key`. After a lost answer only Try again resends, with the same
key and stored payload. INV-14's historical post stays keyless (see
`historical-records.md`).

## Test data

The API can't make a system-issued unposted draft: create posts a cash invoice
in the same transaction, and the QLegal paths post too. Seeding is not
allowed, so AC1-AC3 are covered by unit and widget tests
(`invoice_draft_edit_test.dart`, `invoice_draft_edit_controller_test.dart`).
AC4 can be checked on the device with any posted invoice.
