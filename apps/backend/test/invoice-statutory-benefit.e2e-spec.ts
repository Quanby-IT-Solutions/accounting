/**
 * INV-10: a verified statutory benefit on the invoice preview
 * (`salesInvoices.previewTotals`), against the real backend.
 *
 *   - AC2: a benefit without the verified beneficiary's address is refused
 *     with the server's reason, and nothing is saved.
 *   - AC5: without write authority, a forced preview carrying a benefit is
 *     403, writes no invoice and is audited once without the body (no
 *     beneficiary ID or evidence in the audit row).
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

const VERIFICATION = {
	identityVerified: true,
	personalUseVerified: true,
	evidenceReference: "INV-10 e2e: synthetic ID sighted",
	scPwd20DocumentsVerified: true,
}

describe("Invoice statutory benefit (INV-10, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let base: Record<string, unknown>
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
		base = {
			companyId: detail.companyId,
			branchId: detail.branchId,
			customerId: detail.customerId,
			transactionDate: new Date().toISOString().slice(0, 10),
			documentType: "sales_invoice",
			salesType: "cash",
			lineItems: [
				{
					productServiceId: detail.lineItems[0].productServiceId,
					description: "INV-10 line",
					quantity: "1",
					unitPrice: "1120.00",
					vatInclusive: true,
				},
			],
			beneficiaryIdType: "senior_citizen",
			beneficiaryIdNo: "SC-INV10-E2E-0001",
			discountBeneficiaryName: "Synthetic Senior Buyer",
			statutoryBenefitVerification: VERIFICATION,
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

	const invoiceCount = async () =>
		Number((await db.query("SELECT count(*) AS n FROM sales_invoice")).rows[0].n)

	it("AC2: a benefit without the beneficiary's address is refused with the reason", async () => {
		const before = await invoiceCount()
		const answer = await api.call("POST", PREVIEW, base)
		expect(answer.status).toBe(400)
		expect(messageOf(answer.json)).toMatch(
			/Record the verified beneficiary category, ID, name and address/
		)
		expect(await invoiceCount()).toBe(before)
	})

	it("AC5: without write authority a forced benefit preview is 403 and audited once", async () => {
		const staff = await backend.signIn(demoAccount(SOUTH_STAFF))
		const before = await invoiceCount()
		const answer = await staff.call("POST", PREVIEW, {
			...base,
			discountBeneficiaryAddress: "1 Synthetic Street, Legazpi City",
		})
		expect(answer.status).toBe(403)
		expect(await invoiceCount()).toBe(before)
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
		const audited = JSON.stringify(rows[0].new_values)
		expect(audited).not.toContain("SC-INV10-E2E-0001")
		expect(audited).not.toContain("synthetic ID sighted")
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
