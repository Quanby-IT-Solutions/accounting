-- Dedicated adjustment serials. Additive only.
-- Existing document_no values are not rewritten. New columns are nullable and
-- are backfilled from the number already printed on each document.
-- The global document_no unique constraint encoded the old shared id sequence.
-- It is replaced by a per-company unique index so each company can keep its own
-- CM-/VD-/DM- series. No row is deleted or renumbered.

ALTER TABLE adjustment_documents ADD COLUMN IF NOT EXISTS series_code text;
ALTER TABLE adjustment_documents ADD COLUMN IF NOT EXISTS series_no bigint;
ALTER TABLE adjustment_documents ADD COLUMN IF NOT EXISTS series_scope text;

UPDATE adjustment_documents
SET
	series_code = CASE document_type::text
		WHEN 'void' THEN 'VD'
		WHEN 'cancelled_sale' THEN 'CX'
		WHEN 'sales_return' THEN 'CM'
		WHEN 'refund' THEN 'RF'
		WHEN 'correction' THEN 'CR'
		WHEN 'debit_memo' THEN 'DM'
		WHEN 'offline_sync' THEN 'OS'
		ELSE series_code
	END,
	series_no = NULLIF(substring(document_no FROM '([0-9]+)$'), '')::bigint,
	series_scope = COALESCE(series_scope, '')
WHERE series_no IS NULL
	AND document_no ~ '[0-9]$';

CREATE UNIQUE INDEX IF NOT EXISTS adjustment_documents_company_document_no_uidx
	ON adjustment_documents (company_id, document_no);

CREATE UNIQUE INDEX IF NOT EXISTS adjustment_documents_series_uidx
	ON adjustment_documents (company_id, series_scope, series_code, series_no)
	WHERE series_no IS NOT NULL AND series_code IS NOT NULL AND series_scope IS NOT NULL;

ALTER TABLE adjustment_documents DROP CONSTRAINT IF EXISTS adjustment_documents_document_no_key;

WITH seeded AS (
	INSERT INTO document_series (
		company_id, document_type, document_title, prefix,
		start_no, next_no, end_no, is_vat, is_primary, status, is_active, notes
	)
	SELECT
		company.id,
		series.document_type::series_doc_type,
		series.title,
		series.prefix,
		1,
		GREATEST(1, COALESCE((
			SELECT MAX(document.series_no) + 1
			FROM adjustment_documents AS document
			WHERE document.company_id = company.id
				AND document.series_code = series.code
				AND COALESCE(document.series_scope, '') = ''
		), 1)),
		999999999999,
		true,
		true,
		'active',
		true,
		'Dedicated adjustment serial. Existing ADJ numbers were not renumbered.'
	FROM companies AS company
	CROSS JOIN (VALUES
		('void_adjustment', 'Void adjustment', 'VD-', 'VD'),
		('cancelled_sale', 'Cancelled sale', 'CX-', 'CX'),
		('credit_memo', 'Credit memo', 'CM-', 'CM'),
		('refund_adjustment', 'Refund', 'RF-', 'RF'),
		('correction', 'Correction', 'CR-', 'CR'),
		('debit_memo', 'Debit memo', 'DM-', 'DM'),
		('offline_sync_adjustment', 'Offline sync adjustment', 'OS-', 'OS')
	) AS series(document_type, title, prefix, code)
	WHERE NOT EXISTS (
		SELECT 1
		FROM document_series AS existing
		WHERE existing.company_id = company.id
			AND existing.document_type::text = series.document_type
			AND existing.is_primary = true
			AND existing.is_active = true
	)
	RETURNING company_id, document_type, prefix, next_no
)
INSERT INTO audit_logs (company_id, action, module, entity_name, entity_id, activity, new_values)
SELECT
	company_id,
	'update',
	'sales_adjustments',
	'adjustment_series',
	document_type::text,
	CASE
		WHEN next_no <= 1 THEN 'Established dedicated adjustment serial ' || prefix || ' starting at 1. Existing adjustment document numbers were not renumbered.'
		ELSE 'Established dedicated adjustment serial ' || prefix || ' continuing after ' || (next_no - 1)::text || '. Existing adjustment document numbers were not renumbered.'
	END,
	jsonb_build_object('prefix', prefix, 'nextNo', next_no, 'preservedExistingNumbers', true)
