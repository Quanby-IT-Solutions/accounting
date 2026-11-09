export type SourceDocumentOcrType =
	"invoices" | "purchase-invoices" | "receipts" | "bank-statements" | "time-sheets"

export type OcrFieldSource = "query" | "form" | "table" | "text" | "expense"

export interface OcrField {
	value: string | null
	confidence: number | null
	source: OcrFieldSource
}

export interface OcrTable {
	headers: string[]
	rows: string[][]
}

export interface SourceDocumentOcrResult {
	documentType: SourceDocumentOcrType
	extractionMethod?: "pdf-text" | "paddleocr"
	sourceFile: {
		name: string
		contentType: string
		size: number
		key: string
	}
	fields: Record<string, OcrField>
	tables: OcrTable[]
	extractedText: string
	overallConfidence: number
	hasHandwriting?: boolean
	warnings: string[]
}
