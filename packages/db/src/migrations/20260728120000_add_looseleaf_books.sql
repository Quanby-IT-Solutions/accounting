DO $$ BEGIN
	CREATE TYPE "public"."looseleaf_document_type" AS ENUM ('sale', 'purchase');
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
	CREATE TYPE "public"."looseleaf_tax_treatment" AS ENUM ('vatable', 'tax_exempt', 'zero_rated');
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "looseleaf_source_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" text NOT NULL,
	"document_type" "looseleaf_document_type" NOT NULL,
	"document_date" timestamp NOT NULL,
	"party_tin" text,
	"party_name" text NOT NULL,
	"party_address" text,
	"invoice_no" text,
	"reference_no" text NOT NULL,
	"description" text NOT NULL,
	"tax_treatment" "looseleaf_tax_treatment" DEFAULT 'vatable' NOT NULL,
	"gross_amount" numeric(16, 2) NOT NULL,
	"vat_rate" numeric(8, 6) DEFAULT '0.12' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "looseleaf_source_documents_company_id_companies_id_fk"
		FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
		ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "looseleaf_source_documents_created_by_id_users_id_fk"
		FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id")
		ON DELETE set null ON UPDATE no action
);

CREATE UNIQUE INDEX IF NOT EXISTS "looseleaf_source_documents_company_reference_idx"
	ON "looseleaf_source_documents" USING btree ("company_id", "reference_no");

CREATE INDEX IF NOT EXISTS "looseleaf_source_documents_company_date_idx"
	ON "looseleaf_source_documents" USING btree ("company_id", "document_date");

CREATE INDEX IF NOT EXISTS "looseleaf_source_documents_type_date_idx"
	ON "looseleaf_source_documents" USING btree ("document_type", "document_date");

INSERT INTO user_page_access (user_id, route_path, created_at, updated_at)
SELECT users.id, routes.route_path, NOW(), NOW()
FROM users
CROSS JOIN (
	VALUES
		('/accounting/source-documents'),
		('/accounting/sales-book-journal'),
		('/accounting/cash-receipts-journal'),
		('/accounting/purchases-book-journal'),
		('/accounting/cash-disbursements-journal')
) AS routes(route_path)
WHERE users.role = 'super_administrator'
ON CONFLICT (user_id, route_path) DO NOTHING;

WITH default_company AS (
	SELECT id
	FROM companies
	ORDER BY created_at
	LIMIT 1
),
default_user AS (
	SELECT id
	FROM users
	ORDER BY created_at
	LIMIT 1
)
INSERT INTO looseleaf_source_documents (
	company_id,
	document_type,
	document_date,
	party_tin,
	party_name,
	party_address,
	invoice_no,
	reference_no,
	description,
	tax_treatment,
	gross_amount,
	vat_rate,
	created_by_id,
	created_at,
	updated_at
)
SELECT
	default_company.id,
	records.document_type::looseleaf_document_type,
	records.document_date::timestamp,
	records.party_tin,
	records.party_name,
	records.party_address,
	records.invoice_no,
	records.reference_no,
	records.description,
	records.tax_treatment::looseleaf_tax_treatment,
	records.gross_amount::numeric,
	0.12,
	default_user.id,
	NOW(),
	NOW()
FROM default_company
LEFT JOIN default_user ON TRUE
CROSS JOIN (
	VALUES
		('sale', '2026-07-31', '123-456-789-000', 'Customer 1', 'Makati City, Metro Manila', 'SI-LOOSE-0001', 'SJ1-001', 'Cash received from Customer 1', 'vatable', '1000.00'),
		('sale', '2026-07-31', '987-654-321-000', 'Customer 2', 'Pasig City, Metro Manila', 'SI-LOOSE-0002', 'SJ1-002', 'Cash received from Customer 2', 'vatable', '2000.00'),
		('purchase', '2026-07-31', '111-222-333-000', 'Supplier 1', 'Quezon City, Metro Manila', 'PI-LOOSE-0001', 'PJ1-001', 'Cash paid to Supplier 1', 'vatable', '500.00'),
		('purchase', '2026-07-31', '444-555-666-000', 'Supplier 2', 'Taguig City, Metro Manila', 'PI-LOOSE-0002', 'PJ1-002', 'Cash paid to Supplier 2', 'tax_exempt', '350.00')
) AS records(
	document_type,
	document_date,
	party_tin,
	party_name,
	party_address,
	invoice_no,
	reference_no,
	description,
	tax_treatment,
	gross_amount
)
ON CONFLICT (company_id, reference_no) DO NOTHING;

