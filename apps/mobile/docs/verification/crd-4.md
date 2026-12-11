# CRD-4 verification record

- **Ticket:** CRD-4 Post a credit memo and open its PDF
  (`docs/mobile/TICKETS.md`, item 46).
- **Dependency:** CRD-3 (`d1e6be97`), already done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../credit-post.md`](../credit-post.md).

## Owner decisions (2026-12-11, all asked before any code was written)

- **Capability: "Align with server".** `credit.memo.post` is now write on
  either invoice grant, the server's rule for `postCreditMemo`. It was write
  on `/accounting/credit-memo`. The DOMAIN-MODEL row was updated.
- **Audit: "Mark postCreditMemo".** The opt-in page-denial marker is on that
  handler only. No contract or schema change.
- **Write safety: "operation_record, refresh then same key".**
  - The `operation_record` (UUID and `{id}`) is saved first, and that UUID is
    the key.
  - The post is never resent automatically (`creditMemoPost`, not
    replay-safe).
  - After a lost answer, the histories are re-read first: posted settles it,
    otherwise Try again re-reads and then resends the same UUID and payload.
  - Proof: the new `credit-post.e2e-spec.ts`. `mobile-idempotency.e2e-spec.ts`
    is unmodified.
- **UI: "Confirm, then open PDF".** An approved memo's detail shows "Post
  credit memo" with a confirmation. On success the PDF screen opens, and the
  detail shows Posted with the document number.
- **Existing test (approved):** `test/setup_readiness_test.dart` › the list
  of writes that are not replay-safe now ends with
  `WriteOperation.creditMemoPost`, marked "CRD-4 (approved by the user,
  Dec 11)". Nothing else in it changed.

## Scope extracted from the ticket

- **User story:** a user with `credit.memo.post` posts an approved memo and
  sees its PDF, so the correction is issued exactly once.
- **Risky flows:**
  - **RF-3 Write safety:** persist → dispatch once; unknown → refresh →
    same UUID.
  - **RF-4 Document preparation:** the CRD-1 PDF screen's
    pending/failed/denied states, never a local rebuild.
  - **RF-7 Credit and refund caps:** the server rechecks caps on post, and
    writes pause while the histories refresh.
- **Out of scope:** refunds (CRD-5, CRD-6).
- **Endpoints:** `invoiceCredits.postCreditMemo` and `creditMemoPdf`.
- **Tables:**
  - `sales_returns`: `returned_at`, `reversal_journal_entry_id`.
  - `adjustment_documents`: `document_no`, `source_module`,
    `source_record_id`, `canonical_journal_entry_id`.
  - `operation_record` (local).
  - No column was added.
- **Current → required:**
  - Before: an approved memo had no post action, and a refused post was not
    audited.
  - Now: post once with the saved operation, the PDF opens, refresh before
    any retry, and the 403 is audited.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | An `approved` memo, when posted: `postCreditMemo` returns `posted` with its number, and the memo PDF opens | PASS | **Widget:** the confirmation says it can't be undone, and Cancel sends nothing. When the request arrives, the operation is already saved (`pending`, kind `credit.post`, payload `{id: 3}`, key = its UUID). The app shows "Credit memo posted as CM-000003." and the PDF screen opens. Back on the detail: "Status, Posted", "Credit memo document, CM-000003", no post action. **Backend e2e:** 200 `posted` with `adjustmentDocumentNo`, and `creditMemoPdf` returns `%PDF-`. **Device:** staff post memo 3 (one POST, 200), the PDF screen shows the server's `%PDF-` bytes, the memo lists `posted` with its number, and the operation record is `confirmed` with ID 3. |
| 2 | A lost post answer: on retry the app refreshes first; a repeated post produces no second journal or document (API test) | PASS | **Widget:** a lost answer is not resent (1 POST). The history is re-read: if posted, the operation is confirmed and the PDF opens with no second POST; if not, "Check and try again" reads the history before resending the same key and body (2 POSTs, 1 key, 1 body). **Red check:** removing the refresh-first step makes both AC2 tests fail (7 passed, 2 failed); restored, all 9 pass. **Backend e2e:** the same key returns the identical answer, and a new key returns the posted memo with the same number. There is still exactly 1 `gl_journal_entries` row and 1 `adjustment_documents` row. **Device:** re-posting memo 3 with the same key gives 200 and the same number. The SELECT shows memo 3 with 1 journal and 1 document. |
| 3 | The original invoice, viewed after posting, keeps its saved facts (P10) | PASS | **Backend e2e:** `salesInvoices.get` facts (number, date, lines, gross, discount, VAT, net, withholding, total) and every `sales_invoice_line` column (including `updated_at`) are identical before and after. **Device:** the same facts, read through the app's client before and after, are identical. **Widget:** the only non-GET request is the post itself. Note: the server updates the invoice's `balance_due` and `status` to follow the credit; those are not saved facts of the issued invoice. |
| 4 | Without `credit.memo.post`, forcing a post gets 403 (audited) | PASS | **Unit:** the key holds with either invoice grant; the credit-memo grant alone, or a read-only workspace, has none. **Widget:** credit-memo only shows no post. Read-only shows it disabled with the reason. A server 403 shows denied, the operation is `refused`, and no PDF opens. **Backend e2e:** 403, no journal or document, and exactly one audit row. **Device:** with the invoice grants removed, the memo shows denied, and a forced post gets 403. The SELECT is below. |

### Read-only SELECTs (sandbox Postgres)

```sql
SELECT a.action, a.module, a.entity_name, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.module = 'invoice-credits' AND a.new_values->>'outcome' = 'denied' ORDER BY a.id;
```

| action | module | entity_name | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| update | invoice-credits | Credit memo | t | t | denied | 403 | POST | /api/v1/invoice-credits/2/post | ["/accounting/sales-invoice"] |

Posting per memo (journal and document counts by `source_module = 'sales-returns'`):

| memo | posted | journals | documents | note |
| --- | --- | --- | --- | --- |
| 1 | f | 0 | 0 | run 1's memo; that run failed before the tap (below) |
| 2 | f | 0 | 0 | the denied target |
| 3 | t | 1 | 1 | posted in run 2, then re-posted with the same key |
| 4 | f | 0 | 0 | run 2's denied target (unused) |

## Device run notes

| Run | Seed | Result |
| --- | --- | --- |
| 1 | Invoice 1 | AC4 passed. AC1–AC3 failed: the test found "Post credit memo", scrolled to it, and the tap then found no widget |
| 2 (AC1–AC3 only) | Invoice 2 (fresh) | Passed. The test now checks for the button again after scrolling and before tapping, printing the screen if it's gone |

- **Why I treat run 1 as a test timing issue:** logcat had 0 Flutter errors,
  both histories had loaded (200), and the memo was never posted (memo 1
  above).
- **Logcat:** run 1's logcat covers both tests. Run 2's logcat was not
  captured separately.

## Accessibility (widget tests)

- **Keyboard:** Tab reaches "Post credit memo".
- **Layout:** no overflow at 320 px with 200 % text, on the detail or in the
  confirmation. The detail sits under a `ColoredBox`, as in the shell.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible and announced (live region).
- **Irreversible action:** the post asks for confirmation and says what it
  does.

## Console and network (owner's standing rule)

- **Logcat (run 1):** 0 Flutter errors or exceptions, and 0 matches for
  `Idempotency-Key`, `session_token` or `base64`.
- **Network, deliberate non-2xx only:**
  - `POST /invoice-credits/2/post` 403: AC4, forced.
  - `GET /invoice-reports` 403: the dashboard without the invoice grants.
  - Everything else is 200.

## Web

- The web's credit panel calls `postCreditMemo`.
- The only server change is the opt-in audit marker, which writes a row on a
  refusal. The answers are unchanged.
- `apps/web` and the contracts are unchanged, so no page check was run.

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`
  (ACC-6 `self-profile` import), `global-api-errors` (INV-6),
  `invoice-pdf-export` (2), `password-reset-http`. Jest passed: 216 suites,
  3220 tests.
- **`flutter test`:** `password_recovery_test.dart` › "a disallowed launch
  link falls back to the usual start".
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | 0 changed |
| `flutter test` (whole suite) | 995 passed, 1 pre-existing failure |
| `flutter test test/credit_post_test.dart` | 9 passed |
| Red check (AC2 refresh-first) | 2 failed while broken; all passed restored |
| Device `integration_test/credit_post_test.dart` | AC4 passed (run 1); AC1–AC3 passed (run 2, notes above) |
| Backend jest (invoice-credits, page-access metadata) | 17 passed (existing specs unmodified) |
| Backend prettier, eslint (controller), typecheck | clean (pre-existing typecheck issues only) |
| Contracts `node --test` | 182 passed (contracts unchanged) |
| Backend e2e `credit-post.e2e-spec.ts` (harness) | 4 passed. The first run failed only on the spec's own journal query, which pointed at the wrong table (`journal_entries`; the reversal is in `gl_journal_entries`). The second run of the corrected spec passed all 4 |
| `scripts/ci-unit-tests.sh` | Jest all passed; pre-existing node failures above |
| Sandbox SELECTs | 1 audit row for the forced post; memo 3 has 1 journal and 1 document |
