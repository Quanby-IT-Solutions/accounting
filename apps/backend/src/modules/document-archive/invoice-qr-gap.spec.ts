import { Logger } from "@nestjs/common"

import { printedInvoiceQrUrlOrWarn, resetPrintedQrWarnings } from "./invoice-printed-qr"

describe("RON-421: a QR that cannot be made is explained in the log", () => {
	let warn: jest.SpyInstance
	beforeEach(() => {
		resetPrintedQrWarnings()
		warn = jest.spyOn(Logger.prototype, "warn").mockImplementation()
	})
	afterEach(() => warn.mockRestore())

	it.each([
		["", "FRONTEND_URL_MISSING"],
		["not a url", "FRONTEND_URL_INVALID"],
		["https://user:secret@app.example.test", "FRONTEND_URL_INVALID"],
	])("warns once for %p", (frontendUrl, reason) => {
		expect(printedInvoiceQrUrlOrWarn("company-a", 45, frontendUrl)).toBeNull()
		expect(printedInvoiceQrUrlOrWarn("company-a", 46, frontendUrl)).toBeNull()
		expect(warn).toHaveBeenCalledTimes(1)
		const line = String(warn.mock.calls[0][0])
		expect(line).toContain(`[${reason}]`)
		expect(line).not.toMatch(/secret|example|company-a|https/)
	})
	it("stays quiet when the QR is made", () => {
		expect(printedInvoiceQrUrlOrWarn("company-a", 45, "https://app.example.test")).toMatch(/^https/)
		expect(warn).not.toHaveBeenCalled()
	})
})
