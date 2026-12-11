/**
 * SET-9 (G08, P15). A read-only (viewer) client workspace cannot create a
 * user, update another user, or change its own account beyond profile fields:
 * each answers 403, changes nothing and is audited once. Runs only through the
 * harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	messageOf,
	PLATFORM_DEMO_USER_ID,
} from "./support/harness-backend"

const OTHER_STAFF = "branch-1@north.demo.quanby.example"
const password = () => `Aa1!-${randomUUID()}`

describe("Staff accounts from a read-only workspace (SET-9, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	const viewer = { email: `set9-viewer-${randomUUID().slice(0, 8)}@sandbox.demo.quanby.example` }
	const viewerPassword = password()
	let viewerId = ""
	let clientId = ""
	let otherId = ""
	let branchId = 0
	let firstAuditId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "SET-9 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		branchId = branches.json?.branches?.find((item: any) => item.isHeadOffice)?.id
		const created = await platform.call("POST", "/users", {
			email: viewer.email,
			name: "SET-9 Read-only Viewer",
			password: viewerPassword,
			role: "accountant",
			branchId,
		})
		viewerId = created.json?.id
		expect(viewerId).toEqual(expect.any(String))
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		// Harness only: finish the first-sign-in password change the API forces.
		await db.query("UPDATE users SET must_change_password = false WHERE id = $1", [viewerId])
		otherId = (await db.query("SELECT id FROM users WHERE email = $1", [OTHER_STAFF])).rows[0].id
		await backend.start([PLATFORM_DEMO_USER_ID, viewerId])
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const snapshot = async () =>
		(
			await db.query(
				"SELECT id, email, name, username, position, is_suspended FROM users WHERE id = ANY($1) ORDER BY id",
				[[viewerId, otherId]]
			)
		).rows

	it("refuses and audits create, another user's update and an own non-profile update", async () => {
		const { call } = await backend.signIn({ email: viewer.email, password: viewerPassword })
		expect(
			(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
		).toBeLessThan(300)
		const before = await snapshot()
		const writes = [
			[
				"POST",
				"/users",
				{
					email: `set9-refused-${randomUUID().slice(0, 8)}@sandbox.demo.quanby.example`,
					name: "SET-9 Refused",
					password: password(),
					role: "accountant",
					branchId,
				},
			],
			["PATCH", `/users/${otherId}`, { position: "x" }],
			["PATCH", `/users/${viewerId}`, { position: "x" }],
		] as const
		for (const [method, route, body] of writes) {
			const answer = await call(method, route, body)
			expect({ route, status: answer.status, message: messageOf(answer.json) }).toEqual({
				route,
				status: 403,
				message: "This client workspace is read-only",
			})
		}
		expect(await snapshot()).toEqual(before)
		const rows = (
			await db.query(
				`SELECT new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 ORDER BY id`,
				[firstAuditId, viewerId]
			)
		).rows
		expect(rows).toHaveLength(writes.length)
		for (const row of rows) expect(row.new_values.reason).toBe("read_only_workspace")
	})
})
