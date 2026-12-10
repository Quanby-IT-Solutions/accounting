import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { buildDocumentSnapshot, type SnapshotSource } from "../../document-archive/archive-snapshot"
import { POST } from "./customers"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

/**
 * SET-7 AC3: an edit to a customer never changes an issued invoice's saved
 * buyer details. At issue, the archive copies the buyer's name, TIN and
 * address into `transaction_documents.snapshot` (`buildDocumentSnapshot`),
 * and that row is insert-only (document-archive-database.spec.ts). Here the
 * customer save is shown to write `customers` only, and the snapshot taken
 * before the edit to stay as it was.
 */
const session = { user: { id: "user-a" } }
const request = (body: unknown) =>
	new Request("http://backend/customers", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})

const savedBuyer = {
	id: 17,
	customer_no: "CUST-17",
	type: "company",
	name: "Saved Buyer Inc.",
	tin: "123-456-789-00000",
	address: "Saved address, Legazpi City",
	ar_status: "good_standing",
}

function issuedInvoice(customer: Record<string, unknown>): SnapshotSource {
	return {
		invoice: {
			id: 1,
			company_id: "company-a",
			customer_id: 17,
			invoice_no: "000001",
			document_type: "sales_invoice",
			status: "posted",
			transaction_date: "2026-11-03T01:00:00Z",
			net_amount: "1000.00",
			gross_amount: "1000.00",
			amount_paid: "0.00",
			balance_due: "1000.00",
			sales_type: "credit",
		},
		company: {
			legal_name: "Actual Trading Inc",
			business_address: "10 Main Street",
			business_tax_regime: "non_vat",
			tin: "123456789",
			invoice_number_digits: 6,
		},
		lines: [
			{ description: "Service", quantity: "1", unit_price: "1000.00", net_amount: "1000.00" },
		],
		customer,
	}
}

function database() {
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
		if (query.sql.includes('SELECT is_protected AS "isProtected"'))
			return [{ isProtected: false, customerNo: "CUST-17", type: "company", name: savedBuyer.name }]
		if (query.sql.includes("UPDATE customers")) return [{ id: 17 }]
		return []
	})
	const insert = jest.fn(() => ({ values: () => Promise.resolve() }))
	jest.mocked(createDBClient).mockReturnValue({ execute, insert } as never)
	return queries
}

describe("customer edit and issued invoices (SET-7 AC3)", () => {
	it("an edit writes the customer only; the issued invoice's snapshot keeps the saved buyer", async () => {
		const customer = { ...savedBuyer }
		const snapshot = buildDocumentSnapshot(issuedInvoice(customer), "invoice")
		const stored = structuredClone(snapshot)
		const buyer = JSON.stringify(stored)
		expect(buyer).toContain("Saved Buyer Inc.")
		expect(buyer).toContain("123-456-789-00000")
		expect(buyer).toContain("Saved address, Legazpi City")

		const queries = database()
		const response = await POST(
			session,
			request({
				mode: "edit",
				id: "17",
				status: "Active",
				customerNo: "CUST-17",
				type: "Company",
				name: "Renamed Buyer Corp.",
				tin: "999-888-777-00000",
				email: "",
				phone: "",
				address: "New address, Naga City",
				creditLimit: "0.00",
				arStatus: "Good Standing",
				notes: "",
			})
		)
		expect(response.status).toBe(200)

		const writes = queries.filter(query => /\b(INSERT INTO|UPDATE|DELETE FROM)\b/i.test(query.sql))
		expect(writes.length).toBeGreaterThan(0)
		for (const write of writes) expect(write.sql).toMatch(/\b(UPDATE|INSERT INTO) customers\b/)
		expect(queries.some(query => /transaction_documents|sales_invoice/.test(query.sql))).toBe(false)
		const update = writes.find(query => query.sql.includes("UPDATE customers"))!
		expect(update.params).toContain("Renamed Buyer Corp.")

		// The customer row changes; the copy taken at issue does not.
		Object.assign(customer, { name: "Renamed Buyer Corp.", tin: "999-888-777-00000" })
		expect(snapshot).toEqual(stored)
		expect(JSON.stringify(snapshot)).not.toContain("Renamed Buyer Corp.")
	})
})
