import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amount,
	characterGrid,
	characters,
	check,
	dateText,
	drawPaymentCharacterCells,
	equalCells,
	pageOneTinCells,
	text,
	tinCells,
} from "./1702-ex-pdf"
import {
	amountValue,
	calculateBir1702Rt,
	ORDINARY_DEDUCTION_FIELDS,
	type Bir1702RtFormData,
} from "./1702-rt-model"
import { editableTinDigits } from "./pdf-character-cells"

export const BIR_1702_RT_TEMPLATE_URL = "/bir-forms/1702-RT-Jan-2018-ENCS-Final-v3.pdf"

function drawHeader(page: PDFPage, font: PDFFont, data: Bir1702RtFormData, bottom: number) {
	characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(23.4, 224.9, 14), bottom)
	characterGrid(page, font, data.registeredName, 235.7, 588.8, 23, [bottom])
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	check(page, font, data.periodType === "calendar", 49.8, 63.2, 135)
	check(page, font, data.periodType === "fiscal", 106.1, 119.5, 135)
	characters(page, font, data.yearEndedMonth, equalCells(33.8, 60.6, 2), 160)
	characters(page, font, data.yearEndedYear.slice(-2), equalCells(82.6, 108.7, 2), 160)
	check(page, font, data.amendedReturn === "yes", 160.3, 173.6, 151)
	check(page, font, data.amendedReturn === "no", 203.3, 216.7, 151)
	check(page, font, data.shortPeriodReturn === "yes", 256.1, 269.4, 151)
	check(page, font, data.shortPeriodReturn === "no", 299.4, 312.7, 151)
	check(page, font, true, 562.5, 576.5, 141.5)

	characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 198.9)
	characters(page, font, data.rdoCode, equalCells(548.7, 593.5, 3), 198.9)
	characterGrid(page, font, data.registeredName, 23.4, 588.8, 38, [221.7, 241.1, 260.4, 278.7])
	characterGrid(page, font, data.registeredAddress, 23.4, 588.8, 38, [290.7, 310.1, 329.6, 348.9])
	characters(page, font, data.zipCode, equalCells(548.7, 593.5, 4), 348.9)
	characters(page, font, dateText(data.dateOfIncorporation), equalCells(184.6, 336.7, 8), 368.3)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		427.2,
		593.5,
		11,
		[368.3]
	)
	characterGrid(page, font, data.emailAddress, 108.7, 593.5, 32, [379.1])
	check(page, font, data.deductionMethod === "itemized", 134.2, 149.3, 384.9)
	check(page, font, data.deductionMethod === "osd", 275.8, 290.9, 384.9)

	const partTwo = [
		computed.taxDue,
		computed.totalTaxCredits,
		computed.netTaxPayable,
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise),
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const bottoms = [429.9, 449.2, 468.7, 498.9, 518.4, 537.7, 557.1, 576.5]
	partTwo.forEach((value, index) => amount(page, font, value, 411.7, 181.8, bottoms[index]!))
	check(page, font, data.overpaymentDisposition === "refund", 36.2, 49.7, 593.7)
	check(page, font, data.overpaymentDisposition === "tcc", 129.6, 142.9, 593.7)
	check(page, font, data.overpaymentDisposition === "carryover", 336.5, 349.8, 593.7)

	characters(page, font, data.numberOfAttachments, equalCells(518.9, 593.5, 5), 679.9)
	text(page, font, data.president.name, 23.4, 247, 676, 6.8, "center")
	text(page, font, data.treasurer.name, 281.1, 231.9, 676, 6.8, "center")
	text(page, font, data.president.title, 93.5, 81.5, 704.4, 5.2)
	characters(
		page,
		font,
		editableTinDigits(data.president.tin),
		equalCells(195.5, 275.2, 9),
		704.4,
		5.8
	)
	text(page, font, data.treasurer.title, 351.3, 78.5, 704.4, 5.2)
	characters(
		page,
		font,
		editableTinDigits(data.treasurer.tin),
		equalCells(453.5, 517.9, 9),
		704.4,
		5.4
	)

	const paymentBottoms = [750.1, 769.5, 788.9, 811.8]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		drawPaymentCharacterCells(page, font, row, bottom, index === 3 ? 811.8 : undefined)
		amount(page, font, amountValue(row.amount), 426.9, 162.3, bottom)
	})
	text(page, font, data.machineValidationDetails, 23.4, 392.7, 850.1, 5.8)
	text(page, font, data.receivingOfficeDetails, 426.9, 162.3, 850.1, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	drawHeader(page, font, data, 174.1)
	const values = [
		amountValue(data.sales),
		amountValue(data.salesReturns),
		computed.netSales,
		amountValue(data.costOfSales),
		computed.grossIncomeFromOperation,
		amountValue(data.otherTaxableIncome),
		computed.totalTaxableIncome,
		computed.totalOrdinaryDeductions,
		computed.totalSpecialDeductions,
		computed.totalNolcoApplied,
		computed.totalItemizedDeductions,
		computed.optionalStandardDeduction,
		computed.netTaxableIncome,
		computed.normalIncomeTax,
		computed.mcitDue,
		computed.taxDue,
		amountValue(data.priorYearExcessCredits),
		amountValue(data.previousQuarterMcitPayments),
		amountValue(data.previousQuarterRegularPayments),
		computed.excessMcitAppliedCurrentYear,
		amountValue(data.previousQuarterWithheld),
		amountValue(data.fourthQuarterWithheld),
		amountValue(data.foreignTaxCredits),
		amountValue(data.previouslyFiledPayment),
		amountValue(data.specialTaxCredits),
		amountValue(data.otherTaxCreditAAmount),
		amountValue(data.otherTaxCreditBAmount),
		computed.totalTaxCredits,
		computed.netTaxPayable,
		computed.specialDeductionTaxRelief,
		amountValue(data.specialTaxCredits),
		computed.totalTaxRelief,
	]
	const bottoms = [
		204.9, 224.2, 243.6, 263.1, 282.4, 301.9, 321.3, 351.5, 370.9, 390.3, 409.7, 441.1, 460.5,
		498.2, 517.5, 537, 567.2, 586.6, 606, 625.4, 644.9, 664.2, 683.6, 703.1, 722.4, 745.3, 764.6,
		791.5, 810.8, 845.8, 865.2, 885.6,
	]
	values.forEach((value, index) => amount(page, font, value, 411.7, 181.8, bottoms[index]!))
	text(page, font, data.applicableIncomeTaxRate, 548.7, 44.8, 478.8, 7, "right")
	text(page, font, data.otherTaxCreditADescription, 48.1, 349.2, 745.3, 6.4)
	text(page, font, data.otherTaxCreditBDescription, 48.1, 349.2, 764.6, 6.4)
}

