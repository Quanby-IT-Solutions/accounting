import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import * as capabilities from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { DELETE, PATCH, POST } from "./document-series"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
const audit = jest.mocked(recordWorkspaceAudit)

beforeEach(() => audit.mockReset().mockResolvedValue(1))

const session = { user: { id: "client-admin" } }
const range = { documentType: "sales_invoice", startNo: 1, nextNo: 3, endNo: 5 }

function request(body: unknown) {
	return new Request("http://backend/setup/document-series", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
}

function savedSeries(overrides: Record<string, unknown> = {}) {
	return {
		id: 1,
		companyId: "client-company",
		documentType: "sales_invoice",
		prefix: "",
		startNo: 1,
		nextNo: 6,
		endNo: 5,
		isPrimary: true,
		isActive: true,
		status: "active",
		...overrides,
	}
}

function seriesReads(
	state: Record<string, unknown>[],
	companyId: string | null,
	branches: Record<string, unknown>[] = []
) {
	return jest.fn(async statement => {
		const { sql, params } = new PgDialect().sqlToQuery(statement)
		if (sql.includes("FROM users")) return [{ company_id: companyId }]
		if (sql.includes("SELECT invoice_number_digits AS digits")) return [{ digits: 12 }]
		if (sql.includes("SELECT '' AS prefix")) {
			return [
				...state
					.filter(
						row =>
							row.companyId === companyId &&
							row.isPrimary === true &&
							[
								"invoice",
								"sales_invoice",
								"service_invoice",
								"billing_invoice",
								"commercial_invoice",
							].includes(String(row.documentType)) &&
							(params[1] === null || row.id !== params[1])
					)
					.map(row => ({ prefix: "", startNo: row.startNo, endNo: row.endNo })),
				...(sql.includes("branch_document_series") ? branches : []),
			]
		}
		return []
	})
}

function fixture(
	initial: Record<string, unknown>[] = [],
	branches: Record<string, unknown>[] = []
) {
	const state = initial.map(series => ({ ...series }))
	let pending: Record<string, unknown>
	let lockedQuery: { sql: string; params: unknown[] }
	const returning = jest.fn(async () => {
		const created = { id: Math.max(7, ...state.map(series => Number(series.id))) + 1, ...pending }
		state.push(created)
		return [created]
	})
	const values = jest.fn(value => {
		pending = value
		return { returning }
	})
	const insert = jest.fn().mockReturnValue({ values })
	const execute = seriesReads(state, "client-company", branches)
	const lock = jest.fn(async () =>
		state.filter(
			series =>
				series.companyId === lockedQuery.params[0] &&
				series.documentType === lockedQuery.params[1] &&
				series.isPrimary === true &&
				series.isActive === true
		)
	)
	const selectWhere = jest.fn(statement => {
		lockedQuery = new PgDialect().sqlToQuery(statement)
		return { for: lock }
	})
	const select = jest.fn().mockReturnValue({ from: () => ({ where: selectWhere }) })
	const updateWhere = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		for (const series of state) {
			if (
				series.companyId === query.params[0] &&
				series.documentType === query.params[1] &&
				query.params.slice(2).includes(series.id)
			)
				Object.assign(series, updates)
		}
	})
	let updates: Record<string, unknown>
	const set = jest.fn(value => {
		updates = value
		return { where: updateWhere }
	})
	const update = jest.fn().mockReturnValue({ set })
	const transaction = jest.fn(async work => {
		const before = state.map(series => ({ ...series }))
		try {
			return await work({ select, insert, update, execute })
		} catch (error) {
			state.splice(0, state.length, ...before)
			throw error
		}
	})
	jest.mocked(createDBClient).mockReturnValue({ execute, transaction } as never)
	return {
		insert,
		values,
		returning,
		execute,
		transaction,
		lock,
		selectWhere,
		update,
		set,
		updateWhere,
		state,
	}
}

