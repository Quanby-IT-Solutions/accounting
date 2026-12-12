import { PgDialect } from "drizzle-orm/pg-core"

import { ProductServiceSaveSchema } from "@repo/contracts/src/product-service-dto"
import { createDBClient } from "@repo/db/client"

import { POST } from "./products-services"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => undefined),
}))

// SET-8: the published product/service DTO and the rules the web form had alone.
const session = { user: { id: "user-a" } }
const request = (body: unknown) =>
	new Request("http://backend/products-services", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})

// Today's web bodies, verbatim in shape.
const pageCreate = {
	status: "Draft",
	type: "Product",
	unit: "",
	unitPrice: "120.00",
	cost: "80.00",
	discountable: "No",
	isFood: "No",
	name: "Rice 5kg",
	description: "Well-milled rice",
	sku: "RICE-5",
	barcode: "0123456789012",
	notes: "",
	mode: "create",
	quickCreate: false,
	statutoryDiscountClassification: null,
}
const pageEdit = {
	id: "42",
	referenceNo: "PS-2026-0001",
	status: "Active",
	taxCode: "",
	sku: "RICE-5",
	barcode: "0123456789012",
	name: "Rice 5kg",
	description: "Well-milled rice",
	type: "Product",
	unit: "sack",
	unitPrice: "125.50",
	cost: "80.00",
	discountable: "Yes",
	isFood: "No",
	notes: "",
	mode: "edit",
	quickCreate: false,
}
const archiveLegacyFee = {
	id: "43",
	referenceNo: "PS-2026-0002",
	status: "Archived",
	taxCode: "",
	sku: "FEE-1",
	barcode: "",
	name: "Processing fee",
	description: "Legacy fee",
	type: "Fee",
	unit: "",
	unitPrice: "50.00",
	cost: "0.00",
	discountable: "No",
	isFood: "No",
	notes: "",
	mode: "edit",
	quickCreate: false,
}
const invoiceQuickCreate = {
	status: "Active",
	type: "Service",
	unit: "",
	unitPrice: "1500.00",
	cost: "0.00",
	discountable: "No",
	isFood: "No",
	name: "Consulting hour",
	description: "Consulting hour",
	mode: "create",
	quickCreate: true,
}

function fixture() {
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT c.id"))
			return [{ id: "company-a", issuingScope: "goods_and_services" }]
		if (query.sql.includes("UPDATE products_services")) return [{ id: 42 }]
		if (query.sql.includes("INSERT INTO products_services")) return [{ id: 42 }]
		return []
	})
	jest.mocked(createDBClient).mockReturnValue({ execute } as never)
	const writes = () =>
		queries.filter(query =>
			/INSERT INTO products_services|UPDATE products_services/.test(query.sql)
		)
	return { queries, writes }
}

describe("product/service DTO (SET-8)", () => {
	it.each([
		["the Products and Services page create", pageCreate],
		["the page edit (full record back)", pageEdit],
		["the archive of a legacy Fee", archiveLegacyFee],
		["the invoice editor's quick create", invoiceQuickCreate],
	])("accepts today's web body: %s", async (_name, body) => {
		expect(ProductServiceSaveSchema.safeParse(body).success).toBe(true)
		const { writes } = fixture()
		expect((await POST(session, request(body))).status).toBe(200)
		expect(writes()).toHaveLength(1)
	})

	it.each([
		["name", { name: "  " }, "Item name is required."],
		["unitPrice", { unitPrice: "-1.00" }, "Unit price must be zero or a positive amount."],
		["unitPrice", { unitPrice: "1.234" }, "Unit price must be zero or a positive amount."],
		["cost", { cost: "-5" }, "Cost must be zero or a positive amount."],
		["cost", { cost: "abc" }, "Cost must be zero or a positive amount."],
		["type", { type: "Bundle" }, "Invalid product/service type."],
		["type", { type: "Fee" }, "Choose Product or Service for a new item."],
		["sku", { sku: "" }, "SKU is required for Products."],
		["status", { status: "Deleted" }, "Select a valid item status."],
	])("refuses a bad %s with 400 and writes nothing", async (field, change, message) => {
		const { writes } = fixture()
		const response = await POST(session, request({ ...pageCreate, ...change }))
		expect(response.status).toBe(400)
		expect(await response.json()).toEqual({ message, field })
		expect(writes()).toHaveLength(0)
	})

	it("stores the parsed values: trimmed name, empty price and cost as 0", async () => {
		const { writes } = fixture()
		const body = { ...pageCreate, name: "  Rice 5kg  ", unitPrice: "", cost: "" }
		expect((await POST(session, request(body))).status).toBe(200)
		const insert = writes()[0]!
		expect(insert.params).toContain("Rice 5kg")
		expect(insert.params.filter(param => param === "0")).toHaveLength(2)
	})

	it("a Service needs no SKU; one is generated", async () => {
		const { writes } = fixture()
		const body = { ...pageCreate, type: "Service", sku: "" }
		expect((await POST(session, request(body))).status).toBe(200)
		expect(
			writes()[0]!.params.some(param => typeof param === "string" && param.startsWith("SERVICE-"))
		).toBe(true)
	})

	it("a duplicate SKU is refused by the company's unique index with 409 naming sku", async () => {
		const execute = jest.fn(async statement => {
			const query = new PgDialect().sqlToQuery(statement)
			if (query.sql.includes("SELECT c.id"))
				return [{ id: "company-a", issuingScope: "goods_and_services" }]
			if (query.sql.includes("INSERT INTO products_services"))
				throw Object.assign(new Error("insert failed"), {
					cause: Object.assign(new Error("duplicate key"), { code: "23505" }),
				})
			return []
		})
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const response = await POST(session, request(pageCreate))
		expect(response.status).toBe(409)
		expect(await response.json()).toEqual({
			message: "SKU already exists for this company. Use a different SKU.",
			field: "sku",
		})
	})

	describe("statutory eligibility (AC2)", () => {
		const classification = (param: unknown) =>
			typeof param === "string" && param.includes("categoryCodes")

		it("needs reviewed evidence: none is a 400 naming the field, and nothing is written", async () => {
			const { writes } = fixture()
			const response = await POST(
				session,
				request({
					...pageCreate,
					statutoryDiscountClassification: { categoryCodes: ["bnpc_general_5"], evidence: " " },
				})
			)
			expect(response.status).toBe(400)
			expect(((await response.json()) as { field: string }).field).toBe(
				"statutoryDiscountClassification"
			)
			expect(writes()).toHaveLength(0)
		})

		it("is never inferred from the name", async () => {
			const { writes } = fixture()
			const body = {
				...pageCreate,
				name: "Senior citizen rice LPG kerosene basic necessity",
				statutoryDiscountClassification: null,
			}
			expect((await POST(session, request(body))).status).toBe(200)
			expect(writes()[0]!.params.some(classification)).toBe(false)
		})

		it("stores the reviewed categories with the evidence and the reviewer", async () => {
			const { writes } = fixture()
			const body = {
				...pageCreate,
				statutoryDiscountClassification: {
					categoryCodes: ["bnpc_general_5"],
					evidence: "DTI basic necessity list, reviewed",
				},
			}
			expect((await POST(session, request(body))).status).toBe(200)
			const stored = JSON.parse(writes()[0]!.params.find(classification) as string)
			expect(stored).toMatchObject({
				categoryCodes: ["bnpc_general_5"],
				evidence: "DTI basic necessity list, reviewed",
				reviewedById: "user-a",
			})
		})
	})
})
