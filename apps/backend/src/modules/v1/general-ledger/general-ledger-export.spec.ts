import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common"
import { inflateSync } from "node:zlib"
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { GeneralLedgerService } from "./general-ledger.service"
import type { LedgerBookSection } from "./ledger-book"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))

function selection(rows: unknown[] = [], error?: Error) {
	const query = {
		from: jest.fn(),
		where: jest.fn(),
		orderBy: jest.fn(),
		innerJoin: jest.fn(),
		leftJoin: jest.fn(),
		limit: jest.fn(),
		then: (resolve: (rows: unknown[]) => unknown, reject: (error: Error) => unknown) =>
			(error ? Promise.reject(error) : Promise.resolve(rows)).then(resolve, reject),
	}
	for (const key of ["from", "where", "orderBy", "innerJoin", "leftJoin", "limit"] as const)
		query[key].mockReturnValue(query)
	return query
}

const cashAccount = {
	id: 77,
	accountCode: "1010",
	title: "Cash on Hand",
	classification: "asset",
	normalBalance: "debit",
}
const cashMovement = {
	lineId: 101,
	entryId: 11,
	entryDate: new Date("2026-10-17T05:30:00+08:00"),
	period: "October 2026",
	referenceNo: "JE-original",
	description: "Original collection",
	accountCode: "1010",
	accountTitle: "Cash on Hand",
	debit: "100.00",
	credit: "0.00",
	remarks: null,
	sourceModule: "payments",
	sourceDocumentType: "sales_payment",
	sourceDocumentId: "25",
	sourceReference: "PAY-25",
	branchId: 3,
	terminalId: 4,
	customerId: 5,
	supplierId: null,
}
const reversedCashMovement = {
	...cashMovement,
	lineId: 103,
	entryId: 12,
	referenceNo: "JE-reversal",
	description: "Reversal of original collection",
	sourceDocumentType: "sales_payment_refund",
	sourceDocumentId: "26",
	debit: "0.00",
	credit: "100.00",
}

type Internals = {
	syncFinanceChartAccountsFromPrimaryChart: (companyId: string) => Promise<void>
	resolveDimensionNames: (rows: unknown[], companyId: string) => Promise<unknown>
	hydrateJournalEntries: (rows: unknown[]) => Promise<V1Outputs["glJournalEntries"]["list"]>
	readCompanyAccountBook: (
		input: V1Inputs["glAccountBalances"]["book"],
		companyId: string
	) => Promise<LedgerBookSection[]>
}

function fixture(queries: ReturnType<typeof selection>[]) {
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "actor-a",
		companyId: "company-a",
		isAdmin: true,
	} as never)
	const select = jest.fn()
	queries.forEach(query => select.mockReturnValueOnce(query))
	const values = jest.fn().mockResolvedValue(undefined)
	const insert = jest.fn(() => ({ values }))
	jest.mocked(createDBClient).mockReturnValue({ select, insert } as never)
	const service = new GeneralLedgerService()
	const internals = service as unknown as Internals
	const sync = jest.spyOn(internals, "syncFinanceChartAccountsFromPrimaryChart").mockResolvedValue()
	jest.spyOn(internals, "resolveDimensionNames").mockResolvedValue({
		branches: new Map([[3, "Main Office"]]),
		terminals: new Map([[4, "Terminal 4"]]),
		customers: new Map([[5, "Verified Customer"]]),
		suppliers: new Map(),
	})
	return { service, internals, select, insert, values, sync }
}

function filter(query: ReturnType<typeof selection>) {
	return new PgDialect().sqlToQuery(query.where.mock.calls[0]![0])
}

function expectPostedScope(query: ReturnType<typeof selection>) {
	const compiled = filter(query)
	expect(compiled.sql).toContain('"gl_journal_entries"."company_id" =')
	expect(compiled.sql).toContain('"gl_journal_entries"."status" in')
	expect(compiled.params).toEqual(expect.arrayContaining(["company-a", "Posted", "Reversed"]))
	expect(compiled.params).not.toContain("Draft")
	expect(compiled.params).not.toContain("For Review")
	return compiled
}

function csvRows(content: string) {
	const rows: string[][] = []
	let row: string[] = [],
		field = "",
		quoted = false
	for (let index = 0; index < content.length; index++) {
		const character = content[index]!
		if (character === '"') {
			if (quoted && content[index + 1] === '"') {
				field += '"'
				index++
			} else quoted = !quoted
		} else if (!quoted && (character === "," || character === "\n")) {
			row.push(field)
			field = ""
			if (character === "\n") {
				rows.push(row)
				row = []
			}
		} else field += character
	}
	row.push(field)
	rows.push(row)
	return rows
}

