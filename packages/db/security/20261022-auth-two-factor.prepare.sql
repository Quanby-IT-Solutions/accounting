-- PREPARED ONLY: not registered with a migration runner or executed on startup.
-- Required by Better Auth 1.7.12. Apply only after reviewing the target database
-- and explicitly setting app.approve_auth_schema = 'true' for this session.
-- Adds verification/lockout state without changing credentials, secrets, backup
-- codes, existing lockout state, or enrollment status. No rows are removed.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $$
BEGIN
  IF current_setting('app.approve_auth_schema', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Auth schema approval required: review and set app.approve_auth_schema = true before applying';
  END IF;
END;
$$;

ALTER TABLE public.two_factors
  ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS failed_verification_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until timestamp;

COMMIT;
