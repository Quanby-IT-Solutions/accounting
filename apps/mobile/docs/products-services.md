# Products and Services (SET-8)

Setup › Products and Services (`/more/products-services`) lists the company's
catalog as Products, Services and (legacy) Fees tabs, and adds, edits,
archives and restores items (M22, G06). Inventory movement is out of scope
(gated, guide §8). Tax treatment is chosen on invoice lines, not stored on
the catalog.

## Fields

| Field        | Server key     | Rule (server and form)                                                                             |
| ------------ | -------------- | -------------------------------------------------------------------------------------------------- |
| Item type    | `type`         | Product or Service for a new item; a saved Fee keeps its type                                      |
| Name         | `name`         | Required                                                                                           |
| Description  | `description`  | Required on the form (the server fills it from the name on a quick create)                         |
| SKU          | `sku`          | Required for Products; unique in the company (409 naming `sku`); generated for Services left blank |
| Barcode      | `barcode`      | Derived from the SKU by the server; shown read-only                                                |
| Billing unit | `unit`         | Optional                                                                                           |
| Unit price   | `unitPrice`    | Zero or more, at most two decimals; empty is 0                                                     |
| Cost         | `cost`         | Zero or more, at most two decimals; empty is 0                                                     |
| Discountable | `discountable` | Yes or No (commercial discounts only)                                                              |
| Food         | `isFood`       | Yes or No: the web's "Food / restaurant meal" switch (SET-11); a shared-bill statutory discount needs a food item on the invoice |
| Status       | `status`       | Active, Draft or For Review; Archived through Archive                                              |
| Notes        | `notes`        | Optional                                                                                           |

The server's rules are the published DTO `ProductServiceSaveSchema`
(`packages/contracts/src/product-service-dto.ts`). Today's web bodies still
parse: the Products and Services page create and edit, the archive save and
the invoice editor's quick create (INV-11). An Active item must also be a type
the company's issuing scope allows (409).

## Statutory benefit classification (AC2)

The item form has the web's review fields (RON-317): Unclassified, Not
eligible or Reviewed eligible items, the eight categories, the evidence or
reference, and the LPG kilograms or kerosene litres per catalog unit, checked
with the web's rules (`data/statutory_review.dart`). A save that sets one
needs reviewed evidence (400 naming `statutoryDiscountClassification`), and
the server records the reviewer. Nothing is inferred from the item's name. A
save whose review is unchanged leaves the classification out, so it stays as
saved; Unclassified sends `null`. Archive and restore never send it.

## Load and save

- **Load:** `GET /workspace-data/products-services`. Archived and inactive
  items are behind the "Show archived and inactive" filter.
- **Save:** `POST /workspace-data/products-services` `{mode, id?, ...draft}`,
  the adapter the web uses. The draft is the loaded record with the edits;
  the account mappings are left out, as the web does, and so is an unchanged
  classification, so the server keeps them as saved.
- **Archive and restore** are saves with `status` Archived or Active, after a
  confirmation.
- The write is registered but not replay-safe (`catalog.save`, see
  [`write-operations.md`](write-operations.md)): it is never resent
  automatically. One key per save is kept until the server answers.

## Issued invoices (AC3)

A price change never changes an issued invoice: each invoice line stores its
own `unit_price`, and the archived PDF's snapshot
(`transaction_documents.snapshot`) keeps the lines as issued.

## Archived items (AC4)

`sellableItems` (`lib/features/setup/data/products_services.dart`) is the
list an invoice line may use (INV-4's picker): active items of a type the
issuing scope allows. The server refuses an archived or inactive item on an
invoice line too ("Product/service N is not active.").

## Errors

| Answer                     | Shown                                                                                                 | Entries |
| -------------------------- | ----------------------------------------------------------------------------------------------------- | ------- |
| 400 or 409 with `field`    | The server's message on that field; "Not saved. Check the highlighted field."                         | Kept    |
| 400 or 409 without a field | "Not saved: <server message>"                                                                         | Kept    |
| 403                        | "Not saved. The server did not accept this change for your account in this workspace." Never retried. | Kept    |
| Lost answer                | "The answer was lost…"; the next save sends the same key                                              | Kept    |
| Any other failure          | "Not saved. Your entries are kept. Try again."                                                        | Kept    |

## Access (AC5)

- **Who sees it:** the products and services page grant; without it, "You
  don't have access" and nothing is loaded.
- **Who can edit:** `setup.catalog.manage`, which a read-only workspace (G08)
  never has. Otherwise there is no Add and the fields are locked.
- **Server:** a forced save without the grant, without write authority, or
  from a read-only workspace answers 403 and is audited once (`module setup`,
  `Product/Service`; proof in `apps/backend/test/setup-read-only.e2e-spec.ts`).

## Tests

- `test/products_services_test.dart`: parsing, the form rules, sellable
  items, the saved draft, tabs and filter, add, field refusals, archive and
  restore, 403 (never retried), no grant and read-only workspace.
- Backend: `products-services-dto.spec.ts` (DTO, web bodies, duplicates,
  classification), `products-issued-invoice.spec.ts` (AC3),
  `manual-invoice-lines.spec.ts` › archived catalog item (AC4),
  `setup-catalog-persistence.spec.ts`, `setup-read-only.e2e-spec.ts` (AC5)
  and `mobile-idempotency.e2e-spec.ts` (catalog.save).
