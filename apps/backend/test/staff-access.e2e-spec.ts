/**
 * SET-10 (M23, G08, P08). Page grants and branch assignment over the real API:
 * a change ends the staff member's old session, the old grant never
 * authorizes again, untouched grant rows stay, admin-only pages and foreign
 * branches are rejected, `user.update` replays its stored answer, and a
 * session that may not manage staff is refused. Runs only through the harness
 * (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	PLATFORM_DEMO_USER_ID,
	type Account,
} from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const OTHER_ADMIN = "admin@south.demo.quanby.example"
const STAFF_ADMIN_PAGE = "/accounting/user-management"
const CUSTOMERS = "/accounting/customers"
const INVOICE = "/accounting/sales-invoice"

describe("Staff page grants and branch (SET-10, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let staff: Account
	let staffId = ""
	let branchId = 0
	let foreignBranchId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		const south = await backend.signIn(demoAccount(OTHER_ADMIN))
		branchId = (await admin.call("GET", "/branch-workspaces")).json?.branches?.[0]?.id
		foreignBranchId = (await south.call("GET", "/branch-workspaces")).json?.branches?.[0]?.id
		staff = {
			email: `set10-${randomUUID().slice(0, 8)}@north.demo.quanby.example`,
			password: "Set10-Staff-Account!7",
		}
		const created = await admin.call("POST", "/users", {
			email: staff.email,
			name: "SET-10 Staff",
			password: staff.password,
			role: "accountant",
			branchId,
			allowedRoutes: ["/dashboard", INVOICE, CUSTOMERS],
		})
		expect(created.status).toBeLessThan(300)
		staffId = created.json.id
		// Harness only: skip the first-sign-in password change.
		await db.query("UPDATE users SET must_change_password = false WHERE id = $1", [staffId])
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const grants = async () =>
		(
			await db.query(
				`SELECT route_path, granted_by_id, created_at FROM user_page_access
				 WHERE user_id = $1 ORDER BY route_path`,
				[staffId]
			)
		).rows

	const saveCustomer = (api: typeof admin) =>
		api.call("POST", "/workspace-data/customers", {
			mode: "create",
			status: "Active",
			customerNo: `S10-${randomUUID().slice(0, 8)}`,
			type: "Company",
			name: "SET-10 Buyer",
			tin: "123-456-789-00000",
			email: "buyer@example.com",
			phone: "09170000000",
			address: "Legazpi City",
			creditLimit: "0.00",
			arStatus: "Good Standing",
			isProtected: "No",
			notes: "",
		})

	it("ends old sessions and never lets the removed grant authorize again", async () => {
		const old = await backend.signIn(staff)
		expect((await saveCustomer(old)).status).toBeLessThan(300)
		const before = await grants()

		const saved = await admin.call("PATCH", `/users/${staffId}`, {
			allowedRoutes: ["/dashboard"],
		})
		expect(saved.status).toBeLessThan(300)
		expect(saved.json.allowedRoutes).toEqual(["/dashboard"])
		// The untouched Dashboard row is the same row as before.
		expect(await grants()).toEqual(before.filter(row => row.route_path === "/dashboard"))

		expect((await saveCustomer(old)).status).toBe(401)
		const fresh = await backend.signIn(staff)
		expect((await saveCustomer(fresh)).status).toBe(403)
	})

	it("rejects admin-only pages and another company's branch", async () => {
		const adminOnly = await admin.call("PATCH", `/users/${staffId}`, {
			allowedRoutes: ["/dashboard", STAFF_ADMIN_PAGE],
		})
		expect(adminOnly.status).toBe(403)
		const foreign = await admin.call("PATCH", `/users/${staffId}`, { branchId: foreignBranchId })
		expect(foreign.status).toBe(400)
		const row = (await db.query("SELECT branch_id FROM users WHERE id = $1", [staffId])).rows[0]
		expect(row.branch_id).toBe(branchId)
		expect((await grants()).map(grant => grant.route_path)).toEqual(["/dashboard"])
	})

	it("user.update replays its stored answer and refuses a forced staff caller", async () => {
		const path = `/users/${staffId}`
		const headers = { "idempotency-key": randomUUID() }
		const body = { allowedRoutes: ["/dashboard", CUSTOMERS] }
		const first = await admin.call("PATCH", path, body, headers)
		expect(first.status).toBeLessThan(300)
		const afterSave = await grants()
		const again = await admin.call("PATCH", path, body, headers)
		expect(again.json).toEqual(first.json)
		expect(await grants()).toEqual(afterSave)

		const api = await backend.signIn(staff)
		const forced = await api.call("PATCH", path, { allowedRoutes: ["/dashboard", INVOICE] })
		expect(forced.status).toBe(403)
		expect(await grants()).toEqual(afterSave)
		const audits = await db.query(
			`SELECT new_values FROM audit_logs
			 WHERE module = 'setup' AND entity_name = 'Staff account' AND user_id = $1`,
			[staffId]
		)
		expect(audits.rows).toHaveLength(1)
		expect(audits.rows[0].new_values).toMatchObject({ outcome: "denied", status: 403 })
	})

	// Last: it restarts the backend to allowlist the viewer.
	it("refuses and audits a forced change from a read-only client workspace (G08)", async () => {
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "SET-10 Client Demo",
		})
		const clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const viewer = {
			email: `set10-viewer-${randomUUID().slice(0, 8)}@sandbox.demo.quanby.example`,
			password: "Set10-Viewer-Account!7",
		}
		const created = await platform.call("POST", "/users", {
			email: viewer.email,
			name: "SET-10 Viewer",
			password: viewer.password,
			role: "accountant",
			branchId: branches.json?.branches?.find((item: any) => item.isHeadOffice)?.id,
		})
		const viewerId: string = created.json?.id
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		// Harness only: skip the first-sign-in password change.
		await db.query("UPDATE users SET must_change_password = false WHERE id = $1", [viewerId])
		await backend.start([PLATFORM_DEMO_USER_ID, viewerId])

		const api = await backend.signIn(viewer)
		expect(
			(await api.call("POST", "/client-workspaces/switch", { companyId: clientId })).status
		).toBeLessThan(300)
		const before = await grants()
		const forced = await api.call("PATCH", `/users/${staffId}`, {
			allowedRoutes: ["/dashboard", INVOICE],
		})
		expect(forced.status).toBe(403)
		expect(await grants()).toEqual(before)
		const audits = await db.query(
			`SELECT new_values FROM audit_logs
			 WHERE module = 'setup' AND entity_name = 'Staff account' AND user_id = $1`,
			[viewerId]
		)
		expect(audits.rows).toHaveLength(1)
		expect(audits.rows[0].new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			reason: "read_only_workspace",
		})
	})
})
