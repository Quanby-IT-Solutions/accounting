BEGIN;

ALTER TABLE budget_allocation_records
	ADD COLUMN IF NOT EXISTS source_proposal_ref text;

ALTER TABLE fund_release_records
	ADD COLUMN IF NOT EXISTS source_allocation_ref text,
	ADD COLUMN IF NOT EXISTS linked_pr_no text;

ALTER TABLE revenue_collection_records
	ADD COLUMN IF NOT EXISTS collection_source text,
	ADD COLUMN IF NOT EXISTS accountable_office text;

ALTER TABLE expenditure_report_records
	ADD COLUMN IF NOT EXISTS linked_fund_release_ref text,
	ADD COLUMN IF NOT EXISTS linked_po_no text;

ALTER TABLE audit_report_records
	ADD COLUMN IF NOT EXISTS observation_type text,
	ADD COLUMN IF NOT EXISTS linked_expenditure_ref text,
	ADD COLUMN IF NOT EXISTS resolution_status text;

ALTER TABLE users
	ADD COLUMN IF NOT EXISTS failed_login_count integer NOT NULL DEFAULT 0,
	ADD COLUMN IF NOT EXISTS locked_at timestamp,
	ADD COLUMN IF NOT EXISTS last_login_at timestamp,
	ADD COLUMN IF NOT EXISTS dormant_flagged_at timestamp,
	ADD COLUMN IF NOT EXISTS password_expires_at timestamp,
	ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS gl_currencies (
	currency_code text PRIMARY KEY,
	name text NOT NULL,
	exchange_rate_to_php numeric(16,6) NOT NULL DEFAULT 1,
	is_base boolean NOT NULL DEFAULT false,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gl_currencies_active_idx ON gl_currencies(is_active);

CREATE TABLE IF NOT EXISTS gl_periods (
	id serial PRIMARY KEY,
	fiscal_year text NOT NULL,
	period_no integer NOT NULL,
	label text NOT NULL,
	status text NOT NULL DEFAULT 'Open',
	closed_at timestamp,
	closed_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gl_periods_fiscal_period_idx ON gl_periods(fiscal_year, period_no);
CREATE INDEX IF NOT EXISTS gl_periods_status_idx ON gl_periods(status);

CREATE TABLE IF NOT EXISTS gl_journal_entries (
	id serial PRIMARY KEY,
	entry_date timestamp NOT NULL,
	description text NOT NULL,
	reference_no text NOT NULL UNIQUE,
	period text NOT NULL,
	currency_code text REFERENCES gl_currencies(currency_code),
	exchange_rate numeric(16,6) NOT NULL DEFAULT 1,
	status text NOT NULL DEFAULT 'Draft',
	fiscal_year text NOT NULL,
	created_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gl_journal_entries_status_idx ON gl_journal_entries(status);
CREATE INDEX IF NOT EXISTS gl_journal_entries_period_idx ON gl_journal_entries(period);
CREATE INDEX IF NOT EXISTS gl_journal_entries_fiscal_year_idx ON gl_journal_entries(fiscal_year);

CREATE TABLE IF NOT EXISTS gl_journal_entry_lines (
	id serial PRIMARY KEY,
	entry_id integer NOT NULL REFERENCES gl_journal_entries(id) ON DELETE CASCADE,
	line_no integer NOT NULL DEFAULT 1,
	account_id integer REFERENCES finance_chart_accounts(id),
	debit_amount numeric(16,2) NOT NULL DEFAULT 0,
	credit_amount numeric(16,2) NOT NULL DEFAULT 0,
	currency_amount numeric(16,2) NOT NULL DEFAULT 0,
	remarks text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gl_journal_entry_lines_entry_idx ON gl_journal_entry_lines(entry_id);
CREATE INDEX IF NOT EXISTS gl_journal_entry_lines_entry_line_idx ON gl_journal_entry_lines(entry_id, line_no);
CREATE INDEX IF NOT EXISTS gl_journal_entry_lines_account_idx ON gl_journal_entry_lines(account_id);

CREATE TABLE IF NOT EXISTS ap_invoices (
	id serial PRIMARY KEY,
	invoice_no text NOT NULL UNIQUE,
	supplier_id integer REFERENCES suppliers(id) ON DELETE SET NULL,
	po_reference text,
	invoice_date timestamp,
	due_date timestamp,
	total_amount numeric(16,2) NOT NULL DEFAULT 0,
	status text NOT NULL DEFAULT 'Pending',
	fiscal_year text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ap_invoices_status_idx ON ap_invoices(status);
CREATE INDEX IF NOT EXISTS ap_invoices_supplier_idx ON ap_invoices(supplier_id);
CREATE INDEX IF NOT EXISTS ap_invoices_due_date_idx ON ap_invoices(due_date);

CREATE TABLE IF NOT EXISTS ap_invoice_lines (
	id serial PRIMARY KEY,
	invoice_id integer NOT NULL REFERENCES ap_invoices(id) ON DELETE CASCADE,
	line_no integer NOT NULL DEFAULT 1,
	description text NOT NULL,
	quantity numeric(14,2) NOT NULL DEFAULT 0,
	unit_price numeric(16,2) NOT NULL DEFAULT 0,
	line_total numeric(16,2) NOT NULL DEFAULT 0,
	remarks text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ap_invoice_lines_invoice_idx ON ap_invoice_lines(invoice_id);
CREATE INDEX IF NOT EXISTS ap_invoice_lines_invoice_line_idx ON ap_invoice_lines(invoice_id, line_no);

CREATE TABLE IF NOT EXISTS ap_payments (
	id serial PRIMARY KEY,
	payment_date timestamp,
	invoice_id integer NOT NULL REFERENCES ap_invoices(id) ON DELETE CASCADE,
	amount_paid numeric(16,2) NOT NULL DEFAULT 0,
	payment_method text,
	bank_reference text,
	recorded_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ap_payments_invoice_idx ON ap_payments(invoice_id);
CREATE INDEX IF NOT EXISTS ap_payments_date_idx ON ap_payments(payment_date);

CREATE TABLE IF NOT EXISTS ar_invoices (
	id serial PRIMARY KEY,
	invoice_no text NOT NULL UNIQUE,
	member_customer_name text NOT NULL,
	credit_limit numeric(16,2) NOT NULL DEFAULT 0,
	invoice_date timestamp,
	due_date timestamp,
	payment_terms text,
	total_amount numeric(16,2) NOT NULL DEFAULT 0,
	amount_paid numeric(16,2) NOT NULL DEFAULT 0,
	status text NOT NULL DEFAULT 'Draft',
	fiscal_year text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ar_invoices_status_idx ON ar_invoices(status);
CREATE INDEX IF NOT EXISTS ar_invoices_due_date_idx ON ar_invoices(due_date);
CREATE INDEX IF NOT EXISTS ar_invoices_fiscal_year_idx ON ar_invoices(fiscal_year);

CREATE TABLE IF NOT EXISTS ar_invoice_lines (
	id serial PRIMARY KEY,
	invoice_id integer NOT NULL REFERENCES ar_invoices(id) ON DELETE CASCADE,
	line_no integer NOT NULL DEFAULT 1,
	description text NOT NULL,
	quantity numeric(14,2) NOT NULL DEFAULT 0,
	unit_price numeric(16,2) NOT NULL DEFAULT 0,
	line_total numeric(16,2) NOT NULL DEFAULT 0,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ar_invoice_lines_invoice_idx ON ar_invoice_lines(invoice_id);
CREATE INDEX IF NOT EXISTS ar_invoice_lines_invoice_line_idx ON ar_invoice_lines(invoice_id, line_no);

CREATE TABLE IF NOT EXISTS ar_payments (
	id serial PRIMARY KEY,
	payment_date timestamp,
	invoice_id integer NOT NULL REFERENCES ar_invoices(id) ON DELETE CASCADE,
	amount_paid numeric(16,2) NOT NULL DEFAULT 0,
	payment_method text,
	receipt_no text,
	recorded_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ar_payments_invoice_idx ON ar_payments(invoice_id);
CREATE INDEX IF NOT EXISTS ar_payments_date_idx ON ar_payments(payment_date);

CREATE TABLE IF NOT EXISTS treasury_bank_accounts (
	id serial PRIMARY KEY,
	account_name text NOT NULL,
	bank_name text NOT NULL,
	account_no text NOT NULL,
	currency_code text REFERENCES gl_currencies(currency_code) ON DELETE SET NULL,
	current_balance numeric(16,2) NOT NULL DEFAULT 0,
	last_statement_date timestamp,
	status text NOT NULL DEFAULT 'Active',
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS treasury_bank_accounts_status_idx ON treasury_bank_accounts(status);
CREATE INDEX IF NOT EXISTS treasury_bank_accounts_bank_name_idx ON treasury_bank_accounts(bank_name);

CREATE TABLE IF NOT EXISTS treasury_bank_transactions (
	id serial PRIMARY KEY,
	bank_account_id integer NOT NULL REFERENCES treasury_bank_accounts(id) ON DELETE CASCADE,
	transaction_date timestamp NOT NULL,
	description text NOT NULL,
	debit_amount numeric(16,2) NOT NULL DEFAULT 0,
	credit_amount numeric(16,2) NOT NULL DEFAULT 0,
	reference_no text,
	gl_account_id integer REFERENCES finance_chart_accounts(id) ON DELETE SET NULL,
	is_reconciled boolean NOT NULL DEFAULT false,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS treasury_bank_transactions_account_idx ON treasury_bank_transactions(bank_account_id);
CREATE INDEX IF NOT EXISTS treasury_bank_transactions_date_idx ON treasury_bank_transactions(transaction_date);
CREATE INDEX IF NOT EXISTS treasury_bank_transactions_reconciled_idx ON treasury_bank_transactions(is_reconciled);

CREATE TABLE IF NOT EXISTS tax_types (
	id serial PRIMARY KEY,
	code text NOT NULL UNIQUE,
	name text NOT NULL,
	rate numeric(10,4) NOT NULL DEFAULT 0,
	applicability text NOT NULL DEFAULT 'All',
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_types_active_idx ON tax_types(is_active);

CREATE TABLE IF NOT EXISTS tax_schedule_templates (
	id serial PRIMARY KEY,
	name text NOT NULL,
	tax_type_id integer REFERENCES tax_types(id),
	applicable_account_codes text[] NOT NULL DEFAULT ARRAY[]::text[],
	description text,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_schedule_templates_tax_type_idx ON tax_schedule_templates(tax_type_id);
CREATE INDEX IF NOT EXISTS tax_schedule_templates_active_idx ON tax_schedule_templates(is_active);

CREATE TABLE IF NOT EXISTS tax_computation_records (
	id serial PRIMARY KEY,
	period text NOT NULL,
	tax_type_id integer REFERENCES tax_types(id),
	taxable_amount numeric(16,2) NOT NULL DEFAULT 0,
	computed_tax numeric(16,2) NOT NULL DEFAULT 0,
	adjustments numeric(16,2) NOT NULL DEFAULT 0,
	final_tax numeric(16,2) NOT NULL DEFAULT 0,
	status text NOT NULL DEFAULT 'Draft',
	fiscal_year text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tax_computation_records_period_idx ON tax_computation_records(period);
CREATE INDEX IF NOT EXISTS tax_computation_records_tax_type_idx ON tax_computation_records(tax_type_id);
CREATE INDEX IF NOT EXISTS tax_computation_records_status_idx ON tax_computation_records(status);

CREATE TABLE IF NOT EXISTS reconciliation_sessions (
	id serial PRIMARY KEY,
	period text NOT NULL,
	data_source text NOT NULL,
	import_date timestamp NOT NULL DEFAULT now(),
	status text NOT NULL DEFAULT 'InProgress',
	completed_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reconciliation_sessions_period_idx ON reconciliation_sessions(period);
CREATE INDEX IF NOT EXISTS reconciliation_sessions_status_idx ON reconciliation_sessions(status);

CREATE TABLE IF NOT EXISTS reconciliation_items (
	id serial PRIMARY KEY,
	session_id integer NOT NULL REFERENCES reconciliation_sessions(id) ON DELETE CASCADE,
	internal_ref text,
	external_ref text,
	amount numeric(16,2) NOT NULL DEFAULT 0,
	match_status text NOT NULL DEFAULT 'Unmatched',
	resolution_notes text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reconciliation_items_session_idx ON reconciliation_items(session_id);
CREATE INDEX IF NOT EXISTS reconciliation_items_match_status_idx ON reconciliation_items(match_status);

CREATE TABLE IF NOT EXISTS billing_records (
	id serial PRIMARY KEY,
	bill_no text NOT NULL UNIQUE,
	payee_name text NOT NULL,
	fund_code text NOT NULL,
	total_amount numeric(16,2) NOT NULL DEFAULT 0,
	amount_collected numeric(16,2) NOT NULL DEFAULT 0,
	due_date timestamp,
	payment_reference_no text,
	status text NOT NULL DEFAULT 'Draft',
	fiscal_year text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_records_status_idx ON billing_records(status);
CREATE INDEX IF NOT EXISTS billing_records_due_date_idx ON billing_records(due_date);
CREATE INDEX IF NOT EXISTS billing_records_fund_code_idx ON billing_records(fund_code);

CREATE TABLE IF NOT EXISTS billing_record_lines (
	id serial PRIMARY KEY,
	billing_record_id integer NOT NULL REFERENCES billing_records(id) ON DELETE CASCADE,
	line_no integer NOT NULL DEFAULT 1,
	description text NOT NULL,
	amount numeric(16,2) NOT NULL DEFAULT 0,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_record_lines_record_idx ON billing_record_lines(billing_record_id);
CREATE INDEX IF NOT EXISTS billing_record_lines_record_line_idx ON billing_record_lines(billing_record_id, line_no);

CREATE TABLE IF NOT EXISTS billing_collections (
	id serial PRIMARY KEY,
	billing_record_id integer NOT NULL REFERENCES billing_records(id) ON DELETE CASCADE,
	collection_date timestamp,
	amount_collected numeric(16,2) NOT NULL DEFAULT 0,
	payment_method text,
	receipt_no text,
	recorded_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_collections_record_idx ON billing_collections(billing_record_id);
CREATE INDEX IF NOT EXISTS billing_collections_date_idx ON billing_collections(collection_date);

CREATE TABLE IF NOT EXISTS bi_dashboard_widgets (
	id serial PRIMARY KEY,
	user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	widget_type text NOT NULL,
	title text NOT NULL,
	config jsonb NOT NULL DEFAULT '{}'::jsonb,
	position_order integer NOT NULL DEFAULT 0,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bi_dashboard_widgets_user_idx ON bi_dashboard_widgets(user_id);
CREATE INDEX IF NOT EXISTS bi_dashboard_widgets_active_idx ON bi_dashboard_widgets(is_active);

CREATE TABLE IF NOT EXISTS bi_kpi_definitions (
	id serial PRIMARY KEY,
	name text NOT NULL,
	metric_type text NOT NULL,
	target_value numeric(16,2) NOT NULL DEFAULT 0,
	unit text,
	description text,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bi_kpi_definitions_active_idx ON bi_kpi_definitions(is_active);

CREATE TABLE IF NOT EXISTS bi_annotations (
	id serial PRIMARY KEY,
	widget_id integer REFERENCES bi_dashboard_widgets(id) ON DELETE SET NULL,
	kpi_id integer REFERENCES bi_kpi_definitions(id) ON DELETE SET NULL,
	user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	comment text NOT NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bi_annotations_widget_idx ON bi_annotations(widget_id);
CREATE INDEX IF NOT EXISTS bi_annotations_kpi_idx ON bi_annotations(kpi_id);
CREATE INDEX IF NOT EXISTS bi_annotations_user_idx ON bi_annotations(user_id);

CREATE TABLE IF NOT EXISTS obligation_requests (
	id serial PRIMARY KEY,
	obr_no text NOT NULL UNIQUE,
	pr_reference text,
	department_id text REFERENCES departments(id) ON DELETE SET NULL,
	purpose text NOT NULL,
	amount numeric(16,2) NOT NULL DEFAULT 0,
	required_date timestamp,
	status text NOT NULL DEFAULT 'Draft',
	fiscal_year text,
	created_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS obligation_requests_status_idx ON obligation_requests(status);
CREATE INDEX IF NOT EXISTS obligation_requests_department_idx ON obligation_requests(department_id);
CREATE INDEX IF NOT EXISTS obligation_requests_fiscal_year_idx ON obligation_requests(fiscal_year);

CREATE TABLE IF NOT EXISTS supply_purchase_orders (
	id serial PRIMARY KEY,
	po_no text NOT NULL UNIQUE,
	pr_reference text,
	obr_reference text,
	supplier_id integer REFERENCES suppliers(id) ON DELETE SET NULL,
	total_amount numeric(16,2) NOT NULL DEFAULT 0,
	expected_delivery_date timestamp,
	status text NOT NULL DEFAULT 'Pending',
	fiscal_year text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supply_purchase_orders_status_idx ON supply_purchase_orders(status);
CREATE INDEX IF NOT EXISTS supply_purchase_orders_supplier_idx ON supply_purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS supply_purchase_orders_fiscal_year_idx ON supply_purchase_orders(fiscal_year);

CREATE TABLE IF NOT EXISTS supply_purchase_order_lines (
	id serial PRIMARY KEY,
	po_id integer NOT NULL REFERENCES supply_purchase_orders(id) ON DELETE CASCADE,
	line_no integer NOT NULL DEFAULT 1,
	item_description text NOT NULL,
	quantity numeric(14,2) NOT NULL DEFAULT 0,
	unit_price numeric(16,2) NOT NULL DEFAULT 0,
	line_total numeric(16,2) NOT NULL DEFAULT 0,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supply_purchase_order_lines_po_idx ON supply_purchase_order_lines(po_id);
CREATE INDEX IF NOT EXISTS supply_purchase_order_lines_po_line_idx ON supply_purchase_order_lines(po_id, line_no);

CREATE TABLE IF NOT EXISTS inspection_purchase_orders (
	id serial PRIMARY KEY,
	inspection_po_no text NOT NULL UNIQUE,
	supply_po_id integer NOT NULL REFERENCES supply_purchase_orders(id) ON DELETE CASCADE,
	inspector_name text,
	inspection_date timestamp,
	findings text,
	status text NOT NULL DEFAULT 'PendingInspection',
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inspection_purchase_orders_supply_po_idx ON inspection_purchase_orders(supply_po_id);
CREATE INDEX IF NOT EXISTS inspection_purchase_orders_status_idx ON inspection_purchase_orders(status);

CREATE TABLE IF NOT EXISTS delivery_receipts (
	id serial PRIMARY KEY,
	dr_no text NOT NULL UNIQUE,
	po_id integer NOT NULL REFERENCES supply_purchase_orders(id) ON DELETE CASCADE,
	supplier_id integer REFERENCES suppliers(id) ON DELETE SET NULL,
	delivery_date timestamp,
	status text NOT NULL DEFAULT 'Draft',
	created_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS delivery_receipts_po_idx ON delivery_receipts(po_id);
CREATE INDEX IF NOT EXISTS delivery_receipts_status_idx ON delivery_receipts(status);

CREATE TABLE IF NOT EXISTS delivery_receipt_lines (
	id serial PRIMARY KEY,
	dr_id integer NOT NULL REFERENCES delivery_receipts(id) ON DELETE CASCADE,
	line_no integer NOT NULL DEFAULT 1,
	item_description text NOT NULL,
	quantity_received numeric(14,2) NOT NULL DEFAULT 0,
	condition text,
	remarks text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS delivery_receipt_lines_dr_idx ON delivery_receipt_lines(dr_id);
CREATE INDEX IF NOT EXISTS delivery_receipt_lines_dr_line_idx ON delivery_receipt_lines(dr_id, line_no);

CREATE TABLE IF NOT EXISTS asset_records (
	id serial PRIMARY KEY,
	asset_tag text NOT NULL UNIQUE,
	description text NOT NULL,
	classification text,
	acquisition_date timestamp,
	acquisition_cost numeric(16,2) NOT NULL DEFAULT 0,
	useful_life_months integer,
	linked_dr_no text,
	status text NOT NULL DEFAULT 'Acquired',
	current_holder_id text REFERENCES users(id) ON DELETE SET NULL,
	current_office_id text REFERENCES offices(id) ON DELETE SET NULL,
	created_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS asset_records_status_idx ON asset_records(status);
CREATE INDEX IF NOT EXISTS asset_records_holder_idx ON asset_records(current_holder_id);
CREATE INDEX IF NOT EXISTS asset_records_office_idx ON asset_records(current_office_id);

CREATE TABLE IF NOT EXISTS asset_lifecycle_events (
	id serial PRIMARY KEY,
	asset_id integer NOT NULL REFERENCES asset_records(id) ON DELETE CASCADE,
	event_type text NOT NULL,
	event_date timestamp NOT NULL,
	from_holder_id text REFERENCES users(id) ON DELETE SET NULL,
	to_holder_id text REFERENCES users(id) ON DELETE SET NULL,
	from_office_id text REFERENCES offices(id) ON DELETE SET NULL,
	to_office_id text REFERENCES offices(id) ON DELETE SET NULL,
	reason text,
	condition text,
	recorded_by_id text REFERENCES users(id) ON DELETE SET NULL,
	remarks text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS asset_lifecycle_events_asset_idx ON asset_lifecycle_events(asset_id);
CREATE INDEX IF NOT EXISTS asset_lifecycle_events_event_type_idx ON asset_lifecycle_events(event_type);
CREATE INDEX IF NOT EXISTS asset_lifecycle_events_event_date_idx ON asset_lifecycle_events(event_date);

CREATE TABLE IF NOT EXISTS asset_disposal_records (
	id serial PRIMARY KEY,
	asset_id integer NOT NULL REFERENCES asset_records(id) ON DELETE CASCADE,
	disposal_method text,
	disposal_date timestamp,
	appraised_value numeric(16,2) NOT NULL DEFAULT 0,
	disposal_proceeds numeric(16,2) NOT NULL DEFAULT 0,
	approved_by_id text REFERENCES users(id) ON DELETE SET NULL,
	inspection_confirmed_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS asset_disposal_records_asset_idx ON asset_disposal_records(asset_id);
CREATE INDEX IF NOT EXISTS asset_disposal_records_date_idx ON asset_disposal_records(disposal_date);

CREATE TABLE IF NOT EXISTS system_config_entries (
	id serial PRIMARY KEY,
	config_key text NOT NULL UNIQUE,
	config_value text,
	config_group text,
	label text,
	description text,
	updated_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS system_config_entries_group_idx ON system_config_entries(config_group);

CREATE TABLE IF NOT EXISTS reference_table_entries (
	id serial PRIMARY KEY,
	table_name text NOT NULL,
	entry_code text NOT NULL,
	entry_label text NOT NULL,
	sort_order integer NOT NULL DEFAULT 0,
	is_active boolean NOT NULL DEFAULT true,
	created_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reference_table_entries_table_idx ON reference_table_entries(table_name);
CREATE INDEX IF NOT EXISTS reference_table_entries_active_idx ON reference_table_entries(is_active);

CREATE TABLE IF NOT EXISTS integration_configs (
	id serial PRIMARY KEY,
	system_name text NOT NULL,
	endpoint_url text NOT NULL,
	auth_method text NOT NULL,
	auth_config jsonb NOT NULL DEFAULT '{}'::jsonb,
	last_sync_at timestamp,
	last_sync_status text,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS integration_configs_system_idx ON integration_configs(system_name);
CREATE INDEX IF NOT EXISTS integration_configs_active_idx ON integration_configs(is_active);

CREATE TABLE IF NOT EXISTS integration_api_logs (
	id serial PRIMARY KEY,
	integration_id integer NOT NULL REFERENCES integration_configs(id) ON DELETE CASCADE,
	called_at timestamp NOT NULL DEFAULT now(),
	direction text NOT NULL,
	status_code integer,
	payload_summary text,
	duration_ms integer
);

CREATE INDEX IF NOT EXISTS integration_api_logs_integration_idx ON integration_api_logs(integration_id);
CREATE INDEX IF NOT EXISTS integration_api_logs_called_at_idx ON integration_api_logs(called_at);
CREATE INDEX IF NOT EXISTS integration_api_logs_status_code_idx ON integration_api_logs(status_code);

CREATE TABLE IF NOT EXISTS security_events (
	id serial PRIMARY KEY,
	user_id text REFERENCES users(id) ON DELETE SET NULL,
	event_type text NOT NULL,
	ip_address text,
	terminal_id text,
	occurred_at timestamp NOT NULL DEFAULT now(),
	details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS security_events_user_idx ON security_events(user_id);
CREATE INDEX IF NOT EXISTS security_events_event_type_idx ON security_events(event_type);
CREATE INDEX IF NOT EXISTS security_events_occurred_at_idx ON security_events(occurred_at);

CREATE TABLE IF NOT EXISTS password_history (
	id serial PRIMARY KEY,
	user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	password_hash text NOT NULL,
	created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_history_user_idx ON password_history(user_id);
CREATE INDEX IF NOT EXISTS password_history_created_at_idx ON password_history(created_at);

COMMIT;
