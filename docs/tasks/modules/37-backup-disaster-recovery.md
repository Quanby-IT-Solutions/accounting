# Module Tasks: Backup and Disaster Recovery

Route: `/accounting/backup-disaster-recovery`  
Source stories: `QBY-BDR-001`, `QBY-BDR-002`, `QBY-BDR-003`  
Priority: P1

## Scope

Track backup jobs, restore tests, RPO/RTO compliance, and DR readiness.

## Tasks

- [ ] Build page-specific backup/DR dashboard, metrics, status tabs, job table, restore-test table, detail views, and review actions.
- [ ] Track backup job name, scope, schedule, status, started at, completed at, duration, storage reference, size, checksum, and error message.
- [ ] Track restore test date, environment, backup used, tester, result, evidence, RPO, RTO, and notes.
- [ ] Show statuses Scheduled, Running, Completed, Failed, Reviewed, and Archived.
- [ ] Highlight missed backups, failed backups, stale restore tests, RPO breaches, and RTO breaches.
- [ ] Add manual backup trigger only if safe for local/development environment.
- [ ] Add restore-test recording workflow.
- [ ] Keep secrets and storage credentials out of the UI and audit records.
- [ ] Support export of DR evidence.

## Validation

- [ ] Require backup job name and scope.
- [ ] Require restore test result and backup reference.
- [ ] Validate RPO/RTO values are numeric and non-negative.
- [ ] Validate failed backup requires error message.
- [ ] Validate completed restore test has evidence or notes.

## Data, Audit, Seed, And Tests

- [ ] Seed scheduled, running, completed, failed, reviewed, stale restore, and RPO/RTO breach examples.
- [ ] Audit backup job changes, run completion, failure, review, restore test, DR status changes, manual trigger, and export.
- [ ] Test status display, failure state, restore-test creation, RPO/RTO breach flag, secret masking, audit events, and direct route load.

## Done

- [ ] Backup and restore readiness is visible and reviewable without reading server logs.
