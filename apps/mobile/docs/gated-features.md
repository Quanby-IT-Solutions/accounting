# Gated features

These features must stay **unavailable** in the app (guide §8). A contract, an old method name, a database table or a passing legacy fixture does not open a gate. Each one stays in the backlog until it has its own approved decision and acceptance criteria. REL-1 proves none of them can be reached.

| #   | Feature                                                       | State today                                                                                                                                                               | What the app does                                                                                                   |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | Direct BIR submission and the approved standalone JSON export | Gated until an approved versioned standalone schema, an authorized sandbox, measured acceptance and reviewed code activation exist. Legacy CAS v2.1 code doesn't open it. | No submit or export action anywhere.                                                                                |
| 2   | CWT-only correction credit memos                              | No workflow changes CWT or net due while keeping sales and output VAT.                                                                                                    | Credit memos offer only quantity returns and price reductions; never relabel a price reduction as a CWT correction. |
| 3   | Offline number block reservation and serial sync              | Reserved-number issuance is open (RON-456, RON-457). The older block records stay history.                                                                                | Numbers come only from the server pool; no `offline-blocks` write. A draft gets no number.                          |
| 4   | Financial electronic replacement of paper downtime originals  | The paper register and source copies don't post.                                                                                                                          | Paper records are evidence only; no action posts revenue, tax or payments from them.                                |
| 5   | Unapproved commercial automation                              | No mobile subscription prices, cancellation timetable, archive retrieval entitlement or automatic termination or purge.                                                   | No billing or subscription screens; nothing is purged automatically.                                                |
| 6   | An assumed independent approver or warehouse automation       | Credit approval doesn't force a second person; restock evidence isn't a stock movement module.                                                                            | Show approval as the server reports it; never claim two-person approval or a stock movement.                        |

Row 1 is not the record's own data files. INV-15 and CRD-7 (owner decision, 2026-12-14: parity with the web) download an issued invoice's JSON and audit history, and a posted credit memo's JSON (`invoice-data-downloads.md`). They are labelled "Download … (JSON)", never "Export JSON". The BIR preview downloads (`/invoice-json/{id}/eis-preview`, `/files`) and `bir-eis` stay gated and are never asked for.

Also out of scope (guide §1): retired procurement, purchasing, payroll, general-ledger workspaces, tax-return filing, subscription billing and platform operations. Platform and client lifecycle controls need a separately approved administrator scope: client workspaces, onboarding review and the operations report, incident, release log, support contact and service notice tools were approved for web parity (RON-320 to RON-322).

## Gated backlog

**Collections (M12, F4, G03, PRD D1).** Product approved the COL-1 scope on 2026-12-12 (`docs/collections-scope.md`). COL-1 mounted `payments.create` and COL-2 mounted `payments.list` and `payments.get`; each was removed from the gate list. `acknowledge`, `recordQlegalPayment`, `updateReconciliation` and `reverse` stay gated.

## Gated operations (REL-1)

The contract methods below exist (pinned artifact
`packages/contracts/mobile/orpc-contract.json`), and the app must never call
them. The list lives in `apps/mobile/test/gated_operations.dart`.

| Item    | Procedure                                                                                                                               | Method and path (`/api/v1`)                                                                                                                                             |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1       | `birEis.health`, `birEis.list`, `birEis.get`, `birEis.retry`                                                                            | `GET /bir-eis/health`, `GET /bir-eis/submissions`, `GET /bir-eis/submissions/{id}`, `POST /bir-eis/submissions/{id}/retry`                                              |
| 3       | `einvoiceFunctional.reserveOfflineBlock`                                                                                                | `POST /einvoice/offline-blocks` (reading the historical blocks, `GET`, is allowed: OFF-6)                                                                               |
| 3       | `einvoiceFunctional.syncOfflineSerial`                                                                                                  | `POST /einvoice/offline-serial-sync` (offline drafts sync through `POST /offline/sync`, OFF-3, and stay drafts)                                                         |
| 5       | `salesInvoices.recordQlegalPlatformFee`, `recordQlegalSalesInvoice`, `recordQlegalServiceInvoice`, `getQlegalInvoicePdf`                | `POST /sales-invoice-official-receipt/quanby-platform-fees`, `POST …/qlegal/sales-invoices`, `POST …/qlegal/service-invoices`, `GET …/qlegal/service-invoices/{id}/pdf` |
| Backlog | `payments.acknowledge`, `recordQlegalPayment`, `updateReconciliation`, `reverse` (`create`, `list` and `get` opened by COL-1 and COL-2) | `/payments/acknowledgements`, `/payments/qlegal/payments`, `/payments/{id}/reconciliation`, `/payments/{id}/reverse`                                                    |

