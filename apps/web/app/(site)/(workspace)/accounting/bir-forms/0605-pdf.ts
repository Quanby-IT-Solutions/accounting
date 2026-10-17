import type { Color, PDFFont, PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateTotalAmount,
	calculateTotalPenalties,
	formatLegacyTin,
	formatMoney,
	type Bir0605FormData,
} from "./0605-model"

export const BIR_0605_TEMPLATE_URL = "/bir-forms/0605version1999_09.02.2022_copy.pdf"

type TextPlacement = {
	x: number
	y: number
	width: number
	size?: number
	align?: "left" | "right"
	fieldBottom?: number
}

const PDF_PAGE_HEIGHT = 936
const FIELD_BOTTOM_GAP = 2.5

const TEMPLATE_AMOUNT_MARKERS = [
	{ x0: 554.76, x1: 556.44, top: 470.16, bottom: 471.72 },
	{ x0: 138.12, x1: 139.68, top: 500.64, bottom: 502.08 },
	{ x0: 256.2, x1: 257.76, top: 500.64, bottom: 502.08 },
	{ x0: 372, x1: 373.56, top: 501.36, bottom: 502.8 },
	{ x0: 554.76, x1: 556.44, top: 500.64, bottom: 502.08 },
	{ x0: 554.76, x1: 556.44, top: 524.52, bottom: 525.96 },
	{ x0: 554.76, x1: 556.44, top: 716.52, bottom: 717.96 },
	{ x0: 554.76, x1: 556.44, top: 741.12, bottom: 742.56 },
	{ x0: 554.76, x1: 556.44, top: 768.72, bottom: 770.16 },
	{ x0: 554.76, x1: 556.44, top: 791.88, bottom: 793.32 },
] as const

const TEMPLATE_STRAY_MARKS = [{ x0: 232.56, x1: 234.12, top: 507.84, bottom: 507.84 }] as const

const TEXT_PLACEMENTS = {
	dln: { x: 51, y: 897, width: 345, size: 9 },
	psic: { x: 449, y: 897, width: 55, size: 9 },
	psoc: { x: 536, y: 897, width: 55, size: 9 },
	atc: { x: 518.52, y: 776, width: 57.6, fieldBottom: 168.48 },
	bcsNo: { x: 321.6, y: 738, width: 254.52, fieldBottom: 204.84 },
	lineOfBusiness: { x: 418.44, y: 675, width: 158.4, fieldBottom: 265.08 },
	taxpayerName: { x: 92.52, y: 652, width: 358.44, fieldBottom: 291.24 },
	telephone: { x: 472.92, y: 643, width: 103.2, fieldBottom: 300 },
	registeredAddress: { x: 85.44, y: 614, width: 365.52, fieldBottom: 328.08 },
	voluntaryOthersSpecify: {
		x: 109.08,
		y: 514,
		width: 158.16,
		size: 8,
		fieldBottom: 426.12,
	},
	installmentNo: {
		x: 470.64,
		y: 558,
		width: 12.48,
		size: 8,
		fieldBottom: 380.28,
	},
	basicTax: { x: 404.28, y: 469, width: 171.84, align: "right", fieldBottom: 475.32 },
	surcharge: { x: 48.48, y: 437, width: 106.92, align: "right", fieldBottom: 505.68 },
	interest: { x: 170.4, y: 437, width: 106.32, align: "right", fieldBottom: 505.68 },
	compromise: { x: 293.28, y: 437, width: 94.44, align: "right", fieldBottom: 505.68 },
	totalPenalties: {
		x: 404.28,
		y: 437,
		width: 171.84,
		align: "right",
		fieldBottom: 504.96,
	},
	totalAmount: {
		x: 404.28,
		y: 416,
		width: 171.84,
		size: 10,
		align: "right",
		fieldBottom: 528.24,
	},
	signatoryName: { x: 32, y: 293, width: 235, size: 8 },
	signatoryTitle: { x: 278, y: 293, width: 105, size: 8 },
	headOfficeName: { x: 402, y: 293, width: 145, size: 8 },
	cashAmount: { x: 397.92, y: 221, width: 178.2, align: "right", fieldBottom: 721.56 },
	checkBank: { x: 75.24, y: 195, width: 76.32, size: 8, fieldBottom: 746.28 },
	checkNumber: { x: 172.68, y: 195, width: 68.52, size: 8, fieldBottom: 746.28 },
	checkAmount: { x: 397.92, y: 195, width: 178.2, align: "right", fieldBottom: 747.04 },
	taxDebitMemoNumber: {
		x: 172.68,
		y: 169,
		width: 68.52,
		size: 8,
		fieldBottom: 773.76,
	},
	taxDebitMemoAmount: {
		x: 397.92,
		y: 169,
		width: 178.2,
		align: "right",
		fieldBottom: 773.76,
	},
	othersBankAgency: { x: 75.24, y: 143, width: 76.32, size: 8, fieldBottom: 797.04 },
	othersNumber: { x: 172.68, y: 143, width: 68.52, size: 8, fieldBottom: 797.04 },
	othersAmount: { x: 397.92, y: 143, width: 178.2, align: "right", fieldBottom: 797.76 },
} satisfies Record<string, TextPlacement>

