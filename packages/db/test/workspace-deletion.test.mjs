import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core"

import { companies } from "../dist/schema.js"
import {
	resolveCompanyWorkspaceAccess,
	resolveWorkspaceAccess,
	WorkspaceAccessError,
} from "../dist/workspace-access.js"
import {
	createWorkspaceDatabase,
	grantPlatformForTest,
	hasWorkspacePostgres,
	migration,
} from "./workspace-fixture.mjs"

const deletionMigrationName = "20261112120000_client_workspace_deletion.sql"
const deletionMigration = readFileSync(
	new URL(`../src/migrations/${deletionMigrationName}`, import.meta.url),
	"utf8"
)
const owner = {
	userId: "owner",
	sessionId: "owner-a",
	homeCompanyId: "firm-a",
	homeRole: "super_administrator",
	homeIsAdmin: true,
}
const denied = error =>
	error instanceof WorkspaceAccessError && error.code === "WORKSPACE_ACCESS_DENIED"

test("deleted is a supported workspace state and the explicit migration runner installs its guard", () => {
	const constraint = getTableConfig(companies).checks.find(
		check => check.name === "companies_workspace_status_allowed"
	)
	assert.ok(constraint)
	assert.match(
		new PgDialect().sqlToQuery(constraint.value).sql,
		/IN \('active', 'archived', 'deleted'\)/
	)
	assert.ok(
		readFileSync(new URL("../src/apply-custom-migrations.ts", import.meta.url), "utf8").includes(
			`"${deletionMigrationName}"`
		)
	)
})

