import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import {
	chartOfAccounts,
	companies,
	financeChartAccounts,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
	users,
} from "@repo/db/schema"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
const postgresBin = process.env.OPENING_BALANCES_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	companies,
	users,
	chartOfAccounts,
	financeChartAccounts,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
]
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
const rows = [
	{ accountCode: "1010", debit: "0.30", credit: "0.00" },
	{ accountCode: "3100", debit: "0.00", credit: "0.30" },
]

// Disposable PostgreSQL17, private Unix socket, no configured application URL or env file.
integration("opening balance status and source lines on PostgreSQL", () => {
	let directory: string, pool: Pool, service: SetupService
	let started = false
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "opening-balances-"))
		run("initdb", ["-D", join(directory, "data"), "-A", "trust", "--no-locale", "-U", "postgres"])
		run("pg_ctl", [
			"-D",
			join(directory, "data"),
			"-l",
			join(directory, "postgres.log"),
			"-o",
			`-F -k ${directory} -c listen_addresses=''`,
			"-w",
			"start",
		])
		started = true
		pool = new Pool({ host: directory, user: "postgres", database: "postgres", max: 1 })
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			await pool.query(
				`CREATE TABLE ${quote(config.name)} (${config.columns.map(column => `${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		await pool.query(
			"ALTER TABLE finance_chart_accounts ADD UNIQUE(account_code); ALTER TABLE gl_journal_entries ADD UNIQUE(reference_no); CREATE TYPE account_normal_balance AS ENUM ('debit','credit')"
		)
		jest.mocked(createDBClient).mockReturnValue(drizzle({ client: pool }) as never)
		service = new SetupService()
		jest
			.spyOn(service as any, "getUserCompanyId")
			.mockImplementation(async (actor: unknown) =>
				actor === "actor-b" ? "company-b" : "company-a"
			)
	}, 30000)
	afterAll(async () => {
		try {
			await pool?.end()
		} finally {
			if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
			if (directory) rmSync(directory, { recursive: true, force: true })
		}
	}, 30000)
	beforeEach(async () => {
		await pool.query(
			`TRUNCATE ${tables.map(table => quote(getTableConfig(table).name)).join(",")} RESTART IDENTITY`
		)
		await pool.query(
			"INSERT INTO companies(id) VALUES ('company-a'),('company-b'); INSERT INTO users(id,company_id) VALUES ('actor-a','company-a'),('actor-b','company-b')"
		)
		await pool.query(`INSERT INTO chart_of_accounts(company_id,account_code,account_name,account_type,normal_balance,is_active,is_posting_account)
		 VALUES ('company-a','1010','Cash','asset','debit',true,true),('company-a','3100','Equity','equity','credit',true,true),('company-b','1010','B cash','asset','debit',true,true),('company-b','3100','B equity','equity','credit',true,true)`)
	})
	it("returns saved metadata for an empty Draft using the same CTE as line retrieval", async () => {
		expect(await service.getOpeningBalances("actor-a")).toMatchObject({
			rows: [],
			savedAt: null,
			status: null,
		})
		expect(await service.saveOpeningBalances({ draft: true, rows: [] }, "actor-a")).toMatchObject({
			status: "Draft",
		})
		const result = await service.getOpeningBalances("actor-a")
		expect(result).toMatchObject({ rows: [], status: "Draft" })
		expect(result.savedAt).not.toBeNull()
		expect(Number.isFinite(Date.parse(String(result.savedAt)))).toBe(true)
	})
	it("keeps balanced drafts outside posted reporting until explicit apply, and reports later edits as Draft", async () => {
		await service.saveOpeningBalances({ draft: true, rows }, "actor-a")
		expect((await service.getOpeningBalances("actor-a")).status).toBe("Draft")
		expect(
			(
				await pool.query(
					"SELECT count(*)::int AS count FROM gl_journal_entries WHERE status='Posted'"
				)
			).rows[0].count
		).toBe(0)
		expect(await service.saveOpeningBalances({ rows }, "actor-a")).toMatchObject({
			status: "Posted",
			totalDebit: 0.3,
			totalCredit: 0.3,
		})
		expect((await service.getOpeningBalances("actor-a")).status).toBe("Posted")
		expect(
			(
				await pool.query(
					"SELECT sum(l.debit_amount)::text AS debit,sum(l.credit_amount)::text AS credit FROM gl_journal_entries j JOIN gl_journal_entry_lines l ON l.entry_id=j.id WHERE j.status='Posted'"
				)
			).rows[0]
		).toEqual({ debit: "0.30", credit: "0.30" })
		await service.saveOpeningBalances({ draft: true, rows }, "actor-a")
		expect((await service.getOpeningBalances("actor-a")).status).toBe("Draft")
		expect(
			(await pool.query("SELECT count(*)::int AS count FROM gl_journal_entries")).rows[0].count
		).toBe(1)
	})
	it("does not return another company's entry metadata or source amounts", async () => {
		await service.saveOpeningBalances({ rows }, "actor-b")
		expect(await service.getOpeningBalances("actor-a")).toMatchObject({
			rows: [],
			savedAt: null,
			status: null,
		})
		expect((await service.getOpeningBalances("actor-b")).status).toBe("Posted")
	})
	it("retains unmapped source lines visibly and rejects applying them without a company account", async () => {
		await service.saveOpeningBalances({ draft: true, rows }, "actor-a")
		await pool.query(
			"UPDATE gl_journal_entry_lines SET account_id=NULL,remarks=NULL WHERE line_no=1"
		)
		const result = await service.getOpeningBalances("actor-a")
		expect(result.rows).toHaveLength(2)
		expect(result.rows[0]).toMatchObject({
			accountCode: "UNMAPPED-LINE-1",
			debit: "0.30",
			credit: "0.00",
			notes: "",
		})
		await expect(service.saveOpeningBalances({ rows: result.rows }, "actor-a")).rejects.toThrow(
			"not an active posting account"
		)
		expect((await service.getOpeningBalances("actor-a")).status).toBe("Draft")
	})
})
