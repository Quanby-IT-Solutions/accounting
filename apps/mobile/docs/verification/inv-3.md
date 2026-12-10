# INV-3 verification record

Ticket: **INV-3 Retry document preparation** (Linear QUANBY-186,
`docs/mobile/TICKETS.md`). Dependency INV-2 is on `mobile-app` (`4ee66ff0`).
Branch `feature/QUANBY-186-inv-3-retry-document-preparation`, cut from
`origin/mobile-app`. Recorded 2026-12-10 on a Windows PC against the local
backend (`localhost:3000`) on a local Postgres database seeded with the demo
accounts. Test invoices were created through the API only, never in the
database. How it works: [`../invoice-detail.md`](../invoice-detail.md).

## Scope extracted from the ticket

- **User story:** a user with `invoice.document.retry` retries a failed PDF
  preparation, so the issued invoice gets its document without being issued
  again.
- **Capability key:** `invoice.document.retry` (write on
  `/accounting/sales-invoice`: page grant and not a read-only workspace).
- **Risky flow:** RF-4 Document preparation.
- **Endpoints:** `POST /accounting/documents/{id}/retry` (exists, unchanged),
  `GET /accounting/documents?invoiceId`.
- **Tables:** `transaction_documents` through the API only. No column was
  added and `schema.ts` is unchanged. No `db:push`, `db:migrate` or seed was
  run for this ticket.
- **Current → required:** before, a failed version showed "PDF preparation
  failed" with no action (INV-2 said "the explicit retry is INV-3"). Now a
  failed version has **Retry PDF preparation** for a user with write
  authority.

## Changes

- `lib/services/api/idempotency_interceptor.dart`: `WriteOperation.documentRetry`
  (`document.retry`, replay-safe).
- `lib/features/invoices/data/invoice_documents.dart`:
  `InvoiceDocumentsRepository.retry` and `DocumentRetryResult` (strict
  `ready`/`pending` parser, uuid-checked id, 70 s receive timeout on this
  request only).
- `lib/features/invoices/presentation/providers/document_retry_provider.dart`
  (+ `.g.dart`): busy ids, requested ids, unconfirmed ids and notices per
  invoice; reset on a workspace switch.
- `lib/features/invoices/presentation/screens/invoice_detail_screen.dart`:
  the button, progress and notice in `_VersionTile`.
- Docs: `invoice-detail.md`, `write-operations.md` (new `document.retry` row),
  this record.
- Tests: `test/invoice_document_retry_test.dart` (20 tests) and
  `apps/backend/test/document-archive-retry.e2e-spec.ts` (not run, see below).
- No backend production code, contract, schema or web change.

## Verdict per acceptance criterion

| #   | Criterion                                                                                   | Verdict                    | Proof |
| --- | ------------------------------------------------------------------------------------------- | -------------------------- | ----- |
| 1   | A `failed` version: Retry calls `POST …/retry` once, disabled until the answer, shows `pending` | PASS (unit, API, device) | **Unit:** `one tap sends one retry…`, `a double tap while busy sends nothing more`, `AC2: tap sends one retry, shows it as being prepared…` (one POST, button disabled while in flight, version shown as "PDF being prepared"). **API (local):** a posted invoice's versions fail naturally on this PC (`DOCUMENT_RENDER_OR_STORAGE_UNAVAILABLE`, no storage configured). `POST /api/v1/accounting/documents/{id}/retry` as the branch writer answers 201 `{"status":"pending"}`. **Device (Samsung SM A725F, Android 14):** as `branch-1@north` on `SI-B001-000000000001`, each of 3 failed versions shows "Document: PDF preparation failed" and a 48 dp Retry PDF preparation button (`04-detail-failed-versions.png`). One tap on "Issued" turned only that version into "Document: PDF being prepared" with "Retry requested. The record is saved; its PDF is being prepared." (`06-after-tap.png`, `07-after-answer.png`). The other two failed versions kept their button. The in-flight disabled state was too short to catch on a local backend; the unit tests cover it. |
| 2   | After a retry the invoice number, totals and payments are unchanged                         | PASS (API, device)          | Before and after the retries, `GET …/invoices/1`: `SI-B001-000000000001`, status `paid`, amount due `1120.00`, paid `1120.00`, balance `0.00`, 1 payment. Identical. No new saved version was created (4 before, 4 after). On the device the facts (Total due 1,120.00, Paid 1,120.00, Balance 0.00, Invoice: Paid) are the same before and after the tap (`05-facts-before.png`, `08-facts-after.png`). The backend e2e spec repeats this on the harness, not run here. |
| 3   | Read-only user or no `invoice.document.retry`: Retry hidden; forced call 403 and audited    | PASS (unit); 403 + audit and device check not reproducible locally | **Unit:** `AC3: no register grant, or a read-only workspace, shows no Retry` and `AC3: read-only workspace shows no Retry`; `a refusal is shown in fixed words and nothing else is sent`. **API:** the demo seed has no read-only or no-grant user, and making one needs a grant change, so a forced 403 and its `audit_logs` row were not reproduced. Scope refusals were: another branch's staff (`head-office@north`) and another company (`branch-1@south`) get 404 with no detail. The e2e spec covers the 403 (not run). |
| 4   | Lost answer: the next tap refreshes the list first and retries only if still `failed` (P08) | PASS (unit)                | **Unit:** `two lost answers leave it unconfirmed; the next tap reads the list…`, `after a lost answer, a version that is no longer failed is not…`, `a malformed answer is treated as unconfirmed`. **API replay:** see below. Not exercised on the device: cutting the connection mid-request would drop the wireless adb link, so the lost-answer path is covered by the unit tests only. |

