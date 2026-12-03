-- Operational import provenance only; no invoice, accounting or auth records are changed.
CREATE TABLE IF NOT EXISTS public.invoicing_seed_imports (
 source_sha256 text PRIMARY KEY,
 source_name text NOT NULL,
 manifest jsonb NOT NULL,
 completed_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT invoicing_seed_imports_sha256 CHECK (source_sha256 ~ '^[a-f0-9]{64}$')
);
ALTER TABLE public.invoicing_seed_imports ENABLE ROW LEVEL SECURITY;
