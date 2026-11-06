import type { PDFFont, PDFPage } from "pdf-lib"

import { assertFwtReady, fwtIssues } from "@repo/contracts/bir-0619f"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateAtcTotal,
	calculateNetRemittance,
	calculateTotalPenalties,
	calculateTotalRemittance,
	formatMoney,
	type Bir0619FFormData,
} from "./0619-f-model"
import {
	assertPdfTextFits,
	drawPdfAmountCells,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	drawPdfWrappedText,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_0619_F_TEMPLATE_URL = "/bir-forms/0619-F-Jan-2018-rev-final.pdf"

const PDF_PAGE_HEIGHT = 792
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

const TEXT_PLACEMENTS = {
	taxTypeCode: { x: 536.26, width: 56.66, fieldBottom: 127.46, size: 10, align: "center" },
	withholdingAgentName: { x: 18.36, width: 574.68, fieldBottom: 190.34, size: 9 },
	registeredAddress: { x: 18.36, width: 574.68, fieldBottom: 237.27, size: 8 },
	contactNumber: { x: 102.62, width: 173.07, fieldBottom: 254.93, size: 8 },
	emailAddress: { x: 18.36, width: 574.68, fieldBottom: 283.61, size: 8 },
	wmf10Amount: { x: 392.35, width: 200.69, fieldBottom: 328.85, align: "right" },
	wmf20Amount: { x: 392.35, width: 200.69, fieldBottom: 347.09, align: "right" },
	atcTotal: { x: 392.35, width: 200.69, fieldBottom: 365.33, align: "right" },
	previouslyRemittedAmount: {
		x: 392.35,
		width: 200.69,
		fieldBottom: 383.57,
		align: "right",
	},
	netRemittance: { x: 392.35, width: 200.69, fieldBottom: 401.81, align: "right" },
	surcharge: { x: 392.35, width: 200.69, fieldBottom: 430.99, align: "right" },
	interest: { x: 392.35, width: 200.69, fieldBottom: 449.23, align: "right" },
	compromise: { x: 392.35, width: 200.69, fieldBottom: 467.47, align: "right" },
	totalPenalties: { x: 392.35, width: 200.69, fieldBottom: 485.71, align: "right" },
	totalRemittance: {
		x: 392.35,
		width: 200.69,
		fieldBottom: 503.95,
		size: 9,
		align: "right",
	},
	individualSignatoryName: {
		x: 20,
		width: 296,
		fieldBottom: 545,
		size: 8,
		align: "center",
	},
	individualTitleAndTin: {
		x: 20,
		width: 296,
		fieldBottom: 556,
		size: 7,
		align: "center",
	},
	nonIndividualSignatoryName: {
		x: 323,
		width: 267,
		fieldBottom: 545,
		size: 8,
		align: "center",
	},
	nonIndividualTitleAndTin: {
		x: 323,
		width: 267,
		fieldBottom: 556,
		size: 7,
		align: "center",
	},
	taxAgentAccreditationNo: { x: 131.66, width: 145.35, fieldBottom: 604.9, size: 7 },
	cashBankAgency: { x: 117.62, width: 71.4, fieldBottom: 649.42, size: 7 },
	cashNumber: { x: 189.5, width: 86.3, fieldBottom: 649.42, size: 7 },
	cashAmount: { x: 392.35, width: 200.57, fieldBottom: 649.42, size: 8, align: "right" },
	checkBankAgency: { x: 117.62, width: 71.4, fieldBottom: 667.66, size: 7 },
	checkNumber: { x: 189.5, width: 86.3, fieldBottom: 667.66, size: 7 },
	checkAmount: { x: 392.35, width: 200.57, fieldBottom: 667.66, size: 8, align: "right" },
	taxDebitMemoNumber: { x: 189.5, width: 86.3, fieldBottom: 685.9, size: 7 },
	taxDebitMemoAmount: {
		x: 392.35,
		width: 200.69,
		fieldBottom: 685.9,
		size: 8,
		align: "right",
	},
	othersParticulars: { x: 18.36, width: 98.78, fieldBottom: 714.58, size: 7 },
	othersBankAgency: { x: 117.62, width: 71.4, fieldBottom: 714.58, size: 7 },
	othersNumber: { x: 189.5, width: 86.3, fieldBottom: 714.58, size: 7 },
	othersAmount: { x: 392.35, width: 200.57, fieldBottom: 714.58, size: 8, align: "right" },
} as const satisfies Record<string, TextPlacement>

function equalCells(left: number, right: number, count: number): CharacterCell[] {
	const width = (right - left) / count
	return Array.from({ length: count }, (_, index) => [
		left + width * index,
		left + width * (index + 1),
	])
}

const PAYMENT_DATE_CELLS = equalCells(276.29, 391.87, 8)

const SEGMENTED_CELLS = {
	monthOf: equalCells(46.32, 131.18, 6),
	dueDate: equalCells(174.86, 290.09, 8),
	tin: [
		...equalCells(218.33, 261.05, 3),
		...equalCells(276.29, 319.01, 3),
		...equalCells(334.27, 376.99, 3),
		...equalCells(392.35, 463.9, 5),
	],
	rdoCode: equalCells(536.38, 579.1, 3),
	zipCode: equalCells(536.38, 593.04, 4),
	accreditationDateOfIssue: equalCells(349.03, 436.15, 10),
	accreditationDateOfExpiry: equalCells(507.57, 593.04, 10),
	cashDate: PAYMENT_DATE_CELLS,
	checkDate: PAYMENT_DATE_CELLS,
	taxDebitMemoDate: PAYMENT_DATE_CELLS,
	othersDate: PAYMENT_DATE_CELLS,
} as const satisfies Record<string, readonly CharacterCell[]>

const AMOUNT_GRID = {
	wholeLeft: 392.35,
	separatorLeft: 550.66,
	decimalLeft: 564.58,
	right: 593.16,
	wholeColumns: 11,
} as const

const CHECK_PLACEMENTS = {
	amendedYes: [319.68, 112.44, 333.12, 123.96],
	amendedNo: [363.36, 113.04, 376.8, 124.44],
	taxesWithheldYes: [421.32, 113.16, 434.76, 124.68],
	taxesWithheldNo: [464.64, 113.16, 478.08, 124.68],
	categoryPrivate: [441.24, 240.84, 454.68, 252.36],
	categoryGovernment: [511.56, 240.72, 525.0, 252.24],
} as const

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
	while (size > 5 && font.widthOfTextAtSize(text, size) > width - 6) size -= 0.25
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
	const { text, size } = fitText(font, value, placement.width, placement.size ?? 8)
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
	const size = 8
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
	const size = 9
	page.drawText("X", {
		x: (left + right - font.widthOfTextAtSize("X", size)) / 2,
		y: PDF_PAGE_HEIGHT - (top + bottom) / 2 - font.heightAtSize(size, { descender: false }) / 2,
		font,
		size,
	})
}