describe("client invoice numbering setup", () => {
	it("keeps loose-leaf, ATP, and legacy POS permit dates separate when creating a range", async () => {
		const db = fixture()
		const response = await POST(
			session,
			request({
				...range,
				looseLeafPermitNo: " LL-123 ",
				looseLeafPermitIssuedAt: " 2024-02-29 ",
				atpNo: " ATP-456 ",
				atpIssuedAt: " 2025-03-04 ",
				ptuNo: " POS-789 ",
				dateIssued: "2026-04-05",
			})
		)
		expect(response.status).toBe(201)
		expect(db.values).toHaveBeenCalledWith(
			expect.objectContaining({
				looseLeafPermitNo: "LL-123",
				looseLeafPermitIssuedAt: "2024-02-29",
				atpNo: "ATP-456",
				atpIssuedAt: "2025-03-04",
				ptuNo: "POS-789",
				dateIssued: "2026-04-05",
			})
		)
	})

	it.each(["looseLeafPermitIssuedAt", "atpIssuedAt"])(
		"rejects invalid calendar dates in %s",
		async key => {
			for (const value of [
				"2025-02-29",
				"0000-01-01",
				"2026-02-30",
				"2026-13-01",
				"03/04/2026",
				"2026-03-04T00:00:00Z",
			]) {
				const db = fixture()
				const response = await POST(
					session,
					request({ ...range, looseLeafPermitNo: "LL", atpNo: "ATP", [key]: value })
				)
				expect(response.status).toBe(400)
				expect(await response.json()).toMatchObject({
					message: expect.stringMatching(/valid date/),
				})
				expect(db.insert).not.toHaveBeenCalled()
			}
		}
	)

	it.each([
		{ looseLeafPermitIssuedAt: "2026-01-02", ptuNo: "NOT-A-LOOSE-LEAF-PERMIT" },
		{ atpIssuedAt: "2026-01-02", looseLeafPermitNo: "NOT-AN-ATP" },
	])("requires each footer date's own authorization number: %j", async metadata => {
		const db = fixture()
		const response = await POST(session, request({ ...range, ...metadata }))
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({ message: expect.stringMatching(/requires its/) })
		expect(db.insert).not.toHaveBeenCalled()
	})

	it.each([{}, { atpNo: "CLIENT-ATP" }, { ptuNo: "CLIENT-PTU" }])(
		"saves actual numbering without requiring both registration references: %j",
		async registration => {
			const db = fixture()
			const response = await POST(session, request({ ...range, ...registration }))
			expect(response.status).toBe(201)
			expect(db.values).toHaveBeenCalledWith(
				expect.objectContaining({
					companyId: "client-company",
					...range,
					...registration,
					isPrimary: true,
					branchId: null,
					terminalId: null,
				})
			)
			expect(db.values.mock.calls[0]?.[0].dateIssued).toBeUndefined()
		}
	)

	it("trims optional metadata and preserves the supplied registration date", async () => {
		const db = fixture()
		const response = await POST(
			session,
			request({
				...range,
				documentTitle: " Sales Invoice ",
				prefix: " INV ",
				atpNo: " CLIENT-ATP ",
				ptuNo: " CLIENT-PTU ",
				dateIssued: " 2024-02-29 ",
				notes: " Confirmed by client ",
			})
		)
		expect(response.status).toBe(201)
		expect(db.values).toHaveBeenCalledWith(
			expect.objectContaining({
				documentTitle: "Sales Invoice",
				prefix: "INV",
				atpNo: "CLIENT-ATP",
				ptuNo: "CLIENT-PTU",
				dateIssued: "2024-02-29",
				notes: "Confirmed by client",
			})
		)
	})

	it("keeps blank registration references and dates unset", async () => {
		const db = fixture()
		expect(
			(await POST(session, request({ ...range, atpNo: " ", ptuNo: "", dateIssued: "" }))).status
		).toBe(201)
		expect(db.values).toHaveBeenCalledWith(
			expect.objectContaining({
				atpNo: null,
				ptuNo: undefined,
				dateIssued: undefined,
			})
		)
	})

	it.each(["startNo", "nextNo", "endNo"])(
		"rejects an invalid or missing %s without writing",
		async key => {
			for (const value of [
				undefined,
				null,
				0,
				-1,
				1.5,
				1_000_000_000_000,
				Number.MAX_SAFE_INTEGER + 1,
				"00001",
				"invalid",
			]) {
				const db = fixture()
				const response = await POST(session, request({ ...range, [key]: value }))
				expect(response.status).toBe(400)
				expect(await response.json()).toMatchObject({
					message: expect.stringMatching(/whole number from 1/),
				})
				expect(db.insert).not.toHaveBeenCalled()
			}
		}
	)

	it("preserves twelve-digit series numbers beyond the former integer limit", async () => {
		const db = fixture()
		const numbering = {
			documentType: "sales_invoice",
			startNo: 100_000_000_000,
			nextNo: 123_456_789_012,
			endNo: 999_999_999_999,
		}
		const response = await POST(session, request(numbering))
		expect(response.status).toBe(201)
		expect(db.values).toHaveBeenCalledWith(expect.objectContaining(numbering))
		expect(await response.json()).toMatchObject({ series: numbering })
	})

	it.each([
		[{ startNo: 6 }, /Starting number cannot be greater/],
		[{ nextNo: 6 }, /Next unused number \(6\) must be between 1 and 5/],
		[{ startNo: 2, nextNo: 1 }, /Next unused number \(1\) must be between 2 and 5/],
	])("rejects out-of-range numbering with a specific explanation: %j", async (invalid, message) => {
		const db = fixture()
		const response = await POST(session, request({ ...range, ...invalid }))
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({ message: expect.stringMatching(message) })
		expect(db.insert).not.toHaveBeenCalled()
	})

	it.each(["2026-02-30", "2025-02-29", "2026-13-01", "10/27/2026", "2026-10-27T00:00:00Z"])(
		"rejects an invalid or ambiguous registration date: %s",
		async dateIssued => {
			const db = fixture()
			const response = await POST(session, request({ ...range, dateIssued }))
			expect(response.status).toBe(400)
			expect(await response.json()).toMatchObject({ message: expect.stringMatching(/valid date/) })
			expect(db.insert).not.toHaveBeenCalled()
		}
	)

	it("rejects malformed metadata types instead of throwing an internal error", async () => {
		for (const key of ["documentTitle", "prefix", "atpNo", "ptuNo", "dateIssued", "notes"]) {
			const db = fixture()
			const response = await POST(session, request({ ...range, [key]: {} }))
			expect(response.status).toBe(400)
			expect(await response.json()).toMatchObject({ message: `${key} must be text.` })
			expect(db.insert).not.toHaveBeenCalled()
		}
	})

	it("requires authentication and an assigned client company", async () => {
		const db = fixture()
		expect((await POST(null, request(range))).status).toBe(401)
		expect(db.execute).not.toHaveBeenCalled()
		db.execute.mockResolvedValueOnce([])
		expect((await POST(session, request(range))).status).toBe(404)
		expect(db.insert).not.toHaveBeenCalled()
	})

	it.each([
		{ nextNo: 6, status: "active" },
		{ nextNo: 5, status: "exhausted" },
	])(
		"atomically retires a genuinely exhausted active range before an explicit replacement: %j",
		async exhausted => {
			const otherRows = [
				savedSeries({ id: 2, companyId: "other-company" }),
				savedSeries({ id: 3, documentType: "service_invoice" }),
				savedSeries({ id: 4, isActive: false }),
				savedSeries({ id: 5, isPrimary: false }),
			]
			const db = fixture([savedSeries(exhausted), ...otherRows])
			const response = await POST(session, request({ ...range, startNo: 6, nextNo: 6, endNo: 10 }))
			expect(response.status).toBe(201)
			expect(db.transaction).toHaveBeenCalledTimes(1)
			expect(db.lock).toHaveBeenCalledWith("update")
			const query = new PgDialect().sqlToQuery(db.selectWhere.mock.calls[0]![0])
			expect(query.sql).toContain('"document_series"."company_id"')
			expect(query.sql).toContain('"document_series"."document_type"')
			expect(query.params).toEqual(["client-company", "sales_invoice", true, true])
			expect(db.state[0]).toMatchObject({
				id: 1,
				isActive: false,
				nextNo: exhausted.nextNo,
				status: "exhausted",
			})
			expect(db.state.slice(1, 5)).toEqual(otherRows)
			expect(db.state.at(-1)).toMatchObject({
				startNo: 6,
				nextNo: 6,
				endNo: 10,
				status: "active",
				isActive: true,
			})
			expect(audit).toHaveBeenNthCalledWith(
				1,
				expect.anything(),
				expect.objectContaining({
					companyId: "client-company",
					userId: "client-admin",
					entityId: "1",
					action: "update",
					oldValues: expect.objectContaining({ isActive: true }),
					newValues: expect.objectContaining({ isActive: false, status: "exhausted" }),
				})
			)
			expect(audit).toHaveBeenNthCalledWith(
				2,
				expect.anything(),
				expect.objectContaining({
					companyId: "client-company",
					userId: "client-admin",
					action: "create",
					oldValues: null,
					newValues: expect.objectContaining({ startNo: 6, nextNo: 6, endNo: 10 }),
				})
			)
			expect(db.set.mock.invocationCallOrder[0]).toBeLessThan(
				db.values.mock.invocationCallOrder[0]!
			)
		}
	)

	it("preserves a usable active range and returns a conflict instead of replacing it", async () => {
		const current = savedSeries({ nextNo: 3 })
		const db = fixture([current])
		expect(
			(await POST(session, request({ ...range, startNo: 6, nextNo: 6, endNo: 10 }))).status
		).toBe(409)
		expect(db.update).not.toHaveBeenCalled()
		expect(db.insert).not.toHaveBeenCalled()
		expect(db.state).toEqual([current])
	})

	it("rolls back company series replacement when its audit record fails", async () => {
		const current = savedSeries()
		const db = fixture([current])
		audit.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("Audit unavailable"))
		const response = await POST(session, request({ ...range, startNo: 6, nextNo: 6, endNo: 10 }))
		expect(response.status).toBe(500)
		expect(db.state).toEqual([current])
	})

	it("does not retire any primary range when saving a non-primary series", async () => {
		const current = savedSeries()
		const db = fixture([current])
		expect((await POST(session, request({ ...range, isPrimary: false }))).status).toBe(201)
		expect(db.lock).not.toHaveBeenCalled()
		expect(db.update).not.toHaveBeenCalled()
		expect(db.state[0]).toEqual(current)
	})

	it.each([
		{ startNo: 1, prefix: "" },
		{ startNo: 5, prefix: "" },
		{ startNo: 1, prefix: "NEW" },
	])(
		"rejects reused numeric ranges before retiring the old range even if its prefix changes: %j",
		async replacement => {
			const current = savedSeries()
			const db = fixture([current])
			const response = await POST(
				session,
				request({ ...range, ...replacement, nextNo: 6, endNo: 10 })
			)
			expect(response.status).toBe(400)
			expect(await response.json()).toMatchObject({
				message: expect.stringMatching(/must start after 5/),
			})
			expect(db.update).not.toHaveBeenCalled()
			expect(db.insert).not.toHaveBeenCalled()
			expect(db.state).toEqual([current])
		}
	)

	it("rolls back retirement when saving the replacement fails", async () => {
		const current = savedSeries()
		const db = fixture([current])
		db.returning.mockRejectedValueOnce(new Error("Simulated insert failure"))
		const log = jest.spyOn(console, "error").mockImplementation(() => undefined)
		try {
			expect(
				(await POST(session, request({ ...range, startNo: 6, nextNo: 6, endNo: 10 }))).status
			).toBe(500)
			expect(db.update).toHaveBeenCalledTimes(1)
			expect(db.state).toEqual([current])
		} finally {
			log.mockRestore()
		}
	})

	it("keeps the unique constraint as the final guard for concurrent creators and rolls back", async () => {
		const current = savedSeries()
		const db = fixture([current])
		db.returning.mockRejectedValueOnce({ cause: { code: "23505" } })
		const response = await POST(session, request({ ...range, startNo: 6, nextNo: 6, endNo: 10 }))
		expect(response.status).toBe(409)
		expect(await response.json()).toMatchObject({
			message: expect.stringMatching(/active primary series already exists/),
		})
		expect(db.state).toEqual([current])
	})
})

