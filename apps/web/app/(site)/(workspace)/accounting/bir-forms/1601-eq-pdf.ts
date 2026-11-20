import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateTaxDue,
	calculateTotalAmountDue,
	calculateTotalPenalties,
	calculateTotalRemittances,
	calculateTotalTaxesWithheld,
	formatMoney,
	type Bir1601EQFormData,
} from "./1601-eq-model"
import {
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	drawPdfDecimalAmountCells,
	drawPdfWrappedText,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_1601_EQ_TEMPLATE_URL = "/bir-forms/1601-EQ-January-2019-ENCS-final.pdf"

const PDF_PAGE_HEIGHT = 936
const FIELD_BOTTOM_GAP = 2.5

type CharacterCell = readonly [left: number, right: number]
type TextPlacement = {
	x: number
	width: number
	fieldBottom: number
	bottomGap?: number
	size?: number
	align?: "left" | "right" | "center"
}

function equalCells(left: number, right: number, count: number): CharacterCell[] {
	const width = (right - left) / count
	return Array.from({ length: count }, (_, index) => [
		left + width * index,
		left + width * (index + 1),
	])
}

function sanitizePdfText(value: string) {
	return value
		.replace(/[–—]/g, "-")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, " ")
}

function fitText(font: PDFFont, value: string, width: number, preferredSize: number) {
	const text = sanitizePdfText(value.trim())
	let size = preferredSize
	while (size > 4.5 && font.widthOfTextAtSize(text, size) > width - 6) size -= 0.25
	if (font.widthOfTextAtSize(text, size) <= width - 6) return { text, size }
	throw new Error(
		"The text is too long for the BIR form field. Shorten the value before generating the PDF."
	)
}

function baselineForFieldBottom(
	font: PDFFont,
	size: number,
	fieldBottom: number,
	bottomGap = FIELD_BOTTOM_GAP
) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return PDF_PAGE_HEIGHT - fieldBottom + bottomGap + descender
}

function drawPlacedText(page: PDFPage, font: PDFFont, value: string, placement: TextPlacement) {
	if (!value.trim()) return
	const { text, size } = fitText(font, value, placement.width, placement.size ?? 7)
	const textWidth = font.widthOfTextAtSize(text, size)
	const x =
		placement.align === "right"
			? placement.x + placement.width - textWidth - 4
			: placement.align === "center"
				? placement.x + (placement.width - textWidth) / 2
				: placement.x + 3
	page.drawText(text, {
		x,
		y: baselineForFieldBottom(font, size, placement.fieldBottom, placement.bottomGap),
		font,
		size,
		maxWidth: placement.width - 6,
	})
}

function drawCharactersInCells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly CharacterCell[],
	fieldBottom: number,
	digitsOnly = true
) {
	const normalized = digitsOnly ? value.replace(/\D/g, "") : value
	assertPdfTextFits(normalized, cells.length)
	const size = 7
	const y = baselineForFieldBottom(font, size, fieldBottom)
	for (const [index, character] of [...normalized].entries()) {
		const [left, right] = cells[index]!
		page.drawText(character, {
			x: left + (right - left - font.widthOfTextAtSize(character, size)) / 2,
			y,
			font,
			size,
		})
	}
}

function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function amountText(value: string | number) {
	if (typeof value === "number") return formatMoney(value)
	const parsed = Number(value.replaceAll(",", ""))
	return value.trim() && Number.isFinite(parsed) ? formatMoney(parsed) : ""
}

function drawAmount(
	page: PDFPage,
	font: PDFFont,
	value: string | number,
	fieldBottom: number,
	x = 391.03,
	width = 202.61
) {
	drawPdfDecimalAmountCells(
		page,
		font,
		amountText(value),
		{
			left: x,
			right: x + width,
			columns: Math.round(width / 14.4),
			fieldBottom,
		},
		{ size: 7 }
	)
}

