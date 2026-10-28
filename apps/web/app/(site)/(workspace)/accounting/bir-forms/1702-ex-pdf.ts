import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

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
	pdfTinDigits,
	type PdfCharacterRow,
} from "./pdf-character-cells"

export const BIR_1702_EX_TEMPLATE_URL = "/bir-forms/1702-EX-Jan-2018-ENCS-v2.pdf"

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

function baseline(font: PDFFont, size: number, fieldBottom: number, pageHeight = 936) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return pageHeight - fieldBottom + BOTTOM_GAP + descender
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
		y: baseline(font, fitted.size, fieldBottom, page.getHeight()),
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
	const y = baseline(font, size, fieldBottom, page.getHeight())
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

/** Replace the five template branch zeros inside their cells; keep all cell dividers. */
export function taxpayerTinCharacters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly Cell[],
	bottom: number,
	printedBranchTop = bottom - 14.8,
	printedBranchBottom = bottom - 0.3
) {
	for (const [left, right] of cells.slice(9))
		coverTemplateValue(
			page,
			left + 0.7,
			printedBranchTop - 0.2,
			right - 0.7,
			printedBranchBottom + 0.2
		)
	characters(page, font, pdfTinDigits(value), cells, bottom, 9)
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
	drawPdfCharacterRows(
		page,
		font,
		value,
		rowBottoms.map(fieldBottom => ({ left, right, columns, fieldBottom })),
		{ size: 7, bottomGap: BOTTOM_GAP, overflow: "fit" }
	)
}

export function characterRows(
	page: PDFPage,
	font: PDFFont,
	value: string,
	rows: readonly PdfCharacterRow[]
) {
	drawPdfCharacterRows(page, font, value, rows, {
		size: 7,
		bottomGap: BOTTOM_GAP,
		overflow: "error",
	})
}

export function percentageDigits(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	bottom: number,
	decimalLeft?: number,
	decimalRight?: number
) {
	if (!value.trim()) return
	const numeric = Number(value.replace(/[% ,]/g, ""))
	if (!Number.isFinite(numeric)) return
	const [whole = "0", fraction = "0"] = numeric
		.toFixed(decimalLeft === undefined ? 0 : 1)
		.split(".")
	const cells = equalCells(left, right, Math.round((right - left) / 15.12))
	characters(page, font, whole, cells.slice(-whole.length), bottom, 7.2)
	if (decimalLeft !== undefined && decimalRight !== undefined)
		characters(page, font, fraction, [[decimalLeft, decimalRight]], bottom, 7.2)
}

export function dateCharacters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	bottom: number
) {
	const cells = equalCells(left, right, 10)
	const digits = dateText(value)
	for (const [index, character] of [...digits].entries()) {
		if (character === "/") continue
		characters(page, font, character, [cells[index]!], bottom, 7.2, false)
	}
}

