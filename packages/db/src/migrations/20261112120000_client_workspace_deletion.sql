-- Deletion removes workspace access without removing the company or its books.
-- This migration changes only schema; existing companies, staff, sessions and
-- accounting records retain their current values.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS companies_workspace_status_allowed;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_workspace_status_allowed
  CHECK (workspace_status IN ('active', 'archived', 'deleted'));

-- An older application instance must not turn Delete into Archive + Restore.
-- Repeated deletion and unrelated metadata changes remain safe and idempotent.
CREATE OR REPLACE FUNCTION public.prevent_deleted_workspace_reactivation()
RETURNS trigger
LANGUAGE plpgsql
AS $workspace_delete$
BEGIN
  IF OLD.workspace_status = 'deleted'
     AND NEW.workspace_status IS DISTINCT FROM OLD.workspace_status THEN
    RAISE EXCEPTION 'Deleted client workspaces cannot be reactivated'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.workspace_status = 'deleted' AND OLD.workspace_status <> 'deleted' THEN
    IF EXISTS (SELECT 1 FROM public.users WHERE company_id = OLD.id) THEN
      RAISE EXCEPTION 'A home company cannot be deleted as a client workspace'
        USING ERRCODE = '55000';
    END IF;
    IF EXISTS (SELECT 1 FROM public.companies WHERE managing_firm_company_id = OLD.id) THEN
      RAISE EXCEPTION 'A company with client workspaces cannot be deleted'
        USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$workspace_delete$;

DROP TRIGGER IF EXISTS companies_prevent_workspace_reactivation ON public.companies;
CREATE TRIGGER companies_prevent_workspace_reactivation
BEFORE UPDATE OF workspace_status ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.prevent_deleted_workspace_reactivation();

-- users.company_id is legacy identity metadata without a foreign key. Serialize
-- a new home assignment against the same company row locked by deletion, while
-- leaving pre-existing/missing legacy references and unrelated user edits alone.
CREATE OR REPLACE FUNCTION public.prevent_deleted_user_home_assignment()
RETURNS trigger
LANGUAGE plpgsql
AS $workspace_home$
DECLARE
  target_status text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.company_id IS NOT DISTINCT FROM OLD.company_id THEN RETURN NEW; END IF;
  END IF;
  SELECT workspace_status INTO target_status FROM public.companies
    WHERE id = NEW.company_id FOR SHARE;
  IF target_status = 'deleted' THEN
    RAISE EXCEPTION 'A deleted workspace cannot become a home company'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$workspace_home$;
DROP TRIGGER IF EXISTS users_prevent_deleted_home_assignment ON public.users;
CREATE TRIGGER users_prevent_deleted_home_assignment
BEFORE INSERT OR UPDATE OF company_id ON public.users
FOR EACH ROW EXECUTE FUNCTION public.prevent_deleted_user_home_assignment();

-- The existing self-reference FK only takes a key-share lock, which does not
-- conflict with a status update. A share lock closes the equivalent child race.
CREATE OR REPLACE FUNCTION public.prevent_deleted_workspace_parent_assignment()
RETURNS trigger
LANGUAGE plpgsql
AS $workspace_parent$
DECLARE
  target_status text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.managing_firm_company_id IS NOT DISTINCT FROM OLD.managing_firm_company_id THEN
      RETURN NEW;
    END IF;
  END IF;
  SELECT workspace_status INTO target_status FROM public.companies
    WHERE id = NEW.managing_firm_company_id FOR SHARE;
  IF target_status = 'deleted' THEN
    RAISE EXCEPTION 'A deleted workspace cannot manage a client workspace'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$workspace_parent$;
DROP TRIGGER IF EXISTS companies_prevent_deleted_parent_assignment ON public.companies;
CREATE TRIGGER companies_prevent_deleted_parent_assignment
BEFORE INSERT OR UPDATE OF managing_firm_company_id ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.prevent_deleted_workspace_parent_assignment();

COMMIT;
