-- Additive transaction snapshots and durable PDF outbox; no source records are rewritten.
BEGIN;
SELECT pg_advisory_xact_lock(719304686);
CREATE TABLE IF NOT EXISTS public.transaction_documents (
 id uuid PRIMARY KEY,
 company_id text NOT NULL CONSTRAINT transaction_documents_company_id_companies_id_fk REFERENCES public.companies(id) ON DELETE RESTRICT,
 invoice_id integer NOT NULL CONSTRAINT transaction_documents_invoice_id_sales_invoices_id_fk REFERENCES public.sales_invoices(id) ON DELETE RESTRICT,
 payment_id integer CONSTRAINT transaction_documents_payment_id_sales_payments_id_fk REFERENCES public.sales_payments(id) ON DELETE RESTRICT,
 kind text NOT NULL,
 event text NOT NULL,
 document_number text NOT NULL,
 storage_key text NOT NULL UNIQUE,
 snapshot jsonb NOT NULL,
 actor_id text,
 status text NOT NULL DEFAULT 'pending',
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_token uuid,
 lease_until timestamptz,
 pdf_bytes bytea,
 pdf_sha256 text,
 byte_size integer,
 last_error_code text,
 created_at timestamptz NOT NULL DEFAULT now(),
 ready_at timestamptz,
 CONSTRAINT transaction_documents_kind_check CHECK(kind IN ('invoice','payment-receipt','refund-receipt')),
 CONSTRAINT transaction_documents_status_check CHECK(status IN ('pending','processing','ready')),
 CONSTRAINT transaction_documents_identity_check CHECK((kind='invoice' AND payment_id IS NULL) OR (kind<>'invoice' AND payment_id IS NOT NULL)),
 CONSTRAINT transaction_documents_attempts_check CHECK(attempts>=0),
 CONSTRAINT transaction_documents_pdf_check CHECK((pdf_sha256 IS NULL AND byte_size IS NULL AND pdf_bytes IS NULL) OR
 (pdf_sha256 IS NOT NULL AND byte_size IS NOT NULL AND pdf_sha256 ~ '^[a-f0-9]{64}$' AND byte_size BETWEEN 1 AND 20971520 AND (pdf_bytes IS NULL OR octet_length(pdf_bytes)=byte_size))),
 CONSTRAINT transaction_documents_ready_check CHECK(status<>'ready' OR (ready_at IS NOT NULL AND pdf_sha256 IS NOT NULL AND byte_size IS NOT NULL))
);
DO $guard$
BEGIN
 IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='transaction_documents') <> 21
 OR NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='transaction_documents' AND column_name='pdf_bytes' AND udt_name='bytea')
 THEN RAISE EXCEPTION 'DOCUMENT_ARCHIVE_SCHEMA_INCOMPATIBLE'; END IF;
END;
$guard$;
CREATE INDEX IF NOT EXISTS transaction_documents_invoice_idx ON public.transaction_documents(company_id,invoice_id,created_at);
CREATE UNIQUE INDEX IF NOT EXISTS transaction_documents_payment_kind_idx ON public.transaction_documents(payment_id,kind);
CREATE INDEX IF NOT EXISTS transaction_documents_pending_idx ON public.transaction_documents(next_attempt_at,created_at) WHERE status<>'ready';
CREATE OR REPLACE FUNCTION public.protect_transaction_document_snapshot() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Archived transaction documents cannot be deleted'; END IF;
 IF ROW(NEW.id,NEW.company_id,NEW.invoice_id,NEW.payment_id,NEW.kind,NEW.event,NEW.document_number,NEW.storage_key,NEW.snapshot,NEW.actor_id,NEW.created_at)
 IS DISTINCT FROM ROW(OLD.id,OLD.company_id,OLD.invoice_id,OLD.payment_id,OLD.kind,OLD.event,OLD.document_number,OLD.storage_key,OLD.snapshot,OLD.actor_id,OLD.created_at)
 THEN RAISE EXCEPTION 'Archived transaction snapshots are immutable'; END IF;
 IF OLD.status='ready' AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Ready documents are immutable'; END IF;
 IF OLD.pdf_sha256 IS NOT NULL AND (NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256 OR NEW.byte_size IS DISTINCT FROM OLD.byte_size
 OR (NEW.pdf_bytes IS NOT NULL AND NEW.pdf_bytes IS DISTINCT FROM OLD.pdf_bytes))
 THEN RAISE EXCEPTION 'Rendered document content is immutable'; END IF;
 IF OLD.pdf_bytes IS NOT NULL AND NEW.pdf_bytes IS NULL AND NEW.status<>'ready'
 THEN RAISE EXCEPTION 'Pending document payload must be retained'; END IF;
 RETURN NEW;
END;
$guard$;
DROP TRIGGER IF EXISTS transaction_documents_immutable ON public.transaction_documents;
CREATE TRIGGER transaction_documents_immutable BEFORE UPDATE OR DELETE ON public.transaction_documents
 FOR EACH ROW EXECUTE FUNCTION public.protect_transaction_document_snapshot();
COMMIT;
