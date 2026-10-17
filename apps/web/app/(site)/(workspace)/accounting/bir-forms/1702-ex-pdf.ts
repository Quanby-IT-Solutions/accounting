import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	calculateBir1702Ex,
	ORDINARY_DEDUCTION_FIELDS,
	type Bir1702ExFormData,
} from "./1702-ex-model"
import {
	drawPdfCharacterRows,
	drawPdfWholeAmountCells,
	editableTinDigits,
} from "./pdf-character-cells"

export const BIR_1702_EX_TEMPLATE_URL = "/bir-forms/1702-EX-Jan-2018-ENCS-v2.pdf"

const PAGE_HEIGHT = 936
const BOTTOM_GAP = 2.25
type Cell = readonly [number, number]

export function equalCells(left: number, right: number, count: number): Cell[] {
	const width = (right - left) / count
	return Array.from({ length: count }, (_, index) => [
		left + width * index,
		left + width * (index + 1),
	])
}

function clean(value: string) {
	return value
		.replace(/[–—]/g, "-")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, " ")
		.trim()
		.toUpperCase()
}

function fit(font: PDFFont, value: string, width: number, preferred: number) {
	const normalized = clean(value)
	let size = preferred
	while (size > 3.5 && font.widthOfTextAtSize(normalized, size) > width - 4) size -= 0.25
	if (font.widthOfTextAtSize(normalized, size) <= width - 4) return { text: normalized, size }
	let shortened = normalized
	while (shortened.length > 1 && font.widthOfTextAtSize(`${shortened}...`, size) > width - 4) {
		shortened = shortened.slice(0, -1)
	}
	return { text: `${shortened}...`, size }
}

function baseline(font: PDFFont, size: number, fieldBottom: number) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return PAGE_HEIGHT - fieldBottom + BOTTOM_GAP + descender
}

export function text(
	page: PDFPage,
	font: PDFFont,
	value: string,
	x: number,
	width: number,
	fieldBottom: number,
	size = 7,
	align: "left" | "center" | "right" = "left"
) {
	if (!value.trim()) return
	const fitted = fit(font, value, width, size)
	const textWidth = font.widthOfTextAtSize(fitted.text, fitted.size)
	const drawX =
		align === "right"
			? x + width - textWidth - 2.5
			: align === "center"
				? x + (width - textWidth) / 2
				: x + 2.5
	page.drawText(fitted.text, {
		x: drawX,
		y: baseline(font, fitted.size, fieldBottom),
		font,
		size: fitted.size,
		maxWidth: width - 4,
	})
}

export function characters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly Cell[],
	fieldBottom: number,
	size = 7.2,
	digits = true
) {
	const normalized = (digits ? value.replace(/\D/g, "") : clean(value)).slice(0, cells.length)
	const y = baseline(font, size, fieldBottom)
	for (const [index, character] of [...normalized].entries()) {
		if (character === " ") continue
		const [left, right] = cells[index]!
		page.drawText(character, {
			x: left + (right - left - font.widthOfTextAtSize(character, size)) / 2,
			y,
			font,
			size,
		})
	}
}

export function characterGrid(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	columns: number,
	rowBottoms: readonly number[]
) {
	const normalized = clean(value).slice(0, columns * rowBottoms.length)
	rowBottoms.forEach((bottom, row) => {
		characters(
			page,
			font,
			normalized.slice(row * columns, (row + 1) * columns),
			equalCells(left, right, columns),
			bottom,
			6.4,
			false
		)
	})
}

export function check(
	page: PDFPage,
	font: PDFFont,
	checked: boolean,
	left: number,
	right: number,
	boxBottom: number
) {
	if (!checked) return
	const size = 8
	page.drawText("X", {
		x: left + (right - left - font.widthOfTextAtSize("X", size)) / 2,
		y: baseline(font, size, boxBottom + 8.5) - 0.7,
		font,
		size,
	})
}

export function amount(
	page: PDFPage,
	font: PDFFont,
	value: number,
	x: number,
	width: number,
	bottom: number
) {
	drawPdfWholeAmountCells(
		page,
		font,
		value,
		{
			left: x,
			right: x + width,
			columns: Math.max(1, Math.round(width / 15.2)),
			fieldBottom: bottom,
		},
		{ size: 7.2, bottomGap: BOTTOM_GAP }
	)
}

