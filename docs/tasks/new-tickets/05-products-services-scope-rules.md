# New Ticket: Products and Services Scope Rules

Route: `/accounting/products-services`  
Source stories: `QBY-SETUP-PS-SCOPE-001`, `QBY-SETUP-PS-SCOPE-002`, `QBY-SETUP-PS-SCOPE-003`  
Priority: P0

## Scope

Enforce product/service catalog rules based on the company's configured issuing scope.

## Tasks

- [ ] Load company issuing scope in Products and Services API responses.
- [ ] Restrict active item types based on issuing scope:
  - `goods_only`: allow `Product` only.
  - `services_only`: allow `Service` and `Fee` only.
  - `goods_and_services`: allow `Product`, `Service`, and `Fee`.
- [ ] Update create/edit validation in UI and API.
- [ ] Update setup completion so active sellable items must be compatible with company issuing scope.
- [ ] Make inventory and COGS mappings required only for stock products.
- [ ] Make sales account and tax configuration required for all active sellable item types.
- [ ] Update default drafts so service and fee items do not force inventory/COGS account fields.
- [ ] Update sales invoice line validation so incompatible product/service IDs cannot be used.

## Validation

- [ ] Reject activating a service or fee item for a goods-only company.
- [ ] Reject activating a product item for a services-only company.
- [ ] Require inventory account and COGS account for Product.
- [ ] Do not require inventory account and COGS account for Service or Fee.
- [ ] Require active tax code and sales account for all item types.
- [ ] Reject archived or inactive items in sales invoice lines.

## Data, Audit, Seed, And Tests

Likely files:

- `apps/web/app/(site)/(workspace)/accounting/products-services/page.tsx`
- `apps/web/app/api/v1/products-services/route.ts`
- `apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts`
- `packages/db/src/schema.ts`
- `packages/db/src/seed.ts`
- `apps/web/e2e/products-services.spec.ts`

Tests:

- [ ] Test goods-only setup blocks active service item.
- [ ] Test services-only setup blocks active product item.
- [ ] Test both scope allows products and services.
- [ ] Test services do not require inventory/COGS mappings.
- [ ] Test sales invoice creation rejects incompatible item type.

## Done

- [ ] The catalog cannot make setup or sales inconsistent with the taxpayer's declared goods/services issuing scope.
