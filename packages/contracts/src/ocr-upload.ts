/** Shared bounded transport for OCR files; original bytes reach the recognizer unchanged. */
export const OCR_UPLOAD_BASE_PATH = "/api/v1/ocr/uploads"
export const OCR_UPLOAD_CHUNK_BYTES = 3 * 1024
export const OCR_UPLOAD_MAX_FILE_BYTES = 5 * 1024 * 1024
export const OCR_UPLOAD_CONCURRENCY = 4
export const OCR_UPLOAD_TTL_MS = 5 * 60 * 1000
export const OCR_UPLOAD_MAX_BUFFERED_BYTES = 32 * 1024 * 1024
export const OCR_UPLOAD_MAX_UPLOADS = 32
export const OCR_UPLOAD_MAX_PER_OWNER = 2
export const OCR_UPLOAD_SOCKET_NAMESPACE = "/ocr"
export const OCR_UPLOAD_SOCKET_READY_EVENT = "ocr.ready"
export const OCR_UPLOAD_SOCKET_PART_EVENT = "ocr:part"
export const OCR_UPLOAD_SOCKET_PARTS_PER_FRAME = 4

export const OCR_UPLOAD_MIME_TYPES = [
	"image/jpeg",
	"image/png",
	"image/tiff",
	"application/pdf",
] as const
export const OCR_UPLOAD_DOCUMENT_TYPES = [
	"invoices",
	"purchase-invoices",
	"receipts",
	"bank-statements",
	"time-sheets",
] as const
export type OcrUploadDocumentType = (typeof OCR_UPLOAD_DOCUMENT_TYPES)[number]

export interface OcrUploadMetadata {
	documentType: OcrUploadDocumentType
	filename: string
	contentType: (typeof OCR_UPLOAD_MIME_TYPES)[number]
	size: number
	sha256: string
}

export interface OcrUploadTicket {
	uploadId: string
	chunkBytes: number
	totalParts: number
	expiresAt: string
}
