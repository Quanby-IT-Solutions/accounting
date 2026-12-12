-- New notices require an explicit recipient company. Preserve historical unscoped rows.
ALTER TABLE public.platform_notices
	ADD COLUMN IF NOT EXISTS company_id text,
	ADD COLUMN IF NOT EXISTS request_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS platform_notices_id_company_uidx
	ON public.platform_notices (id, company_id);

CREATE UNIQUE INDEX IF NOT EXISTS platform_notices_company_request_uidx
	ON public.platform_notices (company_id, request_id);

CREATE INDEX IF NOT EXISTS platform_notices_company_history_idx
	ON public.platform_notices (company_id, id DESC);

CREATE TABLE IF NOT EXISTS public.service_notice_receipts (
	notice_id bigint NOT NULL,
	company_id text NOT NULL,
	user_id text NOT NULL,
	acknowledged_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (notice_id, user_id),
	FOREIGN KEY (notice_id, company_id) REFERENCES public.platform_notices (id, company_id)
);