type CharacterCell = readonly [left: number, right: number]

const PAYMENT_DATE_CELLS = [
	[269.64, 282.96],
	[282.96, 296.4],
	[296.4, 310.56],
	[310.56, 324],
	[324, 337.32],
	[337.32, 350.76],
	[350.76, 363.36],
	[363.36, 376.68],
] as const satisfies readonly CharacterCell[]

const SEGMENTED_CELLS = {
	yearEnded: [
		[82.32, 95.64],
		[95.64, 109.08],
		[109.08, 121.56],
		[121.56, 136.56],
		[136.56, 150.72],
		[150.72, 165.72],
	],
	dueDate: [
		[304.32, 317.64],
		[317.64, 331.08],
		[331.08, 344.4],
		[344.4, 357.84],
		[357.84, 372],
		[372, 387],
		[387, 401.16],
		[401.16, 413.76],
	],
	sheetsAttached: [
		[464.28, 479.28],
		[479.28, 495],
	],
	returnPeriod: [
		[40.56, 54.72],
		[54.72, 72],
		[72, 87],
		[87, 103.56],
		[103.56, 118.44],
		[118.44, 135],
		[135, 150.72],
		[150.72, 165.72],
	],
	taxTypeCode: [
		[212.16, 227.04],
		[227.04, 242.04],
	],
	tin: [
		[30.24, 43.68],
		[43.68, 57.12],
		[57.12, 68.88],
		[81.48, 95.64],
		[95.64, 109.08],
		[109.08, 121.56],
		[134.16, 148.32],
		[148.32, 161.76],
		[161.76, 172.68],
		[183, 197.16],
		[197.16, 211.32],
		[211.32, 223.92],
	],
	rdoCode: [
		[242.76, 258.6],
		[258.6, 272.04],
		[272.04, 286.2],
	],
	zipCode: [
		[518.52, 531.96],
		[531.96, 546.96],
		[546.96, 561.96],
		[561.96, 576.12],
	],
	checkDate: PAYMENT_DATE_CELLS,
	taxDebitMemoDate: PAYMENT_DATE_CELLS,
	othersDate: PAYMENT_DATE_CELLS,
} as const satisfies Record<string, readonly CharacterCell[]>

const CHECK_PLACEMENTS = {
	calendar: [67, 790],
	fiscal: [124.5, 790],
	quarter1: [188.2, 778],
	quarter2: [219.6, 778],
	quarter3: [247.2, 778],
	quarter4: [276.4, 778],
	classificationIndividual: [328.3, 676],
	classificationNonIndividual: [367.7, 676],
	voluntarySelfAssessment: [31.1, 559.3],
	voluntaryPenalties: [172.1, 559.3],
	voluntaryTaxDeposit: [31.1, 546.9],
	voluntaryIncomeTaxSecondInstallment: [31.1, 533.8],
	voluntaryOthers: [31.1, 510.8],
	auditPreliminaryFinalAssessment: [276.4, 559.3],
	auditAccountsReceivable: [276.4, 546.9],
	installment: [474.2, 570.3],
	partialPayment: [474.2, 544.1],
	fullPayment: [474.2, 523],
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
	while (size > 5 && font.widthOfTextAtSize(text, size) > width - 8) size -= 0.25
	if (font.widthOfTextAtSize(text, size) <= width - 8) return { text, size }

	let fitted = text
	while (fitted.length > 1 && font.widthOfTextAtSize(`${fitted}...`, size) > width - 8) {
		fitted = fitted.slice(0, -1)
	}
	return { text: `${fitted}...`, size }
}

