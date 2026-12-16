/**
 * Each branch numbers its own invoices (RR 18-2012), against the real backend:
 *
 *   - a branch can use the same numbers as the head office, and both post an
 *     invoice with the same number; a number is never issued twice in a branch
 *   - two ranges of one branch may not overlap
 *   - raising the last allowed number keeps the saved PTU number
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const CODE = "066"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("Branch numbering (e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let branchId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		admin = await backend.signIn(demoAccount("admin@south.demo.quanby.example"))
		const branch = await admin.call("POST", "/einvoice/branches", {
			code: CODE,
			name: "Numbering Branch",
			address: "Numbering street",
		})
		expect(branch.status).toBe(200)
		branchId = branch.json.id
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const save = (startNo: number, endNo: number, more: object = {}) =>
		admin.call("POST", "/einvoice/branch-series", {
			branchCode: CODE,
			documentType: "sales_invoice",
			startNo,
			nextNo: startNo,
			endNo,
			...more,
		})

	it("keeps the PTU number, and refuses overlapping ranges only inside the branch", async () => {
		const saved = await save(1, 50_000, { ptuNo: "PTU-066" })
		expect(saved.json).toMatchObject({ prefix: "", startNo: 1, endNo: 50_000 })

		const raised = await save(1, 60_000)
		expect(raised.json).toMatchObject({ endNo: 60_000, ptuNo: "PTU-066" })
		const cleared = await save(1, 60_000, { ptuNo: "" })
		expect(cleared.json.ptuNo).toBeNull()

		const overlap = await save(1, 10, { documentType: "service_invoice" })
		expect(overlap.status).toBe(400)
		expect(messageOf(overlap.json)).toContain("overlap")
	})

	it("lets the head office and the branch each issue the same number once", async () => {
		const { companyId } = admin.user
		const firstId = async (table: "customers" | "products_services") =>
			Number(
				(await db.query(`SELECT min(id) AS id FROM ${table} WHERE company_id = $1`, [companyId]))
					.rows[0].id
			)
		const customerId = await firstId("customers")
		const productServiceId = await firstId("products_services")
		const headOffice = (await admin.call("GET", "/branch-workspaces")).json.branches.find(
			(row: any) => row.isHeadOffice
		)
		const issue = (branch: number) =>
			admin.call(
				"POST",
				INVOICES,
				{
					companyId,
					branchId: branch,
					customerId,
					transactionDate: new Date().toISOString().slice(0, 10),
					documentType: "sales_invoice",
					salesType: "cash",
					lineItems: [
						{
							productServiceId,
							description: "Numbering sale",
							quantity: "1",
							unitPrice: "120.00",
							vatInclusive: true,
						},
					],
				},
				{ "idempotency-key": randomUUID() }
			)
		const first = await issue(headOffice.id)
		expect(first.json).toMatchObject({ status: "paid" })

		// Continue the branch at the number the head office just used.
		const number = Number(first.json.invoiceNo)
		expect((await save(1, 60_000, { nextNo: number })).status).toBe(200)
		const second = await issue(branchId)
		expect(second.json).toMatchObject({ status: "paid", invoiceNo: first.json.invoiceNo })
		expect(second.json.id).not.toBe(first.json.id)
		const third = await issue(branchId)
		expect(Number(third.json.invoiceNo)).toBe(number + 1)

		const rows = await db.query(
			`SELECT series_branch_code AS code FROM sales_invoice
			 WHERE company_id = $1 AND invoice_no = $2 AND document_type = 'sales_invoice' ORDER BY 1`,
			[companyId, first.json.invoiceNo]
		)
		expect(rows.rows.map(row => row.code)).toEqual(["000", CODE])
	})
})
