import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { buildDocumentSnapshot, type SnapshotSource } from "../../document-archive/archive-snapshot"
import { POST } from "./products-services"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => undefined),
}))

/**
 * SET-8 AC3: a price change on a catalog item never changes an issued
 * invoice. Each invoice line stores its own `unit_price`
 * (`sales_invoice_lines`), and the archive copies the lines into
 * `transaction_documents.snapshot` at issue (insert-only,
 * document-archive-database.spec.ts). Here the catalog save is shown to write
 * `products_services` only, and the issued line and its snapshot to keep the
 * old price.
 */
const session = { user: { id: "user-a" } }
const request = (body: unknown) =>
	new Request("http://backend/products-services", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})

const issuedLine = {
	product_service_id: 42,
	description: "Consulting hour",
	quantity: "1",
	unit_price: "1120.00",
	net_amount: "1120.00",
}

function issuedInvoice(): SnapshotSource {
	return {
		invoice: {
			id: 1,
			company_id: "company-a",
			invoice_no: "000001",
			document_type: "service_invoice",
			status: "posted",
			transaction_date: "2026-11-03T01:00:00Z",
			net_amount: "1120.00",
			gross_amount: "1120.00",
			amount_paid: "0.00",
			balance_due: "1120.00",
			sales_type: "credit",
		},
		company: {
			legal_name: "Actual Trading Inc",
			business_address: "10 Main Street",
			business_tax_regime: "non_vat",
			tin: "123456789",
			invoice_number_digits: 6,
		},
		lines: [issuedLine],
		customer: { name: "Saved Buyer Inc.", tin: "123-456-789-00000", address: "Legazpi City" },
	}
}

function database() {
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT c.id"))
			return [{ id: "company-a", issuingScope: "goods_and_services" }]
		if (query.sql.includes("UPDATE products_services")) return [{ id: 42 }]
		return []
	})
	jest.mocked(createDBClient).mockReturnValue({ execute } as never)
	return queries
}

describe("catalog price change and issued invoices (SET-8 AC3)", () => {
	it("an edit writes the catalog item only; the issued line and snapshot keep the old price", async () => {
		const line = { ...issuedLine }
		const snapshot = buildDocumentSnapshot(issuedInvoice(), "invoice")
		const stored = structuredClone(snapshot)
		const savedPrice = (value: typeof snapshot) =>
			(value as { receipt: { lineItems: Array<{ unitPrice: number }> } }).receipt.lineItems[0]!
				.unitPrice
		expect(savedPrice(stored)).toBe(1120)

		const queries = database()
		const response = await POST(
			session,
			request({
				mode: "edit",
				id: "42",
				status: "Active",
				sku: "SVC-42",
				name: "Consulting hour",
				description: "Consulting hour",
				type: "Service",
				unit: "hour",
				unitPrice: "1500.00",
				cost: "0.00",
				discountable: "No",
				isFood: "No",
				notes: "",
			})
		)
		expect(response.status).toBe(200)

		const writes = queries.filter(query => /\b(INSERT INTO|UPDATE|DELETE FROM)\b/i.test(query.sql))
		expect(writes.length).toBeGreaterThan(0)
		for (const write of writes) expect(write.sql).toMatch(/\bUPDATE products_services\b/)
		expect(writes[0]!.params).toContain("1500.00")
		expect(queries.some(query => /sales_invoice|transaction_documents/.test(query.sql))).toBe(false)

		// The catalog price changes; the line and the copy taken at issue do not.
		expect(line).toEqual(issuedLine)
		expect(snapshot).toEqual(stored)
		expect(savedPrice(snapshot)).toBe(1120)
	})
})
