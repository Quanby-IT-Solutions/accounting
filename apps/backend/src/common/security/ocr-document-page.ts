import type { AppRoutePath } from "@repo/contracts"

import type { PageDenialAudit } from "./audit-page-denial"

/**
 * INV-12 and INV-13 (P15): scanning a sales invoice is invoice entry, so it
 * needs the page grant an invoice draft needs (`invoice.draft.write`). Scans
 * of the other document types keep their earlier rules. Nothing here grants
 * access: the upload service still checks the owner on every action.
 */
export const OCR_INVOICE_DOCUMENT_TYPE = "invoices"

/** The same pages as an invoice draft save. */
export const OCR_INVOICE_PAGES: readonly AppRoutePath[] = [
	"/accounting/sales-invoice",
	"/accounting/sales-invoice-official-receipt",
]

/** The audit row of a refused invoice scan. */
export const OCR_INVOICE_PAGE_DENIAL: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Sales invoice OCR upload",
}

/** Upload ID to document type, for the uploads held in memory. */
const uploadTypes = new Map<string, string>()

export function rememberOcrUploadType(uploadId: string, documentType: string) {
	uploadTypes.set(uploadId, documentType)
}

export function forgetOcrUploadType(uploadId: string) {
	uploadTypes.delete(uploadId)
}

function object(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {}
}

/**
 * The document type a scan request is for: the type its upload was opened
 * with (a part or `process`), `?type=` (`/ocr/source-document`), or the
 * body's `documentType` (`POST /ocr/uploads`). An unknown or expired upload
 * has none; the upload service then answers 404.
 */
export function ocrDocumentTypeOf(request: {
	body?: unknown
	params?: unknown
	query?: unknown
}): string | undefined {
	const uploadId = object(request.params).id
	if (typeof uploadId === "string") return uploadTypes.get(uploadId)
	const queryType = object(request.query).type
	if (typeof queryType === "string") return queryType
	const bodyType = object(request.body).documentType
	return typeof bodyType === "string" ? bodyType : undefined
}
