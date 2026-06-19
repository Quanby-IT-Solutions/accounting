# New Ticket: Company Issuing Scope

Route: `/accounting/company-profile`  
Source stories: `QBY-SETUP-SCOPE-001`, `QBY-SETUP-SCOPE-002`, `QBY-SETUP-SCOPE-003`  
Priority: P0

## Scope

Capture the taxpayer/client issuing scope during setup so the system knows whether the company issues invoices for goods only, services only, or both goods and services.

## Regulatory Basis

- BIR RMC No. 77-2024: Invoice is the primary evidence for sales of goods and services, and taxpayers may choose invoice names based on their transactions.
- BIR Form 1906 October 2025: ATP application captures invoice details, VAT/non-VAT type, and serial number start/end.
- DTI BNRS registration guide: Business Name Descriptor is based on the Philippine Standard Industrial Classification.

Reference URLs:

- `https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024.pdf`
- `https://bir-cdn.bir.gov.ph/BIR/pdf/1906%20October%202025%20ENCS%20Final.pdf`
- `https://bnrs.dti.gov.ph/resources/registration-guide`

## Tasks

- [ ] Add company issuing scope enum/type: `goods_only`, `services_only`, `goods_and_services`.
- [ ] Add invoice strategy enum/type: `single_mixed`, `separate_goods_services`.
- [ ] Add company fields for issuing scope, invoice strategy, DTI/PSIC business descriptor, default goods invoice title, and default services invoice title.
- [ ] Update `companies` schema and add a migration that backfills existing companies to `goods_and_services` and `single_mixed`.
- [ ] Update Company Profile page fields, columns, preview sections, metrics, requirements, validation notes, seed notes, and onboarding defaults.
- [ ] Update `/api/setup/save-step` company draft handling so the new fields are persisted during first-login setup.
- [ ] Update setup completion checks so Company Profile is incomplete when issuing scope or DTI/PSIC descriptor is missing.
- [ ] Update seed data so the default company uses `goods_and_services`, `single_mixed`, and a realistic DTI/PSIC descriptor.

## Validation

- [ ] Require issuing scope.
- [ ] Require invoice strategy.
- [ ] Require DTI/PSIC business descriptor.
- [ ] Require default goods invoice title when scope is `goods_only` or `goods_and_services`.
- [ ] Require default services invoice title when scope is `services_only` or `goods_and_services`.
- [ ] Reject unknown issuing scope and invoice strategy values server-side.

## Data, Audit, Seed, And Tests

Likely files:

- `packages/db/src/schema.ts`
- `packages/db/src/migrations/*`
- `packages/db/src/seed.ts`
- `apps/web/app/(site)/(workspace)/accounting/company-profile/page.tsx`
- `apps/web/app/api/setup/save-step/route.ts`
- `apps/web/app/api/setup/checklist/route.ts`
- `apps/web/core/lib/setup-completion.ts`

Tests:

- [ ] Add or update company profile E2E coverage for required issuing scope and DTI/PSIC descriptor.
- [ ] Add a setup completion assertion that missing issuing scope blocks completion.
- [ ] Add migration/backfill verification for existing company rows.

## Done

- [ ] Company setup cannot be completed until the taxpayer's goods/services issuing scope and DTI/PSIC descriptor are captured and persisted.
