-- Metadata only. Never reads application rows, passwords or connection URLs.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL search_path = pg_catalog;
SELECT current_database() = :'expected_database' AS database_matches \gset
\if :database_matches
WITH application_tables AS (
  SELECT c.oid, n.nspname, c.relname, c.relreplident,
    EXISTS (SELECT 1 FROM pg_catalog.pg_index i WHERE i.indrelid = c.oid AND i.indisprimary) AS has_primary_key,
    EXISTS (SELECT 1 FROM pg_catalog.pg_index i WHERE i.indrelid = c.oid AND i.indisreplident) AS has_replica_index
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = :'application_schema' AND c.relkind IN ('r', 'p')
), role_capabilities AS (
  SELECT rolsuper, rolreplication FROM pg_catalog.pg_roles WHERE rolname = current_user
), slot_capacity AS (
  SELECT count(*) AS used, count(*) FILTER (WHERE database = current_database()) AS application_slots
  FROM pg_catalog.pg_replication_slots
), schema_columns AS (
  SELECT t.nspname, t.relname, a.attnum, a.attname,
    pg_catalog.format_type(a.atttypid, a.atttypmod) AS column_type, a.attnotnull
  FROM application_tables t
  JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid
  WHERE a.attnum > 0 AND NOT a.attisdropped
)
SELECT json_build_object(
  'database', current_database(),
  'applicationSchema', :'application_schema',
  'serverVersion', current_setting('server_version'),
  'serverVersionNumber', current_setting('server_version_num')::integer,
  'inRecovery', pg_is_in_recovery(),
  'targetPostgres16NeedsVersionReview', current_setting('server_version_num')::integer >= 170000,
  'walLevel', current_setting('wal_level'),
  'roleIsSuperuser', r.rolsuper,
  'roleCanReplicate', r.rolsuper OR r.rolreplication,
  'roleOwnsDatabase', pg_has_role(current_user, d.datdba, 'USAGE'),
  'maxReplicationSlots', current_setting('max_replication_slots')::integer,
  'usedReplicationSlots', s.used,
  'databaseReplicationSlots', s.application_slots,
  'freeReplicationSlots', current_setting('max_replication_slots')::integer - s.used,
  'maxWalSenders', current_setting('max_wal_senders')::integer,
  'activeWalSenders', (SELECT count(*) FROM pg_catalog.pg_stat_replication),
  'maxSlotWalKeepSize', current_setting('max_slot_wal_keep_size', true),
  'applicationTableCount', (SELECT count(*) FROM application_tables),
  'tables', COALESCE((SELECT json_agg(json_build_object(
    'schema', nspname, 'table', relname, 'primaryKey', has_primary_key,
    'replicaIdentity', relreplident,
    'updateDeleteReplicationReady', relreplident = 'f' OR
      (relreplident = 'd' AND has_primary_key) OR (relreplident = 'i' AND has_replica_index)
  ) ORDER BY relname) FROM application_tables), '[]'::json),
  'schemaColumnFingerprint', (SELECT md5(string_agg(
    format('%s.%s.%s:%s:%s', nspname, relname, attname, column_type, attnotnull),
    E'\n' ORDER BY nspname, relname, attnum)) FROM schema_columns),
  'sequenceCount', (SELECT count(*) FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = :'application_schema' AND c.relkind = 'S'),
  'extensions', (SELECT json_agg(json_build_object('name', extname, 'version', extversion)
    ORDER BY extname) FROM pg_catalog.pg_extension),
  'automaticFailoverConfigured', false,
  'operatorActionsRequired', true
)
FROM role_capabilities r CROSS JOIN slot_capacity s
JOIN pg_catalog.pg_database d ON d.datname = current_database();
\else
-- Deliberately fail before producing a report for an unintended database.
SELECT 'UNEXPECTED_DATABASE'::integer;
\endif
ROLLBACK;