function drawPageThree(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	drawHeader(page, font, data, 125.2)
	const ordinaryBottoms = [
		167.8, 187.2, 206.7, 226, 245.4, 264.9, 284.2, 303.6, 323.1, 342.4, 361.9, 381.2, 400.6, 420,
		439.4, 458.8, 489.1, 508.5, 527.8, 547.3, 566.7, 586, 605.5, 624.9, 644.3,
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
	amount(page, font, computed.totalOrdinaryDeductions, 411.7, 181.8, 663.7)
	const specialBottoms = [709.4, 728.9, 748.3, 767.6]
	data.specialDeductions.slice(0, 4).forEach((row, index) => {
		const bottom = specialBottoms[index]!
		text(page, font, row.description, 23.4, 231.8, bottom, 6)
		text(page, font, row.legalBasis, 266, 140.9, bottom, 6, "center")
		amount(page, font, amountValue(row.amount), 417.7, 171.1, bottom)
	})
	amount(page, font, computed.totalSpecialDeductions, 417.7, 171.1, 787.1)
}

function drawPageFour(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	drawHeader(page, font, data, 125.2)
	amount(page, font, computed.totalTaxableIncome, 411.7, 181.8, 156)
	amount(page, font, computed.totalOrdinaryDeductions, 411.7, 181.8, 175.3)
	amount(page, font, computed.currentNetOperatingLoss, 411.7, 181.8, 195.7)

	const nolcoFirstBottoms = [249.7, 269.1, 288.5, 308.9]
	const nolcoSecondBottoms = [365, 384.4, 403.9, 423.2]
	data.nolcoRows.slice(0, 4).forEach((row, index) => {
		text(page, font, row.yearIncurred, 48.1, 80, nolcoFirstBottoms[index]!, 6.4, "center")
		amount(page, font, amountValue(row.amount), 138.7, 120, nolcoFirstBottoms[index]!)
		amount(page, font, amountValue(row.appliedPreviousYears), 269, 128, nolcoFirstBottoms[index]!)
		amount(page, font, amountValue(row.expired), 23.4, 176, nolcoSecondBottoms[index]!)
		amount(page, font, amountValue(row.appliedCurrentYear), 210, 196, nolcoSecondBottoms[index]!)
		const balance =
			amountValue(row.amount) -
			amountValue(row.appliedPreviousYears) -
			amountValue(row.expired) -
			amountValue(row.appliedCurrentYear)
		amount(page, font, balance, 417.7, 171.1, nolcoSecondBottoms[index]!)
	})
	amount(page, font, computed.totalNolcoApplied, 229.8, 177, 443.6)

	const mcitFirstBottoms = [489.4, 508.8, 528.2]
	const mcitSecondBottoms = [595, 614.5, 633.9]
	data.mcitRows.slice(0, 3).forEach((row, index) => {
		text(page, font, row.year, 23.4, 86, mcitFirstBottoms[index]!, 6.4, "center")
		amount(page, font, amountValue(row.normalIncomeTax), 120, 156, mcitFirstBottoms[index]!)
		amount(page, font, amountValue(row.mcit), 286, 115, mcitFirstBottoms[index]!)
		const excess = Math.max(0, amountValue(row.mcit) - amountValue(row.normalIncomeTax))
		amount(page, font, excess, 412.8, 180.7, mcitFirstBottoms[index]!)
		amount(page, font, amountValue(row.appliedPreviousYears), 23.4, 176, mcitSecondBottoms[index]!)
		amount(page, font, amountValue(row.expired), 210, 115, mcitSecondBottoms[index]!)
		amount(page, font, amountValue(row.appliedCurrentYear), 335, 82, mcitSecondBottoms[index]!)
		amount(
			page,
			font,
			excess -
				amountValue(row.appliedPreviousYears) -
				amountValue(row.expired) -
				amountValue(row.appliedCurrentYear),
			427.9,
			160.9,
			mcitSecondBottoms[index]!
		)
	})
	amount(page, font, computed.excessMcitAppliedCurrentYear, 335, 82, 654.3)

	amount(page, font, amountValue(data.reconciliationNetIncome), 411.7, 181.8, 689.3)
	const additionBottoms = [719.5, 738.8]
	data.reconciliationAdditions.slice(0, 2).forEach((row, index) => {
		text(page, font, row.description, 53, 354, additionBottoms[index]!, 6)
		amount(page, font, amountValue(row.amount), 411.7, 181.8, additionBottoms[index]!)
	})
	amount(page, font, computed.reconciliationTotalAdditions, 411.7, 181.8, 758.3)
	const nonTaxableBottoms = [788.5, 807.9]
	data.reconciliationNonTaxable.slice(0, 2).forEach((row, index) => {
		text(page, font, row.description, 53, 354, nonTaxableBottoms[index]!, 6)
		amount(page, font, amountValue(row.amount), 411.7, 181.8, nonTaxableBottoms[index]!)
	})
	const specialBottoms = [838.2, 857.5]
	data.reconciliationSpecialDeductions.slice(0, 2).forEach((row, index) => {
		text(page, font, row.description, 53, 354, specialBottoms[index]!, 6)
		amount(page, font, amountValue(row.amount), 411.7, 181.8, specialBottoms[index]!)
	})
	amount(page, font, computed.reconciliationTotalDeductions, 411.7, 181.8, 877)
	amount(page, font, computed.reconciliationTaxableIncome, 411.7, 181.8, 897.4)
}

export async function buildFilledBir1702Rt(data: Bir1702RtFormData, templateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, true)
	let sourceBytes: ArrayBuffer
	if (templateBytes) sourceBytes = templateBytes
	else {
		sourceBytes = await fetch(BIR_1702_RT_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 1702-RT template could not be loaded.")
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
	drawPageFour(output.getPage(3), font, data)
	output.setTitle("BIR Form No. 1702-RT - Annual Income Tax Return")
	output.setSubject("January 2018 ENCS")
	output.setCreator("Quanby Accounting")
	return output.save({ useObjectStreams: false })
}

export function pdf1702RtDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!)
	return `data:application/pdf;base64,${btoa(binary)}`
}

export function pdf1702RtBlobFromBytes(bytes: Uint8Array) {
	return new Blob([bytes as BlobPart], { type: "application/pdf" })
}
