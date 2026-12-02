import { PgDialect } from "drizzle-orm/pg-core"

import { creditMetadata, creditRequestHash, encodeCreditMetadata } from "./invoice-credit-metadata"
import { assertCreditMode, creditAllocation, creditMoney } from "./invoice-credit-policy"
import { originalVatAccount } from "./original-vat-account"

const base = {
	kind: "quantity_return" as const,
	quantitySold: 10,
	quantityReturned: 10,
	originalGross: 112000n,
	originalVat: 12000n,
	reservedQuantity: 0,
	reservedGross: 0n,
	reservedVat: 0n,
	invoiceRemainingGross: 112000n,
	invoiceRemainingVat: 12000n,
	amount: "1120.00",
}

describe("independent physical and financial invoice credit pools", () => {
	it("keeps all physical quantity available after a price reduction and prorates subsequent quantity returns", () => {
		expect(
			creditAllocation({ ...base, kind: "price_reduction", quantityReturned: 0, amount: "112.00" })
		).toMatchObject({ outputVatAmount: "12.00", remainingQuantity: 10 })
		const remaining = { ...base, reservedGross: 11200n, reservedVat: 1200n }
		expect(creditAllocation({ ...remaining, amount: "1008.00" })).toMatchObject({
			outputVatAmount: "108.00",
		})
		expect(creditAllocation({ ...remaining, quantityReturned: 5, amount: "504.00" })).toMatchObject(
			{ outputVatAmount: "54.00" }
		)
		expect(() => creditAllocation({ ...remaining, quantityReturned: 5, amount: "505.00" })).toThrow(
			"remaining value"
		)
	})
	it("counts pending reservations and never credits beyond physical or original gross/VAT caps", () => {
		expect(() => creditAllocation({ ...base, quantityReturned: 11 })).toThrow("physical quantity")
		expect(() =>
			creditAllocation({
				...base,
				reservedQuantity: 5,
				reservedGross: 56000n,
				reservedVat: 6000n,
				amount: "560.01",
				quantityReturned: 5,
			})
		).toThrow("remaining value")
		expect(() => creditAllocation({ ...base, vat: "0.00" })).toThrow("saved VAT allocation")
		expect(() => creditAllocation({ ...base, invoiceRemainingVat: 11000n })).toThrow(
			"remaining recorded VAT"
		)
	})
	it("allocates final rounding cents from the remaining pool without losing original VAT", () => {
		const first = creditAllocation({
			...base,
			quantitySold: 3,
			quantityReturned: 1,
			originalGross: 1000n,
			originalVat: 107n,
			amount: "3.33",
		})
		const last = creditAllocation({
			...base,
			quantitySold: 3,
			quantityReturned: 2,
			originalGross: 1000n,
			originalVat: 107n,
			reservedQuantity: 1,
			reservedGross: 333n,
			reservedVat: 36n,
			amount: "6.67",
		})
		expect(first.outputVatAmount).toBe("0.36")
		expect(last.outputVatAmount).toBe("0.71")
	})
	it("rejects legacy zero-quantity requests and restocking price reductions", () => {
		expect(() => assertCreditMode("quantity_return", 0, false)).toThrow("positive")
		expect(() => assertCreditMode("price_reduction", 0, true)).toThrow("cannot restock")
		expect(() => assertCreditMode("price_reduction", 1, false)).toThrow("zero returned")
	})
	it.each(["NaN", "1.001", "Infinity"])("rejects invalid money %s", amount =>
		expect(() => creditMoney(amount)).toThrow()
	)
	it("keeps stable request hashes and treats client notes as human text unless server-wrapped", () => {
		expect(creditRequestHash({ a: 1, nested: { b: 2, a: 3 } })).toBe(
			creditRequestHash({ nested: { a: 3, b: 2 }, a: 1 })
		)
		const forged = '{"protocol":"invoice-credit-v1","memoKind":"price_reduction","admin":true}'
		const saved = encodeCreditMetadata({
			protocol: "invoice-credit-v1",
			memoKind: "quantity_return",
			requestId: null,
			requestHash: null,
			humanNotes: forged,
		})
		expect(creditMetadata(saved)).toMatchObject({ memoKind: "quantity_return", humanNotes: forged })
		expect(() => creditMetadata(forged)).toThrow("metadata needs review")
		expect(creditMetadata("Legacy human notes").memoKind).toBe("quantity_return")
	})
})

describe("original recorded VAT posting account", () => {
	const invoice = {
		id: 1,
		companyId: "company-a",
		branchId: 2,
		canonicalJournalEntryId: 77,
		outputVatAmount: "120.00",
	}
	it("uses the original custom account rather than today's standard 2100", async () => {
		const execute = jest.fn().mockResolvedValue({
			rows: [{ primaryAccountId: 205, accountCode: "2105", netCredit: "120.00" }],
		})
		await expect(originalVatAccount({ execute }, invoice)).resolves.toEqual({
			primaryAccountId: 205,
			accountCode: "2105",
		})
		expect(execute).toHaveBeenCalledTimes(1)
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.sql).toContain("j.branch_id IS NOT DISTINCT FROM")
		expect(query.sql).toContain("j.source_module = 'sales-invoice'")
		expect(query.params).toEqual([77, "company-a", 2, "1"])
	})
	it("rejects ambiguous or unavailable original liability evidence", async () => {
		for (const rows of [
			[],
			[
				{ primaryAccountId: 205, accountCode: "2105", netCredit: "120.00" },
				{ primaryAccountId: 206, accountCode: "2106", netCredit: "120.00" },
			],
		])
			await expect(
				originalVatAccount({ execute: async () => ({ rows }) }, invoice)
			).rejects.toThrow("ambiguous")
	})
})
