-- Explicit additive v1 -> v2 upgrade. Stop all v1 backends before applying.
-- Does not rewrite generations, current pointers, tombstones, or user files.
-- Old global local_available remains historical publication evidence only.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(719304683);

DO $$
BEGIN
    IF current_setting('server_version_num')::integer < 140000 THEN
        RAISE EXCEPTION 'Storage mirroring requires PostgreSQL 14 or newer';
    END IF;
    IF to_regclass('public.storage_mirror_schema') IS NULL
        OR to_regclass('public.storage_mirror_generations') IS NULL
        OR to_regclass('public.storage_mirror_current') IS NULL THEN
        RAISE EXCEPTION 'Install the reviewed v1 storage mirror migration first';
    END IF;
    IF (SELECT count(*) FROM public.storage_mirror_schema) <> 1
        OR NOT EXISTS (SELECT 1 FROM public.storage_mirror_schema WHERE singleton = true AND version IN (1,2)) THEN
        RAISE EXCEPTION 'Incompatible storage mirror schema version';
    END IF;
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

ALTER TABLE public.storage_mirror_schema ADD COLUMN IF NOT EXISTS cloud_destination_fingerprint text;

CREATE TABLE IF NOT EXISTS public.storage_mirror_nodes (
    node_id text NOT NULL,
    generation uuid NOT NULL,
    local_available boolean NOT NULL DEFAULT false,
    local_attempts integer NOT NULL DEFAULT 0,
    cloud_attempts integer NOT NULL DEFAULT 0,
    local_next_retry_at timestamptz NOT NULL DEFAULT now(),
    cloud_next_retry_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT storage_mirror_nodes_pkey PRIMARY KEY (node_id, generation),
    CONSTRAINT storage_mirror_nodes_generation_fkey FOREIGN KEY (generation)
        REFERENCES public.storage_mirror_generations (generation),
    CONSTRAINT storage_mirror_nodes_id_check CHECK (node_id ~ '^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$'),
    CONSTRAINT storage_mirror_nodes_attempts_check CHECK (local_attempts >= 0 AND cloud_attempts >= 0)
);

-- No cross join with deployments: rows are created lazily by that node's own
-- acknowledgements/retries. A new disk must verify or recover its own bytes.
CREATE INDEX IF NOT EXISTS storage_mirror_nodes_repair_local
    ON public.storage_mirror_nodes (node_id, local_next_retry_at, generation)
    WHERE NOT local_available;
CREATE INDEX IF NOT EXISTS storage_mirror_nodes_repair_cloud
    ON public.storage_mirror_nodes (node_id, cloud_next_retry_at, generation);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
        AND table_name = 'storage_mirror_schema' AND column_name = 'cloud_destination_fingerprint'
        AND udt_name = 'text' AND is_nullable = 'YES') THEN
        RAISE EXCEPTION 'Incompatible storage mirror cloud destination shape';
    END IF;
    IF EXISTS (
        SELECT 1 FROM (VALUES
            ('node_id', 'text', 'NO'), ('generation', 'uuid', 'NO'),
            ('local_available', 'bool', 'NO'), ('local_attempts', 'int4', 'NO'),
            ('cloud_attempts', 'int4', 'NO'), ('local_next_retry_at', 'timestamptz', 'NO'),
            ('cloud_next_retry_at', 'timestamptz', 'NO'), ('updated_at', 'timestamptz', 'NO')
        ) AS expected(column_name, udt_name, is_nullable)
        LEFT JOIN information_schema.columns actual ON actual.table_schema = 'public'
            AND actual.table_name = 'storage_mirror_nodes' AND actual.column_name = expected.column_name
        WHERE actual.column_name IS NULL OR actual.udt_name <> expected.udt_name
            OR actual.is_nullable <> expected.is_nullable
    ) THEN RAISE EXCEPTION 'Incompatible storage mirror node relation shape'; END IF;
    IF EXISTS (
        SELECT 1 FROM (VALUES ('storage_mirror_nodes_pkey'), ('storage_mirror_nodes_generation_fkey'),
            ('storage_mirror_nodes_id_check'), ('storage_mirror_nodes_attempts_check')) AS expected(name)
        WHERE NOT EXISTS (
            SELECT 1 FROM pg_catalog.pg_constraint c
            WHERE c.conrelid = 'public.storage_mirror_nodes'::regclass AND c.conname = expected.name
        )
    ) THEN RAISE EXCEPTION 'Incompatible storage mirror node constraints'; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
        WHERE conrelid = 'public.storage_mirror_schema'::regclass AND conname = 'storage_mirror_cloud_destination_check') THEN
        ALTER TABLE public.storage_mirror_schema ADD CONSTRAINT storage_mirror_cloud_destination_check
            CHECK (cloud_destination_fingerprint IS NULL OR cloud_destination_fingerprint ~ '^[a-f0-9]{64}$');
    END IF;
END $$;

ALTER TABLE public.storage_mirror_schema DROP CONSTRAINT IF EXISTS storage_mirror_schema_version_check;
UPDATE public.storage_mirror_schema SET version = 2 WHERE singleton = true;
ALTER TABLE public.storage_mirror_schema ADD CONSTRAINT storage_mirror_schema_version_check CHECK (version = 2);
COMMIT;
