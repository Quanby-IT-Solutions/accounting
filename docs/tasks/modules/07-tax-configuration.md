# Module Tasks: Tax Configuration

Route: `/accounting/tax-configuration`  
Source stories: `QBY-SETUP-TAX-001`, `QBY-SETUP-TAX-002`, `QBY-SETUP-TAX-003`  
Priority: P0

## Scope

Configure VAT, non-VAT, exempt, and output VAT accounting rules used by products and sales.

## Tasks

- [ ] Build page-specific tax configuration table, metrics, status tabs, search, detail view, and create/edit modal.
- [ ] Support tax code, tax name, rate, treatment, effective date, expiry date, output VAT account, discount VAT rule, status, and notes.
- [ ] Add treatments for VATable, zero-rated, VAT-exempt, non-VAT, and out-of-scope.
- [ ] Make active tax codes selectable in products/services and sales invoice lines.
- [ ] Apply effective-date rules when calculating invoice taxes.
- [ ] Map VATable tax codes to output VAT account.
- [ ] Support deactivation/archive without breaking posted transaction history.
- [ ] Add setup-complete check for at least one active VAT code and one active non-VAT/exempt code.

## Validation

- [ ] Require tax code and treatment.
- [ ] Validate rate is numeric and not negative.
- [ ] Require effective date.
- [ ] Prevent overlapping active periods for the same tax code.
- [ ] Require output VAT account for VATable codes.
- [ ] Block deleting tax codes used by products or posted sales.

## Data, Audit, Seed, And Tests

E2E spec: `apps/web/e2e/07-tax-configuration.spec.ts`

- [ ] Confirm schema supports required tax fields and output VAT account reference.
- [ ] Seed standard VATable and exempt/non-VAT configurations.
- [ ] Audit create, edit, activate, deactivate, archive, restore, and effective-date changes.
- [ ] Test rate validation, effective overlap, product mapping, invoice calculation, setup completeness, and direct route load.

## Done

- [ ] Products and sales can calculate taxes from active dated configuration.
