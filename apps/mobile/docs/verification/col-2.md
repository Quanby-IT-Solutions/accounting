# COL-2 verification: show payment history and receipts

- **Ticket:** 68. COL-2 (epic `mobile-collections`).
- **Dependency:** COL-1, pushed (`21cc1c82`).
- **Scope:** the COL-1 approval (`docs/collections-scope.md`, now listing COL-2's part).
- **Branch:** `mobile-app`.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Evidence |
| --- | --- | --- | --- |
| 1 | `payments.list` and `payments.get` mounted with the same guards as COL-1 | PASS | **Controller:** `PaymentsController.list` and `get` use the invoice grant, write authority, a concrete branch and the record's branch. **e2e AC1:** `get` returns one collection; All branches is 403 for both. **Device:** `GET /payments` and `/payments/{id}` returned 200. |
| 2 | Payments list in order, with the remaining balance after each | PASS | **e2e AC2:** two collections (400.00 and 300.00), each with its own amount and balance after. **Unit AC2:** sorted oldest first whatever order the server sends; money stays decimal strings. **Widget AC1/AC2:** rows in order with the balance after. **Device:** row "balance after ₱720.00". |
| 3 | The receipt's archived PDF opens through the document archive; a pending PDF reads as a document status, with no offer to pay again | PASS | **e2e AC3:** each collection's `payment-receipt` document is listed, ready or pending. **Widget AC3:** ready → Open → the INV-2 viewer; pending reads "PDF being prepared … nothing needs to be paid again", with no Open and no "Collect payment". **Device:** the receipt PDF opened (`/accounting/documents/{id}/content` 200). |
| 4 | Without `collection.payment.record`, a forced list or get is 403 and audited | PASS | **e2e AC4:** both are 403, with one `audit_logs` row each ("Collection history" / "Collection receipt", method, path, `requiredPages`), read with a SELECT. **Widget AC4:** without the key nothing is asked; a server 403 shows denied. |

## Decisions

| Decision | Kind |
| --- | --- |
| **Grant:** the same rule and guards as COL-1 (the ticket says so). | Standing (grant aligned to server) |
| **Audit markers** on `list` and `get`; listed in `.ruler/backend-rules.md`. | Standing |
| **Gate list:** `payments.list` and `payments.get` removed from `test/gated_operations.dart`. | Standing (REL-1: a ticket that opens a gate removes its entries) |
| **No new endpoint:** receipts come from the existing archive (`?paymentId=`); the shared `parseSavedDocuments` takes a `kind` (default `invoice`, unchanged). | Mine |
| **Placement:** "Payments and receipts" on the invoice detail. The routes are `/receipts…`, because route words "payment"/"collection" are banned by REL-1. | Standing (record detail) |
| **Order:** oldest first, so each balance after reads down the list; the server's newest-first answer is re-sorted. | Mine |
| **List scope:** only collections on invoices in the workspace's branch; invoice-less receipts are out of scope. | Mine (P02, scope) |

## Runs

| Check | Result |
| --- | --- |
| `flutter analyze` / `dart format` | clean |
| `flutter test` (whole suite) | 1544 passed, 1 failed: the pre-existing `offline_draft_test` (a fixed date that has passed) |
| `collection_history_test` (unit and widget, AC1–AC4 and a11y) | 5 of 5 |
| Red check (history sort removed) | the order test fails, as expected; passes with the fix |
| Device: `integration_test/collection_history_test.dart` on emulator-5554, fresh sandbox | 1 of 1, all requests 2xx, logcat 0 Flutter errors. The first run failed on the test's own step (the button was below the fold in a lazy list); the test now scrolls to it, and the second run passed. |
| Backend: `collection-history.e2e-spec.ts` on the harness | 4 of 4 |
| Backend typecheck / eslint / prettier (changed files) | clean. The 2 type errors in `customers-dto.spec.ts` and `products-services-dto.spec.ts` are pre-existing |
| `scripts/ci-unit-tests.sh` | 3238 Jest tests passed; the same pre-existing script-test files fail as before COL-1 (`global-api-errors`, `password-reset-http`, `auth-registration`; they fail with COL changes stashed) |
| Accessibility (`collection_history_test` a11y) | <ul><li>320 px at 200 % with no overflow;</li><li>rows and Open are labelled 48 px targets;</li><li>Tab reaches Open.</li></ul> |

## Gaps

- **Contract artifact:** the FND-1 artifact (`families.mjs`) still marks `payments.list`, `get` and `create` as gated. Changing it alters an existing assertion in `mobile-contract.test.mjs`, which needs the owner.
- **Platforms:** no iOS device run (Android only, per the workflow).
- **Out of scope:** editing payments.
