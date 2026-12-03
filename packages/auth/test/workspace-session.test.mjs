import assert from "node:assert/strict"
import test from "node:test"
import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"

import { createWorkspaceDatabase, hasWorkspacePostgres } from "../../db/test/workspace-fixture.mjs"
import { projectWorkspaceSession, workspaceSessionPlugin } from "../dist/workspace-session.js"

test(
	"explicit platform support can project a legacy independent workspace without stored account promotion",
	{ skip: !hasWorkspacePostgres },
	async () => {
		const previousPlatformIds = process.env.PLATFORM_ADMIN_USER_IDS
		process.env.PLATFORM_ADMIN_USER_IDS = "unassigned"
		const fixture = await createWorkspaceDatabase()
		try {
			await fixture.postgres.exec(`
				UPDATE users SET role='accountant', "isAdmin"=false WHERE id='unassigned';
				INSERT INTO companies(id,legal_name,created_by_id) VALUES ('personal-client','First client','unassigned');
				INSERT INTO company_workspace_memberships(company_id,user_id,role,granted_by_user_id)
					VALUES ('personal-client','unassigned','administrator','unassigned');
				UPDATE sessions SET active_company_id='personal-client' WHERE id='unassigned-session';
			`)
			const payload = {
				user: { id: "unassigned", companyId: null, role: "accountant", isAdmin: false },
				session: { id: "unassigned-session" },
			}
			const client = await projectWorkspaceSession(fixture.db, payload)
			assert.equal(client.user.companyId, "personal-client")
			assert.equal(client.user.homeCompanyId, null)
			assert.equal(client.user.isAdmin, true)
			assert.equal(client.user.workspaceRole, "administrator")
			assert.equal(client.user.workspaceAccessUnavailable, false)
			assert.equal(payload.user.companyId, null)
			assert.equal(payload.user.isAdmin, false)
			const { rows } = await fixture.postgres.query(
				"SELECT company_id, role, \"isAdmin\" FROM users WHERE id='unassigned'"
			)
			assert.deepEqual(rows, [{ company_id: null, role: "accountant", isAdmin: false }])
			await fixture.postgres.exec(
				"DELETE FROM company_workspace_memberships WHERE company_id='personal-client' AND user_id='unassigned'"
			)
			const revoked = await projectWorkspaceSession(fixture.db, payload)
			assert.equal(revoked.user.companyId, null)
			assert.equal(revoked.user.isAdmin, false)
			assert.equal(revoked.user.workspaceAccessUnavailable, true)
		} finally {
			await fixture.close()
			if (previousPlatformIds === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
			else process.env.PLATFORM_ADMIN_USER_IDS = previousPlatformIds
		}
	}
)

test(
	"explicit platform support projects membership authority and preserves identity during recovery",
	{ skip: !hasWorkspacePostgres },
	async () => {
		const previousPlatformIds = process.env.PLATFORM_ADMIN_USER_IDS
		process.env.PLATFORM_ADMIN_USER_IDS = "staff"
		const fixture = await createWorkspaceDatabase()
		try {
			const payload = {
				user: {
					id: "staff",
					companyId: "firm-a",
					role: "accountant",
					isAdmin: false,
					name: "Synthetic Accountant",
					branchId: 7,
					officeId: "home-office",
				},
				session: { id: "staff-a" },
			}
			const home = await projectWorkspaceSession(fixture.db, payload)
			assert.equal(home.user.companyId, "firm-a")
			assert.equal(home.user.isAdmin, false)
			assert.equal(home.user.branchId, 7)
			// With no client assignment the home identity is unchanged; a sole
			// assignment will resolve automatically once clients are configured.
			await fixture.seedClients()
			await fixture.postgres.exec(
				"UPDATE sessions SET active_company_id='client-a' WHERE id='staff-a'"
			)
			const client = await projectWorkspaceSession(fixture.db, payload)
			assert.equal(client.user.companyId, "client-a")
			assert.equal(client.user.homeCompanyId, "firm-a")
			assert.equal(client.user.isClientWorkspace, true)
			assert.equal(client.user.branchId, null)
			assert.equal(client.user.officeId, null)
			await fixture.postgres.exec(
				"DELETE FROM company_workspace_memberships WHERE company_id='client-a' AND user_id='staff'"
			)
			const denied = await projectWorkspaceSession(fixture.db, payload)
			assert.equal(denied.user.id, "staff")
			assert.equal(denied.user.companyId, null)
			assert.equal(denied.user.homeCompanyId, "firm-a")
			assert.equal(denied.user.isAdmin, false)
			assert.equal(denied.user.workspaceAccessUnavailable, true)
			assert.equal(
				payload.user.companyId,
				"firm-a",
				"Projection must not change the stored home user"
			)
			await fixture.postgres.exec("UPDATE users SET is_suspended=true WHERE id='staff'")
			await assert.rejects(
				projectWorkspaceSession(fixture.db, payload),
				error => error.status === "UNAUTHORIZED"
			)
		} finally {
			await fixture.close()
			if (previousPlatformIds === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
			else process.env.PLATFORM_ADMIN_USER_IDS = previousPlatformIds
		}
	}
)

test(
	"an explicitly granted platform administrator can enter managed clients but cannot enter another firm",
	{ skip: !hasWorkspacePostgres },
	async () => {
		const previousPlatformIds = process.env.PLATFORM_ADMIN_USER_IDS
		process.env.PLATFORM_ADMIN_USER_IDS = "owner"
		const fixture = await createWorkspaceDatabase()
		try {
			await fixture.seedClients()
			await fixture.postgres.exec("DELETE FROM company_workspace_memberships WHERE user_id='owner'")
			const payload = {
				user: {
					id: "owner",
					companyId: "firm-a",
					role: "super_administrator",
					isAdmin: true,
					branchId: 7,
				},
				session: { id: "owner-a" },
			}
			for (const companyId of ["client-a", "client-b"]) {
				await fixture.postgres.query(
					"UPDATE sessions SET active_company_id=$1 WHERE id='owner-a'",
					[companyId]
				)
				const client = await projectWorkspaceSession(fixture.db, payload)
				assert.equal(client.user.companyId, companyId)
				assert.equal(client.user.homeCompanyId, "firm-a")
				assert.equal(client.user.isAdmin, true)
				assert.equal(client.user.workspaceRole, "administrator")
				assert.equal(client.user.isReadOnlyWorkspace, false)
				assert.equal(client.user.branchId, null)
			}
			await fixture.postgres.exec(
				"UPDATE sessions SET active_company_id='foreign-client' WHERE id='owner-a'"
			)
			const denied = await projectWorkspaceSession(fixture.db, payload)
			assert.equal(denied.user.companyId, null)
			assert.equal(denied.user.isAdmin, false)
			assert.equal(denied.user.workspaceAccessUnavailable, true)
		} finally {
			await fixture.close()
			if (previousPlatformIds === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
			else process.env.PLATFORM_ADMIN_USER_IDS = previousPlatformIds
		}
	}
)

test(
	"platform support Better Auth projection and POST idle renewal retain selected client and cookies",
	{ skip: !hasWorkspacePostgres },
	async () => {
		const previousPlatformIds = process.env.PLATFORM_ADMIN_USER_IDS
		const fixture = await createWorkspaceDatabase()
		try {
			await fixture.seedClients()
			const storage = { user: [], session: [], account: [], verification: [] }
			const origin = "http://localhost:39007"
			const auth = betterAuth({
				baseURL: origin,
				basePath: "/auth",
				secret: "synthetic-workspace-session-secret-1234567890123456",
				database: memoryAdapter(storage),
				emailAndPassword: { enabled: true },
				rateLimit: { enabled: false },
				user: {
					additionalFields: {
						companyId: { type: "string", defaultValue: "firm-a", input: false },
						role: { type: "string", defaultValue: "accountant", input: false },
						isAdmin: { type: "boolean", defaultValue: false, input: false },
					},
				},
				session: {
					additionalFields: { activeCompanyId: { type: "string", required: false, input: false } },
					cookieCache: { enabled: false },
					deferSessionRefresh: true,
					expiresIn: 1800,
					updateAge: 300,
				},
				plugins: [workspaceSessionPlugin(fixture.db)],
			})
			const signup = await auth.handler(
				new Request(origin + "/auth/sign-up/email", {
					method: "POST",
					headers: { "content-type": "application/json", origin },
					body: JSON.stringify({
						name: "Synthetic Accountant",
						email: "accountant@example.test",
						password: "SyntheticPass123!",
					}),
				})
			)
			assert.equal(signup.status, 200)
			const cookie = signup.headers
				.getSetCookie()
				.map(value => value.split(";")[0])
				.join("; ")
			const user = storage.user[0],
				session = storage.session[0]
			process.env.PLATFORM_ADMIN_USER_IDS = user.id
			await fixture.postgres.query(
				"INSERT INTO users(id,company_id,role,\"isAdmin\",name) VALUES($1,'firm-a','accountant',false,'Synthetic Accountant')",
				[user.id]
			)
			await fixture.postgres.query(
				"INSERT INTO sessions(id,user_id,expires_at,active_company_id) VALUES($1,$2,now()+interval '1 hour','client-a')",
				[session.id, user.id]
			)
			await fixture.postgres.query(
				"INSERT INTO company_workspace_memberships(company_id,user_id,role) VALUES('client-a',$1,'viewer')",
				[user.id]
			)
			const headers = new Headers({ cookie, origin })
			const dueExpiry = Date.now() + 1499 * 1000
			session.expiresAt = new Date(dueExpiry)
			const get = await auth.handler(new Request(origin + "/auth/get-session", { headers }))
			assert.equal(get.status, 200)
			const projected = await get.json()
			assert.equal(projected.needsRefresh, true)
			assert.equal(projected.user.companyId, "client-a")
			assert.equal(projected.user.role, "super_administrator")
			assert.equal(projected.user.isAdmin, false)
			assert.equal(projected.user.workspaceRole, "viewer")
			assert.equal(projected.user.isReadOnlyWorkspace, true)
			assert.equal(session.expiresAt.getTime(), dueExpiry, "GET must never renew idle expiry")
			const native = await auth.api.getSession({ headers, query: { disableRefresh: true } })
			assert.equal(native.user.companyId, "client-a")
			const refresh = await auth.handler(
				new Request(origin + "/auth/get-session", { method: "POST", headers })
			)
			assert.equal(refresh.status, 200)
			assert.equal((await refresh.json()).user.companyId, "client-a")
			assert.ok(storage.session[0].expiresAt.getTime() > dueExpiry)
			assert.match(refresh.headers.get("set-cookie"), /Max-Age=1800/i)
			await fixture.postgres.query("DELETE FROM company_workspace_memberships WHERE user_id=$1", [
				user.id,
			])
			const revoked = await auth.api.getSession({ headers })
			assert.equal(revoked.user.id, user.id)
			assert.equal(revoked.user.companyId, null)
			assert.equal(revoked.user.isAdmin, false)
			assert.equal(revoked.user.workspaceAccessUnavailable, true)
		} finally {
			await fixture.close()
			if (previousPlatformIds === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
			else process.env.PLATFORM_ADMIN_USER_IDS = previousPlatformIds
		}
	}
)
