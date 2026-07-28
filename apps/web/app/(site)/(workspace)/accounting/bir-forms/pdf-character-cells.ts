import type { PDFFont, PDFPage } from "pdf-lib"

export type PdfCharacterRow = {
	left: number
	right: number
	columns: number
	fieldBottom: number
}

export type PdfAmountCellRow = {
	wholeLeft: number
	separatorLeft: number
	decimalLeft: number
	right: number
	wholeColumns: number
	fieldBottom: number
}

function normalizePdfCharacters(value: string) {
	return value
		.replace(/[–—]/g, "-")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, " ")
		.trim()
		.toUpperCase()
}

/**
 * Fixed BIR templates print the five-digit branch code as `00000`.
 * Only the nine taxpayer-identification digits are editable overlay content.
 */
export function editableTinDigits(value: string) {
	return value.replace(/\D/g, "").slice(0, 9)
}

function baselineForFieldBottom(
	page: PDFPage,
	font: PDFFont,
	size: number,
	fieldBottom: number,
	bottomGap: number
) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return page.getHeight() - fieldBottom + bottomGap + descender
}

function drawCharactersInEqualCells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	columns: number,
	fieldBottom: number,
	size: number,
	bottomGap: number,
	align: "left" | "right"
) {
	const normalized = value.slice(-columns)
	const offset = align === "right" ? columns - normalized.length : 0
	const cellWidth = (right - left) / columns
	const y = baselineForFieldBottom(page, font, size, fieldBottom, bottomGap)

	for (const [index, character] of [...normalized].entries()) {
		if (character === " ") continue
		const characterWidth = font.widthOfTextAtSize(character, size)
		page.drawText(character, {
			x: left + cellWidth * (index + offset) + (cellWidth - characterWidth) / 2,
			y,
			font,
			size,
		})
	}
}

export function drawPdfCharacterRows(
	page: PDFPage,
	font: PDFFont,
	value: string,
	rows: readonly PdfCharacterRow[],
	options: { size?: number; bottomGap?: number } = {}
) {
	const size = options.size ?? 7
	const bottomGap = options.bottomGap ?? 2.5
	const capacity = rows.reduce((total, row) => total + row.columns, 0)
	const normalized = normalizePdfCharacters(value).slice(0, capacity)
	let offset = 0

	for (const row of rows) {
		const cellWidth = (row.right - row.left) / row.columns
		const rowValue = normalized.slice(offset, offset + row.columns)
		const y = baselineForFieldBottom(page, font, size, row.fieldBottom, bottomGap)
		for (const [index, character] of [...rowValue].entries()) {
			if (character === " ") continue
			const characterWidth = font.widthOfTextAtSize(character, size)
			page.drawText(character, {
				x: row.left + cellWidth * index + (cellWidth - characterWidth) / 2,
				y,
				font,
				size,
			})
		}
		offset += row.columns
	}
}

export function drawPdfAmountCells(
	page: PDFPage,
	font: PDFFont,
	value: string | number,
	row: PdfAmountCellRow,
	options: { size?: number; bottomGap?: number } = {}
) {
	if (typeof value === "string" && !value.trim()) return
	const numeric = typeof value === "number" ? value : Number(value.replaceAll(",", ""))
	if (!Number.isFinite(numeric)) return

	const size = options.size ?? 8
	const bottomGap = options.bottomGap ?? 2.5
	const [whole = "0", decimals = "00"] = Math.abs(numeric).toFixed(2).split(".")
	const signedWhole = numeric < 0 ? `-${whole}` : whole
	drawCharactersInEqualCells(
		page,
		font,
		signedWhole,
		row.wholeLeft,
		row.separatorLeft,
		row.wholeColumns,
		row.fieldBottom,
		size,
		bottomGap,
		"right"
	)
	drawCharactersInEqualCells(
		page,
		font,
		decimals,
		row.decimalLeft,
		row.right,
		2,
		row.fieldBottom,
		size,
		bottomGap,
		"left"
	)
}

export function drawPdfDecimalAmountCells(
	page: PDFPage,
	font: PDFFont,
	value: string | number,
	row: PdfCharacterRow,
	options: { size?: number; bottomGap?: number } = {}
) {
	if (row.columns < 4) return
	const cellWidth = (row.right - row.left) / row.columns
	const wholeColumns = row.columns - 3
	drawPdfAmountCells(
		page,
		font,
		value,
		{
			wholeLeft: row.left,
			separatorLeft: row.left + cellWidth * wholeColumns,
			decimalLeft: row.left + cellWidth * (wholeColumns + 1),
			right: row.right,
			wholeColumns,
			fieldBottom: row.fieldBottom,
		},
		options
	)
}

export function drawPdfWholeAmountCells(
	page: PDFPage,
	font: PDFFont,
	value: string | number,
	row: PdfCharacterRow,
	options: { size?: number; bottomGap?: number } = {}
) {
	if (typeof value === "string" && !value.trim()) return
	const numeric = typeof value === "number" ? value : Number(value.replaceAll(",", ""))
	if (!Number.isFinite(numeric)) return

	const size = options.size ?? 7
	const bottomGap = options.bottomGap ?? 2.5
	const whole = String(Math.round(Math.abs(numeric)))
	drawCharactersInEqualCells(
		page,
		font,
		numeric < 0 ? `-${whole}` : whole,
		row.left,
		row.right,
		row.columns,
		row.fieldBottom,
		size,
		bottomGap,
		"right"
	)
}
