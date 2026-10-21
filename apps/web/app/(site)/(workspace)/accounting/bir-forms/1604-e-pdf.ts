import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateExpandedTaxWithheld,
	calculateRemittancePenalties,
	calculateRemittanceTaxes,
	calculateRemittanceTotal,
	calculateRowAmountRemitted,
	calculateSchedule3Total,
	formatMoney,
	type Bir1604EFormData,
	type RemittanceRow,
} from "./1604-e-model"
import {
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_1604_E_TEMPLATE_URL = "/bir-forms/1604E-Jan-2018-ENCS-Final2.pdf"

const PDF_PAGE_HEIGHT = 936
const FIELD_BOTTOM_GAP = 2.5

type CharacterCell = readonly [left: number, right: number]
type TextPlacement = {
	x: number
	width: number
	fieldBottom: number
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
	while (size > 3.5 && font.widthOfTextAtSize(text, size) > width - 5) size -= 0.25
	if (font.widthOfTextAtSize(text, size) <= width - 5) return { text, size }
	throw new Error(
		"The text is too long for the BIR form field. Shorten the value before generating the PDF."
	)
}

function baselineForFieldBottom(font: PDFFont, size: number, fieldBottom: number) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return PDF_PAGE_HEIGHT - fieldBottom + FIELD_BOTTOM_GAP + descender
}

function drawPlacedText(page: PDFPage, font: PDFFont, value: string, placement: TextPlacement) {
	if (!value.trim()) return
	const { text, size } = fitText(font, value, placement.width, placement.size ?? 7)
	const textWidth = font.widthOfTextAtSize(text, size)
	const x =
		placement.align === "right"
			? placement.x + placement.width - textWidth - 3
			: placement.align === "center"
				? placement.x + (placement.width - textWidth) / 2
				: placement.x + 3
	page.drawText(text, {
		x,
		y: baselineForFieldBottom(font, size, placement.fieldBottom),
		font,
		size,
		maxWidth: placement.width - 5,
	})
}

