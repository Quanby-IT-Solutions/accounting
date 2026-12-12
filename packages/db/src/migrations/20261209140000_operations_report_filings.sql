BEGIN;
SELECT pg_advisory_xact_lock(719304688);

CREATE TABLE IF NOT EXISTS public.operations_report_filings (
	company_id text NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
	id uuid NOT NULL,
	request_id uuid NOT NULL,
	period_from date NOT NULL,
	period_to date NOT NULL,
	generated_at timestamptz NOT NULL,
	generated_by text NOT NULL,
	payload text NOT NULL,
	sha256 text NOT NULL,
	financial_sustainability_reference text,
	CONSTRAINT operations_report_filings_pk PRIMARY KEY (company_id, id),
	CONSTRAINT operations_report_filing_period_check CHECK (period_to - period_from BETWEEN 0 AND 365),
	CONSTRAINT operations_report_filing_payload_check CHECK (octet_length(payload) BETWEEN 1 AND 262144),
	CONSTRAINT operations_report_filing_sha256_check CHECK (sha256 ~ '^[a-f0-9]{64}$'),
	CONSTRAINT operations_report_filing_supporting_ref_check CHECK (
		financial_sustainability_reference IS NULL OR financial_sustainability_reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'
	)
);

CREATE UNIQUE INDEX IF NOT EXISTS operations_report_filing_request_idx
	ON public.operations_report_filings (company_id, request_id);
CREATE INDEX IF NOT EXISTS operations_report_filing_period_idx
	ON public.operations_report_filings (company_id, period_from, period_to, generated_at, id);

CREATE TABLE IF NOT EXISTS public.operations_report_filing_receipts (
	company_id text NOT NULL,
	filing_id uuid NOT NULL,
	channel text NOT NULL,
	receipt_reference text NOT NULL,
	evidence_reference text NOT NULL,
	submitted_at timestamptz NOT NULL,
	recorded_at timestamptz NOT NULL,
	recorded_by text NOT NULL,
	CONSTRAINT operations_report_filing_receipts_pk PRIMARY KEY (company_id, filing_id),
	CONSTRAINT operations_report_filing_receipt_filing_fk FOREIGN KEY (company_id, filing_id)
		REFERENCES public.operations_report_filings(company_id, id) ON DELETE RESTRICT,
	CONSTRAINT operations_report_receipt_channel_check CHECK (char_length(btrim(channel)) BETWEEN 1 AND 80),
	CONSTRAINT operations_report_receipt_reference_check CHECK (
		char_length(receipt_reference) <= 128 AND receipt_reference ~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]*$'
	),
	CONSTRAINT operations_report_receipt_evidence_check CHECK (evidence_reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
	CONSTRAINT operations_report_receipt_chronology_check CHECK (submitted_at <= recorded_at)
);

-- Match other private workspace tables. Requests use the privileged backend
-- connection after the platform and active workspace checks.
ALTER TABLE public.operations_report_filings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_report_filing_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.operations_report_filings, public.operations_report_filing_receipts FROM PUBLIC;
DO $grants$
DECLARE
	exposed_role text;
BEGIN
	FOR exposed_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
		EXECUTE format('REVOKE ALL ON TABLE public.operations_report_filings, public.operations_report_filing_receipts FROM %I', exposed_role);
	END LOOP;
END;
$grants$;

CREATE OR REPLACE FUNCTION public.protect_operations_report_filing() RETURNS trigger
LANGUAGE plpgsql AS $guard$
BEGIN
	RAISE EXCEPTION '% is append-only; % operations are not permitted', TG_TABLE_NAME, TG_OP
		USING ERRCODE = '55000';
END;
$guard$;

DROP TRIGGER IF EXISTS operations_report_filings_append_only ON public.operations_report_filings;
CREATE TRIGGER operations_report_filings_append_only BEFORE UPDATE OR DELETE ON public.operations_report_filings
	FOR EACH ROW EXECUTE FUNCTION public.protect_operations_report_filing();
DROP TRIGGER IF EXISTS operations_report_filings_no_truncate ON public.operations_report_filings;
CREATE TRIGGER operations_report_filings_no_truncate BEFORE TRUNCATE ON public.operations_report_filings
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_operations_report_filing();

DROP TRIGGER IF EXISTS operations_report_filing_receipts_append_only ON public.operations_report_filing_receipts;
CREATE TRIGGER operations_report_filing_receipts_append_only BEFORE UPDATE OR DELETE ON public.operations_report_filing_receipts
	FOR EACH ROW EXECUTE FUNCTION public.protect_operations_report_filing();
DROP TRIGGER IF EXISTS operations_report_filing_receipts_no_truncate ON public.operations_report_filing_receipts;
CREATE TRIGGER operations_report_filing_receipts_no_truncate BEFORE TRUNCATE ON public.operations_report_filing_receipts
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_operations_report_filing();

COMMIT;
