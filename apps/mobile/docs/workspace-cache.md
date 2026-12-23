# Workspace cache (WSP-2)

How cached workspace data is kept apart, encrypted and removed on a shared
phone (P03, G05, M03; PRD D3, D6).

## Storage

| Piece    | Where                                                                                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | One SQLCipher database per environment and user (`LocalDatabase(env,user)`), `lib/services/local_db/local_database.dart`. Migration 1 creates `cache_entry`, with exactly the DOMAIN-MODEL columns. Migration 2 (INV-6) adds `operation_record` (see [`invoice-create-post.md`](invoice-create-post.md)); a sign-out purge deletes it with the file.                              |
| Key      | A random 256-bit key per database, kept in Keychain/Keystore (`local_db_key.<id>`), used as a raw SQLCipher key. The app never falls back to an unencrypted database: if `PRAGMA cipher_version` does not answer, opening fails. |
| Rows     | `cache_entry` rows carry `env` (the API base URL), `user_id`, `company_id`, `branch_id` (`all` for All branches) and `context_generation`. They are read only for the exact current context.                                     |
| PDFs     | A directory per context: `workspace-cache/<env+user>/pdf/<company+branch>/`.                                                                                                                                                     |
| Location | The app's Application Support directory (`files/` on Android, `Library/Application Support` on iOS), from `appCacheRoot()`. Android sets `allowBackup="false"`, and on iOS the folder is marked excluded from backups (`excludeFromBackup` on `com.quanby.einvoicing/local_data`), so neither the database nor the PDFs go into an OS backup. Earlier builds kept them in the cache directory, which Android `installd` may clear when storage is low (RON-466, RON-467); `workspace-cache/` and `offline-numbers/` left there are moved to Application Support once, at the next start, without overwriting a folder already there. |                                                              |

Packages: `drift` and `sqlcipher_flutter_libs`, on `sqlite3` 2.x
(`sqlcipher_flutter_libs` 0.7 and later do nothing on `sqlite3` 3.x), plus
the existing `flutter_secure_storage`.

## Using it from a read screen

```dart
final ctx = CacheContext.of(ref.watch(currentWorkspaceProvider)!);
await ref.read(workspaceCacheStoreProvider).write(ctx, 'invoices', json);
final cached = await ref.read(workspaceCacheStoreProvider).read(ctx, 'invoices');
final pdfDir = await ref.read(workspaceCacheStoreProvider).pdfDirectory(ctx);
```

A write from an earlier context generation is refused, so a late answer for
a workspace that was just left cannot write its data back after the purge
(RF-2).

## Purge

`WorkspacePurge` records each job in Keychain/Keystore before running it and
removes the record only when it has finished.

| Event                                        | What goes                                    | When                                                                   |
| -------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
| Seller switch                                | The context left (rows and PDFs)             | After the server confirms the switch, before the new workspace renders |
| Branch switch, or leaving to choose again    | The context left                             | Before the new context is bound                                        |
| Server access lost (workspace 403)           | That context                                 | Before resolution starts again                                         |
| Sign-out, or a session revoked by the server | Everything of that user: database, key, PDFs | Before the signed-out state                                            |
| App killed during any of these               | The unfinished job                           | At the next start, before `runApp`, and again before any sign-in       |

A refused switch (403) or a seller with no branch keeps the cache of the
workspace the app stays in.

The purge touches cached data only. Offline drafts and their sign-out
handling belong to OFF-4, so the purge never deletes, sends or reports on
unsynced work, and the app never claims unsynced work reached the server.

## Tests

- `test/workspace_cache_test.dart` (16 tests) covers:
  - the schema against DOMAIN-MODEL, and the key format;
  - namespacing, expiry and stale-generation writes;
  - context and user purges, and the interrupted purge;
  - switch, branch switch, refused switch, access loss and leave in the real
    controller;
  - user A signs out and user B signs in (rows, PDFs and in-memory
    providers);
  - a pending purge finished at sign-in.
- `integration_test/workspace_cache_test.dart` (device, sandbox):
  - SQLCipher on the device: `cipher_version` answers, the file has no
    plain SQLite header and no readable value, and a wrong key fails;
  - an interrupted sign-out finished at the next start;
  - user A signs out and user B signs in through the real app.
