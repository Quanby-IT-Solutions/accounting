import { PgDialect } from "drizzle-orm/pg-core"

import { salesInvoiceAuditEvent } from "@/common/audit/sales-invoice-audit"

import { validateInvoiceReportInput } from "./invoice-report-policy"
import { invoiceReportQuery } from "./invoice-report-query"

const range = { from: "2026-12-01", to: "2026-12-31" }

it("accepts a store channel filter and rejects an unknown channel", () => {
	expect(validateInvoiceReportInput({ ...range, salesChannel: "online" } as never)).toMatchObject({
		salesChannel: "online",
	})
	expect(() => validateInvoiceReportInput({ ...range, salesChannel: "forged" } as never)).toThrow(
		"Invalid invoice report filter."
	)
})

it("writes the selected channel into draft evidence and supports clearing it", () => {
	const invoice = {
		id: 1,
		companyId: "company-a",
		branchId: 2,
		terminalId: null,
		invoiceNo: null,
		status: "draft",
	}
	const event = (salesChannel: "physical" | null | undefined) =>
		salesInvoiceAuditEvent({ action: "update", invoice, salesChannel } as never).newValues
	expect(event("physical")).toMatchObject({ salesChannel: "physical" })
	expect(event(null)).toMatchObject({ salesChannel: null })
	expect(event(undefined)).not.toHaveProperty("salesChannel")
})

it("scopes store and delivery analytics to the same filtered preview", () => {
	const input = validateInvoiceReportInput({ ...range, salesChannel: "physical" } as never)
	const { sql, params } = new PgDialect().sqlToQuery(
		invoiceReportQuery("company-a", 2, input, 100, { auditHistory: true, emailHistory: true })
	)
	expect(params).toEqual(expect.arrayContaining(["company-a", 2, "physical"]))
	expect(sql).toContain('s."salesChannel" = ')
	expect(sql).toMatch(/a\.company_id\s*=\s*i\.company_id/)
	expect(sql).toMatch(/a\.entity_id\s*=\s*i\.id::text/)
	expect(sql).toContain("'delivery'")
	expect(sql).toContain("'salesChannels'")
})
