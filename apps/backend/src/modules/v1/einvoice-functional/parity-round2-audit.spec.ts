// DLV-5, CRD-9: the reads the mobile app now calls audit a page-grant refusal
// (P15): showing an invoice's active buyer share again, and the credit memo
// template preview. Same 403; one masked audit row.
import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"

import { InvoiceCreditsController } from "../invoice-credits/invoice-credits.controller"
import { EinvoiceFunctionalController } from "./einvoice-functional.controller"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Audit marker tests must never connect to a database.")
	}),
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	AllowAnonymous: () => () => undefined,
	Session: () => () => undefined,
}))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (handler: unknown) => handler }),
	ORPCError: class extends Error {},
}))
// The real contract package pulls in ESM-only oRPC; only the decorators read it.
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		einvoiceFunctional: new Proxy({}, { get: () => ({}) }),
		invoiceCredits: new Proxy({}, { get: () => ({}) }),
	},
}))
jest.mock("./einvoice-functional.service", () => ({ EinvoiceFunctionalService: class {} }))
jest.mock("./offline-serial.service", () => ({ OfflineSerialService: class {} }))
jest.mock("./branch-setup-audit", () => ({
	branchSaveAudit: { module: "setup", entityName: "Branch" },
	branchSeriesSaveAudit: { module: "setup", entityName: "Branch series" },
	requireBranchAdministrator: jest.fn(),
}))
jest.mock("../invoice-credits/invoice-credits.service", () => ({
	InvoiceCreditsService: class {},
}))
jest.mock("../sales-returns/sales-returns.service", () => ({ SalesReturnsService: class {} }))
jest.mock("../refund-transactions/refund-transactions.service", () => ({
	RefundTransactionsService: class {},
}))
jest.mock("../adjustment-documents/credit-memo-template-preview", () => ({
	renderCreditMemoTemplatePreview: jest.fn(),
}))

function auditOf(handler: unknown) {
	return Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler as object) as unknown
}

describe("parity round 2 page-denial audit (DLV-5, CRD-9)", () => {
	it("marks showing an active buyer share again", () => {
		expect(auditOf(EinvoiceFunctionalController.prototype.getBuyerShare)).toEqual({
			module: "sales-invoice",
			entityName: "Buyer invoice share",
		})
	})

	it("keeps the buyer link and delivery history markers", () => {
		expect(auditOf(EinvoiceFunctionalController.prototype.createBuyerLink)).toEqual({
			module: "sales-invoice",
			entityName: "Buyer invoice link",
		})
		expect(auditOf(EinvoiceFunctionalController.prototype.buyerDeliveryHistory)).toEqual({
			module: "sales-invoice",
			entityName: "Buyer delivery history",
		})
	})

	it("marks the credit memo template preview", () => {
		expect(auditOf(InvoiceCreditsController.prototype.creditMemoTemplatePreview)).toEqual({
			module: "invoice-credits",
			entityName: "Credit memo template",
		})
	})

	it("leaves the public buyer view unmarked", () => {
		expect(auditOf(EinvoiceFunctionalController.prototype.publicInvoice)).toBeUndefined()
	})
})
