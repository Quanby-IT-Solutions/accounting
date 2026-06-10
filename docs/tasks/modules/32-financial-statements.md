# Module Tasks: Financial Statements

Route: `/accounting/financial-statements`  
Source stories: `QBY-BOOK-FS-001`, `QBY-BOOK-FS-002`, `QBY-BOOK-FS-003`  
Priority: P1

## Scope

Generate, review, approve, compare, and export financial statements from posted ledger balances.

## Tasks

- [ ] Build page-specific financial statement generator, metrics, statement selector, period selector, preview, review workflow, approval workflow, comparison view, and export controls.
- [ ] Support income statement, balance sheet, cash flow summary, and retained earnings statement.
- [ ] Generate from posted ledger balances only.
- [ ] Support comparative periods and variance columns.
- [ ] Link statement lines to ledger drill-down.
- [ ] Prevent approval when trial balance is out of balance.
- [ ] Track statuses Draft, Generated, Reviewed, Approved, Exported, and Archived.
- [ ] Support reopen/amend flow with reason.
- [ ] Export approved statements to PDF/CSV where app patterns support it.

## Validation

- [ ] Require statement type.
- [ ] Require period.
- [ ] Validate trial balance is balanced before approval.
- [ ] Validate required chart account classifications exist.
- [ ] Validate comparative period exists when comparison is enabled.

## Data, Audit, Seed, And Tests

- [ ] Seed generated, reviewed, approved, exported, and comparative statement examples.
- [ ] Audit generation, review, approval, reopen, amend, export, and failed approval.
- [ ] Test statement generation, posted-only rule, approval block, comparison, drill-down, export, and direct route load.

## Done

- [ ] Financial statements can be generated from books and approved only when source balances are valid.
