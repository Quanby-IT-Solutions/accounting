CREATE TYPE business_tax_regime AS ENUM ('unconfigured', 'vat', 'non_vat');
	CREATE TYPE company_status AS ENUM ('draft', 'active', 'inactive');
	CREATE TYPE issuing_scope AS ENUM ('goods_only', 'services_only', 'goods_and_services');
	CREATE TYPE invoice_strategy AS ENUM ('single_mixed', 'separate_goods_services');
	CREATE TYPE series_doc_type AS ENUM ('invoice', 'sales_invoice', 'service_invoice', 'billing_invoice', 'payment_receipt');
	CREATE TYPE document_series_status AS ENUM ('active', 'inactive', 'archived', 'exhausted');
	CREATE TYPE sales_type AS ENUM ('cash', 'credit');
	CREATE TYPE transaction_status AS ENUM ('draft', 'posted', 'paid', 'partially_paid', 'voided', 'refunded', 'cancelled');
	CREATE TYPE payment_method AS ENUM ('cash', 'card', 'ewallet', 'bank_transfer', 'check', 'credit');
	CREATE TYPE payment_posting_status AS ENUM ('posted', 'refund');
	CREATE TYPE audit_action AS ENUM ('create', 'read', 'update', 'delete', 'post', 'void', 'refund', 'return', 'login', 'logout', 'backup', 'restore_test', 'export');
	CREATE TABLE users (
		id text PRIMARY KEY,
		company_id text,
		"isAdmin" boolean NOT NULL DEFAULT false,
		email text NOT NULL
	);
	CREATE TABLE companies (
		id text PRIMARY KEY,
		legal_name text NOT NULL,
		trade_name text NOT NULL,
		logo_url text,
		logo_alt text,
		profile_accent_color text NOT NULL DEFAULT '#0b5fff',
		tin text NOT NULL UNIQUE,
		branch_code text NOT NULL DEFAULT '00000',
		tin_issuance_date date,
		registering_office text,
		rdo_code text NOT NULL DEFAULT '',
		bir_certificate_of_registration_no text NOT NULL DEFAULT '',
		ptu_accreditation_no text NOT NULL DEFAULT '',
		business_style text,
		business_address text NOT NULL DEFAULT '',
		zip_code text NOT NULL DEFAULT '',
		registered_email text NOT NULL DEFAULT '',
		registered_phone text NOT NULL DEFAULT '',
		business_tax_regime business_tax_regime NOT NULL DEFAULT 'unconfigured',
		vat_taxpayer_classification text NOT NULL DEFAULT 'small',
		tax_relief text NOT NULL DEFAULT 'no',
		tax_relief_details text,
		taxpayer_type text,
		psic_code text,
		business_registration_category text,
		business_registration_date date,
		registered_tax_types jsonb NOT NULL DEFAULT '[]',
		software_name text NOT NULL DEFAULT 'Quanby',
		software_version text NOT NULL DEFAULT '1.0.0',
		pos_supplier_name text,
		pos_supplier_tin text,
		pos_supplier_address text,
		pos_supplier_accreditation_no text,
		pos_supplier_accreditation_issued_at timestamp,
		pos_supplier_accreditation_valid_until timestamp,
		compliance_notes text,
		status company_status NOT NULL DEFAULT 'active',
		issuing_scope issuing_scope NOT NULL DEFAULT 'goods_and_services',
		invoice_strategy invoice_strategy NOT NULL DEFAULT 'single_mixed',
		dti_psic_descriptor text,
		default_goods_invoice_title text,
		default_services_invoice_title text,
		invoice_number_digits integer NOT NULL DEFAULT 6,
		created_by_id text,
		accounts_initialized_at timestamp,
		tax_codes_initialized_at timestamp,
		created_at timestamp NOT NULL DEFAULT now(),
		updated_at timestamp NOT NULL DEFAULT now()
	);
	CREATE TABLE system_provider_profile (
		id text PRIMARY KEY,
		software_name text,
		software_version text,
		pos_supplier_name text,
		pos_supplier_tin text,
		pos_supplier_address text,
		pos_supplier_accreditation_no text,
		pos_supplier_accreditation_issued_at timestamp,
		pos_supplier_accreditation_valid_until timestamp,
		compliance_notes text
	);
	CREATE TABLE document_series (
		id serial PRIMARY KEY,
		company_id text NOT NULL,
		branch_id integer,
		terminal_id integer,
		document_type series_doc_type NOT NULL,
		document_title text,
		prefix text NOT NULL DEFAULT '',
		start_no bigint NOT NULL,
		next_no bigint NOT NULL,
		end_no bigint NOT NULL,
		atp_no text,
		atp_issued_at date,
		loose_leaf_permit_no text,
		loose_leaf_permit_issued_at date,
		ptu_no text,
		date_issued date,
		is_vat boolean NOT NULL DEFAULT true,
		is_primary boolean NOT NULL DEFAULT true,
		status document_series_status NOT NULL DEFAULT 'active',
		is_active boolean NOT NULL DEFAULT true,
		notes text,
		created_at timestamp NOT NULL DEFAULT now(),
		updated_at timestamp NOT NULL DEFAULT now()
	);
	CREATE TABLE chart_of_accounts (
		id serial PRIMARY KEY,
		company_id text NOT NULL,
		account_code text NOT NULL,
		account_name text NOT NULL DEFAULT ''
	);
	CREATE TABLE customers (
		id serial PRIMARY KEY,
		company_id text NOT NULL,
		name text NOT NULL,
		tin text,
		email text NOT NULL DEFAULT '',
		address text
	);
	CREATE TABLE sales_invoice (
		id serial PRIMARY KEY,
		company_id text NOT NULL,
		branch_id integer,
		terminal_id integer,
		customer_id integer,
		cashier_id text,
		record_origin text NOT NULL DEFAULT 'system_issued',
		source_reference text,
		source_customer_name text,
		source_customer_tin text,
		source_customer_address text,
		evidence_type text,
		historical_facts_confirmed boolean NOT NULL DEFAULT false,
		historical_receivable_confirmed boolean NOT NULL DEFAULT false,
		document_number_key text,
		receipt_no text NOT NULL,
		invoice_no text,
		document_type series_doc_type NOT NULL DEFAULT 'sales_invoice',
		transaction_no text NOT NULL UNIQUE,
		offline_reference text,
		offline_created_at timestamptz,
		seller_vat_registration_type business_tax_regime,
		transaction_date timestamp NOT NULL DEFAULT now(),
		due_date timestamp,
		sales_type sales_type NOT NULL DEFAULT 'cash',
		business_style text,
		terms text,
		osca_pwd_id_no text,
		beneficiary_id_type text,
		beneficiary_id_no text,
		statutory_discount_breakdown jsonb,
		statutory_benefit_verification jsonb,
		discount_beneficiary_name text,
		discount_beneficiary_address text,
		cardholder_signature text,
		status transaction_status NOT NULL DEFAULT 'draft',
		notes text,
		gross_amount numeric(16,2) NOT NULL DEFAULT 0,
		discount_amount numeric(16,2) NOT NULL DEFAULT 0,
		vatable_amount numeric(16,2) NOT NULL DEFAULT 0,
		vat_exempt_amount numeric(16,2) NOT NULL DEFAULT 0,
		zero_rated_amount numeric(16,2) NOT NULL DEFAULT 0,
		output_vat_amount numeric(16,2) NOT NULL DEFAULT 0,
		net_amount numeric(16,2) NOT NULL DEFAULT 0,
		sc_pwd_discount numeric(16,2) NOT NULL DEFAULT 0,
		withholding_tax numeric(16,2) NOT NULL DEFAULT 0,
		additional_vat numeric(16,2) NOT NULL DEFAULT 0,
		amount_paid numeric(16,2) NOT NULL DEFAULT 0,
		balance_due numeric(16,2) NOT NULL DEFAULT 0,
		canonical_journal_entry_id integer,
		offline_id text,
		qlegal_request_hash text,
		posted_at timestamp,
		printed_at timestamp,
		pdf_storage_key text,
		pdf_sha256 text,
		pdf_generated_at timestamp,
		z_reading_id integer,
		locked_at timestamp,
		created_at timestamp NOT NULL DEFAULT now(),
		updated_at timestamp NOT NULL DEFAULT now()
	);
	CREATE TABLE sales_invoice_line (
		id serial PRIMARY KEY,
		sales_invoice_id integer NOT NULL DEFAULT 1,
		line_no integer NOT NULL,
		exclude_from_statutory_benefit boolean NOT NULL DEFAULT false,
		filing_tax_type_id integer,
		filing_account_code text,
		product_service_id integer,
		unit text NOT NULL DEFAULT 'unit',
		description text NOT NULL,
		quantity numeric(16,4) NOT NULL,
		unit_price numeric(16,2) NOT NULL,
		gross_amount numeric(16,2) NOT NULL DEFAULT 0,
		discount_amount numeric(16,2) NOT NULL DEFAULT 0,
		tax_config_id integer,
		tax_type text,
		vat_inclusive boolean NOT NULL DEFAULT true,
		output_vat_amount numeric(16,2) NOT NULL DEFAULT 0,
		net_amount numeric(16,2) NOT NULL DEFAULT 0,
		created_at timestamp NOT NULL DEFAULT now(),
		updated_at timestamp NOT NULL DEFAULT now()
	);
	CREATE TABLE sales_payments (
		id serial PRIMARY KEY,
		sales_invoice_id integer NOT NULL,
		payment_method payment_method NOT NULL,
		amount numeric(16,2) NOT NULL,
		reference_no text,
		card_type text,
		bank_name text,
		ewallet_provider text,
		status payment_posting_status NOT NULL DEFAULT 'posted',
		canonical_journal_entry_id integer,
		reversal_journal_entry_id integer,
		received_by_id text,
		received_at timestamp NOT NULL DEFAULT now(),
		created_at timestamp NOT NULL DEFAULT now()
	);
	CREATE TABLE looseleaf_source_documents (
		id serial PRIMARY KEY,
		company_id text,
		canonical_journal_entry_id integer
	);
	CREATE TABLE receipt_templates (
		id serial PRIMARY KEY,
		company_id text NOT NULL,
		template_type text NOT NULL,
		document_title text
	);
	CREATE TABLE journal_batches (
		id serial PRIMARY KEY,
		journal_entry_id integer,
		batch_no text
	);
