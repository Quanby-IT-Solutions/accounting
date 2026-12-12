# Upgrade, reinstall and a new phone (REL-3)

What happens to data on this phone when the app is upgraded, reinstalled or
replaced by a new phone (guide §11, M20, P14). Drafts are never backed up to
a cloud (PRD D6).

| Event | Session | Database key, cache, drafts | On the server |
| --- | --- | --- | --- |
| **Upgrade (N → N+1)** | Kept | Kept; drift migrations run on open (`LocalDatabase.schemaVersion`) and the database stays SQLCipher-encrypted | Unchanged |
| **Uninstall, then reinstall** | Gone | Gone: Android deletes the app's data; on iOS the app container goes, and the install guard wipes what the Keychain kept | Unchanged; nothing is created |
| **New phone** | The user signs in | Empty: unsynced drafts stay on the old phone (sync them first, OFF-3) | Their data is read from the server |

## Install guard (`services/storage/install_guard.dart`)

It runs in `main.dart` before anything reads the session or a database key.

| Launch | Seen as | Action |
| --- | --- | --- |
| `install.guard` set in `SharedPreferences` | `known` | Nothing |
| No marker, but any preference or a file under `<cache>/workspace-cache/` | `upgraded` (from a build before REL-3) | Sets the marker; keeps everything |
| No marker, no preference, no local database | `fresh` | Wipes secure storage (the Keychain on iOS), then sets the marker |

- **Why iOS needs it:** Keychain items (`auth_cookie`, `local_db_key.*`,
  `workspace_purge.pending`) outlive an uninstall on iOS. Without the guard,
  a reinstalled app could restore the previous user's session.
- **Why it is safe on upgrade:** an upgrade always finds the app container
  with its databases and preferences, so it is never mistaken for a fresh
  install.
- **Crash safety:** the wipe comes first and the marker after it, so a crash
  between them repeats the wipe on the next launch.

## Backups (Android and iOS)

- **Android:**
  - `allowBackup="false"` and `fullBackupContent="false"`, as before
    (WSP-2).
  - **New:** `data_extraction_rules.xml` (in `src/main/res-backup/xml`, a
    resource folder added in Gradle, so `res/xml` stays empty) excludes every domain from
    both cloud backup and device-to-device transfer. On Android 12 and later,
    `allowBackup="false"` alone no longer blocks a device transfer.
- **iOS:** the encrypted databases and PDFs live in `Library/Caches`, which
  is never backed up.

## No terminal or series

Nothing on the start-up or sign-in path writes a POS terminal
(`POST /workspace-data/pos-terminals`) or a branch or series
(`/einvoice/branches`, `/einvoice/branch-series`). Only their setup screens
do, on the user's save.

## Upgrade fixtures

- **What it is:** `test/fixtures/local_db/v4.sql` is the database as
  released at schema version 4, with one row in each of `cache_entry`,
  `operation_record`, `prepared_snapshot` and `offline_draft`.
- **Rule:** a new schema version adds `v<n>.sql` in the same change. The
  test fails if the fixture for the current version is missing, so the next
  build can always prove it upgrades from this one.