export function dateText(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
}

export function drawPaymentCharacterCells(
	page: PDFPage,
	font: PDFFont,
	row: { particulars: string; draweeBank: string; number: string; date: string },
	fieldBottom: number,
	particularsBottom?: number
) {
	if (particularsBottom !== undefined) {
		drawPdfCharacterRows(
			page,
			font,
			row.particulars,
			[{ left: 23.4, right: 127.9, columns: 7, fieldBottom: particularsBottom }],
			{ size: 5.2, bottomGap: BOTTOM_GAP }
		)
	}
	drawPdfCharacterRows(
		page,
		font,
		row.draweeBank,
		[{ left: 138.7, right: 200, columns: 4, fieldBottom }],
		{ size: 5.4, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		row.number,
		[{ left: 210.8, right: 300.9, columns: 6, fieldBottom }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(row.date).replace(/\D/g, ""),
		[{ left: 311.7, right: 416.1, columns: 8, fieldBottom }],
		{ size: 5.7, bottomGap: BOTTOM_GAP }
	)
}

export function tinCells(left: number, right: number) {
	const gap = 3
	const groupWidth = (right - left - gap * 3) / 4
	const cells: Cell[] = []
	for (let group = 0; group < 4; group += 1) {
		const groupLeft = left + group * (groupWidth + gap)
		cells.push(...equalCells(groupLeft, groupLeft + groupWidth, group === 3 ? 5 : 3))
	}
	return cells
}

export function pageOneTinCells(): Cell[] {
	return [
		...equalCells(215.3, 260.3, 3),
		...equalCells(276.1, 321.1, 3),
		...equalCells(336.7, 381.7, 3),
		...equalCells(397.3, 472.7, 5),
	]
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1702ExFormData) {
	const computed = calculateBir1702Ex(data)
	check(page, font, data.periodType === "calendar", 49.8, 63.2, 135)
	check(page, font, data.periodType === "fiscal", 106.1, 119.5, 135)
	characters(page, font, data.yearEndedMonth, equalCells(33.8, 60.6, 2), 161.1)
	characters(page, font, data.yearEndedYear.slice(-2), equalCells(82.6, 108.7, 2), 161.1)
	check(page, font, data.amendedReturn === "yes", 160.3, 173.6, 152)
	check(page, font, data.amendedReturn === "no", 203.3, 216.7, 152)
	check(page, font, data.shortPeriodReturn === "yes", 256.1, 269.4, 152)
	check(page, font, data.shortPeriodReturn === "no", 299.4, 312.7, 152)
	check(page, font, data.atc === "IC011", 562.5, 576.5, 142.1)
	check(page, font, data.atc === "IC021", 562.5, 576.5, 155)

	characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 195.4)
	characters(page, font, data.rdoCode, equalCells(548.7, 593.5, 3), 195.4)
	characterGrid(page, font, data.registeredName, 23.4, 588.8, 38, [227.7, 242.4, 257.1, 271.8])
	characterGrid(page, font, data.registeredAddress, 23.4, 588.8, 38, [296.8, 311.5, 326.1, 340.8])
	characters(page, font, data.zipCode, equalCells(548.7, 593.5, 4), 340.8)
	characters(page, font, dateText(data.dateOfIncorporation), equalCells(184.6, 336.7, 8), 359.8)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		427.2,
		593.5,
		11,
		[359.8]
	)
	characterGrid(page, font, data.emailAddress, 108.7, 593.5, 32, [379.1])
	check(page, font, data.deductionMethod === "itemized", 134.2, 149.3, 385.7)
	check(page, font, data.deductionMethod === "osd", 275.8, 290.9, 385.7)
	text(page, font, data.legalBasisOfExemption, 23.4, 201.5, 431.1, 6.4)
	text(page, font, data.investmentPromotionAgency, 235.7, 353.1, 431.1, 6.4)
	text(page, font, data.registeredActivity, 23.4, 247, 465.9, 6.2)
	text(page, font, dateText(data.reliefEffectivityFrom), 309, 136, 465.9, 6.5, "center")
	text(page, font, dateText(data.reliefEffectivityTo), 466, 122.8, 465.9, 6.5, "center")

	const partTwo = [
		computed.taxDue,
		computed.totalTaxCredits,
		computed.overpayment,
		amountValue(data.compromisePenalty),
		computed.totalAmountPayable,
	]
	const partTwoBottoms = [496.8, 516.1, 535.5, 555, 574.3]
	partTwo.forEach((value, index) => amount(page, font, value, 411.7, 181.8, partTwoBottoms[index]!))
	check(page, font, data.overpaymentDisposition === "refund", 36.2, 49.7, 591.6)
	check(page, font, data.overpaymentDisposition === "tcc", 129.6, 142.9, 591.6)
	check(page, font, data.overpaymentDisposition === "carryover", 336.5, 349.8, 591.6)

	characters(page, font, data.numberOfAttachments, equalCells(518.9, 593.5, 5), 675.3)
	text(page, font, data.president.name, 23.4, 247, 672, 6.8, "center")
	text(page, font, data.treasurer.name, 281.1, 231.9, 672, 6.8, "center")
	text(page, font, data.president.title, 93.5, 81.5, 697.5, 5.2)
	characters(
		page,
		font,
		editableTinDigits(data.president.tin),
		equalCells(195.5, 275.2, 9),
		697.5,
		5.8
	)
	text(page, font, data.treasurer.title, 351.3, 78.5, 697.5, 5.2)
	characters(
		page,
		font,
		editableTinDigits(data.treasurer.tin),
		equalCells(453.5, 517.9, 9),
		697.5,
		5.4
	)

	const paymentBottoms = [743.3, 762.7, 782, 812.9]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		drawPaymentCharacterCells(page, font, row, bottom, index === 3 ? 792.9 : undefined)
		amount(page, font, amountValue(row.amount), 426.9, 162.3, bottom)
	})
	text(page, font, data.machineValidationDetails, 23.4, 392.7, 845, 5.8)
	text(page, font, data.receivingOfficeDetails, 426.9, 162.3, 845, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702ExFormData) {
	const computed = calculateBir1702Ex(data)
	characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(23.4, 224.9, 14), 186.1)
	characterGrid(page, font, data.registeredName, 235.7, 588.8, 23, [186.1])

	const values = [
		amountValue(data.sales),
		amountValue(data.salesReturns),
		computed.netSales,
		amountValue(data.costOfSales),
		computed.grossIncomeFromOperation,
		amountValue(data.otherIncome),
		computed.totalGrossIncome,
		computed.totalOrdinaryDeductions,
		computed.totalSpecialDeductions,
		computed.totalItemizedDeductions,
		computed.optionalStandardDeduction,
		computed.netTaxableIncome,
		computed.taxDue,
		amountValue(data.priorYearExcessCredits),
		amountValue(data.previousQuarterPayments),
		amountValue(data.previousQuarterWithheld),
		amountValue(data.fourthQuarterWithheld),
		amountValue(data.foreignTaxCredits),
		amountValue(data.previouslyFiledPayment),
		amountValue(data.otherTaxCreditAAmount),
		amountValue(data.otherTaxCreditBAmount),
		computed.totalTaxCredits,
		computed.overpayment,
		computed.regularIncomeTaxOtherwiseDue,
		computed.specialDeductionTaxRelief,
		computed.totalTaxRelief,
	]
	const bottoms = [
		222.1, 242.7, 263.2, 283.7, 304.4, 324.9, 345.4, 395.8, 416.3, 436.9, 471.2, 490.6, 529.4,
		564.8, 585.4, 606, 626.5, 647, 667.7, 703.6, 723.6, 744.1, 764.7, 804.8, 825.4, 847,
	]
	values.forEach((value, index) => amount(page, font, value, 411.7, 181.8, bottoms[index]!))
	text(page, font, data.otherTaxCreditADescription, 48.1, 349.2, 703.6, 6.4)
	text(page, font, data.otherTaxCreditBDescription, 48.1, 349.2, 723.6, 6.4)
}

