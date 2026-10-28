import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amount,
	characterGrid,
	characterRows,
	characters,
	check,
	dateCharacters,
	drawPaymentCharacterCells,
	equalCells,
	pageOneTinCells,
	percentageDigits,
	taxpayerTinCharacters,
	text,
} from "./1702-ex-pdf"
import {
	amountValue,
	calculateBir1702Rt,
	ORDINARY_DEDUCTION_FIELDS,
	type Bir1702RtFormData,
} from "./1702-rt-model"
import { drawPdfWholeAmountCells, pdfTinDigits } from "./pdf-character-cells"

export const BIR_1702_RT_TEMPLATE_URL = "/bir-forms/1702-RT-Jan-2018-ENCS-Final-v3.pdf"

function drawHeader(page: PDFPage, font: PDFFont, data: Bir1702RtFormData, bottom: number) {
	taxpayerTinCharacters(
		page,
		font,
		data.taxpayerTin,
		equalCells(18.72, 230.09, 14),
		bottom,
		bottom > 150 ? 154.25 : 105.41,
		bottom > 150 ? 168.29 : 119.45
	)
	characterGrid(page, font, data.registeredName, 230.57, 593.52, 24, [bottom])
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	check(page, font, data.periodType === "calendar", 49.8, 63.24, 140.76)
	check(page, font, data.periodType === "fiscal", 106.08, 119.52, 140.4)
	characters(page, font, data.yearEndedMonth, equalCells(33.84, 60.6, 2), 163.92)
	characters(page, font, data.yearEndedYear.slice(-2), equalCells(82.56, 108.72, 2), 164.04)
	check(page, font, data.amendedReturn === "yes", 160.32, 173.64, 156.6)
	check(page, font, data.amendedReturn === "no", 203.28, 216.72, 156.6)
	check(page, font, data.shortPeriodReturn === "yes", 256.08, 269.4, 156.6)
	check(page, font, data.shortPeriodReturn === "no", 299.4, 312.72, 156.6)
	check(page, font, true, 562.5, 576.5, 147.14)

	taxpayerTinCharacters(page, font, data.taxpayerTin, pageOneTinCells(), 198.86, 184.25, 198.29)
	characters(page, font, data.rdoCode, equalCells(533.74, 578.74, 3), 198.86)
	characterGrid(page, font, data.registeredName, 18.84, 593.52, 38, [229.1, 248.42, 267.89])
	characterRows(page, font, data.registeredAddress, [
		{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 298.13 },
		{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 317.57 },
		{ left: 18.84, right: 472.78, columns: 30, fieldBottom: 336.89 },
	])
	characters(page, font, data.zipCode, equalCells(533.5, 593.52, 4), 336.89)
	dateCharacters(page, font, data.dateOfIncorporation, 184.56, 336.43, 356.33)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		427.2,
		593.5,
		11,
		[356.33]
	)
	characterGrid(page, font, data.emailAddress, 109.22, 593.52, 32, [375.77])
	check(page, font, data.deductionMethod === "itemized", 135.72, 149.16, 391.08)
	check(page, font, data.deductionMethod === "osd", 351.96, 365.4, 391.32)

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
	check(page, font, data.overpaymentDisposition === "refund", 36.24, 49.68, 600.96)
	check(page, font, data.overpaymentDisposition === "tcc", 129.6, 142.92, 600.72)
	check(page, font, data.overpaymentDisposition === "carryover", 336.48, 349.8, 600.84)

	characters(page, font, data.numberOfAttachments, equalCells(533.74, 578.74, 3), 689.5)
	text(page, font, data.president.name, 23.4, 247, 676, 6.8, "center")
	text(page, font, data.treasurer.name, 281.1, 231.9, 676, 6.8, "center")
	text(page, font, data.president.title, 93.5, 81.5, 704.4, 5.2)
	text(page, font, pdfTinDigits(data.president.tin), 195.5, 80.31, 704.4, 5.2, "center")
	text(page, font, data.treasurer.title, 351.3, 78.5, 704.4, 5.2)
	text(page, font, pdfTinDigits(data.treasurer.tin), 453.5, 65.36, 704.4, 5.2, "center")

	const paymentBottoms = [750.1, 769.54, 788.86, 819.12]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		drawPaymentCharacterCells(page, font, row, bottom, index === 3 ? 819.12 : undefined)
		drawPdfWholeAmountCells(
			page,
			font,
			amountValue(row.amount),
			{ left: 421.99, right: 593.88, columns: 12, fieldBottom: bottom },
			{ size: 7, bottomGap: 2.25 }
		)
	})
	text(page, font, data.machineValidationDetails, 23.4, 392.7, 850.1, 5.8)
	text(page, font, data.receivingOfficeDetails, 426.9, 162.3, 850.1, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	drawHeader(page, font, data, 169.94)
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
	percentageDigits(page, font, data.applicableIncomeTaxRate, 548.74, 578.98, 478.8)
	text(page, font, data.otherTaxCreditADescription, 48.1, 349.2, 745.3, 6.4)
	text(page, font, data.otherTaxCreditBDescription, 48.1, 349.2, 764.6, 6.4)
}

