-- Retain record notes and a distinct approval/reference number. No existing
-- discount is rewritten; null references retain the legacy beneficiary-ID view.
ALTER TABLE sales_discounts
	ADD COLUMN IF NOT EXISTS reference_no text,
	ADD COLUMN IF NOT EXISTS notes text;
