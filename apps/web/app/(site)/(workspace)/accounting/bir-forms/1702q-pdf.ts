import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import { characterGrid, drawPaymentCharacterCells } from "./1702-ex-pdf"
import {
	calculateBir1702Q,
	type Bir1702QFormData,
	type DeclarationScheduleInput,
} from "./1702q-model"
import { drawPdfWholeAmountCells, editableTinDigits } from "./pdf-character-cells"

export const BIR_1702Q_TEMPLATE_URL = "/bir-forms/1702Q-2018ENCS-final2.pdf"

const PAGE_HEIGHT = 936
const BOTTOM_GAP = 2.25
type Cell = readonly [number, number]

function equalCells(left: number, right: number, count: number): Cell[] {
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

function text(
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

function characters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly Cell[],
	fieldBottom: number,
	size = 7.2
) {
	const normalized = value.replace(/\D/g, "").slice(0, cells.length)
	const y = baseline(font, size, fieldBottom)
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

function check(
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
		y: baseline(font, size, boxBottom) - 0.7,
		font,
		size,
	})
}

function amount(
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
		{ size: 7, bottomGap: BOTTOM_GAP }
	)
}

function dateText(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
}

function tinCells(left: number, right: number) {
	const gap = 3
	const groupWidth = (right - left - gap * 3) / 4
	const cells: Cell[] = []
	for (let group = 0; group < 4; group += 1) {
		const groupLeft = left + group * (groupWidth + gap)
		cells.push(...equalCells(groupLeft, groupLeft + groupWidth, group === 3 ? 5 : 3))
	}
	return cells
}

function pageOneTinCells(): Cell[] {
	return [
		...equalCells(215.3, 260.3, 3),
		...equalCells(276.1, 321.1, 3),
		...equalCells(336.7, 381.7, 3),
		...equalCells(397.3, 472.7, 5),
	]
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1702QFormData) {
	const computed = calculateBir1702Q(data)

	check(page, font, data.periodType === "calendar", 49.8, 63.2, 135)
	check(page, font, data.periodType === "fiscal", 106.1, 119.5, 135)
	characters(page, font, data.yearEndedMonth, equalCells(33.8, 60.6, 2), 161.1)
	characters(page, font, data.yearEndedYear.slice(-2), equalCells(82.6, 108.7, 2), 161.1)
	const quarterBoxes = {
		first: [155.4, 168.7],
		second: [182.8, 196.2],
		third: [211.8, 225.2],
	} as const
	const quarter = quarterBoxes[data.quarter]
	check(page, font, true, quarter[0], quarter[1], 150.5)
	check(page, font, data.amendedReturn === "yes", 256.1, 269.4, 152)
	check(page, font, data.amendedReturn === "no", 299.4, 312.7, 152)
	const atcCode = data.atc.match(/[A-Z]{2}\d{3}/)?.[0] ?? data.atc
	const atcDescription = data.atc.replace(atcCode, "").replace(/^[\s-]+/, "")
	text(page, font, atcCode, 355.2, 35.5, 155.3, 6.4, "center")
	text(page, font, atcDescription, 404.6, 146.4, 155.3, 5.2)

	characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 195.4)
	characters(page, font, data.rdoCode, equalCells(533.7, 578.7, 3), 195.4)
	characterGrid(page, font, data.registeredName, 23.4, 588.8, 38, [244])
	characterGrid(page, font, data.registeredAddress, 23.4, 471.4, 28, [274, 292.4])
	characters(page, font, data.zipCode, equalCells(533.7, 593.5, 4), 292.4)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		23.4,
		179.4,
		11,
		[315.2]
	)
	characterGrid(page, font, data.emailAddress, 190.2, 588.8, 26, [315.2])
	check(page, font, data.deductionMethod === "itemized", 135.7, 149.2, 338)
	check(page, font, data.deductionMethod === "osd", 352, 365.4, 338)
	check(page, font, data.availingTaxRelief === "yes", 178.8, 192.2, 356.3)
	check(page, font, data.availingTaxRelief === "no", 220.8, 234.1, 356.3)
	text(page, font, data.taxReliefBasis, 281.2, 307.6, 360.9, 7)

	const partTwo = [
		computed.incomeTaxDueRegular,
		Number(data.unexpiredPriorYearMcit.replaceAll(",", "")) || 0,
		computed.balanceRegularIncomeTax,
		computed.incomeTaxDueSpecial,
		computed.aggregateIncomeTaxDue,
		computed.totalCredits,
		computed.netTaxPayable,
		Number(data.surcharge.replaceAll(",", "")) || 0,
		Number(data.interest.replaceAll(",", "")) || 0,
		Number(data.compromise.replaceAll(",", "")) || 0,
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const partTwoBottoms = [
		397, 416.3, 435.8, 455.2, 474.6, 494, 513.4, 532.8, 552.2, 571.6, 591, 611.4,
	]
	partTwo.forEach((value, index) => amount(page, font, value, 411.7, 181.8, partTwoBottoms[index]!))

	characters(page, font, data.numberOfAttachments, equalCells(518.9, 593.5, 5), 685.5)
	text(page, font, data.president.name, 23.4, 247, 685.5, 6.8, "center")
	text(page, font, data.treasurer.name, 281.1, 231.9, 685.5, 6.8, "center")
	text(page, font, data.president.title, 63, 25.3, 707.4, 4.6, "right")
	characters(page, font, data.president.tin, tinCells(93.5, 275.2), 710, 6.4)
	text(page, font, data.treasurer.title, 321, 25.2, 707.4, 4.6, "right")
	characters(page, font, data.treasurer.tin, tinCells(351.3, 517.9), 710, 6.4)

	const paymentBottoms = [758, 777.5, 796.8, 828.2]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		drawPaymentCharacterCells(page, font, row, bottom, index === 3 ? 820.8 : undefined)
		amount(page, font, Number(row.amount.replaceAll(",", "")) || 0, 426.9, 162.3, bottom)
	})
	text(page, font, data.machineValidationDetails, 23.4, 392.7, 904.7, 6)
	text(page, font, data.receivingOfficeDetails, 426.9, 162.3, 904.7, 5.7)
}

