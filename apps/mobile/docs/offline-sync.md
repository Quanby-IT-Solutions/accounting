# Sync offline drafts and review outcomes (OFF-3)

On reconnect, the original user syncs each offline draft (OFF-2) as its exact
original operation. The server's acknowledgement maps it to one server draft,
which is then reviewed and posted online (F6, M24, RF-5). Sync is foreground
only; there is no OS background sync.

## When it runs (AC1, AC3)

- **By itself** when the connection returns (`OfflineSyncHost`), and with
  **"Sync now (N)"** in Invoices → "Waiting to sync" (RON-417).
- **After it:** a synced draft leaves the group, and the invoice list is read
  again once to show the server's draft.
- **Who and what:** only the signed-in user's drafts of the current company
  and branch (`OfflineDraftStore.toSync`, status `captured`, `pending` or
  `unconfirmed`). Other users', companies' or branches' drafts on the device
  are never sent.
- **Signed-in user:** if the session user isn't the workspace user, nothing
  is sent.
- **Order:** deterministically in capture order (`captured_at_device`, then
  row id).

## What is sent (AC1, AC2)

One `POST /offline/sync` per draft (`offlineSyncBody`), exactly the original
operation:

| Field | From |
| --- | --- |
| `mutationId` | the row's `operation_uuid` |
| `createdAt` | `captured_at_device` (UTC, milliseconds) |
| `offlineReference` | `off_reference` |
| `payload` | `payload_json`, unchanged |
| `companyId`, `kind: "sales-draft"` | the row |

- **Registered write:** `WriteOperation.offlineSync`, replay-safe, with the
  UUID as `Idempotency-Key`.
- **Replay-safe, proven** by `offline-sync-replay.e2e-spec.ts`: the same
  operation sent again, or twice at once, gives one server draft and the same
  answer; a changed payload under the same `mutationId` is a 409.
- **Resending:** a lost answer is resent once automatically. A draft left
  `unconfirmed` is sent again, unchanged, on the next sync.

## Outcomes (AC4, AC5, AC6)

| Server answer | Draft status | Shown |
| --- | --- | --- |
| 200 | `synced`, with `server_record_id` (the server's `recordId`) and `server_serial` (its `referenceNo`) | "Draft – not issued" and "Synced: server draft #id, reference …", with **Review draft** |
| 403 | `failed` | "The server refused this draft: your account can't create invoices in this workspace anymore. It stays here for review." |
| Other 4xx | `failed` | "The server refused this draft as it is…", with **Edit as new draft** |
| Timeout, 5xx, malformed answer | `unconfirmed` | "No confirmed answer…; sent again on the next sync" |
| No connection | unchanged | the run stops; nothing reached the server |
| Workspace rejection ("Workspace changed…") | unchanged | the run stops until the workspace is resolved again |

- **Its own state:** each status reads differently (`offlineStatusLabel`), and
  every draft still reads "Draft – not issued". The UUID, reference and
  payload never change.
- **Review draft** opens the server draft's detail (`/invoices/{id}`, INV-2).
  That was the owner's decision: INV-8's editor refuses offline drafts and
  edits only catalog lines, while offline drafts have free-text lines. The
  detail shows the draft and INV-8's entry; posting an offline draft is done
  on the web for now.
- **Edit as new draft** (on a failed draft) opens a new capture prefilled
  with its customer and lines. Saving makes a new operation (new UUID and
  reference). The failed one stays recorded and is never resent on its own.
- **Visible without the grant:** the Offline Queue is reachable in any
  workspace, so drafts refused after the invoice grant was removed stay
  visible for review (AC6). Its actions stay key-gated, and the server still
  decides.

## Server

- No change in OFF-3. `POST /offline/sync` and its audited 403s ("Offline
  draft sync") come from OFF-2.
- When an administrator changes a user's grants, that user's next request is
  refused by the guard with "Workspace changed…", which isn't audited
  because it isn't a page-grant refusal. After signing in again, the sync
  gets the page-grant 403, audited once. `offline-sync-replay.e2e-spec.ts`
  covers that sequence.

## Findings outside OFF-3 (not changed)

- **WSP-1:** `isWorkspaceRejection` reads the top-level `message`, but the
  server nests it (`{"error":{"message":…}}`). So `WorkspaceInterceptor`
  doesn't recognize "Workspace changed…" and doesn't reset the workspace.
  OFF-3 reads the nested message itself.
- **OFF-4 (since done):** sign-out now keeps unsynced drafts for their user
  by default and asks first ([`offline-sign-out.md`](offline-sign-out.md)).

## Tests

- `test/offline_sync_test.dart`
- `integration_test/offline_sync_test.dart` (sandbox only, no seed)
- `apps/backend/test/offline-sync-replay.e2e-spec.ts` (harness only)

## Removing a draft (OFF-9)

As on the web ("Remove local draft"), a draft that is not synced and not being
synced can be removed from the phone after a confirmation ("Remove this
unsynced draft from this phone? This cannot be undone. Sync first to preserve
it on the server."). `OfflineDraftStore.remove` deletes only the current
user's, company's and branch's row, and never a `synced` or `syncing` one. The
button is disabled while a sync runs. Nothing is sent to the server: an
`unconfirmed` draft the server may already hold stays there as a draft, and
the dialog says so. Tests: `test/offline_draft_remove_test.dart`.

## Posting offline (owner, 2026-12-17)

"Post invoice" with no connection saves the post on the phone (the encrypted
queued writes). The invoice stays a draft with no number until the server posts
it. Each sync sends the drafts first, then the posts in the order the user made
them, so the earlier post gets the earlier number.

- A post waits for its own draft. While it waits, or while its answer is
  unknown, the later posts wait too.
- A lost answer is sent again by itself with the same key. The server posts a
  record only once.
- A refused post says "Not posted". The invoice is still a draft, and the next
  post goes on.
- "Cancel posting", or removing the draft, takes a waiting post back.
- The order holds for one phone. Between phones, the one that reaches the server
  first gets the earlier number. Numbers already given never change.
- The invoice date is the day the server posts it.
