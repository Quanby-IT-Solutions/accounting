import type { Color, PDFFont, PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateNetRemittance,
	calculateTotalPenalties,
	calculateTotalRemittance,
	formatMoney,
	type Bir0619EFormData,
} from "./0619-e-model"
import {
	assertPdfTextFits,
	drawPdfAmountCells,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	drawPdfWrappedText,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_0619_E_TEMPLATE_URL = "/bir-forms/0619-E-Jan-2018-rev-final.pdf"

const PDF_PAGE_HEIGHT = 792
const FIELD_BOTTOM_GAP = 2.5

type TextPlacement = {
	x: number
	width: number
	fieldBottom: number
	size?: number
	align?: "left" | "right" | "center"
}

type CharacterCell = readonly [left: number, right: number]

const TEXT_PLACEMENTS = {
	atc: { x: 463.3, width: 56.88, fieldBottom: 150.86, size: 10, align: "center" },
	taxTypeCode: { x: 549.94, width: 28.8, fieldBottom: 150.86, size: 10, align: "center" },
	withholdingAgentName: { x: 18.36, width: 574.68, fieldBottom: 212.3, size: 9 },
	registeredAddress: { x: 18.36, width: 574.68, fieldBottom: 240.86, size: 8 },
	contactNumber: { x: 103.34, width: 172.59, fieldBottom: 276.89, size: 8 },
	emailAddress: { x: 18.36, width: 574.68, fieldBottom: 308.09, size: 8 },
	amountOfRemittance: { x: 392.11, width: 200.93, fieldBottom: 339.29, align: "right" },
	previouslyRemittedAmount: {
		x: 392.11,
		width: 200.93,
		fieldBottom: 357.53,
		align: "right",
	},
	netRemittance: { x: 392.11, width: 200.93, fieldBottom: 375.77, align: "right" },
	surcharge: { x: 392.11, width: 200.93, fieldBottom: 404.81, align: "right" },
	interest: { x: 392.11, width: 200.93, fieldBottom: 423.05, align: "right" },
	compromise: { x: 392.11, width: 200.93, fieldBottom: 441.31, align: "right" },
	totalPenalties: { x: 392.11, width: 200.93, fieldBottom: 459.55, align: "right" },
	totalRemittance: {
		x: 392.11,
		width: 200.93,
		fieldBottom: 477.79,
		size: 9,
		align: "right",
	},
	individualSignatoryName: {
		x: 20,
		width: 296,
		fieldBottom: 532,
		size: 8,
		align: "center",
	},
	individualTitleAndTin: {
		x: 20,
		width: 296,
		fieldBottom: 543,
		size: 7,
		align: "center",
	},
	nonIndividualSignatoryName: {
		x: 323,
		width: 267,
		fieldBottom: 532,
		size: 8,
		align: "center",
	},
	nonIndividualTitleAndTin: {
		x: 323,
		width: 267,
		fieldBottom: 543,
		size: 7,
		align: "center",
	},
	taxAgentAccreditationNo: { x: 131.78, width: 143.78, fieldBottom: 592.63, size: 7 },
	cashBankAgency: { x: 117.62, width: 71.4, fieldBottom: 637.18, size: 7 },
	cashNumber: { x: 189.5, width: 86.31, fieldBottom: 637.18, size: 7 },
	cashAmount: { x: 392.35, width: 200.69, fieldBottom: 637.18, size: 8, align: "right" },
	checkBankAgency: { x: 117.62, width: 71.4, fieldBottom: 655.42, size: 7 },
	checkNumber: { x: 189.5, width: 86.31, fieldBottom: 655.42, size: 7 },
	checkAmount: { x: 392.35, width: 200.69, fieldBottom: 655.42, size: 8, align: "right" },
	taxDebitMemoBankAgency: {
		x: 117.62,
		width: 71.4,
		fieldBottom: 673.66,
		size: 6.5,
	},
	taxDebitMemoNumber: { x: 189.5, width: 86.31, fieldBottom: 673.66, size: 7 },
	taxDebitMemoAmount: {
		x: 392.35,
		width: 200.69,
		fieldBottom: 673.66,
		size: 8,
		align: "right",
	},
	othersParticulars: { x: 18.36, width: 98.78, fieldBottom: 703.78, size: 7 },
	othersBankAgency: { x: 117.62, width: 71.4, fieldBottom: 703.78, size: 7 },
	othersNumber: { x: 189.5, width: 86.31, fieldBottom: 703.78, size: 7 },
	othersAmount: { x: 392.35, width: 200.69, fieldBottom: 703.78, size: 8, align: "right" },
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
	monthOf: equalCells(46.32, 131.3, 6),
	dueDate: equalCells(146.18, 260.57, 8),
	tin: [
		...equalCells(218.33, 261.05, 3),
		...equalCells(276.29, 319.01, 3),
		...equalCells(334.27, 376.99, 3),
		...equalCells(392.35, 463.9, 5),
	],
	rdoCode: equalCells(536.38, 579.1, 3),
	zipCode: equalCells(536.38, 593.04, 4),
	accreditationDateOfIssue: equalCells(348.55, 435.07, 8),
	accreditationDateOfExpiry: equalCells(507.58, 593.04, 8),
	cashDate: PAYMENT_DATE_CELLS,
	checkDate: PAYMENT_DATE_CELLS,
	taxDebitMemoDate: PAYMENT_DATE_CELLS,
	othersDate: PAYMENT_DATE_CELLS,
} as const satisfies Record<string, readonly CharacterCell[]>

const AMOUNT_GRID = {
	wholeLeft: 392.11,
	separatorLeft: 550.78,
	decimalLeft: 564.7,
	right: 594.48,
	wholeColumns: 11,
} as const

const CHECK_PLACEMENTS = {
	amendedYes: [282.36, 648.8],
	amendedNo: [325.92, 648.8],
	taxesWithheldYes: [383.52, 648.8],
	taxesWithheldNo: [427.08, 648.8],
	categoryPrivate: [452.16, 519.25],
	categoryGovernment: [523.2, 519.25],
} as const

const TEMPLATE_MARKERS = [
	{ x0: 556.18, x1: 559.22, top: 334.07, bottom: 339.11 },
	{ x0: 556.18, x1: 559.22, top: 352.31, bottom: 357.35 },
	{ x0: 556.18, x1: 559.22, top: 370.55, bottom: 375.59 },
	{ x0: 556.18, x1: 559.22, top: 399.59, bottom: 404.63 },
	{ x0: 556.18, x1: 559.22, top: 417.83, bottom: 422.87 },
	{ x0: 556.18, x1: 559.22, top: 436.09, bottom: 441.13 },
	{ x0: 556.18, x1: 559.22, top: 454.33, bottom: 459.37 },
	{ x0: 556.18, x1: 559.22, top: 472.69, bottom: 477.73 },
	{ x0: 556.18, x1: 559.22, top: 631.96, bottom: 637 },
	{ x0: 556.18, x1: 559.22, top: 650.2, bottom: 655.24 },
	{ x0: 556.18, x1: 559.22, top: 668.44, bottom: 673.48 },
	{ x0: 556.18, x1: 559.22, top: 697.12, bottom: 702.16 },
] as const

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

function baselineForFieldBottom(font: PDFFont, size: number, fieldBottom: number) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return PDF_PAGE_HEIGHT - fieldBottom + FIELD_BOTTOM_GAP + descender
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

function drawCheck(page: PDFPage, font: PDFFont, checked: boolean, x: number, y: number) {
	if (checked) page.drawText("X", { x, y, font, size: 9 })
}

function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function monthDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})$/)
	return match ? `${match[2]}${match[1]}` : value.replace(/\D/g, "").slice(0, 6)
}