function pdfContent(pdf: Buffer) {
	return [...pdf.toString("latin1").matchAll(/\bstream\r?\n([\s\S]*?)\r?\nendstream/g)]
		.map(([, stream]) => inflateSync(Buffer.from(stream ?? "", "latin1")).toString("latin1"))
		.join("\n")
}

function pdfLines(content: string) {
	return [...content.matchAll(/\[([^\n]*?)\]\s*TJ/g)].map(([, data]) =>
		[...(data ?? "").matchAll(/<([0-9a-f]+)>/gi)]
			.map(([, hex]) => Buffer.from(hex ?? "", "hex").toString("latin1"))
			.join("")
	)
}

describe("general ledger book PDF", () => {
	it("prints both halves and repeats column headings when account movements span pages", async () => {
		const organization = selection([
			{
				name: "Demo Organization",
				address: "Quezon City",
				tin: "123456789",
				branchCode: "00007",
				businessTaxRegime: "vat",
			},
		])
		const { service, internals } = fixture([organization, selection([{ name: "Report Operator" }])])
		const line = {
			date: "2026-12-31",
			dateLabel: "31-Dec",
			particular: "Sales",
			ref: "SDJ" as const,
		}
		const section: LedgerBookSection = {
			accountCode: "4050",
			accountName: "Registry Services Revenue",
			classification: "income",
			normalBalance: "credit",
			year: 2026,
			debitLines: [{ ...line, particular: "Refund movement", amount: "1150.00" }],
			creditLines: Array.from({ length: 33 }, (_, index) => ({
				...line,
				particular: `Posted sales batch ${index + 1}`,
				amount: "8750.00",
			})),
			debitTotal: "1150.00",
			creditTotal: "288750.00",
			endingBalance: "287600.00",
			endingSide: "credit",
			endingDateLabel: "31-Dec",
		}
		const readBook = jest.spyOn(internals, "readCompanyAccountBook").mockResolvedValue([section])
		const input = {
			year: 2026,
			month: 12,
			accountCode: "4050",
			search: "sales",
			hideInactive: false,
		}
		const pdf = await service.accountBookPdf(input, "actor-a")
		const lines = pdfLines(pdfContent(pdf))
		expect(pdf.toString("latin1")).toContain("/MediaBox [0 0 841.89 595.28]")
		expect(readBook).toHaveBeenCalledWith(input, "company-a")
		expect(filter(organization).params).toEqual(["company-a"])
		expect(lines).toEqual(
			expect.arrayContaining([
				"General Ledger",
				"Demo Organization",
				"VAT REG TIN 123-456-789-00007",
				"Period: 2026-12",
				"Generated by: Report Operator (actor-a)",
				"4050 - Registry Services Revenue",
				"1,150.00",
				"288,750.00",
				"287,600.00",
				"Posted sales batch 33",
				"Debit total",
				"Credit total",
				"Ending balance",
			])
		)
		expect(lines.filter(line => line === "Credit").length).toBeGreaterThan(1)
		expect(lines.filter(line => line === "8,750.00")).toHaveLength(33)
	})
})

