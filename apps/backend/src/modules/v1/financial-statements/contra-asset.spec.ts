import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { FinancialStatementsService } from "./financial-statements.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/workspace-context", () => ({ getWorkspaceActor: jest.fn() }))
jest.mock("./financial-statement-document", () => ({}))

type BalanceResult = {
	accounts: {
		accountId: number | null
		accountCode: string
		accountName: string
		classification: string | null
		normalBalance: "debit" | "credit" | null
		beginningNet: number
		periodDebit: number
		periodCredit: number
		endingNet: number
	}[]
}

type Internals = {
	computeBalances: (period: object, companyId: string) => Promise<BalanceResult>
	buildStatement: (
		statementType: "balance_sheet" | "income_statement",
		balances: BalanceResult,
		comparative: BalanceResult | null
	) => {
		lines: {
			accountCode: string | null
			label: string
			section: string
			amount: number
			comparativeAmount: number
		}[]
		netAmount: number
	}
}

function selection(rows: unknown[]) {
	const query = {
		from: jest.fn(),
		innerJoin: jest.fn(),
		leftJoin: jest.fn(),
		where: jest.fn(),
		orderBy: jest.fn(),
		then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const name of ["from", "innerJoin", "leftJoin", "where", "orderBy"] as const)
		query[name].mockReturnValue(query)
	return query
}

describe("Contra Asset statement balances", () => {
	it.each(["contra_asset", "Contra Asset"])(
		"includes %s credit balances as reductions of assets, including comparative totals",
		async classification => {
			const row = {
				entryId: 1,
				period: "November 2026",
				accountId: 1,
				accountCode: "1500",
				accountName: "Equipment",
				classification: "Asset",
				normalBalance: "debit",
				debitAmount: "1000.00",
				creditAmount: "0.00",
			}
			const select = jest
				.fn()
				.mockReturnValueOnce(selection([{ label: "November 2026", periodNo: 11 }]))
				.mockReturnValueOnce(
					selection([
						row,
						{
							...row,
							accountId: 2,
							accountCode: "1590",
							accountName: "Accumulated Depreciation",
							classification,
							normalBalance: null,
							debitAmount: "0.00",
							creditAmount: "200.00",
						},
						{
							...row,
							accountId: 3,
							accountCode: "3000",
							accountName: "Capital",
							classification: "Equity",
							normalBalance: "credit",
							debitAmount: "0.00",
							creditAmount: "800.00",
						},
					])
				)
			jest
				.mocked(createDBClient)
				.mockReturnValue({ select } as unknown as ReturnType<typeof createDBClient>)
			const service = new FinancialStatementsService() as unknown as Internals
			const balances = await service.computeBalances(
				{ fiscalYear: "2026", periodNo: 11 },
				"company-a"
			)
			expect(balances.accounts.find(account => account.accountId === 2)).toMatchObject({
				normalBalance: "credit",
				endingNet: -200,
			})
			const comparative = {
				accounts: balances.accounts.map(account => ({
					...account,
					endingNet: account.accountId === 1 ? 1200 : account.accountId === 2 ? -100 : -1100,
				})),
			}
			const statement = service.buildStatement("balance_sheet", balances, comparative)
			expect(statement.lines.find(line => line.accountCode === "1590")).toMatchObject({
				section: "Assets",
				amount: -200,
				comparativeAmount: -100,
			})
			expect(statement.lines.find(line => line.label === "Total Assets")).toMatchObject({
				amount: 800,
				comparativeAmount: 1100,
			})
			expect(service.buildStatement("income_statement", balances, null).netAmount).toBe(0)
		}
	)

	it("prefers company-owned class and normal side over stale legacy metadata, with historical fallback", async () => {
		const periods = selection([{ label: "November 2026", periodNo: 11 }])
		const ledger = selection([
			{
				entryId: 1,
				period: "November 2026",
				accountId: 2,
				accountCode: "1590",
				accountName: "Accumulated Depreciation",
				classification: "contra_asset",
				normalBalance: "credit",
				debitAmount: "0.00",
				creditAmount: "200.00",
			},
		])
		const select = jest.fn().mockReturnValueOnce(periods).mockReturnValueOnce(ledger)
		jest
			.mocked(createDBClient)
			.mockReturnValue({ select } as unknown as ReturnType<typeof createDBClient>)
		const service = new FinancialStatementsService() as unknown as Internals
		const balances = await service.computeBalances(
			{ fiscalYear: "2026", periodNo: 11 },
			"company-a"
		)
		const dialect = new PgDialect()
		const fields = select.mock.calls[1]![0]
		// A legacy Income/debit projection must not override an edited primary Contra Asset/credit.
		expect(dialect.sqlToQuery(fields.classification).sql).toBe(
			'coalesce("chart_of_accounts"."account_type"::text, "finance_chart_accounts"."classification")'
		)
		expect(dialect.sqlToQuery(fields.normalBalance).sql).toBe(
			'coalesce("chart_of_accounts"."normal_balance"::text, "finance_chart_accounts"."normal_balance"::text)'
		)
		const join = dialect.sqlToQuery(ledger.leftJoin.mock.calls[1]![1])
		expect(join.sql).toContain(
			'"chart_of_accounts"."company_id" = "gl_journal_entries"."company_id"'
		)
		expect(join.sql).toContain(
			'"chart_of_accounts"."account_code" = "finance_chart_accounts"."account_code"'
		)
		expect(dialect.sqlToQuery(ledger.where.mock.calls[0]![0]).params).toContain("company-a")
		expect(balances.accounts[0]).toMatchObject({
			classification: "contra_asset",
			normalBalance: "credit",
		})
		const balanceSheet = service.buildStatement("balance_sheet", balances, null)
		expect(balanceSheet.lines.find(line => line.label === "Total Assets")?.amount).toBe(-200)
		expect(service.buildStatement("income_statement", balances, null).netAmount).toBe(0)
	})

	it.each(["contra_income", "Contra Income"])(
		"retains revenue deductions for the existing %s class",
		async classification => {
			const select = jest
				.fn()
				.mockReturnValueOnce(selection([{ label: "November 2026", periodNo: 11 }]))
				.mockReturnValueOnce(
					selection([
						{
							entryId: 1,
							period: "November 2026",
							accountId: 3,
							accountCode: "4090",
							accountName: "Sales Returns",
							classification,
							normalBalance: null,
							debitAmount: "200.00",
							creditAmount: "0.00",
						},
					])
				)
			jest
				.mocked(createDBClient)
				.mockReturnValue({ select } as unknown as ReturnType<typeof createDBClient>)
			const service = new FinancialStatementsService() as unknown as Internals
			const balances = await service.computeBalances(
				{ fiscalYear: "2026", periodNo: 11 },
				"company-a"
			)
			expect(balances.accounts[0]?.normalBalance).toBe("debit")
			expect(service.buildStatement("income_statement", balances, null).netAmount).toBe(-200)
		}
	)
})
