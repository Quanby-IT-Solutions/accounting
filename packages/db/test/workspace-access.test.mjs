import assert from "node:assert/strict"
import test from "node:test"
import { getTableColumns } from "drizzle-orm"
import { getTableConfig } from "drizzle-orm/pg-core"

import { companies, companyWorkspaceMemberships, sessions } from "../dist/schema.js"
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

const owner = {
	userId: "owner",
	sessionId: "owner-a",
	homeCompanyId: "firm-a",
	homeRole: "super_administrator",
	homeIsAdmin: true,
}
const denied = error =>
	error instanceof WorkspaceAccessError &&
	error.code === "WORKSPACE_ACCESS_DENIED" &&
	error.statusCode === 403
const unauthenticated = error =>
	error instanceof WorkspaceAccessError &&
	error.code === "SESSION_UNAVAILABLE" &&
	error.statusCode === 401

test(
	"accountants automatically use exactly one active assigned client and admins can enter only their own firm's clients",
	{ skip: !hasWorkspacePostgres },
	async t => {
		grantPlatformForTest(t, "staff")
		const fixture = await createWorkspaceDatabase()
		const { postgres, db } = fixture
		const staff = {
			userId: "staff",
			sessionId: "staff-a",
			homeCompanyId: "firm-a",
			homeRole: "accountant",
			homeIsAdmin: false,
		}
		try {
			await fixture.seedClients()
			assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "client-a")
			assert.equal(
				(await postgres.query("SELECT active_company_id FROM sessions WHERE id='staff-a'")).rows[0]
					.active_company_id,
				null
			)
			await postgres.exec("UPDATE sessions SET active_company_id='client-b' WHERE id='staff-a'")
			assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "client-a")
			await postgres.exec(
				"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('client-b','staff','accountant')"
			)
			assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "client-b")
			await postgres.exec("UPDATE sessions SET active_company_id=NULL WHERE id='staff-a'")
			assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "firm-a")
			await postgres.exec("UPDATE companies SET workspace_status='archived' WHERE id='client-b'")
			assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "client-a")
			await postgres.exec("DELETE FROM company_workspace_memberships WHERE user_id='staff'")
			assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "firm-a")
			await postgres.exec("UPDATE sessions SET active_company_id='client-a' WHERE id='staff-a'")
			await assert.rejects(resolveWorkspaceAccess(db, staff), denied)
			await postgres.exec(
				"UPDATE companies SET workspace_status='active' WHERE id='client-b'; DELETE FROM company_workspace_memberships WHERE user_id='owner'"
			)
			assert.equal(
				(await resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "client-b" })).isAdmin,
				true
			)
			await assert.rejects(
				resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "foreign-client" }),
				denied
			)
			await postgres.exec("UPDATE companies SET workspace_status='archived' WHERE id='client-a'")
			await assert.rejects(
				resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "client-a" }),
				denied
			)
		} finally {
			await fixture.close()
		}
	}
)

test("workspace schema defaults preserve standalone companies and require explicit unique membership", () => {
	const company = getTableColumns(companies)
	assert.equal(company.workspaceType.default, "business")
	assert.equal(company.workspaceStatus.default, "active")
	assert.equal(company.managingFirmCompanyId.notNull, false)
	assert.equal(getTableColumns(sessions).activeCompanyId.notNull, false)
	const membership = getTableConfig(companyWorkspaceMemberships)
	assert.equal(membership.primaryKeys.length, 1)
	assert.deepEqual(
		membership.primaryKeys[0].columns.map(column => column.name),
		["company_id", "user_id"]
	)
	assert.equal(membership.foreignKeys.length, 3)
})

