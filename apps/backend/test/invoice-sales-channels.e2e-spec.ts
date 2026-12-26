import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("Invoice sales channels and delivery analytics", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let workspace: Record<string, string>
	let companyId: string
	let customerId: number
	let taxConfigId: number
	const date = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		dateStyle: "short",
	}).format(new Date())

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		companyId = admin.user.companyId
		const data = await admin.call("GET", "/branch-workspaces")
		const branch = (data.json.branches as { id: number; isHeadOffice: boolean }[]).find(
			row => row.isHeadOffice
		)!
		workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": companyId,
			"x-workspace-branch-id": String(branch.id),
		}
		customerId = (
			await db.query<{ id: number }>(
				"SELECT id FROM customers WHERE company_id=$1 AND customer_no='DEMO-CUSTOMER'",
				[companyId]
			)
		).rows[0]!.id
		taxConfigId = (
			await db.query<{ id: number }>(
				"SELECT id FROM tax_configurations WHERE company_id=$1 AND code='VAT12'",
				[companyId]
			)
		).rows[0]!.id
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("shows the saved channel on drafts and compares only posted invoices in its scoped dashboard", async () => {
		const report = (salesChannel?: "online" | "physical") =>
			admin.call(
				"GET",
				`/invoice-reports?from=${date}&to=${date}${salesChannel ? `&salesChannel=${salesChannel}` : ""}`,
				undefined,
				workspace
			)
		const draft = async (salesChannel: "online" | "physical") => {
			const result = await admin.call(
				"POST",
				INVOICES,
				{
					companyId,
					customerId,
					salesChannel,
					saveAsDraft: true,
					transactionDate: date,
					lineItems: [
						{
							description: "Store channel invoice line",
							quantity: "1",
							unitPrice: "112.00",
							vatInclusive: true,
							taxConfigId,
						},
					],
				},
				workspace
			)
			expect(result.status).toBeLessThan(300)
			expect(result.json).toMatchObject({ salesChannel, status: "draft" })
			return Number(result.json.id)
		}
		const online = await draft("online")
		const physical = await draft("physical")
		const before = await report("online")
		expect(before.status).toBe(200)
		expect(before.json.analytics.salesChannels).toEqual([])
		expect(before.json.rows).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ id: online, salesChannel: "online", status: "draft" }),
			])
		)
		for (const id of [online, physical]) {
			const posted = await admin.call("POST", `${INVOICES}/${id}/post`, {}, workspace)
			expect(posted.status).toBe(200)
		}
		// Simulate the buyer's already-attested access events and transport status on the disposable database.
		await db.query(
			"UPDATE sales_invoice SET buyer_delivery_status='failed' WHERE id=$1 AND company_id=$2",
			[online, companyId]
		)
		await db.query(
			"INSERT INTO invoice_delivery_events (company_id, sales_invoice_id, status) VALUES ($2, $1, 'sent')",
			[online, companyId]
		)
		await db.query(
			`INSERT INTO audit_logs (company_id, branch_id, action, module, entity_name, entity_id, activity, new_values)
			SELECT company_id, branch_id, 'read', 'sales-invoice', 'sales_invoice', id::text,
			'Buyer viewed invoice', jsonb_build_object('accessMethod','buyer-link','deliveryMode', mode)
			FROM sales_invoice CROSS JOIN (VALUES ('email'), ('qr'), ('qr')) AS views(mode)
			WHERE id=$1 AND company_id=$2`,
			[online, companyId]
		)
		const overview = await report()
		expect(overview.status).toBe(200)
		expect(overview.json.analytics.salesChannels).toEqual(
			expect.arrayContaining([
				{ salesChannel: "online", issuedCount: 1, netInvoiced: "112.00" },
				{ salesChannel: "physical", issuedCount: 1, netInvoiced: "112.00" },
			])
		)
		const filtered = await report("online")
		expect(filtered.status).toBe(200)
		expect(filtered.json.rows.map((row: { id: number }) => row.id)).toEqual([online])
		expect(filtered.json.analytics.delivery).toMatchObject({
			emailSent: 1,
			emailFailed: 1,
			received: 1,
			qrViewed: 1,
		})
	})
})
