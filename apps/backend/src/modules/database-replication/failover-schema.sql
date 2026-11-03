-- Explicit operator installation on BOTH the source and the local mirror.
-- Not part of startup, seeds or schema push. Review the target database first.
-- psql -X service=PRIVATE_OPERATOR_SERVICE -v expected_database=NAME -v apply=true -f THIS_FILE
\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply false
\endif
\if :apply
  BEGIN;
  SET LOCAL lock_timeout = '5s';
  SET LOCAL statement_timeout = '10s';
  SELECT current_database() = :'expected_database' AS correct_database \gset
  \if :correct_database
    CREATE SCHEMA IF NOT EXISTS qcas_failover;
    CREATE TABLE IF NOT EXISTS qcas_failover.barriers (
      barrier_id uuid PRIMARY KEY,
      target_database text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    DO $guard$
    BEGIN
      IF (SELECT count(*) FROM information_schema.columns
          WHERE table_schema='qcas_failover' AND table_name='barriers') <> 3
         OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='qcas_failover'
          AND table_name='barriers' AND column_name='barrier_id' AND udt_name='uuid' AND is_nullable='NO')
         OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='qcas_failover'
          AND table_name='barriers' AND column_name='target_database' AND udt_name='text' AND is_nullable='NO')
         OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='qcas_failover'
          AND table_name='barriers' AND column_name='created_at' AND udt_name='timestamptz' AND is_nullable='NO')
         OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint k
          WHERE k.conrelid='qcas_failover.barriers'::regclass AND k.contype='p'
          AND k.conkey=ARRAY[(SELECT a.attnum FROM pg_catalog.pg_attribute a
           WHERE a.attrelid=k.conrelid AND a.attname='barrier_id')]::smallint[]) THEN
        RAISE EXCEPTION 'INCOMPATIBLE_FAILOVER_CONTROL_SCHEMA';
      END IF;
    END;
    $guard$;
  \else
    SELECT 'UNEXPECTED_DATABASE'::integer;
  \endif
  COMMIT;
\else
  \echo 'No changes: set apply=true and expected_database after operator review.'
\endif
-- Then SOURCE only, after checking the existing publication:
-- ALTER PUBLICATION qcas_cloud_to_local_v1 ADD TABLE qcas_failover.barriers;
-- TARGET only: REFRESH PUBLICATION, and wait for its table-copy state to be ready.
-- The subscription replication role needs SELECT on this source control table.
