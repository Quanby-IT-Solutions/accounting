-- Per-branch sales invoice series. Additive only.
-- Existing invoice_no and receipt_no values are not rewritten.
-- Head office (series 000) keeps the current company counter and continues from the last issued number.
-- Down migration is a no-op: these columns, indexes, and the guard stay in place.

ALTER TABLE branches ADD COLUMN IF NOT EXISTS series_code text;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS tin_branch_suffix text;

UPDATE branches
SET series_code = lpad((code::integer % 1000)::text, 3, '0')
WHERE series_code IS NULL
	AND code ~ '^[0-9]{5}$';

UPDATE branches AS branch
SET series_code = '000'
WHERE branch.series_code IS NULL
	AND (branch.is_head_office OR lower(branch.code) IN ('ho', 'main', '000'))
	AND NOT EXISTS (
		SELECT 1 FROM branches AS other
		WHERE other.company_id = branch.company_id
			AND other.series_code = '000'
	);

WITH ranked AS (
	SELECT id,
		row_number() OVER (
			PARTITION BY company_id, series_code
			ORDER BY is_head_office DESC, (code IN ('00000', '000')) DESC, id
		) AS n
	FROM branches
	WHERE series_code IS NOT NULL
)
UPDATE branches AS branch
SET series_code = NULL
FROM ranked
WHERE branch.id = ranked.id
	AND ranked.n > 1;

DO $$
DECLARE
	rec record;
	candidate integer;
	taken boolean;
BEGIN
	FOR rec IN
		SELECT id, company_id FROM branches WHERE series_code IS NULL ORDER BY company_id, id
	LOOP
		candidate := 1;
		LOOP
			SELECT EXISTS (
				SELECT 1 FROM branches
				WHERE company_id = rec.company_id
					AND series_code = lpad(candidate::text, 3, '0')
			) INTO taken;
			EXIT WHEN NOT taken;
			candidate := candidate + 1;
			IF candidate > 999 THEN
				RAISE EXCEPTION 'No free branch series code for company %', rec.company_id;
			END IF;
		END LOOP;
		UPDATE branches
		SET series_code = lpad(candidate::text, 3, '0')
		WHERE id = rec.id;
	END LOOP;
END $$;

UPDATE branches
SET tin_branch_suffix = lpad(series_code, 5, '0')
WHERE tin_branch_suffix IS NULL
	AND series_code IS NOT NULL;

INSERT INTO branches (
	company_id, code, name, address, rdo_code, permit_to_use_no,
	is_head_office, is_active, status, series_code, tin_branch_suffix
)
SELECT
	company.id,
	'00000',
	COALESCE(NULLIF(btrim(company.trade_name), ''), NULLIF(btrim(company.legal_name), ''), 'Head Office'),
	COALESCE(company.business_address, ''),
	COALESCE(company.rdo_code, ''),
	COALESCE(company.ptu_accreditation_no, ''),
	true,
	true,
	'active',
	'000',
	'00000'
FROM companies AS company
WHERE NOT EXISTS (
	SELECT 1 FROM branches AS branch
	WHERE branch.company_id = company.id
		AND (branch.series_code = '000' OR branch.is_head_office OR branch.code IN ('000', '00000'))
);

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'branches_series_code_format'
	) THEN
		ALTER TABLE branches
			ADD CONSTRAINT branches_series_code_format
			CHECK (series_code IS NULL OR series_code ~ '^[0-9]{3}$');
	END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS branches_company_series_code_uidx
	ON branches (company_id, series_code)
	WHERE series_code IS NOT NULL;

ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS series_branch_code text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS series_number bigint;

UPDATE sales_invoice AS invoice
SET branch_id = head_office.id
FROM (
	SELECT DISTINCT ON (company_id) id, company_id
	FROM branches
	WHERE series_code = '000'
	ORDER BY company_id, is_head_office DESC, id
) AS head_office
WHERE invoice.company_id = head_office.company_id
	AND invoice.branch_id IS NULL;

UPDATE sales_invoice
SET series_branch_code = '000'
WHERE series_branch_code IS NULL;

CREATE OR REPLACE FUNCTION accounting_document_number_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN btrim(value) ~ '^[0-9]+$'
   THEN coalesce(nullif(ltrim(btrim(value), '0'), ''), '0')
   ELSE lower(btrim(value)) END
$$;