## Replay (write register, same key)

Local backend, the branch writer, one failed version, one `Idempotency-Key`:

| Call                                   | Answer                                                    |
| -------------------------------------- | --------------------------------------------------------- |
| Retry, key K                           | 201 `{"status":"pending"}`                                |
| Retry again, same key K                | 201 `{"status":"pending"}` (the stored answer)            |
| Another document, same key K           | 409 `CONFLICT` "already used with different details"      |
| Unknown document id, new key           | 404 `NOT_FOUND`                                           |

The version's `attempts` stayed at 2 across all calls. Note: the archive
worker's backoff (`next_attempt_at`) was also active, so this run alone
doesn't prove that the first call processed and the replay did not. The
harness e2e (`document-archive-retry.e2e-spec.ts` › replay) checks the attempt
count for that.

`admin@north` (client administrator, all branches) also gets 201 on the same
document, so "All branches" does not block an explicit retry.

## Accessibility

- The button has a 48 dp minimum target and keeps its label at 200 % text
  (unit test `large text and a 48dp target`). The notice is a live region.
- Each version stays one semantics node with its document status.

## Device run

- Samsung `SM A725F` (Android 14, wireless adb), `adb reverse tcp:3000`,
  `flutter run --dart-define=API_BASE_URL=http://localhost:3000/api`, signed in
  as `branch-1@north` (North Branch). Screenshots are kept outside the repo in
  `C:\Users\USER\accounting-plans\qa\inv-3\`.
- A first launch failed with "not enough space on the disk" (C: had under
  0.3 GB). It was re-run after space was freed.
- On a local backend with no storage configured, every PDF version fails on its
  own, so the failed state is real, not faked. A retry cannot succeed here, so
  "ready after retry" was not seen. The version shows as being prepared, and the
  worker's backoff applies.
- Later runs raised every version's `attempts` (7 to 8) because the archive
  worker also retries on its own, so the counter alone can't show a single retry.

## Blockers and gaps

- **Not run on the device:** the lost-answer path (AC4) and the read-only and
  no-grant users (AC3). The seed has no such user and making one needs a grant
  change.
- **Backend e2e not run.** It needs the Docker harness, and Docker is not
  installed on this PC. No CI job runs backend e2e.
## Deviations from the plan, recorded

- `document.retry` is registered **replay-safe** (the plan proposed not
  replay-safe). Reason: the same key returns the stored answer, and the
  endpoint only re-runs the archive worker on an existing row, never the sale
  or payment. The local replay above agrees.
- The replay test is in the new `document-archive-retry.e2e-spec.ts`, not
  appended to `mobile-idempotency.e2e-spec.ts` as the ticket notes ask. No
  existing spec was edited.

## Final run (on this code)

| Check                                              | Result |
| -------------------------------------------------- | ------ |
| `dart format` (changed files)                      | 0 changed |
| `flutter analyze lib test`                         | No issues |
| `flutter test test/invoice_document_retry_test.dart` | 20 passed |
| `flutter test` (full, on the merged code)          | 414 passed, 2 failed: `analytics_identity_test` and `auth_hardening_test` compare CRLF line endings, a Windows checkout issue that predates this ticket |
| Backend e2e                                        | Not run (no Docker) |

## Not in this ticket

- QR copy generation (`/qr-copy`, DLV-3).