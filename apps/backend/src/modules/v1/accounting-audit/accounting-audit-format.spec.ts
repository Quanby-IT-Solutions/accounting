import {
	auditTrailExportHeader,
	auditTrailExportRow,
	formatAuditDifferences,
	maskAuditValues,
} from "./accounting-audit-format"

describe("accounting audit evidence formatting", () => {
	it("omits scope from the CSV export", () => {
		const header = [...auditTrailExportHeader]
		expect(header.join(",")).not.toMatch(/scope|branch|terminal/i)
		const row = auditTrailExportRow({
			createdAt: "2026-11-20T02:05:00.000Z",
			userName: "Quanby Admin",
			userId: "admin-1",
			userRole: "super_administrator",
			module: "sales-invoice",
			entityName: "sales_invoice",
			entityId: "48",
			reference: "000000000048",
			action: "post",
			activity: "Posted sales invoice 000000000048",
			ipAddress: null,
			oldValues: null,
			newValues: { invoiceNo: "000000000048", netAmount: "100.00" },
		})
		expect(row).toHaveLength(header.length)
		expect(header.some(column => /scope|branch|terminal/i.test(column))).toBe(false)
		expect(row).toContain("000000000048")
	})

	it("masks personal contact data as well as secrets", () => {
		expect(
			maskAuditValues({
				email: "person@example.com",
				tin: "123-456-789",
				invoiceNo: "000000000047",
			})
		).toEqual({
			email: "••••••",
			tin: "••••••",
			invoiceNo: "000000000047",
		})
	})

	it("masks protected data recursively before it reaches an evidence view", () => {
		expect(
			maskAuditValues({
				invoiceNo: "SI-2026-001",
				bankAccountNumber: "1234-5678-9012",
				nested: { accessToken: "private-token" },
			})
		).toEqual({
			invoiceNo: "SI-2026-001",
			bankAccountNumber: "••••••",
			nested: { accessToken: "••••••" },
		})
	})

	it("formats a safe before and after field comparison", () => {
		expect(
			formatAuditDifferences(
				{ status: "draft", bankAccount: "sensitive" },
				{ status: "posted", bankAccount: "different" }
			)
		).toEqual([
			{ field: "bankAccount", before: "••••••", after: "••••••", changed: false },
			{ field: "status", before: "draft", after: "posted", changed: true },
		])
	})
})
