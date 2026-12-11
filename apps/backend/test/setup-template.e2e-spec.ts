/**
 * SET-3 (QUANBY-168, G08, P09, P15). `PUT
 * /sales-invoice-official-receipt/receipt-template/{companyId}`:
 *
 *   - saving changes no number series and no saved document
 *   - a replay with the same `Idempotency-Key` returns the stored answer and
 *     writes once; a changed body with that key is a 409
 *   - staff without the Invoice Template page grant, and a read-only client
 *     workspace, are refused with 403, change nothing and are audited
 *     (module `receipt-template`)
 *
 * A new file: AGENTS.md keeps existing test files unmodified. Runs only
 * through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	PLATFORM_DEMO_USER_ID,
} from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const VIEWER = {
	email: "set3-viewer@sandbox.demo.quanby.example",
	password: `Set3-${Math.random().toString(36).slice(2)}-Viewer!9`,
}

const body = (companyId: string, brandName: string) => ({
	companyId,
	templateType: "vat_invoice",
	invoiceNumberDigits: 8,
	brandName,
	brandSubtitle: "",
	logoUrl: "",
	logoAlt: "",
	sellerRegisteredName: "SET-3 Seller Corp.",
	sellerTin: "123-456-789",
	sellerAddress: "1 Template Street",
	documentTitle: "Sales Invoice",
	accentColor: "#000000",
	footerHtml: "",
	showVatBreakdown: true,
	showDraftBadge: true,
})
const path = (companyId: string) => `/sales-invoice-official-receipt/receipt-template/${companyId}`

describe("Saving the invoice template (SET-3, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let viewerId = ""
	let clientId = ""

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		// The read-only user, as FND-2's sandbox makes one: a managed client of
		// the platform firm, a firm accountant with `viewer` access.
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "SET-3 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const branch = branches.json?.branches?.find((item: any) => item.isHeadOffice)
		const viewer = await platform.call("POST", "/users", {
			email: VIEWER.email,
			name: "SET-3 Read-only Viewer",
			password: VIEWER.password,
			isAdmin: false,
			role: "accountant",
			branchId: branch.id,
		})
		viewerId = viewer.json?.id
		expect(viewerId).toEqual(expect.any(String))
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		await db.query("UPDATE users SET must_change_password = false WHERE email = $1", [VIEWER.email])
		await db.query(
			`DELETE FROM user_page_access WHERE route_path = '/accounting/receipt-template'
			 AND user_id = (SELECT id FROM users WHERE email = $1)`,
			[STAFF]
		)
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

	const rows = async (sql: string) => (await db.query(sql)).rows
	const series = async () => ({
		company: await rows("SELECT * FROM document_series ORDER BY id"),
		branch: await rows("SELECT * FROM branch_document_series ORDER BY id"),
	})
	const documents = () => rows("SELECT * FROM transaction_documents ORDER BY id")
	const templates = () => rows("SELECT * FROM receipt_templates ORDER BY id")
	const denials = async (userId: string) =>
		(
			await db.query(
				`SELECT action, company_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'receipt-template' AND user_id = $2
				 AND new_values->>'outcome' = 'denied' ORDER BY id`,
				[firstAuditId, userId]
			)
		).rows

	it("saves once, replays the stored answer and leaves series and documents alone", async () => {
		const { call, user } = await backend.signIn(demoAccount(ADMIN))
		const before = { series: await series(), documents: await documents() }
		const headers = { "idempotency-key": randomUUID() }
		const input = body(user.companyId, "SET-3 Brand")

		const first = await call("PUT", path(user.companyId), input, headers)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({ brandName: "SET-3 Brand", invoiceNumberDigits: 8 })
		const saved = await templates()

		const replay = await call("PUT", path(user.companyId), input, headers)
		expect(replay.status).toBe(200)
		expect(replay.json).toEqual(first.json)
		expect(await templates()).toEqual(saved)

		const changed = await call(
			"PUT",
			path(user.companyId),
			body(user.companyId, "Another brand"),
			headers
		)
		expect(changed.status).toBe(409)
		expect(await templates()).toEqual(saved)
		expect({ series: await series(), documents: await documents() }).toEqual(before)
	})

	it("refuses staff without the Invoice Template grant and audits it", async () => {
		const { call, user } = await backend.signIn(demoAccount(STAFF))
		const before = await templates()
		const answer = await call("PUT", path(user.companyId), body(user.companyId, "Refused"))
		expect(answer.status).toBe(403)
		expect(await templates()).toEqual(before)
		const audited = await denials(user.id)
		expect(audited).toHaveLength(1)
		expect(audited[0]!.new_values).toMatchObject({
			status: 403,
			method: "PUT",
			requiredPages: ["/accounting/receipt-template"],
		})
	})

	it("refuses a read-only client workspace and audits it", async () => {
		const { call, user } = await backend.signIn({
			email: VIEWER.email,
			password: VIEWER.password,
		})
		expect(
			(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
		).toBeLessThan(300)
		const before = await templates()
		const answer = await call("PUT", path(clientId), body(clientId, "Refused"))
		expect(answer.status).toBe(403)
		expect(await templates()).toEqual(before)
		const audited = await denials(user.id)
		expect(audited).toHaveLength(1)
		expect(audited[0]).toMatchObject({ company_id: clientId })
		expect(audited[0]!.new_values).toMatchObject({ reason: "read_only_workspace" })
	})
})
