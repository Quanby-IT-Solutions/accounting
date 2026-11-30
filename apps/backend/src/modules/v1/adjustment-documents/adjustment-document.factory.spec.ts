import {
	adjustmentSerialCollidesWithInvoice,
	claimLockedSerial,
	createAdjustmentSerialLock,
	formatAdjustmentSerial,
	nextAdjustmentSerial,
	referenceInvoiceDateLine,
	referenceInvoiceNumberLine,
} from "@repo/contracts/src/adjustment-series"

describe("adjustment document numbering", () => {
	it("formats a dedicated prefix that is not an invoice number", () => {
		expect(formatAdjustmentSerial("CM-", 24, 6)).toBe("CM-000024")
		expect(formatAdjustmentSerial("VD-", 1, 6)).toBe("VD-000001")
		expect(adjustmentSerialCollidesWithInvoice("CM-000024", ["000024", "24", "000023"])).toBe(false)
		expect(adjustmentSerialCollidesWithInvoice("000024", ["000023"])).toBe(true)
		expect(adjustmentSerialCollidesWithInvoice("CM-000024", ["cm-000024"])).toBe(true)
	})

	it("continues after the highest issued number without going backwards", () => {
		expect(nextAdjustmentSerial(1, 23)).toBe(24)
		expect(nextAdjustmentSerial(30, 23)).toBe(30)
		expect(nextAdjustmentSerial(3, 0)).toBe(3)
	})

	it("issues a gapless sequence under concurrent claims", async () => {
		const exclusive = createAdjustmentSerialLock()
		const counter = { nextNo: 1, issuedMax: 0, endNo: 100 }
		const issued: number[] = []
		await Promise.all(
			Array.from({ length: 25 }, async () => {
				const serial = await exclusive("company:CM", async () => {
					const value = claimLockedSerial(counter)
					await Promise.resolve()
					issued.push(value)
					return value
				})
				return serial
			})
		)
		expect(issued).toEqual(Array.from({ length: 25 }, (_, index) => index + 1))
		expect(new Set(issued).size).toBe(25)
		expect(counter.nextNo).toBe(26)
	})

	it("states the invoice being adjusted", () => {
		expect(referenceInvoiceNumberLine("000128")).toBe("Reference Invoice No. 000128")
		expect(referenceInvoiceDateLine("2026-11-28T01:00:00.000Z")).toContain("Invoice Date")
		expect(referenceInvoiceDateLine("2026-11-28T01:00:00.000Z")).toContain("2026")
	})
})
