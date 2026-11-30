-- BIR technical checklist. Additive only: new tables and nullable-or-default columns.
-- Does not update, drop, or rewrite existing rows.

CREATE TABLE IF NOT EXISTS public.release_log (
	id bigserial PRIMARY KEY,
	version text NOT NULL,
	build_commit text,
	classification text NOT NULL CHECK (classification IN ('minor', 'material')),
	approver text NOT NULL,
	deployed_at timestamptz NOT NULL,
	notes text,
	created_by text,
	created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_invoice
	ADD COLUMN IF NOT EXISTS own_billing boolean NOT NULL DEFAULT false;

ALTER TABLE public.sales_invoice
	ADD COLUMN IF NOT EXISTS reference_invoice_no text;

CREATE TABLE IF NOT EXISTS public.recovery_objectives (
	company_id text PRIMARY KEY,
	rto text NOT NULL DEFAULT '',
	rpo text NOT NULL DEFAULT '',
	updated_by text,
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.incident_reports (
	id bigserial PRIMARY KEY,
	company_id text NOT NULL,
	nature text NOT NULL,
	affected_systems text NOT NULL,
	started_at timestamptz NOT NULL,
	ended_at timestamptz,
	corrective_action text NOT NULL,
	prevention text NOT NULL,
	created_by text,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS incident_reports_company_started_idx
	ON public.incident_reports (company_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.platform_notices (
	id bigserial PRIMARY KEY,
	kind text NOT NULL CHECK (kind IN ('outage', 'suspension', 'transition')),
	title text NOT NULL,
	body text NOT NULL,
	active boolean NOT NULL DEFAULT true,
	created_by text,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_settings (
	id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
	channels text NOT NULL DEFAULT '',
	hours text NOT NULL DEFAULT '',
	escalation text NOT NULL DEFAULT '',
	updated_by text,
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
	id bigserial PRIMARY KEY,
	company_id text NOT NULL,
	subject text NOT NULL,
	body text NOT NULL,
	status text NOT NULL DEFAULT 'open',
	created_by text,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_tickets_company_created_idx
	ON public.support_tickets (company_id, created_at DESC);
