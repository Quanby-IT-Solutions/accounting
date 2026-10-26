-- Prepared recovery only. Do not execute without explicit account-owner approval.
-- This file is NOT registered as an application/database migration.
-- The final ROLLBACK makes the default invocation a reversible preview.
-- After approval, an operator may replace ONLY that final ROLLBACK with COMMIT.
-- No password, role, company assignment, grants, suspension flag or business data changes.
-- Existing sessions are expired in place so recovery requires a fresh sign-in.
-- This preserves session rows while matching user-management session revocation.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '20s';
SET LOCAL TIME ZONE 'UTC';

DO $recovery$
DECLARE
    target_id CONSTANT text := 'quanby-user-super-admin';
    target_email CONSTANT text := 'admin@quanby.com';
    expected_company_id CONSTANT text := '61d903f6-691a-44d1-bc63-130c144751ec';
    expected_locked_at CONSTANT timestamp := timestamp '2026-10-23 08:46:36.590';
    before_actor public.users%ROWTYPE;
    after_actor public.users%ROWTYPE;
    before_session_count bigint;
    after_session_count bigint;
    before_session_fingerprint text;
    after_session_fingerprint text;
    expired_session_count bigint;
    changed_actor_count bigint;
    recovery_time timestamp := statement_timestamp() AT TIME ZONE 'UTC';
BEGIN
    SELECT * INTO STRICT before_actor
      FROM public.users
     WHERE id = target_id AND email = target_email
       FOR UPDATE;

    IF before_actor.company_id IS DISTINCT FROM expected_company_id
       OR before_actor."isAdmin" IS DISTINCT FROM true
       OR before_actor.is_suspended IS DISTINCT FROM false
       OR before_actor.must_change_password IS DISTINCT FROM false
       OR before_actor.locked_at IS DISTINCT FROM expected_locked_at
       OR before_actor.failed_login_count IS DISTINCT FROM 3
    THEN
        RAISE EXCEPTION 'Recovery refused: account state differs from the reviewed lock';
    END IF;

    -- Preserve every session row and every field except expiry/update timestamps.
    PERFORM id FROM public.sessions WHERE user_id = target_id FOR UPDATE;
    SELECT count(*), md5(COALESCE(string_agg(
               md5((to_jsonb(s) - ARRAY['expires_at', 'updated_at'])::text),
               '' ORDER BY s.id
           ), ''))
      INTO before_session_count, before_session_fingerprint
      FROM public.sessions s WHERE s.user_id = target_id;

    UPDATE public.sessions
       SET expires_at = recovery_time, updated_at = recovery_time
     WHERE user_id = target_id AND expires_at > recovery_time;
    GET DIAGNOSTICS expired_session_count = ROW_COUNT;

    UPDATE public.users
       SET locked_at = NULL, failed_login_count = 0, updated_at = recovery_time
     WHERE id = target_id AND email = target_email
       AND locked_at = expected_locked_at AND failed_login_count = 3;
    GET DIAGNOSTICS changed_actor_count = ROW_COUNT;
    IF changed_actor_count <> 1 THEN
        RAISE EXCEPTION 'Recovery refused: expected exactly one locked account';
    END IF;

    SELECT * INTO STRICT after_actor FROM public.users WHERE id = target_id;
    IF (to_jsonb(before_actor) - ARRAY['locked_at', 'failed_login_count', 'updated_at'])
       IS DISTINCT FROM
       (to_jsonb(after_actor) - ARRAY['locked_at', 'failed_login_count', 'updated_at'])
       OR after_actor.locked_at IS NOT NULL OR after_actor.failed_login_count <> 0
    THEN
        RAISE EXCEPTION 'Recovery refused: unrelated account fields changed';
    END IF;

    SELECT count(*), md5(COALESCE(string_agg(
               md5((to_jsonb(s) - ARRAY['expires_at', 'updated_at'])::text),
               '' ORDER BY s.id
           ), ''))
      INTO after_session_count, after_session_fingerprint
      FROM public.sessions s WHERE s.user_id = target_id;
    IF before_session_count IS DISTINCT FROM after_session_count
       OR before_session_fingerprint IS DISTINCT FROM after_session_fingerprint
       OR EXISTS (
           SELECT 1 FROM public.sessions
            WHERE user_id = target_id AND expires_at > recovery_time
       )
    THEN
        RAISE EXCEPTION 'Recovery refused: session preservation or revocation check failed';
    END IF;

    -- Same event type/action as UsersService.update unlocking an account.
    -- Do not impersonate an authenticated actor for an operator recovery.
    INSERT INTO public.security_events (user_id, event_type, occurred_at, details)
    VALUES (
        target_id, 'account_change', recovery_time,
        jsonb_build_object(
            'userId', target_id,
            'userName', before_actor.name,
            'email', target_email,
            'role', before_actor.role,
            'actorType', 'approved_operator_recovery',
            'action', 'unlocked',
            'reason', 'Explicit account-owner approval for recovery from three failed sign-ins',
            'previousLockedAtUtc', to_char(expected_locked_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
            'previousFailedLoginCount', before_actor.failed_login_count,
            'expiredSessionCount', expired_session_count,
            'sessionRowsPreserved', after_session_count,
            'businessDataChanged', false
        )
    );

    RAISE NOTICE 'Recovery preview: one account unlocked, % sessions expired, % session rows preserved; default ROLLBACK follows',
        expired_session_count, after_session_count;
END;
$recovery$;

-- Keep this ROLLBACK unless explicit account-owner approval has been obtained.
ROLLBACK;