function drawCheck(
	page: PDFPage,
	font: PDFFont,
	checked: boolean,
	[left, top, right, bottom]: readonly [number, number, number, number]
) {
	if (!checked) return
	const size = 8
	page.drawText("X", {
		x: (left + right - font.widthOfTextAtSize("X", size)) / 2,
		y: PDF_PAGE_HEIGHT - (top + bottom) / 2 - font.heightAtSize(size, { descender: false }) / 2,
		font,
		size,
	})
}

function dateText(value: string) {
	const digits = dateDigits(value)
	return digits.length === 8
		? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
		: digits
}

const WITHHOLDING_ROW_BOTTOMS = [313.37, 330.89, 348.29, 365.81, 383.21, 400.73] as const
const TOTAL_ROW_BOTTOMS = [
	417.65, 435.05, 452.59, 469.99, 487.51, 504.91, 522.43, 539.83, 557.35, 574.75, 592.15, 609.67,
	627.07,
] as const

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1601EQFormData) {
	drawCharactersInCells(page, font, data.year, equalCells(32.28, 89.9, 4), 130.7)
	drawCharactersInCells(
		page,
		font,
		pdfTinDigits(data.tin),
		[
			...equalCells(233.09, 275.57, 3),
			...equalCells(290.45, 332.95, 3),
			...equalCells(347.95, 390.43, 3),
			...equalCells(405.43, 476.62, 5),
		],
		161.78
	)
	drawCharactersInCells(page, font, data.rdoCode, equalCells(549.34, 593.64, 3), 161.78)
	drawCharactersInCells(page, font, data.zipCode, equalCells(534.1, 593.64, 4), 234.26)

	drawCharactersInCells(
		page,
		font,
		data.sheetsAttached.trim() ? data.sheetsAttached.padStart(2, "0") : "",
		equalCells(522.58, 550.9, 2),
		128.06
	)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 17.78, right: 594.34, columns: 40, fieldBottom: 189.74 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 17.78, right: 594.34, columns: 40, fieldBottom: 216.6 },
			{ left: 17.78, right: 462.58, columns: 31, fieldBottom: 234.26 },
		],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		[{ left: 103.94, right: 276.2, columns: 12, fieldBottom: 252.02 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 103.94, right: 594.34, columns: 34, fieldBottom: 271.73 }],
		{ size: 7 }
	)

	drawCheck(page, font, data.quarter === "1", [117.6, 114.12, 131.04, 125.64])
	drawCheck(page, font, data.quarter === "2", [161.64, 114.48, 175.08, 126.0])
	drawCheck(page, font, data.quarter === "3", [204.6, 114.6, 218.04, 126.0])
	drawCheck(page, font, data.quarter === "4", [248.64, 114.12, 262.08, 125.64])
	drawCheck(page, font, data.amendedReturn === "yes", [305.64, 114.48, 319.08, 126.0])
	drawCheck(page, font, data.amendedReturn === "no", [349.56, 114.36, 363.0, 125.88])
	drawCheck(page, font, data.taxesWithheld === "yes", [406.56, 114.12, 420.0, 125.64])
	drawCheck(page, font, data.taxesWithheld === "no", [449.64, 114.24, 462.96, 125.76])
	drawCheck(page, font, data.category === "private", [447.48, 238.08, 460.8, 249.6])
	drawCheck(page, font, data.category === "government", [519.6, 238.08, 533.04, 249.6])

	// Only the first 6 rows fit on page 1 (Lines 13-18). Overflow rows go
	// onto continuation sheets (see buildFilledBir1601EQ).
	for (const [index, row] of data.withholdingRows.slice(0, 6).entries()) {
		const fieldBottom = WITHHOLDING_ROW_BOTTOMS[index]!
		drawPdfCharacterRows(
			page,
			font,
			row.atc,
			[{ left: 32.4, right: 103.82, columns: 5, fieldBottom }],
			{ size: 7 }
		)
		drawAmount(page, font, row.taxBase, fieldBottom, 104.42, 214.22)
		drawPlacedText(page, font, row.taxRate, {
			x: 319.25,
			width: 71.18,
			fieldBottom,
			size: 7,
			align: "center",
		})
		drawAmount(page, font, row.taxWithheld, fieldBottom)
	}

	const totalValues: Array<string | number> = [
		calculateTotalTaxesWithheld(data),
		data.firstMonthRemittance,
		data.secondMonthRemittance,
		data.previouslyFiledRemittance,
		data.previousQuarterOverRemittance,
		data.otherPayments,
		calculateTotalRemittances(data),
		calculateTaxDue(data),
		data.surcharge,
		data.interest,
		data.compromise,
		calculateTotalPenalties(data),
		calculateTotalAmountDue(data),
	]
	for (const [index, value] of totalValues.entries()) {
		drawAmount(page, font, value, TOTAL_ROW_BOTTOMS[index]!)
	}

	drawCheck(page, font, data.overRemittanceDisposition === "refund", [191.16, 631.08, 204.6, 642.6])
	drawCheck(
		page,
		font,
		data.overRemittanceDisposition === "tax-credit",
		[267.36, 631.08, 280.8, 642.6]
	)
	drawCheck(
		page,
		font,
		data.overRemittanceDisposition === "carryover",
		[413.16, 630.72, 426.48, 642.24]
	)

	drawPlacedText(page, font, data.individualSignatoryName, {
		x: 20,
		width: 282,
		fieldBottom: 690,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.individualTitle, data.individualTin), {
		x: 20,
		width: 282,
		fieldBottom: 702,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.nonIndividualSignatoryName, {
		x: 307,
		width: 284,
		fieldBottom: 690,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.nonIndividualTitle, data.nonIndividualTin), {
		x: 307,
		width: 284,
		fieldBottom: 702,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.taxAgentAccreditationNo, {
		x: 133.94,
		width: 141.74,
		fieldBottom: 747.7,
		size: 6.5,
	})
	drawCharactersInCells(
		page,
		font,
		dateText(data.accreditationDateOfIssue),
		equalCells(348.91, 433.51, 10),
		747.7,
		false
	)
	drawCharactersInCells(
		page,
		font,
		dateText(data.accreditationDateOfExpiry),
		equalCells(506.5, 593.76, 10),
		747.7,
		false
	)

	const paymentRows = [
		["", data.cashBankAgency, data.cashNumber, data.cashDate, data.cashAmount],
		["", data.checkBankAgency, data.checkNumber, data.checkDate, data.checkAmount],
		[
			"",
			data.taxDebitMemoBankAgency,
			data.taxDebitMemoNumber,
			data.taxDebitMemoDate,
			data.taxDebitMemoAmount,
		],
		[
			data.othersParticulars,
			data.othersBankAgency,
			data.othersNumber,
			data.othersDate,
			data.othersAmount,
		],
	] as const
	const paymentBottoms = [789.94, 807.46, 825.72, 854.42] as const
	for (const [index, row] of paymentRows.entries()) {
		const fieldBottom = paymentBottoms[index]!
		const textFields = [
			[row[0], 18.36, 118.34, 7],
			// The bank/agency area of row 34 is shaded in the template.
			[index === 2 ? "" : row[1], 119.78, 189.98, 5],
			[row[2], 191.42, 275.8, 6],
		] as const
		for (const [value, left, right, columns] of textFields) {
			drawPdfCharacterRows(page, font, value, [{ left, right, columns, fieldBottom }], {
				size: 7,
				overflow: "fit",
			})
		}
		drawCharactersInCells(
			page,
			font,
			dateDigits(row[3]),
			equalCells(277.25, 390.55, 8),
			fieldBottom
		)
		drawAmount(page, font, row[4], fieldBottom)
	}

	drawPdfWrappedText(page, font, data.machineValidationDetails, {
		x: 20,
		y: 43,
		width: 365,
		size: 6.5,
		lineHeight: 8,
		maxLines: 3,
	})
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1601EQFormData) {
	drawCharactersInCells(
		page,
		font,
		pdfTinDigits(data.tin),
		[
			[18.36, 31.8],
			[32.04, 46.2],
			[46.44, 60.0],
			[61.44, 74.9],
			[75.14, 89.3],
			[89.54, 103.1],
			[104.54, 118.1],
			[118.34, 132.38],
			[132.62, 146.18],
			[147.62, 161.18],
			[161.42, 175.46],
			[175.7, 189.86],
			[190.1, 204.29],
			[204.53, 218.45],
		],
		127.58
	)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 218.81, right: 592.81, columns: 26, fieldBottom: 128.42 }],
		{ size: 6.5, overflow: "fit" }
	)
}

