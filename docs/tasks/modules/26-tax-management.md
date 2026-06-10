# Module Tasks: Tax Management

Route: `/accounting/tax-management`  
Source stories: `QBY-FIN-TAXM-001`, `QBY-FIN-TAXM-002`, `QBY-FIN-TAXM-003`  
Priority: P1

## Scope

Manage tax records, schedules, filing statuses, and tax settlement linkage.

## Tasks

- [ ] Build page-specific tax management table, filing calendar, metrics, status tabs, search, filters, detail view, and create/edit workflow.
- [ ] Support tax type, period, due date, gross sales, taxable sales, exempt sales, zero-rated sales, output VAT, input VAT if used, payable/refundable amount, filing status, filing reference, and notes.
- [ ] Maintain recurring tax schedule templates.
- [ ] Pull source data from sales, refunds, voids, returns, purchases/AP, AR, billing, and journal entries.
- [ ] Track statuses Draft, For Review, Filed, Paid, Amended, and Archived.
- [ ] Link tax payable or settlement to journal entries and treasury payment.
- [ ] Prevent duplicate active tax records for same type and period.
- [ ] Support amendment workflow after filing.
- [ ] Export filing support reports.

## Validation

- [ ] Require tax type.
- [ ] Require tax period.
- [ ] Require due date.
- [ ] Validate duplicate period/type.
- [ ] Validate source totals reconcile to included records.
- [ ] Require filing reference before marking Filed.
- [ ] Require payment reference before marking Paid.

## Data, Audit, Seed, And Tests

- [ ] Seed monthly VAT, percentage tax, draft, filed, paid, and amended examples.
- [ ] Audit tax record create, source pull, review, file, pay, amend, archive, and export.
- [ ] Test duplicate prevention, source total calculation, filing status rules, payment linkage, amendment, and direct route load.

## Done

- [ ] Tax obligations are scheduled, calculated, filed, paid, and traceable.
