# Module Tasks: Sales Return

Route: `/accounting/sales-return`  
Source stories: `QBY-SALES-RET-001`, `QBY-SALES-RET-002`, `QBY-SALES-RET-003`  
Priority: P1

## Scope

Record returned items, restore inventory where applicable, and link returns to refunds or credit memos.

## Tasks

- [ ] Build page-specific returns table, metrics, status tabs, search, filters, detail view, and return form.
- [ ] Support original sale, returned item, quantity sold, quantity returned, condition, restock flag, reason, linked refund, linked credit memo, approval status, posting status, and notes.
- [ ] Validate return quantity against original sale less prior returns.
- [ ] Restore inventory for restockable products.
- [ ] Post COGS/inventory reversal where applicable.
- [ ] Link return to refund transaction or AR credit memo.
- [ ] Prevent unreferenced returns unless an approved exception flow exists.
- [ ] Update original sale return status.
- [ ] Include returns in reports and analytics.

## Validation

- [ ] Require original sale.
- [ ] Require returned item.
- [ ] Require positive returned quantity.
- [ ] Validate returned quantity does not exceed remaining eligible quantity.
- [ ] Require reason and condition.
- [ ] Require approval for exceptions.

## Data, Audit, Seed, And Tests

- [ ] Seed partial, full, restocked, damaged, linked-refund, and linked-credit return examples.
- [ ] Audit create, edit, approval, rejection, post, inventory adjustment, and linked refund/credit memo.
- [ ] Test quantity limits, inventory restoration, credit/refund link, blocked unreferenced return, and direct route load.

## Done

- [ ] Returns affect inventory/books and connect cleanly to refund or credit workflows.
