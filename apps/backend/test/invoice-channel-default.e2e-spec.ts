import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const INVOICES = "/sales-invoice-official-receipt/invoices"
const ADMIN = "admin@north.demo.quanby.example"

describe("Invoice sales channel and sequence", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let workspace: Record<string, string>
	let branchId: number
	let companyId: string
	let customerId: number
	let taxConfigId: number

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		admin = await backend.signIn(demoAccount(ADMIN))
		companyId = admin.user.companyId
		const branches = await admin.call("GET", "/branch-workspaces")
		branchId = (branches.json.branches as { id: number; isHeadOffice: boolean }[]).find(
			branch => branch.isHeadOffice
		)!.id
		workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": companyId,
			"x-workspace-branch-id": String(branchId),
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

	it("defaults to physical, keeps the online selection, and shares one invoice sequence", async () => {
		async function draft(expectedChannel: "online" | "physical", chooseOnline = false) {
			const result = await admin.call(
				"POST",
				INVOICES,
				{
					companyId,
					customerId,
					...(chooseOnline ? { salesChannel: "online" } : {}),
					saveAsDraft: true,
					transactionDate: new Intl.DateTimeFormat("en-CA", {
						timeZone: "Asia/Manila",
						dateStyle: "short",
					}).format(new Date()),
					lineItems: [
						{
							description: "Store sale",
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
			expect(result.json).toMatchObject({ salesChannel: expectedChannel, status: "draft" })
			return Number(result.json.id)
		}

		const physical = await draft("physical")
		const online = await draft("online", true)
		const previousDraft = await draft("physical")
		// Older clients could clear the selection. Exercise that saved draft without modifying any audit row.
		await db.query(
			`INSERT INTO audit_logs (company_id, branch_id, action, module, entity_name, entity_id, activity, new_values)
			 VALUES ($1, $2, 'update', 'sales-invoice', 'sales_invoice', $3, 'Cleared the channel on a legacy draft',
			 '{"salesChannel":null}'::jsonb)`,
			[companyId, branchId, String(previousDraft)]
		)
		for (const [id, salesChannel] of [
			[physical, "physical"],
			[online, "online"],
			[previousDraft, "physical"],
		] as const) {
			const posted = await admin.call("POST", `${INVOICES}/${id}/post`, {}, workspace)
			expect(posted.status).toBe(200)
			expect(posted.json).toMatchObject({ salesChannel, postingStatus: "posted" })
		}
		const issued = await db.query<{ id: number; number: string; series: string }>(
			`SELECT id, series_number AS number, series_branch_code AS series FROM sales_invoice
			 WHERE company_id=$1 AND id=ANY($2) ORDER BY series_number`,
			[companyId, [physical, online, previousDraft]]
		)
		const [store, web, legacy] = issued.rows
		expect(store).toMatchObject({ id: physical })
		expect(web).toEqual({
			id: online,
			number: String(BigInt(store!.number) + 1n),
			series: store!.series,
		})
		expect(legacy).toEqual({
			id: previousDraft,
			number: String(BigInt(web!.number) + 1n),
			series: web!.series,
		})
	})
})