function drawPageThree(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	drawHeader(page, font, data, 121.1)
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
		text(page, font, row.description, 33.24, 221.96, bottom, 6)
		text(page, font, row.legalBasis, 266, 140.9, bottom, 6, "center")
		amount(page, font, amountValue(row.amount), 412.75, 180.77, bottom)
	})
	amount(page, font, computed.totalSpecialDeductions, 412.75, 180.77, 787.1)
}

function drawPageFour(page: PDFPage, font: PDFFont, data: Bir1702RtFormData) {
	const computed = calculateBir1702Rt(data)
	drawHeader(page, font, data, 121.1)
	amount(page, font, computed.totalTaxableIncome, 411.7, 181.8, 156)
	amount(page, font, computed.totalOrdinaryDeductions, 411.7, 181.8, 175.3)
	amount(page, font, computed.currentNetOperatingLoss, 411.7, 181.8, 195.7)

	const nolcoFirstBottoms = [249.7, 269.1, 288.5, 308.9]
	const nolcoSecondBottoms = [365, 384.4, 403.9, 423.2]
	data.nolcoRows.slice(0, 4).forEach((row, index) => {
		text(page, font, row.yearIncurred, 48.36, 120.98, nolcoFirstBottoms[index]!, 6.4, "center")
		amount(page, font, amountValue(row.amount), 199.96, 181.95, nolcoFirstBottoms[index]!)
		amount(
			page,
			font,
			amountValue(row.appliedPreviousYears),
			397.27,
			196.25,
			nolcoFirstBottoms[index]!
		)
		amount(page, font, amountValue(row.expired), 48.36, 181.49, nolcoSecondBottoms[index]!)
		amount(
			page,
			font,
			amountValue(row.appliedCurrentYear),
			230.81,
			180.86,
			nolcoSecondBottoms[index]!
		)
		const balance =
			amountValue(row.amount) -
			amountValue(row.appliedPreviousYears) -
			amountValue(row.expired) -
			amountValue(row.appliedCurrentYear)
		amount(page, font, balance, 412.75, 180.77, nolcoSecondBottoms[index]!)
	})
	amount(page, font, computed.totalNolcoApplied, 230.81, 180.86, 443.6)

	const mcitFirstBottoms = [489.4, 508.8, 528.2]
	const mcitSecondBottoms = [595, 614.5, 633.9]
	data.mcitRows.slice(0, 3).forEach((row, index) => {
		text(page, font, row.year, 33.24, 60.14, mcitFirstBottoms[index]!, 6.4, "center")
		amount(page, font, amountValue(row.normalIncomeTax), 94.34, 165.74, mcitFirstBottoms[index]!)
		amount(page, font, amountValue(row.mcit), 261.05, 165.86, mcitFirstBottoms[index]!)
		const excess = Math.max(0, amountValue(row.mcit) - amountValue(row.normalIncomeTax))
		amount(page, font, excess, 427.87, 165.65, mcitFirstBottoms[index]!)
		amount(
			page,
			font,
			amountValue(row.appliedPreviousYears),
			33.24,
			135.86,
			mcitSecondBottoms[index]!
		)
		amount(page, font, amountValue(row.expired), 170.18, 135.38, mcitSecondBottoms[index]!)
		amount(
			page,
			font,
			amountValue(row.appliedCurrentYear),
			306.65,
			150.62,
			mcitSecondBottoms[index]!
		)
		amount(
			page,
			font,
			excess -
				amountValue(row.appliedPreviousYears) -
				amountValue(row.expired) -
				amountValue(row.appliedCurrentYear),
			458.23,
			135.29,
			mcitSecondBottoms[index]!
		)
	})
	amount(page, font, computed.excessMcitAppliedCurrentYear, 306.65, 150.62, 654.3)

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
	output.setCreator("Quanby Computerized Accounting System")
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
