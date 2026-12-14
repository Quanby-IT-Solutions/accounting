// INV-15, CRD-7: the data downloads the mobile app calls audit a page-grant
// refusal (P15). The BIR preview routes stay unmarked and gated (REL-1).
import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"

import { InvoiceCreditsController } from "../v1/invoice-credits/invoice-credits.controller"
import { InvoiceAuditExportController } from "../v1/sales-invoice-official-receipt/invoice-audit-export.controller"
import { InvoiceJsonController } from "./invoice-json.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
// The credits controller's oRPC transport is not under test here.
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (handler: unknown) => handler }),
	ORPCError: class extends Error {},
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: { invoiceCredits: new Proxy({}, { get: () => ({}) }) },
}))
jest.mock("./archive-access.service", () => ({ ArchiveAccessService: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/invoice-audit-export.service", () => ({
	InvoiceAuditExportService: class {},
}))
jest.mock("../v1/invoice-credits/invoice-credits.service", () => ({
	InvoiceCreditsService: class {},
}))
jest.mock("../v1/sales-returns/sales-returns.service", () => ({ SalesReturnsService: class {} }))
jest.mock("../v1/refund-transactions/refund-transactions.service", () => ({
	RefundTransactionsService: class {},
}))
jest.mock("../v1/adjustment-documents/credit-memo-template-preview", () => ({
	renderCreditMemoTemplatePreview: jest.fn(),
}))

function auditOf(handler: unknown) {
	return Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler as object) as unknown
}

describe("data download page-denial audit (INV-15, CRD-7)", () => {
	it("marks the invoice JSON and sales-data downloads", () => {
		const audit = { module: "document-archive", entityName: "Invoice data download" }
		expect(auditOf(InvoiceJsonController.prototype.download)).toEqual(audit)
		expect(auditOf(InvoiceJsonController.prototype.downloadSalesData)).toEqual(audit)
	})

	it("leaves the gated BIR preview routes unmarked", () => {
		expect(auditOf(InvoiceJsonController.prototype.downloadEisPreview)).toBeUndefined()
		expect(auditOf(InvoiceJsonController.prototype.downloadEisPreviewFiles)).toBeUndefined()
	})

	it("marks the audit history download", () => {
		expect(auditOf(InvoiceAuditExportController.prototype.download)).toEqual({
			module: "sales-invoice",
			entityName: "Invoice audit history",
		})
	})

	it("marks the credit memo JSON download", () => {
		expect(auditOf(InvoiceCreditsController.prototype.creditMemoJson)).toEqual({
			module: "invoice-credits",
			entityName: "Credit memo data download",
		})
	})
})
