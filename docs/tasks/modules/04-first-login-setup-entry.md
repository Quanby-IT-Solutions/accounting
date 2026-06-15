# Module Tasks: First-Login Setup Entry

Route: `/accounting/company-profile`  
Source stories: `QBY-ONBOARD-001`, `QBY-ONBOARD-002`  
Priority: P0

## Scope

Show "Setup your account" immediately after first login and require setup completion before operations.

## Tasks

- [ ] Show a first-login setup panel above the company profile records when setup is incomplete.
- [ ] Show setup progress for Company Profile, Chart of Accounts, Tax Configuration, Branch Setup, POS Terminals, Products and Services, Customers, and Users and Roles.
- [ ] Mark each setup step as complete, incomplete, or needs review.
- [ ] Highlight the next incomplete step.
- [ ] Add direct action links to every setup route.
- [ ] Add "Continue Setup" action that opens the next incomplete setup page.
- [ ] Add completed setup state when all checks pass.
- [ ] Persist setup status in the database.
- [ ] Recalculate setup status after setup records are created or updated.
- [ ] Keep setup panel responsive on mobile.
- [ ] Prevent transaction modules from loading while setup is incomplete.

## Required Setup Rules

- [ ] Company profile has required taxpayer, BIR, software, address, email, and phone fields.
- [ ] Chart of accounts has all required posting accounts.
- [ ] Tax configuration has active VAT and non-VAT/exempt mappings.
- [ ] Branch setup has one active head office branch.
- [ ] POS terminals has one active terminal with valid sequence and compliance data.
- [ ] Products/services has one active sellable item with required account and tax mappings.
- [ ] Customers has protected walk-in customer and valid required fields.
- [ ] Users and roles has one active Super Administrator linked to company/branch/terminal context.

## Tests

E2E spec: `apps/web/e2e/04-first-login-setup.spec.ts`

- [ ] Fresh seeded login shows setup panel.
- [ ] Incomplete setup blocks dashboard.
- [ ] Completing each setup step updates progress.
- [ ] All setup complete hides or changes the panel to completed state.
- [ ] Mobile viewport keeps setup steps readable.

## Done

- [ ] First login clearly tells the user what setup is missing and blocks operations until setup is complete.
