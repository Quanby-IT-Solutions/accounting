CREATE TABLE IF NOT EXISTS public.operations_probe_samples (
	company_id text NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
	request_id uuid NOT NULL,
	observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
	database_query_ms double precision NOT NULL CHECK (database_query_ms >= 0),
	database_connections integer NOT NULL CHECK (database_connections >= 0),
	database_connection_limit integer NOT NULL CHECK (database_connection_limit > 0),
	process_memory_bytes bigint NOT NULL CHECK (process_memory_bytes > 0),
	process_uptime_seconds double precision NOT NULL CHECK (process_uptime_seconds >= 0),
	PRIMARY KEY (company_id, request_id)
);

CREATE INDEX IF NOT EXISTS operations_probe_samples_company_time_idx
	ON public.operations_probe_samples (company_id, observed_at);

CREATE OR REPLACE FUNCTION public.protect_operations_probe_sample() RETURNS trigger
LANGUAGE plpgsql AS $guard$
BEGIN
	RAISE EXCEPTION 'Operations probe samples are append-only';
END;
$guard$;

DROP TRIGGER IF EXISTS operations_probe_samples_append_only ON public.operations_probe_samples;
CREATE TRIGGER operations_probe_samples_append_only
	BEFORE UPDATE OR DELETE ON public.operations_probe_samples
	FOR EACH ROW EXECUTE FUNCTION public.protect_operations_probe_sample();
