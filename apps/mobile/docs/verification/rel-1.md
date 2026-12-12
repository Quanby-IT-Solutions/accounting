# REL-1 verification record

- **Ticket:** REL-1 Prove gated features stay unavailable
  (`docs/mobile/TICKETS.md`, item 61).
- **Dependencies:** CRD-6 and OFF-8 (`d95c8a0e`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a fresh
    FND-2 sandbox.
- **What it covers:** [`../gated-features.md`](../gated-features.md).

## Decisions

- **Asked:** none.
- **Standing:**
  - **No app code changed:** the gates already held. REL-1 adds tests and
    documentation only, as its scope says. `apps/mobile/lib` is unchanged.
  - **No backend or contract change:** no endpoint, audit marker or schema
    was needed. There is no capability key (the ticket checks the whole
    app).
  - **The gated list is anchored to the contract:** each entry names its
    procedure in the pinned artifact, and a test fails if one disappears or
    changes its method or path.
  - **The FND-1 families artifact is not used as the source:** it still
    marks `manual-invoices`, `offline-reconciliation` and `downtime-invoices`
    as gated, and OFF-5 to OFF-7 have since built them. The list follows
    guide §8 and today's screens instead.
  - **Read-only GETs stay allowed:** `GET /einvoice/offline-blocks`
    (historical blocks, OFF-6) and the downtime report and export (OFF-7)
    are not gated. Only the reservation `POST` is.

## Scope extracted from the ticket

- **User story:** a security reviewer wants automated proof that the app
  exposes no gated feature, so a legacy method name can't become a live
  button.
- **Capability:** none.
- **Risky flow:** none (tests and docs).
- **P-rule:** P15 (respect disabled features even where a contract exists).
- **In scope:** gate tests and documentation.
- **Out of scope:** building any gated feature.
- **Current → required:**
  - Before: `gated-features.md` named the six items, but no test proved
    them, and the ticket's list file did not exist.
  - Now: `test/gated_operations.dart` (17 operations), a source and
    route-table scan, a device network capture, and acceptance criteria per
    item.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | The app's route table, scanned in a test, has no route or action that calls a gated operation (list in `apps/mobile/test/gated_operations.dart`) | PASS | **Unit (`gated_operations_test.dart`, 7 tests):**<br>- all 17 gated operations exist in the pinned contract with the listed method and path;<br>- the request matcher hits by method and path only (a `GET` of the offline blocks is not a match);<br>- no file in `lib/` (generated files included, comments excluded) contains a gated-only path;<br>- no `post`/`put`/`patch`/`delete` targets `offline-blocks`;<br>- the real route table (more than 40 full paths, including `/more/downtime-report/record`) and every destination are free of gated words;<br>- no visible string offers a gated action;<br>- credit memo kinds are exactly `quantity_return` and `price_reduction`. |
| 2 | A network capture of a full regression run has zero calls to BIR submission endpoints | PASS | **Device (`gated_features_test.dart`):** the administrator in All branches opened all 16 destinations they are shown, and branch staff all 9. **0 of 50** requests matched a gated operation, with no `/bir-eis/` call. Every request was 2xx, and no screen offered a gated action. **Retained captures:** the device network logs of the OFF-6, OFF-7, OFF-8 and REL-1 runs (14 logs, 353 requests) have 0 gated calls. |
| 3 | `gated-features.md` lists each gated item with its acceptance criteria for a future release | PASS | **Doc:** six items plus the collections backlog. Each has its operations (where one exists), how REL-1 checks it, and the acceptance criteria to open it. A gate opens only with its own ticket, which removes its entries from `gated_operations.dart`. |

### Key / 403

The ticket has no capability key. The proof is that the app never calls a
gated operation, so there is no allowed or denied call to show. The server's
own refusal of a reservation (409, gated) was proven in OFF-6.

## Device runs

| Run | Result | Cause | Fix |
| --- | --- | --- | --- |
| 1 | Administrator passed (16 destinations, 0 gated of 30); staff failed after opening all 9 destinations | **Test:** it required more than 10 destinations, and staff are shown 9. The staff capture (all 2xx, no gated call) was checked in the log | Require at least one; every destination shown is opened |
| **2 (final, validating)** | **2 of 2 passed in one run** on a fresh sandbox | | |

Run 2 is the validating run. Logcat: 0 Flutter errors; 0 matches for
`session_token`, `Idempotency-Key` or `bodyBase64`. Network: 50 requests, all
2xx, none gated.

## Red check

I temporarily added `ApiConstants.birSubmissions` →
`'$versionedUrl/bir-eis/submissions'`. The source scan then failed
(`lib/core/constants/api_constants.dart: bir-eis`). After restoring the file,
all 7 tests passed.

## Accessibility

No UI changed, so there are no new accessibility tests. REL-2 covers every
screen.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test test/gated_operations_test.dart` | 7 passed |
| `flutter test` (whole suite) | 1300 passed, 1 failed (pre-existing, below) |
| Red check (a planted `bir-eis` getter) | 1 failed; restored, all passed |
| Device `integration_test/gated_features_test.dart` (fresh sandbox), final single run | 2 of 2 passed |
| Backend, contracts, `ci-unit-tests.sh` | not run: nothing outside `apps/mobile` test and docs changed |

## Gaps

- **The device walk:** it opens each destination's first screen as the
  administrator and as staff. Deeper screens are covered by the route-table
  and source scans, not by the device capture.
- **The visible-text check:** it matches a fixed list of phrases. A new
  gated action under another wording would be caught only by the path,
  route and operation scans.

## Pre-existing failures (untouched code, noted once)

- **`test/offline_draft_test.dart`:** "opening the Offline Queue online with
  a live lease saves the customers…". It uses a fixed lease date that has
  passed (noted in OFF-8).
