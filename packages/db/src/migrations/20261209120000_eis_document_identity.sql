BEGIN;
SELECT pg_advisory_xact_lock(719304687);

ALTER TABLE public.eis_submissions ADD COLUMN IF NOT EXISTS document_uids jsonb;
ALTER TABLE public.eis_submission_attempts
	ADD COLUMN IF NOT EXISTS acknowledgment_id text,
	ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz,
	ADD COLUMN IF NOT EXISTS provider_responded_at timestamptz,
	ADD COLUMN IF NOT EXISTS rejection_message text;

DO $guard$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.eis_submissions'::regclass AND conname='eis_submissions_document_uids_check') THEN
		ALTER TABLE public.eis_submissions ADD CONSTRAINT eis_submissions_document_uids_check CHECK (
			document_uids IS NULL OR (jsonb_typeof(document_uids)='array' AND jsonb_array_length(document_uids) BETWEEN 1 AND 100)
		);
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.eis_submission_attempts'::regclass AND conname='eis_attempts_acknowledgment_check') THEN
		ALTER TABLE public.eis_submission_attempts ADD CONSTRAINT eis_attempts_acknowledgment_check CHECK (
			(acknowledgment_id IS NULL AND acknowledged_at IS NULL) OR
			(acknowledgment_id ~ '^BIR-[A-Za-z0-9-]{1,120}$' AND acknowledgment_id IS NOT NULL AND acknowledged_at IS NOT NULL)
		);
	END IF;
END;
$guard$;

-- A NULL owner permanently reserves an ID with ambiguous legacy ownership.
CREATE TABLE IF NOT EXISTS public.eis_document_uids (
	invoice_uid text PRIMARY KEY CONSTRAINT eis_document_uid_format CHECK (invoice_uid ~ '^[0-9]{8}[A-Za-z0-9]{16}$'),
	submission_id uuid REFERENCES public.eis_submissions(id) ON DELETE RESTRICT,
	assigned_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eis_document_uids_submission_idx ON public.eis_document_uids(submission_id);

-- Prior receipt evidence is append-only. Preserve all IDs with valid recorded results,
-- without inventing a complete expected set for older attempts that predate this registry.
INSERT INTO public.eis_document_uids(invoice_uid,submission_id,assigned_at)
SELECT r.value->>'invoiceUid',
	CASE WHEN count(DISTINCT a.submission_id)=1 THEN min(a.submission_id::text)::uuid ELSE NULL END,
	min(coalesce(a.completed_at,a.started_at))
FROM public.eis_submission_attempts a CROSS JOIN LATERAL jsonb_array_elements(a.document_results) r
WHERE r.value->>'invoiceUid' ~ '^[0-9]{8}[A-Za-z0-9]{16}$'
	AND ((r.value->>'status'='accepted' AND r.value->>'code'='SUC001') OR
		(r.value->>'status'='rejected' AND r.value->>'code' ~ '^(SYN|ERR)[0-9]{3}$'))
GROUP BY r.value->>'invoiceUid'
ON CONFLICT(invoice_uid) DO NOTHING;

CREATE OR REPLACE FUNCTION public.protect_eis_document_uid_set() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
	IF OLD.document_uids IS NOT NULL AND NEW.document_uids IS DISTINCT FROM OLD.document_uids THEN
		RAISE EXCEPTION 'An assigned EIS document UID set cannot be changed';
	END IF;
	RETURN NEW;
END;
$guard$;
DROP TRIGGER IF EXISTS eis_document_uid_set_immutable ON public.eis_submissions;
CREATE TRIGGER eis_document_uid_set_immutable BEFORE UPDATE OF document_uids ON public.eis_submissions
	FOR EACH ROW EXECUTE FUNCTION public.protect_eis_document_uid_set();

CREATE OR REPLACE FUNCTION public.protect_eis_document_uid_reservation() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
	RAISE EXCEPTION 'EIS document UID reservations are append-only';
END;
$guard$;
DROP TRIGGER IF EXISTS eis_document_uids_append_only ON public.eis_document_uids;
CREATE TRIGGER eis_document_uids_append_only BEFORE UPDATE OR DELETE ON public.eis_document_uids
	FOR EACH ROW EXECUTE FUNCTION public.protect_eis_document_uid_reservation();
DROP TRIGGER IF EXISTS eis_document_uids_no_truncate ON public.eis_document_uids;
CREATE TRIGGER eis_document_uids_no_truncate BEFORE TRUNCATE ON public.eis_document_uids
	FOR EACH STATEMENT EXECUTE FUNCTION public.protect_eis_document_uid_reservation();

COMMIT;
