import { resolveInvoicePostingTaxLines } from "./invoice-posting-tax"

const invoice = {
	companyId: "company-a",
	sellerVatRegistrationType: "vat" as const,
	netAmount: "100.00",
	vatExemptAmount: "100.00",
	vatableAmount: "0.00",
	zeroRatedAmount: "0.00",
	outputVatAmount: "0.00",
}
const line = { taxConfigId: null, taxType: null, outputVatAmount: "0.00" }
const tax = {
	id: 7,
	companyId: "company-a",
	taxType: "vat_exempt",
	rate: "0.0000",
	isActive: true,
}

function database(taxes = [tax]) {
	const where = jest.fn().mockResolvedValue(taxes)
	const from = jest.fn(() => ({ where }))
	const db = { select: jest.fn(() => ({ from })) } as any
	return db
}

describe("legacy invoice posting tax resolution", () => {
	it("keeps explicit configuration IDs unchanged without querying", async () => {
		const db = database()
		const lines = [{ ...line, taxConfigId: 99 }]
		expect(await resolveInvoicePostingTaxLines(db, invoice, lines)).toBe(lines)
		expect(db.select).not.toHaveBeenCalled()
	})

	it("uses the stored exempt bucket rather than the default VAT treatment", async () => {
		const db = database([tax, { ...tax, id: 8, taxType: "vatable", rate: "0.1200" }])
		const result = await resolveInvoicePostingTaxLines(db, invoice, [line])
		expect(result).toEqual([{ ...line, taxConfigId: 7, taxType: "vat_exempt" }])
		expect(line.taxConfigId).toBeNull()
	})

	it("preserves a non-VAT seller's recorded classification", async () => {
		const db = database([tax, { ...tax, id: 8, taxType: "non_vat" }])
		const result = await resolveInvoicePostingTaxLines(
			db,
			{ ...invoice, sellerVatRegistrationType: "non_vat" },
			[line]
		)
		expect(result[0]).toEqual({ ...line, taxConfigId: 8, taxType: "non_vat" })
	})

	it("resolves an explicit zero-rated line even in a mixed invoice", async () => {
		const db = database([{ ...tax, taxType: "zero_rated" }])
		const result = await resolveInvoicePostingTaxLines(
			db,
			{ ...invoice, vatExemptAmount: "0.00", zeroRatedAmount: "50.00", vatableAmount: "50.00" },
			[{ ...line, taxType: "zero_rated" }]
		)
		expect(result[0]?.taxConfigId).toBe(7)
		expect(result[0]?.taxType).toBe("zero_rated")
	})

	it.each([
		{ ...invoice, vatExemptAmount: "50.00", zeroRatedAmount: "50.00" },
		{ ...invoice, outputVatAmount: "12.00" },
		{ ...invoice, sellerVatRegistrationType: "unconfigured" as const },
		{ ...invoice, netAmount: "unreadable", vatExemptAmount: "unreadable" },
	])("leaves unresolved tax facts to normal posting validation", async snapshot => {
		const db = database()
		const lines = [line]
		expect(await resolveInvoicePostingTaxLines(db, snapshot, lines)).toBe(lines)
		expect(db.select).not.toHaveBeenCalled()
	})

	it("does not apply a zero-rate configuration to a line with recorded VAT", async () => {
		const db = database()
		const lines = [{ ...line, outputVatAmount: "12.00", taxType: "vat_exempt" as const }]
		expect(await resolveInvoicePostingTaxLines(db, invoice, lines)).toBe(lines)
		expect(db.select).not.toHaveBeenCalled()
	})

	it("does not choose between duplicate active configurations", async () => {
		const db = database([tax, { ...tax, id: 8 }])
		expect(await resolveInvoicePostingTaxLines(db, invoice, [line])).toEqual([line])
	})

	it("ignores inactive, foreign-company, and nonzero-rate candidates", async () => {
		const db = database([
			{ ...tax, isActive: false },
			{ ...tax, companyId: "company-b" },
			{ ...tax, rate: "0.12" },
		])
		expect(await resolveInvoicePostingTaxLines(db, invoice, [line])).toEqual([line])
	})

	it("only repairs missing links when other lines already have configurations", async () => {
		const explicit = { ...line, taxConfigId: 99 }
		const db = database()
		const result = await resolveInvoicePostingTaxLines(db, invoice, [explicit, line])
		expect(result[0]).toBe(explicit)
		expect(result[1]).toEqual({ ...line, taxConfigId: 7, taxType: "vat_exempt" })
	})
})
