# Free-text lines and inline items (INV-11)

The new-invoice editor ([`invoice-editor.md`](invoice-editor.md)) adds a line
three ways. This page covers the last two (M07, M08, M22).

## Free-text line (AC1)

- **Free-text line** opens a sheet with a description (required), unit and unit
  price. Quantity starts at 1 and is edited on the line like any other.
- Nothing is written to the catalog. The line is a `LinePick` with an empty item
  ID, so the request carries **no `productServiceId`**. `sales_invoice_line.product_service_id`
  stays null; the table has no separate free-text column, so "free text" means
  a null `product_service_id` with a typed description.
- On the phone the line shows "Free text · not a catalog item". The server still
  prices it and refuses a bad quantity or price (field errors under the line).
- Anyone with `invoice.draft.write` can add one.

## Inline item (AC2, AC3, AC4)

- **New catalog item** is shown only with `setup.catalog.manage`. Without it the
  button is hidden. A forced open of the sheet shows the denied state and sends
  nothing. A forced `POST /workspace-data/products-services` is refused by the
  server with 403 and audited once (module `setup`, SET-8's marker).
- The sheet saves through `POST /workspace-data/products-services` in
  quick-create mode (`{mode: "create", quickCreate: true, type, name, ...}`), as
  the registered write `catalog.save` (see [`write-operations.md`](write-operations.md)).
  No new `WriteOperation` was added: it is the same endpoint and the same
  not-replay-safe operation.
- **Only filled fields are sent.** The name and type are required. Unit price,
  unit and SKU are sent only when the user typed them. The statutory
  classification, discountable and food flags, account mappings, cost and status
  are never sent. The server keeps the classification null (it refuses one sent
  during quick-create), makes the item active with cost 0 and a description from
  the name, and makes a SKU for a Product that has none. The discountable and
  food flags are yes/no columns with no "unset" value, so quick-create stores
  `discountable = false` and `is_food = false`. Review them in the catalog.
- **The returned ID is used once.** `CatalogRepository.save` returns the `id`
  from `{ok, id}`. The sheet adds that item to the invoice by that ID. After an
  answer with an ID, nothing is sent again.
- **A failed refresh is not a failed save.** If the catalog cannot be re-read,
  the saved item is still added by its ID. Retry refresh only reads the catalog.
- **A lost answer** keeps the idempotency key. Save again sends the same key and
  body, and the server answers with the same item, so one item exists. A changed
  body is a new intent with a new key.
- A workspace switch closes the sheet, and a result from another company is never
  added (P03).

## Tests

- `test/invoice_inline_item_test.dart`: bodies (AC4), the controller (AC2), the
  repository, and the lines section (AC1, AC3).
- `apps/backend/src/modules/v1/workspace-data/inline-item-quick-create.spec.ts`:
  the ID answered once, the classification kept unset.
- `apps/backend/test/inline-item-quick-create.e2e-spec.ts`: replay, changed body,
  403 + audit (written, not run: no Docker).
