-- An audit event is the authoritative signal for an in-app notification.
-- This keeps the two evidence streams inseparable: no user-facing endpoint
-- can create a notification independently of a persisted activity record.
CREATE OR REPLACE FUNCTION create_notification_from_audit_log()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  notification jsonb;
BEGIN
  -- Read-only trail lookups are intentionally quiet. Every state-changing,
  -- posting, void/refund/return, export, and system lifecycle event notifies.
  IF NEW.action = 'read' THEN
    RETURN NEW;
  END IF;

  notification := jsonb_build_object(
    'id', 'audit-notif-' || NEW.id::text,
    'title', initcap(replace(NEW.action::text, '_', ' ')) || ': ' || NEW.module,
    'message', NEW.activity,
    'createdAt', to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'audience', 'all',
    'readByRoles', '[]'::jsonb,
	'readByUserIds', '[]'::jsonb,
	'deepLink', '/accounting/audit-trail?event=' || NEW.id::text,
    'context', jsonb_strip_nulls(jsonb_build_object(
      'auditLogId', NEW.id,
      'companyId', NEW.company_id,
      'branchId', NEW.branch_id,
      'module', NEW.module,
      'entityName', NEW.entity_name,
      'entityId', NEW.entity_id,
      'action', NEW.action
    ))
  );

  INSERT INTO gam_page_collections (
    module_key, collection_key, payload, created_at, updated_at
  ) VALUES (
    'system-notifications', 'items', jsonb_build_array(notification), now(), now()
  )
  ON CONFLICT (module_key, collection_key) DO UPDATE
  SET payload = (
        SELECT COALESCE(jsonb_agg(notification_rows.value ORDER BY notification_rows.ordinality), '[]'::jsonb)
        FROM (
          SELECT value, ordinality
          FROM jsonb_array_elements(
            jsonb_build_array(notification) || COALESCE(gam_page_collections.payload, '[]'::jsonb)
          ) WITH ORDINALITY AS notifications(value, ordinality)
          ORDER BY ordinality
          LIMIT 500
        ) AS notification_rows
      ),
      updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_create_notification ON audit_logs;
CREATE TRIGGER audit_logs_create_notification
AFTER INSERT ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION create_notification_from_audit_log();

-- Configurable module pages persist their records through this shared table.
-- Capture their CRUD operations centrally, then the audit trigger above emits
-- the corresponding notification.  System notification storage is excluded to
-- avoid recursively auditing the notifications that this workflow creates.
CREATE OR REPLACE FUNCTION audit_page_collection_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  source_row gam_page_collections%ROWTYPE;
  actor_name text;
  actor_company_id text;
  actor_branch_id integer;
  old_summary jsonb;
  new_summary jsonb;
BEGIN
  source_row := COALESCE(NEW, OLD);
  IF source_row.module_key = 'system-notifications'
     AND source_row.collection_key = 'items' THEN
    RETURN source_row;
  END IF;

  SELECT name, company_id, branch_id
  INTO actor_name, actor_company_id, actor_branch_id
  FROM users
  WHERE id = source_row.updated_by;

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
    source_row.module_key, 'page_collection',
    source_row.module_key || ':' || source_row.collection_key,
    CASE TG_OP WHEN 'INSERT' THEN 'Created' WHEN 'UPDATE' THEN 'Updated' ELSE 'Deleted' END
      || ' ' || source_row.module_key || '/' || source_row.collection_key || ' page data',
    old_summary, new_summary, now()
  );

  RETURN source_row;
END;
$$;

DROP TRIGGER IF EXISTS gam_page_collections_audit_mutation ON gam_page_collections;
CREATE TRIGGER gam_page_collections_audit_mutation
AFTER INSERT OR UPDATE OR DELETE ON gam_page_collections
FOR EACH ROW
EXECUTE FUNCTION audit_page_collection_mutation();
