// SET-17: the company taxpayer export the mobile app calls audits a
// page-grant or read-only refusal (P15). The BIR officer export stays
// unmarked.
import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"

import {
	BirMonitoringExportController,
	TaxpayerExportController,
} from "./taxpayer-export.controller"

jest.mock("./taxpayer-export.service", () => ({ TaxpayerExportService: class {} }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))

function auditOf(handler: unknown) {
	return Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler as object) as unknown
}

describe("taxpayer export page-denial audit (SET-17)", () => {
	it("marks the company export", () => {
		expect(auditOf(TaxpayerExportController.prototype.download)).toEqual({
			module: "taxpayer-export",
			entityName: "Taxpayer data export",
		})
	})

	it("leaves the BIR officer export unmarked", () => {
		expect(auditOf(BirMonitoringExportController.prototype.download)).toBeUndefined()
	})
})
