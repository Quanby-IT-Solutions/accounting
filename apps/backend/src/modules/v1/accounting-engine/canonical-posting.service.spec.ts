import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	chartOfAccounts,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	journalBatches,
	journalBatchLines,
} from "@repo/db/schema"

import { CanonicalPostingService, type CanonicalPostingInput } from "./canonical-posting.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const input: CanonicalPostingInput = {
	companyId: "company-a",
	sourceModule: "payments",
	sourceDocumentType: "sales_payment",
	sourceDocumentId: "42",
	sourceReference: "PAY-42",
	entryDate: new Date("2026-09-30T16:30:00Z"),
	description: "Invoice collection",
	lines: [
		{ accountCode: "1010", debit: "100.00", credit: "0.00" },
		{ accountCode: "1100", debit: "0.00", credit: "100.00" },
	],
}

type TestRow = Record<string, any>

function fixture(
	options: {
		entry?: TestRow
		batch?: TestRow
		periodStatus?: string
		financeAccounts?: TestRow[]
		primaryAccounts?: TestRow[]
		companyAccounts?: TestRow[]
	} = {}
) {
	const state = { entry: options.entry, batch: options.batch }
	const writes: Array<{ table: unknown; values: TestRow | TestRow[] }> = []
	const events: string[] = []
	const filters: any[] = []
	const orders: unknown[] = []
	const conflicts = { nothing: [] as unknown[], update: [] as unknown[] }
	const defaultCompanyAccounts: TestRow[] = [
		{
			id: 1,
			companyId: "company-a",
			accountCode: "1010",
			accountName: "Cash",
			accountType: "asset",
			normalBalance: "debit",
			isActive: true,
			isPostingAccount: true,
		},
		{
			id: 2,
			companyId: "company-a",
			accountCode: "1100",
			accountName: "Receivables",
			accountType: "asset",
			normalBalance: "debit",
			isActive: true,
			isPostingAccount: true,
		},
	]
	const rowSource = (table: unknown, filter?: SQL): TestRow[] => {
		if (table === glJournalEntries) return state.entry ? [state.entry] : []
		if (table === journalBatches) return state.batch ? [state.batch] : []
		if (table === glPeriods) return [{ id: 3, status: options.periodStatus ?? "Open" }]
		if (table === chartOfAccounts) {
			const compiled = filter ? new PgDialect().sqlToQuery(filter) : { sql: "", params: [] }
			if (compiled.sql.includes('"company_id"')) {
				return (options.companyAccounts ?? defaultCompanyAccounts)
					.map((row): TestRow => ({ ...row, isPostingAccount: row.isPostingAccount ?? true }))
					.filter(
						row => row.companyId === compiled.params[0] && row.isActive && row.isPostingAccount
					)
			}
			return (options.primaryAccounts ?? defaultCompanyAccounts)
				.filter(row => compiled.params.includes(row.id))
				.map(row => ({ ...row, isPostingAccount: row.isPostingAccount ?? true }))
		}
		if (table === financeChartAccounts)
			return (
				options.financeAccounts ?? [
					{ id: 1, accountCode: "1010", isActive: true },
					{ id: 2, accountCode: "1100", isActive: true },
				]
			)
		return []
	}
	const tx = {
		execute: jest.fn(async (_statement: SQL) => {
			events.push("lock")
		}),
		select: jest.fn(() => {
			let table: unknown
			let filter: SQL | undefined
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: (value: unknown) => {
					filters.push(value)
					filter = value as SQL
					return query
				},
				limit: () => query,
				orderBy: (value: unknown) => {
					orders.push(value)
					return query
				},
				then: (resolve: (rows: TestRow[]) => unknown) => {
					events.push("read")
					return Promise.resolve(rowSource(table, filter)).then(resolve)
				},
			}
			return query
		}),
		insert: jest.fn((table: unknown) => ({
			values: (values: TestRow | TestRow[]) => {
				writes.push({ table, values })
				const row = Array.isArray(values) ? values[0]! : values
				if (table === journalBatches) state.batch = { ...row, id: 7 }
				if (table === glJournalEntries) state.entry = { ...row, id: 44 }
				return {
					returning: async () => (table === journalBatches ? [state.batch] : [state.entry]),
					onConflictDoNothing: async () => {
						conflicts.nothing.push(table)
					},
					onConflictDoUpdate: async () => {
						conflicts.update.push(table)
					},
					then: (resolve: (value: unknown) => unknown) => Promise.resolve(undefined).then(resolve),
				}
			},
		})),
		update: jest.fn((table: unknown) => ({
			set: (values: TestRow) => ({
				where: async (condition: unknown) => {
					filters.push(condition)
					if (table === journalBatches) Object.assign(state.batch ?? {}, values)
				},
			}),
		})),
		delete: jest.fn(() => ({ where: async () => undefined })),
	}
	const service = Object.create(CanonicalPostingService.prototype) as CanonicalPostingService
	return { service, tx, state, writes, filters, events, conflicts, orders }
}

