-- Explicit, additive hybrid file manifest migration. Apply separately after backup.
-- This is deliberately not registered in application startup or the general seed/push flow.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(719304683);

DO $$
BEGIN
	IF current_setting('server_version_num')::integer < 140000 THEN
		RAISE EXCEPTION 'Storage mirroring requires PostgreSQL 14 or newer';
	END IF;
	IF to_regclass('public.storage_mirror_schema') IS NULL THEN
		IF to_regclass('public.storage_mirror_generations') IS NOT NULL
			OR to_regclass('public.storage_mirror_current') IS NOT NULL THEN
			RAISE EXCEPTION 'Existing unversioned storage mirror tables require review';
		END IF;
	ELSE
		IF NOT EXISTS (SELECT 1 FROM public.storage_mirror_schema WHERE singleton = true AND version = 1)
			OR EXISTS (SELECT 1 FROM public.storage_mirror_schema WHERE version <> 1) THEN
			RAISE EXCEPTION 'Incompatible storage mirror schema version';
		END IF;
	END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.storage_mirror_schema (
	singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
	version integer NOT NULL CHECK (version = 1),
	installed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.storage_mirror_generations (
	generation uuid PRIMARY KEY,
	logical_key text NOT NULL CHECK (length(logical_key) BETWEEN 1 AND 512),
	company_id text CHECK (company_id IS NULL OR company_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
	operation text NOT NULL CHECK (operation IN ('put', 'delete')),
	source_generation uuid,
	sha256 text,
	byte_size integer NOT NULL CHECK (byte_size BETWEEN 0 AND 20971520),
	content_type text,
	metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object' AND octet_length(metadata::text) <= 65536),
	status text NOT NULL DEFAULT 'staging' CHECK (status IN ('staging', 'published', 'abandoned')),
	local_available boolean NOT NULL DEFAULT false,
	cloud_available boolean NOT NULL DEFAULT false,
	acknowledged_at timestamptz,
	local_attempts integer NOT NULL DEFAULT 0 CHECK (local_attempts >= 0),
	cloud_attempts integer NOT NULL DEFAULT 0 CHECK (cloud_attempts >= 0),
	local_next_retry_at timestamptz NOT NULL DEFAULT now(),
	cloud_next_retry_at timestamptz NOT NULL DEFAULT now(),
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (logical_key, generation),
	FOREIGN KEY (logical_key, source_generation)
		REFERENCES public.storage_mirror_generations (logical_key, generation),
	CHECK (source_generation IS NULL OR source_generation <> generation),
	CONSTRAINT storage_mirror_generation_integrity CHECK (
		(operation = 'put' AND source_generation IS NULL AND byte_size > 0
			AND sha256 IS NOT NULL AND sha256 ~ '^[a-f0-9]{64}$' AND content_type IS NOT NULL
			AND length(content_type) BETWEEN 1 AND 255 AND content_type !~ E'[\r\n]')
		OR (operation = 'delete' AND byte_size = 0 AND sha256 IS NULL AND content_type IS NULL)
	),
	-- A put needs publication evidence even if both confirmed copies are lost later.
	-- A delete publishes its tombstone before cleanup; its flags report actual purges.
	CONSTRAINT storage_mirror_publication_ack CHECK (
		status <> 'published' OR operation = 'delete' OR acknowledged_at IS NOT NULL
	),
	CONSTRAINT storage_mirror_abandon_ack CHECK (status <> 'abandoned' OR (NOT local_available AND NOT cloud_available))
);

CREATE TABLE IF NOT EXISTS public.storage_mirror_current (
	logical_key text PRIMARY KEY,
	generation uuid NOT NULL UNIQUE,
	FOREIGN KEY (logical_key, generation)
		REFERENCES public.storage_mirror_generations (logical_key, generation)
);

CREATE INDEX IF NOT EXISTS storage_mirror_repair_local
	ON public.storage_mirror_generations (local_next_retry_at, generation)
	WHERE status = 'published' AND NOT local_available;
CREATE INDEX IF NOT EXISTS storage_mirror_repair_cloud
	ON public.storage_mirror_generations (cloud_next_retry_at, generation)
	WHERE status = 'published' AND NOT cloud_available;
CREATE INDEX IF NOT EXISTS storage_mirror_generations_key
	ON public.storage_mirror_generations (logical_key, created_at DESC);

-- IF NOT EXISTS must never bless incompatible pre-existing relation shapes.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('storage_mirror_schema', 'singleton', 'bool', 'NO'),
			('storage_mirror_schema', 'version', 'int4', 'NO'),
			('storage_mirror_schema', 'installed_at', 'timestamptz', 'NO'),
			('storage_mirror_generations', 'generation', 'uuid', 'NO'),
			('storage_mirror_generations', 'logical_key', 'text', 'NO'),
			('storage_mirror_generations', 'company_id', 'text', 'YES'),
			('storage_mirror_generations', 'operation', 'text', 'NO'),
			('storage_mirror_generations', 'source_generation', 'uuid', 'YES'),
			('storage_mirror_generations', 'sha256', 'text', 'YES'),
			('storage_mirror_generations', 'byte_size', 'int4', 'NO'),
			('storage_mirror_generations', 'content_type', 'text', 'YES'),
			('storage_mirror_generations', 'metadata', 'jsonb', 'NO'),
			('storage_mirror_generations', 'status', 'text', 'NO'),
			('storage_mirror_generations', 'local_available', 'bool', 'NO'),
			('storage_mirror_generations', 'cloud_available', 'bool', 'NO'),
			('storage_mirror_generations', 'acknowledged_at', 'timestamptz', 'YES'),
			('storage_mirror_generations', 'local_attempts', 'int4', 'NO'),
			('storage_mirror_generations', 'cloud_attempts', 'int4', 'NO'),
			('storage_mirror_generations', 'local_next_retry_at', 'timestamptz', 'NO'),
			('storage_mirror_generations', 'cloud_next_retry_at', 'timestamptz', 'NO'),
			('storage_mirror_generations', 'created_at', 'timestamptz', 'NO'),
			('storage_mirror_generations', 'updated_at', 'timestamptz', 'NO'),
			('storage_mirror_current', 'logical_key', 'text', 'NO'),
			('storage_mirror_current', 'generation', 'uuid', 'NO')
        ) AS expected(table_name, column_name, udt_name, is_nullable)
        LEFT JOIN information_schema.columns actual
            ON actual.table_schema = 'public' AND actual.table_name = expected.table_name
            AND actual.column_name = expected.column_name
        WHERE actual.column_name IS NULL OR actual.udt_name <> expected.udt_name
            OR actual.is_nullable <> expected.is_nullable
    ) THEN RAISE EXCEPTION 'Incompatible storage mirror relation shape'; END IF;
    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('storage_mirror_schema', 'storage_mirror_schema_pkey'),
            ('storage_mirror_generations', 'storage_mirror_generations_pkey'),
            ('storage_mirror_current', 'storage_mirror_current_pkey'),
            ('storage_mirror_generations', 'storage_mirror_generations_logical_key_generation_key'),
            ('storage_mirror_current', 'storage_mirror_current_generation_key'),
            ('storage_mirror_generations', 'storage_mirror_generations_logical_key_source_generation_fkey'),
            ('storage_mirror_current', 'storage_mirror_current_logical_key_generation_fkey'),
            ('storage_mirror_generations', 'storage_mirror_generation_integrity'),
            ('storage_mirror_generations', 'storage_mirror_publication_ack'),
            ('storage_mirror_generations', 'storage_mirror_abandon_ack')
        ) AS expected(table_name, constraint_name)
        WHERE NOT EXISTS (
            SELECT 1 FROM pg_catalog.pg_constraint c
            JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
            JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public' AND t.relname = expected.table_name
                AND c.conname = expected.constraint_name
        )
    ) THEN RAISE EXCEPTION 'Incompatible storage mirror constraints'; END IF;

END $$;

INSERT INTO public.storage_mirror_schema (singleton, version) VALUES (true, 1)
ON CONFLICT (singleton) DO NOTHING;
COMMIT;
