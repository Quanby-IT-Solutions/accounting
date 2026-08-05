ALTER TYPE report_status ADD VALUE IF NOT EXISTS 'reviewed';
ALTER TYPE report_status ADD VALUE IF NOT EXISTS 'finalized';

ALTER TABLE gl_periods ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE CASCADE;
ALTER TABLE gl_journal_entries ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE CASCADE;

ALTER TABLE journal_batches ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE CASCADE;
ALTER TABLE journal_batches ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE journal_batches ADD COLUMN IF NOT EXISTS source_document_type text NOT NULL DEFAULT 'transaction';
ALTER TABLE journal_batches ADD COLUMN IF NOT EXISTS entry_date timestamp;
ALTER TABLE journal_batches ADD COLUMN IF NOT EXISTS description text;

ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS canonical_journal_entry_id integer REFERENCES gl_journal_entries(id) ON DELETE SET NULL;
ALTER TABLE sales_payments ADD COLUMN IF NOT EXISTS canonical_journal_entry_id integer REFERENCES gl_journal_entries(id) ON DELETE SET NULL;
ALTER TABLE sales_payments ADD COLUMN IF NOT EXISTS reversal_journal_entry_id integer REFERENCES gl_journal_entries(id) ON DELETE SET NULL;
ALTER TABLE ap_vouchers ADD COLUMN IF NOT EXISTS reversal_journal_entry_id integer REFERENCES gl_journal_entries(id) ON DELETE SET NULL;
ALTER TABLE ap_purchase_orders ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE ap_purchase_orders ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE ap_supplier_invoices ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE ap_supplier_invoices ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE ap_vouchers ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE ap_vouchers ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id) ON DELETE SET NULL;

UPDATE ap_purchase_orders po
SET company_id = COALESCE(
		po.company_id,
		(SELECT u.company_id FROM users u WHERE u.id = po.created_by_id)
	),
	branch_id = COALESCE(
		po.branch_id,
		(SELECT u.branch_id FROM users u WHERE u.id = po.created_by_id)
	)
WHERE po.company_id IS NULL OR po.branch_id IS NULL;

UPDATE ap_supplier_invoices invoice
SET company_id = COALESCE(
		invoice.company_id,
		(SELECT po.company_id FROM ap_purchase_orders po WHERE po.id = invoice.purchase_order_id),
		(SELECT u.company_id FROM users u WHERE u.id = invoice.created_by_id)
	),
	branch_id = COALESCE(
		invoice.branch_id,
		(SELECT po.branch_id FROM ap_purchase_orders po WHERE po.id = invoice.purchase_order_id),
		(SELECT u.branch_id FROM users u WHERE u.id = invoice.created_by_id)
	)
WHERE invoice.company_id IS NULL OR invoice.branch_id IS NULL;

UPDATE ap_vouchers voucher
SET company_id = COALESCE(
		voucher.company_id,
		(SELECT invoice.company_id FROM ap_supplier_invoices invoice WHERE invoice.id = voucher.supplier_invoice_id),
		(SELECT u.company_id FROM users u WHERE u.id = voucher.approved_by_id)
	),
	branch_id = COALESCE(
		voucher.branch_id,
		(SELECT invoice.branch_id FROM ap_supplier_invoices invoice WHERE invoice.id = voucher.supplier_invoice_id),
		(SELECT u.branch_id FROM users u WHERE u.id = voucher.approved_by_id)
	)
WHERE voucher.company_id IS NULL OR voucher.branch_id IS NULL;

ALTER TABLE looseleaf_source_documents ADD COLUMN IF NOT EXISTS branch_id integer REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE looseleaf_source_documents ADD COLUMN IF NOT EXISTS source_module text;
ALTER TABLE looseleaf_source_documents ADD COLUMN IF NOT EXISTS source_record_id text;
ALTER TABLE looseleaf_source_documents ADD COLUMN IF NOT EXISTS posting_status text NOT NULL DEFAULT 'posted';
ALTER TABLE looseleaf_source_documents ADD COLUMN IF NOT EXISTS canonical_journal_entry_id integer REFERENCES gl_journal_entries(id) ON DELETE SET NULL;
ALTER TABLE looseleaf_source_documents ADD COLUMN IF NOT EXISTS reversal_of_id integer REFERENCES looseleaf_source_documents(id) ON DELETE SET NULL;

