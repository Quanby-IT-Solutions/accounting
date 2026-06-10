# Module Tasks: General Journal

Route: `/accounting/general-journal`  
Source stories: `QBY-BOOK-GJ-001`, `QBY-BOOK-GJ-002`, `QBY-BOOK-GJ-003`  
Priority: P0

## Scope

Review, post, and reverse generated or manual journal entries.

## Tasks

- [ ] Build page-specific journal table, metrics, status tabs, search, filters, detail view, create/edit journal form, post action, and reverse action.
- [ ] Support journal number, journal date, period, source module, source reference, description, line accounts, debit, credit, preparer, reviewer, posting status, and notes.
- [ ] Allow manual journals only for Super Administrator.
- [ ] Load generated journal batches from accounting engine.
- [ ] Require balanced debit and credit totals before posting.
- [ ] Prevent editing posted journals.
- [ ] Create reversal journal with link to original journal.
- [ ] Lock journals in closed periods.
- [ ] Provide drill links to source transaction and ledger impact.

## Validation

- [ ] Require journal date and period.
- [ ] Require at least two journal lines.
- [ ] Require account on every line.
- [ ] Require debit or credit amount per line, not both.
- [ ] Validate total debit equals total credit.
- [ ] Block posting in closed period.

## Data, Audit, Seed, And Tests

- [ ] Seed generated, manual, posted, reviewed, reversed, and closed-period journal examples.
- [ ] Audit create, edit, review, post, reverse, reopen attempt, and export.
- [ ] Test balance validation, posting, posted edit block, reversal creation, closed period block, and direct route load.

## Done

- [ ] Journals can be reviewed, posted, reversed, and traced without direct mutation of posted entries.
