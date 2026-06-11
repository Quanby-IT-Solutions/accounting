# Module Tasks: Customers

Route: `/accounting/customers`  
Source stories: `QBY-SETUP-CUS-001`, `QBY-SETUP-CUS-002`, `QBY-SETUP-CUS-003`  
Priority: P0

## Scope

Maintain customer master records, protected walk-in customer, and credit-sale eligibility.

## Tasks

- [x] Build page-specific customer table, metrics, status tabs, search, filters, detail view, and create/edit modal.
- [x] Support customer number, customer name, customer type, TIN, email, phone, address, credit limit, AR status, protected flag, status, and notes.
- [x] Create and protect a walk-in customer for cash POS sales.
- [ ] Make active customers selectable in sales invoice, AR, billing, refunds, and reports.
- [x] Add AR status values Cash Only, Good Standing, Watchlist, and Blocked.
- [ ] Block credit sales for blocked or over-limit customers.
- [x] Prevent deletion of customers referenced by sales, AR invoices, payments, refunds, returns, or reports.
- [x] Add setup-complete check for protected walk-in customer.

## Validation

- [x] Require customer number.
- [x] Require customer name.
- [x] Require TIN, email, phone, and address for non-walk-in customers.
- [x] Validate unique customer number.
- [x] Validate credit limit is not negative.
- [x] Validate protected walk-in customer cannot be archived or deleted.

## Data, Audit, Seed, And Tests

- [x] Confirm schema requires TIN, email, phone, and address where needed.
- [x] Seed walk-in, individual, corporate, government, blocked, and watchlist customers.
- [x] Audit create, edit, credit status changes, archive, restore, and protected customer updates.
- [x] Test required fields, walk-in protection, credit blocking, duplicate number, setup completeness, and direct route load.

## Done

- [x] Cash and credit transactions can reliably identify the customer and credit status.
