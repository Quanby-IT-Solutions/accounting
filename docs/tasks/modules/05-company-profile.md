# Module Tasks: Company Profile

Route: `/accounting/company-profile`  
Source stories: `QBY-SETUP-CP-001`, `QBY-SETUP-CP-002`, `QBY-SETUP-CP-003`  
Priority: P0

## Scope

Maintain taxpayer identity, BIR registration, software visibility, and the first required setup step.

## Tasks

- [ ] Keep this page page-specific and do not import a generic accounting workbench screen.
- [ ] Build company profile list, metrics, status tabs, search, detail view, and create/edit modal.
- [ ] Support TIN, RDO code, registered name, trade name, business style, registered address, registered email, registered phone, BIR certificate of registration number, PTU/accreditation number, software name, software version, and compliance notes.
- [ ] Add status values Draft, Active, For Review, and Archived.
- [ ] Allow exactly one active production company profile.
- [ ] Allow draft records for review without marking setup complete.
- [ ] Add archive/restore behavior for non-active or replaceable records.
- [ ] Show "Setup your account" panel when setup is incomplete.
- [ ] Mark company profile setup complete only when all required compliance fields are valid.
- [ ] Make company data available to receipt previews, BIR reports, and printed/exported documents.

## Validation

- [ ] Require TIN.
- [ ] Require RDO code.
- [ ] Require registered name.
- [ ] Require registered address.
- [ ] Require registered email.
- [ ] Require registered phone.
- [ ] Require BIR certificate of registration number.
- [ ] Require PTU/accreditation number.
- [ ] Require software name and version.
- [ ] Validate TIN format consistently with existing schema/UI standards.

## Data, Audit, Seed, And Tests

E2E spec: `apps/web/e2e/05-company-profile.spec.ts`

- [ ] Confirm `packages/db/src/schema.ts` makes required company setup fields not nullable where appropriate.
- [ ] Add seed data for one complete active company and at least one draft/review sample.
- [ ] Audit create, edit, activate, archive, restore, setup-complete calculation, and export.
- [ ] Test required fields, active uniqueness, setup completion, archive/restore, and direct route load.

## Done

- [ ] Company profile data can satisfy setup and feed receipts/reports without missing compliance fields.
