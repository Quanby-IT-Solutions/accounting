import { PgDialect } from "drizzle-orm/pg-core"

import { roleHasCapability } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { auditLogs, userPageAccess, users } from "@repo/db/schema"

import { DELETE, GET, SAVE } from "./accounting-records"
import type { SavedAccountingRecord } from "./accounting-records.model"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	roleHasCapability: jest.fn(() => true),
	toAppRole: (role: unknown) => (typeof role === "string" ? role : null),
}))

const session = { user: { id: "actor-a" } }
const id = "b8d1b910-ccf7-41cd-926f-52a376388e11"
const version = "2026-10-01T01:00:00.000Z"
const examples = {
	"schedules": { status: "Draft", scheduleType: "Trial Balance", period: "October", owner: "Team" },
	"backup-disaster-recovery": { status: "Scheduled", jobNo: "PLAN-1" },
	"time-sheets": {
		status: "Submitted",
		employee: "Employee A",
		period: "October 2026",
		regularHours: "80",
		overtimeHours: "2.5",
	},
	"payroll": {
		status: "For Review",
		payrollPeriod: "October 2026",
		employees: "2",
		grossPayroll: "15000.00",
		deductions: "2000.00",
		netPayroll: "13000.00",
		payDate: "2026-10-16",
	},
}

function request(body: unknown) {
	return new Request("http://backend/accounting-records", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
}

function fixture(records: SavedAccountingRecord[] = []) {
	const state = { records, audits: [] as Record<string, unknown>[] }
	const actor = {
		id: session.user.id,
		name: "Accounting Administrator",
		companyId: "company-a",
		role: "super_administrator",
		suspended: false,
		lockedAt: null,
	}
	const filters: Array<{ sql: string; params: unknown[] }> = []
	const locks = jest.fn(async () => [{ payload: state.records }])
	let pageGrant = true
	const select = jest.fn(() => {
		let table: unknown
		const query: any = {
			from: (value: unknown) => {
				table = value
				return query
			},
			where: (predicate: Parameters<PgDialect["sqlToQuery"]>[0]) => {
				filters.push(new PgDialect().sqlToQuery(predicate))
				return query
			},
			limit: async () => {
				if (table === users) return [actor]
				if (table === userPageAccess) return pageGrant ? [{ userId: actor.id }] : []
				return [{ payload: state.records }]
			},
			for: locks,
		}
		return query
	})
	const update = jest.fn(() => ({
		set: (values: { payload: SavedAccountingRecord[] }) => ({
			where: async (predicate: Parameters<PgDialect["sqlToQuery"]>[0]) => {
				filters.push(new PgDialect().sqlToQuery(predicate))
				state.records = values.payload
			},
		}),
	}))
	const insert = jest.fn((table: unknown) => ({
		values: (value: Record<string, unknown>) => {
			if (table === auditLogs) {
				state.audits.push(value)
				return Promise.resolve()
			}
			return { onConflictDoNothing: async () => undefined }
		},
	}))
	const transaction = jest.fn(async work => work({ select, update, insert }))
	const db = { select, transaction }
	jest.mocked(createDBClient).mockReturnValue(db as never)
	return { state, actor, filters, locks, update, transaction, denyPage: () => (pageGrant = false) }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(roleHasCapability).mockReturnValue(true)
})

