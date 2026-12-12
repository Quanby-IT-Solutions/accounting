BEGIN;
SELECT pg_advisory_xact_lock(719304688);

CREATE TABLE IF NOT EXISTS public.operations_report_filing_deliveries (
	company_id text NOT NULL,
	filing_id uuid NOT NULL,
	published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
	published_by text NOT NULL,
	CONSTRAINT operations_report_filing_deliveries_pk PRIMARY KEY (company_id, filing_id),
	CONSTRAINT operations_report_delivery_filing_fk FOREIGN KEY (company_id, filing_id)
		REFERENCES public.operations_report_filings(company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.operations_report_filing_acknowledgments (
	company_id text NOT NULL,
	filing_id uuid NOT NULL,
	officer_id text NOT NULL,
	acknowledged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
	CONSTRAINT operations_report_filing_acknowledgments_pk PRIMARY KEY (company_id, filing_id, officer_id),
	CONSTRAINT operations_report_acknowledgment_delivery_fk FOREIGN KEY (company_id, filing_id)
		REFERENCES public.operations_report_filing_deliveries(company_id, filing_id) ON DELETE RESTRICT
);

ALTER TABLE public.operations_report_filing_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_report_filing_acknowledgments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.operations_report_filing_deliveries, public.operations_report_filing_acknowledgments FROM PUBLIC;
DO $grants$
DECLARE
	exposed_role text;
BEGIN
	FOR exposed_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
		EXECUTE format('REVOKE ALL ON TABLE public.operations_report_filing_deliveries, public.operations_report_filing_acknowledgments FROM %I', exposed_role);
	END LOOP;
END;
$grants$;

DROP TRIGGER IF EXISTS operations_report_filing_deliveries_append_only ON public.operations_report_filing_deliveries;
CREATE TRIGGER operations_report_filing_deliveries_append_only BEFORE UPDATE OR DELETE ON public.operations_report_filing_deliveries
	FOR EACH ROW EXECUTE FUNCTION public.protect_operations_report_filing();
DROP TRIGGER IF EXISTS operations_report_filing_deliveries_no_truncate ON public.operations_report_filing_deliveries;
CREATE TRIGGER operations_report_filing_deliveries_no_truncate BEFORE TRUNCATE ON public.operations_report_filing_deliveries
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_operations_report_filing();

DROP TRIGGER IF EXISTS operations_report_filing_acknowledgments_append_only ON public.operations_report_filing_acknowledgments;
CREATE TRIGGER operations_report_filing_acknowledgments_append_only BEFORE UPDATE OR DELETE ON public.operations_report_filing_acknowledgments
	FOR EACH ROW EXECUTE FUNCTION public.protect_operations_report_filing();
DROP TRIGGER IF EXISTS operations_report_filing_acknowledgments_no_truncate ON public.operations_report_filing_acknowledgments;
CREATE TRIGGER operations_report_filing_acknowledgments_no_truncate BEFORE TRUNCATE ON public.operations_report_filing_acknowledgments
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_operations_report_filing();

COMMIT;
