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
	hydrateJournalEntries: (
		rows: unknown[]
	) => Promise<{ id: number; description: string; sourceDescription?: string | null }[]>
	getJournalLineRows: (entryIds: number[]) => Promise<unknown[]>
	syncFinanceChartAccountsFromPrimaryChart: (companyId: string) => Promise<void>
	getChartAccountRowForLedger: (input: object) => Promise<unknown>
	resolveDimensionNames: (rows: unknown[]) => Promise<unknown>
	parseFilterDate: (value: string, endExclusive?: boolean) => Date
	resolveNormalBalance: (
		normalBalance: "debit" | "credit" | null,
		classification: string | null
	) => "debit" | "credit"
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
	return { service, internals, selections, select }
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

describe("Contra Asset ledger classification", () => {
	it("keeps Contra Asset accounts available through their display classification filter", async () => {
		const account = {
			id: 77,
			accountCode: "1590",
			accountName: "Accumulated Depreciation",
			accountType: "contra_asset",
			normalBalance: "credit",
			isActive: true,
			createdAt: new Date("2026-11-29T00:00:00Z"),
			updatedAt: new Date("2026-11-29T00:00:00Z"),
		}
		const { service } = fixture(1, [[account, { ...account, id: 78, accountType: "asset" }]])
		const accounts = await service.listChartAccounts({ classification: "Contra Asset" }, "actor")
		expect(accounts).toHaveLength(1)
		expect(accounts[0]).toMatchObject({ classification: "Contra Asset", normalBalance: "credit" })
	})

	it.each(["contra_asset", "Contra Asset"])(
		"uses credit for missing %s normal balance while preserving an explicit choice",
		classification => {
			const { internals } = fixture()
			expect(internals.resolveNormalBalance(null, classification)).toBe("credit")
			expect(internals.resolveNormalBalance("debit", classification)).toBe("debit")
		}
	)
})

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

	it("the consolidated ledger uses a complete calendar-day window", async () => {
		const { service, selections } = fixture()
		await service.getAccountLedger({ dateFrom: "2026-10-17", dateTo: "2026-10-17" }, "actor")
		expectManilaWindow(selections[0]!)
	})
})

describe("General Journal list scope", () => {
	it.each(["manual", "general"] as const)(
		"applies the same positive manual scope for %s",
		async journalScope => {
			const { service, selections } = fixture()
			await service.listJournalEntries({ journalScope }, "actor")
			const filter = queryFilter(selections[0]!)
			expect(filter.params).toContain("company-a")
			expect(filter.params).toEqual(
				expect.arrayContaining([
					"general-journal",
					"manual",
					"manual-journal",
					"manual-journal-reversal",
				])
			)
			expect(filter.sql).toContain('"looseleaf_source_documents"."canonical_journal_entry_id"')
			expect(filter.sql).toContain('"general_journal_original"."company_id"')
			expect(filter.sql).toContain('"gl_journal_entries"."reversed_entry_id"')
			expect(filter.sql).toContain('"gl_journal_entries"."is_manual" = true')
		}
	)

	it.each([{}, { journalScope: "all" as const }])(
		"keeps the default/all ledger entry list unfiltered across books (%j)",
		async input => {
			const { service, selections } = fixture()
			await service.listJournalEntries(input, "actor")
			const filter = queryFilter(selections[0]!)
			expect(filter.params).toEqual(["company-a"])
			expect(filter.sql).not.toContain("general_journal_original")
			expect(filter.sql).not.toContain("looseleaf_source_documents")
		}
	)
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

	it("uses the same posted/reversed scope in consolidated ledgers", async () => {
		const { service, selections } = fixture()
		await service.getAccountLedger({}, "actor")
		expectPostedMovements(selections[0]!)
	})
})

