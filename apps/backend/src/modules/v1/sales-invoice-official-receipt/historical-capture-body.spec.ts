import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { CreateSalesInvoiceSchema } from "../../../../../../packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { computeHistoricalInvoiceTotals, historicalInvoiceFacts } from "./historical-invoice.rules"

/**
 * INV-14 (AC1, AC4): the exact body the mobile app sends for Save Historical
 * Draft (`apps/mobile/test/fixtures/historical_save_body.json`, which the
 * mobile test builds byte for byte) passes the draft-save contract and the
 * server's historical rules, and stays unconfirmed: the post guard keeps it a
 * draft until the evidence is confirmed.
 */
const fixture = JSON.parse(
	readFileSync(
		resolve(__dirname, "../../../../../mobile/test/fixtures/historical_save_body.json"),
		"utf8"
	)
)

describe("mobile historical capture body (INV-14)", () => {
	it("is a valid draft-save body for a historical record", () => {
		const parsed = CreateSalesInvoiceSchema.parse(fixture)
		expect(parsed.recordOrigin).toBe("historical")
		expect(parsed.historicalFactsConfirmed).toBe(false)
		expect(parsed.historicalReceivableConfirmed).toBe(false)
		// No current adjustments: the server refuses them for historical capture.
		expect(parsed.withholdingTax).toBe("0.00")
		expect(parsed.scPwdDiscount).toBe("0.00")
		expect(parsed.additionalVat).toBe("0.00")
		expect(parsed.customerId).toBeUndefined()
		expect(parsed.lineItems.every(line => line.productServiceId === undefined)).toBe(true)
	})

	it("keeps the source provenance and leaves the facts unconfirmed", () => {
		const parsed = CreateSalesInvoiceSchema.parse(fixture)
		expect(historicalInvoiceFacts(parsed)).toMatchObject({
			originalInvoiceNo: "0002359",
			sourceReference: fixture.sourceReference,
			evidenceType: "client_ledger_extract",
			historicalFactsConfirmed: false,
		})
	})

	it("prices from the recorded source amounts only", () => {
		const totals = computeHistoricalInvoiceTotals(CreateSalesInvoiceSchema.parse(fixture))
		expect(totals).toMatchObject({
			sellerVatRegistrationType: "vat",
			grossAmount: "1220.00",
			discountAmount: "10.00",
			outputVatAmount: "120.00",
			vatableAmount: "1000.00",
			vatExemptAmount: "90.00",
		})
		expect(totals.lines.map(line => line.productServiceId)).toEqual([null, null])
	})

	it("is refused when it claims confirmed facts from a ledger extract", () => {
		expect(() =>
			historicalInvoiceFacts(
				CreateSalesInvoiceSchema.parse({ ...fixture, historicalFactsConfirmed: true })
			)
		).toThrow("Confirm historical facts only after reviewing")
	})
})
