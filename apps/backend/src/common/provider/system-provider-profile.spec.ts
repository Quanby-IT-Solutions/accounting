import { loadSystemProviderProfile } from "./system-provider-profile"

const stored = {
	softwareName: "Provider Software",
	softwareVersion: "2.0",
	posSupplierName: "Provider Inc.",
	posSupplierTin: "000-000-000-000",
	posSupplierAddress: "Provider address",
	posSupplierAccreditationNo: "DUMMY-ACC",
	posSupplierAccreditationIssuedAt: "2026-01-01",
	posSupplierAccreditationValidUntil: "2031-01-01",
	complianceNotes: "Dummy provider notes",
}

describe("database-owned provider identity", () => {
	it("reads the provider row and preserves date-only values without caching edits", async () => {
		const execute = jest.fn().mockResolvedValue({ rows: [{ ...stored }] })
		const first = await loadSystemProviderProfile({ execute } as never)
		expect(first.softwareName).toBe("Provider Software")
		expect(first.posSupplierAccreditationIssuedAt.toISOString()).toBe("2026-01-01T00:00:00.000Z")
		expect(first.posSupplierAccreditationValidUntil.toISOString()).toBe("2031-01-01T00:00:00.000Z")
		execute.mockResolvedValue({
			rows: [{ ...stored, softwareVersion: "3.0", posSupplierTin: "111-222-333-000" }],
		})
		const edited = await loadSystemProviderProfile({ execute } as never)
		expect(edited).toMatchObject({ softwareVersion: "3.0", posSupplierTin: "111-222-333-000" })
		expect(execute).toHaveBeenCalledTimes(2)
	})
	it.each([
		"Quanby Computerized Accounting System",
		"Quanby Accounting",
		"Quanby E-Invoicing",
		"Quanby Electronic Invoicing",
		"QAcctng",
		"QAcctg",
		"QAccounting",
		"QAcctng POS + Accounting",
		"QAcctg POS + Accounting",
		"QAccounting POS + Accounting",
		"Quanby POS + Accounting",
		"  qACCTg  ",
	])("displays the current system name for the legacy provider name %s", async softwareName => {
		const storedRow = { ...stored, softwareName }
		const snapshot = { ...storedRow }
		const execute = jest.fn().mockResolvedValue({ rows: [storedRow] })
		const result = await loadSystemProviderProfile({ execute } as never)
		expect(result).toMatchObject({
			...stored,
			softwareName: "Quanby E-Invoicing",
			posSupplierAccreditationIssuedAt: new Date("2026-01-01T00:00:00Z"),
			posSupplierAccreditationValidUntil: new Date("2031-01-01T00:00:00Z"),
		})
		expect(storedRow).toEqual(snapshot)
		expect(execute).toHaveBeenCalledTimes(1)
	})
	it("reports missing configuration instead of accepting client-supplied or invented values", async () => {
		await expect(
			loadSystemProviderProfile({ execute: jest.fn().mockResolvedValue({ rows: [] }) } as never)
		).rejects.toMatchObject({ status: 503 })
	})
})
