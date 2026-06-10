# Module Tasks: Customers

Route: `/accounting/customers`  
Source stories: `QBY-SETUP-CUS-001`, `QBY-SETUP-CUS-002`, `QBY-SETUP-CUS-003`  
Priority: P0

## Scope

Maintain customer master records, protected walk-in customer, and credit-sale eligibility.

## Tasks

- [ ] Build page-specific customer table, metrics, status tabs, search, filters, detail view, and create/edit modal.
- [ ] Support customer number, customer name, customer type, TIN, email, phone, address, credit limit, AR status, protected flag, status, and notes.
- [ ] Create and protect a walk-in customer for cash POS sales.
- [ ] Make active customers selectable in sales invoice, AR, billing, refunds, and reports.
- [ ] Add AR status values Cash Only, Good Standing, Watchlist, and Blocked.
- [ ] Block credit sales for blocked or over-limit customers.
- [ ] Prevent deletion of customers referenced by sales, AR invoices, payments, refunds, returns, or reports.
- [ ] Add setup-complete check for protected walk-in customer.

## Validation

- [ ] Require customer number.
- [ ] Require customer name.
- [ ] Require TIN, email, phone, and address for non-walk-in customers.
- [ ] Validate unique customer number.
- [ ] Validate credit limit is not negative.
- [ ] Validate protected walk-in customer cannot be archived or deleted.

## Data, Audit, Seed, And Tests

- [ ] Confirm schema requires TIN, email, phone, and address where needed.
- [ ] Seed walk-in, individual, corporate, government, blocked, and watchlist customers.
- [ ] Audit create, edit, credit status changes, archive, restore, and protected customer updates.
- [ ] Test required fields, walk-in protection, credit blocking, duplicate number, setup completeness, and direct route load.

## Done

- [ ] Cash and credit transactions can reliably identify the customer and credit status.
