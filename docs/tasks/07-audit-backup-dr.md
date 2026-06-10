# Tasks: Audit, Backup, and Disaster Recovery

Source stories: `QBY-AUD-*`, `QBY-BDR-*`

## Module: Audit Trail

Route:

- `/accounting/audit-trail`

Tasks:

- [ ] Build immutable audit trail table, detail view, and filter panel.
- [ ] Capture actor, timestamp, module, action, source record, reference number, IP/session metadata where available, old values, new values, and reason.
- [ ] Track setup, sales, finance, books, reports, security, backup, restore, import, export, and deletion actions.
- [ ] Search by reference number, module, actor, action, date range, status, and text.
- [ ] Filter sensitive security events separately.
- [ ] Prevent editing or deleting audit events through the UI.
- [ ] Mask secrets, passwords, tokens, and direct payment identifiers.
- [ ] Add export controls for audit review.
- [ ] Add retention policy fields if required by compliance.
- [ ] Seed audit events across all major module types.
- [ ] Add tests for event creation, filtering, sensitive masking, export, and no-edit behavior.

## Module: Backup and Disaster Recovery

Route:

- `/accounting/backup-disaster-recovery`

Tasks:

- [ ] Build backup dashboard, job table, restore-test table, and detail views.
- [ ] Track backup job name, scope, schedule, status, started at, completed at, duration, file/location reference, size, checksum, and error message.
- [ ] Track restore test date, environment, restored backup, tester, result, evidence, RPO, RTO, and notes.
- [ ] Show status for Scheduled, Completed, Failed, Reviewed, and Archived.
- [ ] Add manual backup trigger if safe in the local development environment.
- [ ] Add restore-test recording workflow.
- [ ] Highlight missed backups, failed backups, stale restore tests, and RPO/RTO breaches.
- [ ] Audit backup job creation, run completion, failure, review, restore test, and DR status changes.
- [ ] Seed successful, failed, scheduled, and reviewed backup/restore examples.
- [ ] Add tests for status display, failure state, restore-test creation, RPO/RTO breach flag, and audit events.

Done when:

- [ ] Every material system action can be reconstructed from audit trail records.
- [ ] Backup and restore readiness is visible without reading server logs.
- [ ] Audit and BDR pages never expose secrets.
