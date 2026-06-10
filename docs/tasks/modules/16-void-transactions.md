# Module Tasks: Void Transactions

Route: `/accounting/void-transactions`  
Source stories: `QBY-SALES-VOID-001`, `QBY-SALES-VOID-002`, `QBY-SALES-VOID-003`  
Priority: P1

## Scope

Void posted transactions without reusing receipt numbers and generate accounting reversals.

## Tasks

- [ ] Build page-specific void table, metrics, status tabs, search, filters, detail view, and void request form.
- [ ] Support original receipt reference, original sale, terminal, branch, void reason, requested by, approved by, void timestamp, approval status, reversal journal reference, and notes.
- [ ] Require approval for posted transaction voids.
- [ ] Preserve original receipt number and mark it voided.
- [ ] Prevent receipt number reuse.
- [ ] Generate reversal journal entries for sales, VAT, cash/AR, inventory, and COGS.
- [ ] Update original sale status to Voided after posting the void.
- [ ] Include voids in BIR reports and audit review.
- [ ] Prevent duplicate voids for the same transaction.

## Validation

- [ ] Require original transaction.
- [ ] Require void reason.
- [ ] Validate original transaction is posted and not already voided/refunded beyond rules.
- [ ] Validate approval before posting reversal.
- [ ] Validate reversal journal balances.

## Data, Audit, Seed, And Tests

- [ ] Seed pending, approved, posted, and rejected void examples.
- [ ] Audit request, edit, approval, rejection, posting, reversal, report export, and failed duplicate attempt.
- [ ] Test duplicate prevention, receipt preservation, reversal entries, original sale status, report inclusion, and direct route load.

## Done

- [ ] Voids are controlled, irreversible by ordinary edit, and fully traceable.
