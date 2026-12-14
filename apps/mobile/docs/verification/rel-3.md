# REL-3 verification record

- **Ticket:** REL-3 Rehearse upgrade, reinstall and device migration
  (`docs/mobile/TICKETS.md`, item 63).
- **Dependency:** OFF-4, done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-12.
- **Devices:**
  - Android emulator (`Pixel_8_Pro`, Android 17) against an FND-2 sandbox.
  - iPhone 17 simulator (iOS), for the Keychain reinstall check.
- **How it works:** [`../install-upgrade.md`](../install-upgrade.md).
- **Rehearsal procedure and record:**
  [`../acceptance.md`](../acceptance.md#upgrade-reinstall-and-device-migration-rehearsal-rel-3).

## Decisions

- **Asked:** none.
- **Standing:**
  - **Root-cause fixes for what the rehearsal must prove:**
    - **Install guard:** on iOS, Keychain items (the session cookie and the
      database keys) outlive an uninstall, so a reinstalled app could restore
      the previous user's session. The new `InstallGuard` wipes secure storage
      on a genuinely fresh install, and never on an upgrade.
    - **Android device transfer:** on Android 12 and later,
      `allowBackup="false"` no longer stops a device-to-device transfer. The
      new `data_extraction_rules.xml` excludes every domain from cloud backup
      and device transfer.
  - **Upgrades keep everything:** an upgrade always finds the app container
    (preferences or a local database), so the guard never wipes on upgrade.
    The device upgrade from build N proved it.
  - **No schema change:** the schema stays at version 4, and no
    DOMAIN-MODEL column is added. The upgrade fixture is the released
    version 4 schema with one row in each of `cache_entry`,
    `operation_record`, `prepared_snapshot` and `offline_draft`.
  - **Rules in their own resource folder:** the existing privacy test
    requires `src/main/res/xml` not to exist (no network security config).
    So `data_extraction_rules.xml` lives in `src/main/res-backup/xml`, which
    Gradle adds to the resource sources. The REL-3 test checks that this
    folder holds only that file, and that no `network_security_config`
    exists anywhere. The existing test is unchanged.
  - **No backend or contract change; no capability key.**
  - **Existing tests unchanged.**

## Scope extracted from the ticket

- **User story:** an operator wants proof that upgrades, reinstalls and a
  new phone keep data safe, and never lose or leak drafts.
- **Capability:** none.
- **Risky flow:** RF-style data safety (P03, P12, P14) across installs.
- **In scope:** upgrade test fixtures; the rehearsal record in
  `acceptance.md`.
- **Out of scope:** cloud backup of drafts (PRD D6).
- **Tables (unchanged, as in DOMAIN-MODEL):** `cache_entry`,
  `operation_record`, `prepared_snapshot`, `offline_draft`.
- **Current → required:**
  - Before: migrations were tested step by step, and Android set
    `allowBackup="false"`. There was no fixture of a released database, no
    reinstall handling (iOS Keychain leftovers), no device-transfer
    exclusion, and no rehearsal.
  - Now: all four are in place, with a device rehearsal.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | Drafts captured on N survive the upgrade to N+1: migrations run, and drafts and caches stay intact and encrypted | PASS | **Unit:** the released version 4 fixture opens on this build with every row usable (the draft for sync, its payload hash, the cache row, the pending operation record, the snapshot), and `user_version` equals the build's schema version. A fixture exists for the current version. The guard leaves an upgrade alone: keys, cookie and database kept. **Device:** build N (`12c907e8`) signed in, cached the register and captured `OFF-REL3-mxk33vh5`. Build N+1 was installed over it: guard `upgraded`, the draft intact (`captured`), cache rows present, schema 4, SQLCipher (`cipher_version`), no plaintext in the file, and the app started signed in. |
| 2 | After an uninstall and reinstall, no prior user data is readable, and no terminal or series is created | PASS | **Unit:** a fresh install wipes leftover Keychain items (session, `local_db_key.*`), then marks the install; later launches keep new data. Android excludes all nine domains from cloud backup and device transfer, with `allowBackup` and `fullBackupContent` off. No start-up file reaches the terminal or series writers. **Device (Android):** after `adb uninstall`, the guard said `fresh` with 0 leftover keys, and there was no local database. Sign-in made only GETs plus the sign-in POST, with no terminal, branch or series write. **Red check:** without the guard's wipe, the fresh-install test fails. |
| 3 | On a new phone, signing in shows the server data; unsynced drafts from the old phone are not expected (documented) | PASS | **Device:** the same fresh install signed in as branch staff, and the register showed the server's invoice `0000770001`; 0 unsynced drafts. **Unit:** a new phone starts with no session, keys or database. **Docs:** `install-upgrade.md` and `acceptance.md` say drafts stay on the old phone: sync them first (OFF-3); there is no cloud backup (PRD D6). |

### Key / 403

No capability key and no server change, so there is no allow/deny case.

## Device runs

| Run | Phase | Result | Cause | Fix |
| --- | --- | --- | --- | --- |
| 1 | Capture (build N), then upgrade | Upgrade found an empty install (guard `fresh`) | **Rehearsal harness:** `flutter test` uninstalls the app after an integration run by default, so build N's data was gone | `--no-uninstall` in the capture and upgrade phases (documented) |
| 2 | Capture (build N) | Passed: draft `OFF-REL3-mxk33vh5`, 1 cache row | | |
| 3 | Upgrade (build N+1 over N) | **Passed** | | |
| 4 | Reinstall (after `adb uninstall`) | **Passed**; 0 Flutter errors; all requests 2xx | | |

App code was unchanged between runs.

## iOS

The reinstall case the guard exists for, on the iPhone 17 simulator, with
no server needed:

1. **Seed:** phase `seed-keychain` writes the session cookie, a
   `local_db_key.*` and the pending-purge record, as a signed-in install
   does (3 keys).
2. **Uninstall:** `xcrun simctl uninstall booted com.quanby.einvoicing`.
   The app was confirmed gone (`get_app_container` failed).
3. **Reinstall:** phase `reinstall` with `REL3_SERVER=off`. The **Keychain
   still held all 3 keys** after the uninstall (`leftoverKeys=3`). The guard
   said `fresh` and wiped them: no secure storage and no local database
   afterwards.

Without the guard, the reinstalled app would have found the previous
user's session. That is the defect REL-3 fixes.

**iOS runs:**
- **Run 1:** passed, but the shared helpers' `tearDownAll` wiped secure
  storage after the seed. **Fix:** rehearsal files no longer wipe, and their
  network log is created up front.
- **Run 2:** passed, with 3 leftovers. The simulator still listed the app,
  so the run was repeated with an explicit `simctl uninstall`.
- **Run 3:** passed, as above.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test test/install_upgrade_test.dart` | 7 passed |
| `flutter test` (whole suite) | 1316 passed, 1 failed (pre-existing, below); after rebasing onto `e02cbaca` (PR #42): `flutter analyze` clean, 1325 passed, the same 1 pre-existing failure |
| Red check (the guard's wipe removed) | 1 failed (the fresh-install test); restored, all passed |
| Device rehearsal, Android | capture (N), upgrade (N → N+1), reinstall: all passed |
| Device rehearsal, iOS simulator | seed Keychain → `simctl uninstall` → reinstall: 3 leftover keys wiped by the guard; passed |
| `privacy_manifest_test.dart` (main/res/xml must not exist) | passed: the rules live in `src/main/res-backup/xml` (Gradle `res.srcDirs`); APK checked: `res/xml/data_extraction_rules.xml` is packaged and the manifest has `dataExtractionRules` |
| Backend, contracts, `ci-unit-tests.sh` | not run: nothing outside `apps/mobile` changed |

## Gaps

- **iOS Keychain accessibility:** items use the plugin's default (not
  "this device only"), so an encrypted iPhone backup restored to a new phone
  could carry the session cookie. Database files never move (they are in
  `Library/Caches`), so drafts never migrate. Moving items to a
  "this device only" class needs a careful migration of existing items, so
  that no draft key is lost. That is follow-up work for the release (REL-6).
- **Pre-guard installs:** a pre-REL-3 user who is signed in but has no local
  database and no preference is treated as fresh on the first upgraded
  launch, and has to sign in again. No data is lost.

## Pre-existing failures (untouched code, noted once)

- **`test/offline_draft_test.dart`:** "opening the Offline Queue online with
  a live lease saves the customers…". It uses a fixed lease date that has
  passed (noted in OFF-8).

## Cleanup

- **Sandbox:** stopped; no `scripts/sandbox.mjs` process left.
- **Docker:** it hung after the disk filled. With the owner's approval it was
  restarted, and then 0 `qe-*` containers remained.
- **Leftover files:** the build N worktree and the TalkBack tree dumps were
  removed, the iOS simulator was shut down, and the generated iOS project
  files from the local builds were reverted.
