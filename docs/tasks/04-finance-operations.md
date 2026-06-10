# Tasks: Finance Operations

Source stories: `QBY-FIN-*`

## Module: Accounts Payable

Route:

- `/accounting/accounts-payable`

Tasks:

- [ ] Build accounts payable table, detail view, and create/edit forms.
- [ ] Support purchase order, supplier, PO lines, quantities, unit cost, tax, expected delivery, invoice reference, due date, status, and notes.
- [ ] Match supplier invoice lines to purchase order lines.
- [ ] Track discrepancies for quantity, price, tax, and missing receipt.
- [ ] Create disbursement voucher from approved supplier invoice.
- [ ] Post AP invoice to expense/inventory, input tax if applicable, and AP control.
- [ ] Post disbursement voucher to AP control and cash/bank.
- [ ] Prevent payment of unapproved or disputed invoices.
- [ ] Audit PO create, invoice match, discrepancy resolution, voucher preparation, approval, payment, and reversal.
- [ ] Seed PO, matched invoice, disputed invoice, voucher, and paid examples.
- [ ] Add tests for invoice matching, discrepancy blocking, voucher creation, and ledger posting.

## Module: Accounts Receivable

Route:

- `/accounting/accounts-receivable`

Tasks:

- [ ] Build accounts receivable table, detail view, and create/edit forms.
- [ ] Support AR invoice, customer, invoice date, due date, terms, lines, tax, amount due, collected amount, credit memo amount, and aging status.
- [ ] Issue AR invoices from credit sales or manual billing.
- [ ] Record collections against AR invoice and update outstanding balance.
- [ ] Create credit memo and apply it to AR balance.
- [ ] Add aging buckets: current, 1-30, 31-60, 61-90, and over 90 days.
- [ ] Block new credit sales for blocked or over-limit customers.
- [ ] Post AR invoice, collection, and credit memo to ledger.
- [ ] Audit invoice issue, collection, credit memo, write-off, and status changes.
- [ ] Seed current, overdue, partially paid, and credited AR examples.
- [ ] Add tests for balance calculation, aging, credit block, collection posting, and credit memo application.

## Module: Billing and Collections

Route:

- `/accounting/billing-collections`

Tasks:

- [ ] Build billing and collections table, detail view, and create/edit forms.
- [ ] Support bill number, customer, billing period, bill lines, tax, charges, due date, status, collection reference, and notes.
- [ ] Create bills with multiple line items and tax treatment.
- [ ] Record full and partial collections against bills.
- [ ] Track overdue bills and collection follow-up status.
- [ ] Link bill collections to payments, AR, and bank reconciliation.
- [ ] Prevent editing bills after collection unless adjustment flow is used.
- [ ] Post bill and collection effects to ledger.
- [ ] Audit bill create, bill issue, collection, adjustment, cancellation, and export.
- [ ] Seed issued, partially collected, overdue, and fully collected bill examples.
- [ ] Add tests for line totals, partial collection, overdue status, and blocked edit after collection.

## Module: Treasury

Route:

- `/accounting/treasury`

Tasks:

- [ ] Build treasury dashboard/table, bank account detail view, and transaction forms.
- [ ] Support bank account code, bank name, account number mask, currency, opening balance, current balance, status, and notes.
- [ ] Support treasury transactions for deposit, withdrawal, transfer, bank charge, interest, fund release, and adjustment.
- [ ] Import bank statement files or manually enter statement lines.
- [ ] Track release utilization and available cash/bank balance.
- [ ] Link treasury transactions to AP payments, AR collections, POS deposits, and reconciliation.
- [ ] Prevent deleting reconciled bank transactions.
- [ ] Audit bank account changes, transaction creation, statement import, release utilization, and reversal.
- [ ] Seed active bank accounts, deposits, withdrawals, transfers, and statement lines.
- [ ] Add tests for balance updates, statement import validation, linked payment, and blocked deletion.

## Module: Reconciliation

Route:

- `/accounting/reconciliation`

Tasks:

- [ ] Build reconciliation session table, detail workspace, and matching UI.
- [ ] Support bank account, period, opening balance, statement balance, book balance, matched amount, unreconciled amount, and status.
- [ ] Import or manually enter bank statement items.
- [ ] Load book-side cash/bank transactions from payments, treasury, AP, AR, and POS deposits.
- [ ] Match by date, amount, reference, and tolerance rules.
- [ ] Resolve exceptions with bank charge, interest, duplicate, timing difference, or correction entry.
- [ ] Close reconciliation session and lock matched items.
- [ ] Prevent closing when unresolved exceptions remain unless approved.
- [ ] Audit session create, import, match, unmatch, exception resolution, close, and reopen.
- [ ] Seed open, in-review, and closed reconciliation examples.
- [ ] Add tests for auto-match, manual match, exception blocking, and close lock behavior.

## Module: Tax Management

Route:

- `/accounting/tax-management`

Tasks:

- [ ] Build tax management table, filing calendar, detail view, and create/edit forms.
- [ ] Support tax type, period, due date, gross sales, taxable sales, exempt sales, output VAT, input VAT, payable/refundable amount, status, and filing reference.
- [ ] Maintain recurring tax schedule templates.
- [ ] Track filing statuses: Draft, For Review, Filed, Paid, Amended, and Archived.
- [ ] Pull source data from sales, refunds, voids, purchases, AP, AR, and journal entries.
- [ ] Validate filing period and prevent duplicate active tax records for the same type/period.
- [ ] Link tax payable/settlement to accounting entries and treasury payments.
- [ ] Audit tax record creation, review, filing, payment, amendment, and export.
- [ ] Seed monthly VAT and percentage tax examples.
- [ ] Add tests for duplicate period prevention, source-data totals, filing status, and ledger linkage.

## Module: Legacy Finance Redirect

Route:

- `/accounting/finance`

Tasks:

- [ ] Decide whether `/accounting/finance` should redirect to a specific finance module or show a finance landing page.
- [ ] If redirecting, redirect to `/accounting/accounts-payable` or the agreed finance overview.
- [ ] Show a loading/transition state instead of a blank screen.
- [ ] Preserve setup gating and Super Administrator access.
- [ ] Add tests for direct route load and redirect behavior.

Done when:

- [ ] Finance modules can create, review, approve, post, reconcile, and report transactions without orphan references.
- [ ] AP, AR, billing, treasury, reconciliation, and tax management feed books and audit logs.
