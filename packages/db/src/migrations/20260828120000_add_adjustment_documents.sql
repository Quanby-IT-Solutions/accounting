DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'adjustment_document_type') THEN
		CREATE TYPE adjustment_document_type AS ENUM (
			'cancelled_sale',
			'void',
			'sales_return',
			'refund',
			'correction'
		);
	END IF;
END $$;

CREATE TABLE IF NOT EXISTS "adjustment_documents" (
	"id" serial PRIMARY KEY,
	"company_id" text NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
	"branch_id" integer REFERENCES "branches"("id") ON DELETE SET NULL,
	"terminal_id" integer REFERENCES "pos_terminals"("id") ON DELETE SET NULL,
	"document_no" text NOT NULL UNIQUE,
	"document_type" adjustment_document_type NOT NULL,
	"source_module" text NOT NULL,
	"source_record_id" text NOT NULL,
	"original_sales_invoice_id" integer NOT NULL REFERENCES "sales_invoices"("id") ON DELETE RESTRICT,
	"original_document_no" text NOT NULL,
	"original_snapshot" jsonb NOT NULL,
	"adjustment_snapshot" jsonb NOT NULL,
	"canonical_journal_entry_id" integer,
	"corrects_adjustment_document_id" integer REFERENCES "adjustment_documents"("id") ON DELETE RESTRICT,
	"issued_by_id" text REFERENCES "users"("id") ON DELETE SET NULL,
	"issued_at" timestamp NOT NULL DEFAULT now(),
	"last_printed_at" timestamp,
	"last_exported_at" timestamp,
	"print_count" integer NOT NULL DEFAULT 0,
	"created_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "adjustment_documents_source_unique"
	ON "adjustment_documents" ("source_module", "source_record_id");
CREATE INDEX IF NOT EXISTS "adjustment_documents_company_issued_idx"
	ON "adjustment_documents" ("company_id", "issued_at");
CREATE INDEX IF NOT EXISTS "adjustment_documents_original_invoice_idx"
	ON "adjustment_documents" ("original_sales_invoice_id");

-- Posted adjustment evidence is immutable. Print/export metadata remains
-- writable so reprints can be audited without altering financial evidence.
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
		OR NEW.issued_at IS DISTINCT FROM OLD.issued_at THEN
		RAISE EXCEPTION 'Posted adjustment document evidence is immutable; create a corrective document instead.';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS adjustment_document_immutable ON "adjustment_documents";
CREATE TRIGGER adjustment_document_immutable
	BEFORE UPDATE OR DELETE ON "adjustment_documents"
	FOR EACH ROW EXECUTE FUNCTION prevent_adjustment_document_financial_change();