function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function dateText(value: string) {
	const digits = dateDigits(value)
	return digits.length === 8
		? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
		: digits
}

function monthDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})$/)
	return match ? `${match[2]}${match[1]}` : value.replace(/\D/g, "").slice(0, 6)
}

function drawMachineValidationDetails(page: PDFPage, font: PDFFont, value: string) {
	drawPdfWrappedText(page, font, value, {
		x: 20,
		y: 48,
		width: 365,
		size: 7,
		lineHeight: 9,
		maxLines: 5,
	})
}

export async function buildFilledBir0619F(
	data: Bir0619FFormData,
	cachedTemplateBytes?: ArrayBuffer,
	options: { final?: boolean } = {}
) {
	assertValidBirAmounts(data, false)
	const issues = fwtIssues(data)
	if (Object.keys(issues).length) throw new Error(Object.values(issues)[0])
	if (options.final) assertFwtReady(data)
	const { PDFDocument, StandardFonts } = await import("pdf-lib")
	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_0619_F_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 0619-F template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}

	const pdf = await PDFDocument.load(templateBytes)
	const page = pdf.getPages()[0]
	if (!page) throw new Error("The BIR Form 0619-F template has no first page.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)

	const plainText = {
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
		// Row 22's bank/agency area is shaded in the official template.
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
			{ size: 8, overflow: "fit" }
		)
	}

	const amounts = {
		wmf10Amount: data.wmf10Amount,
		wmf20Amount: data.wmf20Amount,
		atcTotal: formatMoney(calculateAtcTotal(data)),
		previouslyRemittedAmount: data.previouslyRemittedAmount,
		netRemittance: formatMoney(calculateNetRemittance(data)),
		surcharge: data.surcharge,
		interest: data.interest,
		compromise: data.compromise,
		totalPenalties: formatMoney(calculateTotalPenalties(data)),
		totalRemittance: formatMoney(calculateTotalRemittance(data)),
		cashAmount: data.cashAmount,
		checkAmount: data.checkAmount,
		taxDebitMemoAmount: data.taxDebitMemoAmount,
		othersAmount: data.othersAmount,
	} as const
	for (const [key, value] of Object.entries(amounts)) {
		const placement = TEXT_PLACEMENTS[key as keyof typeof TEXT_PLACEMENTS]
		drawPdfAmountCells(
			page,
			font,
			value,
			{ ...AMOUNT_GRID, fieldBottom: placement.fieldBottom },
			{ size: "size" in placement ? placement.size : 8 }
		)
	}

	const checks = {
		amendedYes: data.amendedForm === "yes",
		amendedNo: data.amendedForm === "no",
		taxesWithheldYes: data.taxesWithheld === "yes",
		taxesWithheldNo: data.taxesWithheld === "no",
		categoryPrivate: data.category === "private",
		categoryGovernment: data.category === "government",
	} as const
	for (const [key, checked] of Object.entries(checks)) {
		const bounds = CHECK_PLACEMENTS[key as keyof typeof CHECK_PLACEMENTS]
		drawCheck(page, font, checked, bounds)
	}

	drawCharactersInCells(page, font, monthDigits(data.monthOf), SEGMENTED_CELLS.monthOf, 127.46)
	drawCharactersInCells(page, font, dateDigits(data.dueDate), SEGMENTED_CELLS.dueDate, 127.46)
	drawPdfCharacterRows(
		page,
		font,
		data.taxTypeCode,
		[{ left: 536.26, right: 593.04, columns: 2, fieldBottom: 127.46 }],
		{ size: 9 }
	)
	drawCharactersInCells(page, font, pdfTinDigits(data.tin), SEGMENTED_CELLS.tin, 161.3)
	drawCharactersInCells(page, font, data.rdoCode, SEGMENTED_CELLS.rdoCode, 161.3)
	drawCharactersInCells(page, font, data.zipCode, SEGMENTED_CELLS.zipCode, 237.27)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 17.78, right: 593.62, columns: 40, fieldBottom: 190.34 }],
		{ size: 8 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 17.78, right: 593.62, columns: 40, fieldBottom: 218.4 },
			{ left: 17.78, right: 420.22, columns: 28, fieldBottom: 237.27 },
		],
		{ size: 7.25 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		[{ left: 102.89, right: 275.48, columns: 12, fieldBottom: 254.93 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 17.78, right: 593.62, columns: 40, fieldBottom: 283.61 }],
		{ size: 7.5 }
	)
	drawCharactersInCells(
		page,
		font,
		dateText(data.accreditationDateOfIssue),
		SEGMENTED_CELLS.accreditationDateOfIssue,
		604.9,
		false
	)
	drawCharactersInCells(
		page,
		font,
		dateText(data.accreditationDateOfExpiry),
		SEGMENTED_CELLS.accreditationDateOfExpiry,
		604.9,
		false
	)
	drawCharactersInCells(page, font, dateDigits(data.cashDate), SEGMENTED_CELLS.cashDate, 649.42)
	drawCharactersInCells(page, font, dateDigits(data.checkDate), SEGMENTED_CELLS.checkDate, 667.66)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.taxDebitMemoDate),
		SEGMENTED_CELLS.taxDebitMemoDate,
		685.9
	)
	drawCharactersInCells(page, font, dateDigits(data.othersDate), SEGMENTED_CELLS.othersDate, 714.58)
	drawMachineValidationDetails(page, font, data.machineValidationDetails)

	if (!options.final) {
		const { rgb } = await import("pdf-lib")
		page.drawText("DRAFT - FOR REVIEW", { x: 245, y: 5, size: 9, font, color: rgb(0.7, 0.1, 0.1) })
	}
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
