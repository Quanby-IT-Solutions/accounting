import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GET, POST_COUNT } from "./inventory-listing"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

const actor = { user: { id: "actor-a" } }
const company = { id: "company-a", name: "Company A", tin: "123", allowed: true }
const getRequest = () =>
	new Request("http://backend/products-services/inventory-listing?asOf=2026-10-16")
const countRequest = (extra = {}) =>
	new Request("http://backend/products-services/inventory-counts", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			productServiceId: 9,
			countedOn: "2026-10-16",
			quantity: "2.50",
			unitCost: "12.00",
			expectedUnit: "each",
			expectedInventoryAccountId: 30,
			...extra,
		}),
	})
const dialect = new PgDialect()
function query(call: unknown) {
	return dialect.sqlToQuery(call as Parameters<PgDialect["sqlToQuery"]>[0])
}
function fixture() {
	const execute = jest.fn()
	const tx = { execute: jest.fn() }
	const transaction = jest.fn(
		async (work: (value: typeof tx) => Promise<unknown>, _config?: unknown) => work(tx)
	)
	jest
		.mocked(createDBClient)
		.mockReturnValue({ execute, transaction } as unknown as ReturnType<typeof createDBClient>)
	return { execute, tx, transaction }
}

beforeEach(() => {
	jest.useFakeTimers().setSystemTime(new Date("2026-10-17T01:00:00Z"))
	jest.clearAllMocks()
})
afterEach(() => jest.useRealTimers())

describe("inventory report access and scoped accounting query", () => {
	it("requires authentication before reading inventory", async () => {
		const db = fixture()
		expect((await GET(null, getRequest())).status).toBe(401)
		expect(db.execute).not.toHaveBeenCalled()
	})
	it("rejects suspended/unauthorized users before company data queries", async () => {
		const db = fixture()
		db.execute.mockResolvedValueOnce({ rows: [{ ...company, allowed: false }] })
		expect((await GET(actor, getRequest())).status).toBe(403)
		expect(db.execute).toHaveBeenCalledTimes(1)
		expect(query(db.execute.mock.calls[0]![0]).sql).toContain("NOT u.is_suspended")
	})
	it("requires a configured company and rejects invalid report dates", async () => {
		const db = fixture()
		db.execute.mockResolvedValueOnce({ rows: [{ ...company, id: null }] })
		expect((await GET(actor, getRequest())).status).toBe(409)
		expect((await GET(actor, new Request("http://backend/?asOf=2026-02-30"))).status).toBe(400)
		expect(db.execute).toHaveBeenCalledTimes(1)
	})
	it("loads tenant-scoped dated counts and canonical cumulative postings, including setup openings and reversal history", async () => {
		const db = fixture()
		db.execute.mockResolvedValueOnce({ rows: [company] })
		db.tx.execute.mockResolvedValue({ rows: [] })
		const result = await GET(actor, getRequest())
		expect(result.status).toBe(200)
		expect(db.transaction.mock.calls[0]?.[1]).toEqual({
			isolationLevel: "repeatable read",
			accessMode: "read only",
		})
		const products = query(db.tx.execute.mock.calls[0]![0])
		expect(products.sql).toContain("c.counted_on <=")
		expect(products.sql).toContain("ORDER BY c.counted_on DESC")
		expect(products.sql).toContain("p.type = 'product'")
		expect(products.sql).toContain("AND (p.created_at <")
		expect(products.sql).toContain("OR ic.id IS NOT NULL)")
		expect(products.params).toContain("company-a")
		const ledger = query(db.tx.execute.mock.calls[1]![0])
		expect(ledger.sql).toContain("gl_journal_entries je JOIN gl_journal_entry_lines")
		expect(ledger.sql).toContain("finance_chart_accounts f ON f.account_code = rc.code")
		expect(ledger.sql).toContain("je.status IN ('Posted', 'Reversed')")
		expect(ledger.sql).toContain("je.company_id IS NULL AND je.reference_no =")
		expect(ledger.sql).toContain("creator.company_id =")
		expect(ledger.sql).toContain("ca.account_type = 'asset' AND ca.is_posting_account = true")
		expect(ledger.sql).toContain("ca.account_name ~*")
		expect(ledger.sql).toContain("raw materials|finished goods")
		expect(ledger.params).toContain("JE-SETUP-COMPANYA")
		expect(
			ledger.params.some(
				value => value instanceof Date && value.toISOString() === "2026-10-16T16:00:00.000Z"
			)
		).toBe(true)
		expect(ledger.sql).not.toContain("je.fiscal_year =")
	})
})

