import type { PDFFont, PDFPage } from "pdf-lib"

import {
	calculateTotalAmount,
	calculateTotalPenalties,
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

const TEXT_PLACEMENTS = {
	dln: { x: 51, y: 897, width: 345, size: 9 },
	psic: { x: 449, y: 897, width: 55, size: 9 },
	psoc: { x: 536, y: 897, width: 55, size: 9 },
	atc: { x: 520, y: 776, width: 50, fieldBottom: 168.48 },
	bcsNo: { x: 326, y: 738, width: 245, fieldBottom: 204.84 },
	lineOfBusiness: { x: 422, y: 675, width: 150, fieldBottom: 265.08 },
	taxpayerName: { x: 95, y: 652, width: 350, fieldBottom: 291.24 },
	telephone: { x: 478, y: 643, width: 95, fieldBottom: 300 },
	registeredAddress: { x: 88, y: 614, width: 350, fieldBottom: 328.08 },
	voluntaryOthersSpecify: {
		x: 108,
		y: 514,
		width: 145,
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
	basicTax: { x: 405, y: 469, width: 160, align: "right", fieldBottom: 475.32 },
	surcharge: { x: 52, y: 437, width: 95, align: "right", fieldBottom: 505.68 },
	interest: { x: 174, y: 437, width: 95, align: "right", fieldBottom: 505.68 },
	compromise: { x: 297, y: 437, width: 85, align: "right", fieldBottom: 505.68 },
	totalPenalties: {
		x: 405,
		y: 437,
		width: 160,
		align: "right",
		fieldBottom: 504.96,
	},
	totalAmount: {
		x: 405,
		y: 416,
		width: 160,
		size: 10,
		align: "right",
		fieldBottom: 528.24,
	},
	signatoryName: { x: 32, y: 293, width: 235, size: 8 },
	signatoryTitle: { x: 278, y: 293, width: 105, size: 8 },
	headOfficeName: { x: 402, y: 293, width: 145, size: 8 },
	cashAmount: { x: 405, y: 221, width: 160, align: "right", fieldBottom: 721.56 },
	checkBank: { x: 78, y: 195, width: 75, size: 8, fieldBottom: 746.28 },
	checkNumber: { x: 174, y: 195, width: 70, size: 8, fieldBottom: 746.28 },
	checkAmount: { x: 405, y: 195, width: 160, align: "right", fieldBottom: 747.04 },
	taxDebitMemoNumber: {
		x: 174,
		y: 169,
		width: 70,
		size: 8,
		fieldBottom: 773.76,
	},
	taxDebitMemoAmount: {
		x: 405,
		y: 169,
		width: 160,
		align: "right",
		fieldBottom: 773.76,
	},
	othersBankAgency: { x: 78, y: 143, width: 75, size: 8, fieldBottom: 797.04 },
	othersNumber: { x: 174, y: 143, width: 70, size: 8, fieldBottom: 797.04 },
	othersAmount: { x: 405, y: 143, width: 160, align: "right", fieldBottom: 797.76 },
} satisfies Record<string, TextPlacement>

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

function drawSegmentedCharacters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	x: number,
	y: number,
	cellWidth: number,
	maxCharacters: number
) {
	const normalized = sanitizePdfText(value)
		.replace(/[^a-z0-9]/gi, "")
		.toUpperCase()
		.slice(0, maxCharacters)
	for (const [index, character] of [...normalized].entries()) {
		page.drawText(character, {
			x: x + index * cellWidth + 2,
			y,
			font,
			size: 8,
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

function drawSegmentedDigits(
	page: PDFPage,
	font: PDFFont,
	value: string,
	x: number,
	y: number,
	cellWidth: number,
	maxDigits: number,
	groupSize?: number,
	groupGap = 0
) {
	const normalized = value.replace(/\D/g, "").slice(0, maxDigits)
	for (const [index, character] of [...normalized].entries()) {
		const groupOffset = groupSize ? Math.floor(index / groupSize) * groupGap : 0
		page.drawText(character, {
			x: x + index * cellWidth + groupOffset + 2,
			y,
			font,
			size: 8,
		})
	}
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
	const { PDFDocument, StandardFonts } = await import("pdf-lib")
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

	const plainTextValues = {
		dln: data.dln,
		psic: data.psic,
		psoc: data.psoc,
		atc: data.atc,
		bcsNo: data.bcsNo,
		lineOfBusiness: data.lineOfBusiness,
		taxpayerName: data.taxpayerName,
		telephone: data.telephone,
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

	const segmentedSize = 8
	drawSegmentedDigits(
		page,
		font,
		data.yearEndedMonth,
		84,
		baselineForFieldBottom(font, segmentedSize, 168.48),
		13.5,
		2
	)
	drawSegmentedDigits(
		page,
		font,
		data.yearEndedYear,
		111.5,
		baselineForFieldBottom(font, segmentedSize, 168.48),
		13.5,
		4
	)
	drawSegmentedDigits(
		page,
		font,
		dateDigits(data.dueDate),
		313,
		baselineForFieldBottom(font, segmentedSize, 168.48),
		10.5,
		8,
		2,
		4
	)
	drawSegmentedDigits(
		page,
		font,
		data.sheetsAttached,
		466,
		baselineForFieldBottom(font, segmentedSize, 168.48),
		12,
		2
	)
	drawSegmentedDigits(
		page,
		font,
		dateDigits(data.returnPeriod),
		42,
		baselineForFieldBottom(font, segmentedSize, 205.56),
		12.5,
		8,
		2,
		4
	)
	drawSegmentedCharacters(
		page,
		font,
		data.taxTypeCode,
		218,
		baselineForFieldBottom(font, segmentedSize, 205.56),
		8,
		3
	)
	drawSegmentedDigits(
		page,
		font,
		data.tin,
		32,
		baselineForFieldBottom(font, segmentedSize, 265.08),
		12.5,
		12,
		3,
		13
	)
	drawSegmentedDigits(
		page,
		font,
		data.rdoCode,
		246,
		baselineForFieldBottom(font, segmentedSize, 265.08),
		13,
		3
	)
	drawSegmentedDigits(
		page,
		font,
		data.zipCode,
		524,
		baselineForFieldBottom(font, segmentedSize, 328.08),
		12,
		4
	)
	drawSegmentedDigits(
		page,
		font,
		dateDigits(data.checkDate),
		275,
		baselineForFieldBottom(font, segmentedSize, 746.28),
		13,
		8,
		2,
		4
	)
	drawSegmentedDigits(
		page,
		font,
		dateDigits(data.taxDebitMemoDate),
		275,
		baselineForFieldBottom(font, segmentedSize, 773.04),
		13,
		8,
		2,
		4
	)
	drawSegmentedDigits(
		page,
		font,
		dateDigits(data.othersDate),
		275,
		baselineForFieldBottom(font, segmentedSize, 797.04),
		13,
		8,
		2,
		4
	)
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
