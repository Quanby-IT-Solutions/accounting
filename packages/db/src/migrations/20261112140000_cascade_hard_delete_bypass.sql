-- Allow the application cascade-delete transaction to hard-delete archived
-- transaction documents and posted adjustment documents. Ordinary deletes stay
-- rejected unless this transaction sets app.cascade_hard_delete = 'on'.
-- The setting is transaction-local (set_config third argument true) and is
-- cleared automatically when the transaction commits or rolls back.

BEGIN;

CREATE OR REPLACE FUNCTION public.protect_transaction_document_snapshot() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN
  IF current_setting('app.cascade_hard_delete', true) = 'on' THEN
   RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Archived transaction documents cannot be deleted';
 END IF;
 IF ROW(NEW.id, NEW.company_id, NEW.invoice_id, NEW.payment_id, NEW.kind, NEW.event, NEW.document_number, NEW.storage_key, NEW.snapshot, NEW.actor_id, NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id, OLD.company_id, OLD.invoice_id, OLD.payment_id, OLD.kind, OLD.event, OLD.document_number, OLD.storage_key, OLD.snapshot, OLD.actor_id, OLD.created_at)
 THEN RAISE EXCEPTION 'Archived transaction snapshots are immutable'; END IF;
 IF OLD.status = 'ready' AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Ready documents are immutable'; END IF;
 IF OLD.pdf_sha256 IS NOT NULL AND (NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256 OR NEW.byte_size IS DISTINCT FROM OLD.byte_size
  OR (NEW.pdf_bytes IS NOT NULL AND NEW.pdf_bytes IS DISTINCT FROM OLD.pdf_bytes))
 THEN RAISE EXCEPTION 'Rendered document content is immutable'; END IF;
 IF OLD.pdf_bytes IS NOT NULL AND NEW.pdf_bytes IS NULL AND NEW.status <> 'ready'
 THEN RAISE EXCEPTION 'Pending document payload must be retained'; END IF;
 RETURN NEW;
END;
$guard$;

CREATE OR REPLACE FUNCTION prevent_adjustment_document_financial_change()
RETURNS trigger AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		IF current_setting('app.cascade_hard_delete', true) = 'on' THEN
			RETURN OLD;
		END IF;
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
		OR NEW.issued_at IS DISTINCT FROM OLD.issued_at THEN
		RAISE EXCEPTION 'Posted adjustment document evidence is immutable; create a corrective document instead.';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
