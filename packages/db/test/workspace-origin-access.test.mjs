import assert from "node:assert/strict"
import test from "node:test"
import { sql } from "drizzle-orm"

import {
	firmOriginClientCondition,
	resolveCompanyWorkspaceAccess,
	resolveWorkspaceAccess,
	WorkspaceAccessError,
} from "../dist/workspace-access.js"
import {
	createWorkspaceDatabase,
	grantPlatformForTest,
	hasWorkspacePostgres,
} from "./workspace-fixture.mjs"

const clientId = "staff-origin-client"
const owner = {
	userId: "owner",
	sessionId: "owner-a",
	homeCompanyId: "firm-a",
	homeRole: "super_administrator",
	homeIsAdmin: true,
}
const staff = {
	userId: "staff",
	sessionId: "staff-a",
	homeCompanyId: "firm-a",
	homeRole: "accountant",
	homeIsAdmin: false,
}
const denied = error =>
	error instanceof WorkspaceAccessError &&
	error.code === "WORKSPACE_ACCESS_DENIED" &&
	error.statusCode === 403

test(
	"firm-origin client access requires exact durable creation proof and never changes ownership",
	{ skip: !hasWorkspacePostgres },
	async t => {
		grantPlatformForTest(t, "owner,staff,viewer,other-owner,unassigned")
		const fixture = await createWorkspaceDatabase()
		const { postgres, db } = fixture
		const direct = input =>
			resolveCompanyWorkspaceAccess(db, { ...owner, companyId: clientId, ...input })
		async function isolated(name, work) {
			await t.test(name, async () => {
				await postgres.exec("BEGIN")
				try {
					await work()
				} finally {
					await postgres.exec("ROLLBACK")
				}
			})
		}
		try {
			await fixture.seedClients()
			await postgres.exec(`
			INSERT INTO companies(id,legal_name,created_by_id) VALUES ('${clientId}','Synthetic staff-origin client','staff');
			INSERT INTO company_workspace_memberships(company_id,user_id,role,granted_by_user_id) VALUES ('${clientId}','staff','administrator','staff');
			INSERT INTO audit_logs(company_id,user_id,action,module,entity_name,entity_id,activity,new_values)
			VALUES ('${clientId}','staff','create','client-workspaces','Client workspace','${clientId}','Created a separate client workspace',
			 '{"homeCompanyId":"firm-a","managingFirmCompanyId":null}');
			INSERT INTO users(id,company_id,role,"isAdmin",name) VALUES ('other-owner','firm-b','super_administrator',true,'Synthetic other firm owner');
			INSERT INTO sessions(id,user_id,expires_at) VALUES ('other-session','other-owner',now()+interval '1 hour');
		`)
			await isolated(
				"home administrator enters a proven legacy client without assignments, reparenting or grants",
				async () => {
					const before = await postgres.query(
						"SELECT id,managing_firm_company_id,created_by_id,workspace_type FROM companies ORDER BY id"
					)
					const memberships = await postgres.query(
						"SELECT * FROM company_workspace_memberships ORDER BY company_id,user_id"
					)
					assert.equal(
						(
							await postgres.query(
								"SELECT 1 FROM company_workspace_memberships WHERE company_id=$1 AND user_id='owner'",
								[clientId]
							)
						).rows.length,
						0
					)
					assert.deepEqual(await direct(), {
						companyId: clientId,
						homeCompanyId: "firm-a",
						role: "super_administrator",
						isAdmin: true,
						isClientWorkspace: true,
						workspaceRole: "administrator",
						isFirmAdmin: true,
						isReadOnlyWorkspace: false,
					})
					await postgres.query("UPDATE sessions SET active_company_id=$1 WHERE id='owner-a'", [
						clientId,
					])
					assert.equal((await resolveWorkspaceAccess(db, owner)).companyId, clientId)
					assert.deepEqual(
						(
							await postgres.query(
								"SELECT id,managing_firm_company_id,created_by_id,workspace_type FROM companies ORDER BY id"
							)
						).rows,
						before.rows
					)
					assert.deepEqual(
						(
							await postgres.query(
								"SELECT * FROM company_workspace_memberships ORDER BY company_id,user_id"
							)
						).rows,
						memberships.rows
					)
				}
			)
			await isolated(
				"canonical managed clients retain assignment-free admin access without any legacy audit",
				async () => {
					await postgres.query(
						"UPDATE companies SET managing_firm_company_id='firm-a' WHERE id=$1",
						[clientId]
					)
					await postgres.exec("DELETE FROM audit_logs")
					assert.equal((await direct()).workspaceRole, "administrator")
				}
			)
			await isolated(
				"later creator affiliation never changes the recorded origin firm",
				async () => {
					await postgres.exec("UPDATE users SET company_id='firm-b' WHERE id='staff'")
					assert.equal((await direct()).companyId, clientId)
					await assert.rejects(
						direct({ userId: "other-owner", sessionId: "other-session", homeCompanyId: "firm-b" }),
						denied
					)
					assert.equal(
						(
							await resolveCompanyWorkspaceAccess(db, {
								...staff,
								homeCompanyId: "firm-b",
								companyId: clientId,
							})
						).companyId,
						clientId
					)
				}
			)
			for (const [name, sql] of [
				["missing audit", "DELETE FROM audit_logs"],
				["wrong audit company", "UPDATE audit_logs SET company_id='firm-a'"],
				["wrong entity identity", "UPDATE audit_logs SET entity_id='other-client'"],
				["wrong audit creator", "UPDATE audit_logs SET user_id='owner'"],
				[
					"wrong company creator",
					`UPDATE companies SET created_by_id='owner' WHERE id='${clientId}'`,
				],
				[
					"missing company creator",
					`UPDATE companies SET created_by_id=NULL WHERE id='${clientId}'`,
				],
				["wrong action", "UPDATE audit_logs SET action='update'"],
				["wrong module", "UPDATE audit_logs SET module='company-profile'"],
				["wrong entity kind", "UPDATE audit_logs SET entity_name='Company'"],
				["wrong creation activity", "UPDATE audit_logs SET activity='Unrelated company creation'"],
				[
					"different recorded firm",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":"firm-b","managingFirmCompanyId":null}'`,
				],
				[
					"no-home origin",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":null,"managingFirmCompanyId":null}'`,
				],
				[
					"missing original parent key",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":"firm-a"}'`,
				],
				[
					"string-null original parent",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":"firm-a","managingFirmCompanyId":"null"}'`,
				],
				[
					"non-null original parent",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":"firm-a","managingFirmCompanyId":"firm-a"}'`,
				],
				[
					"missing original home key",
					`UPDATE audit_logs SET new_values='{"managingFirmCompanyId":null}'`,
				],
				["null creation metadata", "UPDATE audit_logs SET new_values=NULL"],
			]) {
				await isolated(`${name} cannot grant legacy-origin access`, async () => {
					await postgres.exec(sql)
					await assert.rejects(direct(), denied)
					await postgres.query("UPDATE sessions SET active_company_id=$1 WHERE id='owner-a'", [
						clientId,
					])
					await assert.rejects(resolveWorkspaceAccess(db, owner), denied)
				})
			}
			for (const [name, sql] of [
				[
					"reparented to a foreign firm",
					`UPDATE companies SET managing_firm_company_id='firm-b' WHERE id='${clientId}'`,
				],
				[
					"archived target",
					`UPDATE companies SET workspace_status='archived' WHERE id='${clientId}'`,
				],
				[
					"non-business target",
					`UPDATE companies SET workspace_type='accounting_firm' WHERE id='${clientId}'`,
				],
				["archived home", "UPDATE companies SET workspace_status='archived' WHERE id='firm-a'"],
				[
					"parented home",
					"UPDATE companies SET managing_firm_company_id='firm-b' WHERE id='firm-a'",
				],
			]) {
				await isolated(`${name} cannot use the legacy-origin exception`, async () => {
					await postgres.exec(sql)
					await assert.rejects(direct(), denied)
				})
			}
			await isolated(
				"the default super-administrator role never substitutes for home admin authority",
				async () => {
					await postgres.exec(`UPDATE users SET role='super_administrator',"isAdmin"=false WHERE id='viewer';
			 INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES ('${clientId}','viewer','administrator')`)
					const viewer = {
						userId: "viewer",
						sessionId: "viewer-a",
						homeRole: "super_administrator",
						homeIsAdmin: false,
					}
					await assert.rejects(direct(viewer), denied)
					await postgres.query(
						"DELETE FROM company_workspace_memberships WHERE company_id=$1 AND user_id='viewer'",
						[clientId]
					)
					await assert.rejects(direct(viewer), denied)
				}
			)
			await isolated(
				"independent creator access requires a live grant while firm admin origin access does not",
				async () => {
					assert.equal(
						(await resolveCompanyWorkspaceAccess(db, { ...staff, companyId: clientId }))
							.workspaceRole,
						"administrator"
					)
					await postgres.query("DELETE FROM company_workspace_memberships WHERE company_id=$1", [
						clientId,
					])
					await assert.rejects(
						resolveCompanyWorkspaceAccess(db, { ...staff, companyId: clientId }),
						denied
					)
					assert.equal((await direct()).workspaceRole, "administrator")
				}
			)
			await isolated(
				"no-home or unrelated firm administrators cannot adopt the client",
				async () => {
					await assert.rejects(
						direct({ userId: "other-owner", sessionId: "other-session", homeCompanyId: "firm-b" }),
						denied
					)
					await assert.rejects(
						direct({ userId: "unassigned", sessionId: "unassigned-session", homeCompanyId: null }),
						denied
					)
				}
			)
			await isolated(
				"fresh revoked home authority rejects cached and updated session inputs",
				async () => {
					await postgres.exec("UPDATE users SET \"isAdmin\"=false WHERE id='owner'")
					await assert.rejects(direct(), denied)
					await assert.rejects(direct({ homeIsAdmin: false }), denied)
				}
			)
		} finally {
			await fixture.close()
		}
	}
)