// Overflow ATC rows print on a single continuation sheet: a title plus the same
// Lines 13-18 table as page 1 (same columns, same character cells, same amount
// and rate placement). Every overflow row goes on that one sheet; rows tighten
// up only if there are more than fit at the form's row spacing.
const CONTINUATION_TITLE = "BIR Form 1601-EQ - ATC CONTINUATION"
const CONTINUATION_TABLE_TOP = 72
const CONTINUATION_TABLE_BOTTOM = 54
const CONTINUATION_HEADER_HEIGHT = 20
const CONTINUATION_ROW_HEIGHT = 17.5
const CONTINUATION_MIN_ROW_HEIGHT = 9
const CONTINUATION_COLUMN_BOUNDARIES = [31.8, 104.42, 319.25, 391.03, 593.64] as const
// Page 1 prints every ATC character and every amount digit in its own cell: a
// short tick standing on the row line, then a heavier mark at each thousands
// separator. Positions and widths are taken from the printed form (32.4-103.82
// ATC cells, 104.42-318.64 tax base, 391.03-593.64 tax withheld).
const CONTINUATION_CELL_TICKS = [
	{ x: 46.68, width: 0.24 },
	{ x: 61.08, width: 0.24 },
	{ x: 75.38, width: 0.24 },
	{ x: 89.66, width: 0.24 },
	{ x: 118.34, width: 0.24 },
	{ x: 132.62, width: 0.24 },
	{ x: 146.3, width: 1.44 },
	{ x: 161.3, width: 0.24 },
	{ x: 175.58, width: 0.24 },
	{ x: 189.26, width: 1.44 },
	{ x: 204.29, width: 0.24 },
	{ x: 218.45, width: 0.24 },
	{ x: 232.13, width: 1.44 },
	{ x: 247.13, width: 0.24 },
	{ x: 261.41, width: 0.24 },
	{ x: 275.69, width: 0.48 },
	{ x: 290.09, width: 0.48 },
	{ x: 304.49, width: 0.24 },
	{ x: 404.95, width: 0.24 },
	{ x: 418.75, width: 1.44 },
	{ x: 433.63, width: 0.24 },
	{ x: 447.91, width: 0.24 },
	{ x: 461.74, width: 1.44 },
	{ x: 476.62, width: 0.24 },
	{ x: 490.9, width: 0.24 },
	{ x: 504.58, width: 1.44 },
	{ x: 519.58, width: 0.24 },
	{ x: 533.86, width: 0.24 },
	{ x: 548.86, width: 0.48 },
	{ x: 563.98, width: 0.48 },
	{ x: 579.1, width: 0.24 },
] as const
const CONTINUATION_CELL_TICK_OFFSET = 0.48
const CONTINUATION_CELL_TICK_HEIGHT = 6.12
const CONTINUATION_COLUMNS = [
	{ label: "ATC", left: 32.4, right: 103.82, align: "left" },
	{ label: "Tax Base", left: 104.42, right: 318.64, align: "right" },
	{ label: "Tax Rate", left: 319.25, right: 390.43, align: "center" },
	{ label: "Tax Withheld", left: 391.03, right: 593.64, align: "right" },
] as const

