import type { PDFFont, PDFPage } from "pdf-lib"

import { assertFqReady } from "@repo/contracts/bir-1601fq"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateRegularTaxes,
	calculateTaxDue,
	calculateTotalAmountDue,
	calculateTotalPenalties,
	calculateTotalRemittances,
	calculateTotalTaxes,
	calculateTreatyRowTax,
	calculateTreatyTaxes,
	formatMoney,
	type Bir1601FQFormData,
} from "./1601-fq-model"
import {
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	drawPdfDecimalAmountCells,
	drawPdfWrappedText,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_1601_FQ_TEMPLATE_URL = "/bir-forms/1601-FQ-2020-final.pdf"

const PDF_PAGE_HEIGHT = 936
const FIELD_BOTTOM_GAP = 2.5

type TextPlacement = {
	x: number
	width: number
	fieldBottom: number
	bottomGap?: number
	size?: number
	align?: "left" | "right" | "center"
}

type CharacterCell = readonly [left: number, right: number]

function equalCells(left: number, right: number, count: number): CharacterCell[] {
	const width = (right - left) / count
	return Array.from({ length: count }, (_, index) => [
		left + width * index,
		left + width * (index + 1),
	])
}

const TEXT_PLACEMENTS = {
	sheetsAttached: { x: 522.58, width: 71.06, fieldBottom: 133.46, align: "center" },
	withholdingAgentName: { x: 18.36, width: 575.28, fieldBottom: 195.14, size: 8 },
	registeredAddress: { x: 18.36, width: 575.28, fieldBottom: 223.7, size: 7 },
	contactNumber: { x: 103.7, width: 172.35, fieldBottom: 259.7, size: 7 },
	emailAddress: { x: 103.7, width: 489.94, fieldBottom: 277.97, size: 7 },
	taxReliefSpecification: {
		x: 347.47,
		width: 246.17,
		fieldBottom: 296.81,
		size: 7,
		bottomGap: 8.25,
	},
	individualSignatoryName: {
		x: 20,
		width: 282,
		fieldBottom: 707,
		size: 7,
		align: "center",
	},
	individualTitleAndTin: {
		x: 20,
		width: 282,
		fieldBottom: 717,
		size: 6,
		align: "center",
	},
	nonIndividualSignatoryName: {
		x: 307,
		width: 284,
		fieldBottom: 707,
		size: 7,
		align: "center",
	},
	nonIndividualTitleAndTin: {
		x: 307,
		width: 284,
		fieldBottom: 717,
		size: 6,
		align: "center",
	},
	taxAgentAccreditationNo: { x: 133.1, width: 142.7, fieldBottom: 760.06, size: 6.5 },
	cashBankAgency: { x: 119.78, width: 70.2, fieldBottom: 802.06, size: 6.5 },
	cashNumber: { x: 191.42, width: 84.38, fieldBottom: 802.06, size: 6.5 },
	cashAmount: { x: 391.99, width: 201.77, fieldBottom: 802.06, size: 7, align: "right" },
	checkBankAgency: { x: 119.78, width: 70.2, fieldBottom: 820.32, size: 6.5 },
	checkNumber: { x: 191.42, width: 84.38, fieldBottom: 820.32, size: 6.5 },
	checkAmount: { x: 391.99, width: 201.77, fieldBottom: 820.32, size: 7, align: "right" },
	taxDebitMemoNumber: { x: 191.42, width: 84.38, fieldBottom: 838.56, size: 6.5 },
	taxDebitMemoAmount: {
		x: 391.99,
		width: 201.77,
		fieldBottom: 838.56,
		size: 7,
		align: "right",
	},
	othersParticulars: { x: 18.36, width: 99.98, fieldBottom: 867.24, size: 6.5 },
	othersBankAgency: { x: 119.78, width: 70.2, fieldBottom: 867.24, size: 6.5 },
	othersNumber: { x: 191.42, width: 84.38, fieldBottom: 867.24, size: 6.5 },
	othersAmount: { x: 391.99, width: 201.77, fieldBottom: 867.24, size: 7, align: "right" },
} as const satisfies Record<string, TextPlacement>

const SEGMENTED_CELLS = {
	year: equalCells(32.28, 89.9, 4),
	tin: [
		...equalCells(233.09, 275.57, 3),
		...equalCells(290.45, 332.95, 3),
		...equalCells(347.95, 390.43, 3),
		...equalCells(405.43, 476.62, 5),
	],
	rdoCode: equalCells(549.34, 593.64, 3),
	zipCode: equalCells(534.1, 593.64, 4),
	accreditationDateOfIssue: equalCells(353.23, 428.47, 10),
	accreditationDateOfExpiry: equalCells(511.78, 588.94, 10),
	paymentDate: equalCells(276.29, 390.55, 8),
	pageTwoTin: [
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
} as const satisfies Record<string, readonly CharacterCell[]>

const CHECK_PLACEMENTS = {
	quarter1: [117.6, 119.52, 131.04, 131.04],
	quarter2: [161.64, 119.88, 175.08, 131.4],
	quarter3: [204.6, 120, 218.04, 131.4],
	quarter4: [248.64, 119.52, 262.08, 131.04],
	amendedYes: [305.64, 119.88, 319.08, 131.4],
	amendedNo: [349.56, 119.76, 363, 131.28],
	taxesYes: [406.56, 119.52, 420, 131.04],
	taxesNo: [449.64, 119.64, 462.96, 131.16],
	categoryPrivate: [447.48, 245.76, 460.8, 257.28],
	categoryGovernment: [519.6, 245.76, 533.04, 257.28],
	treatyYes: [175.2, 283.68, 188.64, 295.08],
	treatyNo: [218.4, 283.56, 231.84, 295.08],
} as const

const REGULAR_ROW_BOTTOMS = [340.25, 358.49, 376.73, 394.97, 413.21, 431.45] as const
const TOTAL_ROW_BOTTOMS = {
	regular: 449.71,
	treaty: 468.07,
	totalTaxes: 486.31,
	firstRemittance: 504.55,
	secondRemittance: 522.79,
	previousRemittance: 541.03,
	totalRemittances: 559.27,
	taxDue: 577.51,
	surcharge: 595.75,
	interest: 613.99,
	compromise: 632.26,
	totalPenalties: 650.5,
	totalAmountDue: 668.74,
} as const
const SCHEDULE_ROW_BOTTOMS = [209.18, 222.62, 236.06, 249.5, 262.94] as const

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
		const characterWidth = font.widthOfTextAtSize(character, size)
		page.drawText(character, {
			x: left + (right - left - characterWidth) / 2,
			y,
			font,
			size,
		})
	}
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

function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function formatAmount(value: string) {
	const amount = Number(value.replaceAll(",", ""))
	return value.trim() && Number.isFinite(amount) ? formatMoney(amount) : ""
}

function drawAmount(page: PDFPage, font: PDFFont, value: string | number, fieldBottom: number) {
	drawPdfDecimalAmountCells(
		page,
		font,
		typeof value === "number" ? formatMoney(value) : formatAmount(value),
		{ left: 391.03, right: 593.64, columns: 14, fieldBottom },
		{ size: 7 }
	)
}

function drawMachineValidationDetails(page: PDFPage, font: PDFFont, value: string) {
	drawPdfWrappedText(page, font, value, {
		x: 20,
		y: 46,
		width: 365,
		size: 6.5,
		lineHeight: 8,
		maxLines: 4,
	})
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1601FQFormData) {
	const plainText = {
		taxReliefSpecification: data.taxReliefSpecification,
		individualSignatoryName: data.individualSignatoryName,
		individualTitleAndTin: pdfSignatoryDetails(data.individualTitle, data.individualTin),
		nonIndividualSignatoryName: data.nonIndividualSignatoryName,
		nonIndividualTitleAndTin: pdfSignatoryDetails(data.nonIndividualTitle, data.nonIndividualTin),
		taxAgentAccreditationNo: data.taxAgentAccreditationNo,
	} as const
	for (const [key, value] of Object.entries(plainText)) {
		drawPlacedText(page, font, value, TEXT_PLACEMENTS[key as keyof typeof TEXT_PLACEMENTS])
	}

	const paymentText = [
		[data.cashBankAgency, TEXT_PLACEMENTS.cashBankAgency, 5],
		[data.cashNumber, TEXT_PLACEMENTS.cashNumber, 6],
		[data.checkBankAgency, TEXT_PLACEMENTS.checkBankAgency, 5],
		[data.checkNumber, TEXT_PLACEMENTS.checkNumber, 6],
		// Row 35's bank/agency area is shaded in the official template.
		[data.taxDebitMemoNumber, TEXT_PLACEMENTS.taxDebitMemoNumber, 6],
		[data.othersParticulars, TEXT_PLACEMENTS.othersParticulars, 7],
		[data.othersBankAgency, TEXT_PLACEMENTS.othersBankAgency, 5],
		[data.othersNumber, TEXT_PLACEMENTS.othersNumber, 6],
	] as const
	for (const [value, placement, columns] of paymentText) {
		drawPdfCharacterRows(
			page,
			font,
			value,
			[
				{
					left: placement.x,
					right: placement.x + placement.width,
					columns,
					fieldBottom: placement.fieldBottom,
				},
			],
			{ size: 7, overflow: "fit" }
		)
	}

	const checks = {
		quarter1: data.quarter === "1",
		quarter2: data.quarter === "2",
		quarter3: data.quarter === "3",
		quarter4: data.quarter === "4",
		amendedYes: data.amendedReturn === "yes",
		amendedNo: data.amendedReturn === "no",
		taxesYes: data.taxesWithheld === "yes",
		taxesNo: data.taxesWithheld === "no",
		categoryPrivate: data.category === "private",
		categoryGovernment: data.category === "government",
		treatyYes: data.taxTreatyPayees === "yes",
		treatyNo: data.taxTreatyPayees === "no",
	} as const
	for (const [key, checked] of Object.entries(checks)) {
		const bounds = CHECK_PLACEMENTS[key as keyof typeof CHECK_PLACEMENTS]
		drawCheck(page, font, checked, bounds)
	}

	drawCharactersInCells(
		page,
		font,
		data.sheetsAttached.trim() ? data.sheetsAttached.padStart(2, "0") : "",
		equalCells(522.58, 550.9, 2),
		133.46
	)
	drawCharactersInCells(page, font, data.year, SEGMENTED_CELLS.year, 133.46)
	drawCharactersInCells(page, font, pdfTinDigits(data.tin), SEGMENTED_CELLS.tin, 165.98)
	drawCharactersInCells(page, font, data.rdoCode, SEGMENTED_CELLS.rdoCode, 165.98)
	drawCharactersInCells(page, font, data.zipCode, SEGMENTED_CELLS.zipCode, 241.94)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 17.78, right: 594.34, columns: 40, fieldBottom: 195.14 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 17.78, right: 594.34, columns: 40, fieldBottom: 223.7 },
			{ left: 17.78, right: 462.64, columns: 31, fieldBottom: 241.94 },
		],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		[{ left: 103.94, right: 275.84, columns: 12, fieldBottom: 259.7 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 103.94, right: 594.34, columns: 34, fieldBottom: 277.97 }],
		{ size: 7 }
	)
	drawCharactersInCells(
		page,
		font,
		dateText(data.accreditationDateOfIssue),
		SEGMENTED_CELLS.accreditationDateOfIssue,
		760.06,
		false
	)
	drawCharactersInCells(
		page,
		font,
		dateText(data.accreditationDateOfExpiry),
		SEGMENTED_CELLS.accreditationDateOfExpiry,
		760.06,
		false
	)

	for (const [index, row] of data.regularTaxRows.entries()) {
		const fieldBottom = REGULAR_ROW_BOTTOMS[index]
		if (fieldBottom === undefined) continue
		drawPdfCharacterRows(
			page,
			font,
			row.atc,
			[{ left: 32.52, right: 104.06, columns: 5, fieldBottom }],
			{ size: 7 }
		)
		drawPdfDecimalAmountCells(
			page,
			font,
			formatAmount(row.taxBase),
			{ left: 104.54, right: 318.76, columns: 15, fieldBottom },
			{ size: 7 }
		)
		drawPlacedText(page, font, row.taxRate, {
			x: 347.95,
			width: 28.68,
			fieldBottom,
			bottomGap: 8.25,
			size: 7,
			align: "right",
		})
		drawAmount(page, font, row.taxWithheld, fieldBottom)
	}

	drawAmount(page, font, calculateRegularTaxes(data), TOTAL_ROW_BOTTOMS.regular)
	drawAmount(page, font, calculateTreatyTaxes(data), TOTAL_ROW_BOTTOMS.treaty)
	drawAmount(page, font, calculateTotalTaxes(data), TOTAL_ROW_BOTTOMS.totalTaxes)
	drawAmount(page, font, data.firstMonthRemittance, TOTAL_ROW_BOTTOMS.firstRemittance)
	drawAmount(page, font, data.secondMonthRemittance, TOTAL_ROW_BOTTOMS.secondRemittance)
	drawAmount(page, font, data.previouslyFiledRemittance, TOTAL_ROW_BOTTOMS.previousRemittance)
	drawAmount(page, font, calculateTotalRemittances(data), TOTAL_ROW_BOTTOMS.totalRemittances)
	drawAmount(page, font, calculateTaxDue(data), TOTAL_ROW_BOTTOMS.taxDue)
	drawAmount(page, font, data.surcharge, TOTAL_ROW_BOTTOMS.surcharge)
	drawAmount(page, font, data.interest, TOTAL_ROW_BOTTOMS.interest)
	drawAmount(page, font, data.compromise, TOTAL_ROW_BOTTOMS.compromise)
	drawAmount(page, font, calculateTotalPenalties(data), TOTAL_ROW_BOTTOMS.totalPenalties)
	drawAmount(page, font, calculateTotalAmountDue(data), TOTAL_ROW_BOTTOMS.totalAmountDue)

	for (const [value, placement] of [
		[data.cashAmount, TEXT_PLACEMENTS.cashAmount],
		[data.checkAmount, TEXT_PLACEMENTS.checkAmount],
		[data.taxDebitMemoAmount, TEXT_PLACEMENTS.taxDebitMemoAmount],
		[data.othersAmount, TEXT_PLACEMENTS.othersAmount],
	] as const) {
		drawPdfDecimalAmountCells(
			page,
			font,
			formatAmount(value),
			{
				left: placement.x,
				right: placement.x + placement.width,
				columns: 14,
				fieldBottom: placement.fieldBottom,
			},
			{ size: placement.size }
		)
	}
	for (const [date, bottom] of [
		[data.cashDate, 802.06],
		[data.checkDate, 820.32],
		[data.taxDebitMemoDate, 838.56],
		[data.othersDate, 867.24],
	] as const) {
		drawCharactersInCells(page, font, dateDigits(date), SEGMENTED_CELLS.paymentDate, bottom)
	}
	drawMachineValidationDetails(page, font, data.machineValidationDetails)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1601FQFormData) {
	drawCharactersInCells(page, font, pdfTinDigits(data.tin), SEGMENTED_CELLS.pageTwoTin, 135.26)
	drawPdfCharacterRows(
		page,
		font,
		data.individualSignatoryName && !data.nonIndividualSignatoryName
			? data.pageTwoLastName || data.withholdingAgentName
			: data.withholdingAgentName,
		[{ left: 218.93, right: 593.76, columns: 26, fieldBottom: 135.26 }],
		{ size: 6.5, overflow: "fit" }
	)

	for (const [index, row] of data.treatyScheduleRows.entries()) {
		const fieldBottom = SCHEDULE_ROW_BOTTOMS[index]
		if (fieldBottom === undefined) continue
		const placements = [
			[row.treatyCodeCountry, 36.24, 99.62, 6],
			[row.atc, 136.34, 42.48, 6.5],
			[row.natureOfIncome, 179.3, 141.62, 5.5],
			[formatAmount(row.incomePayment), 321.41, 113.3, 6.5],
			[row.taxRate, 435.19, 42.27, 6.5],
			[formatMoney(calculateTreatyRowTax(row)), 477.94, 115.82, 6.5],
		] as const
		for (const [value, x, width, size] of placements) {
			drawPlacedText(page, font, value, {
				x,
				width,
				fieldBottom,
				size,
				align: x >= 321.41 ? "right" : x === 136.34 ? "center" : "left",
			})
		}
	}

	drawPlacedText(page, font, formatMoney(calculateTreatyTaxes(data)), {
		x: 477.94,
		width: 115.82,
		fieldBottom: 276.53,
		size: 7,
		align: "right",
	})
}

