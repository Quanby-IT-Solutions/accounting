import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({ financeChartAccounts: { id: {}, accountCode: {} } }))

type Query = ReturnType<PgDialect["sqlToQuery"]>
function insertedValues(query: Query, table: string) {
	const text = query.sql.replace(/"/g, "").replace(/\s+/g, " ").trim()
	const match = text.match(new RegExp(`INSERT INTO ${table} \\((.*?)\\) VALUES \\((.*?)\\)`))
	if (!match) throw new Error(`Unexpected insert for ${table}`)
	const values = match[2]!.split(",")
	return Object.fromEntries(
		match[1]!.split(",").map((column, index) => {
			const literal = values[index]!.trim()
			const parameter = /^\$(\d+)$/.exec(literal)
			return [
				column.trim(),
				parameter ? query.params[Number(parameter[1]) - 1] : literal.replace(/^'|'$/g, ""),
			]
		})
	)
}
function fixture() {
	const service = new SetupService()
	const lines: Record<string, unknown>[] = []
	const entries: Record<string, unknown>[] = []
	const accounts = [
		{ id: 1, accountCode: "1010", accountName: "Cash", accountType: "asset" },
		{ id: 2, accountCode: "1020", accountName: "Bank", accountType: "asset" },
		{ id: 3, accountCode: "3100", accountName: "Equity", accountType: "equity" },
	]
	const dialect = new PgDialect()
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = dialect.sqlToQuery(statement)
		const text = query.sql.replace(/"/g, "").replace(/\s+/g, " ").trim()
		if (text.startsWith("SELECT id FROM companies")) return { rows: [{ id: "synthetic-company" }] }
		if (text.includes("FROM chart_of_accounts")) return { rows: accounts }
		if (text.startsWith("SELECT") && text.includes("FROM gl_journal_entries")) return { rows: [] }
		if (text.startsWith("INSERT INTO gl_journal_entries")) {
			entries.push(insertedValues(query, "gl_journal_entries"))
			return { rows: [{ id: 1 }] }
		}
		if (text.startsWith("INSERT INTO gl_journal_entry_lines")) {
			lines.push(insertedValues(query, "gl_journal_entry_lines"))
			return { rows: [] }
		}
		if (
			/^(INSERT INTO (finance_chart_accounts|gl_currencies)|DELETE FROM gl_journal_entry_lines)/.test(
				text
			)
		)
			return { rows: [] }
		throw new Error(`Unexpected SQL: ${text}`)
	})
	const db = {
		execute,
		select: () => ({ from: () => ({ where: async () => accounts }) }),
		transaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
			work(db)
		),
	}
	Object.defineProperty(service, "db", { value: db })
	const company = jest
		.spyOn(
			service as unknown as { getUserCompanyId: (userId: string) => Promise<string | null> },
			"getUserCompanyId"
		)
		.mockResolvedValue("synthetic-company")
	return { service, execute, company, db, lines, entries }
}
function balances(debit: unknown, credit: unknown) {
	return {
		rows: [
			{ accountCode: "1010", debit, credit: "0.00" },
			{ accountCode: "3100", debit: "0.00", credit },
		],
	}
}
function storedCents(value: unknown) {
	const [whole, fraction = ""] = String(value).split(".")
	return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))
}

describe("opening balances preserve exact posted centavos", () => {
	it.each([
		["10.08", "10.07"],
		["10.07", "10.08"],
		["0.03", "0.02"],
	])(
		"rejects a genuine one-cent difference %s/%s before any database access",
		async (debit, credit) => {
			const { service, execute, company, db } = fixture()
			await expect(service.saveOpeningBalances(balances(debit, credit), "actor")).rejects.toThrow(
				/balanced/i
			)
			expect(company).not.toHaveBeenCalled()
			expect(execute).not.toHaveBeenCalled()
			expect(db.transaction).not.toHaveBeenCalled()
		}
	)

	it("rejects fractional-cent lines that would balance before rounding but not after persistence", async () => {
		const { service, execute } = fixture()
		await expect(
			service.saveOpeningBalances(
				{
					rows: [
						{ accountCode: "1010", debit: "0.005" },
						{ accountCode: "1020", debit: "0.005" },
						{ accountCode: "3100", credit: "0.01" },
					],
				},
				"actor"
			)
		).rejects.toThrow(/amount|decimal|precision/i)
		expect(execute).not.toHaveBeenCalled()
	})

	it.each([NaN, Infinity, -1, "invalid", "1,000.00", "1e2", "0x64", "0.001"])(
		"rejects malformed/non-finite/negative/overprecision money %s even in a draft",
		async debit => {
			const { service, execute } = fixture()
			await expect(
				service.saveOpeningBalances({ ...balances(debit, "1.00"), draft: true }, "actor")
			).rejects.toThrow(/amount|decimal|precision/i)
			expect(execute).not.toHaveBeenCalled()
		}
	)

	it("accepts 0.10 + 0.20 = 0.30 and serializes exactly balanced fixed-decimal rows", async () => {
		const { service, lines, entries } = fixture()
		const result = await service.saveOpeningBalances(
			{
				rows: [
					{ accountCode: "1010", debit: "0.10", credit: "" },
					{ accountCode: "1020", debit: "0.20", credit: null },
					{ accountCode: "3100", debit: undefined, credit: "0.30" },
				],
			},
			"actor"
		)
		expect(result).toMatchObject({ ok: true, totalDebit: 0.3, totalCredit: 0.3 })
		expect(lines.map(line => [line.debit_amount, line.credit_amount])).toEqual([
			["0.10", "0.00"],
			["0.20", "0.00"],
			["0.00", "0.30"],
		])
		expect(
			lines.reduce(
				(sum, line) => sum + storedCents(line.debit_amount) - storedCents(line.credit_amount),
				0n
			)
		).toBe(0n)
		expect(entries[0]?.status).toBe("Posted")
	})

	it("preserves every recorded cent beyond JavaScript Number's safe integer precision", async () => {
		const { service, lines } = fixture()
		await service.saveOpeningBalances(balances("99999999999999.99", "99999999999999.99"), "actor")
		expect(lines[0]?.debit_amount).toBe("99999999999999.99")
		expect(lines[1]?.credit_amount).toBe("99999999999999.99")
	})

	it("allows an explicitly unbalanced draft without labelling it Posted", async () => {
		const { service, entries, lines } = fixture()
		await service.saveOpeningBalances({ ...balances("10.08", "10.07"), draft: true }, "actor")
		expect(entries[0]?.status).toBe("Draft")
		expect(lines[0]?.debit_amount).toBe("10.08")
		expect(lines[1]?.credit_amount).toBe("10.07")
	})
})
