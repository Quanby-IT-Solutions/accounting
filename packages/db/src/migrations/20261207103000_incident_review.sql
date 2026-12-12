-- Preserve all legacy incident evidence. Discovery and classification must be recorded explicitly.
ALTER TABLE public.incident_reports
	ADD COLUMN IF NOT EXISTS request_id uuid,
	ADD COLUMN IF NOT EXISTS classification text,
	ADD COLUMN IF NOT EXISTS discovered_at timestamptz,
	ADD COLUMN IF NOT EXISTS contained_at timestamptz,
	ADD COLUMN IF NOT EXISTS resolved_by text,
	ADD COLUMN IF NOT EXISTS resolution_recorded_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS incident_reports_company_request_idx
	ON public.incident_reports (company_id, request_id);
CREATE INDEX IF NOT EXISTS incident_reports_company_id_idx
	ON public.incident_reports (company_id, id DESC);
