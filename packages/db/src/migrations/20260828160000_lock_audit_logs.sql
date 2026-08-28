-- Audit evidence is append-only. Application roles may insert events, but no
-- normal operation may alter or erase an existing record.
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % operations are not permitted', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_prevent_mutation ON audit_logs;
CREATE TRIGGER audit_logs_prevent_mutation
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_log_mutation();

CREATE INDEX IF NOT EXISTS audit_company_branch_created_idx
  ON audit_logs (company_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_company_terminal_created_idx
  ON audit_logs (company_id, terminal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_company_module_action_created_idx
  ON audit_logs (company_id, module, action, created_at DESC);
