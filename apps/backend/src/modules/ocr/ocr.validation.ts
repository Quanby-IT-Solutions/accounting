import { BadRequestException, PayloadTooLargeException } from "@nestjs/common"

import type { SourceDocumentOcrType } from "./ocr.types"

export const MAX_OCR_DOCUMENT_SIZE = 5 * 1024 * 1024
export const OCR_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/tiff", "application/pdf"])
export const OCR_DOCUMENT_TYPES = new Set<SourceDocumentOcrType>([
	"invoices",
	"purchase-invoices",
	"receipts",
	"bank-statements",
	"time-sheets",
])

export function validateOcrFile(file: Express.Multer.File) {
	if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
		throw new BadRequestException("Choose a non-empty JPEG, PNG, TIFF, or single-page PDF file.")
	}
	if (file.buffer.length > MAX_OCR_DOCUMENT_SIZE || file.size > MAX_OCR_DOCUMENT_SIZE) {
		throw new PayloadTooLargeException("OCR files must be 5 MB or smaller.")
	}
	if (!OCR_MIME_TYPES.has(file.mimetype)) {
		throw new BadRequestException("OCR supports JPEG, PNG, TIFF, and single-page PDF files.")
	}
	const bytes = file.buffer
	const signatures: Record<string, boolean> = {
		"image/jpeg": bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
		"image/png": bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
		"image/tiff":
			bytes.length >= 8 && ["49492a00", "4d4d002a"].includes(bytes.subarray(0, 4).toString("hex")),
		"application/pdf": bytes.subarray(0, 5).toString("ascii") === "%PDF-",
	}
	if (!signatures[file.mimetype]) {
		throw new BadRequestException(
			"The file contents do not match its file type. Export it as JPEG, PNG, TIFF, or PDF and try again."
		)
	}
	if (file.mimetype === "application/pdf") {
		const source = bytes.toString("latin1")
		if (/\/Encrypt\b|\/XFA\b/.test(source)) {
			throw new BadRequestException(
				"Use a single-page PDF without password protection or XFA forms, or upload a JPEG or PNG image."
			)
		}
		// This catches ordinary page dictionaries; the local worker also checks decoded page counts.
		if ((source.match(/\/Type\s*\/Page\b/g) ?? []).length > 1) {
			throw new BadRequestException(
				"OCR accepts one page at a time. Split the PDF or upload a photo of one page."
			)
		}
	}
	if (file.mimetype === "image/tiff" && bytes.length >= 8) {
		const littleEndian = bytes[0] === 0x49
		const read16 = (offset: number) =>
			littleEndian ? bytes.readUInt16LE(offset) : bytes.readUInt16BE(offset)
		const read32 = (offset: number) =>
			littleEndian ? bytes.readUInt32LE(offset) : bytes.readUInt32BE(offset)
		const firstDirectory = read32(4)
		if (firstDirectory > bytes.length - 2 || firstDirectory < 8) {
			throw new BadRequestException("The TIFF file is damaged. Export it again or use JPEG or PNG.")
		}
		const nextDirectoryOffset = firstDirectory + 2 + read16(firstDirectory) * 12
		if (nextDirectoryOffset > bytes.length - 4) {
			throw new BadRequestException("The TIFF file is damaged. Export it again or use JPEG or PNG.")
		}
		if (read32(nextDirectoryOffset) !== 0) {
			throw new BadRequestException(
				"OCR accepts one page at a time. Split the TIFF or upload a photo of one page."
			)
		}
	}
}
