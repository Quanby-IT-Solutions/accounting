import { HEADERS_METADATA, PATH_METADATA, VERSION_METADATA } from "@nestjs/common/constants"

import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { PaperElectronicCopyController } from "./paper-electronic-copy.controller"
import { PAPER_COPY_REPORT_PAGES } from "./paper-electronic-copy.service"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./paper-electronic-copy.service", () => ({
	PaperElectronicCopyService: class {},
	PAPER_COPY_REPORT_PAGES: [
		"/accounting/reports/invoices-issued-during-downtime",
		"/accounting/sales-invoice",
		"/accounting/manual-invoices",
	],
}))

it("exposes a versioned authenticated register route with the same report page requirements", () => {
	expect(Reflect.getMetadata(PATH_METADATA, PaperElectronicCopyController)).toBe(
		"einvoice/downtime-paper-invoices"
	)
	expect(Reflect.getMetadata(VERSION_METADATA, PaperElectronicCopyController)).toBe("1")
	expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, PaperElectronicCopyController)).toEqual({
		routes: PAPER_COPY_REPORT_PAGES,
	})
	expect(Reflect.getMetadata("PUBLIC", PaperElectronicCopyController)).toBeUndefined()
	expect(Reflect.getMetadata(PATH_METADATA, PaperElectronicCopyController.prototype.copy)).toBe(
		":id/copy"
	)
	expect(
		Reflect.getMetadata(HEADERS_METADATA, PaperElectronicCopyController.prototype.copy)
	).toEqual(
		expect.arrayContaining([
			{ name: "Cache-Control", value: "private, no-store" },
			{ name: "X-Content-Type-Options", value: "nosniff" },
		])
	)
})

it("streams the PDF using the session actor and a safe source-record filename", async () => {
	const service = {
		getCopy: jest.fn(async () => ({
			bytes: Buffer.from("%PDF-copy"),
			filename: "paper-source-record-42.pdf",
		})),
	}
	const result = await new PaperElectronicCopyController(service as never).copy(
		{ user: { id: "viewer" } } as never,
		42
	)
	expect(service.getCopy).toHaveBeenCalledWith(42, "viewer")
	expect(result.getHeaders()).toEqual({
		type: "application/pdf",
		disposition: 'inline; filename="paper-source-record-42.pdf"',
		length: 9,
	})
})
