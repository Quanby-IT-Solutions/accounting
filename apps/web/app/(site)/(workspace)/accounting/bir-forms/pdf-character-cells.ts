import type { PDFFont, PDFPage } from "pdf-lib"

export type PdfCharacterRow = {
	left: number
	right: number
	columns: number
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
