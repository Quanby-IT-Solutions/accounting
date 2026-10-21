import { BadRequestException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GeneralLedgerService } from "./general-ledger.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

function selection(rows: unknown[] = []) {
	const result = {
		from: jest.fn(),
		where: jest.fn(),
		orderBy: jest.fn(),
		innerJoin: jest.fn(),
		leftJoin: jest.fn(),
		then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const key of ["from", "where", "orderBy", "innerJoin", "leftJoin"] as const)
		result[key].mockReturnValue(result)
	return result
}

type Internals = {
	resolveUserCompanyId: (actorId: string) => Promise<string>
	hydrateJournalEntries: (rows: unknown[]) => Promise<unknown[]>
	syncFinanceChartAccountsFromPrimaryChart: (companyId: string) => Promise<void>
	getChartAccountRowForLedger: (input: object) => Promise<unknown>
	resolveDimensionNames: (rows: unknown[]) => Promise<unknown>
	parseFilterDate: (value: string, endExclusive?: boolean) => Date
}

function fixture(queryCount = 1, rowsByQuery: unknown[][] = []) {
	const selections = Array.from({ length: queryCount }, (_, index) => selection(rowsByQuery[index]))
	const select = jest.fn()
	selections.forEach(query => select.mockReturnValueOnce(query))
	jest
		.mocked(createDBClient)
		.mockReturnValue({ select } as unknown as ReturnType<typeof createDBClient>)
	const service = new GeneralLedgerService()
	const internals = service as unknown as Internals
	jest.spyOn(internals, "resolveUserCompanyId").mockResolvedValue("company-a")
	jest.spyOn(internals, "hydrateJournalEntries").mockResolvedValue([])
	jest.spyOn(internals, "syncFinanceChartAccountsFromPrimaryChart").mockResolvedValue()
	jest.spyOn(internals, "getChartAccountRowForLedger").mockResolvedValue({
		id: 77,
		accountCode: "1000",
		title: "Cash",
		classification: "Assets",
		normalBalance: "debit",
	})
	jest.spyOn(internals, "resolveDimensionNames").mockResolvedValue({
		branches: new Map(),
		terminals: new Map(),
		customers: new Map(),
		suppliers: new Map(),
	})
	return { service, internals, selections }
}

function queryFilter(selection: ReturnType<typeof fixture>["selections"][number]) {
	return new PgDialect().sqlToQuery(selection.where.mock.calls[0]![0])
}

function expectManilaWindow(selection: ReturnType<typeof fixture>["selections"][number]) {
	const filter = queryFilter(selection)
	expect(filter.params).toContain("company-a")
	expect(filter.params).toContain("2026-10-16T16:00:00.000Z")
	expect(filter.params).toContain("2026-10-17T16:00:00.000Z")
	expect(filter.sql).toContain('"entry_date" >=')
	expect(filter.sql).toContain('"entry_date" <')
}

describe("General ledger calendar-date filters", () => {
	it("includes the whole selected Manila day and excludes adjacent days", () => {
		const { internals } = fixture()
		const start = internals.parseFilterDate("2026-10-17")
		const end = internals.parseFilterDate("2026-10-17", true)
		expect(start.toISOString()).toBe("2026-10-16T16:00:00.000Z")
		expect(end.toISOString()).toBe("2026-10-17T16:00:00.000Z")
		const included = [
			"2026-10-16T15:59:59.999Z",
			"2026-10-16T16:00:00.000Z",
			"2026-10-17T00:00:00.000Z",
			"2026-10-17T09:30:00.000Z",
			"2026-10-17T15:59:59.999Z",
			"2026-10-17T16:00:00.000Z",
		].map(value => {
			const timestamp = new Date(value).getTime()
			return timestamp >= start.getTime() && timestamp < end.getTime()
		})
		expect(included).toEqual([false, true, true, true, true, false])
	})

	it("supports leap days and year boundaries without accepting rolled-over dates", () => {
		const { internals } = fixture()
		expect(internals.parseFilterDate("2024-02-29", true).toISOString()).toBe(
			"2024-02-29T16:00:00.000Z"
		)
		expect(internals.parseFilterDate("2026-12-31", true).toISOString()).toBe(
			"2026-12-31T16:00:00.000Z"
		)
		expect(() => internals.parseFilterDate("2026-02-29", true)).toThrow(BadRequestException)
		expect(() => internals.parseFilterDate("2026-02-30")).toThrow(BadRequestException)
	})

	it("journal-entry lists include timed entries throughout the final selected day", async () => {
		const { service, selections } = fixture()
		await service.listJournalEntries({ dateFrom: "2026-10-17", dateTo: "2026-10-17" }, "actor")
		expectManilaWindow(selections[0]!)
	})

	it("account-balance trends include the final selected day", async () => {
		const { service, selections } = fixture()
		await service.getAccountBalanceTrend(
			{ startDate: "2026-10-17", endDate: "2026-10-17" },
			"actor"
		)
		expectManilaWindow(selections[0]!)
	})

	it("account-ledger opening balance and movement use the same Manila start boundary", async () => {
		const { service, selections } = fixture(2)
		await service.getAccountLedger(
			{ accountId: 77, dateFrom: "2026-10-17", dateTo: "2026-10-17" },
			"actor"
		)
		const prior = queryFilter(selections[0]!)
		expect(prior.params).toContain("2026-10-16T16:00:00.000Z")
		expect(prior.params).not.toContain("2026-10-17T16:00:00.000Z")
		expect(prior.sql).toContain('"entry_date" <')
		expectManilaWindow(selections[1]!)
	})

	it("the consolidated ledger and its exports use a complete calendar-day window", async () => {
		const { service, selections } = fixture()
		await service.getAccountLedger({ dateFrom: "2026-10-17", dateTo: "2026-10-17" }, "actor")
		expectManilaWindow(selections[0]!)
	})
})

describe("historical manual reversal reporting", () => {
	function expectPostedMovements(query: ReturnType<typeof selection>) {
		const filter = queryFilter(query)
		expect(filter.sql).toContain('"status" in')
		expect(filter.params).toEqual(expect.arrayContaining(["Posted", "Reversed"]))
		expect(filter.params).not.toContain("Draft")
		expect(filter.params).not.toContain("For Review")
	}

	it("retains a legacy reversed original and its posted opposite so the account trend nets to zero", async () => {
		const account = {
			accountId: 77,
			accountCode: "1000",
			title: "Cash",
			classification: "Assets",
			entryDate: new Date("2026-10-17T01:00:00Z"),
		}
		const { service, selections } = fixture(1, [
			[
				{ ...account, debitAmount: "100.00", creditAmount: "0.00" },
				{ ...account, debitAmount: "0.00", creditAmount: "100.00" },
			],
		])
		const result = await service.getAccountBalanceTrend({}, "actor")
		expectPostedMovements(selections[0]!)
		expect(result[0]).toMatchObject({
			totalDebit: "100.00",
			totalCredit: "100.00",
			currentBalance: "0.00",
		})
	})

	it("keeps both movements in account-ledger opening and period balances", async () => {
		const { service, selections } = fixture(2)
		await service.getAccountLedger({ accountId: 77, dateFrom: "2026-10-17" }, "actor")
		expectPostedMovements(selections[0]!)
		expectPostedMovements(selections[1]!)
	})

	it("uses the same posted/reversed scope in consolidated ledgers and exports", async () => {
		const { service, selections } = fixture()
		await service.getAccountLedger({}, "actor")
		expectPostedMovements(selections[0]!)
	})
})