describe("company-scoped supporting accounting records", () => {
	it("requires authentication and a supported module before reading records", async () => {
		fixture()
		expect((await GET(null, "payroll")).status).toBe(401)
		expect((await GET(session, "unknown-module")).status).toBe(404)
		expect(createDBClient).not.toHaveBeenCalled()
	})

	it.each([
		["payroll", "module.accounting.treasury"],
		["time-sheets", "module.accounting.workflow-task-management"],
	])("checks the current actor's capability for %s", async (module, capability) => {
		const { transaction } = fixture()
		jest.mocked(roleHasCapability).mockReturnValue(false)
		expect((await SAVE(session, module, request({}))).status).toBe(403)
		expect(roleHasCapability).toHaveBeenCalledWith("super_administrator", capability)
		expect(transaction).not.toHaveBeenCalled()
	})

	it("checks individual page grants and active account state", async () => {
		const { actor, denyPage, transaction, filters } = fixture()
		actor.role = "accountant"
		denyPage()
		expect((await GET(session, "payroll")).status).toBe(403)
		expect(filters.at(-1)?.params).toEqual(["actor-a", "/accounting/payroll"])
		actor.suspended = true
		expect((await SAVE(session, "time-sheets", request(examples["time-sheets"]))).status).toBe(403)
		expect(transaction).not.toHaveBeenCalled()
	})

	it.each(["payroll", "time-sheets"] as const)(
		"creates and reads durable %s records within the authenticated company",
		async module => {
			const { state, locks, filters } = fixture()
			const response = await SAVE(session, module, request(examples[module]))
			expect(response.status).toBe(201)
			const { record } = (await response.json()) as { record: SavedAccountingRecord }
			expect(record.id).toMatch(/^[a-f0-9-]{36}$/)
			expect(record.referenceNo).toMatch(module === "payroll" ? /^PAY-/ : /^TS-/)
			expect(state.records).toEqual([record])
			expect(state.audits).toEqual([
				expect.objectContaining({ companyId: "company-a", action: "create", entityId: record.id }),
			])
			expect(locks).toHaveBeenCalledWith("update")
			const stored = await GET(session, module)
			expect(await stored.json()).toEqual({ module, records: [record] })
			expect(filters.filter(filter => filter.sql.includes('"gam_page_collections"'))).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ params: [`accounting:${module}`, "company-a"] }),
				])
			)
		}
	)

	it.each(Object.keys(examples) as Array<keyof typeof examples>)(
		"preserves optimistic edit and delete conflicts for %s",
		async module => {
			const original = {
				...examples[module],
				id,
				referenceNo: "REFERENCE-1",
				createdAt: version,
				updatedAt: version,
			} as SavedAccountingRecord
			const { state, update } = fixture([original])
			const edit = await SAVE(session, module, request({ ...examples[module], id }))
			expect(edit.status).toBe(409)
			const deletion = await DELETE(session, module, request({ id, updatedAt: "stale" }))
			expect(deletion.status).toBe(409)
			expect(state.records).toEqual([original])
			expect(state.audits).toHaveLength(0)
			expect(update).not.toHaveBeenCalled()
		}
	)

	it("edits and deletes a payroll record only with its current version", async () => {
		const original = {
			...examples.payroll,
			id,
			referenceNo: "PAY-EXISTING",
			createdAt: version,
			updatedAt: version,
		} as SavedAccountingRecord
		const { state } = fixture([original])
		const edit = await SAVE(
			session,
			"payroll",
			request({ ...examples.payroll, id, updatedAt: version, notes: "Reviewed payroll" })
		)
		expect(edit.status).toBe(200)
		const { record } = (await edit.json()) as { record: SavedAccountingRecord }
		expect(record).toMatchObject({ id, referenceNo: "PAY-EXISTING", notes: "Reviewed payroll" })
		expect(record.updatedAt).not.toBe(version)
		expect((await DELETE(session, "payroll", request({ id, updatedAt: version }))).status).toBe(409)
		expect(
			(await DELETE(session, "payroll", request({ id, updatedAt: record.updatedAt }))).status
		).toBe(200)
		expect(state.records).toHaveLength(0)
		expect(state.audits.map(audit => audit.action)).toEqual(["update", "delete"])
	})

	it("rejects attempts to edit a foreign/missing row or inject company identity", async () => {
		const { transaction, update } = fixture()
		expect(
			(await SAVE(session, "payroll", request({ ...examples.payroll, id, updatedAt: version })))
				.status
		).toBe(404)
		transaction.mockClear()
		expect(
			(
				await SAVE(
					session,
					"payroll",
					request({ ...examples.payroll, companyId: "foreign-company" })
				)
			).status
		).toBe(400)
		expect(update).not.toHaveBeenCalled()
		expect(transaction).not.toHaveBeenCalled()
	})

	it("does not route payroll records through the offline backup-plan adapter", async () => {
		const { transaction } = fixture()
		const response = await SAVE(session, "payroll", request(examples.payroll), {
			userId: "actor-a",
			companyId: "company-a",
			mutationId: id,
			requestHash: "a".repeat(64),
		})
		expect(response.status).toBe(400)
		expect(transaction).not.toHaveBeenCalled()
	})
})
