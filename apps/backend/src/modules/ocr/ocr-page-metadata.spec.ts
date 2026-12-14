/**
 * INV-12 and INV-13: which OCR endpoints carry the invoice scan page rule and
 * its denial audit, and that the upload service records each upload's type
 * for that rule. A new file: AGENTS.md keeps existing tests unmodified.
 */
import { createHash } from "node:crypto"

import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"
import { ocrDocumentTypeOf } from "@/common/security/ocr-document-page"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { OcrUploadService, type OcrUploadOwner } from "./ocr-upload.service"
import { OcrController } from "./ocr.controller"
import type { PaddleOcrService } from "./paddleocr.service"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/ocr-upload")
)

const owner: OcrUploadOwner = { userId: "actor", sessionId: "session", companyId: "company" }
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(4000, 7)])

describe("OCR page rule metadata (INV-12 AC5, INV-13 AC6)", () => {
	const prototype = OcrController.prototype as unknown as Record<string, object>

	it.each(["createUpload", "uploadPart", "processUpload", "analyzeSourceDocument"])(
		"%s needs an invoice entry page for an invoice scan and audits a refusal",
		method => {
			expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, prototype[method]!)).toEqual({
				ocrDocument: true,
			})
			expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, prototype[method]!)).toEqual({
				module: "sales-invoice",
				entityName: "Sales invoice OCR upload",
			})
		}
	)

	it("leaves cancel open to the upload's owner", () => {
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, prototype.cancelUpload!)).toBeUndefined()
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, prototype.cancelUpload!)).toBeUndefined()
	})
})

describe("OcrUploadService records each upload's document type (INV-12)", () => {
	let service: OcrUploadService
	beforeEach(() => {
		service = new OcrUploadService({ analyze: jest.fn() } as unknown as PaddleOcrService)
	})
	afterEach(() => service.onModuleDestroy())

	const metadata = (documentType: string) => ({
		documentType,
		filename: "scan.png",
		contentType: "image/png",
		size: png.length,
		sha256: createHash("sha256").update(png).digest("hex"),
	})

	it("remembers the type while the upload is held and forgets it on cancel", () => {
		const ticket = service.create(owner, metadata("invoices"))
		expect(ocrDocumentTypeOf({ params: { id: ticket.uploadId } })).toBe("invoices")
		service.cancel(owner, ticket.uploadId)
		expect(ocrDocumentTypeOf({ params: { id: ticket.uploadId } })).toBeUndefined()
	})

	it("forgets the type when the module shuts down", () => {
		const ticket = service.create(owner, metadata("receipts"))
		expect(ocrDocumentTypeOf({ params: { id: ticket.uploadId } })).toBe("receipts")
		service.onModuleDestroy()
		expect(ocrDocumentTypeOf({ params: { id: ticket.uploadId } })).toBeUndefined()
	})
})
