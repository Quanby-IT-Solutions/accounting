import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GET, POST } from "./customers"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

const session = { user: { id: "user-a" } }
const request = (body: Record<string, unknown>) =>
	new Request("http://backend/customers", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
const draft = {
	id: "17",
	customerNo: "CUST-17",
	type: "Company",
	name: "Saved customer",
	tin: "123-456-789",
	email: "customer@example.com",
	phone: "+63 900 000 0000",
	address: "Updated address",
	creditLimit: "5000.00",
	arStatus: "Watchlist",
	notes: "Updated notes",
}

function fixture(initial: Record<string, unknown> = {}) {
	const state: Record<string, unknown> = {
		...draft,
		type: "company",
		arStatus: "watchlist",
		isProtected: false,
		isActive: true,
		status: null,
		...initial,
	}
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
		if (query.sql.includes('SELECT is_protected AS "isProtected"'))
			return [{ isProtected: state.isProtected }]
		if (query.sql.includes("UPDATE customers")) {
			if (query.params.at(-2) !== 17) return []
			const columnNames: Record<string, string> = {
				customer_no: "customerNo",
				credit_limit: "creditLimit",
				ar_status: "arStatus",
				is_active: "isActive",
				updated_at: "updatedAt",
			}
			const set = query.sql.split("SET")[1]?.split("WHERE")[0] ?? ""
			for (const match of set.matchAll(/(\w+)\s*=\s*\$(\d+)/g)) {
				const column = match[1]!
				state[columnNames[column] ?? column] = query.params[Number(match[2]) - 1]
			}
			return [{ id: 17 }]
		}
		if (query.sql.includes("INSERT INTO customers")) return []
		return [state]
	})
	const audits: Record<string, unknown>[] = []
	const insert = jest.fn(() => ({
		values: (value: Record<string, unknown>) => {
			audits.push(value)
			return Promise.resolve()
		},
	}))
	jest.mocked(createDBClient).mockReturnValue({ execute, insert } as never)
	return { state, queries, execute, audits }
}

describe("customer setup persistence", () => {
	it.each(["Draft", "Active", "For Review", "Archived"])(
		"persists every editable field and %s status through an authoritative read",
		async status => {
			const { queries } = fixture()
			const response = await POST(session, request({ ...draft, mode: "edit", status }))
			expect(response.status).toBe(200)
			const loaded = await GET(session)
			expect(await loaded.json()).toMatchObject({ records: [{ ...draft, status }] })
			const update = queries.find(query => query.sql.includes("UPDATE customers"))!
			expect(update.sql).toContain("status       =")
			expect(update.sql).toContain("AND company_id =")
			expect(update.params.at(-1)).toBe("company-a")
			expect(update.params).toContain(status.toLowerCase().replace(/ /g, "_"))
		}
	)

	it.each([
		[true, "Active"],
		[false, "Archived"],
	])(
		"preserves legacy is_active=%s records without rewriting their fields",
		async (active, status) => {
			const { execute, state } = fixture({ isActive: active })
			const original = { ...state }
			expect(await (await GET(session)).json()).toMatchObject({ records: [{ status }] })
			expect(state).toEqual(original)
			expect(execute).toHaveBeenCalledTimes(2)
		}
	)

	it("clears optional editable fields and keeps non-active records unavailable for invoicing", async () => {
		const { state } = fixture()
		const response = await POST(
			session,
			request({ ...draft, mode: "edit", status: "For Review", notes: "", phone: "", email: "" })
		)
		expect(response.status).toBe(200)
		expect(state).toMatchObject({
			status: "for_review",
			isActive: false,
			notes: null,
			phone: "",
			email: "",
		})
	})

	it.each(["Draft", "For Review", "Archived"])(
		"blocks deactivating a protected customer as %s",
		async status => {
			const { queries } = fixture({ isProtected: true })
			expect((await POST(session, request({ ...draft, mode: "edit", status }))).status).toBe(409)
			expect(queries.some(query => query.sql.includes("UPDATE customers"))).toBe(false)
		}
	)

	it("rejects a record outside the company without reporting a successful save", async () => {
		const { queries } = fixture()
		expect(
			(await POST(session, request({ ...draft, id: "99", mode: "edit", status: "Active" }))).status
		).toBe(404)
		expect(queries.at(-1)?.params.slice(-2)).toEqual([99, "company-a"])
	})

	it.each(["Draft", "Active", "For Review", "Archived"])(
		"inserts %s with explicit lifecycle and posting eligibility",
		async status => {
			const { queries, audits } = fixture()
			expect((await POST(session, request({ ...draft, mode: "create", status }))).status).toBe(200)
			expect(audits[0]).toMatchObject({
				action: "create",
				module: "customers",
				companyId: "company-a",
				newValues: expect.objectContaining({ tin: "••••••", email: "••••••" }),
			})
			const insert = queries.find(query => query.sql.includes("INSERT INTO customers"))!
			expect(insert.sql).toContain("is_active, status")
			expect(insert.params).toContain(status.toLowerCase().replace(/ /g, "_"))
			expect(insert.params[12]).toBe(status === "Active")
		}
	)

	it("rejects unknown statuses instead of silently replacing them", async () => {
		const { queries } = fixture()
		expect(
			(await POST(session, request({ ...draft, status: "Unknown", mode: "edit" }))).status
		).toBe(400)
		expect(queries.some(query => /INSERT|UPDATE/.test(query.sql))).toBe(false)
	})

	it("requires authentication before opening a database connection", async () => {
		jest.mocked(createDBClient).mockClear()
		expect((await GET(null)).status).toBe(401)
		expect((await POST(null, request({}))).status).toBe(401)
		expect(createDBClient).not.toHaveBeenCalled()
	})
})
