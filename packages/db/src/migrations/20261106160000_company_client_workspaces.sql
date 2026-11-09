-- Additive workspace selection only. Existing home-company assignments, roles,
-- financial records and sessions retain their current meaning.
BEGIN;

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS managing_firm_company_id text;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS workspace_type text NOT NULL DEFAULT 'business';
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS workspace_status text NOT NULL DEFAULT 'active';
ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS active_company_id text;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.companies'::regclass AND conname = 'companies_managing_firm_company_id_companies_id_fk') THEN
    ALTER TABLE public.companies ADD CONSTRAINT companies_managing_firm_company_id_companies_id_fk
      FOREIGN KEY (managing_firm_company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.sessions'::regclass AND conname = 'sessions_active_company_id_companies_id_fk') THEN
    ALTER TABLE public.sessions ADD CONSTRAINT sessions_active_company_id_companies_id_fk
      FOREIGN KEY (active_company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.companies'::regclass AND conname = 'companies_workspace_type_allowed') THEN
    ALTER TABLE public.companies ADD CONSTRAINT companies_workspace_type_allowed
      CHECK (workspace_type IN ('business', 'accounting_firm'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.companies'::regclass AND conname = 'companies_workspace_status_allowed') THEN
    ALTER TABLE public.companies ADD CONSTRAINT companies_workspace_status_allowed
      CHECK (workspace_status IN ('active', 'archived'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.companies'::regclass AND conname = 'companies_managing_firm_not_self') THEN
    ALTER TABLE public.companies ADD CONSTRAINT companies_managing_firm_not_self
      CHECK (managing_firm_company_id IS NULL OR managing_firm_company_id <> id);
  END IF;
END;
$constraints$;

CREATE INDEX IF NOT EXISTS companies_managing_firm_idx ON public.companies(managing_firm_company_id);

CREATE TABLE IF NOT EXISTS public.company_workspace_memberships (
  company_id text NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL,
  granted_by_user_id text REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT company_workspace_memberships_pk PRIMARY KEY (company_id, user_id),
  CONSTRAINT company_workspace_memberships_role_allowed CHECK (role IN ('administrator', 'accountant', 'viewer'))
);
CREATE INDEX IF NOT EXISTS company_workspace_memberships_user_idx ON public.company_workspace_memberships(user_id);
ALTER TABLE public.company_workspace_memberships ENABLE ROW LEVEL SECURITY;

-- No firm inference or automatic client grants. Null session selection preserves
-- legacy home access; client membership is created by an explicit authorized action.

-- Accounting page collections carry their company in collection_key. The actor's
-- home firm is identity metadata, not evidence that the firm owns client books.
CREATE OR REPLACE FUNCTION public.audit_page_collection_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $audit$
DECLARE
  source_row gam_page_collections%ROWTYPE;
  actor_name text;
  actor_company_id text;
  actor_branch_id integer;
  old_summary jsonb;
  new_summary jsonb;
BEGIN
  source_row := COALESCE(NEW, OLD);
  IF source_row.module_key = 'system-notifications' AND source_row.collection_key = 'items' THEN
    RETURN source_row;
  END IF;
  SELECT name, company_id, branch_id INTO actor_name, actor_company_id, actor_branch_id
    FROM users WHERE id = source_row.updated_by;
  IF source_row.module_key LIKE 'accounting:%' THEN
    IF actor_company_id IS DISTINCT FROM source_row.collection_key THEN
      actor_branch_id := NULL;
    END IF;
    SELECT id INTO actor_company_id FROM companies WHERE id = source_row.collection_key;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    old_summary := jsonb_build_object(
      'collectionKey', OLD.collection_key,
      'recordCount', CASE WHEN jsonb_typeof(OLD.payload) = 'array' THEN jsonb_array_length(OLD.payload) ELSE NULL END,
      'payloadType', COALESCE(jsonb_typeof(OLD.payload), 'null')
    );
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    new_summary := jsonb_build_object(
      'collectionKey', NEW.collection_key,
      'recordCount', CASE WHEN jsonb_typeof(NEW.payload) = 'array' THEN jsonb_array_length(NEW.payload) ELSE NULL END,
      'payloadType', COALESCE(jsonb_typeof(NEW.payload), 'null')
    );
  END IF;
  INSERT INTO audit_logs (
    company_id, branch_id, user_id, user_name, action, module, entity_name,
    entity_id, activity, old_values, new_values, created_at
  ) VALUES (
    actor_company_id, actor_branch_id, source_row.updated_by, actor_name,
    CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'update' ELSE 'delete' END::audit_action,
    source_row.module_key, 'page_collection', source_row.module_key || ':' || source_row.collection_key,
    CASE TG_OP WHEN 'INSERT' THEN 'Created' WHEN 'UPDATE' THEN 'Updated' ELSE 'Deleted' END
      || ' ' || source_row.module_key || '/' || source_row.collection_key || ' page data',
    old_summary, new_summary, now()
  );
  RETURN source_row;
END;
$audit$;
COMMIT;
