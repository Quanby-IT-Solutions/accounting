/**
 * SET-5 (G08, P08, P15). Branch and numbering saves against the real backend:
 *
 *   - a read-only client workspace and staff without the page grant get 403,
 *     nothing changes, and each refusal is audited (module `setup`)
 *   - a rewind, a collision and an out-of-range next number are refused
 *   - a branch edit leaves the next number as it was, and a used series code
 *     cannot change
 *   - the replay row: the same Idempotency-Key gives the stored answer once
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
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

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const VIEWER = {
	email: "set5-viewer@sandbox.demo.quanby.example",
	password: `Set5-${Math.random().toString(36).slice(2)}-Viewer!9`,
}
const BRANCH = { code: "077", name: "SET-5 Branch", address: "SET-5 street" }
const SERIES = {
	branchCode: "077",
	documentType: "sales_invoice",
	prefix: "S5-",
	startNo: 1,
	nextNo: 10,
	endNo: 100,
}

describe("Branch and numbering saves (SET-5, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let viewerId = ""
	let clientId = ""
	let branchId = 0
	let firstAuditId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		// The read-only user, made as in setup-read-only.e2e-spec.ts.
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "SET-5 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const head = branches.json?.branches?.find((item: any) => item.isHeadOffice)
		const viewer = await platform.call("POST", "/users", {
			email: VIEWER.email,
			name: "SET-5 Read-only Viewer",
			password: VIEWER.password,
			isAdmin: false,
			role: "accountant",
			branchId: head.id,
		})
		viewerId = viewer.json?.id
		expect(viewerId).toEqual(expect.any(String))
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		await db.query("UPDATE users SET must_change_password = false WHERE email = $1", [VIEWER.email])
		await backend.start([PLATFORM_DEMO_USER_ID, viewerId])
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		admin = await backend.signIn(demoAccount(ADMIN))
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const branchRows = async () =>
		(
			await db.query(
				"SELECT id, code, series_code, name FROM branches WHERE company_id = $1 ORDER BY id",
				[admin.user.companyId]
			)
		).rows
	const nextNo = async () =>
		Number(
			(
				await db.query(
					`SELECT next_no FROM branch_document_series
					 WHERE company_id = $1 AND branch_code = '00077' AND document_type = 'sales_invoice'`,
					[admin.user.companyId]
				)
			).rows[0]?.next_no
		)

	it("creates once for one key: a replay returns the stored answer", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const first = await admin.call("POST", "/einvoice/branches", BRANCH, headers)
		expect(first.status).toBe(200)
		branchId = first.json.id
		const replay = await admin.call("POST", "/einvoice/branches", BRANCH, headers)
		// A stored answer is sent by Nest itself, so only the 2xx class is fixed.
		expect(replay.status).toBeLessThan(300)
		expect(replay.json).toEqual(first.json)
		expect((await branchRows()).filter(row => row.series_code === "077")).toHaveLength(1)

		const changed = await admin.call(
			"POST",
			"/einvoice/branches",
			{ ...BRANCH, name: "Other" },
			headers
		)
		expect(changed.status).toBe(409)
	})

	it("refuses a taken code", async () => {
		const before = await branchRows()
		const answer = await admin.call("POST", "/einvoice/branches", BRANCH)
		expect(answer.status).toBe(409)
		expect(await branchRows()).toEqual(before)
	})

	it("saves a series once for one key", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const first = await admin.call("POST", "/einvoice/branch-series", SERIES, headers)
		expect(first.status).toBe(200)
		const replay = await admin.call("POST", "/einvoice/branch-series", SERIES, headers)
		expect(replay.json).toEqual(first.json)
		expect(await nextNo()).toBe(10)
	})

	it("refuses a rewind and a next number past the range", async () => {
		for (const change of [{ nextNo: 5 }, { nextNo: 102 }]) {
			const answer = await admin.call("POST", "/einvoice/branch-series", { ...SERIES, ...change })
			expect(answer.status).toBe(400)
		}
		expect(await nextNo()).toBe(10)
	})

	it("keeps the counter through a branch edit and refuses a new code", async () => {
		const edit = { ...BRANCH, id: branchId, name: "SET-5 Renamed", tinBranchSuffix: "00077" }
		expect((await admin.call("POST", "/einvoice/branches", edit)).status).toBe(200)
		expect(await nextNo()).toBe(10)

		const recode = await admin.call("POST", "/einvoice/branches", { ...edit, code: "078" })
		expect(recode.status).toBe(409)
		expect(messageOf(recode.json)).toContain("series code cannot change")
		expect((await branchRows()).find(row => row.id === branchId)?.series_code).toBe("077")
	})

	it.each([
		["a read-only client workspace", VIEWER, "read_only_workspace"],
		["staff without the page grant", demoAccount(STAFF), undefined],
	])(
		"%s cannot save a branch or series; each refusal is audited",
		async (_name, account, reason) => {
			const session = await backend.signIn(account)
			if (reason === "read_only_workspace")
				expect(
					(await session.call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
			const before = await branchRows()
			const startId = Number(
				(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
					?.max ?? firstAuditId
			)
			for (const [route, body] of [
				["/einvoice/branches", { ...BRANCH, code: "079" }],
				["/einvoice/branch-series", SERIES],
			] as const) {
				// Staff hold the sales-invoice grant the series route also accepts;
				// they are then refused by the administrator rule.
				const answer = await session.call("POST", route, body)
				expect(answer.status).toBe(403)
			}
			expect(await branchRows()).toEqual(before)
			const rows = (
				await db.query(
					`SELECT entity_name, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 ORDER BY id`,
					[startId, session.user.id]
				)
			).rows
			expect(rows.map(row => row.entity_name)).toEqual(["Branch", "Branch series"])
			for (const row of rows)
				expect(row.new_values).toMatchObject({ outcome: "denied", status: 403 })
			if (reason) expect(rows[0].new_values.reason).toBe(reason)
		}
	)
})
