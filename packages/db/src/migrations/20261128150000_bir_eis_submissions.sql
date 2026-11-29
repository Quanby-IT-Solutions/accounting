-- Certification only. Queueing and financial posting share one transaction;
-- network delivery and acknowledgements are tracked independently afterward.
BEGIN;
SELECT pg_advisory_xact_lock(719304687);
CREATE TABLE IF NOT EXISTS public.eis_submissions (
	id uuid PRIMARY KEY,
	company_id text NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
	-- Operational source deletion must not erase or be blocked by immutable EIS evidence.
	invoice_id integer NOT NULL,
	document_no text NOT NULL,
	event_type text NOT NULL DEFAULT 'invoice_posted' CHECK (event_type = 'invoice_posted'),
	environment text NOT NULL DEFAULT 'certification' CHECK (environment = 'certification'),
	snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
	payload_hash text NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
	status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','configuration_required','sending','awaiting_result','retry','accepted','rejected','needs_review')),
	attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
	retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
	submit_id text CHECK (submit_id ~ '^[A-Za-z0-9]{8}-[0-9]{8}-[a-f0-9]{12}$'),
	reconcile_required boolean NOT NULL DEFAULT false,
	next_retry_at timestamptz DEFAULT now(),
	lease_token uuid,
	lease_until timestamptz,
	submitted_at timestamptz,
	reconciliation_started_at timestamptz,
	accepted_at timestamptz,
	remote_reference text,
	last_error text CHECK (last_error IS NULL OR last_error ~ '^[A-Z][A-Z0-9_]{0,79}$'),
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CONSTRAINT eis_submissions_event_unique UNIQUE (company_id, invoice_id, event_type, environment),
	CONSTRAINT eis_submissions_lease_pair CHECK (
		(status = 'sending' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
		OR (status <> 'sending' AND lease_token IS NULL AND lease_until IS NULL)
	),
	CONSTRAINT eis_submissions_reconcile_id CHECK (NOT reconcile_required OR submit_id IS NOT NULL),
	CONSTRAINT eis_submissions_accepted_evidence CHECK (status <> 'accepted' OR (submit_id IS NOT NULL AND accepted_at IS NOT NULL))
);
ALTER TABLE public.eis_submissions ADD COLUMN IF NOT EXISTS reconciliation_started_at timestamptz;
DO $guard$
DECLARE source_fk record;
BEGIN
	FOR source_fk IN
		SELECT c.conname FROM pg_constraint c
		WHERE c.conrelid='public.eis_submissions'::regclass AND c.contype='f'
		AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.eis_submissions'::regclass AND attname='invoice_id')]::smallint[]
	LOOP
		EXECUTE format('ALTER TABLE public.eis_submissions DROP CONSTRAINT %I',source_fk.conname);
	END LOOP;
END;
$guard$;
CREATE INDEX IF NOT EXISTS eis_submissions_pending_idx ON public.eis_submissions(next_retry_at, created_at)
	WHERE status IN ('queued','retry','awaiting_result','sending');
CREATE INDEX IF NOT EXISTS eis_submissions_company_invoice_idx ON public.eis_submissions(company_id, invoice_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS eis_submissions_submit_id_unique ON public.eis_submissions(environment, submit_id);

-- Start and completion are separate append-only events. Read projections join
-- them into a single attempt without rewriting evidence after a crash/retry.
CREATE TABLE IF NOT EXISTS public.eis_submission_attempts (
	id uuid PRIMARY KEY,
	submission_id uuid NOT NULL REFERENCES public.eis_submissions(id) ON DELETE RESTRICT,
	company_id text NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
	action text NOT NULL CHECK (action IN ('submit','inquiry')),
	attempt_no integer NOT NULL CHECK (attempt_no > 0),
	status text NOT NULL CHECK (status IN ('started','configuration_required','awaiting_result','retry','accepted','rejected','needs_review')),
	http_status integer CHECK (http_status BETWEEN 100 AND 599),
	code text CHECK (code IS NULL OR code ~ '^[A-Z][A-Z0-9_]{0,79}$'),
	document_results jsonb NOT NULL DEFAULT '[]'::jsonb,
	started_at timestamptz NOT NULL,
	completed_at timestamptz,
	CHECK ((status = 'started' AND completed_at IS NULL) OR (status <> 'started' AND completed_at IS NOT NULL))
);
ALTER TABLE public.eis_submission_attempts ADD COLUMN IF NOT EXISTS document_results jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $guard$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.eis_submission_attempts'::regclass AND conname='eis_attempts_document_results_array') THEN
		ALTER TABLE public.eis_submission_attempts ADD CONSTRAINT eis_attempts_document_results_array
			CHECK (jsonb_typeof(document_results)='array' AND jsonb_array_length(document_results)<=100);
	END IF;
END;
$guard$;
CREATE UNIQUE INDEX IF NOT EXISTS eis_attempts_start_unique ON public.eis_submission_attempts(submission_id, attempt_no) WHERE status = 'started';
CREATE UNIQUE INDEX IF NOT EXISTS eis_attempts_completion_unique ON public.eis_submission_attempts(submission_id, attempt_no) WHERE status <> 'started';
CREATE INDEX IF NOT EXISTS eis_attempts_company_submission_idx ON public.eis_submission_attempts(company_id, submission_id, attempt_no);

CREATE OR REPLACE FUNCTION public.protect_eis_submission() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
	IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'EIS submission evidence cannot be deleted'; END IF;
	IF ROW(NEW.id,NEW.company_id,NEW.invoice_id,NEW.document_no,NEW.event_type,NEW.environment,NEW.snapshot,NEW.payload_hash,NEW.created_at)
		IS DISTINCT FROM ROW(OLD.id,OLD.company_id,OLD.invoice_id,OLD.document_no,OLD.event_type,OLD.environment,OLD.snapshot,OLD.payload_hash,OLD.created_at)
	THEN RAISE EXCEPTION 'EIS submission snapshots are immutable'; END IF;
	IF OLD.submit_id IS NOT NULL AND NEW.submit_id IS DISTINCT FROM OLD.submit_id
	THEN RAISE EXCEPTION 'An EIS submit ID cannot be replaced'; END IF;
	IF OLD.submitted_at IS NOT NULL AND NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
	THEN RAISE EXCEPTION 'The original EIS dispatch timestamp is immutable'; END IF;
	IF OLD.status = 'accepted' AND NEW IS DISTINCT FROM OLD
	THEN RAISE EXCEPTION 'Accepted EIS submission evidence is immutable'; END IF;
	RETURN NEW;
END;
$guard$;
DROP TRIGGER IF EXISTS eis_submissions_immutable ON public.eis_submissions;
CREATE TRIGGER eis_submissions_immutable BEFORE UPDATE OR DELETE ON public.eis_submissions
	FOR EACH ROW EXECUTE FUNCTION public.protect_eis_submission();

CREATE OR REPLACE FUNCTION public.protect_eis_attempt() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
	RAISE EXCEPTION 'EIS attempt events are append-only';
END;
$guard$;
DROP TRIGGER IF EXISTS eis_submission_attempts_append_only ON public.eis_submission_attempts;
CREATE TRIGGER eis_submission_attempts_append_only BEFORE UPDATE OR DELETE ON public.eis_submission_attempts
	FOR EACH ROW EXECUTE FUNCTION public.protect_eis_attempt();
COMMIT;