describe("journal entry voucher PDF", () => {
	const voucherRow = {
		createdById: "creator",
		preparerId: "preparer",
		reviewerId: "reviewer",
		postedById: "poster",
		createdAt: new Date("2026-12-10T16:21:00.000Z"),
		postedAt: new Date("2026-12-11T00:30:00.000Z"),
	}
	const voucher = {
		status: "Posted",
		referenceNo: "JEV-DEMO-0001",
		entryDate: "2026-12-11",
		period: "December 2026",
		fiscalYear: "2026",
		currencyCode: "PHP",
		source: { sourceReference: "SRC-TEST-17" },
		description: "Inventory allocation",
		lines: [
			{ accountCode: "1300", accountTitle: "Inventory", debitAmount: "5.00", creditAmount: "0.00" },
			{ accountCode: "2100", accountTitle: "Payables", debitAmount: "0.00", creditAmount: "5.00" },
		],
		totalDebit: "5.00",
		totalCredit: "5.00",
	}
	const organization = {
		name: "Demo Organization",
		address: "Quezon City",
		tin: "123-456-789-000",
		branchCode: "00007",
		businessTaxRegime: "non_vat",
		softwareName: "QAcctg",
		softwareVersion: "5.4.3",
	}
	const people = [
		{ id: "actor-a", name: "Exporting Clerk" },
		{ id: "preparer", name: "Voucher Preparer" },
		{ id: "reviewer", name: "Reviewing Accountant" },
		{ id: "poster", name: "Posting Accountant" },
	]

	it.each(["Posted", "Reversed"])(
		"prints the registered identity, actual participants, numeric totals and posting indicator for %s entries",
		async status => {
			const query = selection([voucherRow])
			const { service, internals } = fixture([query, selection([organization]), selection(people)])
			jest
				.spyOn(internals, "hydrateJournalEntries")
				.mockResolvedValue([{ ...voucher, status }] as never)
			const env = jest.replaceProperty(process, "env", { ...process.env, APP_VERSION: "" })
			try {
				const pdf = await service.journalVoucherPdf(17, "actor-a")
				const content = pdfContent(pdf)
				const lines = pdfLines(content)
				expect(pdf.subarray(0, 5).toString()).toBe("%PDF-")
				expect(filter(query).params).toEqual([17, "company-a"])
				expect(lines).toEqual(
					expect.arrayContaining([
						"Demo Organization",
						"NON-VAT REG TIN 123-456-789-00007",
						"Voucher created: 2026-12-11T00:21:00.000+08:00",
						"Software: Quanby Computerized Accounting System, version 5.4.3",
						"Generated by: Exporting Clerk (actor-a)",
						expect.stringMatching(/^Generated at: .+\+08:00$/),
						"Prepared by",
						"Voucher Preparer",
						"Certified Correct",
						"Reviewing Accountant",
						"Posted by: Posting Accountant",
						"Account code",
						"1300",
						"2100",
						"Totals",
					])
				)
				expect(lines.filter(line => line === "Yes")).toHaveLength(2)
				expect(lines.filter(line => line === "5.00")).toHaveLength(4)
				expect(lines.join(" ")).not.toContain("UACS")
			} finally {
				env.restore()
			}
		}
	)

	it("leaves the certification unsigned and omits internal draft taxpayer identifiers", async () => {
		const row = { ...voucherRow, reviewerId: null, postedById: null, postedAt: null }
		const unregistered = {
			...organization,
			tin: "PENDING:123456789",
			businessTaxRegime: "unconfigured",
		}
		const { service, internals } = fixture([
			selection([row]),
			selection([unregistered]),
			selection(people),
		])
		jest
			.spyOn(internals, "hydrateJournalEntries")
			.mockResolvedValue([{ ...voucher, status: "Draft" }] as never)
		const lines = pdfLines(pdfContent(await service.journalVoucherPdf(17, "actor-a")))
		expect(lines).toContain("Certified Correct")
		expect(lines).not.toContain("Reviewing Accountant")
		expect(lines.join(" ")).not.toMatch(/Posted by:|123456789|REG TIN/)
		expect(lines.filter(line => line === "No")).toHaveLength(2)
	})
})