function mutationFixture(
	initial: Record<string, unknown>[],
	options: {
		companyId?: string | null
		beforeLock?: (state: Record<string, unknown>[]) => void
		failWrite?: boolean
	} = {}
) {
	const state = initial.map(row => ({ ...row }))
	let query: { sql: string; params: unknown[] }
	const belongs = (row: Record<string, unknown>, statement: unknown) => {
		const { params } = new PgDialect().sqlToQuery(statement as never)
		return row.id === params[0] && row.companyId === params[1]
	}
	const lock = jest.fn(async () => {
		options.beforeLock?.(state)
		return state.filter(row => row.id === query.params[0] && row.companyId === query.params[1])
	})
	const selectWhere = jest.fn(statement => {
		query = new PgDialect().sqlToQuery(statement)
		return { for: lock }
	})
	let changes: object
	const updateWhere = jest.fn(statement => ({
		returning: async () => {
			if (options.failWrite) throw new Error("Simulated write failure")
			return state.filter(row => belongs(row, statement)).map(row => Object.assign(row, changes))
		},
	}))
	const set = jest.fn(value => {
		changes = value
		return { where: updateWhere }
	})
	const update = jest.fn(() => ({ set }))
	const deleteWhere = jest.fn(async statement => {
		if (options.failWrite) throw new Error("Simulated write failure")
		for (let index = state.length - 1; index >= 0; index--)
			if (belongs(state[index]!, statement)) state.splice(index, 1)
	})
	const remove = jest.fn(() => ({ where: deleteWhere }))
	const execute = seriesReads(
		state,
		options.companyId === undefined ? "client-company" : options.companyId
	)
	const transaction = jest.fn(async work => {
		const before = state.map(row => ({ ...row }))
		try {
			return await work({
				execute,
				select: () => ({ from: () => ({ where: selectWhere }) }),
				update,
				delete: remove,
			})
		} catch (error) {
			state.splice(0, state.length, ...before)
			throw error
		}
	})
	jest.mocked(createDBClient).mockReturnValue({ execute, transaction } as never)
	return {
		state,
		execute,
		transaction,
		lock,
		selectWhere,
		update,
		updateWhere,
		set,
		remove,
		deleteWhere,
	}
}

