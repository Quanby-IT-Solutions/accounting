# Offline draft references and server invoice numbers

Offline entry creates a **draft**, not an issued sales invoice. New sales drafts
receive a provisional reference based on their recorded creation date and time:

```text
OFF-YYYYMMDD-HHmmssSSS-<32-character operation UUID>
```

For example, a draft captured at `2026-11-28T07:30:45.123Z` displays Philippine
time in its reference:

```text
OFF-20261128-153045123-E4F156D2657C4B0180A9B49A8D0A1320
```

The full operation UUID distinguishes drafts created in the same millisecond or
on different devices. The reference is generated once, saved with the draft, and
reused on every retry. A new draft cannot overwrite an existing local operation
with the same key. Device time is reported provenance, not an authenticated clock
or permission to backdate official issuance.

## What happens after reconnection

On the phone, open **Invoice** while signed in with the issuing branch selected
and let the app prepare its saved workspace. The offline form uses customers and
items saved during preparation. If you close the app, reopen **Invoice** to
resume offline work.

1. Pending local drafts are processed by recorded creation time, with the operation
   ID as a deterministic tie-breaker. Synchronization requires the app to be open,
   connectivity and an authenticated session for the original user and workspace.
   After local access expires, the app keeps the queue and verifies current
   access online before allowing it to be viewed or replayed.
2. The server validates the draft, current access and the creation-time/reference
   pair. That pair is allowed only for sales drafts and participates in the
   operation's request hash. Ordinary invoice create/update requests cannot supply
   or overwrite this provenance.
3. The existing server transaction assigns the **next available invoice serial**
   from the configured invoice series and saves the draft, original offline
   reference/time and synchronization receipt together. It remains a draft for
   normal online review/posting; synchronization does not record a payment.
4. A matching server acknowledgement maps the offline reference to the saved
   record and server invoice number. Retries replay the existing result rather
   than allocating another number. Unconfirmed requests remain pending; validation
   failures remain available for review and retry.
5. Both references and the device capture time remain visible in the synced queue,
   saved invoice details and newly captured invoice PDFs. Unsynced-draft exports
   retain the provisional reference and original capture time. The server invoice
   number stays the main document number; the offline reference is explicitly
   labeled as draft provenance.
6. Open the acknowledged draft from the queue to review and post it online.
   The invoice report shows the synchronized draft first and includes its amounts
   in sales totals after posting completes.

The server's existing `createdAt` remains its receipt/creation time. The separate
`offlineCreatedAt` preserves the reported device instant in UTC. The reference and
queue/PDF displays use Philippine time; saved details also expose the original UTC
instant for review. The server selects the Philippine electronic issuance day;
the device capture instant does not select or backdate that day.

The timestamp controls the offline reference and local queue order. It **does not
renumber previously issued invoices**. A late offline draft receives the next
available serial when accepted, with one exception (RON-355, owner decision
2026-12-15): **the invoice created first keeps the number**. When the offline
draft syncs, the server looks, in the same company, series branch code and invoice
type, for the lowest-numbered invoice created after the draft:

- If that invoice is still a **draft**, it moves to the next free number and the
  offline draft takes its number (reason `created_later`). Example: last number 9;
  an offline draft created at 9:30, an online draft created at 9:31 that synced
  first and got 10. When the offline draft syncs it gets 10 and the other draft
  becomes 11.
- If that invoice is already **posted**, it is never changed (P10); the offline
  draft takes the next free number (reason `posted_kept`). Online invoices are
  saved and posted in one step, so a draft that moves is in practice another
  offline draft.
- The phone's creation time is a claim. If it differs from the server's receive
  time by more than `OFFLINE_CREATED_AT_MAX_SKEW_HOURS` (default 24), it is
  ignored and the draft counts as created when received (reason
  `clock_skew_ignored`).

This happens in the draft's creation transaction, under the series counter lock,
and the counter moves once: no gap and no duplicate. Every change writes one
`audit_logs` row in that transaction (module `sales-invoice`, entity
`Invoice number change`, RON-356). Repeating the same operation returns the same
draft (with its current number) and writes nothing. There is no way to void,
retire or release a number. Existing invoice series limits, locking and
validation still apply.

## Older queued drafts and deployment

An already-attempted live request can commit before its response is lost. The
browser reports that outcome as unconfirmed and keeps invoice form values for
review. Refresh the invoice list before creating another invoice. The failed
response is not converted into a fresh offline operation or automatically
retried. Known-offline drafts are saved before dispatch and keep their stable
operation keys when synchronized.

Existing queued drafts have no reliable indication that a prior upload was
attempted or committed. Their request bodies and hashes remain unchanged. They
are not silently upgraded to the new protocol, and missing server provenance is
not reconstructed from today's data. Existing invoices retain null offline
reference/time values; their serials and dates are not rewritten.

The existing database must already support the offline metadata used by the
application. Capability checks reject unsupported operations. This invoice-only
branch does not apply schema changes or backfill existing business records.

The legacy serial-sync endpoint also retains the exact number allocated by the
normal invoice creation transaction, including its configured prefix. Its client
watermark and numeric provisional value cannot allocate, reorder or rewind a
server series. It acknowledges only the target record; it never rewrites the
number or receipt number of that record or another invoice. Existing adjustment
notices remain available as historical evidence; a provisional-draft mapping
does not create a new renumbering notice.

New serial-sync requests bind the operation ID to the original actor, payload and
device capture details using the existing request-hash field. The initial draft
creation stores that hash; a subsequent target-row transaction records the sync
acknowledgement. An interruption between these steps is recovered by replaying
the same request. A request with conflicting details is rejected. Older records
without a verifiable request hash require review of the existing record; the
server does not infer or replace their original request from a retry.

The browser must retain its local data until synchronization is confirmed.
Deleting drafts, clearing browser storage or confirming sign-out cleanup can
remove unsynchronized work. This feature does not add a browser-closed background
delivery service or guarantee that a device's clock is accurate.

## Official offline issuance is a separate capability

A timestamped draft reference is not an authorized offline invoice serial or a
reserved official number range. It must not be presented to the buyer as an issued
sales invoice.

[RMO 24-2023](https://bir-cdn.bir.gov.ph/local/pdf/RMO%20No.%2024-2023%20Digest%20FINAL.pdf)
describes running serials and a transaction-reference series distinct from invoice
numbers. [RMC 98-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf)
requires issued electronic invoices to remain unaltered. Its downtime provisions
call for BIR-authorized manual invoices when electronic issuance is prevented,
followed by corresponding electronic invoices referencing those manual numbers
after restoration. This draft-reference feature does not implement that separate
manual-invoice replacement process or establish regulatory approval.
