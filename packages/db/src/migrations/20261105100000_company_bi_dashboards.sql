-- Shared dashboard presentation only. Existing personal widgets and accounting
-- transactions are intentionally not copied, reassigned, or modified.
BEGIN;

CREATE TABLE IF NOT EXISTS public.bi_company_dashboards (
  company_id text PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  definition jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  updated_by_id text REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT bi_company_dashboards_revision_positive CHECK (revision > 0),
  CONSTRAINT bi_company_dashboards_definition_object CHECK (jsonb_typeof(definition) = 'object')
);

CREATE INDEX IF NOT EXISTS bi_company_dashboards_updated_by_idx
  ON public.bi_company_dashboards(updated_by_id);

COMMIT;
