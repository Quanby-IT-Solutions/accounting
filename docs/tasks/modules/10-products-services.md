# Module Tasks: Products and Services

Route: `/accounting/products-services`  
Source stories: `QBY-SETUP-PS-001`, `QBY-SETUP-PS-002`, `QBY-SETUP-PS-003`  
Priority: P0

## Scope

Maintain sellable products/services and their default tax and accounting mappings.

## Tasks

- [ ] Build page-specific products/services table, metrics, status tabs, search, filters, detail view, and create/edit modal.
- [ ] Support SKU, barcode, description, item type, category, unit, price, cost, tax configuration, sales account, inventory account, COGS account, discountable flag, active flag, status, and notes.
- [ ] Make active items searchable from sales invoice lines.
- [ ] Default tax code and account mappings into invoice line postings.
- [ ] Support product, service, fee, taxable, exempt, discountable, and non-discountable behaviors.
- [ ] Prevent archive/delete for items referenced by open sales, returns, refunds, or posted transactions.
- [ ] Add setup-complete check for at least one active sellable item with full mappings.

## Validation

- [ ] Require SKU or product code if used by schema.
- [ ] Require barcode.
- [ ] Require description.
- [ ] Require tax configuration.
- [ ] Require sales account.
- [ ] Require inventory account for stock products.
- [ ] Require COGS account for stock products.
- [ ] Validate price and cost are not negative.
- [ ] Validate required mappings exist and are active.

## Data, Audit, Seed, And Tests

- [ ] Confirm schema requires barcode, description, tax mapping, and account mappings.
- [ ] Seed realistic product and service records.
- [ ] Audit create, edit, activate, archive, restore, price change, and mapping changes.
- [ ] Test required mappings, negative values, invoice defaults, blocked archive, setup completeness, and direct route load.

## Done

- [ ] Sales lines can use products/services without missing tax or posting mappings.