test(
	"root business company administrators can discover exact company-origin clients without converting the company during reads",
	{ skip: !hasWorkspacePostgres },
	async t => {
		grantPlatformForTest(t, "owner,staff,viewer,other-owner,unassigned")
		const fixture = await createWorkspaceDatabase()
		const { postgres, db } = fixture
		const ids = Array.from(
			{ length: 23 },
			(_, index) => `business-origin-${String(index + 1).padStart(2, "0")}`
		)
		const direct = (companyId = ids[0], authority = owner) =>
			resolveCompanyWorkspaceAccess(db, { ...authority, companyId })
		async function isolated(name, work) {
			await t.test(name, async () => {
				await postgres.exec("BEGIN")
				try {
					await work()
				} finally {
					await postgres.exec("ROLLBACK")
				}
			})
		}
		async function snapshot() {
			const result = {}
			for (const [table, order] of [
				["companies", "id"],
				["users", "id"],
				["company_workspace_memberships", "company_id,user_id"],
				["sessions", "id"],
				["audit_logs", "id"],
			]) {
				result[table] = (await postgres.query(`SELECT * FROM ${table} ORDER BY ${order}`)).rows
			}
			return result
		}
		try {
			await fixture.seedClients()
			await postgres.exec("UPDATE companies SET workspace_type='business' WHERE id='firm-a'")
			for (const [index, id] of ids.entries()) {
				const creator = index % 2 === 0 ? "staff" : "viewer"
				await postgres.query(
					"INSERT INTO companies(id,legal_name,created_by_id) VALUES($1,$2,$3)",
					[id, `Synthetic company-origin client ${index + 1}`, creator]
				)
				await postgres.query(
					"INSERT INTO company_workspace_memberships(company_id,user_id,role,granted_by_user_id) VALUES($1,$2,'administrator',$2)",
					[id, creator]
				)
				await postgres.query(
					"INSERT INTO audit_logs(company_id,user_id,action,module,entity_name,entity_id,activity,new_values) VALUES($1,$2,'create','client-workspaces','Client workspace',$1,'Created a separate client workspace',$3::jsonb)",
					[id, creator, JSON.stringify({ homeCompanyId: "firm-a", managingFirmCompanyId: null })]
				)
			}
			await postgres.exec(
				"INSERT INTO users(id,company_id,role,\"isAdmin\",name) VALUES('other-owner','firm-b','super_administrator',true,'Synthetic other admin'); INSERT INTO sessions(id,user_id,expires_at) VALUES('other-session','other-owner',now()+interval '1 hour')"
			)

			await isolated(
				"all 23 valid legacy clients are discoverable and enterable without assignments or GET writes",
				async () => {
					const before = await snapshot()
					const condition = firmOriginClientCondition(
						{
							id: sql`target.id`,
							createdById: sql`target.created_by_id`,
							managingFirmCompanyId: sql`target.managing_firm_company_id`,
							workspaceType: sql`target.workspace_type`,
						},
						"firm-a"
					)
					const discovered = await db.execute(
						sql`SELECT target.id FROM companies target WHERE ${condition} ORDER BY target.id`
					)
					assert.deepEqual(
						discovered.rows.map(row => row.id),
						ids
					)
					for (const id of ids) {
						const access = await direct(id)
						assert.equal(access.companyId, id)
						assert.equal(access.homeCompanyId, "firm-a")
						assert.equal(access.isAdmin, true)
						assert.equal(access.workspaceRole, "administrator")
					}
					assert.deepEqual(await snapshot(), before)
				}
			)

			await isolated(
				"stored active legacy-client selection is a read and keeps home business type intact",
				async () => {
					await postgres.query("UPDATE sessions SET active_company_id=$1 WHERE id='owner-a'", [
						ids[0],
					])
					const before = await snapshot()
					assert.equal((await resolveWorkspaceAccess(db, owner)).companyId, ids[0])
					assert.deepEqual(await snapshot(), before)
					assert.equal(
						(await postgres.query("SELECT workspace_type FROM companies WHERE id='firm-a'")).rows[0]
							.workspace_type,
						"business"
					)
				}
			)

			await isolated(
				"root business canonical-parent clients are allowed without an origin audit, foreign parents are denied",
				async () => {
					await postgres.exec("DELETE FROM audit_logs")
					assert.equal((await direct("client-a")).companyId, "client-a")
					await assert.rejects(direct("foreign-client"), denied)
					await assert.rejects(direct(ids[0]), denied)
				}
			)

			await isolated(
				"accountants retain their own granted standalone client but cannot enter siblings",
				async () => {
					assert.equal((await direct(ids[0], staff)).workspaceRole, "administrator")
					await assert.rejects(direct(ids[1], staff), denied)
					for (const role of ["viewer", "accountant", "administrator"]) {
						await postgres.query(
							"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES($1,'staff',$2) ON CONFLICT(company_id,user_id) DO UPDATE SET role=EXCLUDED.role",
							[ids[1], role]
						)
						await assert.rejects(direct(ids[1], staff), denied)
					}
				}
			)
			await isolated(
				"a business-root accountant automatically uses only its sole canonical assignment and a nested home cannot auto-select children",
				async () => {
					assert.equal(
						(await postgres.query("SELECT active_company_id FROM sessions WHERE id='staff-a'"))
							.rows[0].active_company_id,
						null
					)
					assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "client-a")
					assert.equal(
						(await postgres.query("SELECT active_company_id FROM sessions WHERE id='staff-a'"))
							.rows[0].active_company_id,
						null,
						"automatic selection is read-only"
					)
					await assert.rejects(direct("client-b", staff), denied)
					await postgres.exec(
						"UPDATE companies SET managing_firm_company_id='firm-b' WHERE id='firm-a'"
					)
					await assert.rejects(direct("client-a", staff), denied)
					const home = await resolveWorkspaceAccess(db, staff)
					assert.equal(home.companyId, "firm-a")
					assert.equal(home.isClientWorkspace, false)
					assert.equal(
						(await postgres.query("SELECT active_company_id FROM sessions WHERE id='staff-a'"))
							.rows[0].active_company_id,
						null
					)
				}
			)

			await isolated(
				"a raw legacy super-administrator label with false home admin flag grants no sibling access",
				async () => {
					await postgres.exec("UPDATE users SET \"isAdmin\"=false WHERE id='owner'")
					await assert.rejects(direct(ids[0], { ...owner, homeIsAdmin: false }), denied)
					await assert.rejects(direct(ids[0], owner), denied)
				}
			)

			for (const [name, statement] of [
				["no audit", "DELETE FROM audit_logs"],
				[
					"foreign recorded home",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":"firm-b","managingFirmCompanyId":null}'`,
				],
				[
					"no-home origin",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":null,"managingFirmCompanyId":null}'`,
				],
				[
					"missing explicit parent proof",
					`UPDATE audit_logs SET new_values='{"homeCompanyId":"firm-a"}'`,
				],
				["forged creator", "UPDATE audit_logs SET user_id='owner'"],
				["archived home", "UPDATE companies SET workspace_status='archived' WHERE id='firm-a'"],
				[
					"parented home",
					"UPDATE companies SET managing_firm_company_id='firm-b' WHERE id='firm-a'",
				],
				[
					"foreign target parent",
					`UPDATE companies SET managing_firm_company_id='firm-b' WHERE id='${ids[0]}'`,
				],
				[
					"archived target",
					`UPDATE companies SET workspace_status='archived' WHERE id='${ids[0]}'`,
				],
			]) {
				await isolated(`business home ${name} cannot bypass the company boundary`, async () => {
					await postgres.exec(statement)
					await assert.rejects(direct(), denied)
				})
			}

			await isolated(
				"current creator affiliation and unrelated/no-home admin identity cannot claim these clients",
				async () => {
					await postgres.exec("UPDATE users SET company_id='firm-b' WHERE id='staff'")
					assert.equal((await direct()).companyId, ids[0])
					await assert.rejects(
						direct(ids[0], {
							userId: "other-owner",
							sessionId: "other-session",
							homeCompanyId: "firm-b",
							homeRole: "super_administrator",
							homeIsAdmin: true,
						}),
						denied
					)
					await assert.rejects(
						direct(ids[0], {
							userId: "unassigned",
							sessionId: "unassigned-session",
							homeCompanyId: null,
							homeRole: "super_administrator",
							homeIsAdmin: true,
						}),
						denied
					)
				}
			)
		} finally {
			await fixture.close()
		}
	}
)
