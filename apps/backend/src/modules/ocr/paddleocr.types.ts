import type { SourceDocumentOcrResult } from "./ocr.types"

export type PaddleOcrPoint = [number, number]

export interface PaddleOcrLine {
	text: string
	confidence: number
	box: [PaddleOcrPoint, PaddleOcrPoint, PaddleOcrPoint, PaddleOcrPoint]
}

export interface PaddleOcrResponse {
	schemaVersion: 1
	engine: "paddleocr"
	extractionMethod?: "pdf-text" | "paddleocr"
	width: number
	height: number
	lines: PaddleOcrLine[]
	warnings: string[]
}

export type ParsedPaddleOcrResult = Pick<
	SourceDocumentOcrResult,
	"fields" | "tables" | "extractedText" | "overallConfidence" | "warnings"
>
