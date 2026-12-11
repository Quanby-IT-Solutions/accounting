# Unsynced drafts at sign-out and user change (OFF-4)

Phones may be shared (M03, M24, G05, PRD D3). Unsynced offline drafts stay
encrypted, bound to their user, company and branch. Only that user sees them,
after signing in again. Discarding them takes an explicit warning with the
count and a second confirmation.

## Sign-out (AC1)

Every "Sign out" button goes through `signOutWithDraftCheck`
(`lib/features/offline/presentation/sign_out_with_drafts.dart`): the More
screen, the workspace chooser and the password-change screen.

1. **Count:** it counts the signed-in user's unsynced drafts on this phone,
   in every context (`WorkspaceCacheStore.unsyncedDrafts`). Every status
   except `synced` and `discarded` counts. It never creates a database just
   to count.
2. **No drafts:** it signs out as before, with no question asked.
3. **With drafts:** it shows "Unsynced offline drafts" with the count.
   - **Keep for me:** the default, autofocused, so Enter keeps.
   - **Discard…:** opens a second dialog, "Discard N offline drafts?" (they
     can't be recovered). "Discard drafts" (in the error colour) discards;
     "Go back" (autofocused) cancels the sign-out.
   - **Cancel:** keeps the session.
   - **Unknown count:** if the drafts can't be counted, sign-out keeps them,
     since keeping is the default.

## What each choice removes

| | Keep for me (default; also a revoked session) | Discard (confirmed twice) |
| --- | --- | --- |
| Cookies, session token, other credentials | removed | removed |
| Cached rows (`cache_entry`), PDFs | removed | removed |
| `operation_record`, `prepared_snapshot` (the offline lease) | removed | removed |
| Synced or discarded `offline_draft` rows | removed | removed |
| Unsynced `offline_draft` rows | **kept** | removed |
| The user's encrypted database and its key | **kept** (if any draft is kept) | removed |

- **Keep** is the recorded purge job `user-keep-drafts`
  (`WorkspacePurge.purgeUserKeepingDrafts`). A draft left `syncing` by an
  interrupted sync becomes `unconfirmed`. With no unsynced draft, or a
  database that can't be opened (its drafts are unreadable to anyone), it
  falls back to the full purge.
- **Credentials:** the sign-out clears them with
  `SecureStorageService.clearSessionData`. It removes every secure-storage
  entry except the database keys (`local_db_key.*`) and the record of an
  unfinished purge. Before OFF-4 it deleted everything, which would have left
  a kept database without its key.
- **Default:** `AuthState.signOut()` keeps drafts. `discardDrafts: true` is
  passed only after both confirmations. A revoked session (401) keeps them
  too (RF-1).
- **Account deletion** still removes everything, as before.

## User change (AC2, AC3)

- **One database per user:** each user has their own encrypted database
  (`LocalDatabase(env, user)`, WSP-2) with its own key, and every draft query
  filters by user, company and branch.
- **User B** signing in on the same phone opens B's own database: B's
  Offline Queue lists none of A's drafts, and B's sync sends nothing of A's.
  Sync also refuses to run unless the session user is the workspace user.
- **User A** signing back in gets the same database and key: the kept drafts
  reappear in A's queue for their company and branch. They sync on opening
  the queue once the session and workspace are resolved, and the server
  rechecks the grant (OFF-3). A new capture needs a new preparation, because
  the lease was removed at sign-out.

## Interrupted sign-out (AC4)

- **Recorded before it runs:** the purge job is recorded in secure storage
  before it starts. An app killed during sign-out finishes the job at the
  next start (`completePending`, before any screen): the drafts stay, and
  their statuses are unchanged.
- **Never reported synced:** nothing in sign-out marks a draft `synced` or
  sets a server record. A draft whose sync was cut off becomes
  `unconfirmed`, is shown "Unconfirmed", and is sent again on the next sync.
  The server records it once (replay-safe, OFF-3).
- **Interrupted sync:** a draft left `syncing` by any interrupted run is also
  picked up again by the next sync (`OfflineDraftStore.toSync`).

## Server (AC5)

- **No server change:** `POST /offline/sync` already needs write on
  `/accounting/sales-invoice` and audits refusals (OFF-2).
- **Proof:** `offline-draft-user-change.e2e-spec.ts` covers user B, in A's
  company but without the grant, sending A's exact operation:
  - B gets 403, audited once (`sales-invoice`, "Offline draft sync", B's user
    ID), and nothing is created;
  - A's own sync of the same operation then creates its one draft;
  - B replaying it is refused and audited each time.

## Tests

- `test/offline_sign_out_test.dart`
- `integration_test/offline_sign_out_test.dart` (sandbox only, no seed)
- `apps/backend/test/offline-draft-user-change.e2e-spec.ts` (harness only)

## Not supported

- Exporting drafts off the phone (out of scope).
