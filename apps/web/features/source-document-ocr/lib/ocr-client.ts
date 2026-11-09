import type {
	SourceDocumentOcrField,
	SourceDocumentOcrResult,
	SourceDocumentOcrType,
} from "../components/source-document-ocr-dialog"
import {
	INVOICE_OCR_FIELD_ALIASES,
	invoiceOcrFieldEntry,
	invoiceOcrHasUnreadableAmounts,
	invoiceOcrLineReviewMessages,
	invoiceOcrLines,
	normalizeInvoiceOcrLabel,
	parseInvoiceOcrNumber,
} from "./invoice-ocr-mapping"

// Auto-fill only an empty editor. Dates and tax treatment still go through the
// form adapter's review rules; recognition never saves or posts an invoice.
export function isInvoiceOcrReadyForAutoApply(result: SourceDocumentOcrResult): boolean {
	if (
		!isOcrResult(result) ||
		!["invoices", "purchase-invoices"].includes(result.documentType) ||
		result.overallConfidence < 85 ||
		result.hasHandwriting
	)
		return false
	const confident = (aliases: readonly string[]) => {
		const field = invoiceOcrFieldEntry(result, ...aliases)
		return Boolean(field?.value?.trim() && field.confidence !== null && field.confidence >= 85)
	}
	const party =
		result.documentType === "invoices"
			? INVOICE_OCR_FIELD_ALIASES.customer_name
			: INVOICE_OCR_FIELD_ALIASES.vendor_name
	if (
		!confident(INVOICE_OCR_FIELD_ALIASES.invoice_number) ||
		!confident(party) ||
		!confident(INVOICE_OCR_FIELD_ALIASES.total_amount_due)
	)
		return false
	const total = parseInvoiceOcrNumber(
		invoiceOcrFieldEntry(result, ...INVOICE_OCR_FIELD_ALIASES.total_amount_due)?.value
	)
	const lines = invoiceOcrLines(result)
	if (
		invoiceOcrHasUnreadableAmounts(result) ||
		invoiceOcrLineReviewMessages(result, result.documentType === "purchase-invoices").length
	)
		return false
	if (
		total === null ||
		total < 0 ||
		!lines.length ||
		lines.some(line => !line.description || !line.quantity || !line.unitPrice)
	)
		return false
	if (
		Object.values(result.fields).some(
			field => field.value?.trim() && (field.confidence === null || field.confidence < 85)
		)
	)
		return false
	return !result.warnings.some(warning =>
		/low[- ](?:recognition[- ]?)?confidence|multiple values|conflict|illegible|unreadable|unlabelled table|does not (?:match|reconcile)|do not (?:match|reconcile)|line-item cells are incomplete|spans multiple line-item columns|ambiguous characters|percentage was recognized under an amount/i.test(
			warning
		)
	)
}

const CORE_FIELDS = {
	"invoices": [
		"invoice_number",
		"document_date",
		"customer_name",
		"customer_tin",
		"customer_address",
		"due_date",
		"terms",
		"total_amount_due",
		"vat_amount",
	],
	"purchase-invoices": [
		"invoice_number",
		"document_date",
		"vendor_name",
		"vendor_tin",
		"vendor_address",
		"due_date",
		"terms",
		"total_amount_due",
		"vat_amount",
	],
} as const

export function invoiceOcrReviewFields(
	result: Pick<SourceDocumentOcrResult, "fields">,
	type: SourceDocumentOcrType
): Array<readonly [string, SourceDocumentOcrField]> {
	if (type !== "invoices" && type !== "purchase-invoices") return Object.entries(result.fields)
	const core = CORE_FIELDS[type]
	const represented = new Set<string>()
	const fields: Array<readonly [string, SourceDocumentOcrField]> = core.map(key => {
		const aliases = INVOICE_OCR_FIELD_ALIASES[key]
		// Keep separately labeled total figures visible: gross sales can differ from amount due.
		for (const alias of key === "total_amount_due" ? [key] : aliases)
			represented.add(normalizeInvoiceOcrLabel(alias))
		return [
			key,
			invoiceOcrFieldEntry(result, ...aliases) ?? { value: "", confidence: null, source: "text" },
		]
	})
	for (const [key, item] of Object.entries(result.fields)) {
		if (
			!represented.has(normalizeInvoiceOcrLabel(key)) &&
			(item.value?.trim() || item.source === "manual")
		)
			fields.push([key, item])
	}
	return fields
}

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
		(result.extractionMethod === undefined ||
			["pdf-text", "paddleocr"].includes(result.extractionMethod as string)) &&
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
