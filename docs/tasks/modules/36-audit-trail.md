# Module Tasks: Audit Trail

Route: `/accounting/audit-trail`  
Source stories: `QBY-AUD-001`, `QBY-AUD-002`, `QBY-AUD-003`  
Priority: P0

## Scope

Capture immutable audit evidence for setup, transactions, reports, security, backups, imports, exports, and destructive actions.

## Tasks

- [ ] Build page-specific audit trail table, metrics, status tabs, search, filters, detail view, and export controls.
- [ ] Capture actor, timestamp, module, action, source record, reference number, IP/session metadata where available, old values, new values, reason, and severity.
- [ ] Track setup, sales, finance, books, reports, security, backup, restore, import, export, and deletion actions.
- [ ] Search by reference number, module, actor, action, date range, severity, source record, and text.
- [ ] Filter sensitive security events separately.
- [ ] Prevent editing or deleting audit events from the UI.
- [ ] Mask secrets, passwords, tokens, card/payment identifiers, and sensitive auth details.
- [ ] Add export controls for review.
- [ ] Add retention fields if required by compliance.

## Validation

- [ ] Require module, action, actor/system actor, and timestamp.
- [ ] Validate action is from known audit action list.
- [ ] Validate masked fields before save.
- [ ] Prevent UI mutation of stored audit records.

## Data, Audit, Seed, And Tests

- [ ] Seed audit events across auth, setup, sales, finance, books, reports, backup, restore, import, export, and security.
- [ ] Audit trail itself should audit export/review actions without enabling modification.
- [ ] Test event creation, filtering, sensitive masking, export, no-edit/no-delete behavior, and direct route load.

## Done

- [ ] Material activity can be reconstructed without exposing secrets.
