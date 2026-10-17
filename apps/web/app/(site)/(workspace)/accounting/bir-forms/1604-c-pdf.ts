import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateMonthlyAmountRemitted,
	calculateTotalAdjustment,
	calculateTotalAmountRemitted,
	calculateTotalPenalties,
	calculateTotalTaxesWithheld,
	formatMoney,
	type Bir1604CFormData,
} from "./1604-c-model"
import {
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawPdfAmountCells,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_1604_C_TEMPLATE_URL = "/bir-forms/1604-C-Jan-2018-Final.pdf"

const PDF_PAGE_HEIGHT = 936
const FIELD_BOTTOM_GAP = 2.5
const MARKER_GRAY = rgb(166 / 255, 166 / 255, 166 / 255)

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
	while (size > 4 && font.widthOfTextAtSize(text, size) > width - 5) size -= 0.25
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
	fieldBottom: number,
	digitsOnly = true
) {
	const normalized = (digitsOnly ? value.replace(/\D/g, "") : sanitizePdfText(value)).toUpperCase()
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

function dateText(value: string) {
	const digits = dateDigits(value)
	return digits.length === 8
		? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
		: value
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
	size = 6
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

function coverMarker(page: PDFPage, top: number, bottom: number, x: number, width: number) {
	page.drawRectangle({
		x,
		y: PDF_PAGE_HEIGHT - bottom,
		width,
		height: bottom - top,
		color: MARKER_GRAY,
		borderWidth: 0,
	})
}

const SUMMARY_ROW_BOTTOMS = [
	401.09, 414.65, 428.09, 441.53, 454.99, 468.43, 481.87, 495.31, 508.75, 522.19, 535.63, 549.07,
] as const

const CONTINUATION_ROW_BOTTOMS = [
	605.23, 618.67, 632.14, 645.58, 659.02, 672.46, 685.9, 699.34, 712.78, 726.22, 739.66, 753.22,
] as const

function drawPage(page: PDFPage, font: PDFFont, data: Bir1604CFormData) {
	drawCharactersInCells(
		page,
		font,
		data.year.slice(-2),
		[
			[171.86, 189.98],
			[190.22, 208.48],
		],
		135.74
	)
	drawCharactersInCells(page, font, data.sheetsAttached, equalCells(553.06, 590.98, 2), 135.74)

	drawCheck(page, font, data.amendedReturn === "yes", 306.24, 319.92, 132.12)
	drawCheck(page, font, data.amendedReturn === "no", 356.76, 370.44, 132.6)

	drawCharactersInCells(
		page,
		font,
		pdfTinDigits(data.tin),
		[
			...equalCells(238.37, 279.41, 3),
			...equalCells(294.29, 335.47, 3),
			...equalCells(350.35, 392.59, 3),
			...equalCells(407.47, 476.38, 5),
		],
		171.86
	)
	drawCharactersInCells(page, font, data.rdoCode, equalCells(547.18, 591.22, 3), 171.86)

	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 22.8, right: 591.7, columns: 40, fieldBottom: 204.38 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 22.8, right: 591.7, columns: 40, fieldBottom: 236.1 },
			{ left: 22.8, right: 462.94, columns: 31, fieldBottom: 256.58 },
		],
		{ size: 7 }
	)
	drawCharactersInCells(page, font, data.zipCode, equalCells(531.82, 591.22, 4), 256.58)

	drawCheck(page, font, data.category === "private", 177.48, 190.92, 270.24)
	drawCheck(page, font, data.category === "government", 240.48, 253.8, 270.6)
	drawCheck(page, font, data.topWithholdingAgent === "yes", 492.96, 506.4, 270.24)
	drawCheck(page, font, data.topWithholdingAgent === "no", 542.76, 556.2, 270.36)

	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		[{ left: 22.8, right: 182.66, columns: 11, fieldBottom: 307.37 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 182.66, right: 591.7, columns: 29, fieldBottom: 307.37 }],
		{ size: 7 }
	)

	drawCheck(page, font, data.releasedRefunds === "yes", 210.41, 224.21, 326.93, 6)
	drawCheck(page, font, data.releasedRefunds === "no", 265.85, 279.65, 326.93, 6)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.refundDate),
		equalCells(476.86, 591.22, 8),
		326.93
	)

	coverMarker(page, 327.41, 347.45, 350.35, 14.52)
	drawPdfAmountCells(
		page,
		font,
		data.overRemittanceAmount,
		{
			wholeLeft: 182.66,
			separatorLeft: 350.35,
			decimalLeft: 365.35,
			right: 392.59,
			wholeColumns: 12,
			fieldBottom: 347.45,
		},
		{ size: 7 }
	)
	drawCharactersInCells(page, font, data.firstCreditingMonth, equalCells(561.94, 591.22, 2), 347.45)

	for (const [index, row] of data.monthlyRemittances.entries()) {
		const fieldBottom = SUMMARY_ROW_BOTTOMS[index]!
		drawPlacedText(page, font, dateText(row.dateOfRemittance), {
			x: 97.7,
			width: 127.1,
			fieldBottom,
			size: 6.5,
			align: "center",
		})
		drawPlacedText(page, font, row.bankAgency, {
			x: 225.29,
			width: 125.54,
			fieldBottom,
			size: 6.5,
		})
		drawPlacedText(page, font, row.referenceNumber, {
			x: 351.31,
			width: 123.5,
			fieldBottom,
			size: 6.5,
		})
		drawAmount(page, font, row.taxesWithheld, 475.3, 116.4, fieldBottom, 6.5)
	}

	drawAmount(page, font, calculateTotalTaxesWithheld(data), 475.3, 116.4, 562.51, 7)

	for (const [index, row] of data.monthlyRemittances.entries()) {
		const fieldBottom = CONTINUATION_ROW_BOTTOMS[index]!
		drawAmount(page, font, row.adjustment, 97.7, 164.42, fieldBottom, 6.5)
		drawAmount(page, font, row.penalties, 262.61, 164.42, fieldBottom, 6.5)
		drawAmount(page, font, calculateMonthlyAmountRemitted(row), 427.51, 163.94, fieldBottom, 6.5)
	}

	drawAmount(page, font, calculateTotalAdjustment(data), 97.7, 164.42, 766.66, 7)
	drawAmount(page, font, calculateTotalPenalties(data), 262.61, 164.42, 766.66, 7)
	drawAmount(page, font, calculateTotalAmountRemitted(data), 427.51, 163.94, 766.66, 7)

	drawPlacedText(page, font, data.individualSignatoryName, {
		x: 23.28,
		width: 285.89,
		fieldBottom: 832.5,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.individualTitle, data.individualTin), {
		x: 23.28,
		width: 285.89,
		fieldBottom: 846,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.nonIndividualSignatoryName, {
		x: 309.65,
		width: 282.29,
		fieldBottom: 832.5,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.nonIndividualTitle, data.nonIndividualTin), {
		x: 309.65,
		width: 282.29,
		fieldBottom: 846,
		size: 5.5,
		align: "center",
	})

	drawPlacedText(page, font, data.taxAgentAccreditationNo, {
		x: 137.66,
		width: 141.38,
		fieldBottom: 891.84,
		size: 6,
	})
	drawPlacedText(page, font, dateText(data.accreditationDateOfIssue), {
		x: 350.83,
		width: 84.96,
		fieldBottom: 891.84,
		size: 6,
		align: "center",
	})
	drawPlacedText(page, font, dateText(data.accreditationDateOfExpiry), {
		x: 507.7,
		width: 84.24,
		fieldBottom: 891.84,
		size: 6,
		align: "center",
	})
}

export async function buildFilledBir1604C(
	data: Bir1604CFormData,
	cachedTemplateBytes?: ArrayBuffer
) {
	assertValidBirAmounts(data, false)
	assertPdfScheduleFits(data.monthlyRemittances.length, 12)

	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_1604_C_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 1604-C template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}
	const pdf = await PDFDocument.load(templateBytes)
	const [page] = pdf.getPages()
	if (!page) throw new Error("The BIR Form 1604-C template must have one page.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPage(page, font, data)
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