function drawCharactersInCells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly CharacterCell[],
	fieldBottom: number
) {
	const normalized = value.replace(/\D/g, "")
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

function dateText(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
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
	x: number,
	width: number,
	fieldBottom: number,
	size = 5.5
) {
	drawPlacedText(page, font, amountText(value), {
		x,
		width,
		fieldBottom,
		size,
		align: "right",
	})
}

function drawCheck(
	page: PDFPage,
	font: PDFFont,
	checked: boolean,
	left: number,
	right: number,
	boxBottom: number,
	size = 8
) {
	if (!checked) return
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	page.drawText("X", {
		x: left + (right - left - font.widthOfTextAtSize("X", size)) / 2,
		y: PDF_PAGE_HEIGHT - boxBottom + 1.5 + descender,
		font,
		size,
	})
}

function drawRemittanceSchedule(
	page: PDFPage,
	font: PDFFont,
	rows: RemittanceRow[],
	rowBottoms: readonly number[],
	totalBottom: number,
	size: number
) {
	for (const [index, row] of rows.entries()) {
		const fieldBottom = rowBottoms[index]!
		drawPlacedText(page, font, dateText(row.dateOfRemittance), {
			x: 85.82,
			width: 76.56,
			fieldBottom,
			size,
			align: "center",
		})
		drawPlacedText(page, font, row.bankAgency, {
			x: 162.38,
			width: 80.43,
			fieldBottom,
			size,
			align: "center",
		})
		drawPlacedText(page, font, row.referenceNumber, {
			x: 242.81,
			width: 90.5,
			fieldBottom,
			size,
			align: "center",
		})
		drawAmount(page, font, row.taxesWithheld, 333.31, 80.88, fieldBottom, size)
		drawAmount(page, font, row.penalties, 414.19, 89.67, fieldBottom, size)
		drawAmount(page, font, calculateRowAmountRemitted(row), 503.86, 88.32, fieldBottom, size)
	}
	drawAmount(page, font, calculateRemittanceTaxes(rows), 333.31, 80.88, totalBottom, 6)
	drawAmount(page, font, calculateRemittancePenalties(rows), 414.19, 89.67, totalBottom, 6)
	drawAmount(page, font, calculateRemittanceTotal(rows), 503.86, 88.32, totalBottom, 6)
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1604EFormData) {
	drawPdfCharacterRows(
		page,
		font,
		data.year.slice(-2),
		[{ left: 171.86, right: 208.48, columns: 2, fieldBottom: 141.86 }],
		{ size: 14.52, bottomGap: 1.9 }
	)
	drawCharactersInCells(page, font, data.sheetsAttached, equalCells(553.06, 591.1, 2), 143.42)
	drawCheck(page, font, data.amendedReturn === "yes", 306.1, 319.54, 138.96)
	drawCheck(page, font, data.amendedReturn === "no", 356.84, 370.28, 138.96)

	drawCharactersInCells(
		page,
		font,
		pdfTinDigits(data.tin),
		[
			...equalCells(235.97, 277.97, 3),
			...equalCells(292.49, 334.51, 3),
			...equalCells(348.91, 390.91, 3),
			...equalCells(405.31, 475.3, 5),
		],
		177.98
	)
	drawCharactersInCells(page, font, data.rdoCode, equalCells(547.53, 591.1, 3), 177.98)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 22.8, right: 591.7, columns: 40, fieldBottom: 210.5 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 22.8, right: 591.7, columns: 40, fieldBottom: 242.1 },
			{ left: 22.8, right: 461.48, columns: 31, fieldBottom: 262.58 },
		],
		{ size: 7 }
	)
	drawCharactersInCells(page, font, data.zipCode, equalCells(531.1, 591.1, 4), 262.58)

	drawCheck(page, font, data.category === "private", 177.5, 190.94, 277.2)
	drawCheck(page, font, data.category === "government", 240.5, 253.94, 277.2)
	drawCheck(page, font, data.topWithholdingAgent === "yes", 489.1, 502.54, 277.2)
	drawCheck(page, font, data.topWithholdingAgent === "no", 541.1, 554.54, 277.2)

	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		[{ left: 22.8, right: 179.42, columns: 11, fieldBottom: 315.65 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 179.42, right: 591.7, columns: 29, fieldBottom: 315.65 }],
		{ size: 7 }
	)

	drawRemittanceSchedule(page, font, data.schedule1, [398.33, 413.21, 428.09, 442.97], 462.19, 5.5)
	drawRemittanceSchedule(
		page,
		font,
		data.schedule2,
		[531.79, 546.67, 561.55, 576.55, 591.43, 606.31, 621.2, 636.1, 650.98, 665.98, 680.86, 695.74],
		705.5,
		4.75
	)

	drawPlacedText(page, font, data.individualSignatoryName, {
		x: 23.28,
		width: 286.37,
		fieldBottom: 790,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.individualTitle, data.individualTin), {
		x: 23.28,
		width: 286.37,
		fieldBottom: 805.3,
		size: 5.25,
		align: "center",
	})
	drawPlacedText(page, font, data.nonIndividualSignatoryName, {
		x: 309.65,
		width: 282.53,
		fieldBottom: 790,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.nonIndividualTitle, data.nonIndividualTin), {
		x: 309.65,
		width: 282.53,
		fieldBottom: 805.3,
		size: 5.25,
		align: "center",
	})
	drawPlacedText(page, font, data.taxAgentAccreditationNo, {
		x: 147,
		width: 147,
		fieldBottom: 844.2,
		size: 5.5,
	})
	drawPlacedText(page, font, dateText(data.accreditationDateOfIssue), {
		x: 354,
		width: 78,
		fieldBottom: 844.2,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, dateText(data.accreditationDateOfExpiry), {
		x: 512,
		width: 91.18,
		fieldBottom: 844.2,
		size: 5.5,
		align: "center",
	})
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1604EFormData) {
	drawCharactersInCells(page, font, pdfTinDigits(data.tin), equalCells(23.28, 221.69, 14), 141.98)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 221.69, right: 592.18, columns: 26, fieldBottom: 141.98 }],
		{ size: 6.5, overflow: "fit" }
	)

	for (const [index, row] of data.schedule3.entries()) {
		const fieldBottom = [233.9, 247.34, 260.78][index]!
		drawPlacedText(page, font, row.sequenceNumber, {
			x: 23.28,
			width: 42.26,
			fieldBottom,
			size: 5,
			align: "center",
		})
		drawPlacedText(page, font, row.tin, {
			x: 65.54,
			width: 86.16,
			fieldBottom,
			size: 5,
			align: "center",
		})
		drawPlacedText(page, font, row.name, {
			x: 151.7,
			width: 155.79,
			fieldBottom,
			size: 5.5,
		})
		drawPlacedText(page, font, row.atc, {
			x: 307.49,
			width: 45.02,
			fieldBottom,
			size: 5,
			align: "center",
		})
		drawAmount(page, font, row.amountOfIncomePayment, 352.51, 99.24, fieldBottom, 5)
		drawPlacedText(page, font, `${row.taxRate}%`, {
			x: 451.75,
			width: 39.63,
			fieldBottom,
			size: 5,
			align: "center",
		})
		drawAmount(page, font, calculateExpandedTaxWithheld(row), 491.38, 100.8, fieldBottom, 5)
	}
	drawAmount(page, font, calculateSchedule3Total(data), 491.38, 100.8, 273.77, 5.75)

	for (const [index, row] of data.schedule4.entries()) {
		const fieldBottom = [354.53, 367.97, 381.41, 395.81][index]!
		drawPlacedText(page, font, row.sequenceNumber, {
			x: 23.28,
			width: 42.26,
			fieldBottom,
			size: 5,
			align: "center",
		})
		drawPlacedText(page, font, row.tin, {
			x: 65.54,
			width: 86.16,
			fieldBottom,
			size: 5,
			align: "center",
		})
		drawPlacedText(page, font, row.name, {
			x: 151.7,
			width: 155.79,
			fieldBottom,
			size: 5.5,
		})
		drawPlacedText(page, font, row.atc, {
			x: 307.49,
			width: 45.02,
			fieldBottom,
			size: 5,
			align: "center",
		})
		drawPlacedText(page, font, row.natureOfIncome, {
			x: 352.51,
			width: 134.91,
			fieldBottom,
			size: 5,
		})
		drawAmount(page, font, row.amountOfIncomePayment, 487.42, 104.76, fieldBottom, 5)
	}
}

export async function buildFilledBir1604E(
	data: Bir1604EFormData,
	cachedTemplateBytes?: ArrayBuffer
) {
	assertValidBirAmounts(data, false)
	assertPdfScheduleFits(data.schedule1.length, 4)
	assertPdfScheduleFits(data.schedule2.length, 12)
	assertPdfScheduleFits(data.schedule3.length, 3)
	assertPdfScheduleFits(data.schedule4.length, 4)

	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_1604_E_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 1604-E template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}
	const pdf = await PDFDocument.load(templateBytes)
	const [pageOne, pageTwo] = pdf.getPages()
	if (!pageOne || !pageTwo) throw new Error("The BIR Form 1604-E template must have two pages.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPageOne(pageOne, font, data)
	drawPageTwo(pageTwo, font, data)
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
