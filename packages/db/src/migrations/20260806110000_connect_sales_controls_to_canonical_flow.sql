ALTER TABLE sales_discounts
	ADD COLUMN IF NOT EXISTS canonical_journal_entry_id integer REFERENCES gl_journal_entries(id) ON DELETE SET NULL,
	ADD COLUMN IF NOT EXISTS reversal_of_id integer REFERENCES sales_discounts(id) ON DELETE SET NULL;

ALTER TABLE refund_transactions
	ADD COLUMN IF NOT EXISTS reversal_journal_entry_id integer REFERENCES gl_journal_entries(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sales_discounts_canonical_journal_idx
	ON sales_discounts(canonical_journal_entry_id);
CREATE INDEX IF NOT EXISTS sales_discounts_reversal_of_idx
	ON sales_discounts(reversal_of_id);
CREATE INDEX IF NOT EXISTS refund_transactions_reversal_journal_idx
	ON refund_transactions(reversal_journal_entry_id);