export async function buildFilledBir1601FQ(
	data: Bir1601FQFormData,
	cachedTemplateBytes?: ArrayBuffer,
	options: { final?: boolean } = {}
) {
	if (options.final) assertFqReady(data as unknown as Record<string, unknown>)
	assertValidBirAmounts(data, false)
	assertPdfScheduleFits(data.regularTaxRows.length, 6)
	assertPdfScheduleFits(data.treatyScheduleRows.length, 5)

	const { PDFDocument, StandardFonts } = await import("pdf-lib")
	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_1601_FQ_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 1601-FQ template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}

	const pdf = await PDFDocument.load(templateBytes)
	const [pageOne, pageTwo] = pdf.getPages()
	if (!pageOne || !pageTwo) throw new Error("The BIR Form 1601-FQ template must have two pages.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPageOne(pageOne, font, data)
	drawPageTwo(pageTwo, font, data)
	if (!options.final)
		for (const page of pdf.getPages())
			page.drawText("DRAFT - FOR REVIEW", { x: 240, y: 10, size: 8, font })
	return pdf.save()
}

export function pdfBlobFromBytes(pdfBytes: Uint8Array) {
	const pdfBuffer = pdfBytes.buffer.slice(
		pdfBytes.byteOffset,
		pdfBytes.byteOffset + pdfBytes.byteLength
	) as ArrayBuffer
	return new Blob([pdfBuffer], { type: "application/pdf" })
}

export function pdfDataUrlFromBytes(pdfBytes: Uint8Array) {
	let binary = ""
	const chunkSize = 0x8000
	for (let index = 0; index < pdfBytes.length; index += chunkSize) {
		binary += String.fromCharCode(...pdfBytes.subarray(index, index + chunkSize))
	}
	return `data:application/pdf;base64,${window.btoa(binary)}`
}
