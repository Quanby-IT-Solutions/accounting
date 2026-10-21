import type { SourceDocumentOcrResult } from "../components/source-document-ocr-dialog"

export const MAX_OCR_FILE_SIZE = 5 * 1024 * 1024
const SUPPORTED_TYPES = new Set(["image/jpeg", "image/png", "image/tiff", "application/pdf"])

export function validateOcrFile(file: Pick<File, "name" | "size" | "type">): string | null {
	if (!file.size) return "This file is empty. Choose another invoice."
	if (file.size > MAX_OCR_FILE_SIZE) return "Choose an invoice file smaller than 5 MB."
	const mime = file.type.toLowerCase()
	const supportedExtension = /\.(jpe?g|png|tiff?|pdf)$/i.test(file.name)
	if (
		!SUPPORTED_TYPES.has(mime) &&
		!((!mime || mime === "application/octet-stream") && supportedExtension)
	) {
		return "Use a JPEG, PNG, TIFF or single-page PDF. For HEIC photos, use the camera here or export the photo as JPEG."
	}
	return null
}

export function ocrErrorMessage(
	payload: unknown,
	fallback = "We could not read this invoice. Please try again."
): string {
	if (!payload || typeof payload !== "object") return fallback
	const value = payload as Record<string, unknown>
	const nested =
		value.error && typeof value.error === "object" ? (value.error as Record<string, unknown>) : null
	for (const candidate of [nested?.message, value.message, value.error]) {
		if (typeof candidate === "string" && candidate.trim()) return candidate
		if (Array.isArray(candidate)) {
			const messages = candidate
				.filter((item): item is string => typeof item === "string")
				.map(item => item.trim())
				.filter(Boolean)
			if (messages.length) return messages.join(" ")
		}
	}
	return fallback
}

export function isOcrResult(value: unknown): value is SourceDocumentOcrResult {
	if (!value || typeof value !== "object") return false
	const result = value as Record<string, unknown>
	if (
		!result.sourceFile ||
		typeof result.sourceFile !== "object" ||
		!result.fields ||
		typeof result.fields !== "object" ||
		Array.isArray(result.fields)
	)
		return false
	const file = result.sourceFile as Record<string, unknown>
	return (
		typeof file.name === "string" &&
		typeof file.contentType === "string" &&
		typeof file.key === "string" &&
		typeof file.size === "number" &&
		Number.isFinite(file.size) &&
		file.size >= 0 &&
		["invoices", "purchase-invoices", "receipts", "bank-statements", "time-sheets"].includes(
			result.documentType as string
		) &&
		(result.hasHandwriting === undefined || typeof result.hasHandwriting === "boolean") &&
		typeof result.extractedText === "string" &&
		typeof result.overallConfidence === "number" &&
		Number.isFinite(result.overallConfidence) &&
		result.overallConfidence >= 0 &&
		result.overallConfidence <= 100 &&
		Array.isArray(result.warnings) &&
		result.warnings.every(item => typeof item === "string") &&
		Object.values(result.fields).every(
			item =>
				!!item &&
				typeof item === "object" &&
				(typeof item.value === "string" || item.value === null) &&
				((typeof item.confidence === "number" &&
					Number.isFinite(item.confidence) &&
					item.confidence >= 0 &&
					item.confidence <= 100) ||
					item.confidence === null) &&
				typeof item.source === "string"
		) &&
		Array.isArray(result.tables) &&
		result.tables.every(
			table =>
				!!table &&
				typeof table === "object" &&
				Array.isArray(table.headers) &&
				table.headers.every((header: unknown) => typeof header === "string") &&
				Array.isArray(table.rows) &&
				table.rows.every(
					(row: unknown) => Array.isArray(row) && row.every(cell => typeof cell === "string")
				)
		)
	)
}
