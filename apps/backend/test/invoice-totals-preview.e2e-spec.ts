/**
 * INV-5 (AC5): the invoice totals preview (`POST
 * /sales-invoice-official-receipt/totals-preview`) from a session that may not
 * save an invoice draft. It answers the same 403 as the draft save, creates no
 * `sales_invoice` row, and each refusal is audited once in `audit_logs`
 * (module `sales-invoice`, entity "Sales invoice preview") with no copy of the
 * request body.
 *
 *   - read-only client workspace (a `viewer` membership)
 *   - a company user without write authority
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 * A new file, not an addition to `setup-read-only.e2e-spec.ts`: AGENTS.md
 * keeps existing test files unmodified.
 */
import { Client } from "pg"

import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	messageOf,
	PLATFORM_DEMO_USER_ID,
	type Account,
} from "./support/harness-backend"

const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const VIEWER = {
	email: "inv5-viewer@sandbox.demo.quanby.example",
	password: `Inv5-${Math.random().toString(36).slice(2)}-Viewer!9`,
}
const PREVIEW_PATH = "/api/v1/sales-invoice-official-receipt/totals-preview"

describe("Invoice totals preview from a read-only session (INV-5, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let clientId = ""

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		// The read-only user, as FND-2's sandbox makes one: a managed client of
		// the platform firm, a firm accountant with `viewer` access.
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "INV-5 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const branch = branches.json?.branches?.find((item: any) => item.isHeadOffice)
		const viewer = await platform.call("POST", "/users", {
			email: VIEWER.email,
			name: "INV-5 Read-only Viewer",
			password: VIEWER.password,
			isAdmin: false,
			role: "accountant",
			branchId: branch.id,
		})
		const viewerId = viewer.json?.id
		expect(viewerId).toEqual(expect.any(String))
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		// Harness only: finish the first-sign-in password change the API forces,
		// and take South staff's write authority.
		await db.query("UPDATE users SET must_change_password = false WHERE email = $1", [VIEWER.email])
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
		// The server honours a viewer membership only for allowlisted users.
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

	const previewBody = (companyId: string) => ({
		companyId,
		transactionDate: "2026-12-10",
		documentType: "sales_invoice",
		salesType: "cash",
		notes: "INV5 Refused Preview",
		lineItems: [{ quantity: "1", unitPrice: "100.00", description: "INV5 Refused Line" }],
	})
	const invoiceRows = async () =>
		Number((await db.query("SELECT count(*) AS n FROM sales_invoice")).rows[0].n)
	const previewDenials = async (userId: string) =>
		(
			await db.query(
				`SELECT action, module, entity_name, company_id, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'sales-invoice' AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, userId, PREVIEW_PATH]
			)
		).rows

	async function previewRefused(
		account: Account,
		companyId: string,
		expected: { message: string; reason: string },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const before = await invoiceRows()
		const answer = await call(
			"POST",
			"/sales-invoice-official-receipt/totals-preview",
			previewBody(companyId)
		)
		expect({ status: answer.status, message: messageOf(answer.json) }).toEqual({
			status: 403,
			message: expected.message,
		})
		// A preview writes no invoice, allowed or not.
		expect(await invoiceRows()).toBe(before)
		const rows = await previewDenials(user.id)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			action: "update",
			module: "sales-invoice",
			entity_name: "Sales invoice preview",
			user_id: user.id,
		})
		expect(rows[0].new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "POST",
			path: PREVIEW_PATH,
			reason: expected.reason,
		})
		expect(JSON.stringify(rows[0].new_values)).not.toContain("INV5 Refused")
		return rows
	}

	it("a read-only client workspace cannot preview invoice totals; the refusal is audited", async () => {
		const rows = await previewRefused(
			{ email: VIEWER.email, password: VIEWER.password },
			clientId,
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
			}
		)
		expect(rows[0].company_id).toBe(clientId)
	})

	it("a user without write authority cannot preview invoice totals; the refusal is audited", async () => {
		await previewRefused(demoAccount(SOUTH_STAFF), "south", {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
