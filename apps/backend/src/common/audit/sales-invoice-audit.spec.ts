import { createHash } from "node:crypto"

import { salesInvoiceAuditEvent, salesInvoiceAuditValues } from "./sales-invoice-audit"

const invoice = {
	id: 41,
	companyId: "company-a",
	branchId: 3,
	terminalId: null,
	invoiceNo: "SOURCE-001",
	status: "draft",
	recordOrigin: "historical",
	sourceReference: "workbook-2025 / sheet A / cells B2:G2",
	evidenceType: "original_invoice",
	transactionDate: new Date("2025-01-01T16:00:00.000Z"),
	historicalFactsConfirmed: true,
	netAmount: "112.00",
	outputVatAmount: "12.00",
}

it("binds existing historical capture audit to original date, reference hash and evidence without claiming new issuance", () => {
	const event = salesInvoiceAuditEvent({ action: "create", invoice, userId: "importing-admin" })
	expect(event).toMatchObject({
		companyId: "company-a",
		branchId: 3,
		userId: "importing-admin",
		action: "create",
		entityId: "41",
	})
	expect(event.newValues).toMatchObject({
		recordOrigin: "historical",
		originalInvoiceNo: "SOURCE-001",
		originalDocumentDate: "2025-01-02",
		sourceReferenceSha256: createHash("sha256").update(invoice.sourceReference).digest("hex"),
		evidenceType: "original_invoice",
		historicalFactsConfirmed: true,
	})
	expect(JSON.stringify(event)).not.toContain(invoice.sourceReference)
	expect(event.newValues).not.toHaveProperty("validationResult")
})

it("records historical evidence corrections and confirmation changes", () => {
	const before = salesInvoiceAuditValues({
		...invoice,
		evidenceType: "client_ledger_extract",
		historicalFactsConfirmed: false,
	})
	const event = salesInvoiceAuditEvent({
		action: "update",
		invoice: { ...invoice, sourceReference: "corrected worksheet reference" },
		before,
	})
	expect(event.oldValues?.sourceReferenceSha256).not.toBe(event.newValues?.sourceReferenceSha256)
	expect(event.oldValues).toMatchObject({
		evidenceType: "client_ledger_extract",
		historicalFactsConfirmed: false,
	})
	expect(event.newValues).toMatchObject({
		evidenceType: "original_invoice",
		historicalFactsConfirmed: true,
	})
	expect(JSON.stringify(event)).not.toContain("corrected worksheet reference")
})

it("omits historical capture fields on electronic invoice audit events", () => {
	const electronic = salesInvoiceAuditValues({ ...invoice, recordOrigin: "system_issued" })
	expect(electronic).not.toHaveProperty("recordOrigin")
	expect(electronic).not.toHaveProperty("sourceReferenceSha256")
})