function drawContinuationSheet(
	page: PDFPage,
	font: PDFFont,
	rows: Bir1601EQFormData["withholdingRows"]
) {
	const { height } = page.getSize()
	const tableLeft = CONTINUATION_COLUMN_BOUNDARIES[0]
	const tableRight = CONTINUATION_COLUMN_BOUNDARIES[CONTINUATION_COLUMN_BOUNDARIES.length - 1]!
	const headerBottom = CONTINUATION_TABLE_TOP + CONTINUATION_HEADER_HEIGHT
	const availableHeight = height - CONTINUATION_TABLE_BOTTOM - headerBottom
	const rowHeight = Math.max(
		CONTINUATION_MIN_ROW_HEIGHT,
		Math.min(CONTINUATION_ROW_HEIGHT, availableHeight / Math.max(rows.length, 1))
	)
	const rowBottoms = rows.map((_, index) => headerBottom + rowHeight * (index + 1))
	const tableBottom = rowBottoms[rowBottoms.length - 1] ?? headerBottom + rowHeight
	const grid = { thickness: 0.7, color: rgb(0.35, 0.35, 0.35) }
	const lineY = (fieldBottom: number) => height - fieldBottom

	drawPlacedText(page, font, CONTINUATION_TITLE, {
		x: tableLeft,
		width: tableRight - tableLeft,
		fieldBottom: CONTINUATION_TABLE_TOP - 18,
		size: 9,
		align: "center",
	})

	for (const fieldBottom of [CONTINUATION_TABLE_TOP, headerBottom, ...rowBottoms]) {
		page.drawLine({
			start: { x: tableLeft, y: lineY(fieldBottom) },
			end: { x: tableRight, y: lineY(fieldBottom) },
			...grid,
		})
	}
	for (const x of CONTINUATION_COLUMN_BOUNDARIES) {
		page.drawLine({
			start: { x, y: lineY(CONTINUATION_TABLE_TOP) },
			end: { x, y: lineY(tableBottom) },
			...grid,
		})
	}

	for (const column of CONTINUATION_COLUMNS) {
		drawPlacedText(page, font, column.label, {
			x: column.left,
			width: column.right - column.left,
			fieldBottom: headerBottom,
			size: 7.5,
			align: column.align,
		})
	}

		for (const [index, row] of rows.entries()) {
		const fieldBottom = rowBottoms[index]
		if (!fieldBottom) continue
		for (const tick of CONTINUATION_CELL_TICKS) {
			page.drawRectangle({
				x: tick.x,
				y: lineY(fieldBottom) + CONTINUATION_CELL_TICK_OFFSET,
				width: tick.width,
				height: CONTINUATION_CELL_TICK_HEIGHT,
				color: grid.color,
			})
		}
		drawPdfCharacterRows(
			page,
			font,
			row.atc,
			[{ left: 32.4, right: 103.82, columns: 5, fieldBottom }],
			{ size: 7 }
		)
		drawAmount(page, font, row.taxBase, fieldBottom, 104.42, 214.22)
		drawPlacedText(page, font, row.taxRate, {
			x: 319.25,
			width: 71.18,
			fieldBottom,
			size: 7,
			align: "center",
		})
		drawAmount(page, font, row.taxWithheld, fieldBottom)
	}
}

