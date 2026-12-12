BEGIN;
SELECT pg_advisory_xact_lock(719304687);

-- A claimed job may fail validation or authentication. A dispatch record is
-- evidence of preparation under the active lease, not proof of BIR receipt.
CREATE TABLE IF NOT EXISTS public.eis_dispatch_events (
	attempt_id uuid PRIMARY KEY REFERENCES public.eis_submission_attempts(id) ON DELETE RESTRICT,
	is_retransmission boolean NOT NULL,
	prepared_at timestamptz NOT NULL
);

CREATE OR REPLACE FUNCTION public.protect_invoice_audit_history() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
	RAISE EXCEPTION '% is append-only; % operations are not permitted', TG_TABLE_NAME, TG_OP
		USING ERRCODE = '55000';
END;
$guard$;

DROP TRIGGER IF EXISTS eis_dispatch_events_append_only ON public.eis_dispatch_events;
CREATE TRIGGER eis_dispatch_events_append_only BEFORE UPDATE OR DELETE ON public.eis_dispatch_events
	FOR EACH ROW EXECUTE FUNCTION public.protect_invoice_audit_history();

DROP TRIGGER IF EXISTS eis_dispatch_events_no_truncate ON public.eis_dispatch_events;
CREATE TRIGGER eis_dispatch_events_no_truncate BEFORE TRUNCATE ON public.eis_dispatch_events
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_invoice_audit_history();

DROP TRIGGER IF EXISTS eis_submission_attempts_no_truncate ON public.eis_submission_attempts;
CREATE TRIGGER eis_submission_attempts_no_truncate BEFORE TRUNCATE ON public.eis_submission_attempts
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_invoice_audit_history();

DROP TRIGGER IF EXISTS audit_logs_no_truncate ON public.audit_logs;
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON public.audit_logs
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_invoice_audit_history();

COMMIT;
