import { PgDialect } from "drizzle-orm/pg-core"

import { PRODUCT_NAME, PRODUCT_VERSION_LABEL } from "@repo/contracts/product-identity"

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

describe("current app metadata and database-owned provider identity", () => {
	it("reads current app metadata while preserving legal provider dates and uncached accreditation edits", async () => {
		const execute = jest.fn().mockResolvedValue({ rows: [{ ...stored }] })
		const first = await loadSystemProviderProfile({ execute } as never)
		expect(first).toMatchObject({
			softwareName: PRODUCT_NAME,
			softwareVersion: PRODUCT_VERSION_LABEL,
		})
		expect(first.posSupplierAccreditationIssuedAt.toISOString()).toBe("2026-01-01T00:00:00.000Z")
		expect(first.posSupplierAccreditationValidUntil.toISOString()).toBe("2031-01-01T00:00:00.000Z")
		execute.mockResolvedValue({
			rows: [{ ...stored, softwareVersion: "3.0", posSupplierTin: "111-222-333-000" }],
		})
		const edited = await loadSystemProviderProfile({ execute } as never)
		expect(edited).toMatchObject({
			softwareName: PRODUCT_NAME,
			softwareVersion: PRODUCT_VERSION_LABEL,
			posSupplierTin: "111-222-333-000",
		})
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
			softwareName: PRODUCT_NAME,
			softwareVersion: PRODUCT_VERSION_LABEL,
			posSupplierAccreditationIssuedAt: new Date("2026-01-01T00:00:00Z"),
			posSupplierAccreditationValidUntil: new Date("2031-01-01T00:00:00Z"),
		})
		expect(storedRow).toEqual(snapshot)
		expect(execute).toHaveBeenCalledTimes(1)
	})
	it("does not rewrite a custom stored product/version or fabricate accreditation evidence", async () => {
		const row = Object.freeze({
			...stored,
			softwareName: "Custom stored software",
			softwareVersion: "legacy-build-99",
			posSupplierAccreditationNo: "",
			complianceNotes: "No registration proof recorded",
		})
		const snapshot = { ...row }
		const execute = jest.fn().mockResolvedValue({ rows: [row] })
		const current = await loadSystemProviderProfile({ execute } as never)
		expect(current).toMatchObject({
			softwareName: PRODUCT_NAME,
			softwareVersion: PRODUCT_VERSION_LABEL,
			posSupplierName: row.posSupplierName,
			posSupplierTin: row.posSupplierTin,
			posSupplierAddress: row.posSupplierAddress,
			posSupplierAccreditationNo: "",
			complianceNotes: row.complianceNotes,
		})
		expect(row).toEqual(snapshot)
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.sql).toContain("SELECT software_name")
		expect(query.sql).not.toMatch(/INSERT|UPDATE|DELETE/)
	})

	it("reports missing configuration instead of accepting client-supplied or invented values", async () => {
		await expect(
			loadSystemProviderProfile({ execute: jest.fn().mockResolvedValue({ rows: [] }) } as never)
		).rejects.toMatchObject({ status: 503 })
	})
})
