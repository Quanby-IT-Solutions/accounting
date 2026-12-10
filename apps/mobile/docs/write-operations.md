# Write register (WSP-3)

Every write the mobile app sends is listed here before it may be resent
automatically (P08, P09, PRD D15). A row is **replay-safe** only when
`apps/backend/test/mobile-idempotency.e2e-spec.ts` proves it against the real
backend: the same key and body return the stored answer and take effect once,
and a changed body with the same key is refused with 409.

## How a registered write is sent

- **One key per intent.** The app makes a random UUID v4 (`newIdempotencyKey`,
  `lib/services/api/idempotency_interceptor.dart`). A retry of the same intent
  reuses it; a changed request is a new intent with a new key.
- **Header.** `IdempotencyInterceptor` adds `Idempotency-Key` to a write that
  carries a key in its options (`writeOptions`). The backend's global
  `IdempotencyInterceptor` stores the answer per user, company and key, in
  `gam_page_collections`, module `idempotency-receipts`.
- **Lost answer.** `sendWrite` resends once, with the same key, only when the
  operation is replay-safe and the answer was lost in transport (connection
  error or timeout with no response). A refusal, paused writes (WSP-4) or a
  second loss reach the screen.
- **After a failure,** the screen shows the server's current state. A retry
  tap keeps the same key until the server answers, so it is the same intent.
- **Never queued.** Nothing is stored and replayed later (P12).

## Rows

| Operation                | Endpoint                        | Body                                                          | Key                                     | Replay-safe                                                                                                                                                | Proof                                                     | Ticket |
| ------------------------ | ------------------------------- | ------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------ |
| `setup.skipStep`         | `POST /setup/skip-step`         | `{step}`                                                      | per step tapped                         | **Yes**: same key returns the stored state and the row is not written again; a different step with that key is a 409. The write itself is a set union.     | `mobile-idempotency.e2e-spec.ts` › setup.skipStep         | WSP-3  |
| `setup.finishOnboarding` | `POST /setup/finish-onboarding` | `{}`                                                          | per tap                                 | **Yes**: same key returns the stored answer; `finished_at` is set once (`COALESCE`), even under a new key.                                                 | `mobile-idempotency.e2e-spec.ts` › setup.finishOnboarding | WSP-3  |
| `setup.saveCompany`      | `POST /setup/save-step`         | `{step: "company", draft}` (the loaded record with the edits) | per edit, kept until the server answers | **Yes**: same key and body return the stored answer and the company is not updated again (`updated_at` unchanged); a changed draft with that key is a 409. | `mobile-idempotency.e2e-spec.ts` › setup.saveCompany      | SET-1  |
| `document.retry`         | `POST /accounting/documents/{id}/retry` | `{}` | per tap on a failed version | **Yes**: same key returns the stored answer (`ready` or `pending`) and the document is not processed again (attempt count unchanged). Retrying a PDF that is already ready only re-checks it. | `document-archive-retry.e2e-spec.ts` › replay | INV-3 |
| `customer.save`          | `POST /workspace-data/customers` | `{mode, id?, ...draft}` (the loaded record with the edits) | per save, kept until the server answers | **No**: not resent automatically. The replay test is written but has not run yet; a lost answer is shown, and the next Save tap sends the same key. | `mobile-idempotency.e2e-spec.ts` › customer.save | SET-7 |
| `catalog.save`           | `POST /workspace-data/products-services` | `{mode, id?, ...draft}` (the loaded record with the edits; account mappings and the statutory classification left out, so they stay as saved) | per save, kept until the server answers | **No**: not resent automatically. The replay test is written but has not run yet; a lost answer is shown, and the next Save tap sends the same key. | `mobile-idempotency.e2e-spec.ts` › catalog.save | SET-8 |


## Reads that lead to a write

The invoice customer and item pickers (INV-4, `/invoices/new`) only read
`GET /workspace-data/customers` and `GET /workspace-data/products-services`.
They send no write, so there is no row for them here (see
[`invoice-pickers.md`](invoice-pickers.md)).

## Adding a row

A later write ticket adds:

1. its operation to `WriteOperation` (with `replaySafe`);
2. a row here;
3. a replay test in `mobile-idempotency.e2e-spec.ts`;
4. its mutation to `apps/backend/test/setup-read-only.e2e-spec.ts` (or that
   ticket's read-only spec), proving a read-only workspace is refused (G08).

Leave `replaySafe` false until the replay test passes.