describe("company and branch invoice namespace admission", () => {
	afterEach(() => jest.restoreAllMocks())

	it("keeps retired company invoice ranges protected across invoice types", async () => {
		const retired = savedSeries({ documentType: "service_invoice", isActive: false })
		const db = fixture([retired])
		const response = await POST(session, request(range))
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({ message: expect.stringMatching(/overlap/) })
		expect(db.state).toEqual([retired])
		expect(db.insert).not.toHaveBeenCalled()
		expect(db.update).not.toHaveBeenCalled()
	})

	it.each(["", "0"])(
		"lets the company use the same numbers as a branch with prefix %j, saving under the lock",
		async prefix => {
			jest.spyOn(capabilities, "schemaCapability").mockResolvedValue({
				birFunctional: true,
				branchSeries: true,
				commercialInvoice: true,
				unappliedReceipts: true,
			})
			const db = fixture([], [{ prefix, startNo: 1, endNo: 5 }])
			const response = await POST(session, request(range))
			// Each branch numbers its invoices independently (RR 18-2012).
			expect(response.status).toBe(201)
			expect(db.insert).toHaveBeenCalledTimes(1)
			const lockCall = db.execute.mock.calls.findIndex(([statement]) =>
				new PgDialect().sqlToQuery(statement).sql.includes("pg_advisory_xact_lock")
			)
			expect(lockCall).toBeGreaterThanOrEqual(0)
			expect(db.execute.mock.invocationCallOrder[lockCall]).toBeLessThan(
				db.lock.mock.invocationCallOrder[0]!
			)
		}
	)

	it("allows the same numeric range when the branch prints a distinct prefix", async () => {
		jest.spyOn(capabilities, "schemaCapability").mockResolvedValue({
			birFunctional: true,
			branchSeries: true,
			commercialInvoice: true,
			unappliedReceipts: true,
		})
		const db = fixture([], [{ prefix: "BR001-", startNo: 1, endNo: 5 }])
		expect((await POST(session, request(range))).status).toBe(201)
		expect(db.insert).toHaveBeenCalledTimes(1)
	})

	it("rejects a head-office expansion into a retired peer range without modifying either record", async () => {
		const initial = [
			savedSeries({ nextNo: 3 }),
			savedSeries({
				id: 2,
				documentType: "service_invoice",
				startNo: 10,
				nextNo: 21,
				endNo: 20,
				isActive: false,
			}),
		]
		const db = mutationFixture(initial)
		const response = await PATCH(session, request({ id: 1, endNo: 20 }))
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({ message: expect.stringMatching(/overlap/) })
		expect(db.state).toEqual(initial)
		expect(db.update).not.toHaveBeenCalled()
	})
})

