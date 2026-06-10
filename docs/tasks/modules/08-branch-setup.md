# Module Tasks: Branch Setup

Route: `/accounting/branch-setup`  
Source stories: `QBY-SETUP-BR-001`, `QBY-SETUP-BR-002`, `QBY-SETUP-BR-003`  
Priority: P0

## Scope

Maintain head office and branch compliance data required by terminals, receipts, and BIR reports.

## Tasks

- [ ] Build page-specific branch list, metrics, status tabs, search, filters, detail view, and create/edit modal.
- [ ] Support branch code, branch name, branch type, head office flag, RDO code, address, permit-to-use number, contact email, contact phone, status, and notes.
- [ ] Enforce one active head office branch.
- [ ] Make active branches selectable in POS terminals, users, sales, reports, and analytics.
- [ ] Prevent deletion or archive when a branch has active terminals or posted transactions unless a safe replacement flow exists.
- [ ] Display branch compliance completeness in setup progress.
- [ ] Support branch status Draft, Active, For Review, and Archived.

## Validation

- [ ] Require branch code.
- [ ] Require branch name.
- [ ] Require RDO code.
- [ ] Require address.
- [ ] Require permit-to-use number.
- [ ] Validate unique branch code.
- [ ] Validate at least one active head office.

## Data, Audit, Seed, And Tests

- [ ] Confirm schema requires branch compliance fields used by setup.
- [ ] Seed head office plus sample branch/training branch records.
- [ ] Audit create, edit, head office changes, activate, archive, restore, and compliance updates.
- [ ] Test unique branch code, required compliance data, head office rule, linked terminal prevention, setup completeness, and direct route load.

## Done

- [ ] At least one compliant head office branch can support terminal registration and receipt output.