test(
	"workspace deletion migration preserves records and denies access to deleted clients",
	{ skip: !hasWorkspacePostgres },
	async t => {
		grantPlatformForTest(t, "owner,staff,viewer,other-owner,unassigned")
		const fixture = await createWorkspaceDatabase()
		const { postgres, db } = fixture
		async function snapshot() {
			const tables = [
				"companies",
				"users",
				"sessions",
				"company_workspace_memberships",
				"audit_logs",
				"synthetic_accounting_records",
			]
			return Object.fromEntries(
				await Promise.all(
					tables.map(async table => [
						table,
						(
							await postgres.query(
								`SELECT to_jsonb(record) AS row FROM ${table} record ORDER BY to_jsonb(record)::text`
							)
						).rows,
					])
				)
			)
		}
		try {
			await fixture.seedClients()
			await postgres.exec(`
				CREATE TABLE synthetic_accounting_records(
					id integer PRIMARY KEY,
					company_id text REFERENCES companies(id) ON DELETE CASCADE,
					amount numeric NOT NULL,
					payload jsonb NOT NULL
				);
				INSERT INTO synthetic_accounting_records VALUES
					(1,'client-a',123.45,'{"invoice":"preserve-me"}'),
					(2,'client-b',987.65,'{"journal":"preserve-me-too"}');
				UPDATE companies SET workspace_status='archived' WHERE id='client-b';
				INSERT INTO companies(id,legal_name,created_by_id)
					VALUES('legacy-client','Synthetic legacy client','staff');
				INSERT INTO company_workspace_memberships(company_id,user_id,role,granted_by_user_id)
					VALUES('legacy-client','staff','administrator','staff');
				INSERT INTO audit_logs(company_id,user_id,action,module,entity_name,entity_id,activity,new_values)
					VALUES('legacy-client','staff','create','client-workspaces','Client workspace','legacy-client',
					'Created a separate client workspace','{"homeCompanyId":"firm-a","managingFirmCompanyId":null}');
			`)

			await t.test(
				"applying twice leaves all existing company and accounting values unchanged",
				async () => {
					const before = await snapshot()
					await postgres.exec(deletionMigration)
					await postgres.exec(deletionMigration)
					assert.deepEqual(await snapshot(), before)
				}
			)

			await t.test(
				"home companies and companies that manage clients cannot be deleted",
				async () => {
					await assert.rejects(
						postgres.exec("UPDATE companies SET workspace_status='deleted' WHERE id='firm-a'"),
						error => error.code === "55000" && /home company/.test(error.message)
					)
					await postgres.exec(`
					INSERT INTO companies(id,legal_name) VALUES('parent-with-child','Synthetic parent');
					INSERT INTO companies(id,legal_name,managing_firm_company_id)
						VALUES('nested-child','Synthetic nested client','parent-with-child');
				`)
					await assert.rejects(
						postgres.exec(
							"UPDATE companies SET workspace_status='deleted' WHERE id='parent-with-child'"
						),
						error => error.code === "55000" && /with client workspaces/.test(error.message)
					)
				}
			)

			await t.test(
				"soft deletion changes availability without cascading records or altering grants",
				async () => {
					const before = await snapshot()
					await postgres.exec("UPDATE companies SET workspace_status='deleted' WHERE id='client-a'")
					const after = await snapshot()
					for (const table of Object.keys(before).filter(table => table !== "companies"))
						assert.deepEqual(after[table], before[table], table)
					assert.equal(after.companies.length, before.companies.length)
					assert.deepEqual(
						after.companies.map(({ row }) => ({
							row: {
								...row,
								workspace_status: row.id === "client-a" ? "active" : row.workspace_status,
							},
						})),
						before.companies
					)
				}
			)

			await t.test(
				"deleted canonical clients reject direct selection and existing session selection",
				async () => {
					await assert.rejects(
						resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "client-a" }),
						denied
					)
					await postgres.exec("UPDATE sessions SET active_company_id='client-a' WHERE id='owner-a'")
					await assert.rejects(resolveWorkspaceAccess(db, owner), denied)
					await postgres.exec("UPDATE sessions SET active_company_id=NULL WHERE id='owner-a'")
					assert.equal((await resolveWorkspaceAccess(db, owner)).companyId, "firm-a")
				}
			)

			await t.test(
				"deleted proven-origin clients reject home admins and the original creator",
				async () => {
					assert.equal(
						(await resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "legacy-client" }))
							.companyId,
						"legacy-client"
					)
					await postgres.exec(
						"UPDATE companies SET workspace_status='deleted' WHERE id='legacy-client'"
					)
					await assert.rejects(
						resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "legacy-client" }),
						denied
					)
					await assert.rejects(
						resolveCompanyWorkspaceAccess(db, {
							...owner,
							userId: "staff",
							sessionId: "staff-a",
							homeRole: "accountant",
							homeIsAdmin: false,
							companyId: "legacy-client",
						}),
						denied
					)
				}
			)

			await t.test("old restore writes cannot revive a deleted client", async () => {
				for (const status of ["active", "archived"]) {
					await assert.rejects(
						postgres.query("UPDATE companies SET workspace_status=$1 WHERE id='client-a'", [
							status,
						]),
						error => error.code === "55000" && /cannot be reactivated/.test(error.message)
					)
				}
				assert.equal(
					(await postgres.query("SELECT workspace_status FROM companies WHERE id='client-a'"))
						.rows[0].workspace_status,
					"deleted"
				)
				await postgres.exec("UPDATE companies SET workspace_status='deleted' WHERE id='client-a'")
				await postgres.exec(
					"UPDATE companies SET legal_name='Retained deleted client' WHERE id='client-a'"
				)
			})

			await t.test(
				"deleted workspaces cannot receive new home users or child clients",
				async () => {
					await assert.rejects(
						postgres.exec("UPDATE users SET company_id='client-a' WHERE id='staff'"),
						error => error.code === "55000" && /home company/.test(error.message)
					)
					await assert.rejects(
						postgres.exec(`INSERT INTO users(id,company_id,role,"isAdmin")
						VALUES('new-home-user','client-a','accountant',false)`),
						error => error.code === "55000"
					)
					await assert.rejects(
						postgres.exec(
							"UPDATE companies SET managing_firm_company_id='client-a' WHERE id='client-b'"
						),
						error => error.code === "55000" && /manage a client workspace/.test(error.message)
					)
					await assert.rejects(
						postgres.exec(`INSERT INTO companies(id,legal_name,managing_firm_company_id)
						VALUES('deleted-child','Invalid child','client-a')`),
						error => error.code === "55000"
					)
					await postgres.exec(`INSERT INTO users(id,company_id,role,"isAdmin")
					VALUES('legacy-home-reference','missing-legacy-company','accountant',false)`)
					await postgres.exec(
						"UPDATE users SET company_id=company_id,name='Retained legacy identity' WHERE id='legacy-home-reference'"
					)
					assert.equal(
						(await postgres.query("SELECT company_id FROM users WHERE id='staff'")).rows[0]
							.company_id,
						"firm-a"
					)
				}
			)

			await t.test(
				"archive restoration still works and migration reruns keep deletion protection",
				async () => {
					await postgres.exec("UPDATE companies SET workspace_status='active' WHERE id='client-b'")
					assert.equal(
						(await resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "client-b" }))
							.companyId,
						"client-b"
					)
					const before = await snapshot()
					await postgres.exec(migration)
					await postgres.exec(deletionMigration)
					assert.deepEqual(await snapshot(), before)
					await assert.rejects(
						postgres.query("UPDATE companies SET workspace_status='active' WHERE id='client-a'"),
						error => error.code === "55000"
					)
				}
			)
		} finally {
			await fixture.close()
		}
	}
)
