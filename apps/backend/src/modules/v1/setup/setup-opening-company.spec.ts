import { createHash } from "node:crypto"
import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({ financeChartAccounts: { id: {}, accountCode: {} } }))

type Row = Record<string, any>
const companyA = "company-shared-prefix-a"
const companyB = "company-shared-prefix-b"
const legacyRef = `JE-SETUP-${companyA
	.replace(/[^a-zA-Z0-9]/g, "")
	.slice(0, 10)
	.toUpperCase()}`
const hashRef = (companyId: string) =>
	`JE-SETUP-${createHash("sha256").update(companyId).digest("hex")}`
const balances = {
	rows: [
		{ accountCode: "1010", debit: 125, credit: 0, notes: "Opening cash" },
		{ accountCode: "3100", debit: 0, credit: 125, notes: "Opening equity" },
	],
}

function fixture() {
	const service = new SetupService()
	const entries: Row[] = []
	const lines: Row[] = []
	const finance = [
		{ id: 1, accountCode: "1010", title: "Existing cash title" },
		{ id: 2, accountCode: "3100", title: "Existing equity title" },
	]
	const currencies = [
		{
			currency_code: "PHP",
			name: "Existing peso label",
			exchange_rate_to_php: "1.25",
			is_base: false,
			is_active: false,
		},
	]
	const creators: Record<string, string> = { actorA: companyA, actorB: companyB }
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const dialect = new PgDialect()
	let nextEntryId = 100
	const companyAccounts = (companyId: string) => [
		{
			id: "1",
			accountCode: "1010",
			accountName: `${companyId} cash`,
			accountType: "asset",
			normalBalance: "Debit",
		},
		{
			id: "2",
			accountCode: "3100",
			accountName: `${companyId} equity`,
			accountType: "equity",
			normalBalance: "Credit",
		},
	]
	function owned(entry: Row, companyId: string) {
		return (
			entry.description === "Opening trial balance" &&
			((entry.company_id === companyId &&
				[hashRef(companyId), legacyRef, "JE-2026-0000"].includes(entry.reference_no)) ||
				((entry.company_id === null || entry.company_id === undefined) &&
					[legacyRef, "JE-2026-0000"].includes(entry.reference_no) &&
					creators[entry.created_by_id] === companyId))
		)
	}
	function pickOpening(companyId: string) {
		return entries
			.filter(entry => owned(entry, companyId))
			.sort(
				(a, b) =>
					Number(b.reference_no !== hashRef(companyId)) -
						Number(a.reference_no !== hashRef(companyId)) || b.id - a.id
			)[0]
	}
	function insertValues(query: ReturnType<PgDialect["sqlToQuery"]>, table: string) {
		const text = query.sql.replace(/"/g, "").replace(/\s+/g, " ").trim()
		const match = text.match(
			new RegExp(`INSERT INTO ${table} \\((.*?)\\) VALUES \\((.*?)\\)(?: ON CONFLICT|$)`)
		)
		if (!match) throw new Error(`Unrecognized insert: ${text}`)
		const values = match[2]!.split(",")
		return Object.fromEntries(
			match[1]!.split(",").map((column, index) => {
				const value = values[index]!.trim()
				const parameter = value.match(/^\$(\d+)/)
				return [
					column.trim(),
					parameter ? query.params[Number(parameter[1]) - 1] : value.replace(/^'|'$/g, ""),
				]
			})
		)
	}
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		const sql = query.sql.replace(/"/g, "").replace(/\s+/g, " ").trim()
		if (sql.startsWith("SELECT id FROM companies")) return { rows: [{ id: query.params[0] }] }
		if (sql.includes("FROM chart_of_accounts"))
			return { rows: companyAccounts(query.params[0] as string) }
		if (
			(sql.startsWith("SELECT") || sql.startsWith("WITH selected_opening")) &&
			sql.includes("FROM gl_journal_entries")
		) {
			expect(sql).toContain("je.company_id =")
			expect(sql).toContain("je.company_id IS NULL")
			expect(sql).toContain("creator.id = je.created_by_id AND creator.company_id =")
			const companyId = query.params.find(
				value => value === companyA || value === companyB
			) as string
			const entry = pickOpening(companyId)
			if (sql.includes("JOIN gl_journal_entry_lines")) {
				const saved = entry
					? lines
							.filter(line => line.entry_id === entry.id)
							.map((line, index) => ({
								entryId: entry.id,
								status: entry.status,
								savedAt: entry.updated_at,
								accountCode:
									finance.find(account => account.id === line.account_id)?.accountCode ??
									`UNMAPPED-LINE-${line.id ?? index + 1}`,
								debit: line.debit_amount,
								credit: line.credit_amount,
								notes: line.remarks ?? "",
							}))
					: []
				return {
					rows:
						saved.length || !entry
							? saved
							: [{ entryId: null, status: entry.status, savedAt: entry.updated_at }],
				}
			}
			return {
				rows: entry
					? [
							{
								id: entry.id,
								referenceNo: entry.reference_no,
								status: entry.status,
								savedAt: entry.updated_at,
							},
						]
					: [],
			}
		}
		if (sql.startsWith("INSERT INTO finance_chart_accounts")) {
			expect(sql).toContain("ON CONFLICT (account_code) DO NOTHING")
			return { rows: [] }
		}
		if (sql.startsWith("INSERT INTO gl_currencies")) {
			expect(sql).toContain("ON CONFLICT (currency_code) DO NOTHING")
			return { rows: [] }
		}
		if (sql.startsWith("INSERT INTO gl_journal_entries")) {
			const incoming = insertValues(query, "gl_journal_entries")
			const existing = entries.find(entry => entry.reference_no === incoming.reference_no)
			if (existing) {
				expect(sql).toMatch(
					/WHERE gl_journal_entries.description = 'Opening trial balance' AND \(gl_journal_entries.company_id =/
				)
				expect(sql).toContain("gl_journal_entries.company_id IS NULL")
				if (!owned(existing, String(incoming.company_id))) return { rows: [] }
				Object.assign(existing, incoming, {
					created_by_id: existing.created_by_id ?? incoming.created_by_id,
					preparer_id: existing.preparer_id ?? incoming.preparer_id,
				})
				return { rows: [{ id: existing.id }] }
			}
			const created = { id: nextEntryId++, ...incoming }
			entries.push(created)
			return { rows: [{ id: created.id }] }
		}
		if (sql.startsWith("DELETE FROM gl_journal_entry_lines")) {
			for (let index = lines.length - 1; index >= 0; index--)
				if (lines[index]!.entry_id === query.params[0]) lines.splice(index, 1)
			return { rows: [] }
		}
		if (sql.startsWith("INSERT INTO gl_journal_entry_lines")) {
			lines.push(insertValues(query, "gl_journal_entry_lines"))
			return { rows: [] }
		}
		throw new Error(`Unexpected SQL: ${sql}`)
	})
	const db = {
		execute,
		select: () => ({ from: () => ({ where: () => Promise.resolve(finance) }) }),
		transaction: async (work: (tx: unknown) => Promise<unknown>) => {
			const before = structuredClone({ entries, lines })
			try {
				return await work(db)
			} catch (error) {
				entries.splice(0, entries.length, ...before.entries)
				lines.splice(0, lines.length, ...before.lines)
				throw error
			}
		},
	}
	Object.defineProperty(service, "db", { value: db })
	jest
		.spyOn(service as any, "getUserCompanyId")
		.mockImplementation(async (id: unknown) => creators[id as string] ?? null)
	return { service, entries, lines, finance, currencies, queries }
}

describe("company-owned opening balances", () => {
	it("reports persisted Draft versus Posted independently of numerically balanced rows", async () => {
		const { service, entries } = fixture()
		await expect(
			service.saveOpeningBalances({ ...balances, draft: true }, "actorA")
		).resolves.toMatchObject({ status: "Draft" })
		expect(await service.getOpeningBalances("actorA")).toMatchObject({
			status: "Draft",
			rows: [{ debit: "125.00" }, { credit: "125.00" }],
		})
		await expect(service.saveOpeningBalances(balances, "actorA")).resolves.toMatchObject({
			status: "Posted",
		})
		expect((await service.getOpeningBalances("actorA")).status).toBe("Posted")
		await service.saveOpeningBalances({ ...balances, draft: true }, "actorA")
		expect((await service.getOpeningBalances("actorA")).status).toBe("Draft")
		expect(entries).toHaveLength(1)
	})
	it("retains entry status and saved time for an empty saved draft", async () => {
		const { service, entries, lines, queries } = fixture()
		await expect(service.getOpeningBalances("actorA")).resolves.toMatchObject({
			status: null,
			savedAt: null,
			rows: [],
		})
		await service.saveOpeningBalances({ draft: true, rows: [] }, "actorA")
		expect(lines).toEqual([])
		expect(await service.getOpeningBalances("actorA")).toMatchObject({
			status: "Draft",
			savedAt: entries[0]!.updated_at,
			rows: [],
		})
		const read = queries.filter(query => query.sql.includes("WITH selected_opening"))
		expect(read).toHaveLength(2)
		expect(read[1]!.sql).toContain("LEFT JOIN gl_journal_entry_lines")
		expect(read[1]!.sql).toContain('opening.status AS status, opening.updated_at AS "savedAt"')
	})
	it("keeps unmapped opening amounts visible rather than displaying a partial balance", async () => {
		const { service, entries, lines } = fixture()
		await service.saveOpeningBalances({ ...balances, draft: true }, "actorA")
		lines.push({
			id: 999,
			entry_id: entries[0]!.id,
			account_id: null,
			debit_amount: "0.01",
			credit_amount: "0.00",
		})
		const result = await service.getOpeningBalances("actorA")
		expect(result.rows).toHaveLength(3)
		expect(result.rows[2]).toMatchObject({
			accountCode: "UNMAPPED-LINE-999",
			debit: "0.01",
			credit: "0.00",
		})
		await expect(service.saveOpeningBalances({ rows: result.rows }, "actorA")).rejects.toThrow(
			"balanced"
		)
	})
	it("uses distinct full hashes and company IDs for companies whose legacy prefixes collide", async () => {
		const { service, entries, lines } = fixture()
		const a = await service.saveOpeningBalances(balances, "actorA")
		const b = await service.saveOpeningBalances(balances, "actorB")
		expect(a.referenceNo).toBe(hashRef(companyA))
		expect(b.referenceNo).toBe(hashRef(companyB))
		expect(a.referenceNo).not.toBe(b.referenceNo)
		expect(entries).toHaveLength(2)
		expect(entries.map(entry => entry.company_id)).toEqual([companyA, companyB])
		expect(lines).toHaveLength(4)
	})

	it("never exposes or overwrites another company's colliding legacy opening", async () => {
		const { service, entries, lines } = fixture()
		entries.push({
			id: 20,
			reference_no: legacyRef,
			description: "Opening trial balance",
			company_id: companyB,
			created_by_id: "actorA",
		})
		lines.push({
			entry_id: 20,
			account_id: 1,
			debit_amount: "900",
			credit_amount: "0",
			remarks: "Keep other company",
		})
		const preserved = structuredClone({ entry: entries[0], line: lines[0] })
		expect(await service.getOpeningBalances("actorA")).toMatchObject({
			rows: [],
			status: null,
			savedAt: null,
		})
		await service.saveOpeningBalances(balances, "actorA")
		expect(entries[0]).toEqual(preserved.entry)
		expect(lines[0]).toEqual(preserved.line)
		expect(entries[1]!.reference_no).toBe(hashRef(companyA))
	})

	it.each([legacyRef, "JE-2026-0000"])(
		"reuses an owned null-company legacy reference %s without duplicating or re-keying",
		async reference => {
			const { service, entries, lines } = fixture()
			entries.push({
				id: 20,
				reference_no: reference,
				description: "Opening trial balance",
				company_id: null,
				created_by_id: "actorA",
				preparer_id: "original-preparer",
			})
			lines.push({
				entry_id: 20,
				account_id: 1,
				debit_amount: "90",
				credit_amount: "0",
				remarks: "Legacy cash",
			})
			expect((await service.getOpeningBalances("actorA")).rows[0]).toEqual(
				expect.objectContaining({ debit: "90", notes: "Legacy cash" })
			)
			expect((await service.getOpeningBalances("actorB")).rows).toEqual([])
			const result = await service.saveOpeningBalances(balances, "actorA")
			expect(result.referenceNo).toBe(reference)
			expect(entries).toHaveLength(1)
			expect(entries[0]).toEqual(
				expect.objectContaining({
					id: 20,
					company_id: companyA,
					reference_no: reference,
					created_by_id: "actorA",
					preparer_id: "original-preparer",
				})
			)
			expect(lines).toHaveLength(2)
		}
	)

	it("never claims legacy openings with no creator or another company's creator", async () => {
		const { service, entries } = fixture()
		entries.push({
			id: 20,
			reference_no: legacyRef,
			description: "Opening trial balance",
			company_id: null,
			created_by_id: "actorB",
		})
		entries.push({
			id: 21,
			reference_no: "JE-2026-0000",
			description: "Opening trial balance",
			company_id: null,
			created_by_id: null,
		})
		const before = structuredClone(entries)
		expect((await service.getOpeningBalances("actorA")).rows).toEqual([])
		await service.saveOpeningBalances(balances, "actorA")
		expect(entries.slice(0, 2)).toEqual(before)
		expect(entries[2]!.reference_no).toBe(hashRef(companyA))
	})

	it("refuses a foreign document using the new reference without deleting any lines", async () => {
		const { service, entries, lines } = fixture()
		entries.push({
			id: 20,
			reference_no: hashRef(companyA),
			description: "Different financial document",
			company_id: companyB,
			created_by_id: "actorB",
		})
		lines.push({ entry_id: 20, account_id: 1, debit_amount: "900", credit_amount: "0" })
		const before = structuredClone({ entries, lines })
		await expect(service.saveOpeningBalances(balances, "actorA")).rejects.toThrow(
			"No balances were changed"
		)
		expect(entries).toEqual(before.entries)
		expect(lines).toEqual(before.lines)
	})

	it("preserves existing global currency and finance account configuration", async () => {
		const { service, currencies, finance, queries } = fixture()
		const before = structuredClone({ currencies, finance })
		await service.saveOpeningBalances(balances, "actorA")
		expect(currencies).toEqual(before.currencies)
		expect(finance).toEqual(before.finance)
		const currency = queries.find(query => query.sql.includes('INSERT INTO "gl_currencies"'))!
		expect(currency.sql).not.toContain("DO UPDATE")
	})
})
