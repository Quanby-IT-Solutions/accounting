/** Catalog-only planned switchover checks. Never read subscription connection strings. */
export const FAILOVER_SCHEMA_SQL = `
SELECT
 current_database() AS database,
 current_setting('server_version_num')::integer AS version,
 current_setting('wal_level') AS wal_level,
 pg_is_in_recovery() AS in_recovery,
 (SELECT count(*)::integer FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname=$1 AND c.relkind='S') AS sequence_count,
 (SELECT count(*)::integer FROM pg_catalog.pg_subscription
  WHERE subdbid = (SELECT oid FROM pg_catalog.pg_database WHERE datname=current_database())
   AND subenabled) AS enabled_subscriptions,
 (SELECT count(*)::integer FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname=$1 AND (c.relkind='p' OR c.relispartition)) AS partitioned_relations,
 (SELECT md5(string_agg(format('%s.%s:%s:%s:%s:%s:%s', c.relname,a.attname,
  pg_catalog.format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
  coalesce(pg_catalog.pg_get_expr(d.adbin,d.adrelid),'')), E'\\n' ORDER BY c.relname,a.attnum))
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
  LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
  WHERE n.nspname=$1 AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped) AS columns_hash,
 (SELECT md5(string_agg(format('%s:%s:%s',c.relname,k.conname,pg_catalog.pg_get_constraintdef(k.oid)),E'\\n' ORDER BY c.relname,k.conname))
  FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid=k.conrelid
  JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1) AS constraints_hash,
 (SELECT md5(string_agg(pg_catalog.pg_get_indexdef(i.indexrelid),E'\\n' ORDER BY c.relname,ic.relname))
  FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indrelid
  JOIN pg_catalog.pg_class ic ON ic.oid=i.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname=$1) AS indexes_hash,
 (SELECT md5(string_agg(pg_catalog.pg_get_triggerdef(t.oid),E'\\n' ORDER BY c.relname,t.tgname))
  FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
  JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND NOT t.tgisinternal) AS triggers_hash,
 (SELECT md5(string_agg(pg_catalog.pg_get_functiondef(p.oid),E'\\n' ORDER BY p.proname,p.oid::regprocedure::text))
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname=$1 AND p.prokind IN ('f','p')) AS functions_hash,
 (SELECT md5(string_agg(format('%s:%s',t.typname,e.enumlabel),E'\\n' ORDER BY t.typname,e.enumsortorder))
  FROM pg_catalog.pg_type t JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid
  JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname=$1) AS enums_hash
`

export const FAILOVER_TABLES_SQL = `
 SELECT n.nspname AS schema_name,c.relname AS table_name
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname=$1 AND c.relkind='r' AND NOT c.relispartition ORDER BY c.relname
`

export const FAILOVER_ROLE_SQL = `
 SELECT r.rolname,r.rolcanlogin,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls,
 EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AS has_memberships,
 coalesce(
  (SELECT pg_catalog.split_part(setting,'=',2) FROM pg_catalog.pg_db_role_setting s,
   LATERAL pg_catalog.unnest(s.setconfig) setting
   WHERE s.setrole=r.oid AND s.setdatabase=(SELECT oid FROM pg_catalog.pg_database WHERE datname=pg_catalog.current_database())
   AND pg_catalog.split_part(setting,'=',1)='default_transaction_read_only'),
  (SELECT pg_catalog.split_part(setting,'=',2) FROM pg_catalog.unnest(r.rolconfig) setting WHERE pg_catalog.split_part(setting,'=',1)='default_transaction_read_only'),
  'off') AS default_read_only
 FROM pg_catalog.pg_roles r WHERE r.rolname=$1
`

export const FAILOVER_CLIENTS_SQL = `
 SELECT pg_catalog.count(*)::integer AS clients FROM pg_catalog.pg_stat_activity
 WHERE datid=(SELECT oid FROM pg_catalog.pg_database WHERE datname=pg_catalog.current_database())
 AND backend_type='client backend' AND pid<>pg_catalog.pg_backend_pid()
`

export const FAILOVER_SUBSCRIPTION_SQL = `
 SELECT s.oid::text AS subscription_id,s.subenabled,s.subpublications,
  (SELECT count(*)::integer FROM pg_catalog.pg_subscription_rel r WHERE r.srsubid=s.oid) AS relation_count,
  (SELECT count(*)::integer FROM pg_catalog.pg_subscription_rel r WHERE r.srsubid=s.oid AND r.srsubstate<>'r') AS pending_relations
 FROM pg_catalog.pg_subscription s WHERE s.subname=$1
 AND s.subdbid=(SELECT oid FROM pg_catalog.pg_database WHERE datname=pg_catalog.current_database())
`

export const FAILOVER_PUBLICATION_SQL = `
 SELECT p.schemaname,p.tablename,p.attnames::text[] AS columns,p.rowfilter
 FROM pg_catalog.pg_publication_tables p WHERE p.pubname=$1 ORDER BY p.schemaname,p.tablename
`

export const FAILOVER_SEQUENCES_SQL = `
 SELECT sn.nspname AS sequence_schema,s.relname AS sequence_name,tn.nspname AS table_schema,
 t.relname AS table_name,a.attname AS column_name,q.seqincrement::text AS increment,
 q.seqmin::text AS minimum,q.seqmax::text AS maximum,q.seqcycle AS cycle
 FROM pg_catalog.pg_class s JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace
 JOIN pg_catalog.pg_sequence q ON q.seqrelid=s.oid
 JOIN pg_catalog.pg_depend d ON d.classid='pg_catalog.pg_class'::regclass AND d.objid=s.oid AND d.deptype IN ('a','i')
 JOIN pg_catalog.pg_class t ON t.oid=d.refobjid JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
 JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=d.refobjsubid
 WHERE s.relkind='S' AND sn.nspname=$1 AND tn.nspname=$1 ORDER BY s.relname
`

export const FAILOVER_CONTROL_SQL = `
 SELECT column_name,udt_name,is_nullable,
 EXISTS(SELECT 1 FROM pg_catalog.pg_constraint k
  WHERE k.conrelid=pg_catalog.to_regclass('qcas_failover.barriers') AND k.contype='p'
  AND k.conkey=ARRAY[(SELECT a.attnum FROM pg_catalog.pg_attribute a
   WHERE a.attrelid=k.conrelid AND a.attname='barrier_id')]::smallint[]) AS barrier_primary_key
 FROM information_schema.columns
 WHERE table_schema='qcas_failover' AND table_name='barriers' ORDER BY ordinal_position
`
