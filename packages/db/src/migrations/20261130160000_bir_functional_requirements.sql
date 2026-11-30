-- BIR e-invoice functional gaps. Additive only.
-- Existing company, series, invoice, and payment rows are not updated.
-- Down migration is a no-op: these columns and tables stay in place.

ALTER TABLE companies ADD COLUMN IF NOT EXISTS e_invoice_permit_no text;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS e_invoice_permit_issued_at date;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS e_invoice_permit_valid_until date;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS statutory_discount_account_id integer;

ALTER TABLE document_series ADD COLUMN IF NOT EXISTS atp_valid_until date;
ALTER TABLE document_series ADD COLUMN IF NOT EXISTS loose_leaf_permit_valid_until date;

ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS buyer_email text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS buyer_delivery_status text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS buyer_delivery_at timestamp;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS send_to_buyer_on_post boolean;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS manual_serial text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS downtime_reason text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS downtime_from date;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS downtime_to date;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS group_discount_allocation jsonb;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS offline_block_id integer;

CREATE INDEX IF NOT EXISTS sales_invoice_manual_serial_idx
	ON sales_invoice (company_id)
	WHERE manual_serial IS NOT NULL;

CREATE TABLE IF NOT EXISTS buyer_invoice_links (
	id serial PRIMARY KEY,
	company_id text NOT NULL,
	sales_invoice_id integer NOT NULL,
	token_hash text NOT NULL UNIQUE,
	expires_at timestamp NOT NULL,
	created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invoice_delivery_events (
	id serial PRIMARY KEY,
	company_id text NOT NULL,
	sales_invoice_id integer NOT NULL,
	status text NOT NULL,
	occurred_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS offline_number_blocks (
	id serial PRIMARY KEY,
	company_id text NOT NULL,
	branch_code text NOT NULL DEFAULT '00000',
	device_id text NOT NULL,
	document_type text NOT NULL,
	prefix text NOT NULL DEFAULT '',
	start_no bigint NOT NULL,
	end_no bigint NOT NULL,
	next_no bigint NOT NULL,
	created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS offline_number_usage (
	id serial PRIMARY KEY,
	block_id integer NOT NULL,
	number_value bigint NOT NULL,
	status text NOT NULL,
	sales_invoice_id integer,
	UNIQUE (block_id, number_value)
);

CREATE TABLE IF NOT EXISTS branch_document_series (
	id serial PRIMARY KEY,
	company_id text NOT NULL,
	branch_code text NOT NULL,
	document_type text NOT NULL,
	prefix text NOT NULL DEFAULT '',
	start_no bigint NOT NULL,
	next_no bigint NOT NULL,
	end_no bigint NOT NULL,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS branch_document_series_active_uidx
	ON branch_document_series (company_id, branch_code, document_type)
	WHERE is_active = true;