ALTER TABLE bir_report_runs ADD COLUMN IF NOT EXISTS summary jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE bir_report_runs ADD COLUMN IF NOT EXISTS source_hash text;
ALTER TABLE bir_form_records ADD COLUMN IF NOT EXISTS report_run_id integer REFERENCES bir_report_runs(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS gl_periods_company_fiscal_period_idx
	ON gl_periods(company_id, fiscal_year, period_no);
CREATE UNIQUE INDEX IF NOT EXISTS gl_journal_entries_company_source_idx
	ON gl_journal_entries(company_id, source_module, source_document_type, source_document_id);
CREATE INDEX IF NOT EXISTS gl_journal_entries_company_date_idx
	ON gl_journal_entries(company_id, entry_date);
CREATE UNIQUE INDEX IF NOT EXISTS journal_batches_company_source_unique_idx
	ON journal_batches(company_id, source_module, source_document_type, source_record_id);
CREATE UNIQUE INDEX IF NOT EXISTS looseleaf_source_documents_company_source_idx
	ON looseleaf_source_documents(company_id, journal_kind, source_module, source_record_id);
CREATE INDEX IF NOT EXISTS ap_purchase_orders_company_branch_idx
	ON ap_purchase_orders(company_id, branch_id);
CREATE INDEX IF NOT EXISTS ap_supplier_invoices_company_branch_idx
	ON ap_supplier_invoices(company_id, branch_id);
CREATE INDEX IF NOT EXISTS ap_vouchers_company_branch_idx
	ON ap_vouchers(company_id, branch_id);

CREATE TABLE IF NOT EXISTS accounting_migration_exceptions (
	id serial PRIMARY KEY,
	company_id text REFERENCES companies(id) ON DELETE CASCADE,
	legacy_journal_entry_id integer,
	exception_type text NOT NULL,
	reason text NOT NULL,
	payload jsonb,
	resolved_at timestamp,
	created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS accounting_migration_exceptions_legacy_idx
	ON accounting_migration_exceptions(legacy_journal_entry_id);
CREATE INDEX IF NOT EXISTS accounting_migration_exceptions_company_idx
	ON accounting_migration_exceptions(company_id);

CREATE TABLE IF NOT EXISTS bir_report_lines (
	id serial PRIMARY KEY,
	report_run_id integer NOT NULL REFERENCES bir_report_runs(id) ON DELETE CASCADE,
	line_no integer NOT NULL,
	source_book_record_id integer REFERENCES looseleaf_source_documents(id) ON DELETE SET NULL,
	category text NOT NULL,
	amount numeric(16,2) NOT NULL DEFAULT 0,
	snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
	created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS bir_report_lines_run_line_idx
	ON bir_report_lines(report_run_id, line_no);
CREATE INDEX IF NOT EXISTS bir_report_lines_source_idx
	ON bir_report_lines(source_book_record_id);

INSERT INTO finance_chart_accounts (
	account_code,
	title,
	classification,
	normal_balance,
	is_active,
	created_at,
	updated_at
)
SELECT DISTINCT ON (coa.account_code)
	coa.account_code,
	coa.account_name,
	coa.account_type::text,
	coa.normal_balance,
	coa.is_active,
	now(),
	now()
FROM chart_of_accounts coa
ORDER BY coa.account_code, coa.is_active DESC, coa.id
ON CONFLICT (account_code) DO UPDATE SET
	title = EXCLUDED.title,
	classification = EXCLUDED.classification,
	normal_balance = EXCLUDED.normal_balance,
	is_active = EXCLUDED.is_active,
	updated_at = now();

WITH fiscal_years AS (
	SELECT c.id AS company_id, EXTRACT(YEAR FROM now())::integer AS fiscal_year
	FROM companies c
	UNION
	SELECT je.company_id, EXTRACT(YEAR FROM je.entry_date)::integer
	FROM journal_entries je
)
INSERT INTO gl_periods (company_id, fiscal_year, period_no, label, status, created_at, updated_at)
SELECT
	fy.company_id,
	fy.fiscal_year::text,
	month_no,
	to_char(make_date(fy.fiscal_year, month_no, 1), 'FMMonth YYYY'),
	'Open',
	now(),
	now()
FROM fiscal_years fy
CROSS JOIN generate_series(1, 12) AS month_no
ON CONFLICT (company_id, fiscal_year, period_no) DO NOTHING;

WITH legacy_totals AS (
	SELECT
		je.id,
		je.company_id,
		COALESCE(SUM(jel.debit), 0) AS total_debit,
		COALESCE(SUM(jel.credit), 0) AS total_credit,
		COUNT(*) FILTER (WHERE fca.id IS NULL) AS missing_accounts
	FROM journal_entries je
	JOIN journal_entry_lines jel ON jel.journal_entry_id = je.id
	JOIN chart_of_accounts coa ON coa.id = jel.account_id
	LEFT JOIN finance_chart_accounts fca ON fca.account_code = coa.account_code
	WHERE je.status = 'posted'
	GROUP BY je.id, je.company_id
)
INSERT INTO accounting_migration_exceptions (
	company_id,
	legacy_journal_entry_id,
	exception_type,
	reason,
	payload
)
SELECT
	company_id,
	id,
	CASE WHEN missing_accounts > 0 THEN 'missing_mapping' ELSE 'unbalanced' END,
	CASE
		WHEN missing_accounts > 0 THEN 'One or more legacy journal accounts have no canonical mapping.'
		ELSE 'Legacy journal debits and credits do not balance.'
	END,
	jsonb_build_object('totalDebit', total_debit, 'totalCredit', total_credit, 'missingAccounts', missing_accounts)
FROM legacy_totals
WHERE missing_accounts > 0 OR abs(total_debit - total_credit) > 0.009
ON CONFLICT (legacy_journal_entry_id) DO NOTHING;

WITH duplicate_sources AS (
	SELECT
		je.id,
		je.company_id,
		je.source_module,
		je.source_document_type,
		je.source_document_id,
		COUNT(*) OVER (
			PARTITION BY je.company_id, je.source_module, je.source_document_type, je.source_document_id
		) AS duplicate_count
	FROM journal_entries je
	WHERE je.status = 'posted'
		AND je.source_module IS NOT NULL
		AND je.source_document_type IS NOT NULL
		AND je.source_document_id IS NOT NULL
)
INSERT INTO accounting_migration_exceptions (
	company_id,
	legacy_journal_entry_id,
	exception_type,
	reason,
	payload
)
SELECT
	company_id,
	id,
	'duplicate_source',
	'Multiple legacy journals use the same company and source identity.',
	jsonb_build_object(
		'sourceModule', source_module,
		'sourceDocumentType', source_document_type,
		'sourceDocumentId', source_document_id,
		'duplicateCount', duplicate_count
	)
FROM duplicate_sources
WHERE duplicate_count > 1
ON CONFLICT (legacy_journal_entry_id) DO NOTHING;

WITH postable AS (
	SELECT
		je.*,
		SUM(jel.debit) AS total_debit,
		SUM(jel.credit) AS total_credit,
		COUNT(*) FILTER (WHERE fca.id IS NULL) AS missing_accounts
	FROM journal_entries je
	JOIN journal_entry_lines jel ON jel.journal_entry_id = je.id
	JOIN chart_of_accounts coa ON coa.id = jel.account_id
	LEFT JOIN finance_chart_accounts fca ON fca.account_code = coa.account_code
	WHERE je.status = 'posted'
		AND NOT EXISTS (
			SELECT 1
			FROM accounting_migration_exceptions ame
			WHERE ame.legacy_journal_entry_id = je.id
		)
	GROUP BY je.id
)
INSERT INTO gl_journal_entries (
	company_id,
	entry_date,
	description,
	reference_no,
	period,
	exchange_rate,
	status,
	fiscal_year,
	source_module,
	source_document_type,
	source_document_id,
	source_reference,
	is_manual,
	posted_by_id,
	posted_at,
	created_at,
	updated_at
)
SELECT
	p.company_id,
	p.entry_date,
	p.description,
	'MIG-' || p.company_id || '-' || p.id,
	to_char(p.entry_date, 'FMMonth YYYY'),
	1,
	'Posted',
	to_char(p.entry_date, 'YYYY'),
	COALESCE(p.source_module, 'legacy'),
	COALESCE(p.source_document_type, 'journal_entry'),
	COALESCE(p.source_document_id, p.id::text),
	p.entry_no,
	false,
	p.posted_by_id,
	COALESCE(p.posted_at, p.entry_date),
	p.created_at,
	p.updated_at
FROM postable p
WHERE p.missing_accounts = 0
	AND abs(p.total_debit - p.total_credit) <= 0.009
ON CONFLICT DO NOTHING;

INSERT INTO gl_journal_entry_lines (
	entry_id,
	line_no,
	account_id,
	debit_amount,
	credit_amount,
	currency_amount,
	remarks,
	created_at,
	updated_at
)
SELECT
	ge.id,
	jel.line_no,
	fca.id,
	jel.debit,
	jel.credit,
	0,
	jel.memo,
	jel.created_at,
	jel.created_at
FROM journal_entry_lines jel
JOIN journal_entries je ON je.id = jel.journal_entry_id
JOIN chart_of_accounts coa ON coa.id = jel.account_id
JOIN finance_chart_accounts fca ON fca.account_code = coa.account_code
JOIN gl_journal_entries ge
	ON ge.reference_no = 'MIG-' || je.company_id || '-' || je.id
ON CONFLICT (entry_id, line_no) DO NOTHING;

INSERT INTO journal_batches (
	company_id,
	batch_no,
	source_module,
	source_document_type,
	source_record_id,
	source_reference,
	entry_date,
	description,
	status,
	total_debit,
	total_credit,
	journal_entry_id,
	generated_at,
	posted_at,
	created_at,
	updated_at
)
SELECT
	ge.company_id,
	'MIG-JB-' || ge.id,
	ge.source_module,
	ge.source_document_type,
	ge.source_document_id,
	ge.source_reference,
	ge.entry_date,
	ge.description,
	'posted',
	COALESCE(SUM(gel.debit_amount), 0),
	COALESCE(SUM(gel.credit_amount), 0),
	ge.id,
	ge.created_at,
	ge.posted_at,
	ge.created_at,
	ge.updated_at
FROM gl_journal_entries ge
JOIN gl_journal_entry_lines gel ON gel.entry_id = ge.id
WHERE ge.reference_no LIKE 'MIG-%'
GROUP BY ge.id
ON CONFLICT DO NOTHING;