INSERT INTO finance_chart_accounts (
	account_code,
	title,
	classification,
	normal_balance,
	is_active,
	created_at,
	updated_at
)
VALUES
	('1590', 'Accumulated Depreciation - PPE', 'Asset', 'credit', TRUE, NOW(), NOW()),
	('5050', 'Depreciation Expense - PPE', 'Expense', 'debit', TRUE, NOW(), NOW())
ON CONFLICT (account_code) DO NOTHING;

WITH default_user AS (
	SELECT id
	FROM users
	ORDER BY created_at
	LIMIT 1
)
INSERT INTO gl_journal_entries (
	entry_date,
	description,
	reference_no,
	period,
	currency_code,
	exchange_rate,
	status,
	fiscal_year,
	notes,
	source_module,
	source_document_type,
	source_document_id,
	source_reference,
	is_manual,
	preparer_id,
	posted_by_id,
	posted_at,
	created_by_id,
	created_at,
	updated_at
)
SELECT
	records.entry_date::timestamp,
	records.description,
	records.reference_no,
	'Jul 2026',
	'PHP',
	1,
	'Posted',
	'2026',
	records.notes,
	records.source_module,
	records.source_document_type,
	records.source_document_id,
	records.source_reference,
	records.is_manual,
	default_user.id,
	default_user.id,
	records.entry_date::timestamp,
	default_user.id,
	NOW(),
	NOW()
FROM default_user
CROSS JOIN (
	VALUES
		('2026-07-31 09:00:00+08', 'Looseleaf sales book total for July 2026', 'JE-2026-LOOSE-001', 'Workbook sample: Customer 1 and Customer 2 cash sales.', 'sales-book-journal', 'looseleaf-source-document', 'SJ1', 'SJ1', FALSE),
		('2026-07-31 09:15:00+08', 'Looseleaf purchases book total for July 2026', 'JE-2026-LOOSE-002', 'Workbook sample: Supplier 1 and Supplier 2 cash purchases.', 'purchases-book-journal', 'looseleaf-source-document', 'PJ1', 'PJ1', FALSE),
		('2026-07-31 09:30:00+08', 'Depreciation of PPE', 'JE-2026-LOOSE-003', 'Workbook General Journal sample.', 'general-journal', 'manual-adjustment', 'GJ-DEP-001', 'GJ-DEP-001', TRUE)
) AS records(
	entry_date,
	description,
	reference_no,
	notes,
	source_module,
	source_document_type,
	source_document_id,
	source_reference,
	is_manual
)
ON CONFLICT (reference_no) DO NOTHING;

WITH line_data AS (
	SELECT *
	FROM (
		VALUES
			('JE-2026-LOOSE-001', 1, '1010', '3000.00', '0.00', 'Cash received from Customer 1 and Customer 2.'),
			('JE-2026-LOOSE-001', 2, '4030', '0.00', '2678.57', 'VAT-exclusive sales.'),
			('JE-2026-LOOSE-001', 3, '2210', '0.00', '321.43', 'Output VAT.'),
			('JE-2026-LOOSE-002', 1, '5020', '796.43', '0.00', 'VAT-exclusive and VAT-exempt purchases.'),
			('JE-2026-LOOSE-002', 2, '1310', '53.57', '0.00', 'Input VAT.'),
			('JE-2026-LOOSE-002', 3, '1010', '0.00', '850.00', 'Cash paid to Supplier 1 and Supplier 2.'),
			('JE-2026-LOOSE-003', 1, '5050', '10000.00', '0.00', 'Depreciation of PPE.'),
			('JE-2026-LOOSE-003', 2, '1590', '0.00', '10000.00', 'Accumulated depreciation of PPE.')
	) AS rows(reference_no, line_no, account_code, debit_amount, credit_amount, remarks)
)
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
	entries.id,
	line_data.line_no,
	accounts.id,
	line_data.debit_amount::numeric,
	line_data.credit_amount::numeric,
	GREATEST(line_data.debit_amount::numeric, line_data.credit_amount::numeric),
	line_data.remarks,
	NOW(),
	NOW()
FROM line_data
JOIN gl_journal_entries entries ON entries.reference_no = line_data.reference_no
JOIN finance_chart_accounts accounts ON accounts.account_code = line_data.account_code
ON CONFLICT (entry_id, line_no) DO NOTHING;