test(
	"workspace SQL and authorization preserve books across independent sessions",
	{ skip: !hasWorkspacePostgres },
	async t => {
		grantPlatformForTest(t, "owner,viewer")
		const fixture = await createWorkspaceDatabase()
		const { postgres, db } = fixture
		try {
			await t.test(
				"idempotent migration leaves old profiles, assignments and authority intact without inferred firms or grants",
				async () => {
					await postgres.exec(migration)
					assert.deepEqual(
						(
							await postgres.query(
								"SELECT legal_name,workspace_type,workspace_status,managing_firm_company_id FROM companies WHERE id='firm-a'"
							)
						).rows,
						[
							{
								legal_name: "Existing firm books",
								workspace_type: "business",
								workspace_status: "active",
								managing_firm_company_id: null,
							},
						]
					)
					assert.equal(
						(
							await postgres.query(
								"SELECT count(*)::int AS count FROM company_workspace_memberships"
							)
						).rows[0].count,
						0
					)
					assert.equal(
						(await postgres.query("SELECT active_company_id FROM sessions WHERE id='owner-a'"))
							.rows[0].active_company_id,
						null
					)
					assert.equal((await resolveWorkspaceAccess(db, owner)).isAdmin, true)
				}
			)
			await fixture.seedClients()
			await t.test(
				"same user has separate active company and authority in each live session",
				async () => {
					await postgres.exec(
						"UPDATE sessions SET active_company_id='client-a' WHERE id='owner-a'; UPDATE sessions SET active_company_id='client-b' WHERE id='owner-b';"
					)
					const [a, b] = await Promise.all([
						resolveWorkspaceAccess(db, owner),
						resolveWorkspaceAccess(db, { ...owner, sessionId: "owner-b" }),
					])
					assert.deepEqual(
						[a.companyId, a.role, a.isAdmin, a.workspaceRole],
						["client-a", "super_administrator", true, "administrator"]
					)
					assert.deepEqual(
						[b.companyId, b.role, b.isAdmin, b.workspaceRole],
						["client-b", "super_administrator", true, "administrator"]
					)
					assert.equal(
						(await postgres.query("SELECT company_id FROM users WHERE id='owner'")).rows[0]
							.company_id,
						"firm-a"
					)
				}
			)
			await t.test(
				"viewer membership cannot inherit the user's home accounting write role",
				async () => {
					await postgres.exec(
						"UPDATE sessions SET active_company_id='client-a' WHERE id='viewer-a'"
					)
					const viewer = await resolveWorkspaceAccess(db, {
						userId: "viewer",
						sessionId: "viewer-a",
						homeCompanyId: "firm-a",
						homeRole: "accountant",
						homeIsAdmin: false,
					})
					assert.equal(viewer.role, "super_administrator")
					assert.equal(viewer.isAdmin, false)
					assert.equal(viewer.workspaceRole, "viewer")
					assert.equal(viewer.isReadOnlyWorkspace, true)
				}
			)
			await t.test(
				"firm administrators retain access to managed clients without individual memberships",
				async () => {
					await postgres.exec(
						"DELETE FROM company_workspace_memberships WHERE company_id='client-a' AND user_id='owner'"
					)
					assert.equal((await resolveWorkspaceAccess(db, owner)).workspaceRole, "administrator")
					assert.equal(
						(await resolveCompanyWorkspaceAccess(db, { ...owner, companyId: null })).companyId,
						"firm-a"
					)
					await postgres.exec(
						"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('client-a','owner','administrator')"
					)
				}
			)
			await t.test(
				"foreign and archived clients never fall back home even with a membership row",
				async () => {
					await postgres.exec(
						"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('foreign-client','owner','administrator')"
					)
					await assert.rejects(
						resolveCompanyWorkspaceAccess(db, { ...owner, companyId: "foreign-client" }),
						denied
					)
					await postgres.exec(
						"UPDATE companies SET workspace_status='archived' WHERE id='client-a'"
					)
					await assert.rejects(resolveWorkspaceAccess(db, owner), denied)
					await postgres.exec(
						"UPDATE companies SET workspace_status='active' WHERE id='client-a'; UPDATE companies SET workspace_type='business' WHERE id='firm-a'"
					)
					assert.equal((await resolveWorkspaceAccess(db, owner)).companyId, "client-a")
					await postgres.exec(
						"UPDATE companies SET workspace_type='accounting_firm',workspace_status='archived' WHERE id='firm-a'"
					)
					await assert.rejects(resolveWorkspaceAccess(db, owner), denied)
					await postgres.exec("UPDATE companies SET workspace_status='active' WHERE id='firm-a'")
				}
			)
			await t.test(
				"expired, foreign-owned, suspended and stale authority sessions cannot resolve access",
				async () => {
					await assert.rejects(
						resolveWorkspaceAccess(db, { ...owner, sessionId: "staff-a" }),
						unauthenticated
					)
					await assert.rejects(
						resolveWorkspaceAccess(db, { ...owner, sessionId: "' OR true --" }),
						unauthenticated
					)
					await postgres.exec(
						"UPDATE sessions SET expires_at=now()-interval '1 second' WHERE id='owner-a'"
					)
					await assert.rejects(resolveWorkspaceAccess(db, owner), unauthenticated)
					await postgres.exec(
						"UPDATE sessions SET expires_at=now()+interval '1 hour' WHERE id='owner-a'; UPDATE users SET is_suspended=true WHERE id='owner'"
					)
					await assert.rejects(resolveWorkspaceAccess(db, owner), unauthenticated)
					await postgres.exec(
						"UPDATE users SET is_suspended=false,\"isAdmin\"=false WHERE id='owner'"
					)
					await assert.rejects(resolveWorkspaceAccess(db, owner), denied)
					await postgres.exec("UPDATE users SET \"isAdmin\"=true WHERE id='owner'")
				}
			)
			await t.test(
				"migration constraints prevent duplicate grants, invalid roles and deletion of a selected client",
				async () => {
					await assert.rejects(
						postgres.exec(
							"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('client-a','owner','administrator')"
						),
						/duplicate key/
					)
					await assert.rejects(
						postgres.exec(
							"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('client-b','staff','owner')"
						),
						/check constraint/
					)
					await assert.rejects(
						postgres.exec("DELETE FROM companies WHERE id='client-a'"),
						/foreign key constraint/
					)
				}
			)
			await t.test(
				"accounting collection audit uses the client and clears the firm's branch, while legacy collection audit stays home",
				async () => {
					await postgres.exec(`CREATE TRIGGER audit_collection AFTER INSERT ON gam_page_collections FOR EACH ROW EXECUTE FUNCTION audit_page_collection_mutation();
				INSERT INTO gam_page_collections VALUES('accounting:sales','client-a','[]','owner'),('legacy-module','items','[]','owner');`)
					assert.deepEqual(
						(await postgres.query("SELECT company_id,branch_id FROM audit_logs ORDER BY id")).rows,
						[
							{ company_id: "client-a", branch_id: null },
							{ company_id: "firm-a", branch_id: 7 },
						]
					)
				}
			)
			await t.test(
				"unselected standalone and unassigned home contexts preserve exact legacy authority",
				async () => {
					assert.deepEqual(
						await resolveWorkspaceAccess(db, {
							userId: "standalone-user",
							sessionId: "standalone-session",
							homeCompanyId: "standalone",
							homeRole: "accountant",
							homeIsAdmin: false,
						}),
						{
							companyId: "standalone",
							homeCompanyId: "standalone",
							role: "accountant",
							isAdmin: false,
							isFirmAdmin: false,
							isClientWorkspace: false,
							workspaceRole: null,
							isReadOnlyWorkspace: false,
						}
					)
					assert.equal(
						(
							await resolveWorkspaceAccess(db, {
								userId: "unassigned",
								sessionId: "unassigned-session",
								homeCompanyId: null,
								homeRole: "super_administrator",
								homeIsAdmin: true,
							})
						).companyId,
						null
					)
				}
			)
		} finally {
			await fixture.close()
		}
	}
)