function coverRect(
	page: PDFPage,
	rect: { x0: number; x1: number; top: number; bottom: number },
	color: Color,
	padding = 0.8
) {
	page.drawRectangle({
		x: rect.x0 - padding,
		y: PDF_PAGE_HEIGHT - rect.bottom - padding,
		width: rect.x1 - rect.x0 + padding * 2,
		height: rect.bottom - rect.top + padding * 2,
		color,
		borderWidth: 0,
	})
}

function eraseTemplateArtifacts(page: PDFPage, white: Color, gray: Color) {
	coverRect(page, { x0: 471.2, x1: 512.4, top: 133.5, bottom: 147 }, white, 0)
	coverRect(page, { x0: 553.2, x1: 574.8, top: 133.2, bottom: 147 }, white, 0)
	for (const marker of TEMPLATE_MARKERS) coverRect(page, marker, gray)
}

function drawMachineValidationDetails(page: PDFPage, font: PDFFont, value: string) {
	drawPdfWrappedText(page, font, value, {
		x: 20,
		y: 74,
		width: 365,
		size: 7,
		lineHeight: 9,
		maxLines: 5,
	})
}

export async function buildFilledBir0619E(
	data: Bir0619EFormData,
	cachedTemplateBytes?: ArrayBuffer
) {
	assertValidBirAmounts(data, false)
	const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib")
	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_0619_E_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 0619-E template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}

	const pdf = await PDFDocument.load(templateBytes)
	const page = pdf.getPages()[0]
	if (!page) throw new Error("The BIR Form 0619-E template has no first page.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	eraseTemplateArtifacts(page, rgb(1, 1, 1), rgb(0.651, 0.651, 0.651))

	const plainText = {
		atc: data.atc,
		taxTypeCode: data.taxTypeCode,
		individualSignatoryName: data.individualSignatoryName,
		individualTitleAndTin: pdfSignatoryDetails(data.individualTitle, data.individualTin),
		nonIndividualSignatoryName: data.nonIndividualSignatoryName,
		nonIndividualTitleAndTin: pdfSignatoryDetails(data.nonIndividualTitle, data.nonIndividualTin),
		taxAgentAccreditationNo: data.taxAgentAccreditationNo,
		cashBankAgency: data.cashBankAgency,
		cashNumber: data.cashNumber,
		checkBankAgency: data.checkBankAgency,
		checkNumber: data.checkNumber,
		taxDebitMemoBankAgency: data.taxDebitMemoBankAgency,
		taxDebitMemoNumber: data.taxDebitMemoNumber,
		othersParticulars: data.othersParticulars,
		othersBankAgency: data.othersBankAgency,
		othersNumber: data.othersNumber,
	} as const
	for (const [key, value] of Object.entries(plainText)) {
		drawPlacedText(page, font, value, TEXT_PLACEMENTS[key as keyof typeof TEXT_PLACEMENTS])
	}

	const amounts = {
		amountOfRemittance: data.amountOfRemittance,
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
		const [x, y] = CHECK_PLACEMENTS[key as keyof typeof CHECK_PLACEMENTS]
		drawCheck(page, font, checked, x, y)
	}

	drawCharactersInCells(page, font, monthDigits(data.monthOf), SEGMENTED_CELLS.monthOf, 150.86)
	drawCharactersInCells(page, font, dateDigits(data.dueDate), SEGMENTED_CELLS.dueDate, 150.86)
	drawCharactersInCells(page, font, pdfTinDigits(data.tin), SEGMENTED_CELLS.tin, 183.14)
	drawCharactersInCells(page, font, data.rdoCode, SEGMENTED_CELLS.rdoCode, 183.14)
	drawCharactersInCells(page, font, data.zipCode, SEGMENTED_CELLS.zipCode, 259.13)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 17.78, right: 593.62, columns: 40, fieldBottom: 212.3 }],
		{ size: 8 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 17.78, right: 593.62, columns: 40, fieldBottom: 240.86 },
			{ left: 17.78, right: 420.22, columns: 28, fieldBottom: 259.13 },
		],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		[{ left: 103.13, right: 276.08, columns: 12, fieldBottom: 276.89 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 17.78, right: 593.62, columns: 40, fieldBottom: 308.09 }],
		{ size: 7.5 }
	)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.accreditationDateOfIssue),
		SEGMENTED_CELLS.accreditationDateOfIssue,
		592.63
	)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.accreditationDateOfExpiry),
		SEGMENTED_CELLS.accreditationDateOfExpiry,
		592.63
	)
	drawCharactersInCells(page, font, dateDigits(data.cashDate), SEGMENTED_CELLS.cashDate, 637.18)
	drawCharactersInCells(page, font, dateDigits(data.checkDate), SEGMENTED_CELLS.checkDate, 655.42)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.taxDebitMemoDate),
		SEGMENTED_CELLS.taxDebitMemoDate,
		673.66
	)
	drawCharactersInCells(page, font, dateDigits(data.othersDate), SEGMENTED_CELLS.othersDate, 703.78)
	drawMachineValidationDetails(page, font, data.machineValidationDetails)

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
