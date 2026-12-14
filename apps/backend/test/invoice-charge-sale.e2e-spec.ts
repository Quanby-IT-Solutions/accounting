/**
 * INV-7: charge invoices with terms through `salesInvoices.create`, the same
 * route and write-register row (`invoice.create`, not replay-safe) as INV-6's
 * cash invoice, against the real backend and its IdempotencyInterceptor.
 *
 *   - AC1/AC3: a charge sale for a customer in good standing posts with its
 *     due date and terms; balance due equals the total; nothing is paid and
 *     no cash payment is recorded.
 *   - Register row: the same key and body replays the stored invoice; a
 *     changed body is a 409; one invoice per key.
 *   - AC2: a Blocked or Cash Only customer is refused with the server's
 *     reason and nothing is saved.
 *   - AC4: the preview and the posted invoice give the same totals.
 *   - AC5: without `invoice.post.write`, a forced charge create is 403 and
 *     audited once (`@AuditPageDenial` on create, entity "Sales invoice
 *     draft").
 *
 * A new file: AGENTS.md keeps existing test files unmodified. Runs only
 * through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"
const CREATE_PATH = "/api/v1/sales-invoice-official-receipt/invoices"

describe("Charge invoices with terms (INV-7, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let base: Record<string, unknown>
	let firstAuditId = 0
	const customers: Record<"good" | "cashOnly" | "blocked", number> = {
		good: 0,
		cashOnly: 0,
		blocked: 0,
	}

	async function customerWith(arStatus: string) {
		const customerNo = `INV7-${randomUUID().slice(0, 8)}`
		const saved = await api.call("POST", "/workspace-data/customers", {
			mode: "create",
			status: "Active",
			customerNo,
			type: "Company",
			name: `INV-7 ${arStatus} buyer`,
			tin: "123-456-789-00000",
			email: "",
			phone: "",
			address: "Charge Street",
			creditLimit: "50000.00",
			arStatus,
		})
		expect(saved.status).toBeLessThan(300)
		const row = await db.query("SELECT id FROM customers WHERE customer_no = $1", [customerNo])
		return Number(row.rows[0].id)
	}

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
		const line = detail.lineItems[0]
		customers.good = await customerWith("Good Standing")
		customers.cashOnly = await customerWith("Cash Only")
		customers.blocked = await customerWith("Blocked")
		base = {
			companyId: detail.companyId,
			branchId: detail.branchId,
			transactionDate: new Date().toISOString().slice(0, 10),
			documentType: "sales_invoice",
			salesType: "credit",
			dueDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
			terms: "Net 30",
			lineItems: [
				{
					productServiceId: line.productServiceId,
					description: line.description,
					quantity: "2",
					unitPrice: "150.00",
					vatInclusive: true,
				},
			],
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

	const charge = (customerId: number, notes = `INV7 ${randomUUID()}`) => ({
		...base,
		customerId,
		notes,
	})
	const invoicesWithNotes = async (notes: unknown) =>
		Number(
			(await db.query("SELECT count(*) AS n FROM sales_invoice WHERE notes = $1", [notes])).rows[0]
				.n
		)

	it("AC1, AC3: a charge sale posts with its due date and terms; balance equals the total; nothing is paid", async () => {
		const body = charge(customers.good)
		const created = await api.call("POST", INVOICES, body, { "idempotency-key": randomUUID() })
		expect(created.status).toBe(200)
		expect(created.json).toMatchObject({
			status: "posted",
			salesType: "credit",
			dueDate: base.dueDate,
			terms: "Net 30",
			paymentStatus: "unpaid",
			amountPaid: "0.00",
		})
		expect(created.json.balanceDue).toBe(created.json.totalAmountDue)
		const payments = await db.query(
			"SELECT count(*) AS n FROM sales_payments WHERE sales_invoice_id = $1",
			[created.json.id]
		)
		expect(Number(payments.rows[0].n)).toBe(0)
		const detail = (await api.call("GET", `${INVOICES}/${created.json.id}`)).json
		expect(detail.balanceDue).toBe(detail.totalAmountDue)
		expect(detail.paymentStatus).toBe("unpaid")
	})

	it("register row: the same key replays the stored charge invoice; a changed body is a 409", async () => {
		const body = charge(customers.good)
		const headers = { "idempotency-key": randomUUID() }
		const first = await api.call("POST", INVOICES, body, headers)
		expect(first.status).toBe(200)
		const replay = await api.call("POST", INVOICES, body, headers)
		expect(replay.status).toBe(200)
		expect(replay.json.id).toBe(first.json.id)
		expect(replay.json.invoiceNo).toBe(first.json.invoiceNo)
		const changed = await api.call("POST", INVOICES, { ...body, terms: "Net 60" }, headers)
		expect(changed.status).toBe(409)
		expect(messageOf(changed.json)).toMatch(/different details/)
		expect(await invoicesWithNotes(body.notes)).toBe(1)
	})

	it.each([
		["Blocked", "blocked", /blocked customer/],
		["Cash Only", "cashOnly", /Cash Only/],
	] as const)(
		"AC2: a %s customer is refused with the server's reason; nothing is saved",
		async (_, key, reason) => {
			const body = charge(customers[key])
			const preview = await api.call("POST", "/sales-invoice-official-receipt/totals-preview", body)
			expect(preview.status).toBe(400)
			expect(messageOf(preview.json)).toMatch(reason)
			const refused = await api.call("POST", INVOICES, body, { "idempotency-key": randomUUID() })
			expect(refused.status).toBe(400)
			expect(messageOf(refused.json)).toMatch(reason)
			expect(await invoicesWithNotes(body.notes)).toBe(0)
		}
	)

	it("AC2: a cash sale for the Cash Only customer still posts", async () => {
		const { dueDate: _d, terms: _t, ...cash } = charge(customers.cashOnly)
		const created = await api.call("POST", INVOICES, { ...cash, salesType: "cash" })
		expect(created.status).toBe(200)
		expect(created.json.status).toMatch(/posted|paid/)
	})

	it("AC4: the preview and the posted charge invoice give the same totals", async () => {
		const body = charge(customers.good)
		const preview = (await api.call("POST", "/sales-invoice-official-receipt/totals-preview", body))
			.json
		const created = (await api.call("POST", INVOICES, body)).json
		for (const key of ["grossAmount", "vatableAmount", "outputVatAmount", "netAmount"]) {
			expect(created[key]).toBe(preview[key])
		}
		expect(created.totalAmountDue).toBe(preview.amountDue)
	})

	it("AC5: without invoice.post.write a forced charge create is 403 and audited once", async () => {
		const staff = await backend.signIn(demoAccount(SOUTH_STAFF))
		const body = charge(customers.good)
		const denied = await staff.call("POST", INVOICES, body, { "idempotency-key": randomUUID() })
		expect(denied.status).toBe(403)
		expect(await invoicesWithNotes(body.notes)).toBe(0)
		const rows = (
			await db.query(
				`SELECT action, module, entity_name, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'sales-invoice' AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, staff.user.id, CREATE_PATH]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ module: "sales-invoice", entity_name: "Sales invoice draft" })
		expect(JSON.stringify(rows[0].new_values)).not.toContain("Net 30")
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
