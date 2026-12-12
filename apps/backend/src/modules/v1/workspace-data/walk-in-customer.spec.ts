import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { POST } from "./customers"
import { ensureWalkInCustomer } from "./walk-in-customer"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

// R2-F4: every company has one protected, Cash Only walk-in customer.
type Customer = {
	id: number
	customerNo: string
	type: string
	arStatus: string
	isProtected: boolean
}

function database(customers: Customer[] = []) {
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async (statement: any) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("is_protected = true AND type"))
			return customers.filter(c => c.isProtected && c.type === "walk_in")
		if (query.sql.includes("UPDATE customers")) {
			const found = customers.find(c => c.type === "walk_in" && c.customerNo === "WALK-IN")
			if (!found) return []
			Object.assign(found, { isProtected: true, arStatus: "cash_only" })
			return [{ id: found.id }]
		}
		if (query.sql.includes('customer_no AS "customerNo" FROM customers')) return customers
		if (query.sql.includes("INSERT INTO customers")) {
			const created = {
				id: customers.length + 1,
				customerNo: String(query.params[1]),
				type: "walk_in",
				arStatus: "cash_only",
				isProtected: true,
			}
			customers.push(created)
			return [{ id: created.id }]
		}
		return []
	})
	const db: any = {
		execute,
		transaction: jest.fn(async (work: (tx: any) => Promise<any>) => work(db)),
	}
	return { db, queries, customers }
}

describe("ensureWalkInCustomer", () => {
	beforeEach(() => jest.clearAllMocks())

	it("creates one protected Cash Only walk-in, and only once", async () => {
		const { db, queries, customers } = database()
		await expect(ensureWalkInCustomer(db, "company-a", "user-a")).resolves.toBe(true)
		await expect(ensureWalkInCustomer(db, "company-a", "user-a")).resolves.toBe(false)
		expect(customers).toEqual([
			expect.objectContaining({ customerNo: "WALK-IN", isProtected: true }),
		])
		const insert = queries.filter(q => q.sql.includes("INSERT INTO customers"))
		expect(insert).toHaveLength(1)
		expect(insert[0]!.sql).toContain("'cash_only', true, true, 'active'")
		expect(insert[0]!.sql).toContain("ON CONFLICT (company_id, customer_no) DO NOTHING")
		expect(queries.some(q => q.sql.includes("pg_advisory_xact_lock"))).toBe(true)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
	})

	it("protects a walk-in already saved as WALK-IN instead of adding another", async () => {
		const { db, customers } = database([
			{ id: 4, customerNo: "WALK-IN", type: "walk_in", arStatus: "watchlist", isProtected: false },
		])
		await ensureWalkInCustomer(db, "company-a", "user-a")
		expect(customers).toEqual([
			expect.objectContaining({ id: 4, isProtected: true, arStatus: "cash_only" }),
		])
	})

	it("takes the next number when an ordinary customer holds WALK-IN", async () => {
		const { db, customers } = database([
			{ id: 4, customerNo: "WALK-IN", type: "company", arStatus: "cash_only", isProtected: false },
		])
		await ensureWalkInCustomer(db, "company-a", "user-a")
		expect(customers.at(-1)).toMatchObject({ customerNo: "WALK-IN-2", isProtected: true })
	})
})

describe("the protected walk-in cannot be archived or changed", () => {
	const walkIn = {
		mode: "edit",
		id: "5",
		customerNo: "WALK-IN",
		type: "Walk-in",
		name: "Walk-in Customer",
		creditLimit: "0.00",
		arStatus: "Cash Only",
		status: "Active",
		isProtected: "Yes",
	}

	it.each([
		["archived", { status: "Archived" }],
		["moved off Cash Only", { arStatus: "Good Standing" }],
		["unprotected", { isProtected: "No" }],
		["renamed", { name: "Someone" }],
		["retyped", { type: "Individual", tin: "1", address: "x" }],
	])("is refused when %s, and writes nothing", async (_what, change) => {
		const queries: string[] = []
		const execute = jest.fn(async (statement: any) => {
			const { sql } = new PgDialect().sqlToQuery(statement)
			queries.push(sql)
			if (sql.includes("SELECT company_id")) return [{ id: "company-a" }]
			return [
				{ isProtected: true, customerNo: "WALK-IN", type: "walk_in", name: "Walk-in Customer" },
			]
		})
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const response = await POST(
			{ user: { id: "user-a" } },
			new Request("http://backend/customers", {
				method: "POST",
				body: JSON.stringify({ ...walkIn, ...change }),
			})
		)
		expect(response.status).toBe(409)
		expect(queries.some(sql => /UPDATE customers|INSERT INTO customers/.test(sql))).toBe(false)
	})
})
