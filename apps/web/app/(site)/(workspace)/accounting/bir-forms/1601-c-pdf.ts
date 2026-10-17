import { PDFDocument, rgb, StandardFonts, type Color, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateNetTaxable,
	calculateScheduleRowAdjustment,
	calculateTaxDue,
	calculateTaxesForRemittance,
	calculateTotalAdjustment,
	calculateTotalAmountDue,
	calculateTotalNonTaxable,
	calculateTotalPenalties,
	calculateTotalRemittances,
	calculateTotalTaxable,
	formatMoney,
	type Bir1601CFormData,
} from "./1601-c-model"
import {
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	drawPdfDecimalAmountCells,
	drawPdfWrappedText,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_1601_C_TEMPLATE_URL = "/bir-forms/1601C-final-Jan-2018-with-DPA.pdf"

const PDF_PAGE_HEIGHT = 936
const FIELD_BOTTOM_GAP = 2.5
const MARKER_GRAY = rgb(166 / 255, 166 / 255, 166 / 255)
const FIELD_WHITE = rgb(1, 1, 1)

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
	while (size > 4.5 && font.widthOfTextAtSize(text, size) > width - 6) size -= 0.25
	if (font.widthOfTextAtSize(text, size) <= width - 6) return { text, size }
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
			? placement.x + placement.width - textWidth - 4
			: placement.align === "center"
				? placement.x + (placement.width - textWidth) / 2
				: placement.x + 3
	page.drawText(text, {
		x,
		y: baselineForFieldBottom(font, size, placement.fieldBottom),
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

function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function monthDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})$/)
	return match ? `${match[2]}${match[1]}` : value.replace(/\D/g, "").slice(0, 6)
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

function coverMarker(page: PDFPage, top: number, bottom: number, x = 549.1, width = 15.4) {
	page.drawRectangle({
		x,
		y: PDF_PAGE_HEIGHT - bottom,
		width,
		height: bottom - top,
		color: MARKER_GRAY,
		borderWidth: 0,
	})
}

function drawCheck(page: PDFPage, font: PDFFont, checked: boolean, x: number, y: number) {
	if (checked) page.drawText("X", { x, y, font, size: 8 })
}