/** Cover default values printed in editable fields without removing the field rules. */
export function coverTemplateValue(
	page: PDFPage,
	left: number,
	top: number,
	right: number,
	bottom: number,
	shade = 1
) {
	page.drawRectangle({
		x: left,
		y: page.getHeight() - bottom,
		width: right - left,
		height: bottom - top,
		color: rgb(shade, shade, shade),
		borderWidth: 0,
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
	const ascent = font.heightAtSize(size, { descender: false })
	page.drawText("X", {
		x: left + (right - left - font.widthOfTextAtSize("X", size)) / 2,
		y: page.getHeight() - boxBottom + (11.88 - ascent) / 2,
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
			[{ left: 18.84, right: 133.44, columns: 8, fieldBottom: particularsBottom }],
			{ size: 5.2, bottomGap: BOTTOM_GAP }
		)
	}
	drawPdfCharacterRows(
		page,
		font,
		row.draweeBank,
		[{ left: 133.1, right: 205.13, columns: 5, fieldBottom }],
		{ size: 5.4, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		row.number,
		[{ left: 205.13, right: 306.05, columns: 7, fieldBottom }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(row.date).replace(/\D/g, ""),
		[{ left: 306.05, right: 421.27, columns: 8, fieldBottom }],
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
	coverTemplateValue(page, 550.5, 480.5, 590, 495.5)
	check(page, font, data.periodType === "calendar", 49.8, 63.24, 144.24)
	check(page, font, data.periodType === "fiscal", 106.08, 119.52, 143.88)
	characters(page, font, data.yearEndedMonth, equalCells(33.84, 60.6, 2), 167.4)
	characters(page, font, data.yearEndedYear.slice(-2), equalCells(82.56, 108.72, 2), 167.4)
	check(page, font, data.amendedReturn === "yes", 160.32, 173.64, 160.08)
	check(page, font, data.amendedReturn === "no", 203.28, 216.72, 160.08)
	check(page, font, data.shortPeriodReturn === "yes", 256.08, 269.4, 160.08)
	check(page, font, data.shortPeriodReturn === "no", 299.4, 312.72, 160.08)
	check(page, font, data.atc === "IC011", 562.5, 576.5, 150.62)
	check(page, font, data.atc === "IC021", 562.5, 576.5, 163.46)

	taxpayerTinCharacters(page, font, data.taxpayerTin, pageOneTinCells(), 202.22, 187.73, 201.77)
	characters(page, font, data.rdoCode, equalCells(548.74, 593.52, 3), 202.22)
	characterGrid(page, font, data.registeredName, 18.84, 593.52, 38, [232.46, 251.9, 271.37])
	characterRows(page, font, data.registeredAddress, [
		{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 301.61 },
		{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 320.93 },
		{ left: 18.84, right: 472.78, columns: 30, fieldBottom: 340.37 },
	])
	characters(page, font, data.zipCode, equalCells(533.5, 593.52, 4), 340.37)
	dateCharacters(page, font, data.dateOfIncorporation, 184.56, 336.43, 359.81)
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
	check(page, font, data.deductionMethod === "itemized", 134.16, 147.6, 395.16)
	check(page, font, data.deductionMethod === "osd", 277.92, 291.24, 396.12)
	characterGrid(page, font, data.legalBasisOfExemption, 18.72, 229.97, 14, [430.49])
	characterGrid(page, font, data.investmentPromotionAgency, 230.45, 593.52, 24, [430.49])
	characterGrid(page, font, data.registeredActivity, 18.72, 275.45, 17, [461.83])
	characters(
		page,
		font,
		dateText(data.reliefEffectivityFrom),
		equalCells(321.53, 442.27, 8),
		461.83,
		7
	)
	characters(
		page,
		font,
		dateText(data.reliefEffectivityTo),
		equalCells(473.14, 593.52, 8),
		461.83,
		7
	)

	const partTwo = [
		computed.taxDue,
		computed.totalTaxCredits,
		computed.overpayment,
		amountValue(data.compromisePenalty),
		computed.totalAmountPayable,
	]
	const partTwoBottoms = [496.8, 516.1, 535.5, 555, 574.3]
	partTwo.forEach((value, index) => amount(page, font, value, 411.7, 181.8, partTwoBottoms[index]!))
	check(page, font, data.overpaymentDisposition === "refund", 36.24, 49.68, 598.68)
	check(page, font, data.overpaymentDisposition === "tcc", 129.6, 142.92, 598.56)
	check(page, font, data.overpaymentDisposition === "carryover", 336.48, 349.8, 598.68)

	characters(page, font, data.numberOfAttachments, equalCells(533.74, 578.74, 3), 685.06)
	text(page, font, data.president.name, 18.84, 256.97, 672, 6.8, "center")
	text(page, font, data.treasurer.name, 275.81, 243.05, 672, 6.8, "center")
	text(page, font, data.president.title, 93.5, 81.5, 697.5, 5.2)
	text(page, font, pdfTinDigits(data.president.tin), 195.5, 80.31, 697.5, 5.2, "center")
	text(page, font, data.treasurer.title, 351.3, 78.5, 697.5, 5.2)
	text(page, font, pdfTinDigits(data.treasurer.tin), 453.5, 65.36, 697.5, 5.2, "center")

	const paymentBottoms = [743.26, 762.7, 782.02, 812.28]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		drawPaymentCharacterCells(page, font, row, bottom, index === 3 ? 812.28 : undefined)
		drawPdfWholeAmountCells(
			page,
			font,
			Math.round(amountValue(row.amount)).toString(),
			{ left: 421.99, right: 593.88, columns: 12, fieldBottom: bottom },
			{ size: 7, bottomGap: BOTTOM_GAP }
		)
	})
	text(page, font, data.machineValidationDetails, 18.84, 401.91, 855, 5.8)
	text(page, font, data.receivingOfficeDetails, 420.75, 172.77, 855, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702ExFormData) {
	const computed = calculateBir1702Ex(data)
	coverTemplateValue(page, 551.8, 512.5, 591.3, 527.5)
	taxpayerTinCharacters(
		page,
		font,
		data.taxpayerTin,
		equalCells(18.84, 230.64, 14),
		181.8,
		165.77,
		179.81
	)
	characterGrid(page, font, data.registeredName, 230.64, 593.52, 24, [181.8])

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
	taxpayerTinCharacters(
		page,
		font,
		data.taxpayerTin,
		equalCells(18.72, 229.97, 14),
		125.78,
		111.17,
		125.21
	)
	characterGrid(page, font, data.registeredName, 230.45, 594.12, 24, [125.78])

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
		text(page, font, row.description, 33.24, 221.96, bottom, 6)
		text(page, font, row.legalBasis, 266, 140.9, bottom, 6, "center")
		amount(page, font, amountValue(row.amount), 412.75, 180.77, bottom)
	})
	amount(page, font, computed.totalSpecialDeductions, 412.75, 180.77, 686.7)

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
	output.setCreator("Quanby Computerized Accounting System")
	output.setProducer("Quanby Computerized Accounting System")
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
