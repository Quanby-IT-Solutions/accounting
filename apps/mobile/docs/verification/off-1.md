# OFF-1 verification record

- **Ticket:** OFF-1 Prepare the device for offline capture
  (`docs/mobile/TICKETS.md`, item 53).
- **Dependencies:**
  - WSP-2 (encrypted `LocalDatabase` and its purge): done.
  - INV-6 (`operation_record`, migration 2): done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../offline-preparation.md`](../offline-preparation.md).

## Decisions

- **Asked (owner, 2026-12-11): "Additive mobile endpoint".**
  - AC4 needs the server to refuse a user without `invoice.draft.write`
    (403, audited). `GET /offline/context` answers any signed-in user, and
    the web calls it on every workspace.
  - So `GET /offline/prepare` was added. It gives the same answer, needs
    write on `/accounting/sales-invoice` and a concrete branch, refuses
    read-only (403, audited) and All branches (409) with the reason, and
    audits a missing grant.
  - `/offline/context` and the web are unchanged.
- **Asked (owner, 2026-12-11): "Update the 3 pins to 3".**
  - The ticket's drift migration moves the schema from version 2 to 3.
  - Three existing assertions pinned 2:
    - `operation_record_migration_test.dart` (`schemaVersion`, and
      `user_version` after migrating a v1 database);
    - `workspace_cache_test.dart` (`schemaVersion`).
  - Only those numbers changed, each marked "OFF-1: migration 3 (approved by
    the user, Dec 11)".
- **Standing:**
  - The grant matches the server: `invoice.draft.write`, write on
    `/accounting/sales-invoice` and a concrete branch.
  - The audit marker is on the new route.
  - The screen sits on the ticket's destination: "Prepare for offline" was
    added to More → Offline Queue (OFF-3's placeholder) through
    `DestinationActions`.
  - No write register row: preparing is a read.
  - DOMAIN-MODEL: no column was added (`prepared_snapshot` is used exactly as
    listed); the "Offline lease" and `invoice.draft.write` rows now name
    `/offline/prepare`.

## Scope extracted from the ticket

- **User story:** a user with `invoice.draft.write` prepares the phone
  online, to keep drafting during an outage.
- **Risky flow:** RF-5 Offline draft (the prepare step; lease expired
  disables capture).
- **Out of scope:** capture (OFF-2), sync (OFF-3).
- **Endpoint:** `GET /offline/prepare` (new; same answer as
  `/offline/context`).
- **Tables:** `prepared_snapshot` (`id`, `env`, `user_id`, `company_id`,
  `branch_id`, `revision`, `lease_expires_at`, `snapshot_json`), local, drift
  migration 3.
- **Current → required:**
  - Before: no preparation; the Offline Queue page was a placeholder.
  - Now: the preparation screen and status, the stored lease, the capture
    gate for OFF-2, and audited refusals.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | With a concrete branch online, "Prepare for offline" stores `GET /offline/context` as a `prepared_snapshot` with revision and lease expiry, and shows the user, company, branch and expiry | PASS | **Migration:** a new database has `prepared_snapshot` with exactly the DOMAIN-MODEL columns; migration 3 adds it to a version 2 database and keeps its cache and operation rows. **Unit:** each preparation is the next revision, with the lease and the exact answer. **Widget:** Prepare sends one `GET /api/v1/offline/prepare` (`no-store`) and stores the row (`u1`, `north`, branch `1`, lease 24 h); the screen reads "User, Branch One Staff", "Company, North Trading Demo", "Branch, North Branch", "Expires, … Philippine time", "Revision, 1", and capture is ready. **Backend e2e:** staff in a concrete branch get their user, company, branch and a lease of at most 24 hours, equal to `/offline/context`. **Device (final run):** from More → Offline Queue → Prepare: `GET /offline/prepare` 200; the encrypted `prepared_snapshot` holds this user, company and branch, revision 1 and a lease of at most 24 h; the screen shows the company, branch and expiry; "Prepare again" gives revision 2. |
| 2 | All branches or a read-only workspace: refused with the reason | PASS | **Widget:** All branches: Prepare is disabled with the All branches reason, nothing is asked, and the notifier also refuses before any request. Read-only: disabled with the read-only reason, nothing asked. **Backend e2e:** All branches answers 409 "Choose a branch…"; a read-only account answers 403 "read-only…", audited once (`read_only_company_access`). |
| 3 | When the lease expires or the session ends, offline capture is disabled until prepared again online | PASS | **Unit:** after the lease ends the row is deleted and reported expired; another branch never sees it; a database that can't be opened means no lease. **Widget:** ready after preparing; past the lease, capture is off, the screen says it expired, and the row is gone. Signed out, capture is off. **Red check:** ignoring the lease end fails both AC3 tests (2 failed, 11 passed); restored, all pass. **Device:** ready after preparing; after sign-out, capture is off. |
| 4 | Without `invoice.draft.write`, the server returns 403 (audited) | PASS | **Widget:** without the key the server is still asked; its 403 shows denied and nothing is stored. **Backend e2e:** without the invoice grant, 403, audited once (`Offline preparation`, GET, `requiredPages ["/accounting/sales-invoice"]`); `/offline/context` is unchanged for the same users. **Device (final run):** with the invoice grants removed, Prepare got `GET /offline/prepare` 403, denied was shown and nothing was stored. The SELECT is below. |

### Read-only SELECT (final run's fresh sandbox)

```sql
SELECT a.module, a.entity_name, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.new_values->>'path' = '/api/v1/offline/prepare' AND a.new_values->>'outcome' = 'denied' ORDER BY a.id;
```

| module | entity_name | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sales-invoice | Offline preparation | t | t | denied | 403 | GET | /api/v1/offline/prepare | ["/accounting/sales-invoice"] |

## Device run notes

| Run | Tests | Result | Cause | Fix |
| --- | --- | --- | --- | --- |
| 1 | both | failed | `SqliteException(26) file is not a database` thrown from the lease check, the first reader of the user's encrypted database after sign-in. The drift warning showed a second `LocalDatabase` opened through `WorkspaceCacheStore._database` | **App (defensive, this ticket):** the lease check fails closed (no lease) on any database error. A unit test covers it |
| 2 | both | failed the same way (`pm clear` used the wrong package name) | The catch covered only opening, but drift opens lazily, so the error came from the first query | **App:** the catch now covers the whole check |
| 3 | both | AC4 passed; AC1 failed on a test finder | **Test:** two "Prepare for offline" buttons (the Offline Queue action under the screen) | Test only: tap the top one |
| 4 | AC1, AC3 | passed (the real encrypted store held the snapshot; revision 2 after Prepare again) | | |
| **Final** | **both, whole file, fresh sandbox** | **2 of 2 passed** | | |

**Finding outside this ticket (WSP-2, not changed):** `WorkspaceCacheStore`
opens the user's database with whatever key secure storage holds and makes a
new key when none is stored. A database file whose key is gone, or one
re-created while another connection holds it, can't be read ("file is not a
database"). OFF-1's lease check fails closed. A recovery in WSP-2 (delete and
recreate an unreadable cache database) is a follow-up for the owner of that
code.

## Accessibility (widget tests)

- **Labels:** each fact is read as "Label, value"; the title is a header;
  the status line is a live region.
- **Keyboard:** Tab reaches "Prepare for offline".
- **Layout:** no overflow at 320 px with 200 % text, before and after
  preparing.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible and announced (live region).
- **No destructive action:** preparing only stores a lease.

## Console and network (owner's standing rule)

- **Logcat (final run):** 0 Flutter errors; 0 matches for `Idempotency-Key`
  or `session_token`.
- **Network (final run):** every request was 2xx except the deliberate ones:
  - AC4 `GET /offline/prepare` 403;
  - `GET /invoice-reports` 403 (the dashboard without the grants);
  - one sign-in 429 (the sign-in limit; the test waits and retries, as
    designed).

## Web

`apps/web` is unchanged. `/offline/context`, which the web uses, is
unchanged; the new route is additive. No web check was needed.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite, final code) | 1109 passed, 0 failed |
| `flutter test test/offline_preparation_test.dart` | 14 passed |
| Red check (AC3: ignore the lease end) | 2 failed while broken; all passed restored |
| Device `integration_test/offline_preparation_test.dart`, final full run (fresh sandbox, whole file once) | 2 of 2 passed |
| Backend e2e `offline-prepare.e2e-spec.ts` (harness) | 4 passed (one run) |
| Backend ESLint, Prettier, typecheck | clean (pre-existing typecheck issues only) |
| Contracts | unchanged (`/offline` is a plain Nest controller, not an oRPC contract), so not run |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |
| Sandbox SELECT | exactly 1 audit row for the forced prepare |

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.
