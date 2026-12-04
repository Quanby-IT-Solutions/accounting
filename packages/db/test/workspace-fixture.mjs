import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { PgDialect } from "drizzle-orm/pg-core"

export const migration = readFileSync(
	new URL("../src/migrations/20261106160000_company_client_workspaces.sql", import.meta.url),
	"utf8"
)
export const hasWorkspacePostgres = Boolean(process.env.WORKSPACE_TEST_PGLITE_MODULE)

export async function createWorkspaceDatabase() {
	const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
	const postgres = new PGlite()
	await postgres.exec(`
		CREATE TYPE user_role AS ENUM ('super_administrator','accountant');
		CREATE TYPE audit_action AS ENUM ('create','update','delete');
		CREATE TABLE users(id text PRIMARY KEY, company_id text, role user_role NOT NULL,
			"isAdmin" boolean NOT NULL, name text, branch_id integer, is_suspended boolean NOT NULL DEFAULT false, locked_at timestamp);
			CREATE TABLE companies(id text PRIMARY KEY, legal_name text NOT NULL,
				created_by_id text REFERENCES users(id) ON DELETE SET NULL);
		CREATE TABLE sessions(id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), expires_at timestamp NOT NULL);
		CREATE TABLE gam_page_collections(module_key text, collection_key text, payload jsonb, updated_by text);
		CREATE TABLE audit_logs(id serial PRIMARY KEY, company_id text, branch_id integer, user_id text, user_name text,
			action audit_action, module text, entity_name text, entity_id text, activity text, old_values jsonb, new_values jsonb, created_at timestamp);
			INSERT INTO companies(id,legal_name) VALUES ('firm-a','Existing firm books'), ('client-a','Existing client A'),
			('client-b','Existing client B'), ('firm-b','Other firm'), ('foreign-client','Other client'), ('standalone','Existing standalone business');
		INSERT INTO users(id,company_id,role,"isAdmin",name,branch_id) VALUES
			('owner','firm-a','super_administrator',true,'Synthetic Owner',7),
			('staff','firm-a','accountant',false,'Synthetic Accountant',7),
			('viewer','firm-a','accountant',false,'Synthetic Viewer',7),
			('standalone-user','standalone','accountant',false,'Synthetic Business User',null),
			('unassigned',null,'super_administrator',true,'Synthetic New User',null);
		INSERT INTO sessions(id,user_id,expires_at) VALUES
			('owner-a','owner',now()+interval '1 hour'),('owner-b','owner',now()+interval '1 hour'),
			('staff-a','staff',now()+interval '1 hour'),('viewer-a','viewer',now()+interval '1 hour'),
			('standalone-session','standalone-user',now()+interval '1 hour'),('unassigned-session','unassigned',now()+interval '1 hour');
	`)
	await postgres.exec(migration)
	const dialect = new PgDialect()
	return {
		postgres,
		db: {
			execute: statement => {
				const query = dialect.sqlToQuery(statement)
				return postgres.query(query.sql, query.params)
			},
		},
		async seedClients() {
			await postgres.exec(`
				UPDATE companies SET workspace_type='accounting_firm' WHERE id IN ('firm-a','firm-b');
				UPDATE companies SET managing_firm_company_id='firm-a' WHERE id IN ('client-a','client-b');
				UPDATE companies SET managing_firm_company_id='firm-b' WHERE id='foreign-client';
				INSERT INTO company_workspace_memberships(company_id,user_id,role,granted_by_user_id) VALUES
					('client-a','owner','administrator','owner'), ('client-b','owner','accountant','owner'),
					('client-a','staff','accountant','owner'), ('client-a','viewer','viewer','owner');
			`)
		},
		close: () => postgres.close(),
	}
}

export function grantPlatformForTest(t, ids) {
	const previous = process.env.PLATFORM_ADMIN_USER_IDS
	process.env.PLATFORM_ADMIN_USER_IDS = ids
	t.after(() => {
		if (previous === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
		else process.env.PLATFORM_ADMIN_USER_IDS = previous
	})
}
