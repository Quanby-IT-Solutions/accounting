import { PgDialect } from "drizzle-orm/pg-core"

import { resolveOriginalReturnCost } from "./original-return-cost"

const input = {
	companyId: "company-a",
	invoiceId: 1,
	invoiceLineId: 11,
	originalJournalEntryId: 9,
	quantityReturned: "5.0000",
}
function fixture(
	options: {
		legacy?: boolean
		lines?: any[]
		facts?: any[]
		journal?: any[]
		previous?: any[]
		overrides?: Record<string, unknown>
	} = {}
) {
	const lines = options.lines ?? [{ id: 11, lineNo: 1, quantity: "10.0000" }]
	const facts = options.facts ?? [
		{
			invoiceLineId: 11,
			lineNo: 1,
			quantity: "10.0000",
			costAmount: "50.00",
			inventoryAccountId: 13,
			cogsAccountId: 50,
			inventoryAccountCode: "1300",
			cogsAccountCode: "5000",
		},
	]
	const original = {
		id: 1,
		journalEntryId: 9,
		lines,
		snapshot: options.legacy
			? {}
			: {
					postingCosts: {
						protocol: "invoice-posting-cost-v1",
						companyId: "company-a",
						invoiceId: 1,
						journalEntryId: 9,
						lines: facts,
						...options.overrides,
					},
				},
	}
	const journal = options.journal ?? [
		{
			accountCode: "1300",
			primaryAccountId: 13,
			accountType: "asset",
			debit: "0.00",
			credit: "50.00",
		},
		{
			accountCode: "5000",
			primaryAccountId: 50,
			accountType: "expense",
			debit: "50.00",
			credit: "0.00",
		},
	]
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const tx = {
		execute: jest.fn(async (statement: any) => {
			const query = new PgDialect().sqlToQuery(statement)
			queries.push(query)
			if (query.sql.includes("SELECT i.id")) return [original]
			if (query.sql.includes("FROM sales_returns r")) return options.previous ?? []
			if (query.sql.includes("FROM gl_journal_entries j JOIN")) return journal
			throw new Error(`Unexpected cost evidence query ${query.sql}`)
		}),
	}
	return { tx, queries, original, journal }
}
const prior = (quantity = "4.0000", amount = "20.00") => ({
	id: 2,
	invoiceLineId: 11,
	quantity,
	restock: true,
	allocation: {
		protocol: "invoice-return-cost-v1",
		invoiceLineId: 11,
		inventoryAccountId: 13,
		cogsAccountId: 50,
		costAmount: amount,
	},
	journalLines: [
		{ accountCode: "1300", debit: amount, credit: "0.00" },
		{ accountCode: "5000", debit: "0.00", credit: amount },
	],
})

