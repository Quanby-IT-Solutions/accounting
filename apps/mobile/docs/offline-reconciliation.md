# Offline numbers and reconciliation (OFF-6)

Invoices → More actions → Reconciliation (`/more/reconciliation`) is a read-only view of how
offline work reconciled (M26, G04): the historical reserved number blocks,
the offline references mapped to the server's serials, and the Offline Sync
Adjustment Notices. It never reserves, finalizes or renumbers a number.

## Who sees it

| Key | Server rule | Read |
| --- | --- | --- |
| `downtime.numbers.view` | the `/accounting/sales-invoice` grant | `GET /einvoice/offline-blocks` |
| `downtime.reconciliation.view` | the `/accounting/sales-invoice` or `/accounting/offline-reconciliation` grant | `GET /einvoice/offline-reconciliation`, `GET /einvoice/offline-sync-notices/{id}/pdf` |
| `downtime.archive.view` | the `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` grant | `GET /einvoice/local-archive-checks` (RON-365) |

- **Alignment:** OFF-6 aligned both keys to the server. The
  `/accounting/offline-official-numbers` grant alone opens nothing on the
  server.
- **Destination:** shown with any of the keys. Each section loads only with its
  own key.
- **Without any key:** the screen still asks the server for the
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

## Local invoice checks (RON-365)

The last section, for holders of an invoice grant, shows the local half of the
web's "Local invoice and retained certification checks". The server compares
each issued invoice with its own saved archive and returns at most these five
findings, shown in the web's words:

| Finding | Words |
| --- | --- |
| `LOCAL_ARCHIVE_MISSING` | Issued local invoice has no retained issuance archive. |
| `LOCAL_ARCHIVE_INCOMPLETE` | Saved issuance PDF preparation is incomplete. |
| `LOCAL_ARCHIVE_INVALID` | Saved archive identity or recorded amount needs review. |
| `LOCAL_ARCHIVE_NUMBER_MISMATCH` | Local and frozen invoice numbers disagree. |
| `LOCAL_ARCHIVE_AMOUNT_MISMATCH` | Local and frozen invoice amounts disagree. |

- **Left out on purpose:** the retained certification checks (every
  `RETAINED_*` finding and `LOCAL_INVOICE_MISSING`), the evidence column and
  the recorded submission statuses. They are read from BIR submission records
  through `bir-eis`, which stays gated. The section says it does not cover
  them. An invoice the web lists only because it has a retained record is not
  listed here.
- **Same calculation:** `GET /einvoice/local-archive-checks` and the web's
  `GET /bir-eis/reconciliation` share `localArchiveIssues`, so their local
  findings are equal.
- **Reads:** fresh, never cached, 25 invoices at a time from the server's
  cursor ("Load more checks"). A workspace change starts again at the first
  page.
- **Scope:** the server's, as for the mappings.
- **Failures:** a refused, failed or malformed read never looks like
  "No discrepancy identified by these checks."
- **Tests:** `test/ron_365_local_archive_checks_test.dart`, and on the backend
  `local-archive-checks.spec.ts` and `test/local-archive-checks.e2e-spec.ts`
  (harness).
