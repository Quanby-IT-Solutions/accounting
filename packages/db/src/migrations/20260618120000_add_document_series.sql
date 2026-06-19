-- Add document_series table: BIR-compliant ATP/PTU invoice number range management.
-- Supersedes receipt_sequences as the source of truth for serial number ranges.
-- Regulatory: BIR RMC 77-2024, BIR Form 1906 October 2025, DTI BNRS.

DO $$ BEGIN
  CREATE TYPE series_doc_type AS ENUM (
    'invoice', 'sales_invoice', 'service_invoice', 'billing_invoice', 'payment_receipt'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE document_series_status AS ENUM ('active', 'inactive', 'archived', 'exhausted');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS document_series (
  id             serial          PRIMARY KEY,
  company_id     text            NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id      integer         REFERENCES branches(id) ON DELETE SET NULL,
  terminal_id    integer         REFERENCES pos_terminals(id) ON DELETE SET NULL,
  document_type  series_doc_type NOT NULL,
  document_title text,
  prefix         text            NOT NULL,
  start_no       integer         NOT NULL DEFAULT 1,
  next_no        integer         NOT NULL DEFAULT 1,
  end_no         integer         NOT NULL,
  atp_no         text,
  ptu_no         text,
  date_issued    date,
  is_vat         boolean         NOT NULL DEFAULT true,
  is_primary     boolean         NOT NULL DEFAULT true,
  status         document_series_status NOT NULL DEFAULT 'active',
  is_active      boolean         NOT NULL DEFAULT true,
  notes          text,
  created_at     timestamp       NOT NULL DEFAULT now(),
  updated_at     timestamp       NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS doc_series_company_idx  ON document_series (company_id);
CREATE INDEX IF NOT EXISTS doc_series_terminal_idx ON document_series (terminal_id);
CREATE INDEX IF NOT EXISTS doc_series_status_idx   ON document_series (status);

-- Partial unique index: only one active series per terminal and document type.
CREATE UNIQUE INDEX IF NOT EXISTS doc_series_terminal_type_active_uidx
  ON document_series (terminal_id, document_type)
  WHERE is_active = true;

-- Backfill from receipt_sequences.
-- official_receipt → payment_receipt (supplementary collection document, isPrimary = false).
-- sales_invoice    → sales_invoice   (primary sales document, isPrimary = true).
INSERT INTO document_series (
  company_id, branch_id, terminal_id,
  document_type, document_title,
  prefix, start_no, next_no, end_no,
  is_vat, is_primary, status, is_active,
  created_at, updated_at
)
SELECT
  b.company_id,
  pt.branch_id,
  rs.terminal_id,
  CASE rs.document_type
    WHEN 'sales_invoice'    THEN 'sales_invoice'::series_doc_type
    WHEN 'official_receipt' THEN 'payment_receipt'::series_doc_type
    ELSE                         'invoice'::series_doc_type
  END,
  CASE rs.document_type
    WHEN 'sales_invoice'    THEN 'Sales Invoice'
    WHEN 'official_receipt' THEN 'Official Receipt'
    ELSE                         'Invoice'
  END,
  rs.prefix,
  rs.start_no,
  rs.next_no,
  rs.end_no,
  true,
  CASE rs.document_type
    WHEN 'official_receipt' THEN false
    ELSE                         true
  END,
  CASE WHEN rs.is_active THEN 'active'::document_series_status
       ELSE                    'inactive'::document_series_status
  END,
  rs.is_active,
  rs.created_at,
  rs.updated_at
FROM receipt_sequences rs
JOIN pos_terminals pt ON pt.id = rs.terminal_id
JOIN branches      b  ON b.id  = pt.branch_id
ON CONFLICT DO NOTHING;
