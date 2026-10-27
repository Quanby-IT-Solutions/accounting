import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateAggregatePayable,
	calculatePartyTax,
	calculateScheduleTotals,
	type Bir1700FormData,
	type ComputedPartyTax,
} from "./1700-model"
import { drawPdfCharacterRows, drawPdfWholeAmountCells, pdfTinDigits } from "./pdf-character-cells"

export const BIR_1700_TEMPLATE_URL = "/bir-forms/1700-Jan-2018-ENCS-v6.pdf"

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

// Remove only preprinted value glyphs, preserving the template cell dividers.
function clearPrintedTinValues(pdf: PDFDocument) {
	const glyphBounds: readonly (readonly (readonly [number, number, number, number])[])[] = [
		[
			[529.18, 532.25, 110.19, 121.23],
			[543.22, 546.29, 110.19, 121.23],
			[556.18, 562.32, 110.19, 121.23],
			[570.94, 577.08, 110.19, 121.23],
			[585.7, 591.84, 110.19, 121.23],
			[216.53, 222.93, 153.57, 167.61],
			[231.65, 238.05, 153.57, 167.61],
			[245.93, 252.33, 153.57, 167.61],
			[260.33, 266.73, 153.57, 167.61],
			[274.61, 281.01, 153.57, 167.61],
			[216.53, 222.93, 377.64, 391.68],
			[231.65, 238.05, 377.64, 391.68],
			[245.93, 252.33, 377.64, 391.68],
			[260.33, 266.73, 377.64, 391.68],
			[274.61, 281.01, 377.64, 391.68],
		],
		[
			[139.82, 146.22, 101.61, 115.65],
			[154.58, 160.98, 101.61, 115.65],
			[169.22, 175.62, 101.61, 115.65],
			[183.98, 190.38, 101.61, 115.65],
			[198.65, 205.05, 101.61, 115.65],
		],
	]
	for (const [index, bounds] of glyphBounds.entries()) {
		const page = pdf.getPage(index)
		for (const [left, right, top, bottom] of bounds) {
			page.drawRectangle({
				x: left - 0.3,
				y: page.getHeight() - bottom,
				width: right - left + 0.6,
				height: bottom - top,
				color: rgb(1, 1, 1),
			})
		}
	}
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
	let fitted = text
	while (fitted.length > 1 && font.widthOfTextAtSize(`${fitted}...`, size) > width - 5) {
		fitted = fitted.slice(0, -1)
	}
	return { text: `${fitted}...`, size }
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
	size = 7
) {
	const normalized = value.replace(/\D/g, "").slice(0, cells.length)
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

function drawTin(
	page: PDFPage,
	font: PDFFont,
	value: string,
	fieldBottom: number,
	cellGroups: readonly [number, number][]
) {
	const digits = pdfTinDigits(value)
	const cells = [
		...cellGroups.flatMap(([left, right]) => equalCells(left, right, 3)),
		...equalCells(211.49, 284.21, 5),
	]
	drawCharactersInCells(page, font, digits, cells, fieldBottom)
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

function drawCenteredCheck(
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
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
}

function drawAmount(
	page: PDFPage,
	font: PDFFont,
	value: number,
	x: number,
	width: number,
	fieldBottom: number,
	size = 6.5
) {
	drawPdfWholeAmountCells(
		page,
		font,
		value,
		{
			left: x,
			right: x + width,
			columns: Math.max(1, Math.round(width / 13.55)),
			fieldBottom,
		},
		{ size, bottomGap: FIELD_BOTTOM_GAP }
	)
}

function drawPageOnePartyAmounts(
	page: PDFPage,
	font: PDFFont,
	computed: ComputedPartyTax,
	x: number,
	width: number
) {
	const values = [
		computed.selectedTaxDue,
		computed.totalTaxCredits,
		computed.netTaxPayable,
		computed.secondInstallment,
		computed.amountTaxPayable,
		computed.surcharge,
		computed.interest,
		computed.compromise,
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const fieldBottoms = [
		501.91, 518.95, 536.11, 554.95, 572.11, 589.15, 606.31, 623.36, 640.54, 657.58,
	]
	for (const [index, value] of values.entries()) {
		drawAmount(page, font, value, x, width, fieldBottoms[index]!)
	}
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1700FormData) {
	drawCharactersInCells(page, font, data.year, equalCells(112.46, 196.13, 4), 123.98)
	drawPdfCharacterRows(
		page,
		font,
		data.atc,
		[{ left: 523.78, right: 595.8, columns: 5, fieldBottom: 123.98 }],
		{ size: 7 }
	)
	drawCheck(page, font, data.amendedReturn === "yes", 298.68, 311.4, 120.48)
	drawCheck(page, font, data.amendedReturn === "no", 343.92, 356.64, 120.48)

	drawTin(page, font, data.taxpayerTin, 168.62, [
		[41.16, 83.18],
		[97.94, 140.06],
		[154.58, 196.84],
	])
	drawCharactersInCells(page, font, data.taxpayerRdoCode, equalCells(327.41, 370.27, 3), 168.62)
	drawCheck(page, font, data.taxpayerType === "employee", 432.48, 445.44, 162.6)
	drawCheck(page, font, data.taxpayerType === "nranetb", 522.84, 535.8, 162.6)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerName,
		[{ left: 13.58, right: 596.38, columns: 40, fieldBottom: 198.98 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 13.58, right: 596.38, columns: 40, fieldBottom: 226.3 },
			{ left: 13.58, right: 474.85, columns: 32, fieldBottom: 243.5 },
		],
		{ size: 7 }
	)
	drawCharactersInCells(page, font, data.zipCode, equalCells(535.78, 595.8, 4), 243.5)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.dateOfBirth).replace(/\D/g, ""),
		[{ left: 13.58, right: 125.57, columns: 8, fieldBottom: 271.49 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 125.57, right: 596.38, columns: 32, fieldBottom: 271.49 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerCitizenship,
		[{ left: 13.58, right: 239.2, columns: 16, fieldBottom: 299.93 }],
		{ size: 7 }
	)
	drawCheck(page, font, data.taxpayerClaimsForeignTaxCredits === "yes", 267.65, 280.61, 296.81)
	drawCheck(page, font, data.taxpayerClaimsForeignTaxCredits === "no", 311.69, 324.65, 296.81)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerForeignTaxNumber,
		[{ left: 354.46, right: 596.38, columns: 16, fieldBottom: 299.93 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.taxpayerContactNumber, 13),
		[{ left: 13.58, right: 199.25, columns: 13, fieldBottom: 332.81 }],
		{ size: 7 }
	)
	drawCenteredCheck(page, font, data.civilStatus === "single", [242.09, 313.49, 256.13, 326.69])
	drawCenteredCheck(page, font, data.civilStatus === "married", [328.75, 313.49, 342.67, 326.69])
	drawCenteredCheck(
		page,
		font,
		data.civilStatus === "legally-separated",
		[417.07, 313.49, 431.83, 326.69]
	)
	drawCenteredCheck(page, font, data.civilStatus === "widowed", [522.94, 313.49, 539.02, 326.69])
	drawCenteredCheck(page, font, data.spouseHasIncome === "yes", [196.73, 332.81, 210.41, 345.41])
	drawCenteredCheck(page, font, data.spouseHasIncome === "no", [268.13, 332.81, 281.93, 345.41])
	drawCenteredCheck(page, font, data.filingStatus === "joint", [429.91, 332.81, 444.67, 345.41])
	drawCenteredCheck(page, font, data.filingStatus === "separate", [503.38, 332.81, 519.46, 345.41])

	drawTin(page, font, data.spouseTin, 392.81, [
		[41.16, 83.18],
		[97.94, 140.06],
		[154.58, 196.84],
	])
	drawCharactersInCells(page, font, data.spouseRdoCode, equalCells(327.41, 370.27, 3), 392.81)
	drawCheck(page, font, data.spouseType === "employee", 432.48, 445.44, 386.64)
	drawCheck(page, font, data.spouseType === "nranetb", 525, 537.96, 384.6)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseName,
		[{ left: 13.58, right: 596.38, columns: 40, fieldBottom: 423.53 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.spouseContactNumber, 11),
		[{ left: 98.54, right: 256.61, columns: 11, fieldBottom: 440.69 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseCitizenship,
		[{ left: 328.27, right: 595.8, columns: 18, fieldBottom: 440.69 }],
		{ size: 7 }
	)
	drawCheck(page, font, data.spouseClaimsForeignTaxCredits === "yes", 157.8, 170.76, 454.32)
	drawCheck(page, font, data.spouseClaimsForeignTaxCredits === "no", 198.84, 211.8, 454.32)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseForeignTaxNumber,
		[{ left: 343.63, right: 596.4, columns: 17, fieldBottom: 462.07 }],
		{ size: 7 }
	)

	const taxpayer = calculatePartyTax(data, "taxpayer")
	const spouse = calculatePartyTax(data, "spouse")
	drawPageOnePartyAmounts(page, font, taxpayer, 382.27, 108.51)
	drawPageOnePartyAmounts(page, font, spouse, 490.78, 105.5)
	drawAmount(page, font, calculateAggregatePayable(data), 437.47, 158.81, 675.82, 7)

	drawPlacedText(page, font, data.signatoryName, {
		x: 14.28,
		width: 466.9,
		fieldBottom: 732.34,
		size: 7,
		align: "center",
	})
	drawCharactersInCells(page, font, data.numberOfAttachments, equalCells(571.06, 596.28, 2), 726.7)

	for (const [index, row] of data.paymentRows.slice(0, 3).entries()) {
		const fieldBottom = [785.5, 803.74, 822][index]!
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 112.82, right: 198.77, columns: 6, fieldBottom }],
			{ size: 6 }
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 199.25, right: 356.95, columns: 11, fieldBottom }],
			{ size: 6 }
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 357.43, right: 477.34, columns: 8, fieldBottom }],
			{ size: 6 }
		)
		drawAmount(page, font, Number(row.amount), 477.82, 118.46, fieldBottom, 6)
	}
	const otherPayment = data.paymentRows[3]!
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentParticulars,
		[{ left: 14.28, right: 198.77, columns: 13, fieldBottom: 850.08 }],
		{ size: 6 }
	)
	drawPdfCharacterRows(
		page,
		font,
		otherPayment.number,
		[{ left: 199.25, right: 356.95, columns: 11, fieldBottom: 850.08 }],
		{ size: 6 }
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(otherPayment.date).replace(/\D/g, ""),
		[{ left: 357.43, right: 477.34, columns: 8, fieldBottom: 850.08 }],
		{ size: 6 }
	)
	drawAmount(page, font, Number(otherPayment.amount), 477.82, 118.46, 850.08, 6)
	drawPlacedText(page, font, data.machineValidationDetails, {
		x: 14.28,
		width: 400,
		fieldBottom: 901.32,
		size: 5.75,
		align: "center",
	})
	drawPlacedText(page, font, data.receivingOfficeDetails, {
		x: 414.28,
		width: 182,
		fieldBottom: 901.32,
		size: 5.5,
		align: "center",
	})
}

