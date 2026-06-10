# Module Tasks: POS Terminals

Route: `/accounting/pos-terminals`  
Source stories: `QBY-SETUP-POS-001`, `QBY-SETUP-POS-002`, `QBY-SETUP-POS-003`  
Priority: P0

## Scope

Register POS terminal identity, compliance numbers, receipt sequences, and online/offline state.

## Tasks

- [ ] Build page-specific terminal table, metrics, status tabs, search, filters, detail view, and create/edit modal.
- [ ] Support terminal number, MIN, serial number, model, branch, accreditation number, permit-to-use number, software version, online status, sequence prefix, current receipt number, next receipt number, status, and notes.
- [ ] Maintain receipt sequence per terminal.
- [ ] Make active terminals selectable in sales invoice, X Reading, Z Reading, payments, and reports.
- [ ] Prevent sales posting when terminal is inactive, disabled, missing compliance data, or missing valid receipt sequence.
- [ ] Show online, offline, training, disabled, and archived states.
- [ ] Update terminal online state without losing terminal compliance history.
- [ ] Add setup-complete check for at least one active terminal with valid sequence.

## Validation

- [ ] Require terminal number.
- [ ] Require MIN.
- [ ] Require serial number.
- [ ] Require model.
- [ ] Require branch.
- [ ] Require accreditation number.
- [ ] Require permit-to-use number.
- [ ] Validate unique terminal number and serial number.
- [ ] Validate receipt sequence range and next number.

## Data, Audit, Seed, And Tests

- [ ] Confirm schema makes terminal compliance fields required.
- [ ] Seed one active terminal and one training/offline terminal.
- [ ] Audit registration, edit, status change, sequence change, and online-state update.
- [ ] Test duplicate serial number, missing sequence, disabled-terminal sales block, setup completeness, and direct route load.

## Done

- [ ] Sales can safely assign receipt numbers from a compliant active terminal.
