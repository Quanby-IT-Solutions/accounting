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
	const digits = value.replace(/\D/g, "")
	if (digits.length <= 9) return digits
	if (digits.length === 12 || digits.length === 14) return digits.slice(0, 9)
	throw new Error("The TIN is too long for this form box (9 taxpayer digits maximum).")
}

/** Keep a short date. Longer digit strings used to be cut to eight with no error. */
export function pdfDateDigitsFallback(value: string) {
	const digits = value.replace(/\D/g, "")
	if (digits.length > 8)
		throw new Error("The date is too long for this form box (8 digits maximum).")
	return digits
}

/** Normalize both legacy 12-digit TINs and current 14-digit TINs for the
 * nine taxpayer cells followed by five branch cells on BIR returns. */
export function pdfTinDigits(value: string) {
	const digits = value.replace(/\D/g, "")
	assertPdfTextFits(digits, 14)
	if (digits.length < 9) return digits
	return `${digits.slice(0, 9)}${digits.slice(9).padStart(5, "0")}`
}

export function assertPdfTextFits(value: string, capacity: number) {
	if (value.length > capacity) {
		throw new Error(`This value is too long for this form box (${capacity} characters maximum).`)
	}
}

export function pdfSignatoryDetails(title: string, tin: string) {
	return [title.trim(), tin.trim() ? `TIN ${tin.trim()}` : ""].filter(Boolean).join(" / ")
}

/** Do not silently drop leading digits or a minus sign from a tax amount. */
export function assertPdfAmountFits(whole: string, columns: number) {
	if (whole.length > columns || !/^-?\d+$/.test(whole)) {
		throw new Error(
			`The amount is too large for the ${columns}-character BIR form field. Reduce the amount before generating the PDF.`
		)
	}
}

export function assertPdfScheduleFits(count: number, capacity: number) {
	if (count > capacity) {
		throw new Error(
			`The schedule exceeds the ${capacity} rows available on this BIR form. Use an attachment for additional rows.`
		)
	}
}

/** Wrap complete receipt details within the printed validation area. */
export function drawPdfWrappedText(
	page: PDFPage,
	font: PDFFont,
	value: string,
	options: {
		x: number
		y: number
		width: number
		size: number
		lineHeight: number
		maxLines: number
	}
) {
	const normalized = normalizePdfCharacters(value)
	if (!normalized) return
	const lines: string[] = []
	let current = ""
	for (const word of normalized.split(/\s+/)) {
		const candidate = current ? `${current} ${word}` : word
		if (font.widthOfTextAtSize(candidate, options.size) <= options.width) {
			current = candidate
			continue
		}
		if (current) lines.push(current)
		current = ""
		for (const character of word) {
			if (font.widthOfTextAtSize(current + character, options.size) > options.width) {
				lines.push(current)
				current = ""
			}
			current += character
		}
	}
	if (current) lines.push(current)
	if (lines.length > options.maxLines) {
		throw new Error(
			"The receipt details exceed the space available on the BIR form. Shorten the details before generating the PDF."
		)
	}
	for (const [index, line] of lines.entries()) {
		page.drawText(line, {
			x: options.x,
			y: options.y - index * options.lineHeight,
			font,
			size: options.size,
		})
	}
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
	options: { size?: number; bottomGap?: number; overflow?: "error" | "fit" | "truncate" } = {}
) {
	const size = options.size ?? 7
	const bottomGap = options.bottomGap ?? 2.5
	const capacity = rows.reduce((total, row) => total + row.columns, 0)
	const normalizedValue = normalizePdfCharacters(value)
	// Only an explicit "truncate" drops characters. The default fails so a value
	// that does not fit the printed box is not silently shortened.
	const normalized =
		options.overflow === "truncate" ? normalizedValue.slice(0, capacity) : normalizedValue
	if (normalized.length > capacity && options.overflow === "fit" && rows.length === 1) {
		const row = rows[0]!
		let fittedSize = size
		while (
			fittedSize > 4 &&
			font.widthOfTextAtSize(normalized, fittedSize) > row.right - row.left - 5
		)
			fittedSize -= 0.25
		if (font.widthOfTextAtSize(normalized, fittedSize) > row.right - row.left - 5) {
			throw new Error(
				"This value is too long for this form box. Shorten it before generating the PDF."
			)
		}
		page.drawText(normalized, {
			x: row.left + 2.5,
			y: baselineForFieldBottom(page, font, fittedSize, row.fieldBottom, bottomGap),
			font,
			size: fittedSize,
		})
		return
	}
	assertPdfTextFits(normalized, capacity)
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

/** Strict character grids for forms whose editor validates printed capacities. */
export function drawStrictPdfCharacterRows(
	page: PDFPage,
	font: PDFFont,
	value: string,
	rows: readonly PdfCharacterRow[],
	options: { size?: number; bottomGap?: number; overflow?: "error" | "fit" } = {}
) {
	return drawPdfCharacterRows(page, font, value, rows, {
		...options,
		overflow: options.overflow ?? "error",
	})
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
	assertPdfAmountFits(signedWhole, row.wholeColumns)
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
	assertPdfAmountFits(numeric < 0 ? `-${whole}` : whole, row.columns)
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