function journalWrites(writes: ReturnType<typeof fixture>["writes"]) {
	return writes.filter(write =>
		[glJournalEntries, glJournalEntryLines, journalBatches, journalBatchLines].includes(
			write.table as never
		)
	)
}

describe("canonical source posting", () => {
	it("locks the normalized source identity before reading an existing posted source", async () => {
		const { service, tx, filters, events, writes } = fixture({
			entry: { id: 44, referenceNo: "JE-JB-00000007" },
			batch: { id: 7, batchNo: "JB-00000007", journalEntryId: 44 },
		})
		const result = await service.postWithinTransaction(tx, {
			...input,
			companyId: " company-a ",
			sourceModule: " payments ",
			sourceDocumentType: " sales_payment ",
			sourceDocumentId: " 42 ",
		})
		expect(result).toEqual({
			batchId: 7,
			batchNo: "JB-00000007",
			journalEntryId: 44,
			referenceNo: "JE-JB-00000007",
			created: false,
		})
		expect(events).toEqual(["lock", "read", "read"])
		const dialect = new PgDialect()
		const lock = dialect.sqlToQuery(tx.execute.mock.calls[0]![0])
		expect(lock.sql).toContain("pg_advisory_xact_lock(hashtextextended(")
		expect(lock.params).toEqual(["company-a:payments:sales_payment:42"])
		expect(dialect.sqlToQuery(filters[0]).params).toEqual([
			"company-a",
			"payments",
			"sales_payment",
			"42",
		])
		expect(writes).toHaveLength(0)
		expect(tx.delete).not.toHaveBeenCalled()
	})

	it("does not recreate journal lines when a successfully posted source is retried", async () => {
		const { service, tx, writes, state } = fixture()
		const first = await service.postWithinTransaction(tx, input)
		const originalLines = writes.filter(write => write.table === glJournalEntryLines)
		const second = await service.postWithinTransaction(tx, input)
		expect(first.created).toBe(true)
		expect(second).toEqual({ ...first, created: false })
		expect(writes.filter(write => write.table === glJournalEntries)).toHaveLength(1)
		expect(writes.filter(write => write.table === glJournalEntryLines)).toEqual(originalLines)
		expect(originalLines[0]!.values).toHaveLength(2)
		expect(state.entry).toMatchObject({
			period: "October 2026",
			fiscalYear: "2026",
			sourceDocumentId: "42",
		})
		expect(state.batch).toMatchObject({
			status: "posted",
			journalEntryId: first.journalEntryId,
			totalDebit: "100.00",
			totalCredit: "100.00",
		})
	})

	it.each(["companyId", "sourceModule", "sourceDocumentType", "sourceDocumentId"] as const)(
		"rejects a blank %s before locking or writing",
		async key => {
			const { service, tx, writes } = fixture()
			await expect(service.postWithinTransaction(tx, { ...input, [key]: "  " })).rejects.toThrow(
				key === "companyId" ? "company is required" : "complete source identity"
			)
			expect(tx.execute).not.toHaveBeenCalled()
			expect(tx.select).not.toHaveBeenCalled()
			expect(writes).toHaveLength(0)
		}
	)

	it("rejects an existing source without its canonical batch trace", async () => {
		const { service, tx, writes } = fixture({ entry: { id: 44, referenceNo: "JE-44" } })
		await expect(service.postWithinTransaction(tx, input)).rejects.toThrow(
			"already posted without a batch trace"
		)
		expect(journalWrites(writes)).toHaveLength(0)
	})

	it("does not create journal entries or lines in a closed source period", async () => {
		const { service, tx, writes } = fixture({ periodStatus: "Closed" })
		await expect(service.postWithinTransaction(tx, input)).rejects.toThrow(
			"Accounting period 2026-10 is closed"
		)
		expect(journalWrites(writes)).toHaveLength(0)
	})

	it("rejects an unbalanced source before creating a batch or journal", async () => {
		const { service, tx, writes } = fixture()
		await expect(
			service.postWithinTransaction(tx, {
				...input,
				lines: [input.lines[0]!, { accountCode: "1100", debit: 0, credit: 99 }],
			})
		).rejects.toThrow("debits and credits must balance")
		expect(journalWrites(writes)).toHaveLength(0)
	})

	it.each([
		{ financeAccounts: [] },
		{
			financeAccounts: [
				{ id: 1, accountCode: "1010", isActive: true },
				{ id: 2, accountCode: "1100", isActive: false },
			],
		},
	])(
		"rejects missing or inactive canonical account mappings before a journal write",
		async ({ financeAccounts }) => {
			const { service, tx, writes } = fixture({ financeAccounts })
			await expect(service.postWithinTransaction(tx, input)).rejects.toThrow(
				"missing active account mapping"
			)
			expect(journalWrites(writes)).toHaveLength(0)
		}
	)

	it("rejects an unresolved primary account rather than posting to an arbitrary account", async () => {
		const { service, tx, writes } = fixture()
		await expect(
			service.postWithinTransaction(tx, {
				...input,
				lines: [
					{ primaryAccountId: 123, debit: 100, credit: 0 },
					{ primaryAccountId: 456, debit: 0, credit: 100 },
				],
			})
		).rejects.toThrow("A primary posting account is unavailable")
		expect(journalWrites(writes)).toHaveLength(0)
	})

	it.each([
		[{ companyId: "company-b", isActive: true, isPostingAccount: true }],
		[{ companyId: "company-a", isActive: false, isPostingAccount: true }],
		[{ companyId: "company-a", isActive: true, isPostingAccount: false }],
	])(
		"rejects code-only posting without an active company-owned posting account: %j",
		async override => {
			const { service, tx, writes } = fixture({
				companyAccounts: [
					{ id: 1, accountCode: "1010", ...override },
					{
						id: 2,
						accountCode: "1100",
						companyId: "company-a",
						isActive: true,
						isPostingAccount: true,
					},
				],
			})
			await expect(service.postWithinTransaction(tx, input)).rejects.toThrow(
				"active company-owned posting account"
			)
			expect(journalWrites(writes)).toHaveLength(0)
		}
	)

	it.each(["company-a", "company-b"])(
		"accepts that company's own active mappings when codes are reused: %s",
		async companyId => {
			const allAccounts = ["company-a", "company-b"].flatMap((owner, companyIndex) => [
				{
					id: companyIndex * 10 + 1,
					companyId: owner,
					accountCode: "1010",
					accountName: `${owner} Cash`,
					accountType: "asset",
					normalBalance: "debit",
					isActive: true,
					isPostingAccount: true,
				},
				{
					id: companyIndex * 10 + 2,
					companyId: owner,
					accountCode: "1100",
					accountName: `${owner} Receivables`,
					accountType: "asset",
					normalBalance: "debit",
					isActive: true,
					isPostingAccount: true,
				},
			])
			const owned = allAccounts.filter(row => row.companyId === companyId)
			const { service, tx, writes, conflicts } = fixture({
				primaryAccounts: allAccounts,
				companyAccounts: allAccounts,
			})
			const result = await (service as any).resolvePrimaryAccountCodes(tx, companyId, [
				{ primaryAccountId: owned[0]!.id, debit: 100, credit: 0 },
				{ primaryAccountId: owned[1]!.id, debit: 0, credit: 100 },
			])
			expect(result.map((line: TestRow) => line.accountCode)).toEqual(["1010", "1100"])
			const [mapping] = writes.filter(write => write.table === financeChartAccounts)
			expect((mapping!.values as TestRow[]).map(row => row.title)).toEqual([
				`${companyId} Cash`,
				`${companyId} Receivables`,
			])
			expect(conflicts.update).toHaveLength(0)
		}
	)

	it("rejects another company's primary account before copying its canonical mapping", async () => {
		const { service, tx, writes } = fixture({
			primaryAccounts: [{ id: 123, companyId: "company-b", accountCode: "1010", isActive: true }],
		})
		await expect(
			service.postWithinTransaction(tx, {
				...input,
				lines: [
					{ primaryAccountId: 123, debit: 100, credit: 0 },
					{ accountCode: "1100", debit: 0, credit: 100 },
				],
			})
		).rejects.toThrow("not an active posting account for this company")
		expect(writes.filter(write => write.table === financeChartAccounts)).toHaveLength(0)
		expect(journalWrites(writes)).toHaveLength(0)
	})
	it.each([
		{ status: "posted", journalEntryId: null },
		{ status: "queued", journalEntryId: 44 },
	])(
		"does not downgrade a posted or journal-linked batch when exception telemetry runs late",
		async batch => {
			const { service, tx, state, writes } = fixture({ batch: { id: 7, ...batch } })
			Object.defineProperty(service, "db", { value: tx })
			await service.recordException(input, new Error("an earlier posting attempt failed"))
			expect(state.batch).toEqual({ id: 7, ...batch })
			expect(tx.update).not.toHaveBeenCalled()
			expect(writes).toHaveLength(0)
		}
	)

	it("conditions a queued-batch telemetry update on still being unposted at write time", async () => {
		const { service, tx, filters } = fixture({
			batch: { id: 7, status: "queued", journalEntryId: null },
		})
		Object.defineProperty(service, "db", { value: tx })
		await service.recordException(input, new Error("missing account mapping"))
		expect(tx.update).toHaveBeenCalledTimes(1)
		const updateFilter = new PgDialect().sqlToQuery(filters.at(-1))
		expect(updateFilter.sql).toContain('"journal_entry_id" is null')
		expect(updateFilter.sql).toContain('"status" <>')
		expect(updateFilter.params).toEqual([7, "posted"])
	})
	it("initializes cash, receivable, and revenue mappings in the same order for invoice and collection postings", async () => {
		const companyAccounts = [
			{
				id: 3,
				companyId: "company-a",
				accountCode: "4000",
				accountName: "Revenue",
				accountType: "revenue",
				normalBalance: "credit",
				isActive: true,
			},
			{
				id: 1,
				companyId: "company-a",
				accountCode: "1010",
				accountName: "Cash",
				accountType: "asset",
				normalBalance: "debit",
				isActive: true,
			},
			{
				id: 2,
				companyId: "company-a",
				accountCode: "1100",
				accountName: "Receivables",
				accountType: "asset",
				normalBalance: "debit",
				isActive: true,
			},
		]
		const { service, tx, writes, conflicts, filters, orders } = fixture({
			primaryAccounts: companyAccounts,
			companyAccounts,
		})
		const resolve = (service as any).resolvePrimaryAccountCodes.bind(service)
		const sale = await resolve(tx, "company-a", [
			{ primaryAccountId: 2, debit: 100, credit: 0 },
			{ primaryAccountId: 3, debit: 0, credit: 100 },
		])
		const collection = await resolve(tx, "company-a", [
			{ primaryAccountId: 1, debit: 100, credit: 0 },
			{ primaryAccountId: 2, debit: 0, credit: 100 },
		])
		expect(sale.map((line: TestRow) => line.accountCode)).toEqual(["1100", "4000"])
		expect(collection.map((line: TestRow) => line.accountCode)).toEqual(["1010", "1100"])
		const mappingWrites = writes.filter(write => write.table === financeChartAccounts)
		expect(mappingWrites).toHaveLength(2)
		for (const write of mappingWrites) {
			expect((write.values as TestRow[]).map(row => row.accountCode)).toEqual([
				"1010",
				"1100",
				"4000",
			])
		}
		expect(conflicts.nothing).toEqual([financeChartAccounts, financeChartAccounts])
		expect(conflicts.update).toHaveLength(0)
		expect(tx.update).not.toHaveBeenCalled()
		expect(orders).toEqual([chartOfAccounts.accountCode, chartOfAccounts.accountCode])
		const companyFilters = filters
			.map(filter => new PgDialect().sqlToQuery(filter))
			.filter(filter => filter.sql.includes('"company_id"'))
		expect(companyFilters).toHaveLength(4)
		for (const filter of companyFilters) expect(filter.params).toEqual(["company-a", true, true])
	})

	it("does not reactivate an existing inactive finance mapping during source posting", async () => {
		const companyAccounts = [
			{
				id: 1,
				companyId: "company-a",
				accountCode: "1010",
				accountName: "Cash",
				accountType: "asset",
				normalBalance: "debit",
				isActive: true,
			},
			{
				id: 2,
				companyId: "company-a",
				accountCode: "1100",
				accountName: "Receivables",
				accountType: "asset",
				normalBalance: "debit",
				isActive: true,
			},
		]
		const { service, tx, writes, conflicts } = fixture({
			primaryAccounts: companyAccounts,
			companyAccounts,
			financeAccounts: [
				{ id: 1, accountCode: "1010", isActive: true },
				{ id: 2, accountCode: "1100", isActive: false },
			],
		})
		await expect(
			service.postWithinTransaction(tx, {
				...input,
				lines: [
					{ primaryAccountId: 1, debit: 100, credit: 0 },
					{ primaryAccountId: 2, debit: 0, credit: 100 },
				],
			})
		).rejects.toThrow("missing active account mapping(s): 1100")
		expect(conflicts.update).toHaveLength(0)
		expect(conflicts.nothing).toContain(financeChartAccounts)
		expect(journalWrites(writes)).toHaveLength(0)
	})
})