describe("inventory count persistence", () => {
	it("requires login and valid decimal input before opening a transaction", async () => {
		const db = fixture()
		expect((await POST_COUNT(null, countRequest())).status).toBe(401)
		expect((await POST_COUNT(actor, countRequest({ quantity: "-2" }))).status).toBe(400)
		expect(db.transaction).not.toHaveBeenCalled()
	})
	it("rejects malformed JSON without reading or changing records", async () => {
		const db = fixture()
		const malformed = new Request("http://backend/products-services/inventory-counts", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{broken",
		})
		expect((await POST_COUNT(actor, malformed)).status).toBe(400)
		expect(db.execute).not.toHaveBeenCalled()
		expect(db.transaction).not.toHaveBeenCalled()
	})
	it("does not save another company's product or a service", async () => {
		const db = fixture()
		db.execute.mockResolvedValue({ rows: [company] })
		db.tx.execute.mockResolvedValueOnce({ rows: [] })
		expect((await POST_COUNT(actor, countRequest())).status).toBe(404)
		expect(db.tx.execute).toHaveBeenCalledTimes(1)
		const product = query(db.tx.execute.mock.calls[0]![0])
		expect(product.sql).toContain("p.company_id =")
		expect(product.sql).toContain("p.type = 'product'")
		expect(product.sql).toContain("FOR UPDATE OF p")
		expect(product.params).toEqual([9, "company-a"])
	})
	it.each([
		{ unit: "box", inventoryAccountId: 30 },
		{ unit: "each", inventoryAccountId: 31 },
		{ unit: "each", inventoryAccountId: null },
	])(
		"returns a conflict without writing if the displayed product unit or account has changed: %j",
		async product => {
			const db = fixture()
			db.execute.mockResolvedValue({ rows: [company] })
			db.tx.execute.mockResolvedValueOnce({ rows: [{ id: 9, ...product }] })
			const response = await POST_COUNT(actor, countRequest())
			expect(response.status).toBe(409)
			expect(((await response.json()) as { message: string }).message).toContain(
				"Refresh the listing"
			)
			expect(db.tx.execute).toHaveBeenCalledTimes(1)
		}
	)
	it.each([null, { id: 7, quantity: "1.0000" }])(
		"upserts a count with captured mapping and an atomic before/after audit",
		async previous => {
			const db = fixture()
			db.execute.mockResolvedValue({ rows: [company] })
			db.tx.execute
				.mockResolvedValueOnce({
					rows: [
						{
							id: 9,
							unit: "each",
							inventoryAccountId: 30,
							inventoryAccountCode: "1300",
							inventoryAccountName: "Inventory",
						},
					],
				})
				.mockResolvedValueOnce({ rows: previous ? [previous] : [] })
				.mockResolvedValueOnce({ rows: [{ id: 7, quantity: "2.5000", unit_cost: "12.00" }] })
				.mockResolvedValueOnce({ rows: [] })
			const response = await POST_COUNT(actor, countRequest())
			expect(response.status).toBe(200)
			expect(db.transaction).toHaveBeenCalledTimes(1)
			const save = query(db.tx.execute.mock.calls[2]![0])
			expect(save.sql).toContain(
				"ON CONFLICT (company_id, product_service_id, counted_on) DO UPDATE"
			)
			expect(save.sql).toContain("updated_by_id = EXCLUDED.updated_by_id")
			expect(save.sql).not.toContain("created_by_id = EXCLUDED.created_by_id")
			expect(save.params).toEqual(
				expect.arrayContaining(["company-a", "actor-a", "1300", "2.50", "12.00"])
			)
			const audit = query(db.tx.execute.mock.calls[3]![0])
			expect(audit.sql).toContain("INSERT INTO audit_logs")
			expect(audit.params).toContain(previous ? "update" : "create")
			expect(audit.params).toContain(previous ? JSON.stringify(previous) : null)
			expect(
				db.tx.execute.mock.calls.some(call =>
					query(call[0]).sql.includes("INSERT INTO gl_journal_entries")
				)
			).toBe(false)
		}
	)
})
