# Offline numbers and reconciliation (OFF-6)

More → Reconciliation (`/more/reconciliation`) is a read-only view of how
offline work reconciled (M26, G04): the historical reserved number blocks,
the offline references mapped to the server's serials, and the Offline Sync
Adjustment Notices. It never reserves, finalizes or renumbers a number.

## Who sees it

| Key | Server rule | Read |
| --- | --- | --- |
| `downtime.numbers.view` | the `/accounting/sales-invoice` grant | `GET /einvoice/offline-blocks` |
| `downtime.reconciliation.view` | the `/accounting/sales-invoice` or `/accounting/offline-reconciliation` grant | `GET /einvoice/offline-reconciliation`, `GET /einvoice/offline-sync-notices/{id}/pdf` |

- **Alignment:** OFF-6 aligned both keys to the server. The
  `/accounting/offline-official-numbers` grant alone opens nothing on the
  server.
- **Destination:** shown with either key. Each section loads only with its
  own key.
- **Without either key:** the screen still asks the server for the
  reconciliation, which refuses with 403 and audits it. The app shows only
  the denied state.

## Branch scope (server)

| Caller | Reconciliation and notices |
| --- | --- |
| Administrator (any workspace) | company-wide, exactly as before OFF-6 |
| Assigned-branch staff | only offline invoices whose `sales_invoice.branch_id` is their branch, and the notices of those invoices |

- **Notices:** `offline_sync_adjustment_notices` has no branch column, so a
  notice is scoped through its `sales_invoice_id`.
- **Notice PDF:** another branch's notice answers 404.
- **Blocks:** `GET /einvoice/offline-blocks` already followed the workspace
  branch (branch-code aliases); it is unchanged.
- **The app:** never filters rows itself. The scope line says
  "Company-wide" for an administrator and "Your assigned branch only" for
  staff.

## The screen

- **Offline invoice mappings:** offline reference, server serial
  (`finalNumber`, else `invoiceNo`, else "Not assigned yet"), status, capture
  and receipt times in Manila, device, and any serial change with its reason.
- **Adjustment notices:** each opens `/more/reconciliation/notices/<id>`,
  which shows the notice's facts and the server's PDF bytes (checked to be a
  PDF; never rendered locally), with print and share.
- **Historical reserved number blocks:** range, recorded cursor and unused
  count, branch code, device, document type.
- **Serials:** every serial is the server's string, unchanged (leading zeros
  kept).
- **Freshness:** reads are fresh (`Cache-Control: no-store`), never cached,
  and rebuilt on a workspace change.
- **States:** loading, denied, failed and offline each have their own state,
  and pull to refresh reloads.

## No reservation (REL-1)

The app has no route, action or call for `POST /einvoice/offline-blocks`.
The server keeps reservations gated: 409 for anyone
(`assertOfflineFinalIssuanceAllowed`).

## Tests

- `test/offline_reconciliation_test.dart`
- `integration_test/offline_reconciliation_test.dart`, with the sandbox seed
  `integration_test/support/offline_reconciliation_seed.mjs`
- `apps/backend/test/offline-reconciliation-scope.e2e-spec.ts` (harness)

## Facts (UIUX-P4)

- A mapping's Status is a pill with a word and an icon; the facts are
  `FactRow`s (through `OfflineFact`), with values at the right edge.

## Review reasons (RON-319)

A mapping lists the server's `reviewReasons` under its facts, as the web does.
The web's BIR certification diagnostics stay out (REL-1).