FROM seeded;

CREATE OR REPLACE FUNCTION prevent_adjustment_document_financial_change()
RETURNS trigger AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'Posted adjustment documents cannot be deleted; create a corrective document instead.';
	END IF;

	IF NEW.company_id IS DISTINCT FROM OLD.company_id
		OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
		OR NEW.terminal_id IS DISTINCT FROM OLD.terminal_id
		OR NEW.document_no IS DISTINCT FROM OLD.document_no
		OR NEW.document_type IS DISTINCT FROM OLD.document_type
		OR NEW.source_module IS DISTINCT FROM OLD.source_module
		OR NEW.source_record_id IS DISTINCT FROM OLD.source_record_id
		OR NEW.original_sales_invoice_id IS DISTINCT FROM OLD.original_sales_invoice_id
		OR NEW.original_document_no IS DISTINCT FROM OLD.original_document_no
		OR NEW.original_snapshot IS DISTINCT FROM OLD.original_snapshot
		OR NEW.adjustment_snapshot IS DISTINCT FROM OLD.adjustment_snapshot
		OR NEW.canonical_journal_entry_id IS DISTINCT FROM OLD.canonical_journal_entry_id
		OR NEW.corrects_adjustment_document_id IS DISTINCT FROM OLD.corrects_adjustment_document_id
		OR NEW.issued_by_id IS DISTINCT FROM OLD.issued_by_id
		OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
		OR NEW.series_code IS DISTINCT FROM OLD.series_code
		OR NEW.series_no IS DISTINCT FROM OLD.series_no
		OR NEW.series_scope IS DISTINCT FROM OLD.series_scope THEN
		RAISE EXCEPTION 'Posted adjustment document evidence is immutable; create a corrective document instead.';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS adjustment_document_immutable ON adjustment_documents;
CREATE TRIGGER adjustment_document_immutable
	BEFORE UPDATE OR DELETE ON adjustment_documents
	FOR EACH ROW EXECUTE FUNCTION prevent_adjustment_document_financial_change();

CREATE OR REPLACE FUNCTION prevent_adjustment_serial_regression()
RETURNS trigger AS $serial$
BEGIN
	IF NEW.series_no IS NOT NULL AND NEW.series_code IS NOT NULL THEN
		IF EXISTS (
			SELECT 1
			FROM adjustment_documents AS existing
			WHERE existing.id IS DISTINCT FROM NEW.id
				AND existing.company_id = NEW.company_id
				AND existing.series_code = NEW.series_code
				AND COALESCE(existing.series_scope, '') = COALESCE(NEW.series_scope, '')
				AND existing.series_no IS NOT NULL
				AND (
					(existing.issued_at < NEW.issued_at AND existing.series_no >= NEW.series_no)
					OR (existing.issued_at > NEW.issued_at AND existing.series_no <= NEW.series_no)
				)
		) THEN
			RAISE EXCEPTION 'Adjustment serial numbers must stay chronological. A later issue cannot receive a lower number.'
				USING ERRCODE = '23514';
		END IF;
	END IF;

	IF to_regclass('public.sales_invoice') IS NOT NULL AND EXISTS (
		SELECT 1
		FROM sales_invoice AS invoice
		WHERE invoice.company_id = NEW.company_id
			AND (
				lower(btrim(COALESCE(invoice.invoice_no, ''))) = lower(btrim(NEW.document_no))
				OR lower(btrim(invoice.receipt_no)) = lower(btrim(NEW.document_no))
			)
	) THEN
		RAISE EXCEPTION 'Adjustment serial number reuses an invoice serial.'
			USING ERRCODE = '23505';
	END IF;

	RETURN NEW;
END;
$serial$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS adjustment_serial_chronological ON adjustment_documents;
CREATE TRIGGER adjustment_serial_chronological
	BEFORE INSERT ON adjustment_documents
	FOR EACH ROW EXECUTE FUNCTION prevent_adjustment_serial_regression();