describe("general journal source explanations", () => {
	function entry(id: number, options: Record<string, unknown> = {}) {
		return {
			id,
			companyId: "company-a",
			isManual: false,
			description: `Apply PAY-${id} to invoice`,
			referenceNo: `JE-${id}`,
			entryDate: new Date("2026-11-06T02:00:00Z"),
			createdAt: new Date("2026-11-06T02:00:00Z"),
			updatedAt: new Date("2026-11-06T02:00:00Z"),
			fiscalYear: "2026",
			period: "November 2026",
			currencyCode: null,
			...options,
		}
	}
	function book(entryId: number, description: string, companyId = "company-a") {
		return { entryId, description, companyId }
	}
	function hydrationFixture(books: ReturnType<typeof book>[], generated = true) {
		const fixtureResult = fixture(generated ? 2 : 1, [[], books])
		jest.mocked(fixtureResult.internals.hydrateJournalEntries).mockRestore()
		jest.spyOn(fixtureResult.internals, "getJournalLineRows").mockResolvedValue([])
		return fixtureResult
	}

	it("projects the linked book explanation without replacing the canonical payment description", async () => {
		const { internals, selections, select } = hydrationFixture([
			book(2069, " Cash received for sales invoice 000003 "),
			book(2068, "Bookkeeping"),
		])
		const rows = [entry(2069), entry(2068)]
		const result = await internals.hydrateJournalEntries(rows)
		expect(result).toEqual([
			expect.objectContaining({
				id: 2069,
				description: "Apply PAY-2069 to invoice",
				sourceDescription: "Cash received for sales invoice 000003",
			}),
			expect.objectContaining({
				id: 2068,
				description: "Apply PAY-2068 to invoice",
				sourceDescription: "Bookkeeping",
			}),
		])
		expect(rows[0]!.description).toBe("Apply PAY-2069 to invoice")
		expect(select).toHaveBeenCalledTimes(2)
		const filter = queryFilter(selections[1]!)
		expect(filter.sql).toContain('"looseleaf_source_documents"."company_id" =')
		expect(filter.sql).toContain('"canonical_journal_entry_id" in')
		expect(filter.params).toEqual(["company-a", 2069, 2068])
	})

	it("leaves manual journal explanations authoritative and excludes them from source lookups", async () => {
		const { internals, selections } = hydrationFixture([
			book(1, "Unrelated source explanation"),
			book(2, "Receipt explanation"),
		])
		const result = await internals.hydrateJournalEntries([
			entry(1, { isManual: true, description: "User-entered manual explanation" }),
			entry(2),
		])
		expect(result[0]).toMatchObject({
			description: "User-entered manual explanation",
			sourceDescription: null,
		})
		expect(result[1]!.sourceDescription).toBe("Receipt explanation")
		expect(queryFilter(selections[1]!).params).toEqual(["company-a", 2])
	})

	it("does not read book records when only manual journals are being hydrated", async () => {
		const { internals, select } = hydrationFixture([], false)
		const [result] = await internals.hydrateJournalEntries([entry(1, { isManual: true })])
		expect(result!.sourceDescription).toBeNull()
		expect(select).toHaveBeenCalledTimes(1)
	})

	it("falls back for conflicting, empty, or missing explanations and accepts identical linked text", async () => {
		const { internals } = hydrationFixture([
			book(1, "Explanation A"),
			book(1, "Explanation B"),
			book(2, "   "),
			book(3, "Same explanation"),
			book(3, " Same explanation "),
		])
		const result = await internals.hydrateJournalEntries([entry(1), entry(2), entry(3), entry(4)])
		expect(result.map(row => row.sourceDescription)).toEqual([null, null, "Same explanation", null])
	})

	it("never projects a different company's book text or crosses company-entry pairs", async () => {
		const { internals, selections } = hydrationFixture([
			book(1, "Private company B explanation", "company-b"),
			book(2, "Wrong company A entry", "company-a"),
			book(2, "Company B receipt", "company-b"),
			book(1, "Unrequested company explanation", "company-c"),
		])
		const result = await internals.hydrateJournalEntries([
			entry(1),
			entry(2, { companyId: "company-b" }),
		])
		expect(result.map(row => row.sourceDescription)).toEqual([null, "Company B receipt"])
		const filter = queryFilter(selections[1]!)
		expect(filter.params).toEqual(["company-a", 1, "company-b", 2])
		expect(filter.sql).toContain(" or ")
	})
})
