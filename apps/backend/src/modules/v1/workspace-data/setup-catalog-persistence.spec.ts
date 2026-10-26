import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GET as getTerminals, POST as saveTerminal } from "./pos-terminals"
import { GET as getItems, POST as saveItem } from "./products-services"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

const session = { user: { id: "actor-a" } }
const request = (body: Record<string, unknown>) =>
	new Request("http://backend/setup", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ mode: "edit", ...body }),
	})

function fixture(initial: Record<string, unknown>, table: "products_services" | "pos_terminals") {
	const state = { ...initial }
	const queries: Array<{ sql: string; params: unknown[] }> = []
	let accountFound = true
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
		if (query.sql.includes("SELECT c.id"))
			return [{ id: "company-a", issuingScope: "goods_and_services" }]
		if (query.sql.includes("FROM branches b") && !query.sql.includes("FROM pos_terminals"))
			return [{ id: 5 }]
		if (query.sql.includes("SELECT id FROM chart_of_accounts"))
			return accountFound ? [{ id: 9 }] : []
		if (query.sql.includes("SELECT CONCAT(account_code")) return [{ display: "4000 - Sales" }]
		if (query.sql.includes("FROM tax_configurations")) return []
		if (query.sql.includes("SELECT id FROM companies")) return [{ id: "company-a" }]
		if (query.sql.includes(`UPDATE ${table}`)) {
			if (query.params.at(-2) !== 42) return []
			const set = query.sql.split("SET")[1]?.split("WHERE")[0] ?? ""
			for (const match of set.matchAll(/(\w+)\s*=\s*\$(\d+)/g)) {
				const field = match[1]!.replace(/_([a-z])/g, (_segment, letter: string) =>
					letter.toUpperCase()
				)
				state[field] = query.params[Number(match[2]) - 1]
			}
			return [{ id: 42 }]
		}
		if (query.sql.includes("WITH updated AS")) return []
		return [state]
	})
	const transaction = jest.fn(async work => work({ execute }))
	jest.mocked(createDBClient).mockReturnValue({ execute, transaction } as never)
	return { state, queries, missingAccount: () => (accountFound = false) }
}

const item = {
	id: "42",
	sku: "EDIT-42",
	name: "Updated fee",
	description: "Edited description",
	type: "Fee",
	unit: "",
	unitPrice: "125.50",
	cost: "0.00",
	salesAccount: "4000 - Sales",
	inventoryAccount: "",
	cogsAccount: "",
	discountable: "No",
	notes: "Edited item notes",
}
const terminal = {
	id: "42",
	terminalCode: "EDITED-POS-42",
	branch: "Main",
	machineIdentificationNo: "MIN-EDITED",
	serialNo: "SERIAL-EDITED",
	model: "Edited model",
	permitToUseNo: "PTU-EDITED",
	accreditationNo: "ACC-EDITED",
	softwareVersion: "2.0",
	trainingMode: "Disabled",
	onlineStatus: "Offline",
	notes: "Edited terminal notes",
}

describe("catalog fields and status persistence", () => {
	it.each(["Draft", "Active", "For Review", "Archived"])(
		"saves a Fee and all editable fields with %s lifecycle",
		async status => {
			const { state, queries } = fixture(
				{
					...item,
					type: "fee",
					status: "active",
					discountable: false,
				},
				"products_services"
			)
			expect((await saveItem(session, request({ ...item, status }))).status).toBe(200)
			expect(state).toMatchObject({
				status: status.toLowerCase().replace(/ /g, "_"),
				unit: "",
				type: "fee",
				discountable: false,
			})
			expect(await (await getItems(session)).json()).toMatchObject({
				records: [{ ...item, status }],
				allowedItemTypes: ["Product", "Service", "Fee"],
			})
			const update = queries.find(query => query.sql.includes("UPDATE products_services"))!
			expect(update.sql).toContain("AND company_id =")
			expect(update.params.at(-1)).toBe("company-a")
		}
	)

	it("does not report success when another company's item is edited", async () => {
		fixture({}, "products_services")
		expect((await saveItem(session, request({ ...item, id: "99", status: "Draft" }))).status).toBe(
			404
		)
	})

	it("rejects an unsupported lifecycle instead of silently replacing it with Draft", async () => {
		const { queries } = fixture({}, "products_services")
		expect((await saveItem(session, request({ ...item, status: "Unknown" }))).status).toBe(400)
		expect(queries.some(query => query.sql.includes("UPDATE products_services"))).toBe(false)
	})

	it("allows non-active items to retain their inactive posting account mappings", async () => {
		const { state, queries } = fixture({}, "products_services")
		expect(
			(
				await saveItem(
					session,
					request({
						...item,
						type: "Product",
						status: "Archived",
						inventoryAccount: "1200 - Inactive inventory",
						cogsAccount: "5000 - Inactive cost of goods",
					})
				)
			).status
		).toBe(200)
		expect(state).toMatchObject({ salesAccountId: 9, inventoryAccountId: 9, cogsAccountId: 9 })
		const lookups = queries.filter(query => query.sql.includes("SELECT id FROM chart_of_accounts"))
		expect(lookups).toHaveLength(3)
		for (const lookup of lookups) {
			expect(lookup.sql).toContain("OR is_active = true")
			expect(lookup.params.at(-1)).toBe(true)
		}
	})

	it.each(["salesAccount", "inventoryAccount", "cogsAccount"])(
		"rejects an unavailable %s instead of silently clearing the saved mapping",
		async field => {
			const { queries, missingAccount } = fixture({}, "products_services")
			missingAccount()
			expect(
				(
					await saveItem(
						session,
						request({
							...item,
							type: "Product",
							status: "Draft",
							salesAccount: "",
							[field]: "9999 - Missing mapping",
						})
					)
				).status
			).toBe(409)
			expect(queries.some(query => query.sql.includes("UPDATE products_services"))).toBe(false)
		}
	)
})