test(
	"independent client ownership grants only the creator's explicitly assigned root across home contexts",
	{ skip: !hasWorkspacePostgres },
	async t => {
		const fixture = await createWorkspaceDatabase()
		const { postgres, db } = fixture
		try {
			await fixture.seedClients()
			await postgres.exec(`
				INSERT INTO companies(id,legal_name,workspace_status) VALUES('archived-home','Archived original business','archived');
				INSERT INTO users(id,company_id,role,"isAdmin",name) VALUES
					('managed-home-user','client-a','accountant',false,'Managed home user'),
					('archived-home-user','archived-home','accountant',false,'Archived home user'),
					('no-home-nonadmin',null,'super_administrator',false,'Unassigned non-admin'),
					('business-viewer','standalone','super_administrator',false,'Business viewer');
				INSERT INTO sessions(id,user_id,expires_at) VALUES
					('managed-home-session','managed-home-user',now()+interval '1 hour'),
					('archived-home-session','archived-home-user',now()+interval '1 hour'),
					('no-home-session','no-home-nonadmin',now()+interval '1 hour'),
					('business-viewer-session','business-viewer',now()+interval '1 hour');
			`)
			const cases = [
				{
					userId: "staff",
					sessionId: "staff-a",
					homeCompanyId: "firm-a",
					homeRole: "accountant",
					homeIsAdmin: false,
				},
				{
					userId: "viewer",
					sessionId: "viewer-a",
					homeCompanyId: "firm-a",
					homeRole: "accountant",
					homeIsAdmin: false,
				},
				{
					userId: "standalone-user",
					sessionId: "standalone-session",
					homeCompanyId: "standalone",
					homeRole: "accountant",
					homeIsAdmin: false,
				},
				{
					userId: "business-viewer",
					sessionId: "business-viewer-session",
					homeCompanyId: "standalone",
					homeRole: "super_administrator",
					homeIsAdmin: false,
				},
				{
					userId: "managed-home-user",
					sessionId: "managed-home-session",
					homeCompanyId: "client-a",
					homeRole: "accountant",
					homeIsAdmin: false,
				},
				{
					userId: "archived-home-user",
					sessionId: "archived-home-session",
					homeCompanyId: "archived-home",
					homeRole: "accountant",
					homeIsAdmin: false,
				},
				{
					userId: "unassigned",
					sessionId: "unassigned-session",
					homeCompanyId: null,
					homeRole: "super_administrator",
					homeIsAdmin: true,
				},
				{
					userId: "no-home-nonadmin",
					sessionId: "no-home-session",
					homeCompanyId: null,
					homeRole: "super_administrator",
					homeIsAdmin: false,
				},
			]
			grantPlatformForTest(t, cases.map(input => input.userId).join(","))
			const originalUsers = (
				await postgres.query('SELECT id,company_id,role,"isAdmin" FROM users ORDER BY id')
			).rows
			const originalHomes = (
				await postgres.query("SELECT id,workspace_type,workspace_status FROM companies ORDER BY id")
			).rows
			for (const input of cases) {
				await t.test(
					`${input.userId} can open only their independently created client`,
					async () => {
						const companyId = `personal-${input.userId}`
						await postgres.query(
							"INSERT INTO companies(id,legal_name,created_by_id) VALUES($1,$2,$3)",
							[companyId, "Separate client", input.userId]
						)
						await postgres.query(
							"INSERT INTO company_workspace_memberships(company_id,user_id,role,granted_by_user_id) VALUES($1,$2,'administrator',$2)",
							[companyId, input.userId]
						)
						const expected = {
							companyId,
							homeCompanyId: input.homeCompanyId,
							role: "super_administrator",
							isAdmin: true,
							isFirmAdmin: false,
							isClientWorkspace: true,
							workspaceRole: "administrator",
							isReadOnlyWorkspace: false,
						}
						assert.deepEqual(
							await resolveCompanyWorkspaceAccess(db, { ...input, companyId }),
							expected
						)
						await postgres.query("UPDATE sessions SET active_company_id=$1 WHERE id=$2", [
							companyId,
							input.sessionId,
						])
						assert.deepEqual(await resolveWorkspaceAccess(db, input), expected)
					}
				)
			}
			assert.deepEqual(
				(await postgres.query('SELECT id,company_id,role,"isAdmin" FROM users ORDER BY id')).rows,
				originalUsers
			)
			assert.deepEqual(
				(
					await postgres.query(
						"SELECT id,workspace_type,workspace_status FROM companies WHERE id NOT LIKE 'personal-%' ORDER BY id"
					)
				).rows,
				originalHomes
			)
			const staff = cases[0]
			const companyId = "personal-staff"
			const direct = overrides =>
				resolveCompanyWorkspaceAccess(db, { ...staff, companyId, ...overrides })
			await t.test(
				"explicit independent selection takes priority without changing single managed-assignment behavior",
				async () => {
					assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, companyId)
					await postgres.exec("UPDATE sessions SET active_company_id=NULL WHERE id='staff-a'")
					assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, "client-a")
					await postgres.exec(
						"UPDATE sessions SET active_company_id='personal-staff' WHERE id='staff-a'"
					)
				}
			)
			await t.test(
				"creator ownership and a current administrator grant are both required",
				async () => {
					for (const role of ["accountant", "viewer"]) {
						await postgres.query(
							"UPDATE company_workspace_memberships SET role=$1 WHERE company_id=$2 AND user_id='staff'",
							[role, companyId]
						)
						await assert.rejects(direct({}), denied)
						await assert.rejects(resolveWorkspaceAccess(db, staff), denied)
					}
					await postgres.exec(
						"DELETE FROM company_workspace_memberships WHERE company_id='personal-staff' AND user_id='staff'"
					)
					await assert.rejects(direct({}), denied)
					await assert.rejects(resolveWorkspaceAccess(db, staff), denied)
					await postgres.exec(
						"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('personal-staff','staff','administrator'),('personal-staff','owner','administrator')"
					)
					await assert.rejects(resolveCompanyWorkspaceAccess(db, { ...owner, companyId }), denied)
					await assert.rejects(direct({ companyId: "personal-viewer" }), denied)
					assert.equal((await direct({})).companyId, companyId)
				}
			)
			await t.test(
				"owned root remains accessible after firm conversion without granting its children",
				async () => {
					await postgres.exec(
						"UPDATE companies SET workspace_type='accounting_firm' WHERE id='personal-staff'"
					)
					assert.equal((await direct({})).workspaceRole, "administrator")
					assert.equal((await resolveWorkspaceAccess(db, staff)).companyId, companyId)
					await postgres.exec(`INSERT INTO companies(id,legal_name,created_by_id,managing_firm_company_id) VALUES('personal-child','Child of owned firm','staff','personal-staff');
					INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('personal-child','staff','administrator');`)
					await assert.rejects(direct({ companyId: "personal-child" }), denied)
				}
			)
			await t.test(
				"archived, foreign-parented and invalid-type roots cannot use the ownership exception",
				async () => {
					await postgres.exec(
						"UPDATE companies SET workspace_status='archived' WHERE id='personal-staff'"
					)
					await assert.rejects(direct({}), denied)
					await assert.rejects(resolveWorkspaceAccess(db, staff), denied)
					await postgres.exec(
						"UPDATE companies SET workspace_status='active',managing_firm_company_id='firm-b' WHERE id='personal-staff'"
					)
					await assert.rejects(direct({}), denied)
					await postgres.exec(
						"UPDATE companies SET managing_firm_company_id=NULL WHERE id='personal-staff'"
					)
					await postgres.exec(
						"BEGIN; ALTER TABLE companies DROP CONSTRAINT companies_workspace_type_allowed; UPDATE companies SET workspace_type='unsupported' WHERE id='personal-staff'"
					)
					try {
						await assert.rejects(direct({}), denied)
						await assert.rejects(resolveWorkspaceAccess(db, staff), denied)
					} finally {
						await postgres.exec("ROLLBACK")
					}
				}
			)
			await t.test(
				"owned clients preserve fresh actor, session and company identity checks",
				async () => {
					await assert.rejects(direct({ homeCompanyId: "standalone" }), denied)
					await assert.rejects(direct({ homeRole: "super_administrator" }), denied)
					await assert.rejects(direct({ homeIsAdmin: true }), denied)
					await assert.rejects(direct({ companyId: "missing-company" }), denied)
					await assert.rejects(direct({ sessionId: "owner-a" }), unauthenticated)
					await postgres.exec(
						"UPDATE sessions SET expires_at=now()-interval '1 second' WHERE id='staff-a'"
					)
					await assert.rejects(direct({}), unauthenticated)
					await postgres.exec(
						"UPDATE sessions SET expires_at=now()+interval '1 hour' WHERE id='staff-a'; UPDATE users SET is_suspended=true WHERE id='staff'"
					)
					await assert.rejects(direct({}), unauthenticated)
					await postgres.exec(
						"UPDATE users SET is_suspended=false,locked_at=now() WHERE id='staff'"
					)
					await assert.rejects(direct({}), unauthenticated)
					await postgres.exec("UPDATE users SET locked_at=NULL WHERE id='staff'")
				}
			)
		} finally {
			await fixture.close()
		}
	}
)