function drawPageTwoPartyAmounts(
	page: PDFPage,
	font: PDFFont,
	computed: ComputedPartyTax,
	x: number,
	width: number
) {
	const values = [
		computed.grossRegular,
		computed.nonTaxableRegular,
		computed.taxableRegular,
		computed.otherTaxableRegular,
		computed.totalTaxableRegular,
		computed.taxDueRegular,
		computed.grossFlat,
		computed.nonTaxableFlat,
		computed.taxableFlat,
		computed.otherTaxableFlat,
		computed.totalTaxableFlat,
		computed.taxDueFlat,
		computed.taxWithheld,
		computed.taxPaidPreviously,
		computed.foreignTaxCredits,
		computed.otherTaxCredits,
		computed.totalTaxCredits,
		computed.netTaxPayable,
	]
	const fieldBottoms = [
		169.94, 184.7, 202.94, 221.18, 239.42, 257.79, 286.25, 304.49, 322.73, 340.97, 359.33, 378.05,
		407.33, 425.57, 443.81, 462.19, 481.39, 500.11,
	]
	for (const [index, value] of values.entries()) {
		drawAmount(page, font, value, x, width, fieldBottoms[index]!)
	}
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1700FormData) {
	drawCharactersInCells(
		page,
		font,
		pdfTinDigits(data.taxpayerTin),
		equalCells(13.44, 210.77, 14),
		116.3
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerLastName,
		[{ left: 211.01, right: 596.76, columns: 26, fieldBottom: 116.3 }],
		{ size: 7 }
	)

	const taxpayer = calculatePartyTax(data, "taxpayer")
	const spouse = calculatePartyTax(data, "spouse")
	drawPageTwoPartyAmounts(page, font, taxpayer, 355.27, 121.23)
	drawPageTwoPartyAmounts(page, font, spouse, 476.5, 119.78)

	drawPlacedText(page, font, data.otherTaxableRegularDescription, {
		x: 252.17,
		width: 96.26,
		fieldBottom: 216.98,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.nonTaxableFlatDescription, {
		x: 219.65,
		width: 128.66,
		fieldBottom: 300.29,
		size: 5,
		align: "center",
	})
	drawPlacedText(page, font, data.otherTaxableFlatDescription, {
		x: 171.74,
		width: 175.37,
		fieldBottom: 336.77,
		size: 5.25,
		align: "center",
	})
	drawPlacedText(page, font, data.otherTaxCreditsDescription, {
		x: 174.74,
		width: 173.45,
		fieldBottom: 457.87,
		size: 5.25,
		align: "center",
	})

	const nameBottoms = [571.51, 607.99, 644.5, 680.98]
	const tinBottoms = [589.75, 626.23, 662.74, 700.3]
	const taxpayerBoxBottoms = [572.04, 608.04, 645, 682.08]
	const spouseBoxBottoms = [582.6, 618.48, 655.56, 692.64]
	for (const [index, employer] of data.employers.entries()) {
		drawCheck(
			page,
			font,
			employer.owner === "taxpayer",
			index === 2 ? 27.96 : 28.2,
			index === 2 ? 39.24 : 39.48,
			taxpayerBoxBottoms[index]!,
			7
		)
		drawCheck(
			page,
			font,
			employer.owner === "spouse",
			index === 2 ? 27.96 : 28.2,
			index === 2 ? 39.24 : 39.48,
			spouseBoxBottoms[index]!,
			7
		)
		drawPdfCharacterRows(
			page,
			font,
			employer.name,
			[{ left: 84.98, right: 384.79, columns: 21, fieldBottom: nameBottoms[index]! }],
			{ size: 6 }
		)
		drawPdfCharacterRows(
			page,
			font,
			employer.tin,
			[{ left: 384.79, right: 596.4, columns: 14, fieldBottom: tinBottoms[index]! }],
			{ size: 6 }
		)
		const rowBottom = [741.46, 759.7, 777.94, 796.18][index]!
		drawAmount(page, font, Number(employer.compensationRegular), 255.41, 114.98, rowBottom, 6)
		drawAmount(page, font, Number(employer.compensationFlat), 370.39, 120.87, rowBottom, 6)
		drawAmount(page, font, Number(employer.taxWithheld), 491.26, 105.02, rowBottom, 6)
	}

	const taxpayerSchedule = calculateScheduleTotals(data, "taxpayer")
	const spouseSchedule = calculateScheduleTotals(data, "spouse")
	for (const [totals, fieldBottom] of [
		[taxpayerSchedule, 815.64],
		[spouseSchedule, 835.08],
	] as const) {
		drawAmount(page, font, totals.grossRegular, 254.93, 114.98, fieldBottom, 6)
		drawAmount(page, font, totals.grossFlat, 369.91, 120.86, fieldBottom, 6)
		drawAmount(page, font, totals.taxWithheld, 490.77, 105.51, fieldBottom, 6)
	}
}

export async function buildFilledBir1700(data: Bir1700FormData, cachedTemplateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, true)
	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_1700_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 1700 template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}
	const pdf = await PDFDocument.load(templateBytes)
	clearPrintedTinValues(pdf)
	const [pageOne, pageTwo] = pdf.getPages()
	if (!pageOne || !pageTwo) throw new Error("The BIR Form 1700 template must have two pages.")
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
