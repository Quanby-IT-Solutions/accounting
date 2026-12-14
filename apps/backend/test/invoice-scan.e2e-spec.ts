/**
 * DLV-3 (RF-6, P02, P15): a scanned printed-invoice QR from a native client.
 *
 * `salesInvoices.scanLookup` (`GET /sales-invoice-official-receipt/invoices/{id}/scan`)
 * answers only whether this account can open the invoice in its current
 * workspace. The app then reads the detail with `get`.
 *
 * - Branch staff with the `/accounting/sales-invoice` grant (`invoice.register.view`)
 *   get `{id}` for an invoice in their company and branch (AC1).
 * - Another company's invoice, or an altered ID, is refused with nothing about
 *   the invoice in the answer (AC2).
 * - Without the invoice grant, a valid staff QR answers 403, audited once
 *   (AC5). Workspace headers never grant access.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"

describe("Scan a printed invoice QR (DLV-3, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let staffCompany = ""
	let invoiceId = 0
	let invoiceNo = ""
	let foreignId = 0
	let staffSession: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (staffSession ??= await backend.signIn(demoAccount(STAFF)))
	const scan = async (id: number, headers: Record<string, string> = {}) =>
		(await staff()).call(
			"GET",
			`/sales-invoice-official-receipt/invoices/${id}/scan`,
			undefined,
			headers
		)

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		const row = (
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		staffId = row.id
		staffCompany = row.company_id
		await backend.start()
		const admin = await backend.signIn(demoAccount(ADMIN))
		const workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": row.company_id,
			"x-workspace-branch-id": String(row.branch_id),
		}
		const [vat] = (
			await db.query<{ id: number }>(
				`SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'`,
				[row.company_id]
			)
		).rows
		const [customer] = (
			await db.query<{ id: number }>(
				`SELECT id FROM customers WHERE company_id = $1 AND customer_no = 'DEMO-CUSTOMER'`,
				[row.company_id]
			)
		).rows
		const created = await admin.call(
			"POST",
			"/sales-invoice-official-receipt/invoices",
			{
				companyId: row.company_id,
				customerId: customer!.id,
				transactionDate: new Date().toISOString().slice(0, 10),
				lineItems: [
					{ description: "DLV3E2E item", quantity: "1", unitPrice: "560.00", taxConfigId: vat!.id },
				],
			},
			workspace
		)
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		invoiceNo = created.json.invoiceNo ?? created.json.receiptNo
		// Another company's invoice (harness database only).
		const other = (
			await db.query<{ id: number; company_id: string }>(
				`SELECT id, company_id FROM branches WHERE company_id <> $1 ORDER BY id LIMIT 1`,
				[row.company_id]
			)
		).rows[0]!
		const suffix = Date.now().toString(36)
		foreignId = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, status, transaction_date)
				 VALUES ($1, $2, $3, $4, 'posted', now()) RETURNING id`,
				[other.company_id, other.id, `R-DLV3F-${suffix}`, `T-DLV3F-${suffix}`]
			)
		).rows[0]!.id
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("an invoice in the account's company and branch answers its ID only", async () => {
		const found = await scan(invoiceId)
		expect(found.status).toBe(200)
		expect(found.json).toEqual({ id: invoiceId })
	})

	it("another company's invoice or an altered ID is refused and discloses nothing", async () => {
		for (const id of [foreignId, invoiceId + 100_000]) {
			const refused = await scan(id)
			expect(refused.status).toBeGreaterThanOrEqual(400)
			expect(refused.status).toBeLessThan(500)
			const body = JSON.stringify(refused.json ?? {})
			expect(body).not.toContain("R-DLV3F")
			expect(body).not.toContain("DLV3E2E")
		}
		// Workspace headers naming the other company grant nothing (P02).
		const other = (
			await db.query<{ company_id: string; id: number }>(
				`SELECT company_id, branch_id AS id FROM sales_invoice WHERE id = $1`,
				[foreignId]
			)
		).rows[0]!
		const forged = await scan(foreignId, {
			"x-workspace-user-id": staffId,
			"x-workspace-company-id": other.company_id,
			"x-workspace-branch-id": String(other.id),
		})
		expect(forged.status).toBeGreaterThanOrEqual(400)
		expect(JSON.stringify(forged.json ?? {})).not.toContain("R-DLV3F")
	})

	it("without the invoice grant a valid staff QR answers 403, audited once", async () => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const denied = await scan(invoiceId)
		expect(denied.status).toBe(403)
		expect(JSON.stringify(denied.json ?? {})).not.toContain(invoiceNo)
		const rows = (
			await db.query<{
				company_id: string
				entity_name: string
				new_values: Record<string, unknown>
			}>(
				`SELECT company_id, entity_name, new_values FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
				 AND new_values->>'path' = $3 ORDER BY id`,
				[staffId, firstAuditId, `/api/v1/sales-invoice-official-receipt/invoices/${invoiceId}/scan`]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ company_id: staffCompany, entity_name: "Sales invoice scan" })
		expect(rows[0]!.new_values).toMatchObject({
			status: 403,
			method: "GET",
			requiredPages: ["/accounting/sales-invoice"],
		})
	})
})
