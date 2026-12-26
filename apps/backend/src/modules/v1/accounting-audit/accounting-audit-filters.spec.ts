import {
	ExportAccountingAuditEventsSchema,
	ListAccountingAuditEventsSchema,
	PageAccountingAuditEventsSchema,
	RecordAccountingAuditOutputSchema,
	SearchAccountingAuditEventsSchema,
} from "@repo/contracts/accounting-audit-schema"

import { auditFilterEvidence } from "./accounting-audit-filters"

describe("Accounting Audit Trail filters", () => {
	const filters = {
		dateFrom: "2026-12-01",
		dateTo: "2026-12-20",
		buyer: "North Buyer",
		invoiceNo: "SI-000015",
		tin: "321-456-789-000",
	}

	it("preserves invoice filters for body-based search, CSV and print evidence", () => {
		expect(SearchAccountingAuditEventsSchema.parse(filters)).toMatchObject(filters)
		expect(ExportAccountingAuditEventsSchema.parse(filters)).toMatchObject(filters)
		expect(
			RecordAccountingAuditOutputSchema.parse({ filters, format: "print", recordCount: 1 }).filters
		).toMatchObject(filters)
	})

	it("keeps TIN out of the GET request schemas", () => {
		expect(ListAccountingAuditEventsSchema.parse(filters)).not.toHaveProperty("tin")
		expect(PageAccountingAuditEventsSchema.safeParse(filters).success).toBe(false)
	})

	it("rejects invalid calendar dates, reversed dates and nonnumeric TINs", () => {
		for (const input of [
			{ dateFrom: "2026-02-30" },
			{ dateFrom: "2026-12-20", dateTo: "2026-12-01" },
		]) {
			expect(ListAccountingAuditEventsSchema.safeParse(input).success).toBe(false)
			expect(PageAccountingAuditEventsSchema.safeParse(input).success).toBe(false)
			expect(ExportAccountingAuditEventsSchema.safeParse(input).success).toBe(false)
		}
		expect(SearchAccountingAuditEventsSchema.safeParse({ tin: "ABC" }).success).toBe(false)
		expect(ExportAccountingAuditEventsSchema.safeParse({ tin: "ABC" }).success).toBe(false)
	})

	it("does not keep the submitted buyer name or TIN in export evidence", () => {
		expect(auditFilterEvidence(filters)).toEqual({ ...filters, buyer: "[masked]", tin: "[masked]" })
	})
})
