# Tasks: Reports, Analytics, and Workflow Tasks

Source stories: `QBY-RPT-*`, `QBY-WF-*`

## Module: BIR Reports

Route:

- `/accounting/bir-reports`

Tasks:

- [ ] Build BIR reports table, report generator, detail preview, and export controls.
- [ ] Support daily sales report by terminal, branch, business date, and receipt range.
- [ ] Support VAT and sales summary by period.
- [ ] Support discount, void, refund, and return reports.
- [ ] Pull data from posted sales, payments, discounts, voids, refunds, returns, X readings, and Z readings.
- [ ] Include taxpayer identity, TIN, RDO, branch, terminal, MIN/serial, PTU/accreditation, report period, and generated timestamp.
- [ ] Validate that required setup data exists before report generation.
- [ ] Mark report statuses: Generated, Reviewed, Filed, Exported, and Archived.
- [ ] Export reports to PDF/CSV as needed.
- [ ] Audit generation, review, filing, export, and amendment.
- [ ] Seed generated and reviewed BIR report examples.
- [ ] Add tests for daily report totals, VAT summary, void/refund inclusion, setup blocking, and export.

## Module: Business Intelligence and Analytics

Route:

- `/accounting/bi-analytics`

Tasks:

- [ ] Build executive analytics dashboard with revenue, sales volume, tax, margin, AR, AP, cash, and compliance widgets.
- [ ] Add date, branch, terminal, customer type, product category, and payment method filters.
- [ ] Show trend charts for sales, VAT, refunds, discounts, payments, and cash variance.
- [ ] Show KPI target management for revenue, collection rate, reconciliation completion, report filing, and backup success.
- [ ] Add health signals for overdue AR, unresolved reconciliation items, failed backups, missing setup, unposted journals, and incomplete Z readings.
- [ ] Add predictive outlook or simple forecast view where data is sufficient.
- [ ] Provide drill-down links from analytics widgets to source pages.
- [ ] Handle empty data states for new workspaces.
- [ ] Audit KPI target changes and dashboard exports.
- [ ] Seed enough data to make dashboard widgets meaningful.
- [ ] Add tests for filter behavior, KPI target edit, health signal links, empty state, and export.

## Module: Task Manager

Route:

- `/accounting/task-manager`

Tasks:

- [ ] Build task manager table, board/list views, detail panel, and create/edit forms.
- [ ] Support task title, description, module, source record, assignee, due date, priority, status, checklist, and notes.
- [ ] Support workflow templates for setup review, report filing, reconciliation follow-up, backup review, overdue AR, and AP discrepancy.
- [ ] Create tasks manually and from system events.
- [ ] Link tasks to source records and audit entries.
- [ ] Track statuses: Open, In Progress, Blocked, Done, Cancelled.
- [ ] Add overdue and due-soon filters.
- [ ] Notify or surface high-priority tasks in workspace navigation if existing app patterns support it.
- [ ] Audit task creation, assignment, status change, completion, cancellation, and template changes.
- [ ] Seed open, overdue, blocked, and completed tasks.
- [ ] Add tests for task creation, source linking, template creation, status transition, and overdue filter.

Done when:

- [ ] Reports can be generated from real transactional data.
- [ ] Analytics widgets link back to source details.
- [ ] Workflow tasks can be created manually and by module events.
