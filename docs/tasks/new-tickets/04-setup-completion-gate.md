# New Ticket: Setup Completion Gate Alignment

Route: First-login setup and workspace route gate  
Source stories: `QBY-SETUP-GATE-001`, `QBY-SETUP-GATE-002`, `QBY-SETUP-GATE-003`  
Priority: P0

## Scope

Make the visible eight-step setup checklist match the actual route gate so operational modules cannot open until all required setup data is valid.

## Current Problem

The visible checklist includes Company Profile, Chart of Accounts, Tax Configuration, Branch Setup, POS Terminals, Products and Services, Customers, and Users and Roles. The actual completion gate currently only checks Company Profile, Chart of Accounts, and Tax Configuration. This allows operations to unlock before branch, terminal, series, catalog, customer, and user context are fully ready.

## Tasks

- [ ] Extend `SetupCompletionState` requirements to include branch setup, POS terminals, document/invoice series, products/services, customers, and users/roles.
- [ ] Update `loadSetupCompletionState` to calculate all required setup requirements from database state.
- [ ] Update `/api/setup/checklist` so step completion logic matches the route gate.
- [ ] Update `/api/setup/complete` so it only marks setup complete after all required requirements pass.
- [ ] Persist all setup checklist booleans consistently in `setup_checklist`.
- [ ] Update missing-requirements messages to identify exact incomplete steps.
- [ ] Keep setup routes accessible while setup is incomplete.
- [ ] Keep dashboard and transaction routes blocked until setup is complete.

## Required Completion Rules

- [ ] Company Profile has taxpayer identity, issuing scope, DTI/PSIC descriptor, invoice strategy, BIR registration, software identity, and contact fields.
- [ ] Chart of Accounts has all required posting accounts.
- [ ] Tax Configuration has active VAT and at least one non-VAT/exempt/zero-rated mapping.
- [ ] Branch Setup has one active head office branch.
- [ ] POS Terminals has one active compliant terminal.
- [ ] Document Series has one active non-exhausted primary invoice series for the active terminal.
- [ ] Products and Services has at least one active sellable item compatible with company issuing scope.
- [ ] Customers has at least one active customer.
- [ ] Users and Roles has one active, non-suspended Super Administrator linked to the company.

## Data, Audit, Seed, And Tests

Likely files:

- `apps/web/core/lib/setup-completion.ts`
- `apps/web/app/api/setup/checklist/route.ts`
- `apps/web/app/api/setup/complete/route.ts`
- `apps/web/app/(site)/(workspace)/accounting/company-profile/components/setup-progress-panel.tsx`
- `apps/web/e2e/04-first-login-setup.spec.ts`
- `apps/web/e2e/setup-onboarding.spec.ts`

Tests:

- [ ] Test dashboard is blocked when branch setup is missing.
- [ ] Test dashboard is blocked when POS terminal or invoice series is missing.
- [ ] Test dashboard is blocked when catalog or customer setup is missing.
- [ ] Test all requirements complete unlocks dashboard.
- [ ] Test setup panel next step points to the first incomplete required step.

## Done

- [ ] Setup status is consistent across the UI checklist, setup completion API, and route gate.
