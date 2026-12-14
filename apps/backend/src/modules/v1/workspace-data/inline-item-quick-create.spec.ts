/**
 * INV-11 (M08, M22): the invoice editor's inline item, saved through
 * `POST /workspace-data/products-services` in quick-create mode. The phone
 * sends only what the user filled (type, name, and any of unit price, unit
 * and SKU) plus `quickCreate: true`; it never sends a statutory
 * classification, the discountable or food flags, or account mappings.
 *
 *   - The answer carries the new item's ID once (`{ ok, id }`).
 *   - The statutory classification stays unset (null), never defaulted.
 *   - Nothing else the user left out is invented beyond SET-8's quick-create
 *     rules (active status, zero cost, description from the name).
 *
 * A new file: AGENTS.md keeps existing test files unmodified. The 403 + audit
 * for a forced call without the catalog page is in
 * `test/inline-item-quick-create.e2e-spec.ts` (and SET-8's controller marker).
 */
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { POST as saveItem } from "./products-services"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => undefined),
}))

const session = { user: { id: "actor-a" } }
const post = (body: Record<string, unknown>) =>
	new Request("http://backend/workspace-data/products-services", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})

function fixture() {
	const inserted: Record<string, unknown> = {}
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
		if (query.sql.includes("SELECT c.id"))
			return [{ id: "company-a", issuingScope: "goods_and_services" }]
		if (query.sql.includes('account_code AS "accountCode"'))
			return [
				{ id: 9, accountCode: "4000" },
				{ id: 10, accountCode: "4010" },
			]
		if (query.sql.includes("SELECT id FROM chart_of_accounts")) return [{ id: 9 }]
		if (query.sql.includes("SELECT id FROM companies")) return [{ id: "company-a" }]
		if (query.sql.includes("INSERT INTO products_services")) {
			const insert = query.sql.match(
				/INSERT INTO products_services\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)\s*RETURNING/
			)
			if (!insert) throw new Error("Unexpected product insert")
			const values = insert[2]!.split(",")
			insert[1]!.split(",").forEach((column, index) => {
				const field = column
					.trim()
					.replace(/_([a-z])/g, (_segment, letter: string) => letter.toUpperCase())
				const parameter = values[index]?.match(/\$(\d+)/)
				if (parameter) inserted[field] = query.params[Number(parameter[1]) - 1]
			})
			return [{ id: 77 }]
		}
		return [{}]
	})
	const transaction = jest.fn(async work => work({ execute }))
	jest.mocked(createDBClient).mockReturnValue({ execute, transaction } as never)
	return { inserted, queries }
}

/** What the phone's inline item sheet sends (apps/mobile inline_item.dart). */
const phoneBody = {
	mode: "create",
	quickCreate: true,
	type: "Service",
	name: "Delivery fee",
	unitPrice: "150.00",
}

describe("inline item quick-create from the invoice editor (INV-11)", () => {
	beforeEach(() => jest.clearAllMocks())

	it("answers the saved item's ID once", async () => {
		fixture()
		const response = await saveItem(session, post(phoneBody))
		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ ok: true, id: 77 })
	})

	it("leaves the statutory classification unset when the user did not fill it (AC4)", async () => {
		const { inserted } = fixture()
		await saveItem(session, post(phoneBody))
		expect(inserted.statutoryDiscountClassification).toBeNull()
		expect(inserted).toMatchObject({
			name: "Delivery fee",
			description: "Delivery fee",
			type: "service",
			unitPrice: "150.00",
			unit: "",
			status: "active",
			cost: "0",
			taxConfigId: null,
			inventoryAccountId: null,
			cogsAccountId: null,
		})
	})

	it("an explicit null classification is also kept unset", async () => {
		const { inserted } = fixture()
		const response = await saveItem(
			session,
			post({ ...phoneBody, statutoryDiscountClassification: null })
		)
		expect(response.status).toBe(200)
		expect(inserted.statutoryDiscountClassification).toBeNull()
	})

	it("a quick-created Product needs no SKU: the server makes one", async () => {
		const { inserted } = fixture()
		const response = await saveItem(
			session,
			post({ mode: "create", quickCreate: true, type: "Product", name: "Ice 1kg" })
		)
		expect(response.status).toBe(200)
		expect(String(inserted.sku)).toMatch(/^PRODUCT-[0-9a-f-]{36}$/)
		expect(inserted.unitPrice).toBe("0")
		expect(inserted.statutoryDiscountClassification).toBeNull()
	})

	it("refuses a classification claimed during quick-create, and saves nothing", async () => {
		const { queries } = fixture()
		const response = await saveItem(
			session,
			post({
				...phoneBody,
				statutoryDiscountClassification: { categoryCodes: ["sc_pwd_20"], evidence: "Claimed" },
			})
		)
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({ field: "statutoryDiscountClassification" })
		expect(queries.some(query => query.sql.includes("INSERT INTO products_services"))).toBe(false)
	})

	it("refuses a missing name with the field, and saves nothing", async () => {
		const { queries } = fixture()
		const response = await saveItem(session, post({ ...phoneBody, name: "  " }))
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({ field: "name" })
		expect(queries.some(query => query.sql.includes("INSERT INTO products_services"))).toBe(false)
	})

	it("quick-create never edits: an id with mode create still inserts a new record", async () => {
		const { queries } = fixture()
		await saveItem(session, post({ ...phoneBody, id: "42" }))
		expect(queries.some(query => /UPDATE products_services[\s\S]*\bname\s*=/.test(query.sql))).toBe(
			false
		)
		expect(queries.some(query => query.sql.includes("INSERT INTO products_services"))).toBe(true)
	})
})