describe("ledger CSV exports use the displayed posted movements", () => {
	beforeEach(() => jest.clearAllMocks())

	it.each([{ accountId: 77 }, { accountCode: "1010" }])(
		"exports only the selected account's lines for %j, retaining both sides of a legacy reversal",
		async input => {
			const accountQuery = selection([cashAccount])
			const movements = selection([cashMovement, reversedCashMovement])
			const { service, values, select } = fixture([accountQuery, movements])
			const result = await service.exportLedger(input, "actor-a")
			const [header, ...rows] = csvRows(result.content)
			expect(header).toHaveLength(14)
			expect(result).toMatchObject({ mimeType: "text/csv", rowCount: 2 })
			expect(rows.map(row => row[0])).toEqual(["JE-original", "JE-reversal"])
			expect(rows.map(row => row[3])).toEqual(["1010", "1010"])
			expect(rows.map(row => row[2])).toEqual(["October 2026", "October 2026"])
			expect(rows.reduce((sum, row) => sum + Number(row[6]) - Number(row[7]), 0)).toBe(0)
			expect(rows[0]!.slice(8)).toEqual([
				"payments",
				"sales_payment #25",
				"Main Office",
				"Terminal 4",
				"Verified Customer",
				"",
			])
			const compiled = expectPostedScope(movements)
			expect(compiled.sql).toContain('"gl_journal_entry_lines"."account_id" =')
			expect(compiled.params).toContain(77)
			const ownership = new PgDialect().sqlToQuery(accountQuery.innerJoin.mock.calls[0]![1])
			expect(ownership.params).toContain("company-a")
			expect(select).toHaveBeenCalledTimes(2)
			expect(values).toHaveBeenCalledWith(
				expect.objectContaining({
					companyId: "company-a",
					userId: "actor-a",
					entityId: "77",
					newValues: expect.objectContaining({ accountId: 77, accountCode: "1010", rowCount: 2 }),
				})
			)
		}
	)

	it("keeps the consolidated original and opposite journals, with the same totals and lines as the ledger", async () => {
		const rows = [
			cashMovement,
			{
				...cashMovement,
				lineId: 102,
				accountCode: "1100",
				accountTitle: "Accounts Receivable",
				debit: "0.00",
				credit: "100.00",
			},
			reversedCashMovement,
			{
				...reversedCashMovement,
				lineId: 104,
				accountCode: "1100",
				accountTitle: "Accounts Receivable",
				debit: "100.00",
				credit: "0.00",
			},
		]
		const ledgerQuery = selection(rows),
			exportQuery = selection(rows)
		const { service } = fixture([ledgerQuery, exportQuery])
		const ledger = await service.getAccountLedger({}, "actor-a")
		const result = await service.exportLedger({ status: "Draft" }, "actor-a")
		const exported = csvRows(result.content).slice(1)
		expect(result.rowCount).toBe(4)
		expect(exported.map(row => [row[0], row[3], row[6], row[7]])).toEqual(
			ledger.lines.map(line => [line.referenceNo, line.accountCode, line.debit, line.credit])
		)
		expect(exported.reduce((sum, row) => sum + Number(row[6]), 0).toFixed(2)).toBe(
			ledger.totalDebit
		)
		expect(exported.reduce((sum, row) => sum + Number(row[7]), 0).toFixed(2)).toBe(
			ledger.totalCredit
		)
		expectPostedScope(ledgerQuery)
		expectPostedScope(exportQuery)
	})

	it("applies account, period, Manila dates, fiscal year, source and every dimension to the selected lines", async () => {
		const periodQuery = selection([{ id: 9, companyId: "company-a", label: "October 2026" }])
		const accountQuery = selection([cashAccount]),
			movements = selection([cashMovement])
		const { service, values, select } = fixture([periodQuery, accountQuery, movements])
		await service.exportLedger(
			{
				accountCode: "1010",
				periodId: 9,
				fiscalYear: "2026",
				dateFrom: "2026-10-17",
				dateTo: "2026-10-17",
				sourceModule: "payments",
				branchId: 3,
				terminalId: 4,
				customerId: 5,
				supplierId: 6,
				exportedById: "spoofed-actor",
			},
			"actor-a"
		)
		const compiled = expectPostedScope(movements)
		for (const name of [
			"branch_id",
			"terminal_id",
			"customer_id",
			"supplier_id",
			"source_module",
			"fiscal_year",
			"period",
		])
			expect(compiled.sql).toContain(`"gl_journal_entries"."${name}" =`)
		expect(compiled.params).toEqual(
			expect.arrayContaining([77, "October 2026", "2026", "payments", 3, 4, 5, 6])
		)
		expect(filter(movements).params).toEqual(
			expect.arrayContaining(["2026-10-16T16:00:00.000Z", "2026-10-17T16:00:00.000Z"])
		)
		expect(filter(movements).sql).toContain('"entry_date" >=')
		expect(filter(movements).sql).toContain('"entry_date" <')
		// Activity exports need no scan of all earlier account movements for a beginning balance.
		expect(select).toHaveBeenCalledTimes(3)
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({
				userId: "actor-a",
				newValues: expect.objectContaining({
					branchId: 3,
					terminalId: 4,
					customerId: 5,
					supplierId: 6,
				}),
			})
		)
	})

	it("preserves the CSV column contract and quotes recorded commas, quotes and newlines", async () => {
		const { service } = fixture([
			selection([{ ...cashMovement, description: 'Recorded, "source"\nsecond line' }]),
		])
		const result = await service.exportLedger({}, "actor-a")
		const [header, row] = csvRows(result.content)
		expect(header).toEqual([
			"Reference No",
			"Entry Date",
			"Period",
			"Account Code",
			"Account Title",
			"Description",
			"Debit",
			"Credit",
			"Source Module",
			"Source Document",
			"Branch",
			"Terminal",
			"Customer",
			"Supplier",
		])
		expect(row).toHaveLength(header!.length)
		expect(row![5]).toBe('Recorded, "source"\nsecond line')
		expect(row![1]).toBe("2026-10-17")
	})

	it("returns only a header for an empty scoped ledger", async () => {
		const query = selection([])
		const { service, select } = fixture([query])
		const result = await service.exportLedger({}, "actor-a")
		expect(result.rowCount).toBe(0)
		expect(csvRows(result.content)).toHaveLength(1)
		expectPostedScope(query)
		expect(select).toHaveBeenCalledTimes(1)
	})

	it("neutralizes formulas in exported record descriptions", async () => {
		const { service } = fixture([selection([{ ...cashMovement, description: "=1+1" }])])
		const result = await service.exportLedger({}, "actor-a")
		expect(csvRows(result.content)[1]?.[5]).toBe("'=1+1")
	})

	it("applies the custom title and columns to the scoped export and records the layout", async () => {
		const { service, values } = fixture([selection([cashMovement])])
		const layout = { title: "=Custom", columns: ["credit", "referenceNo"] } as const
		const result = await service.exportLedger(
			{ branchId: 3, layout: { ...layout, columns: [...layout.columns] } },
			"actor-a"
		)
		expect(csvRows(result.content)).toEqual([
			["'=Custom", ""],
			["Credit", "Reference No"],
			["0.00", "JE-original"],
		])
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({ newValues: expect.objectContaining({ branchId: 3, layout }) })
		)
	})

	it("rejects an unavailable actor before queries or export auditing", async () => {
		const { service, select, insert } = fixture([])
		jest
			.mocked(requireCompanyActor)
			.mockRejectedValueOnce(new ForbiddenException("Company assignment is required"))
		await expect(service.exportLedger({}, "actor-a")).rejects.toThrow(ForbiddenException)
		expect(select).not.toHaveBeenCalled()
		expect(insert).not.toHaveBeenCalled()
	})

	it("rejects an account without an owned company mapping before reading or auditing movements", async () => {
		const accountQuery = selection([])
		const { service, select, insert } = fixture([accountQuery])
		await expect(service.exportLedger({ accountId: 999 }, "actor-a")).rejects.toThrow(
			NotFoundException
		)
		const ownership = new PgDialect().sqlToQuery(accountQuery.innerJoin.mock.calls[0]![1])
		expect(ownership.sql).toContain('"chart_of_accounts"."company_id" =')
		expect(ownership.params).toContain("company-a")
		expect(filter(accountQuery).params).toContain(999)
		expect(select).toHaveBeenCalledTimes(1)
		expect(insert).not.toHaveBeenCalled()
	})

	it("retains the foreign-company period guard without reading or auditing its movements", async () => {
		const { service, select, insert, sync } = fixture([
			selection([{ id: 9, companyId: "company-b", label: "October 2026" }]),
		])
		await expect(service.exportLedger({ periodId: 9 }, "actor-a")).rejects.toThrow(
			"outside the authenticated company"
		)
		expect(select).toHaveBeenCalledTimes(1)
		expect(sync).not.toHaveBeenCalled()
		expect(insert).not.toHaveBeenCalled()
	})

	it("rejects invalid calendar dates before querying or auditing ledger movements", async () => {
		const { service, select, insert } = fixture([])
		await expect(service.exportLedger({ dateTo: "2026-02-30" }, "actor-a")).rejects.toThrow(
			BadRequestException
		)
		expect(select).not.toHaveBeenCalled()
		expect(insert).not.toHaveBeenCalled()
	})

	it("propagates a failed ledger read instead of exporting partial data or writing a success audit", async () => {
		const { service, insert } = fixture([selection([], new Error("ledger query failed"))])
		await expect(service.exportLedger({}, "actor-a")).rejects.toThrow("ledger query failed")
		expect(insert).not.toHaveBeenCalled()
	})

	it("keeps a successful CSV available if optional export auditing fails", async () => {
		const { service, values } = fixture([selection([cashMovement])])
		values.mockRejectedValueOnce(new Error("audit storage unavailable"))
		await expect(service.exportLedger({}, "actor-a")).resolves.toMatchObject({ rowCount: 1 })
	})
})
