-- BIR offline sync. Additive only.
-- Existing invoice rows are not updated and no number is rewritten here.
-- Down migration is a no-op: these columns and tables stay in place.

ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS offline_provisional_number text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS final_number text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS renumbered_at timestamptz;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS renumber_reason text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS client_device_id text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS server_received_at timestamptz;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS offline_device_created_at timestamptz;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS offline_idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS sales_invoice_company_offline_idempotency_uidx
	ON sales_invoice (company_id, offline_idempotency_key)
	WHERE offline_idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS offline_sync_notice_series (
	company_id text PRIMARY KEY,
	next_no bigint NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS offline_sync_adjustment_notices (
	id serial PRIMARY KEY,
	company_id text NOT NULL,
	document_no text NOT NULL,
	document_name text NOT NULL DEFAULT 'Offline Sync Adjustment Notice',
	sales_invoice_id integer,
	idempotency_key text NOT NULL,
	provisional_number text NOT NULL,
	final_number text,
	offline_created_at timestamptz NOT NULL,
	synced_at timestamptz NOT NULL,
	reason text NOT NULL,
	device_id text NOT NULL,
	user_id text,
	user_name text,
	outcome text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS offline_sync_adjustment_notices_company_doc_uidx
	ON offline_sync_adjustment_notices (company_id, document_no);

CREATE UNIQUE INDEX IF NOT EXISTS offline_sync_adjustment_notices_event_uidx
	ON offline_sync_adjustment_notices (company_id, idempotency_key, final_number);

CREATE TABLE IF NOT EXISTS downtime_paper_invoices (
	id serial PRIMARY KEY,
	company_id text NOT NULL,
	booklet_serial text NOT NULL,
	issued_at timestamptz NOT NULL,
	device_id text,
	user_id text,
	user_name text,
	customer_name text,
	customer_tin text,
	details text,
	vatable_amount numeric(16, 2) NOT NULL DEFAULT 0,
	vat_amount numeric(16, 2) NOT NULL DEFAULT 0,
	exempt_amount numeric(16, 2) NOT NULL DEFAULT 0,
	zero_rated_amount numeric(16, 2) NOT NULL DEFAULT 0,
	total_amount numeric(16, 2) NOT NULL DEFAULT 0,
	status text NOT NULL DEFAULT 'recorded',
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS downtime_paper_invoices_company_serial_uidx
	ON downtime_paper_invoices (company_id, booklet_serial);
