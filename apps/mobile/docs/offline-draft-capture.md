# Capture an offline draft (OFF-2)

A user with `invoice.draft.write` captures invoice drafts with no network, so
that sales aren't lost during an outage (M24, F6, RF-5). A captured draft is
a draft only: it is never issued on the phone and never shows an official
number. Sync is OFF-3; the draft is posted once online (F3), also when
the user posted it offline ("Posting offline" in `offline-sync.md`). "View
invoice" shows the entries on the company's invoice layout, on screen only.

## Where

- **Invoices → "Waiting to sync"** (`WaitingToSyncGroup`, RON-417) shows this
  workspace's offline drafts that are not synced, newest first. Each reads **"Draft – not issued"**, with its
  OFF reference, its capture time (device time, shown in Philippine time) and
  its line count.
- **"New invoice"** with no connection opens `OfflineDraftScreen`, which
  captures one. `/more/offline-queue/new` still opens it too.
- "Sync now" (OFF-3) is in the group; "Prepare for offline" (OFF-1) is in the
  Invoices tab's menu.
- A user without the invoice grant sees their drafts on the Offline Queue page
  (`OfflineQueueScreen`), from Setup.

## When capture is allowed (AC5)

Only while OFF-1's `offlineCaptureReadyProvider` holds:

- signed in;
- `invoice.draft.write`;
- a concrete branch;
- a live lease for exactly this user, company and branch.

Otherwise the screen refuses locally ("Offline capture is off: prepare this
phone…") and nothing is written. That covers a missing key, and a lease of
another user, company or branch.

The server refuses such an operation at sync. `POST /offline/sync` answers
403 for a missing invoice page or another company workspace, and OFF-2 audits
both (below).

## The editor

- **Customer:** the server needs one on a system-issued draft. The prepared
  snapshot carries none, so the customers are saved while online:
  - Preparing the phone, by itself or by hand, runs
    `offlineCustomersRefreshProvider`.
  - It saves the pickable customers (the protected walk-in first, then
    active ones; INV-4's rule) as the WSP-2 cache resource
    `offline.customers`, expiring with the lease.
  - Offline, the editor offers those. With none saved, it explains how to
    save them.
- **Lines:** free text, quantity (above zero, up to 4 places) and unit price
  (up to 2 places), as decimal strings (P05). No catalog, VAT or totals are
  computed on the phone: the server prices and taxes the draft when it is
  reviewed online.

## Saving (AC1)

Nothing is confirmed until the row is written. Order:

1. **Checks, each refused with its reason:**
   - the capture gate;
   - saved customers;
   - valid lines;
   - fewer than **200 unsynced** drafts for this user on the device (status
     not `synced` or `discarded`);
   - a canonical payload of at most **128 KiB**.
2. **The draft itself:**
   - `operation_uuid`: a new UUID v4, the sync's `mutationId`.
   - `captured_at_device`: the device's UTC instant in epoch milliseconds
     (provenance only, P06). It is milliseconds because drift's date column
     keeps only seconds, and the reference needs the milliseconds.
   - `off_reference`: `formatOfflineReference(createdAt, uuid)`, which is
     `OFF-YYYYMMDD-HHmmssSSS-<UUID hex, upper case>` in Philippine time. It
     ports `formatOfflineInvoiceReference` and is tested against its output,
     including across midnight.
   - `payload_json`: the `offline/sync` payload (`CreateSalesInvoiceSchema`):
     the prepared company and branch, the customer, the capture's Philippine
     date as the preview date (the server sets the issuance day), a cash sale
     and the lines. Stored as canonical JSON (sorted keys).
   - `payload_hash`: SHA-256 of that JSON.
3. **The write:** one `offline_draft` row (status `captured`) in the user's
   encrypted `LocalDatabase(env,user)`, the same database as the WSP-2 cache,
   added by drift migration 4.
4. **Then** the screen shows "Saved offline" with the draft.

Capture sends no request.

## After a restart (AC2)

The row lives in the encrypted database, so it survives closing and opening
the app, with the same OFF reference.

Known limit (outside OFF-2): a cold start with no network stops at the
session check, which can't answer offline (P01 shows Retry). The drafts are
kept and are listed again once the session answers.

## Server (additive)

- `POST /offline/sync` is unchanged in what it answers.
- Its controller now audits the service's 403s and rethrows them unchanged
  (`module sales-invoice`, entity "Offline draft sync"):
  - a missing invoice page has the reason `page_grant`;
  - another company workspace (`OfflineWorkspaceMismatch`, a
    `ForbiddenException` subclass) has the new reason `other_workspace`.
- No schema change on the server.

## Tests

- `test/offline_draft_test.dart`
- `integration_test/offline_draft_test.dart` (sandbox only, no seed)
- `apps/backend/test/offline-draft-sync.e2e-spec.ts` (harness only)

## Empty queue (UIUX-P4)

- The empty list has a title, "Nothing waiting to sync", above the message.

## The connection goes while the online form is open (owner, 2026-12-17)

- The app learns that it is offline when a request gets no answer, which can be
  after "New invoice" opened the online form.
- An untouched form becomes the offline form by itself. A form with entries
  replaces Save as Draft with "Continue offline", which opens the offline form
  with every entry, verification ticks included.
- Save as Draft with no connection at all sent nothing and can go on offline.
  Any other lost answer stays "Outcome unknown", so there is never a second
  invoice.
- After the sync the invoice is a draft with no number. It gets its number when
  the user posts it.

Tests: `test/new_invoice_goes_offline_test.dart`.