it("updates electronic numbering without validating or clearing unchanged paper-only ATP metadata", async () => {
	const db = mutationFixture([savedSeries({ nextNo: 3, atpNo: null, atpIssuedAt: "2026-01-01" })])
	const response = await PATCH(session, request({ id: 1, nextNo: 4 }))
	expect(response.status).toBe(200)
	expect(db.state[0]).toMatchObject({ nextNo: 4, atpNo: null, atpIssuedAt: "2026-01-01" })
	const changes = db.set.mock.calls[0]![0]
	for (const key of ["atpNo", "atpIssuedAt", "atpValidUntil"])
		expect(Object.hasOwn(changes, key)).toBe(false)
})

const deleteRequest = (id: string) =>
	new Request(`http://backend/setup/document-series?id=${encodeURIComponent(id)}`, {
		method: "DELETE",
	})

describe("owned invoice numbering mutations", () => {
	it("updates footer authorizations without changing the cursor or legacy POS registration", async () => {
		const db = mutationFixture([
			savedSeries({ nextNo: 3, ptuNo: "POS-LEGACY", dateIssued: "2023-01-01" }),
		])
		const response = await PATCH(
			session,
			request({
				id: 1,
				looseLeafPermitNo: " LL-123 ",
				looseLeafPermitIssuedAt: " 2024-02-29 ",
				atpNo: " ATP-456 ",
				atpIssuedAt: " 2025-03-04 ",
			})
		)
		expect(response.status).toBe(200)
		expect(db.state[0]).toMatchObject({
			nextNo: 3,
			looseLeafPermitNo: "LL-123",
			looseLeafPermitIssuedAt: "2024-02-29",
			atpNo: "ATP-456",
			atpIssuedAt: "2025-03-04",
			ptuNo: "POS-LEGACY",
			dateIssued: "2023-01-01",
		})
	})

	it("preserves omitted footer fields and permits date-only changes using the locked number", async () => {
		const metadata = {
			looseLeafPermitNo: "LL",
			looseLeafPermitIssuedAt: "2024-01-01",
			atpNo: "ATP",
			atpIssuedAt: "2025-01-01",
		}
		const db = mutationFixture([savedSeries({ nextNo: 3, ...metadata })])
		expect((await PATCH(session, request({ id: 1, notes: "reviewed" }))).status).toBe(200)
		expect(db.state[0]).toMatchObject(metadata)
		expect(db.set.mock.calls[0]?.[0]).not.toHaveProperty("atpNo")
		expect((await PATCH(session, request({ id: 1, atpIssuedAt: "2026-02-03" }))).status).toBe(200)
		expect(db.state[0]).toMatchObject({ ...metadata, atpIssuedAt: "2026-02-03" })
	})

	it.each([
		["looseLeafPermitNo", "looseLeafPermitIssuedAt"],
		["atpNo", "atpIssuedAt"],
	] as const)(
		"clears %s and its date explicitly while rejecting an orphaned saved date",
		async (numberKey, dateKey) => {
			const db = mutationFixture([
				savedSeries({ nextNo: 3, [numberKey]: "NUMBER", [dateKey]: "2024-01-01" }),
			])
			expect((await PATCH(session, request({ id: 1, [numberKey]: " " }))).status).toBe(400)
			expect(db.update).not.toHaveBeenCalled()
			expect(
				(await PATCH(session, request({ id: 1, [numberKey]: " ", [dateKey]: "" }))).status
			).toBe(200)
			expect(db.state[0]).toMatchObject({ [numberKey]: null, [dateKey]: null, nextNo: 3 })
		}
	)

	it("rejects malformed footer PATCH values before writing", async () => {
		for (const metadata of [
			{ atpNo: {} },
			{ atpIssuedAt: "2026-02-30" },
			{ looseLeafPermitIssuedAt: 20261028 },
		]) {
			const db = mutationFixture([savedSeries({ nextNo: 3 })])
			expect((await PATCH(session, request({ id: 1, ...metadata }))).status).toBe(400)
			expect(db.transaction).not.toHaveBeenCalled()
		}
	})
	it.each(["PATCH", "DELETE"])(
		"never mutates a foreign company's series through %s",
		async method => {
			const foreign = savedSeries({ companyId: "foreign-company", nextNo: 1 })
			const db = mutationFixture([foreign])
			const response =
				method === "PATCH"
					? await PATCH(session, request({ id: 1, nextNo: 5, companyId: "foreign-company" }))
					: await DELETE(session, deleteRequest("1"))
			expect(response.status).toBe(404)
			expect(await response.json()).toMatchObject({ message: "Series not found in your company." })
			expect(db.state).toEqual([foreign])
			expect(db.update).not.toHaveBeenCalled()
			expect(db.remove).not.toHaveBeenCalled()
			const scoped = new PgDialect().sqlToQuery(db.selectWhere.mock.calls[0]![0])
			expect(scoped.params).toEqual([1, "client-company"])
			expect(scoped.sql).toContain('"document_series"."company_id"')
		}
	)

	it("binds both the locked read and cursor update to the authenticated company", async () => {
		const foreign = savedSeries({ id: 2, companyId: "foreign-company", nextNo: 1 })
		const db = mutationFixture([savedSeries({ nextNo: 2 }), foreign])
		const response = await PATCH(session, request({ id: "00001", nextNo: 4, notes: " reviewed " }))
		expect(response.status).toBe(200)
		expect(db.lock).toHaveBeenCalledWith("update")
		for (const statement of [db.selectWhere.mock.calls[0]![0], db.updateWhere.mock.calls[0]![0]])
			expect(new PgDialect().sqlToQuery(statement).params).toEqual([1, "client-company"])
		expect(db.state[0]).toMatchObject({ nextNo: 4, notes: "reviewed", isActive: true })
		expect(db.state[1]).toEqual(foreign)
	})

	it("marks an explicitly advanced cursor exhausted without inventing another numbering range", async () => {
		const db = mutationFixture([savedSeries({ nextNo: 4 })])
		expect((await PATCH(session, request({ id: 1, nextNo: 6 }))).status).toBe(200)
		expect(db.state).toHaveLength(1)
		expect(db.state[0]).toMatchObject({
			startNo: 1,
			nextNo: 6,
			endNo: 5,
			status: "exhausted",
			isActive: false,
		})
	})

	it("checks the latest locked cursor before accepting a lower next number", async () => {
		const db = mutationFixture([savedSeries({ nextNo: 2 })], {
			beforeLock: rows => {
				rows[0]!.nextNo = 4
			},
		})
		const response = await PATCH(session, request({ id: 1, nextNo: 3 }))
		expect(response.status).toBe(400)
		expect(await response.json()).toMatchObject({
			message: expect.stringMatching(/highest consumed/),
		})
		expect(db.lock).toHaveBeenCalledWith("update")
		expect(db.update).not.toHaveBeenCalled()
		expect(db.state[0]!.nextNo).toBe(4)
	})

	it("locks an unused owned series until its company-scoped deletion completes", async () => {
		const foreign = savedSeries({ id: 2, companyId: "foreign-company", nextNo: 1 })
		const db = mutationFixture([savedSeries({ nextNo: 1 }), foreign])
		expect((await DELETE(session, deleteRequest("1"))).status).toBe(200)
		expect(db.lock).toHaveBeenCalledWith("update")
		expect(new PgDialect().sqlToQuery(db.deleteWhere.mock.calls[0]![0]).params).toEqual([
			1,
			"client-company",
		])
		expect(db.state).toEqual([foreign])
		expect(audit).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				companyId: "client-company",
				userId: "client-admin",
				entityId: "1",
				action: "delete",
				oldValues: expect.objectContaining({ nextNo: 1 }),
				newValues: null,
			})
		)
	})

	it("does not delete a series if an invoice consumed its first number before the row lock", async () => {
		const db = mutationFixture([savedSeries({ nextNo: 1 })], {
			beforeLock: rows => {
				rows[0]!.nextNo = 2
			},
		})
		expect((await DELETE(session, deleteRequest("1"))).status).toBe(409)
		expect(db.remove).not.toHaveBeenCalled()
		expect(db.state).toHaveLength(1)
	})

	it.each(["PATCH", "DELETE"])(
		"requires authentication and an assigned company for %s",
		async method => {
			const db = mutationFixture([], { companyId: null })
			const call = (user: typeof session | null) =>
				method === "PATCH"
					? PATCH(user, request({ id: 1, nextNo: 2 }))
					: DELETE(user, deleteRequest("1"))
			expect((await call(null)).status).toBe(401)
			expect(db.execute).not.toHaveBeenCalled()
			expect((await call(session)).status).toBe(404)
			expect(db.transaction).not.toHaveBeenCalled()
		}
	)

	it.each([0, -1, 1.5, 2_147_483_648, null, "1e0", "1.0", "bad"])(
		"rejects invalid series IDs: %j",
		async id => {
			const db = mutationFixture([savedSeries()])
			expect((await PATCH(session, request({ id, nextNo: 3 }))).status).toBe(400)
			expect((await DELETE(session, deleteRequest(String(id)))).status).toBe(400)
			expect(db.transaction).not.toHaveBeenCalled()
		}
	)

	it.each([0, -1, 1.5, 1_000_000_000_000, Number.MAX_SAFE_INTEGER + 1, null, "00003", {}, true])(
		"rejects invalid cursor values: %j",
		async nextNo => {
			const db = mutationFixture([savedSeries()])
			expect((await PATCH(session, request({ id: 1, nextNo }))).status).toBe(400)
			expect(db.transaction).not.toHaveBeenCalled()
		}
	)

	it("advances a twelve-digit cursor without losing precision", async () => {
		const db = mutationFixture([
			savedSeries({
				startNo: 100_000_000_000,
				nextNo: 123_456_789_012,
				endNo: 999_999_999_999,
			}),
		])
		const response = await PATCH(session, request({ id: 1, nextNo: 999_999_999_999 }))
		expect(response.status).toBe(200)
		expect(db.state[0]).toMatchObject({ nextNo: 999_999_999_999, isActive: true })
		expect(await response.json()).toMatchObject({ series: { nextNo: 999_999_999_999 } })
	})

	it("rejects malformed patch objects and notes before starting a write transaction", async () => {
		for (const input of [null, [], { id: 1, notes: {} }]) {
			const db = mutationFixture([savedSeries()])
			expect((await PATCH(session, request(input))).status).toBe(400)
			expect(db.transaction).not.toHaveBeenCalled()
		}
	})

	it.each(["PATCH", "DELETE"])("preserves data if the %s write fails", async method => {
		const current = savedSeries({ nextNo: 1 })
		const db = mutationFixture([current], { failWrite: true })
		const log = jest.spyOn(console, "error").mockImplementation(() => undefined)
		try {
			const response =
				method === "PATCH"
					? await PATCH(session, request({ id: 1, nextNo: 3 }))
					: await DELETE(session, deleteRequest("1"))
			expect(response.status).toBe(500)
			expect(db.state).toEqual([current])
		} finally {
			log.mockRestore()
		}
	})
})