test("nested firm authority requires a live direct active business child", async () => {
	const row = {
		activeCompanyId: "seller",
		effectiveCompanyId: "seller",
		homeCompanyId: "firm-a",
		homeId: "firm-a",
		homeRole: owner.homeRole,
		homeIsAdmin: true,
		homeType: "accounting_firm",
		homeFirmId: "platform",
		homeStatus: "active",
		targetId: "seller",
		targetType: "business",
		targetFirmId: "firm-a",
		targetStatus: "active",
		membershipRole: "administrator",
		targetCreatedById: owner.userId,
		targetHasFirmOrigin: true,
	}
	const db = { execute: async () => [row] }
	const input = { ...owner, userId: "firm-boundary-test", companyId: "seller" }
	assert.equal((await resolveCompanyWorkspaceAccess(db, input)).isFirmAdmin, true)
	for (const change of [
		{ targetFirmId: "other" },
		{ targetFirmId: null },
		{ targetStatus: "archived" },
		{ targetType: "accounting_firm" },
	]) {
		await assert.rejects(
			resolveCompanyWorkspaceAccess({ execute: async () => [{ ...row, ...change }] }, input),
			denied
		)
	}
})

test("platform access follows a verified active intermediate firm; firm admins cannot traverse it", async t => {
	grantPlatformForTest(t, "root-admin")
	const row = {
		homeRole: owner.homeRole,
		homeIsAdmin: true,
		homeId: "root",
		homeCompanyId: "root",
		homeStatus: "active",
		homeType: "business",
		homeFirmId: null,
		effectiveCompanyId: "seller",
		targetId: "seller",
		targetFirmId: "intermediate",
		targetType: "business",
		targetStatus: "active",
		targetParentIsHomeFirm: true,
	}
	const db = { execute: async () => [row] }
	const input = {
		...owner,
		userId: "root-admin",
		homeCompanyId: row.homeId,
		companyId: row.targetId,
	}
	assert.equal((await resolveCompanyWorkspaceAccess(db, input)).companyId, row.targetId)
	row.homeType = "accounting_firm"
	await assert.rejects(
		resolveCompanyWorkspaceAccess(db, { ...input, userId: "firm-admin" }),
		denied
	)
	row.targetParentIsHomeFirm = false
	await assert.rejects(resolveCompanyWorkspaceAccess(db, input), denied)
})

test(
	"ordinary staff stay in the assigned company even with a stale selection and membership",
	{ skip: !hasWorkspacePostgres },
	async () => {
		const fixture = await createWorkspaceDatabase()
		try {
			await fixture.seedClients()
			await fixture.postgres.exec(
				"UPDATE sessions SET active_company_id='client-a' WHERE id='staff-a'"
			)
			const staff = {
				userId: "staff",
				sessionId: "staff-a",
				homeCompanyId: "firm-a",
				homeRole: "accountant",
				homeIsAdmin: false,
			}
			assert.equal((await resolveWorkspaceAccess(fixture.db, staff)).companyId, "firm-a")
			await assert.rejects(
				resolveCompanyWorkspaceAccess(fixture.db, { ...staff, companyId: "client-a" }),
				denied
			)
		} finally {
			await fixture.close()
		}
	}
)