describe("company posting account eligibility", () => {
	it.each(["draft", "for_review", "archived"])(
		"rejects code-based posting to a %s company account",
		async status => {
			const { tx, writes } = fixture({
				companyAccounts: [
					{
						id: 1,
						companyId: "company-a",
						accountCode: "1010",
						isActive: true,
						isPostingAccount: true,
						status,
					},
				],
			})
			await expect(
				(new CanonicalPostingService() as any).resolvePrimaryAccountCodes(tx, "company-a", [
					{ accountCode: "1010", debit: "100", credit: "0" },
				])
			).rejects.toThrow(/active company-owned posting account/)
			expect(writes).toHaveLength(0)
		}
	)

	it.each([
		{ isPostingAccount: false },
		{ status: "draft" },
		{ status: "for_review" },
		{ status: "archived" },
		{ companyId: "another-company" },
		{ isActive: false },
	])("rejects explicit primary account %j before ledger writes", async invalid => {
		const { tx, writes } = fixture({
			primaryAccounts: [
				{
					id: 1,
					companyId: "company-a",
					accountCode: "1010",
					isActive: true,
					isPostingAccount: true,
					...invalid,
				},
			],
		})
		const service = new CanonicalPostingService()
		await expect(
			(service as any).resolvePrimaryAccountCodes(tx, "company-a", [
				{ primaryAccountId: 1, debit: "100", credit: "0" },
			])
		).rejects.toThrow(/not an active posting account/)
		expect(writes).toHaveLength(0)
	})
})
