import { sql } from "drizzle-orm"

import { createDBClient } from "./client.js"

const db = createDBClient()

// Drizzle's schema push does not represent PostgreSQL triggers. Keep the
// append-only audit control idempotent so `db:push` and `db:fresh` both leave
// accreditation evidence protected.
await db.execute(sql`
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
`)

console.log("✓ Audit log append-only integrity control applied.")