const PAGE_ONE_AMOUNT_BOTTOMS = [
	309.41, 335.09, 351.05, 366.89, 382.85, 398.81, 414.77, 430.73, 446.69, 462.67, 478.63, 494.59,
	510.55, 526.51, 542.35, 558.31, 574.99, 590.95, 607.27, 623.23, 639.22, 655.18, 671.14,
] as const

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1601CFormData) {
	for (const bottom of PAGE_ONE_AMOUNT_BOTTOMS) coverMarker(page, bottom - 15.2, bottom - 0.3)
	for (const bottom of [802.06, 819.6, 838.32, 867.72]) {
		coverMarker(page, bottom - 14.8, bottom - 0.3)
	}

	drawCharactersInCells(page, font, monthDigits(data.month), equalCells(32.28, 132.02, 6), 127.22)
	page.drawRectangle({
		x: 534.7,
		y: PDF_PAGE_HEIGHT - 126.7,
		width: 45.48,
		height: 17.9,
		color: FIELD_WHITE,
		borderWidth: 0,
	})
	drawPlacedText(page, font, data.taxTypeCode || "WW010", {
		x: 534.46,
		width: 45.96,
		fieldBottom: 127.22,
		size: 7,
		align: "center",
	})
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
		157.46
	)
	drawCharactersInCells(page, font, data.rdoCode, equalCells(549.34, 593.64, 3), 157.46)
	drawCharactersInCells(page, font, data.zipCode, equalCells(534.1, 593.64, 4), 226.1)

	drawCharactersInCells(
		page,
		font,
		data.sheetsAttached.replace(/\D/g, "").padStart(2, "0"),
		[
			[447.31, 461.25],
			[461.26, 475.3],
		],
		127.22
	)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 17.78, right: 594.34, columns: 40, fieldBottom: 184.34 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 17.78, right: 594.34, columns: 40, fieldBottom: 210.1 },
			{ left: 17.78, right: 462.46, columns: 31, fieldBottom: 226.1 },
		],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		[{ left: 103.94, right: 276.08, columns: 12, fieldBottom: 244.34 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 103.94, right: 594.34, columns: 34, fieldBottom: 260.3 }],
		{ size: 7 }
	)
	drawPlacedText(page, font, data.taxReliefSpecification, {
		x: 347.59,
		width: 246.05,
		fieldBottom: 279.05,
		size: 7,
	})
	drawPlacedText(page, font, data.otherNonTaxableSpecification, {
		x: 204.29,
		width: 178,
		fieldBottom: 414.77,
		size: 6.5,
	})
	drawPlacedText(page, font, data.otherRemittanceSpecification, {
		x: 192.98,
		width: 194,
		fieldBottom: 558.31,
		size: 6.5,
	})

	drawCheck(page, font, data.amendedReturn === "yes", 186.2, 814)
	drawCheck(page, font, data.amendedReturn === "no", 234, 814)
	drawCheck(page, font, data.taxesWithheld === "yes", 307.1, 814)
	drawCheck(page, font, data.taxesWithheld === "no", 347.8, 814)
	drawCheck(page, font, data.category === "private", 449.1, 699.4)
	drawCheck(page, font, data.category === "government", 521.2, 699.4)
	drawCheck(page, font, data.taxTreatyPayees === "yes", 176.8, 663.3)
	drawCheck(page, font, data.taxTreatyPayees === "no", 219.9, 663.3)

	const amountValues: Array<string | number> = [
		data.totalCompensation,
		data.statutoryMinimumWage,
		data.holidayAndHazardPay,
		data.thirteenthMonthPay,
		data.deMinimisBenefits,
		data.mandatoryContributions,
		data.otherNonTaxableAmount,
		calculateTotalNonTaxable(data),
		calculateTotalTaxable(data),
		data.taxableNotSubjectToWithholding,
		calculateNetTaxable(data),
		data.totalTaxesWithheld,
		calculateTotalAdjustment(data),
		calculateTaxesForRemittance(data),
		data.previouslyFiledRemittance,
		data.otherRemittanceAmount,
		calculateTotalRemittances(data),
		calculateTaxDue(data),
		data.surcharge,
		data.interest,
		data.compromise,
		calculateTotalPenalties(data),
		calculateTotalAmountDue(data),
	]
	for (const [index, value] of amountValues.entries()) {
		drawAmount(page, font, value, PAGE_ONE_AMOUNT_BOTTOMS[index]!)
	}

	drawPlacedText(page, font, data.individualSignatoryName, {
		x: 20,
		width: 282,
		fieldBottom: 710.5,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.individualTitle, data.individualTin), {
		x: 20,
		width: 282,
		fieldBottom: 720.5,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.nonIndividualSignatoryName, {
		x: 307,
		width: 284,
		fieldBottom: 710.5,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.nonIndividualTitle, data.nonIndividualTin), {
		x: 307,
		width: 284,
		fieldBottom: 720.5,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.taxAgentAccreditationNo, {
		x: 133.1,
		width: 142.7,
		fieldBottom: 760.9,
		size: 6.5,
	})
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.accreditationDateOfIssue),
		equalCells(348.07, 433.63, 8),
		760.9
	)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.accreditationDateOfExpiry),
		equalCells(505.66, 593.64, 8),
		760.9
	)

	const paymentBottoms = [802.06, 819.6, 838.32, 867.72] as const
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
	for (const [index, row] of paymentRows.entries()) {
		const bottom = paymentBottoms[index]!
		drawPlacedText(page, font, row[0], { x: 18.36, width: 99.98, fieldBottom: bottom, size: 6 })
		drawPlacedText(page, font, row[1], { x: 119.78, width: 70.2, fieldBottom: bottom, size: 5.5 })
		drawPlacedText(page, font, row[2], { x: 191.42, width: 84.38, fieldBottom: bottom, size: 6 })
		drawCharactersInCells(page, font, dateDigits(row[3]), equalCells(277.25, 390.55, 8), bottom)
		drawAmount(page, font, row[4], bottom)
	}

	drawPdfWrappedText(page, font, data.machineValidationDetails, {
		x: 20,
		y: 45,
		width: 365,
		size: 6.5,
		lineHeight: 8,
		maxLines: 3,
	})
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1601CFormData) {
	drawCharactersInCells(page, font, pdfTinDigits(data.tin), equalCells(23.04, 213.05, 14), 102.14)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 218.81, right: 592.81, columns: 26, fieldBottom: 102.14 }],
		{ size: 6.5, overflow: "fit" }
	)

	const rowBottoms = [182.42, 198.74, 215.06] as const
	const adjustmentBottoms = [252.98, 269.33, 285.65] as const
	for (const [index, row] of data.adjustmentRows.entries()) {
		const rowBottom = rowBottoms[index]!
		const adjustmentBottom = adjustmentBottoms[index]!
		drawCharactersInCells(
			page,
			font,
			monthDigits(row.previousMonth),
			equalCells(37.08, 111.62, 6),
			rowBottom
		)
		drawCharactersInCells(
			page,
			font,
			dateDigits(row.datePaid),
			equalCells(122.42, 225.4, 8),
			rowBottom
		)
		drawPlacedText(page, font, row.bankCodeAgency, {
			x: 230.93,
			width: 71.16,
			fieldBottom: rowBottom,
			size: 5.5,
		})
		drawPlacedText(page, font, row.number, {
			x: 302.57,
			width: 87.74,
			fieldBottom: rowBottom,
			size: 6,
		})
		coverMarker(page, rowBottom - 10.1, rowBottom - 0.3, 548.86, 15.2)
		drawAmount(page, font, row.taxPaid, rowBottom, 390.31, 202.22)

		coverMarker(page, adjustmentBottom - 15.4, adjustmentBottom - 0.3, 247.97, 15.2)
		coverMarker(page, adjustmentBottom - 15.4, adjustmentBottom - 0.3, 491.26, 15.2)
		drawAmount(page, font, row.shouldBeTaxDue, adjustmentBottom, 89.18, 199.58)
		drawAmount(page, font, calculateScheduleRowAdjustment(row), adjustmentBottom, 331.51, 200.9)
	}
	coverMarker(page, 286.43, 301.67, 491.26, 15.2)
	drawAmount(page, font, calculateTotalAdjustment(data), 301.97, 333.43, 259.09)
}

export async function buildFilledBir1601C(
	data: Bir1601CFormData,
	cachedTemplateBytes?: ArrayBuffer
) {
	assertValidBirAmounts(data, false)
	assertPdfScheduleFits(data.adjustmentRows.length, 3)

	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_1601_C_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 1601-C template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}
	const pdf = await PDFDocument.load(templateBytes)
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	const pages = pdf.getPages()
	if (pages.length !== 2) throw new Error("The BIR Form 1601-C template must have two pages.")
	drawPageOne(pages[0]!, font, data)
	drawPageTwo(pages[1]!, font, data)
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
