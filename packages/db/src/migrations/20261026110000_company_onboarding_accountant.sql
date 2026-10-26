-- Additive only: existing users, companies and accounting records remain intact.
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'accountant';

CREATE TABLE IF NOT EXISTS public.company_onboarding_progress (
  company_id text PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  skipped_steps text[] NOT NULL DEFAULT ARRAY[]::text[],
  finished_at timestamp,
  updated_by_id text REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT company_onboarding_valid_steps CHECK (
    skipped_steps <@ ARRAY['company','accounts','tax','template','opening']::text[]
  )
);

-- Only the authenticated backend may read or write setup progress.
ALTER TABLE public.company_onboarding_progress ENABLE ROW LEVEL SECURITY;
