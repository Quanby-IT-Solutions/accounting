import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"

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
	},
}))
jest.mock("./einvoice-functional.service", () => ({ EinvoiceFunctionalService: class {} }))
jest.mock("./offline-serial.service", () => ({ OfflineSerialService: class {} }))
jest.mock("./branch-setup-audit", () => ({
	branchSaveAudit: { module: "setup", entityName: "Branch" },
	branchSeriesSaveAudit: { module: "setup", entityName: "Branch series" },
	requireBranchAdministrator: jest.fn(),
}))

it("audits a page-grant refusal of the code shown beside an invoice (P15)", () => {
	expect(
		Reflect.getMetadata(AUDIT_PAGE_DENIAL, EinvoiceFunctionalController.prototype.printedInvoiceQr)
	).toEqual({ module: "sales-invoice", entityName: "Printed invoice QR" })
})
