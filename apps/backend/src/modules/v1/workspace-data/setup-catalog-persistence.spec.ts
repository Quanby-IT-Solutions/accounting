import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GET as getTerminals, POST as saveTerminal } from "./pos-terminals"
import { GET as getItems, POST as saveItem } from "./products-services"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => undefined),
}))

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
		if (query.sql.includes("FROM pos_terminals WHERE") && query.sql.includes("FOR UPDATE"))
			return query.params[0] === 42 ? [{ ...state, id: 42 }] : []
		if (query.sql.includes("FROM document_series WHERE") && query.sql.includes("FOR UPDATE"))
			return []
		if (query.sql.includes(`UPDATE ${table}`)) {
			if (query.params.at(-2) !== 42) return []
			const set = query.sql.split("SET")[1]?.split("WHERE")[0] ?? ""
			for (const match of set.matchAll(/(\w+)\s*=\s*\$(\d+)/g)) {
				const field = match[1]!.replace(/_([a-z])/g, (_segment, letter: string) =>
					letter.toUpperCase()
				)
				state[field] = query.params[Number(match[2]) - 1]
			}
			for (const match of set.matchAll(/(\w+)\s*=\s*CASE WHEN \$(\d+) THEN \$(\d+) ELSE \1 END/g)) {
				const field = match[1]!.replace(/_([a-z])/g, (_segment, letter: string) =>
					letter.toUpperCase()
				)
				if (query.params[Number(match[2]) - 1]) state[field] = query.params[Number(match[3]) - 1]
			}
			return [{ ...state, id: 42 }]
		}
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
				if (parameter) state[field] = query.params[Number(parameter[1]) - 1]
			})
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
	it.each([
		{ type: "Product", sku: "NEW-PRODUCT", cost: "45.00" },
		{ type: "Service", sku: "NEW-SERVICE", cost: "0.00" },
	])("creates an active $type without any account mappings", async details => {
		const { state, queries } = fixture({}, "products_services")
		const response = await saveItem(
			session,
			request({
				mode: "create",
				name: "Invoice catalog item",
				status: "Active",
				unitPrice: "100.00",
				...details,
			})
		)
		expect(response.status).toBe(200)
		expect(state).toMatchObject({
			status: "active",
			salesAccountId: null,
			inventoryAccountId: null,
			cogsAccountId: null,
			cost: details.cost,
		})
		expect(queries.some(query => query.sql.includes("FROM chart_of_accounts"))).toBe(false)
	})

	it.each(["Product", "Service", "Fee"])(
		"preserves all omitted custom account IDs when editing to %s",
		async type => {
			const mappings = { salesAccountId: 41, inventoryAccountId: 42, cogsAccountId: 43 }
			const { state, queries } = fixture({ ...mappings }, "products_services")
			const response = await saveItem(
				session,
				request({
					id: "42",
					name: "Edited invoice item",
					sku: "EDIT-42",
					type,
					status: "Active",
					unitPrice: "100",
					cost: "45",
				})
			)
			expect(response.status).toBe(200)
			expect(state).toMatchObject(mappings)
			expect(queries.some(query => query.sql.includes("SELECT id FROM chart_of_accounts"))).toBe(
				false
			)
		}
	)

	it("retains explicit account clearing without requiring replacement mappings for active goods", async () => {
		const { state } = fixture(
			{ salesAccountId: 41, inventoryAccountId: 42, cogsAccountId: 43 },
			"products_services"
		)
		const response = await saveItem(
			session,
			request({
				...item,
				type: "Product",
				cost: "45",
				status: "Active",
				salesAccount: "",
				inventoryAccount: "",
				cogsAccount: "",
			})
		)
		expect(response.status).toBe(200)
		expect(state).toMatchObject({
			salesAccountId: null,
			inventoryAccountId: null,
			cogsAccountId: null,
		})
	})

	it.each([{ unitPrice: "-1" }, { cost: "-1" }, { cost: "invalid" }])(
		"still rejects invalid price/cost %j with omitted account mappings",
		async amount => {
			const { queries } = fixture({}, "products_services")
			const response = await saveItem(
				session,
				request({
					mode: "create",
					name: "Invalid item",
					type: "Product",
					sku: "INVALID",
					status: "Active",
					...amount,
				})
			)
			expect(response.status).toBe(400)
			expect(queries.some(query => /INSERT|UPDATE/.test(query.sql))).toBe(false)
		}
	)

	it("records reviewed statutory classifications without enabling commercial discounts", async () => {
		const { queries } = fixture({}, "products_services")
		const response = await saveItem(
			session,
			request({
				...item,
				status: "Active",
				discountable: "No",
				statutoryDiscountClassification: {
					categoryCodes: ["sc_pwd_20"],
					evidence: "Reviewed covered service documentation",
				},
			})
		)
		expect(response.status).toBe(200)
		const query = queries.find(query => query.sql.includes("UPDATE products_services"))!
		const saved = query.params.find(
			value => typeof value === "string" && value.includes('"categoryCodes"')
		) as string
		expect(JSON.parse(saved)).toMatchObject({
			version: 1,
			categoryCodes: ["sc_pwd_20"],
			evidence: "Reviewed covered service documentation",
			reviewedById: "actor-a",
			reviewedAt: expect.any(String),
		})
		expect(query.sql).toContain("statutory_discount_classification = CASE WHEN")
	})

	it("preserves omitted classifications on edits and permits explicit clearing", async () => {
		const classification = {
			version: 1,
			categoryCodes: [],
			evidence: "Reviewed as not covered",
			reviewedById: "actor-a",
			reviewedAt: "2026-11-28T00:00:00Z",
		}
		const { queries } = fixture(
			{ statutoryDiscountClassification: classification },
			"products_services"
		)
		expect((await saveItem(session, request({ ...item, status: "Archived" }))).status).toBe(200)
		expect(await (await getItems(session)).json()).toMatchObject({
			records: [{ statutoryDiscountClassification: classification }],
		})
		expect(
			(
				await saveItem(
					session,
					request({ ...item, status: "Draft", statutoryDiscountClassification: null })
				)
			).status
		).toBe(200)
		const writes = queries.filter(query =>
			query.sql.includes("statutory_discount_classification = CASE WHEN")
		)
		for (const [index, write] of writes.entries()) {
			const match =
				/statutory_discount_classification = CASE WHEN \$(\d+) THEN \$(\d+)::jsonb/.exec(write.sql)!
			expect(write.params[Number(match[1]) - 1]).toBe(index === 1)
			expect(write.params[Number(match[2]) - 1]).toBeNull()
		}
	})

	it.each([
		{ categoryCodes: ["unknown"], evidence: "Reviewed" },
		{ categoryCodes: ["sc_pwd_20", "sc_pwd_20"], evidence: "Reviewed" },
		{ categoryCodes: ["sc_pwd_20"], evidence: " " },
		{ categoryCodes: ["bnpc_lpg_5"], evidence: "Reviewed" },
		{ categoryCodes: ["bnpc_kerosene_5"], evidence: "Reviewed", keroseneUnitLitres: "0" },
		{ categoryCodes: ["sc_pwd_20"], evidence: "Reviewed", reviewedById: "forged-actor" },
		{ categoryCodes: ["sc_pwd_20"], evidence: "Reviewed", rate: "1" },
	])("rejects invalid or caller-authored classification controls: %j", async classification => {
		const { queries } = fixture({}, "products_services")
		expect(
			(
				await saveItem(
					session,
					request({ ...item, status: "Draft", statutoryDiscountClassification: classification })
				)
			).status
		).toBe(400)
		expect(queries.some(query => query.sql.includes("UPDATE products_services"))).toBe(false)
	})

	it("does not approve statutory categories during invoice quick-create", async () => {
		fixture({}, "products_services")
		expect(
			(
				await saveItem(
					session,
					request({
						mode: "create",
						quickCreate: true,
						name: "Quick item",
						statutoryDiscountClassification: { categoryCodes: ["sc_pwd_20"], evidence: "Claimed" },
					})
				)
			).status
		).toBe(400)
	})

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
	it("normalizes bigint series counters before comparing and padding them", async () => {
		fixture(
			{
				...terminal,
				branchName: "Main",
				branchStatus: "active",
				status: "active",
				invoiceNumberDigits: 8,
				seriesPrefix: "SI-",
				seriesStartNo: "1",
				seriesNextNo: "999",
				seriesEndNo: "1000",
			},
			"pos_terminals"
		)
		expect(await (await getTerminals(session)).json()).toMatchObject({
			records: [
				{
					seriesStartNo: 1,
					seriesNextNo: 999,
					seriesEndNo: 1000,
					invoiceSeries: "SI- 00000001-00001000, next 00000999",
					invoiceSeriesExhausted: false,
					invoiceSeriesNearlyExhausted: true,
				},
			],
		})
	})

	it("recognizes a fully used twelve-digit series using its bigint exhaustion cursor", async () => {
		fixture(
			{
				...terminal,
				invoiceNumberDigits: 12,
				seriesPrefix: "SI-",
				seriesStartNo: "999999999990",
				seriesNextNo: "1000000000000",
				seriesEndNo: "999999999999",
			},
			"pos_terminals"
		)
		expect(await (await getTerminals(session)).json()).toMatchObject({
			records: [
				{
					seriesStartNo: 999_999_999_990,
					seriesNextNo: 1_000_000_000_000,
					seriesEndNo: 999_999_999_999,
					invoiceSeriesExhausted: true,
					invoiceSeriesNearlyExhausted: false,
				},
			],
		})
	})

	it("directs oversized legacy terminal ranges to invoice numbering setup before writing", async () => {
		const { queries } = fixture({}, "pos_terminals")
		const response = await saveTerminal(
			session,
			request({
				...terminal,
				status: "Active",
				sequencePrefix: "SI-",
				sequenceStart: "100000000000",
				sequenceNext: "123456789012",
				sequenceEnd: "999999999999",
			})
		)
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({
			message: expect.stringContaining("invoice numbering setup"),
		})
		expect(queries.some(query => query.sql.includes("UPDATE pos_terminals"))).toBe(false)
	})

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