UPDATE sales_invoice
SET series_number = accounting_document_number_key(
	coalesce(nullif(btrim(invoice_no), ''), receipt_no)
)::bigint
WHERE series_number IS NULL
	AND series_branch_code = '000'
	AND accounting_document_number_key(coalesce(nullif(btrim(invoice_no), ''), receipt_no)) ~ '^[0-9]+$';

CREATE UNIQUE INDEX IF NOT EXISTS sales_invoice_workspace_branch_series_number_uidx
	ON sales_invoice (company_id, series_branch_code, document_type, series_number)
	WHERE series_number IS NOT NULL;

ALTER TABLE branch_document_series ADD COLUMN IF NOT EXISTS atp_no text;
ALTER TABLE branch_document_series ADD COLUMN IF NOT EXISTS ptu_no text;
ALTER TABLE branch_document_series ADD COLUMN IF NOT EXISTS branch_id integer;

ALTER TABLE offline_number_blocks ADD COLUMN IF NOT EXISTS counter_scope text NOT NULL DEFAULT 'company';

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'offline_number_blocks_counter_scope_allowed'
	) THEN
		ALTER TABLE offline_number_blocks
			ADD CONSTRAINT offline_number_blocks_counter_scope_allowed
			CHECK (counter_scope IN ('company', 'branch'));
	END IF;
END $$;

UPDATE document_series AS series
SET next_no = GREATEST(series.next_no, issued.last_no + 1),
	updated_at = now()
FROM (
	SELECT series_row.id, MAX(invoice.series_number) AS last_no
	FROM document_series AS series_row
	JOIN sales_invoice AS invoice
		ON invoice.company_id = series_row.company_id
		AND invoice.series_branch_code = '000'
		AND invoice.series_number IS NOT NULL
		AND (
			invoice.document_type::text = series_row.document_type::text
			OR (series_row.document_type::text = 'sales_invoice' AND invoice.document_type::text = 'invoice')
		)
	WHERE series_row.is_primary = true
		AND series_row.is_active = true
	GROUP BY series_row.id
) AS issued
WHERE series.id = issued.id
	AND issued.last_no + 1 > series.next_no;

CREATE OR REPLACE FUNCTION public.protect_sales_document_number() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original_number text; normalized text; duplicate_number boolean; branch_code text; series_name text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
   AND NEW.document_type IS NOT DISTINCT FROM OLD.document_type
   AND NEW.invoice_no IS NOT DISTINCT FROM OLD.invoice_no
   AND NEW.receipt_no IS NOT DISTINCT FROM OLD.receipt_no
   AND to_jsonb(NEW)->>'series_branch_code' IS NOT DISTINCT FROM to_jsonb(OLD)->>'series_branch_code' THEN
   RETURN NEW;
 END IF;
 original_number := nullif(btrim(NEW.invoice_no), '');
 IF NEW.record_origin = 'historical' AND original_number IS NULL THEN
   NEW.document_number_key := NULL;
   RETURN NEW;
 END IF;
 original_number := coalesce(original_number, NEW.receipt_no);
 normalized := accounting_document_number_key(original_number);
 branch_code := coalesce(
   nullif(btrim(current_setting('app.series_branch_code', true)), ''),
   nullif(btrim(to_jsonb(NEW)->>'series_branch_code'), ''),
   '000');
 series_name := CASE WHEN NEW.document_type::text='invoice' THEN 'sales_invoice' ELSE NEW.document_type::text END;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.company_id || ':invoice-number:' || series_name || ':' || branch_code || ':' || normalized, 0));
 EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s existing WHERE existing.company_id=$1
   AND existing.id IS DISTINCT FROM $2
   AND CASE WHEN existing.document_type::text=''invoice'' THEN ''sales_invoice'' ELSE existing.document_type::text END = $3
   AND coalesce(nullif(btrim(coalesce(to_jsonb(existing)->>''series_branch_code'', '''')), ''''), ''000'') = $4
   AND accounting_document_number_key(coalesce(nullif(btrim(existing.invoice_no), ''''), existing.receipt_no))=$5)', TG_RELID::regclass)
 INTO duplicate_number
 USING NEW.company_id, NEW.id, series_name, branch_code, normalized;
 IF duplicate_number THEN
   RAISE EXCEPTION 'An invoice with this original number already exists for this company.' USING ERRCODE='23505';
 END IF;
 IF branch_code = '000' THEN
   NEW.document_number_key := normalized;
 ELSE
   NEW.document_number_key := branch_code || ':' || series_name || ':' || normalized;
 END IF;
 RETURN NEW;
END;
$$;
