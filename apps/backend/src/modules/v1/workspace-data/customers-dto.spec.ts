import { PgDialect } from "drizzle-orm/pg-core"

import { CustomerSaveSchema } from "@repo/contracts/src/customer-dto"
import { createDBClient } from "@repo/db/client"

import { POST } from "./customers"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

// SET-7: the published customer DTO and the rules the web form had alone.
const session = { user: { id: "user-a" } }
const request = (body: unknown) =>
	new Request("http://backend/customers", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})

// Today's web bodies, verbatim in shape.
const customersPageCreate = {
	status: "Active",
	type: "Company",
	arStatus: "Good Standing",
	creditLimit: "0.00",
	customerNo: "CUST-2026-001",
	name: "Buyer Inc.",
	tin: "123-456-789-00000",
	email: "buyer@example.com",
	phone: "+63 912 345 6789",
	address: "Legazpi City",
	notes: "",
	mode: "create",
}
const customersPageEdit = {
	id: "17",
	referenceNo: "CUST-2026-0001",
	status: "Active",
	customerNo: "CUST-17",
	type: "Company",
	name: "Saved customer",
	tin: "123-456-789",
	email: "customer@example.com",
	phone: "",
	address: "Saved address",
	creditLimit: "5000.00",
	arStatus: "Watchlist",
	isProtected: "No",
	notes: "",
	mode: "edit",
}
const salesInvoiceManualCustomer = {
	mode: "create",
	status: "Active",
	customerNo: "MAN-1765353600000",
	type: "Company",
	name: "Typed buyer",
	tin: "000-111-222-00000",
	email: "",
	phone: "",
	address: "Typed address",
	creditLimit: "0.00",
	arStatus: "Cash Only",
	isProtected: "No",
	notes: "Created from Sales Invoice manual customer entry.",
}
const walkInRecord = {
	id: "5",
	referenceNo: "CUST-2026-0001",
	status: "Active",
	customerNo: "WALK-IN",
	type: "Walk-in",
	name: "Walk-in Customer",
	tin: "",
	email: "",
	phone: "",
	address: "",
	creditLimit: "0.00",
	arStatus: "Cash Only",
	isProtected: "Yes",
	notes: "",
	mode: "edit",
}

function fixture(existing: Record<string, unknown> = { isProtected: false }) {
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
		if (query.sql.includes('SELECT is_protected AS "isProtected"')) return [existing]
		if (query.sql.includes("UPDATE customers")) return [{ id: 17 }]
		if (query.sql.includes("INSERT INTO customers")) return [{ id: 42 }]
		return []
	})
	const insert = jest.fn(() => ({ values: () => Promise.resolve() }))
	jest.mocked(createDBClient).mockReturnValue({ execute, insert } as never)
	const writes = () =>
		queries.filter(query => /INSERT INTO customers|UPDATE customers/.test(query.sql))
	return { queries, writes }
}

describe("customer DTO (SET-7)", () => {
	it.each([
		["the Customers page create", customersPageCreate],
		["the Customers page edit (full record back)", customersPageEdit],
		["the Sales Invoice manual customer", salesInvoiceManualCustomer],
		["the walk-in record saved unchanged", walkInRecord],
	])("accepts today's web body: %s", (_name, body) => {
		expect(CustomerSaveSchema.safeParse(body).success).toBe(true)
	})

	it.each([
		["customerNo", { customerNo: "  " }, "Customer number is required."],
		["name", { name: "" }, "Customer name is required."],
		["tin", { tin: "" }, "TIN is required."],
		["address", { address: " " }, "Address is required."],
		["creditLimit", { creditLimit: "-1.00" }, "Credit limit must be zero or a positive amount."],
		["creditLimit", { creditLimit: "abc" }, "Credit limit must be zero or a positive amount."],
		["type", { type: "Reseller" }, "Select a valid customer type."],
		["arStatus", { arStatus: "Frozen" }, "Select a valid AR status."],
		["status", { status: "Deleted" }, "Select a valid customer status."],
	])("refuses a bad %s with 400 and writes nothing", async (field, change, message) => {
		const { writes } = fixture()
		const response = await POST(session, request({ ...customersPageCreate, ...change }))
		expect(response.status).toBe(400)
		expect(await response.json()).toEqual({ message, field })
		expect(writes()).toHaveLength(0)
	})

	it("a walk-in customer needs no TIN or address", async () => {
		const { writes } = fixture()
		const body = { ...customersPageCreate, type: "Walk-in", tin: "", address: "" }
		expect((await POST(session, request(body))).status).toBe(200)
		expect(writes()).toHaveLength(1)
	})

	it("stores the parsed values: trimmed text, empty credit limit as 0", async () => {
		const { writes } = fixture()
		const body = { ...customersPageCreate, name: "  Buyer Inc.  ", creditLimit: "" }
		expect((await POST(session, request(body))).status).toBe(200)
		const insert = writes()[0]!
		expect(insert.params).toContain("Buyer Inc.")
		expect(insert.params).toContain("0")
	})

	it("never creates a protected record", async () => {
		const { writes } = fixture()
		const response = await POST(session, request({ ...customersPageCreate, isProtected: "Yes" }))
		expect(response.status).toBe(400)
		expect(writes()).toHaveLength(0)
		fixture()
		const plain = await POST(session, request(salesInvoiceManualCustomer))
		expect(plain.status).toBe(200)
	})

	it("a duplicate customer number is refused by the company's unique index", async () => {
		const execute = jest.fn(async statement => {
			const query = new PgDialect().sqlToQuery(statement)
			if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
			if (query.sql.includes("INSERT INTO customers"))
				throw Object.assign(new Error("insert failed"), {
					cause: new Error(
						'duplicate key value violates unique constraint "customers_company_no_idx"'
					),
				})
			return []
		})
		jest.mocked(createDBClient).mockReturnValue({ execute, insert: jest.fn() } as never)
		const response = await POST(session, request(customersPageCreate))
		expect(response.status).toBe(409)
		expect(((await response.json()) as { message: string }).message).toContain(
			"Customer number already exists"
		)
	})

	describe("the protected walk-in record (AC2)", () => {
		const saved = {
			isProtected: true,
			customerNo: "WALK-IN",
			type: "walk_in",
			name: "Walk-in Customer",
		}

		it("saves unchanged identity with other edits", async () => {
			const { writes } = fixture(saved)
			const body = { ...walkInRecord, notes: "Front desk", creditLimit: "0.00" }
			expect((await POST(session, request(body))).status).toBe(200)
			expect(writes()).toHaveLength(1)
		})

		it.each([
			["customerNo", { customerNo: "WALK-IN-2" }],
			["type", { type: "Company", tin: "1", address: "x" }],
			["name", { name: "Renamed" }],
		])("refuses a change to %s with 409", async (field, change) => {
			const { writes } = fixture(saved)
			const response = await POST(session, request({ ...walkInRecord, ...change }))
			expect(response.status).toBe(409)
			expect(((await response.json()) as { field: string }).field).toBe(field)
			expect(writes()).toHaveLength(0)
		})

		it.each(["Archived", "Draft", "For Review"])("can't be set to %s", async status => {
			const { writes } = fixture(saved)
			expect((await POST(session, request({ ...walkInRecord, status }))).status).toBe(409)
			expect(writes()).toHaveLength(0)
		})
	})
})