function drawPageThree(page: PDFPage, font: PDFFont, data: Bir1702ExFormData) {
	const computed = calculateBir1702Ex(data)
	characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(23.4, 224.9, 14), 129.9)
	characterGrid(page, font, data.registeredName, 235.7, 588.8, 23, [129.9])

	const ordinaryBottoms = [
		169, 184.9, 200.9, 216.9, 233.8, 249.7, 265.7, 281.7, 298.6, 314.6, 330.5, 346.4, 362.3, 378.3,
		394.2, 410.2, 437, 452.9, 468.9, 484.9, 500.8, 516.8, 532.8, 548.7, 565.1,
	]
	ORDINARY_DEDUCTION_FIELDS.forEach(([key], index) =>
		amount(
			page,
			font,
			amountValue(data.ordinaryDeductions[key]),
			411.7,
			181.8,
			ordinaryBottoms[index]!
		)
	)
	amount(page, font, computed.totalOrdinaryDeductions, 411.7, 181.8, 580.6)

	const specialBottoms = [622.8, 638.8, 654.8, 671.3]
	data.specialDeductions.slice(0, 4).forEach((row, index) => {
		const bottom = specialBottoms[index]!
		text(page, font, row.description, 23.4, 231.8, bottom, 6)
		text(page, font, row.legalBasis, 266, 140.9, bottom, 6, "center")
		amount(page, font, amountValue(row.amount), 417.7, 171.1, bottom)
	})
	amount(page, font, computed.totalSpecialDeductions, 417.7, 171.1, 686.7)

	amount(page, font, amountValue(data.reconciliationNetIncome), 411.7, 181.8, 718.2)
	const additionBottoms = [745, 761.4]
	data.reconciliationAdditions.slice(0, 2).forEach((row, index) => {
		text(page, font, row.description, 53, 354, additionBottoms[index]!, 6)
		amount(page, font, amountValue(row.amount), 411.7, 181.8, additionBottoms[index]!)
	})
	amount(page, font, computed.reconciliationIncomeBeforeDeductions, 411.7, 181.8, 776.9)
	const nonTaxableBottoms = [803.8, 820.1]
	data.reconciliationNonTaxable.slice(0, 2).forEach((row, index) => {
		text(page, font, row.description, 53, 354, nonTaxableBottoms[index]!, 6)
		amount(page, font, amountValue(row.amount), 411.7, 181.8, nonTaxableBottoms[index]!)
	})
	const specialReconBottoms = [846.5, 862.8]
	data.reconciliationSpecialDeductions.slice(0, 2).forEach((row, index) => {
		text(page, font, row.description, 53, 354, specialReconBottoms[index]!, 6)
		amount(page, font, amountValue(row.amount), 411.7, 181.8, specialReconBottoms[index]!)
	})
	amount(page, font, computed.reconciliationTotalDeductions, 411.7, 181.8, 878.3)
	amount(page, font, computed.reconciliationTaxableIncome, 411.7, 181.8, 895.2)
}

