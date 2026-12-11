/**
 * INV-9: the tax, discount and withholding review on the invoice preview
 * (`salesInvoices.previewTotals`), against the real backend.
 *
 *   - AC1: the treatments offered come from the company's active
 *     `tax_configurations` (`taxOptions` on `GET /workspace-data/products-services`).
 *   - AC2/AC3: per-line treatment, VAT-exclusive price and ordinary discount
 *     are priced by the server; CWT lowers the amount due while gross, VATable
 *     sales and output VAT stay the same.
 *   - AC5: without write authority, a forced preview carrying tax changes is
 *     403, writes no invoice and is audited once without the body.
 *
 * A new file: AGENTS.md keeps existing test files unmodified. Runs only
 * through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"
const PREVIEW = "/sales-invoice-official-receipt/totals-preview"
const PREVIEW_PATH = "/api/v1/sales-invoice-official-receipt/totals-preview"

type TaxOption = { id: string; code: string; taxType: string; rate: string }

describe("Invoice tax, discount and withholding review (INV-9, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let base: Record<string, unknown>
	let line: Record<string, unknown>
	let taxes: TaxOption[] = []
	let firstAuditId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
		await backend.start()
		api = await backend.signIn(demoAccount(ADMIN))
		const list = await api.call("GET", INVOICES)
		const seed =
			(list.json as any[]).find(row => row.status === "posted") ?? (list.json as any[])[0]
		const detail = (await api.call("GET", `${INVOICES}/${seed.id}`)).json
		taxes = (await api.call("GET", "/workspace-data/products-services")).json.taxOptions
		line = {
			productServiceId: detail.lineItems[0].productServiceId,
			description: "INV-9 line",
			quantity: "1",
			unitPrice: "1120.00",
			vatInclusive: true,
		}
		base = {
			companyId: detail.companyId,
			branchId: detail.branchId,
			customerId: detail.customerId,
			transactionDate: new Date().toISOString().slice(0, 10),
			documentType: "sales_invoice",
			salesType: "cash",
			lineItems: [line],
		}
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const taxOf = (taxType: string) => {
		const tax = taxes.find(t => t.taxType === taxType)
		if (!tax) throw new Error(`The demo company has no active ${taxType} tax configuration.`)
		return Number(tax.id)
	}
	const preview = (body: Record<string, unknown>) => api.call("POST", PREVIEW, body)

	it("AC1: the tax treatments offered are the company's active tax configurations", async () => {
		const active = await db.query(
			`SELECT id::text AS id FROM tax_configurations
			 WHERE company_id = $1 AND is_active = true ORDER BY code`,
			[base.companyId]
		)
		expect(taxes.map(t => t.id).sort()).toEqual(active.rows.map(r => r.id).sort())
		for (const tax of taxes) expect(tax.rate).toMatch(/^\d+(\.\d+)?$/)
	})

	it("AC2: a VAT-exclusive line, an exempt line and a discount are priced by the server", async () => {
		const answer = await preview({
			...base,
			lineItems: [
				{ ...line, unitPrice: "1000.00", vatInclusive: false, taxConfigId: taxOf("vatable") },
				{ ...line, unitPrice: "500.00", taxConfigId: taxOf("vat_exempt"), discountAmount: "50.00" },
			],
		})
		expect(answer.status).toBe(200)
		expect(answer.json).toMatchObject({
			preview: true,
			vatableAmount: "1000.00",
			outputVatAmount: "120.00",
			vatExemptAmount: "450.00",
			discountAmount: "50.00",
		})
		expect(answer.json.lines.map((l: any) => l.taxType)).toEqual(["vatable", "vat_exempt"])
	})

	it("AC3: CWT lowers the amount due; gross, VATable sales and output VAT stay the same", async () => {
		const body = { ...base, lineItems: [{ ...line, taxConfigId: taxOf("vatable") }] }
		const without = (await preview(body)).json
		const withCwt = (await preview({ ...body, withholdingTax: "10.00" })).json
		for (const key of ["grossAmount", "vatableAmount", "outputVatAmount", "netAmount"])
			expect(withCwt[key]).toBe(without[key])
		expect(withCwt.withholdingTax).toBe("10.00")
		expect(Number(withCwt.amountDue)).toBeCloseTo(Number(without.amountDue) - 10, 2)
	})

	it("AC3: CWT above the amount net of VAT is refused with the server's reason", async () => {
		const answer = await preview({
			...base,
			lineItems: [{ ...line, taxConfigId: taxOf("vatable") }],
			withholdingTax: "1050.00",
		})
		expect(answer.status).toBe(400)
		expect(messageOf(answer.json)).toMatch(/Withholding tax cannot exceed/)
	})

	it("AC5: without write authority a forced preview with tax changes is 403 and audited once", async () => {
		const staff = await backend.signIn(demoAccount(SOUTH_STAFF))
		const before = Number((await db.query("SELECT count(*) AS n FROM sales_invoice")).rows[0].n)
		const answer = await staff.call("POST", PREVIEW, {
			...base,
			lineItems: [{ ...line, taxConfigId: taxOf("vatable"), discountAmount: "12.00" }],
			withholdingTax: "10.00",
		})
		expect(answer.status).toBe(403)
		expect(Number((await db.query("SELECT count(*) AS n FROM sales_invoice")).rows[0].n)).toBe(
			before
		)
		const rows = (
			await db.query(
				`SELECT module, entity_name, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'sales-invoice' AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, staff.user.id, PREVIEW_PATH]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ entity_name: "Sales invoice preview" })
		expect(JSON.stringify(rows[0].new_values)).not.toContain("withholdingTax")
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