Items 2, 4 and 6 have no operation of their own. They are checked in the
app instead:

- **Item 2:** credit memo kinds are exactly `quantity_return` and
  `price_reduction`.
- **Item 4:** the only paper-register write is OFF-8's evidence record
  (`POST /einvoice/downtime-paper-invoices`). It creates no sale, VAT or
  payment, and there is no "replace" or "post" action for a paper record.
- **Item 6:** no route, destination or visible text offers a second
  approver, a warehouse or a stock movement.

### How REL-1 proves it

- **`test/gated_operations_test.dart` (AC1):**
  - every gated operation exists in the pinned contract with its method and
    path, so the list can't go stale silently;
  - no app source file names a gated-only path (`bir-eis`,
    `offline-serial-sync`, `quanby-platform-fees`, `/qlegal/`, `/payments`);
  - nothing writes to `offline-blocks` and nothing calls
    `reserveOfflineBlock`;
  - the real route table (every full path in `appRouterProvider`) and every
    shell destination contain no gated word;
  - no visible string offers a gated action ("Submit to BIR", "Export
    JSON", "Reserve block", "CWT correction", "Subscription", "Second
    approver", "Stock movement", "Record payment" and similar);
  - credit memo kinds are only the two allowed.
- **`integration_test/gated_features_test.dart` (AC2):** on a device against
  the sandbox, the business administrator (All branches) and assigned-branch
  staff each open every destination they are shown. The captured network has
  zero requests matching a gated operation, and no screen offers a gated
  action.

## Acceptance criteria for a future release

A gate opens only with its own ticket, product approval and these criteria.
The ticket removes the item's entries from `gated_operations.dart` in the
same change.

1. **BIR submission and JSON export**
   - an approved, versioned standalone schema;
   - an authorized BIR sandbox and its credentials, held server-side only;
   - measured acceptance on that sandbox;
   - a reviewed code activation behind a server flag that defaults off.
   - The app shows submission status only as the server reports it, never
     retries on its own, and never shows a submission while the flag is off
     (P15).
2. **CWT-only credit memos**
   - an approved accounting rule that changes CWT or net due while keeping
     sales and output VAT;
   - a server calculation with fixtures (FND-5);
   - an audited approval.
   - The app never relabels a price reduction.
3. **Offline number blocks** (reserved-number issuance opened by RON-456 and RON-457)
   - an approved reservation policy (ranges, expiry, device binding, loss
     handling);
   - a server that allocates and enforces the ranges (P07) and its
     reconciliation (OFF-6);
   - a replay-safe reservation proven by a harness spec.
   - Until then, OFF references stay draft references.
4. **Electronic replacement of paper originals**
   - an approved posting rule that books the paper original once, with no
     double counting against the paper register (OFF-7 totals);
   - an audited, idempotent write;
   - a reversal path through credit memos (P10).
5. **Commercial automation**
   - approved prices, a cancellation timetable, archive-retrieval
     entitlement and termination or purge rules, with notice to the
     customer;
   - nothing runs automatically without an operator decision.
6. **Independent approver or warehouse automation**
   - an approved segregation-of-duties rule enforced by the server (a second
     person, never the requester);
   - for stock, an approved stock-movement module.
   - The app shows only what the server enforces.

- **Collections (COL-1, COL-2):** product approval of the collection scope
  (PRD D1), and a mounted backend API that keeps money in decimal strings and
  writes with idempotency keys.

## Respect server-side switches too

P15: if a server feature flag or setting disables something (BIR integration, official offline numbers), the app hides it even when a contract or button exists.
