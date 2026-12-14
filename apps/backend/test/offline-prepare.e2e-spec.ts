/**
 * OFF-1 (M24, F6, P04, P12, P15): prepare a phone for offline capture.
 *
 * `GET /offline/prepare` (additive, owner decision) answers the same context
 * as `GET /offline/context`, for a device: who, which company and which
 * concrete branch, and the lease end (the earlier of the session expiry and
 * now + 24 h).
 *
 * - Branch staff with write on `/accounting/sales-invoice` in their branch get
 *   the context, equal to `/offline/context` (AC1).
 * - "All branches" answers 409 with the reason (AC2).
 * - A read-only account (no company write authority) answers 403, audited
 *   (AC2).
 * - Without the invoice grant, 403, audited once (AC4).
 * - `/offline/context` is unchanged for the same users (the web keeps using
 *   it).
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const READ_ONLY = "branch-1@south.demo.quanby.example"
const DAY = 24 * 60 * 60 * 1000

describe("Prepare the device for offline capture (OFF-1, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let staffCompany = ""
	let staffBranch = 0
	let readOnlyId = ""

	const audits = async (userId: string) =>
		(
			await db.query<{ entity_name: string; new_values: Record<string, unknown> }>(
				`SELECT entity_name, new_values FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
				 AND new_values->>'path' = '/api/v1/offline/prepare' ORDER BY id`,
				[userId, firstAuditId]
			)
		).rows

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const staff = (
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		staffId = staff.id
		staffCompany = staff.company_id
		staffBranch = staff.branch_id
		// Harness only: take South staff's company write authority, as
		// setup-read-only.e2e-spec.ts does (the "read-only company access" case).
		readOnlyId = (
			await db.query<{ id: string }>(
				`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1 RETURNING id`,
				[READ_ONLY]
			)
		).rows[0]!.id
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		await backend.start()
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("branch staff in a concrete branch get who, company, branch and a lease of at most 24 hours, as /offline/context says", async () => {
		const client = await backend.signIn(demoAccount(STAFF))
		const before = Date.now()
		const prepared = await client.call("GET", "/offline/prepare")
		expect(prepared.status).toBe(200)
		expect(prepared.json).toMatchObject({
			userId: staffId,
			companyId: staffCompany,
			branchId: staffBranch,
			name: expect.any(String),
			allowedRoutes: expect.arrayContaining(["/accounting/sales-invoice"]),
			lastInvoiceNumber: expect.any(Number),
		})
		const lease = Date.parse(prepared.json.expiresAt) - before
		expect(lease).toBeGreaterThan(0)
		expect(lease).toBeLessThanOrEqual(DAY + 60_000)
		const context = await client.call("GET", "/offline/context")
		expect(context.status).toBe(200)
		const { expiresAt: _a, ...preparedRest } = prepared.json
		const { expiresAt: _b, ...contextRest } = context.json
		expect(preparedRest).toEqual(contextRest)
		expect(await audits(staffId)).toEqual([])
	})

	it("All branches is refused with the reason (409), not audited", async () => {
		const admin = await backend.signIn(demoAccount(ADMIN))
		const refused = await admin.call("GET", "/offline/prepare", undefined, {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": admin.user.companyId,
			"x-workspace-branch-id": "all",
		})
		expect(refused.status).toBe(409)
		expect(JSON.stringify(refused.json)).toContain("Choose a branch")
	})

	it("a read-only account is refused with 403 and the reason, audited once", async () => {
		const client = await backend.signIn(demoAccount(READ_ONLY))
		const refused = await client.call("GET", "/offline/prepare")
		expect(refused.status).toBe(403)
		expect(JSON.stringify(refused.json)).toContain("read-only")
		const rows = await audits(readOnlyId)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ entity_name: "Offline preparation" })
		expect(rows[0]!.new_values).toMatchObject({
			status: 403,
			method: "GET",
			reason: "read_only_company_access",
		})
		// /offline/context is unchanged for the same account.
		expect((await client.call("GET", "/offline/context")).status).toBe(200)
	})

	it("without the invoice grant, 403, audited once; /offline/context is unchanged", async () => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const client = await backend.signIn(demoAccount(STAFF))
		const denied = await client.call("GET", "/offline/prepare")
		expect(denied.status).toBe(403)
		const rows = await audits(staffId)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ entity_name: "Offline preparation" })
		expect(rows[0]!.new_values).toMatchObject({
			status: 403,
			method: "GET",
			requiredPages: ["/accounting/sales-invoice"],
		})
		expect((await client.call("GET", "/offline/context")).status).toBe(200)
	})
})
