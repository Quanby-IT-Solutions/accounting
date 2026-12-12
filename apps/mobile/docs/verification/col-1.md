# COL-1 verification: record a collection on a charge invoice

- **Ticket:** 67. COL-1 (epic `mobile-collections`, risky flow RF-3).
- **Dependency:** INV-7, merged.
- **Gate:** product approved the scope on 2026-12-12 (`docs/collections-scope.md`; PRD D1 updated).
- **Branch:** `mobile-app`.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Evidence |
| --- | --- | --- | --- |
| 1 | `payments.create` mounted with workspace and branch guards and `Idempotency-Key`; `collection.payment.record` in DOMAIN-MODEL | PASS | **Controller:** `PaymentsController`, behind the invoice grant, write authority, a concrete branch and the record's branch. **Key:** `Idempotency-Key` through the global interceptor. **DOMAIN-MODEL:** the row now gives the rule. **Tests:** e2e (P04 All branches 403; replay) and unit `collection_test` AC1. |
| 2 | Outstanding amount and history loaded fresh; received, change, applied and withholding are separate fields | PASS | **Load:** `salesInvoices.get` with `no-store`. **Unit:** `collection_test` AC2 (exact cents, payload, history row). **e2e:** separate fields in the answer. **Device:** balance shown, then change ₱100.00. |
| 3 | A replay with the same key records no second payment (API test); uncertainty is reconciled before another collection | PASS | **e2e:** the same key and body give one payment; a changed body is a 409. **Unit:** saved before dispatch; a lost answer is resent with the same key; reopening stays locked until Try again. **Red check:** with the lock on reopen removed, the test fails. |
| 4 | Offline: the action is unavailable | PASS | **Unit AC4:** no connection, so no form and no POST. **Availability:** resume revalidation disables the action (`actionAvailability`). |
| 5 | Without the key, a forced `payments.create` is 403 and audited | PASS | **e2e AC5:** 403 and one `audit_logs` row (`module payments`, "Collection", `POST /api/v1/payments`, `requiredPages`), read with a SELECT. **Unit AC5:** without the key nothing is asked; a server 403 shows denied and the record is refused. |

## Decisions

| Decision | Kind |
| --- | --- |
| **Open the COL gate:** scope approved by the owner in chat, recorded in `docs/collections-scope.md`; PRD D1 amended. | Asked (owner: "alright please proceed") |
| **Grant:** the same as credits, `/accounting/sales-invoice` (either invoice grant), plus a concrete branch. | Standing (grant aligned to server) |
| **Audit marker** on the new handler; listed in `.ruler/backend-rules.md`. | Standing |
| **Write safety:** `operation_record` saved first; replay-safe because the new e2e proves it. | Standing |
| **Placeholder tests updated, marked COL-1:** <ul><li>`navigation_shell_test` "every key but collections" and "collections stay gated";</li><li>`integration_test/navigation_shell_test` `collectionPaymentRecord` false.</li></ul> | Standing (placeholder) |
| **Gate list:** `payments.create` removed from `test/gated_operations.dart`; the banned fragment is now `/payments/`, and `GET /payments` stays a gated operation. | Standing (REL-1: a ticket that opens a gate removes its entries) |
| **Placement:** on the record detail, plus its own form with a confirmation dialog. | Standing |
| **Wording:** the screen says "Collect payment", never the banned "Record payment" / "Record collection" texts. | Mine |
| **A dropped connection is unknown, never "not sent"**, so a new key can't record a second payment. | Mine (RF-3) |

## Runs

| Check | Result |
| --- | --- |
| `flutter analyze` / `dart format` | clean |
| `flutter test` (whole suite) | 1442 passed, 1 failed: the pre-existing `offline_draft_test` (a fixed date that has passed), also failing before COL-1 |
| `collection_test` (unit and widget, AC1–AC5 and a11y) | 8 of 8 |
| Red check (reconcile lock removed) | fails, as expected; passes with the fix |
| Device: `integration_test/collection_test.dart` on emulator-5554, fresh sandbox | 1 of 1. Network all 2xx (`POST /api/v1/payments 200`); logcat 0 Flutter errors |
| Backend: `collection-record.e2e-spec.ts` on the harness | 5 of 5 |
| Backend typecheck / eslint / prettier (changed files) | clean. The 2 type errors in `customers-dto.spec.ts` and `products-services-dto.spec.ts` are pre-existing |
| Accessibility (`collection_test` a11y) | <ul><li>visible errors;</li><li>Tab reaches the action;</li><li>320 px at 200 % with no overflow;</li><li>tap-target and label guidelines pass;</li><li>confirmation dialog.</li></ul> |

## Gaps

- **Contract artifact:** the FND-1 artifact (`scripts/lib/mobile-contract/families.mjs`) still lists `payments.create` as "gated". Changing it would change an existing assertion in `scripts/__tests__/mobile-contract.test.mjs` ("every collection op is gated"), which needs the owner. To do with COL-2.
- **Calculation fixtures:** no partial-collection cases yet (FND-5). The existing settlement code is reused unchanged.
- **Out of scope:** payment history and receipts (COL-2); no iOS device run (Android only, per the workflow).
