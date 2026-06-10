# Module Tasks: Task Manager

Route: `/accounting/task-manager`  
Source stories: `QBY-WF-TASK-001`, `QBY-WF-TASK-002`, `QBY-WF-TASK-003`  
Priority: P2

## Scope

Create, assign, template, and track workflow tasks linked to accounting modules and records.

## Tasks

- [ ] Build page-specific task manager with table/list view, optional board view, metrics, status tabs, filters, detail panel, and create/edit modal.
- [ ] Support task title, description, module, source record, assignee, due date, priority, status, checklist, comments/notes, and completion metadata.
- [ ] Support workflow templates for setup review, report filing, reconciliation follow-up, backup review, overdue AR, AP discrepancy, and tax filing.
- [ ] Create tasks manually.
- [ ] Create tasks from system events where supported.
- [ ] Link tasks to source records and audit entries.
- [ ] Track statuses Open, In Progress, Blocked, Done, Cancelled, and Archived.
- [ ] Add overdue and due-soon filters.
- [ ] Surface high-priority tasks in navigation or dashboard if existing app patterns support it.

## Validation

- [ ] Require title.
- [ ] Require due date for compliance tasks.
- [ ] Require module/source when task is record-linked.
- [ ] Validate status transitions.
- [ ] Require completion checklist where template requires it.

## Data, Audit, Seed, And Tests

- [ ] Seed open, overdue, blocked, due-soon, completed, and template-created task examples.
- [ ] Audit create, edit, assign, status change, complete, cancel, template create/edit, and source-link changes.
- [ ] Test task creation, template use, source linking, status transition, overdue filter, completion checklist, and direct route load.

## Done

- [ ] Work items can be tracked from module events through completion.