describe("original invoice return cost evidence", () => {
	it("uses captured original cost and original custom account IDs without a catalog lookup", async () => {
		const { tx, queries } = fixture()
		await expect(resolveOriginalReturnCost(tx, input)).resolves.toMatchObject({
			source: "captured",
			costAmount: "25.00",
			quantityReturned: "5.0000",
			inventoryAccountId: 13,
			cogsAccountId: 50,
		})
		expect(queries.every(query => !query.sql.includes("products_services"))).toBe(true)
		expect(queries.every(query => query.params.includes("company-a"))).toBe(true)
	})
	it("returns the exact remaining recorded cost after an earlier quantity return", async () => {
		const { tx } = fixture({ previous: [prior()] })
		await expect(
			resolveOriginalReturnCost(tx, { ...input, quantityReturned: "6" })
		).resolves.toMatchObject({ costAmount: "30.00" })
	})
	it("does not consume quantity or original cost for an earlier amount-only credit", async () => {
		const { tx } = fixture({ previous: [{ ...prior("0.0000", "0.00"), restock: false }] })
		await expect(
			resolveOriginalReturnCost(tx, { ...input, quantityReturned: "10" })
		).resolves.toMatchObject({ costAmount: "50.00" })
	})
	it("rounds cumulative quantity allocations in cents and exhausts the original cost exactly", async () => {
		const facts = [
			{
				invoiceLineId: 11,
				lineNo: 1,
				quantity: "3.0000",
				costAmount: "0.01",
				inventoryAccountId: 13,
				cogsAccountId: 50,
				inventoryAccountCode: "1300",
				cogsAccountCode: "5000",
			},
		]
		const journal = [
			{
				accountCode: "1300",
				primaryAccountId: 13,
				accountType: "asset",
				debit: "0.00",
				credit: "0.01",
			},
			{
				accountCode: "5000",
				primaryAccountId: 50,
				accountType: "expense",
				debit: "0.01",
				credit: "0.00",
			},
		]
		const setup = { lines: [{ id: 11, lineNo: 1, quantity: "3.0000" }], facts, journal }
		const first = await resolveOriginalReturnCost(fixture(setup).tx, {
			...input,
			quantityReturned: "1",
		})
		const second = await resolveOriginalReturnCost(
			fixture({ ...setup, previous: [prior("1.0000", first.costAmount)] }).tx,
			{ ...input, quantityReturned: "1" }
		)
		const third = await resolveOriginalReturnCost(
			fixture({
				...setup,
				previous: [
					prior("1.0000", first.costAmount),
					{ ...prior("1.0000", second.costAmount), id: 3 },
				],
			}).tx,
			{ ...input, quantityReturned: "1" }
		)
		expect([first.costAmount, second.costAmount, third.costAmount]).toEqual([
			"0.00",
			"0.01",
			"0.00",
		])
	})
	it.each([
		{ companyId: "foreign" },
		{ invoiceId: 2 },
		{ journalEntryId: 10 },
		{ protocol: "unknown" },
	])("rejects mismatched captured provenance %j", async overrides => {
		await expect(resolveOriginalReturnCost(fixture({ overrides }).tx, input)).rejects.toThrow(
			"Original inventory cost evidence needs review"
		)
	})
	it("rejects captured cost which does not reconcile with the original canonical journal", async () => {
		const { tx, journal } = fixture()
		journal[0]!.credit = "500.00"
		await expect(resolveOriginalReturnCost(tx, input)).rejects.toThrow("needs review")
	})
	it("caps recovery against original posted cost even if old recovery metadata is corrupt", async () => {
		await expect(
			resolveOriginalReturnCost(fixture({ previous: [prior("4.0000", "60.00")] }).tx, input)
		).rejects.toThrow("needs review")
	})
	it("supports a verifiable single-line legacy invoice from its original journal", async () => {
		await expect(
			resolveOriginalReturnCost(fixture({ legacy: true }).tx, input)
		).resolves.toMatchObject({ source: "legacy_single_line", costAmount: "25.00" })
	})
	it("requires review for legacy multiline allocation rather than using today's product cost", async () => {
		const { tx } = fixture({
			legacy: true,
			lines: [
				{ id: 11, lineNo: 1, quantity: "10.0000" },
				{ id: 12, lineNo: 2, quantity: "1.0000" },
			],
		})
		await expect(resolveOriginalReturnCost(tx, input)).rejects.toThrow(
			"today's catalog cost cannot be substituted"
		)
	})
	it("allows a recorded zero-cost line without inventing inventory or COGS accounts", async () => {
		const { tx } = fixture({
			facts: [
				{
					invoiceLineId: 11,
					lineNo: 1,
					quantity: "10.0000",
					costAmount: "0.00",
					inventoryAccountId: null,
					cogsAccountId: null,
					inventoryAccountCode: null,
					cogsAccountCode: null,
				},
			],
		})
		await expect(resolveOriginalReturnCost(tx, input)).resolves.toMatchObject({
			costAmount: "0.00",
			inventoryAccountId: null,
			cogsAccountId: null,
		})
	})
})
