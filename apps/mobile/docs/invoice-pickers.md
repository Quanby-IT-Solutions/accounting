# Invoice pickers (INV-4)

Invoices › **New invoice** opens the new-invoice editor (`/invoices/new`),
where the buyer and the line items are picked from the company's master
records (M08). INV-4 builds the two picker sheets and the buyer and lines
part of the editor; INV-5 adds the header, quantities, the server preview and
the save. Nothing on this screen writes. Inline creation and free-text items
(INV-11) and blocked-customer credit checks (INV-7) are out of scope.

## Where it opens

- The Invoices destination's **New invoice** action carries
  `route: '/invoices/new'` (`lib/core/navigation/destinations.dart`). An
  enabled action with a route opens it; without a route it still says when
  it arrives.
- The route is registered before `/invoices/:id`, so "new" is never read as
  an invoice ID.

## Customer picker (AC1)

- **Source:** `GET /workspace-data/customers`, through SET-7's
  `customersProvider`. The server scopes it to the current company.
- **Active only, on the phone:** `pickableCustomers`
  (`lib/features/invoices/data/invoice_pickers.dart`) offers the protected
  walk-in first, then the active customers in the server's order. Archived,
  draft and for-review customers never appear.
- **Search** matches the name, customer number or TIN, any case. The walk-in
  stays offered whatever the query.
- **The walk-in** is marked "Walk-in · Protected, can't be edited". A Blocked
  customer is labelled Blocked; the credit check itself is the server's
  (INV-7).
- **The search has a clear button.**

## The buyer name (AC2)

- Picking a customer fills the buyer name with its saved name. The line under
  it shows the customer number and type.
- Any change to the typed buyer name drops the picked record, so the ID a
  draft would send (`customerId`) can't stay behind a different name. The
  line then reads **"No customer selected"** until a customer is picked
  again.
- **The walk-in is locked on the invoice.** Its name field is read-only with
  "The walk-in customer is protected. Clear it to type another buyer."
  **Clear buyer** empties it.

## Item picker (AC3)

- **Source:** `GET /workspace-data/products-services`, through SET-8's
  `catalogProvider`.
- **Active sellable only, on the phone:** `searchItems` starts from SET-8's
  `sellableItems` (active items of a type the issuing scope allows) and
  narrows it by name, SKU or barcode.
- **Each item shows its SKU and unit price** exactly as the server sent it, a
  decimal string (`SKU 123 · 150.00 per piece`). Nothing is rounded or
  recomputed on the phone (P05).
- A picked item is added to **Lines** with the same detail; each line can be
  removed.

## Company switch (AC4, P03)

- A switch is a change of user, company, branch or context generation
  (`sameWorkspace`).
- A picker that is open during a switch closes itself, and its answer is
  dropped even if it returns (`pickCustomer`, `pickItem`), so a pick from
  another company is never used.
- The editor drops the buyer and lines picked before the switch.

## Access (AC5)

- **Phone:** the editor and both pickers need `invoice.draft.write`. A forced
  open without it, in a read-only workspace or with All branches selected,
  shows the denied state with the reason and loads nothing.
- **Server:** the pickers only read. The write they lead to is the invoice
  draft save. Draft create (`POST`) and update (`PATCH`) on
  `sales-invoice-official-receipt` carry
  `@AuditPageDenial({ module: "sales-invoice", entityName: "Sales invoice draft" })`:
  a refusal answers the same 403 and is audited once, without copying
  anything from the refused draft. The picker reads
  (`customers_GET`, `products_services_GET`) stay open and unaudited.

## Writes

The pickers and the editor send no write, so the write register
([`write-operations.md`](write-operations.md)) and the `setup_readiness`
exception list are unchanged.

## Tests

- `test/invoice_pickers_test.dart` (20): what the pickers offer and search,
  the walk-in pinned and locked, the buyer name clearing the customer, a
  workspace switch, the "New invoice" route; widget tests for AC1 to AC5,
  including a customer and an item picker forced open without the key.
- Backend: `invoice-draft-denial.spec.ts` (5) checks the audit marker on
  draft create and update, that the other invoice endpoints and the picker
  reads are unchanged, and the one masked audit row. Two INV-4 cases in
  `apps/backend/test/setup-read-only.e2e-spec.ts` (a read-only client
  workspace and a user without write authority) are written but not run:
  they need the Docker harness.
