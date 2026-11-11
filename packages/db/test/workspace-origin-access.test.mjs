import assert from "node:assert/strict"
import test from "node:test"

import {
	resolveCompanyWorkspaceAccess,
	resolveWorkspaceAccess,
	WorkspaceAccessError,
} from "../dist/workspace-access.js"
import { createWorkspaceDatabase, hasWorkspacePostgres } from "./workspace-fixture.mjs"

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
				["business home", "UPDATE companies SET workspace_type='business' WHERE id='firm-a'"],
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
