import { salesInvoiceAuditEvent } from "@/common/audit/sales-invoice-audit"

describe("Invoice channel posting evidence", () => {
	const invoice = {
		id: 15,
		companyId: "demo-company",
		branchId: 3,
		terminalId: null,
		invoiceNo: "000000000015",
		status: "posted",
	}

	it.each(["online", "physical"] as const)(
		"freezes the %s choice in the posting event",
		salesChannel => {
			expect(
				salesInvoiceAuditEvent({ action: "post", invoice, salesChannel }).newValues
			).toMatchObject({
				invoiceNo: invoice.invoiceNo,
				salesChannel,
			})
		}
	)
})