function drawPlacedText(page: PDFPage, font: PDFFont, value: string, placement: TextPlacement) {
	if (!value.trim()) return
	const { text, size } = fitText(font, value, placement.width, placement.size ?? 9)
	const textWidth = font.widthOfTextAtSize(text, size)
	const y =
		placement.fieldBottom === undefined
			? placement.y
			: baselineForFieldBottom(font, size, placement.fieldBottom)
	page.drawText(text, {
		x:
			placement.align === "right" ? placement.x + placement.width - textWidth - 5 : placement.x + 3,
		y,
		font,
		size,
		maxWidth: placement.width - 6,
	})
}

function baselineForFieldBottom(font: PDFFont, size: number, fieldBottom: number) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return PDF_PAGE_HEIGHT - fieldBottom + FIELD_BOTTOM_GAP + descender
}

function coverTemplateMarks(
	page: PDFPage,
	marks: readonly { x0: number; x1: number; top: number; bottom: number }[],
	color: Color
) {
	const padding = 0.8
	for (const marker of marks) {
		page.drawRectangle({
			x: marker.x0 - padding,
			y: PDF_PAGE_HEIGHT - marker.bottom - padding,
			width: marker.x1 - marker.x0 + padding * 2,
			height: marker.bottom - marker.top + padding * 2,
			color,
			borderWidth: 0,
		})
	}
}

function eraseTemplateArtifacts(page: PDFPage, white: Color, gray: Color) {
	coverTemplateMarks(page, TEMPLATE_AMOUNT_MARKERS, white)
	coverTemplateMarks(page, TEMPLATE_STRAY_MARKS, gray)
}

function drawCharactersInCells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly CharacterCell[],
	fieldBottom: number,
	characters: "alphanumeric" | "digits" = "digits"
) {
	const normalized =
		characters === "alphanumeric"
			? sanitizePdfText(value)
					.replace(/[^a-z0-9]/gi, "")
					.toUpperCase()
					.slice(0, cells.length)
			: value.replace(/\D/g, "").slice(0, cells.length)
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
	if (!checked) return
	page.drawText("X", { x, y, font, size: 9 })
}

function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function wrapText(font: PDFFont, value: string, width: number, size: number, maxLines: number) {
	const words = sanitizePdfText(value.trim()).split(/\s+/)
	const lines: string[] = []
	let current = ""

	for (const word of words) {
		const candidate = current ? `${current} ${word}` : word
		if (font.widthOfTextAtSize(candidate, size) <= width) {
			current = candidate
			continue
		}
		if (current) lines.push(current)
		current = word
		if (lines.length === maxLines) break
	}
	if (current && lines.length < maxLines) lines.push(current)
	return lines.slice(0, maxLines)
}

function drawMachineValidationDetails(page: PDFPage, font: PDFFont, value: string) {
	if (!value.trim()) return
	const size = 8
	const lineHeight = 10
	for (const [index, line] of wrapText(font, value, 574, size, 8).entries()) {
		page.drawText(line, {
			x: 18,
			y: 112 - index * lineHeight,
			font,
			size,
			maxWidth: 574,
		})
	}
}