describe("POS terminal fields and invoice series preservation", () => {
	it.each(["Draft", "Active", "For Review", "Archived"])(
		"saves every terminal field and %s status without overwriting an exhausted series",
		async status => {
			const { state, queries } = fixture(
				{
					...terminal,
					branchName: "Main",
					branchStatus: "active",
					sequencePrefix: "SI-",
					sequenceStart: 1,
					sequenceEnd: 100,
					sequenceNext: 101,
				},
				"pos_terminals"
			)
			expect((await saveTerminal(session, request({ ...terminal, status }))).status).toBe(200)
			expect(state).toMatchObject({
				sequencePrefix: "SI-",
				sequenceStart: 1,
				sequenceEnd: 100,
				sequenceNext: 101,
				status: status.toLowerCase().replace(/ /g, "_"),
			})
			expect(await (await getTerminals(session)).json()).toMatchObject({
				records: [{ ...terminal, status, invoiceSeriesExhausted: true }],
			})
			const update = queries.find(query => query.sql.includes("UPDATE pos_terminals"))!
			expect(update.sql).toMatch(/sequence_next\s*= sequence_next/)
			expect(update.sql).toContain("SELECT id FROM branches WHERE company_id =")
			expect(update.params.at(-1)).toBe("company-a")
			expect(queries.some(query => query.sql.includes("UPDATE document_series"))).toBe(false)
		}
	)

	it("retains support for an explicitly provided exhausted legacy series and never reduces canonical consumption", async () => {
		const { queries } = fixture({}, "pos_terminals")
		expect(
			(
				await saveTerminal(
					session,
					request({
						...terminal,
						status: "Active",
						sequencePrefix: "SI-",
						sequenceStart: "1",
						sequenceEnd: "100",
						sequenceNext: "101",
					})
				)
			).status
		).toBe(200)
		const series = queries.find(query => query.sql.includes("UPDATE document_series"))!
		expect(series.sql).toContain("GREATEST(next_no,")
		expect(series.params).toContain(101)
	})

	it("rejects a counter beyond the exhausted sentinel without modifying a terminal", async () => {
		const { queries } = fixture({}, "pos_terminals")
		expect(
			(
				await saveTerminal(
					session,
					request({
						...terminal,
						status: "Active",
						sequencePrefix: "SI-",
						sequenceStart: "1",
						sequenceEnd: "100",
						sequenceNext: "102",
					})
				)
			).status
		).toBe(400)
		expect(queries.some(query => query.sql.includes("UPDATE pos_terminals"))).toBe(false)
	})

	it("does not report success when another company's terminal is edited", async () => {
		fixture({}, "pos_terminals")
		expect(
			(await saveTerminal(session, request({ ...terminal, id: "99", status: "Draft" }))).status
		).toBe(404)
	})

	it("rejects an unsupported lifecycle instead of silently replacing it with Draft", async () => {
		const { queries } = fixture({}, "pos_terminals")
		expect((await saveTerminal(session, request({ ...terminal, status: "Unknown" }))).status).toBe(
			400
		)
		expect(queries.some(query => query.sql.includes("UPDATE pos_terminals"))).toBe(false)
	})
})