function drawDeclarationColumns(
	page: PDFPage,
	font: PDFFont,
	input: DeclarationScheduleInput,
	computed: ReturnType<typeof calculateBir1702Q>["exempt"],
	x: number,
	width: number
) {
	const values = [
		Number(input.sales.replaceAll(",", "")) || 0,
		Number(input.costOfSales.replaceAll(",", "")) || 0,
		computed.grossIncomeFromOperation,
		Number(input.nonOperatingIncome.replaceAll(",", "")) || 0,
		computed.totalGrossIncome,
		Number(input.deductions.replaceAll(",", "")) || 0,
		computed.taxableIncomeThisQuarter,
		Number(input.previousQuarterTaxableIncome.replaceAll(",", "")) || 0,
		computed.totalTaxableIncomeToDate,
	]
	const bottoms = [153.6, 170.8, 187.8, 205, 222, 239.2, 256.2, 273.4, 290.5]
	values.forEach((value, index) => amount(page, font, value, x, width, bottoms[index]!))
	text(page, font, input.applicableRate, x, width, 308.7, 7, "right")
	amount(page, font, computed.incomeTaxDue, x, width, 325.9)
	amount(page, font, Number(input.shareOtherAgencies.replaceAll(",", "")) || 0, x, width, 344.1)
	amount(page, font, computed.netIncomeTaxDue, x, width, 361.3)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702QFormData) {
	const computed = calculateBir1702Q(data)
	characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(23.4, 224.9, 14), 102.1)
	characterGrid(page, font, data.registeredName, 235.7, 588.8, 23, [102.1])

	drawDeclarationColumns(page, font, data.schedule1Exempt, computed.exempt, 230.8, 180.9)
	drawDeclarationColumns(page, font, data.schedule1Special, computed.special, 412.8, 180.7)

	const regularInputs = data.schedule2Regular
	const regularValues = [
		Number(regularInputs.sales.replaceAll(",", "")) || 0,
		Number(regularInputs.costOfSales.replaceAll(",", "")) || 0,
		computed.regular.grossIncomeFromOperation,
		Number(regularInputs.nonOperatingIncome.replaceAll(",", "")) || 0,
		computed.regular.totalGrossIncome,
		data.deductionMethod === "itemized"
			? Number(regularInputs.itemizedDeductions.replaceAll(",", "")) || 0
			: computed.regular.optionalStandardDeduction,
		computed.regular.taxableIncomeThisQuarter,
		Number(regularInputs.previousQuarterTaxableIncome.replaceAll(",", "")) || 0,
		computed.regular.totalTaxableIncomeToDate,
	]
	const regularBottoms = [395.6, 412.7, 429.8, 446.9, 464, 481, 498.2, 515.2, 532.4]
	regularValues.forEach((value, index) =>
		amount(page, font, value, 411.7, 181.8, regularBottoms[index]!)
	)
	text(page, font, regularInputs.applicableRate, 411.7, 181.8, 549.4, 7, "right")
	amount(page, font, computed.regular.incomeTaxDueOtherThanMcit, 411.7, 181.8, 566.6)
	amount(page, font, computed.mcit.minimumCorporateIncomeTax, 411.7, 181.8, 583.6)
	amount(page, font, computed.regular.incomeTaxDue, 411.7, 181.8, 601.4)

	const mcitInputs = data.schedule3Mcit
	const mcitValues = [
		Number(mcitInputs.firstQuarterGrossIncome.replaceAll(",", "")) || 0,
		Number(mcitInputs.secondQuarterGrossIncome.replaceAll(",", "")) || 0,
		Number(mcitInputs.thirdQuarterGrossIncome.replaceAll(",", "")) || 0,
		computed.mcit.totalGrossIncome,
	]
	const mcitBottoms = [635.3, 652.3, 669.5, 686.5]
	mcitValues.forEach((value, index) => amount(page, font, value, 411.7, 181.8, mcitBottoms[index]!))
	text(page, font, mcitInputs.rate, 411.7, 181.8, 704.7, 7, "right")
	amount(page, font, computed.mcit.minimumCorporateIncomeTax, 411.7, 181.8, 722.9)

	const credits = data.schedule4Credits
	const creditValues = [
		Number(credits.priorYearExcessCredits.replaceAll(",", "")) || 0,
		Number(credits.previousQuarterTaxPayments.replaceAll(",", "")) || 0,
		Number(credits.previousQuarterMcitPayments.replaceAll(",", "")) || 0,
		Number(credits.previousQuarterWithheld.replaceAll(",", "")) || 0,
		Number(credits.currentQuarterWithheld.replaceAll(",", "")) || 0,
		Number(credits.previouslyFiledPayment.replaceAll(",", "")) || 0,
	]
	const creditBottoms = [756.6, 773.7, 790.8, 807.9, 825, 842.2]
	creditValues.forEach((value, index) =>
		amount(page, font, value, 411.7, 181.8, creditBottoms[index]!)
	)
	text(page, font, credits.otherCreditADescription, 48.1, 349.2, 871.2, 6.4)
	amount(
		page,
		font,
		Number(credits.otherCreditAAmount.replaceAll(",", "")) || 0,
		411.7,
		181.8,
		871.2
	)
	text(page, font, credits.otherCreditBDescription, 48.1, 349.2, 888.4, 6.4)
	amount(
		page,
		font,
		Number(credits.otherCreditBAmount.replaceAll(",", "")) || 0,
		411.7,
		181.8,
		888.4
	)
	amount(page, font, computed.totalCredits, 411.7, 181.8, 905.4)
}

export async function buildFilledBir1702Q(data: Bir1702QFormData, templateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, true)
	let sourceBytes: ArrayBuffer
	if (templateBytes) {
		sourceBytes = templateBytes
	} else {
		sourceBytes = await fetch(BIR_1702Q_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 1702Q template could not be loaded.")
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
	output.setTitle("BIR Form No. 1702Q - Quarterly Income Tax Return")
	output.setSubject("January 2018 ENCS")
	output.setCreator("Quanby Accounting")
	output.setProducer("Quanby Accounting")
	return output.save({ useObjectStreams: false })
}

export function pdf1702QDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!)
	return `data:application/pdf;base64,${btoa(binary)}`
}

export function pdf1702QBlobFromBytes(bytes: Uint8Array) {
	return new Blob([bytes as BlobPart], { type: "application/pdf" })
}
