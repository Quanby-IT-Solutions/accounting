# Module Tasks: Business Intelligence and Analytics

Route: `/accounting/bi-analytics`  
Source stories: `QBY-RPT-BI-001`, `QBY-RPT-BI-002`, `QBY-RPT-BI-003`  
Priority: P2

## Scope

Provide executive KPIs, trends, health signals, and drill-downs across POS and accounting operations.

## Tasks

- [ ] Build page-specific analytics dashboard with responsive cards, charts, filters, and drill-down links.
- [ ] Show revenue, transaction count, average sale, tax, margin, AR, AP, cash, refund, discount, and compliance metrics.
- [ ] Add filters for date range, branch, terminal, customer type, product category, and payment method.
- [ ] Add trend charts for sales, VAT, refunds, discounts, payments, and cash variance.
- [ ] Add KPI target management for revenue, collection rate, reconciliation completion, report filing, and backup success.
- [ ] Add health signals for overdue AR, unresolved reconciliation, failed backups, missing setup, unposted journals, and incomplete Z Reading.
- [ ] Add forecast/predictive outlook where data is sufficient.
- [ ] Link each widget to its source page/filter.
- [ ] Handle new workspace empty state.

## Validation

- [ ] Validate date filters.
- [ ] Validate KPI target values are numeric and non-negative where needed.
- [ ] Validate drill-down links preserve filter context.
- [ ] Prevent forecast display when source data is insufficient.

## Data, Audit, Seed, And Tests

- [ ] Seed enough sales, finance, books, reports, audit, and backup data for meaningful dashboard visuals.
- [ ] Audit KPI target changes and dashboard export.
- [ ] Test filters, KPI edits, health signal links, empty state, forecast insufficient-data state, export, and direct route load.

## Done

- [ ] Super Administrator can see operational health and drill into source records.