export async function buildFilledBir1702Ex(data: Bir1702ExFormData, templateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, true)
	let sourceBytes: ArrayBuffer
	if (templateBytes) {
		sourceBytes = templateBytes
	} else {
		sourceBytes = await fetch(BIR_1702_EX_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 1702-EX template could not be loaded.")
			return response.arrayBuffer()
		})
	}
	const source = await PDFDocument.load(sourceBytes)
	const output = await PDFDocument.create()
	const pages = await output.copyPages(source, source.getPageIndices())
	pages.forEach(page => output.addPage(page))
	const font = await output.embedFont(StandardFonts.Helvetica)
	drawPageOne(output.getPage(0), font, data)
	drawPageTwo(output.getPage(1), font, data)
	drawPageThree(output.getPage(2), font, data)
	output.setTitle("BIR Form No. 1702-EX - Annual Income Tax Return")
	output.setSubject("January 2018 ENCS")
	output.setCreator("Quanby Accounting")
	output.setProducer("Quanby Accounting")
	return output.save({ useObjectStreams: false })
}

export function pdf1702ExDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!)
	return `data:application/pdf;base64,${btoa(binary)}`
}

export function pdf1702ExBlobFromBytes(bytes: Uint8Array) {
	return new Blob([bytes as BlobPart], { type: "application/pdf" })
}
