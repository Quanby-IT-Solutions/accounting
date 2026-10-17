# Online and offline mode

The header's **Online / Offline** control opens connection details, pending draft counts, sync errors, and the **Open offline workspace** link. The indicator follows the browser's network state. A browser can report Online while the server is unavailable; sync failures are shown separately and drafts remain on the device.

## First use

1. Sign in online and open an accounting page with the company setup completed.
2. The app verifies the current user, company, and page permissions through `GET /api/v1/offline/context`.
3. It opens IndexedDB, installs the service worker, saves the standalone `/offline` workspace, and refreshes supported data sources for the user's assigned pages.
4. The header reports **Offline workspace ready on this device** after the initial refresh attempt finishes, the worker confirms the shell is cached, and the runtime has a valid access context. Successfully retrieved records receive saved timestamps; any data sources that could not refresh are reported separately. Revisit or refresh data online before relying on it during an outage.
5. Use **Open offline workspace** from the header. Bookmark `/offline` for direct access during an outage.

Offline support requires HTTPS, or localhost during development, a browser with service workers and IndexedDB, and available browser storage. Readiness is not reported when these checks or shell caching fail. Offline mode cannot be prepared for the first time without a connection.

## Available operations

| Feature | Offline behavior | Reconnection behavior |
| --- | --- | --- |
| Saved business records | View records already saved on this browser, including their retrieval timestamps. | **Refresh saved data** retrieves current permitted records. |
| Sales drafts | Prepare new sales drafts in the offline workspace. Local drafts do not issue official invoice numbers or post ledger entries. | Sync saves a server draft through the dedicated offline endpoint. Review and post online. |
| Schedule drafts | Prepare new draft schedules. | Sync creates a company schedule record. |
| Backup plans | Prepare new scheduled backup plans. Saving a plan does not execute a backup or assert that a restore succeeded. | Sync creates a scheduled plan. |
| Existing server records | View saved copies. | Edit online so existing concurrency and validation rules continue to apply. |
| Products, services, customers, and inventory | View saved records and listings. | Master-data changes, stock counts, and reconciliation remain online. |
| Payments and financial posting | Require a connection. | Use the normal authenticated workflows. Offline sync does not post payments or journals. |
| BIR forms and reports | View saved JSON records; cached data is a dated copy rather than a current tax computation. | Generation, source validation, edits, filing, and official output remain online. |

The offline workspace offers a deliberate subset of workflows. The ordinary pages still use their current server APIs; arbitrary failed writes are not queued or reported as successful.

## How data is stored

`apps/web/features/offline/lib/offline-runtime.ts` is the shared runtime used by the normal workspace and the standalone offline shell. IndexedDB stores three kinds of local information: the verified access context, permitted business-read snapshots, and the draft queue. Records are scoped by **user ID and company ID**. Authentication cookies and tokens are not saved in these stores.

The runtime saves successful JSON responses only for configured business-read endpoints. Authentication, permission responses, arbitrary HTML, failed requests, and write operations do not enter the business snapshot cache. Data is not fetched for pages outside the verified route list. The offline workspace's public shell contains no company records; the shell service worker does not cache authenticated page HTML or API responses.

Supported snapshot categories are products and services, customers, inventory listing, sales invoices, purchase invoices, payments, journal entries, trial balance runs, financial statements, BIR reports/forms, schedules, and backup plans. Availability depends on assigned page access and a successful online refresh. The local cache is bounded; it is not a complete historical archive or a database backup.

The verified offline context expires no later than 24 hours after it was issued. Opening the app online renews eligibility after the server checks the account again. Expiration blocks offline access and new local drafts until access is verified online. Changes to account access take effect at the next verification; an offline browser cannot learn about a server permission change immediately.

## Reliable synchronization

Each local draft has a UUID mutation ID that stays the same across retries. Pending drafts automatically retry when the connection returns, on window focus, and periodically while the offline runtime is open. Drafts rejected by validation remain visible for review and do not retry automatically; **Sync now** explicitly retries them. Browser Web Locks coordinate tabs where supported, and the server's idempotency handling protects repeated delivery.

Before sending drafts, the runtime verifies the active authenticated user and company. It submits only the three supported draft kinds to `POST /api/v1/offline/sync`. The server checks the current account, company, permissions, payload, and draft-only operation before saving. The server returns the mutation ID, saved record ID, and reference. A draft is marked synced only after that acknowledgement is verified.

If the connection drops after a save but before its acknowledgement reaches the browser, the original mutation ID is retried. Idempotency returns the already saved result instead of creating another record. Invalid drafts remain visible with an error and need review. Server failures and interrupted connections leave drafts pending; they are not treated as a completed save. Posting and financial finalization are excluded from this replay path.

Synchronization runs while the app or offline workspace is open. This implementation does not promise background synchronization after the browser is closed.

## Device privacy and limits

Offline records use this browser's storage on this device. They are not encrypted by an additional application key, and device/browser access can expose them. Use a trusted device for offline accounting. Private browsing, clearing site data, storage eviction, or losing the device can remove local copies and unsynced drafts. Export drafts or reconnect and sync before clearing storage.

Explicit sign-out checks for unsynced drafts in the active workspace and asks before discarding them. After a successful sign-out, the app clears the active user's offline company data and the in-memory query cache. Other account namespaces remain inaccessible and are not deleted by this sign-out. A failed sign-out request preserves drafts. Changing to another account or company switches the active storage namespace: prior records stay hidden, synchronization pauses until the current identity is verified, and no draft is sent as another user. Returning to the original account can recover its saved drafts. A transient network or session-read failure alone does not clear the local queue.

The offline workspace is a continuity aid for viewing saved data and drafting. The server remains the source of truth for current balances, official numbering, tax calculations, posting, and filing.
