import { formatAuditDifferences, maskAuditValues } from "./accounting-audit-format"

describe("accounting audit evidence formatting", () => {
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
