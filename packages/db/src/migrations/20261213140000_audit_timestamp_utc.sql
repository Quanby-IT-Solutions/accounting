-- Drizzle interprets the timezone-less audit timestamp as UTC. Store UTC
-- regardless of the database session's timezone. Preserve existing evidence.
ALTER TABLE public.audit_logs
  ALTER COLUMN created_at SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');

-- Existing trigger functions also convert timestamps using their session zone.
DO $audit_timestamp$
BEGIN
  IF to_regprocedure('public.audit_page_collection_mutation()') IS NOT NULL THEN
    ALTER FUNCTION public.audit_page_collection_mutation() SET timezone TO 'UTC';
  END IF;
  IF to_regprocedure('public.create_notification_from_audit_log()') IS NOT NULL THEN
    ALTER FUNCTION public.create_notification_from_audit_log() SET timezone TO 'UTC';
  END IF;
END;
$audit_timestamp$;
