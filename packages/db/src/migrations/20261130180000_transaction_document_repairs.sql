-- Replacement copies for archived PDFs whose storage object is missing.
-- The original transaction_documents row stays immutable. Existing rows are not updated.
-- Down migration is a no-op.

CREATE TABLE IF NOT EXISTS public.transaction_document_repairs (
  document_id uuid PRIMARY KEY REFERENCES public.transaction_documents (id) ON DELETE RESTRICT,
  storage_key text NOT NULL UNIQUE,
  pdf_sha256 text NOT NULL,
  byte_size integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transaction_document_repairs_sha_check CHECK (pdf_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT transaction_document_repairs_size_check CHECK (byte_size BETWEEN 1 AND 20971520)
);
