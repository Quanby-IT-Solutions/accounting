# Create & Post a cash invoice (INV-6)

The new-invoice editor (`/invoices/new`, see [`invoice-editor.md`](invoice-editor.md))
ends with **Create & Post**. One tap saves and posts a cash invoice on the
server, exactly once (F3, P07 to P09, RF-3).

## Flow

1. **Preview first.** The button is on only when the server preview of the
   current entries is ready and the account holds `invoice.post.write`.
   Otherwise it is off, with the reason ("Your account can't post invoices in
   this workspace." or "Create & Post is available once the server preview is
   ready.").
2. **Saved before dispatch (AC1).** The tap writes an `operation_record` row
   (`lib/services/local_db/operation_records.dart`) in the user's encrypted
   `LocalDatabase(env,user)`. The row holds a new UUID, the kind
   `invoice.create`, the context (env, user, company, branch), the exact JSON
   payload and its SHA-256, the state `pending`, and `replay_safe` from the
   write register (false). Only then is the request sent.
3. **One request.** `POST /api/v1/sales-invoice-official-receipt/invoices`
   (`salesInvoices.create`) with `Idempotency-Key: <operation UUID>`. The body
   is the draft-save body the preview used, with the server's business date
   from the preview (P06). For a cash invoice the server saves and posts in
   one transaction and answers with the posted invoice.
4. **Locked while out.** The button shows "Posting..." and every entry is
   locked until the server answers.
5. **Posted.** The record becomes `confirmed` with the server's invoice ID.
   The form is replaced by the success screen: official number, invoice date,
   total due, **Open invoice** (`/invoices/{id}`, INV-2) and **New invoice**.
   The invoice register is refreshed.

## When it does not post

| What came back | Shown | Record | Entries |
| --- | --- | --- | --- |
| 400 with reasons (`data.fieldErrors` or `data.issues`) | "The server did not post this invoice..." and each reason | `refused` | kept, editable; the next tap is a new operation (new UUID) |
| 403 (no `invoice.post.write`; audited on the server) | "The server refused this invoice: your account can't post invoices here." | `refused` | kept |
| Other 4xx | the server's message | `refused` | kept |
| Lost answer (connection error, timeout), 408, 409 "already syncing", 429, 5xx, an unreadable 200 | **Outcome unknown**, with the record ID | `unknown` | kept and locked |

**Outcome unknown (AC4).** The invoice may or may not exist. The app keeps the
entries and the record ID, refreshes the invoice register and offers
**Open invoice register** and **Try again**. `invoice.create` is not
replay-safe in the register, so nothing is resent automatically. Try again is
the user's own tap: it sends the **same operation** again, with the same UUID
as its key and the stored payload, byte for byte. The server's
IdempotencyInterceptor then answers with the stored posted invoice (or 409
while the first request is still running), so a second invoice cannot be made.

A workspace switch asks first (unsaved changes). An answer that arrives after a
switch still settles its record but does not reach the new workspace's form.

## Server

- `salesInvoices.create` already refuses a user without the invoice page grant
  with 403 and audits it once ("Sales invoice draft", INV-4); INV-6 relies on
  that for AC5.
- The IdempotencyInterceptor now stores and replays oRPC answers; see
  [`write-operations.md`](write-operations.md#orpc-routes-inv-6).

## Not in INV-6

Charge sales (INV-7), draft edit and recovery after an unknown outcome across
an app restart (INV-8; the `operation_record` rows are kept for it), and
collections (COL-1).