export async function buildFilledBir0605(data: Bir0605FormData, cachedTemplateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, false)
	const legacyTin = formatLegacyTin(data.tin)
	const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib")
	let templateBytes = cachedTemplateBytes
	if (!templateBytes) {
		const response = await fetch(BIR_0605_TEMPLATE_URL)
		if (!response.ok) throw new Error("The BIR Form 0605 template could not be loaded.")
		templateBytes = await response.arrayBuffer()
	}

	const pdf = await PDFDocument.load(templateBytes)
	const page = pdf.getPages()[0]
	if (!page) throw new Error("The BIR Form 0605 template has no first page.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	eraseTemplateArtifacts(page, rgb(1, 1, 1), rgb(0.75, 0.75, 0.75))

	const plainTextValues = {
		dln: data.dln,
		psic: data.psic,
		psoc: data.psoc,
		atc: data.atc,
		bcsNo: data.bcsNo,
		lineOfBusiness: data.lineOfBusiness,
		taxpayerName: data.taxpayerName,
		telephone: normalizeBirContactNumber(data.telephone, 15),
		registeredAddress: data.registeredAddress,
		voluntaryOthersSpecify: data.voluntaryOthersSpecify,
		installmentNo: data.installmentNo,
		signatoryName: data.signatoryName,
		signatoryTitle: data.signatoryTitle,
		headOfficeName: data.headOfficeName,
		checkBank: data.checkBank,
		checkNumber: data.checkNumber,
		taxDebitMemoNumber: data.taxDebitMemoNumber,
		othersBankAgency: data.othersBankAgency,
		othersNumber: data.othersNumber,
	} as const
	for (const [key, value] of Object.entries(plainTextValues)) {
		drawPlacedText(page, font, value, TEXT_PLACEMENTS[key as keyof typeof TEXT_PLACEMENTS])
	}

	const amountValues = {
		basicTax: data.basicTax,
		surcharge: data.surcharge,
		interest: data.interest,
		compromise: data.compromise,
		cashAmount: data.cashAmount,
		checkAmount: data.checkAmount,
		taxDebitMemoAmount: data.taxDebitMemoAmount,
		othersAmount: data.othersAmount,
	} as const
	for (const [key, value] of Object.entries(amountValues)) {
		const numericValue = Number(value.replaceAll(",", ""))
		drawPlacedText(
			page,
			font,
			value.trim() && Number.isFinite(numericValue) ? formatMoney(numericValue) : "",
			TEXT_PLACEMENTS[key as keyof typeof TEXT_PLACEMENTS]
		)
	}

	const hasPenaltyAmount = Boolean(data.surcharge || data.interest || data.compromise)
	const hasTotalAmount = Boolean(data.basicTax || hasPenaltyAmount)
	drawPlacedText(
		page,
		font,
		hasPenaltyAmount ? formatMoney(calculateTotalPenalties(data)) : "",
		TEXT_PLACEMENTS.totalPenalties
	)
	drawPlacedText(
		page,
		font,
		hasTotalAmount ? formatMoney(calculateTotalAmount(data)) : "",
		TEXT_PLACEMENTS.totalAmount
	)

	const checks = {
		calendar: data.calendar,
		fiscal: data.fiscal,
		quarter1: data.quarter === "1st",
		quarter2: data.quarter === "2nd",
		quarter3: data.quarter === "3rd",
		quarter4: data.quarter === "4th",
		classificationIndividual: data.classification === "individual",
		classificationNonIndividual: data.classification === "non-individual",
		voluntarySelfAssessment: data.voluntarySelfAssessment,
		voluntaryPenalties: data.voluntaryPenalties,
		voluntaryTaxDeposit: data.voluntaryTaxDeposit,
		voluntaryIncomeTaxSecondInstallment: data.voluntaryIncomeTaxSecondInstallment,
		voluntaryOthers: data.voluntaryOthers,
		auditPreliminaryFinalAssessment: data.auditPreliminaryFinalAssessment,
		auditAccountsReceivable: data.auditAccountsReceivable,
		installment: data.installment,
		partialPayment: data.partialPayment,
		fullPayment: data.fullPayment,
	} as const
	for (const [key, checked] of Object.entries(checks)) {
		const [x, y] = CHECK_PLACEMENTS[key as keyof typeof CHECK_PLACEMENTS]
		drawCheck(page, font, checked, x, y)
	}

	drawCharactersInCells(
		page,
		font,
		`${data.yearEndedMonth}${data.yearEndedYear}`,
		SEGMENTED_CELLS.yearEnded,
		168.48
	)
	drawCharactersInCells(page, font, dateDigits(data.dueDate), SEGMENTED_CELLS.dueDate, 168.48)
	drawCharactersInCells(page, font, data.sheetsAttached, SEGMENTED_CELLS.sheetsAttached, 168.48)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.returnPeriod),
		SEGMENTED_CELLS.returnPeriod,
		205.56
	)
	drawCharactersInCells(
		page,
		font,
		data.taxTypeCode,
		SEGMENTED_CELLS.taxTypeCode,
		205.56,
		"alphanumeric"
	)
	drawCharactersInCells(page, font, legacyTin, SEGMENTED_CELLS.tin, 265.08)
	drawCharactersInCells(page, font, data.rdoCode, SEGMENTED_CELLS.rdoCode, 265.08)
	drawCharactersInCells(page, font, data.zipCode, SEGMENTED_CELLS.zipCode, 328.08)
	drawCharactersInCells(page, font, dateDigits(data.checkDate), SEGMENTED_CELLS.checkDate, 746.28)
	drawCharactersInCells(
		page,
		font,
		dateDigits(data.taxDebitMemoDate),
		SEGMENTED_CELLS.taxDebitMemoDate,
		773.04
	)
	drawCharactersInCells(page, font, dateDigits(data.othersDate), SEGMENTED_CELLS.othersDate, 797.04)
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
