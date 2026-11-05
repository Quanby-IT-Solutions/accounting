import { computeHistoricalInvoiceTotals, historicalInvoiceFacts } from "./historical-invoice.rules"

const input = {
	sourceCustomerName: "Verified source customer",
	transactionDate: "2025-01-02",
	sourceReference: "AGTS/January.xlsx · JANUARY ACTUAL EXPENSES · B137:L137",
	evidenceType: "client_ledger_extract" as const,
	originalInvoiceNo: "0002359",
	historicalSellerVatRegistrationType: "non_vat" as const,
	lineItems: [
		{
			description: "LOA service fee",
			quantity: "1",
			unitPrice: "20000",
			recordedVatAmount: "0",
			historicalTaxType: "non_vat" as const,
		},
	],
}
describe("historical invoice source facts", () => {
	it("preserves original number, date and full NON-VAT price without consulting current registration", () => {
		expect(historicalInvoiceFacts(input)).toMatchObject({
			originalInvoiceNo: "0002359",
			transactionDate: new Date("2025-01-01T16:00:00Z"),
			historicalFactsConfirmed: false,
		})
		expect(computeHistoricalInvoiceTotals(input)).toMatchObject({
			sellerVatRegistrationType: "non_vat",
			netAmount: "20000.00",
			outputVatAmount: "0.00",
		})
	})
	it("accepts unknown number and tax facts only as unconfirmed source records", () => {
		expect(
			historicalInvoiceFacts({ ...input, originalInvoiceNo: undefined }).originalInvoiceNo
		).toBeNull()
		expect(
			computeHistoricalInvoiceTotals({
				...input,
				historicalSellerVatRegistrationType: undefined,
				lineItems: [{ description: "Source face value", quantity: "1", unitPrice: "100" }],
			})
		).toMatchObject({
			sellerVatRegistrationType: "unconfigured",
			outputVatAmount: "0.00",
			lines: [expect.objectContaining({ taxType: null })],
		})
		expect(() =>
			computeHistoricalInvoiceTotals({ ...input, historicalFactsConfirmed: true })
		).toThrow("original invoice")
	})
	it("uses exact source VAT instead of today's default twelve-percent rate", () => {
		const result = computeHistoricalInvoiceTotals({
			...input,
			historicalSellerVatRegistrationType: "vat",
			evidenceType: "original_invoice",
			historicalFactsConfirmed: true,
			lineItems: [
				{
					description: "Recorded source sale",
					quantity: "1",
					unitPrice: "105",
					recordedVatAmount: "5",
					historicalTaxType: "vatable",
				},
			],
		})
		expect(result).toMatchObject({
			netAmount: "105.00",
			outputVatAmount: "5.00",
			vatableAmount: "100.00",
		})
	})
	it.each([
		{ sourceReference: "" },
		{ evidenceType: undefined },
		{ transactionDate: "2025-02-30" },
		{
			lineItems: [
				{
					description: "VAT invented on NON-VAT",
					quantity: "1",
					unitPrice: "100",
					recordedVatAmount: "12",
				},
			],
		},
		{
			lineItems: [
				{
					productServiceId: 1,
					description: "Current product defaults",
					quantity: "1",
					unitPrice: "100",
				},
			],
		},
	])("rejects incomplete or contradictory historical facts %j", overrides => {
		expect(() => computeHistoricalInvoiceTotals({ ...input, ...overrides } as never)).toThrow()
	})
})

describe("historical source precision", () => {
	it.each([
		{ unitPrice: "1.005" },
		{ discountAmount: "0.005" },
		{ recordedVatAmount: "0.005" },
		{ quantity: "0.00001" },
		{ quantity: "1.12345" },
		{ quantity: "10000000000" },
		{ unitPrice: "100000000000000" },
	])("rejects precision that the persisted source line cannot retain: %j", overrides => {
		expect(() =>
			computeHistoricalInvoiceTotals({
				...input,
				lineItems: [{ ...input.lineItems[0]!, ...overrides }],
			})
		).toThrow("supports at most")
	})
	it("rejects a large decimal that JavaScript would change before persistence", () => {
		expect(() =>
			computeHistoricalInvoiceTotals({
				...input,
				lineItems: [{ ...input.lineItems[0]!, unitPrice: "88888888888888.87" }],
			})
		).toThrow("precision cannot be preserved")
	})
	it("keeps permitted source precision and all totals identical after storing, reloading and posting", () => {
		const captured = {
			...input,
			lineItems: [
				{ ...input.lineItems[0]!, quantity: "1.2345", unitPrice: "1.20", discountAmount: "0.11" },
			],
		}
		const saved = computeHistoricalInvoiceTotals(captured)
		const atPosting = computeHistoricalInvoiceTotals({
			...captured,
			lineItems: saved.lines.map(line => ({
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				discountAmount: line.discountAmount,
				vatInclusive: line.vatInclusive,
				historicalTaxType: line.taxType ?? undefined,
				recordedVatAmount: line.outputVatAmount,
			})),
		})
		expect(saved).toMatchObject({
			netAmount: "1.37",
			lines: [
				expect.objectContaining({ quantity: "1.2345", unitPrice: "1.20", discountAmount: "0.11" }),
			],
		})
		expect(atPosting).toEqual(saved)
	})
})