export async function buildFilledBir1601EQ(
	data: Bir1601EQFormData,
	cachedTemplateBytes?: ArrayBuffer
) {
	assertValidBirAmounts(data, false)

	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_1601_EQ_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 1601-EQ template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}
	const templateDoc = await PDFDocument.load(templateBytes)
	const pdf = await PDFDocument.create()
	const copiedPages = await pdf.copyPages(templateDoc, [0, 1])
	const pageOne = copiedPages[0]
	const pageTwo = copiedPages[1]
	if (!pageOne || !pageTwo) {
		throw new Error("The BIR Form 1601-EQ template must have two pages.")
	}
	pdf.addPage(pageOne)
	pdf.addPage(pageTwo)
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPageOne(pageOne, font, data)
	drawPageTwo(pageTwo, font, data)

	// Overflow: withholding rows beyond the first 6 (Lines 13-18) all print on
	// one continuation sheet holding only the ATC table.
	const overflowRows = data.withholdingRows.slice(6)
	if (overflowRows.length > 0) {
		const { width, height } = pageOne.getSize()
		const sheet = pdf.addPage([width, height])
		drawContinuationSheet(sheet, font, overflowRows)
	}

	return pdf.save()
}

export function pdfBlobFromBytes(bytes: Uint8Array) {
	return new Blob([Uint8Array.from(bytes)], { type: "application/pdf" })
}

export function pdfDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (const byte of bytes) binary += String.fromCharCode(byte)
	return `data:application/pdf;base64,${btoa(binary)}`
}
