import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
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
	calculateBir1702Mx,
	ORDINARY_DEDUCTION_FIELDS,
	REGIMES,
	type Bir1702MxFormData,
	type Regime,
} from "./1702-mx-model"
import { assertPdfAmountFits, editableTinDigits } from "./pdf-character-cells"

export const BIR_1702_MX_TEMPLATE_URL = "/bir-forms/1702-MX-Jan-2018-ENCS-Final-with-OSDv2.pdf"
const BIR_1702_MX_FONT_URL = "/bir-forms/noto-sans-v27-latin-regular.ttf"
let fontBytesPromise: Promise<ArrayBuffer> | null = null

function loadOverlayFont() {
	fontBytesPromise ??= fetch(BIR_1702_MX_FONT_URL).then(response => {
		if (!response.ok) throw new Error("The embedded PDF overlay font could not be loaded.")
		return response.arrayBuffer()
	})
	return fontBytesPromise
}

const REGIME_COLUMNS = {
	exempt: [230.2, 92.3],
	special: [322.8, 87.8],
	regular: [410.9, 87.9],
	all: [499.1, 94.3],
} as const

/** MX has plain amount rectangles; their width is not a six-digit limit. */
function amount(
	page: PDFPage,
	font: PDFFont,
	value: number,
	x: number,
	width: number,
	bottom: number
) {
	const magnitude = Math.round(Math.abs(value))
	const whole = value < 0 ? `-${magnitude}` : String(magnitude)
	assertPdfAmountFits(whole, 13)
	let size = 7.2
	while (size > 5 && font.widthOfTextAtSize(whole, size) > width - 5) size -= 0.25
	const textWidth = font.widthOfTextAtSize(whole, size)
	if (textWidth > width - 5)
		throw new Error("The complete amount cannot fit this BIR form field. No digits were truncated.")
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	page.drawText(whole, {
		x: x + width - textWidth - 2.5,
		y: page.getHeight() - bottom + 2.25 + descender,
		font,
		size,
	})
}

function drawHeader(page: PDFPage, font: PDFFont, data: Bir1702MxFormData, bottom: number) {
	characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(23.4, 224.9, 14), bottom)
	characterGrid(page, font, data.registeredName, 235.7, 588.8, 23, [bottom])
}

function all(values: Record<Regime, number>) {
	return REGIMES.reduce((total, regime) => total + values[regime], 0)
}

function drawRegimeAmounts(
	page: PDFPage,
	font: PDFFont,
	values: Record<Regime, number>,
	bottom: number
) {
	REGIMES.forEach(regime => {
		const [x, width] = REGIME_COLUMNS[regime]
		amount(page, font, values[regime], x, width, bottom)
	})
	amount(page, font, all(values), REGIME_COLUMNS.all[0], REGIME_COLUMNS.all[1], bottom)
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1702MxFormData) {
	const computed = calculateBir1702Mx(data)
	check(page, font, data.periodType === "calendar", 49.8, 63.2, 135)
	check(page, font, data.periodType === "fiscal", 106.1, 119.5, 135)
	characters(page, font, data.yearEndedMonth, equalCells(33.8, 60.6, 2), 161)
	characters(page, font, data.yearEndedYear.slice(-2), equalCells(82.6, 108.7, 2), 161)
	check(page, font, data.amendedReturn === "yes", 160.3, 173.6, 152)
	check(page, font, data.amendedReturn === "no", 203.3, 216.7, 152)
	check(page, font, data.shortPeriodReturn === "yes", 256.1, 269.4, 152)
	check(page, font, data.shortPeriodReturn === "no", 299.4, 312.7, 152)
	check(page, font, true, 562.5, 576.5, 142.5)

	characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 199)
	characters(page, font, data.rdoCode, equalCells(548.7, 593.5, 3), 199)
	characterGrid(page, font, data.registeredName, 23.4, 588.8, 38, [225.7, 240.4, 255.1, 269.8])
	characterGrid(page, font, data.registeredAddress, 23.4, 588.8, 38, [294.8, 309.5, 324.1, 338.8])
	characters(page, font, data.zipCode, equalCells(548.7, 593.5, 4), 338.8)
	characters(page, font, dateText(data.dateOfIncorporation), equalCells(184.6, 336.7, 8), 358.2)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		427.2,
		593.5,
		11,
		[358.2]
	)
	characterGrid(page, font, data.emailAddress, 108.7, 593.5, 32, [377.5])
	check(page, font, data.deductionMethod === "itemized", 124.2, 139.3, 385.5)
	check(page, font, data.deductionMethod === "osd", 275.8, 290.9, 385.5)

	const partTwo = [
		computed.totalTaxDue,
		computed.totalTaxCredits,
		computed.netTaxPayable,
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise),
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const bottoms = [438.2, 457.6, 477, 507.2, 526.7, 546, 565.4, 584.9]
	partTwo.forEach((value, index) => amount(page, font, value, 411.7, 181.8, bottoms[index]!))
	check(page, font, data.overpaymentDisposition === "refund", 36.2, 49.7, 594.5)
	check(page, font, data.overpaymentDisposition === "tcc", 129.6, 142.9, 594.5)
	check(page, font, data.overpaymentDisposition === "carryover", 336.5, 349.8, 594.5)

	characters(page, font, data.numberOfAttachments, equalCells(548.7, 593.5, 3), 705)
	text(page, font, data.president.name, 23.4, 247, 677, 6.8, "center")
	text(page, font, data.treasurer.name, 281.1, 231.9, 677, 6.8, "center")
	text(page, font, data.president.title, 93.5, 81.5, 705, 5.2)
	characters(
		page,
		font,
		editableTinDigits(data.president.tin),
		equalCells(195.5, 275.2, 9),
		705,
		5.8
	)
	text(page, font, data.treasurer.title, 351.3, 78.5, 705, 5.2)
	characters(
		page,
		font,
		editableTinDigits(data.treasurer.tin),
		equalCells(453.5, 517.9, 9),
		705,
		5.4
	)

	const paymentBottoms = [758.4, 777.8, 797.2, 820.1]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		drawPaymentCharacterCells(page, font, row, bottom, index === 3 ? 820.1 : undefined)
		amount(page, font, amountValue(row.amount), 426.9, 162.3, bottom)
	})
	text(page, font, data.machineValidationDetails, 23.4, 392.7, 850.1, 5.8)
	text(page, font, data.receivingOfficeDetails, 426.9, 162.3, 850.1, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702MxFormData) {
	const computed = calculateBir1702Mx(data)
	drawHeader(page, font, data, 113.4)
	check(page, font, data.activityInstruction === "single", 82.3, 94.9, 139.2)
	check(page, font, data.activityInstruction === "multiple", 82.3, 94.9, 149.8)

	const basisColumns: Record<Regime, readonly [number, number]> = {
		exempt: [158.3, 164.3],
		special: [322.9, 87.6],
		regular: [410.9, 182.4],
	}
	const basisBottoms = [207, 221.8, 238.8, 252.8, 269.9, 286.8]
	REGIMES.forEach(regime => {
		const basis = data.taxReliefBasis[regime]
		const [x, width] = basisColumns[regime]
		text(page, font, basis.agency, x, width, basisBottoms[0]!, 5.6)
		text(page, font, basis.legalBasis, x, width, basisBottoms[1]!, 5.6)
		text(page, font, basis.registeredActivity, x, width, basisBottoms[2]!, 5.6)
		text(page, font, basis.specialTaxRate, x, width, basisBottoms[3]!, 6.2, "right")
		text(page, font, dateText(basis.effectivityFrom), x, width, basisBottoms[4]!, 5.8, "center")
		text(page, font, dateText(basis.effectivityTo), x, width, basisBottoms[5]!, 5.8, "center")
	})

	const calculationRows = [
		{ values: data.sales, bottom: 328.4 },
		{ values: data.salesReturns, bottom: 347.8 },
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].netSales])
			) as Record<Regime, number>,
			bottom: 362.4,
		},
		{ values: data.costOfSales, bottom: 383.1 },
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].grossIncomeFromOperation])
			) as Record<Regime, number>,
			bottom: 393.7,
		},
		{ values: data.otherTaxableIncome, bottom: 417.3 },
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalTaxableIncome])
			) as Record<Regime, number>,
			bottom: 438.7,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalOrdinaryDeductions])
			) as Record<Regime, number>,
			bottom: 457.1,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalSpecialDeductions])
			) as Record<Regime, number>,
			bottom: 480.7,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalNolcoApplied])
			) as Record<Regime, number>,
			bottom: 513.8,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalItemizedDeductions])
			) as Record<Regime, number>,
			bottom: 533.2,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].optionalStandardDeduction])
			) as Record<Regime, number>,
			bottom: 545,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].netTaxableIncome])
			) as Record<Regime, number>,
			bottom: 563.5,
		},
	]
	calculationRows.forEach(row => {
		const values = Object.fromEntries(
			REGIMES.map(regime => [regime, amountValue(String(row.values[regime]))])
		) as Record<Regime, number>
		drawRegimeAmounts(page, font, values, row.bottom)
	})
	REGIMES.forEach(regime => {
		const [x, width] = REGIME_COLUMNS[regime]
		text(page, font, data.incomeTaxRates[regime], x, width, 580.7, 6.4, "right")
	})
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].incomeTaxDue])
		) as Record<Regime, number>,
		608.4
	)
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].shareOtherGovernmentAgency])
		) as Record<Regime, number>,
		627.7
	)
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].netIncomeTaxDue])
		) as Record<Regime, number>,
		648
	)
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].mcit])
		) as Record<Regime, number>,
		659
	)
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].totalIncomeTaxDue])
		) as Record<Regime, number>,
		695.8
	)

	const creditBottoms = [
		720.2, 731.5, 742.8, 759.9, 771.2, 782.5, 794, 805.3, 817, 830, 850.5, 861.8,
	]
	data.taxCredits.forEach((row, index) => {
		const values = Object.fromEntries(
			REGIMES.map(regime => [
				regime,
				index === 3 && regime === "regular"
					? computed.excessMcitAppliedCurrentYear
					: amountValue(row[regime]),
			])
		) as Record<Regime, number>
		drawRegimeAmounts(page, font, values, creditBottoms[index]!)
	})
	text(page, font, data.otherTaxCreditADescription, 30, 194, 850.5, 5.3)
	text(page, font, data.otherTaxCreditBDescription, 30, 194, 861.8, 5.3)
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].totalTaxCredits])
		) as Record<Regime, number>,
		881.2
	)
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].netTaxPayable])
		) as Record<Regime, number>,
		901.4
	)
}

function drawPageThree(page: PDFPage, font: PDFFont, data: Bir1702MxFormData) {
	const computed = calculateBir1702Mx(data)
	drawHeader(page, font, data, 132)
	const reliefRows = [
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.taxRelief[regime].regularIncomeTaxOtherwiseDue])
		) as Record<Regime, number>,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.taxRelief[regime].specialDeductionRelief])
		) as Record<Regime, number>,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.taxRelief[regime].subtotal])
		) as Record<Regime, number>,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.taxRelief[regime].lessIncomeTaxDue])
		) as Record<Regime, number>,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.taxRelief[regime].beforeSpecialTaxCredit])
		) as Record<Regime, number>,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.taxRelief[regime].specialTaxCredit])
		) as Record<Regime, number>,
		Object.fromEntries(REGIMES.map(regime => [regime, computed.taxRelief[regime].total])) as Record<
			Regime,
			number
		>,
	]
	const reliefBottoms = [183.6, 203.2, 217, 236.6, 256.4, 277.2, 290.5]
	reliefRows.forEach((row, index) => {
		const bottom = reliefBottoms[index]!
		if (index !== 3) {
			drawRegimeAmounts(page, font, row, bottom)
			return
		}

		// Item 4 already prints the exempt-column 0.00 in the official template.
		for (const regime of ["special", "regular"] as const) {
			const [x, width] = REGIME_COLUMNS[regime]
			amount(page, font, row[regime], x, width, bottom)
		}
		amount(page, font, all(row), REGIME_COLUMNS.all[0], REGIME_COLUMNS.all[1], bottom)
	})

	const ordinaryBottoms = [
		327.7, 341.1, 354.6, 368, 381.5, 395, 408.5, 422, 435.4, 448.9, 462.3, 475.8, 489.3, 502.7,
		516.1, 529.6, 550.5, 564, 577.5, 591, 604.5, 618, 631.5, 645, 658.5,
	]
	ORDINARY_DEDUCTION_FIELDS.forEach(([key], index) => {
		const row = data.ordinaryDeductions[key]!
		drawRegimeAmounts(
			page,
			font,
			Object.fromEntries(REGIMES.map(regime => [regime, amountValue(row[regime])])) as Record<
				Regime,
				number
			>,
			ordinaryBottoms[index]!
		)
	})
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].totalOrdinaryDeductions])
		) as Record<Regime, number>,
		679
	)

	const specialBottoms = [730.5, 744, 757.4, 770.9]
	data.specialDeductions.slice(0, 4).forEach((row, index) => {
		const bottom = specialBottoms[index]!
		text(page, font, row.description, 27, 150, bottom, 5.2)
		text(page, font, row.legalBasis, 177, 52, bottom, 4.8, "center")
		drawRegimeAmounts(
			page,
			font,
			Object.fromEntries(
				REGIMES.map(regime => [regime, amountValue(row.amounts[regime])])
			) as Record<Regime, number>,
			bottom
		)
	})
	drawRegimeAmounts(
		page,
		font,
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.computations[regime].totalSpecialDeductions])
		) as Record<Regime, number>,
		789.5
	)
	amount(page, font, computed.computations.regular.totalTaxableIncome, 410.9, 182.5, 827.2)
	amount(page, font, computed.computations.regular.totalOrdinaryDeductions, 410.9, 182.5, 846.8)
	amount(page, font, computed.regularCurrentNetOperatingLoss, 410.9, 182.5, 866.5)
}

function drawNolcoTable(
	page: PDFPage,
	font: PDFFont,
	rows: Bir1702MxFormData["nolcoRegularRows"],
	firstBottom: number
) {
	rows.slice(0, 4).forEach((row, index) => {
		const bottom = firstBottom + index * 14.9
		text(page, font, row.yearIncurred, 28.6, 49.8, bottom, 6, "center")
		amount(page, font, amountValue(row.amount), 78.6, 102.1, bottom)
		amount(page, font, amountValue(row.appliedPreviousYears), 181, 102.3, bottom)
		amount(page, font, amountValue(row.expired), 283.6, 102.3, bottom)
		amount(page, font, amountValue(row.appliedCurrentYear), 386.2, 102.4, bottom)
		const balance =
			amountValue(row.amount) -
			amountValue(row.appliedPreviousYears) -
			amountValue(row.expired) -
			amountValue(row.appliedCurrentYear)
		amount(page, font, balance, 488.9, 104.4, bottom)
	})
}

function drawPageFour(page: PDFPage, font: PDFFont, data: Bir1702MxFormData) {
	const computed = calculateBir1702Mx(data)
	drawHeader(page, font, data, 116)
	drawNolcoTable(page, font, data.nolcoRegularRows, 183.2)
	amount(page, font, computed.computations.regular.totalNolcoApplied, 386.2, 102.4, 242.8)
	amount(page, font, computed.computations.special.totalTaxableIncome, 410.9, 182.5, 288.5)
	amount(page, font, computed.computations.special.totalOrdinaryDeductions, 410.9, 182.5, 308.4)
	amount(page, font, computed.specialCurrentNetOperatingLoss, 410.9, 182.5, 324)
	drawNolcoTable(page, font, data.nolcoSpecialRows, 386.1)
	amount(page, font, computed.computations.special.totalNolcoApplied, 386.2, 102.4, 445.5)

	const mcitFirstBottoms = [493.6, 513, 529.8]
	const mcitSecondBottoms = [599.3, 618.7, 637.3]
	data.mcitRows.slice(0, 3).forEach((row, index) => {
		text(page, font, row.year, 28.6, 85, mcitFirstBottoms[index]!, 6.2, "center")
		amount(page, font, amountValue(row.normalIncomeTax), 114, 171, mcitFirstBottoms[index]!)
		amount(page, font, amountValue(row.mcit), 285.2, 125.4, mcitFirstBottoms[index]!)
		const excess = Math.max(0, amountValue(row.mcit) - amountValue(row.normalIncomeTax))
		amount(page, font, excess, 410.9, 182.5, mcitFirstBottoms[index]!)
		amount(
			page,
			font,
			amountValue(row.appliedPreviousYears),
			23.4,
			157.6,
			mcitSecondBottoms[index]!
		)
		amount(page, font, amountValue(row.expired), 181.2, 143.1, mcitSecondBottoms[index]!)
		amount(page, font, amountValue(row.appliedCurrentYear), 324.6, 130.8, mcitSecondBottoms[index]!)
		amount(
			page,
			font,
			excess -
				amountValue(row.appliedPreviousYears) -
				amountValue(row.expired) -
				amountValue(row.appliedCurrentYear),
			455.7,
			137.7,
			mcitSecondBottoms[index]!
		)
	})
	amount(page, font, computed.excessMcitAppliedCurrentYear, 324.6, 130.8, 655.9)

	const drawRecon = (values: Record<Regime, string> | Record<Regime, number>, bottom: number) => {
		drawRegimeAmounts(
			page,
			font,
			Object.fromEntries(
				REGIMES.map(regime => [regime, amountValue(String(values[regime]))])
			) as Record<Regime, number>,
			bottom
		)
	}
	drawRecon(data.reconciliationNetIncome, 700.2)
	const additionBottoms = [730, 744.9]
	data.reconciliationAdditions.forEach((row, index) => {
		text(page, font, row.description, 28, 196, additionBottoms[index]!, 5.3)
		drawRecon(row.amounts, additionBottoms[index]!)
	})
	drawRecon(
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.reconciliation[regime].totalAdditions])
		) as Record<Regime, number>,
		759.8
	)
	const nonTaxableBottoms = [789.6, 804.5]
	data.reconciliationNonTaxable.forEach((row, index) => {
		text(page, font, row.description, 28, 196, nonTaxableBottoms[index]!, 5.3)
		drawRecon(row.amounts, nonTaxableBottoms[index]!)
	})
	const specialBottoms = [834.3, 849.2]
	data.reconciliationSpecialDeductions.forEach((row, index) => {
		text(page, font, row.description, 28, 196, specialBottoms[index]!, 5.3)
		drawRecon(row.amounts, specialBottoms[index]!)
	})
	drawRecon(
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.reconciliation[regime].totalDeductions])
		) as Record<Regime, number>,
		864.1
	)
	drawRecon(
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.reconciliation[regime].taxableIncome])
		) as Record<Regime, number>,
		879
	)
}

export async function buildFilledBir1702Mx(data: Bir1702MxFormData, templateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, true)
	let sourceBytes: ArrayBuffer
	if (templateBytes) sourceBytes = templateBytes
	else {
		sourceBytes = await fetch(BIR_1702_MX_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 1702-MX template could not be loaded.")
			return response.arrayBuffer()
		})
	}
	const source = await PDFDocument.load(sourceBytes)
	const output = await PDFDocument.create()
	const backgrounds = await output.embedPdf(sourceBytes, source.getPageIndices())
	backgrounds.forEach(background => {
		const page = output.addPage([background.width, background.height])
		page.drawPage(background, {
			x: 0,
			y: 0,
			width: background.width,
			height: background.height,
		})
	})
	output.registerFontkit(fontkit)
	const font = await output.embedFont(await loadOverlayFont(), { subset: true })
	drawPageOne(output.getPage(0), font, data)
	drawPageTwo(output.getPage(1), font, data)
	drawPageThree(output.getPage(2), font, data)
	drawPageFour(output.getPage(3), font, data)
	output.setTitle("BIR Form No. 1702-MX - Annual Income Tax Return")
	output.setSubject("January 2018 ENCS")
	output.setCreator("Quanby Accounting")
	return output.save({ useObjectStreams: false })
}

export function pdf1702MxDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!)
	return `data:application/pdf;base64,${btoa(binary)}`
}

export function pdf1702MxBlobFromBytes(bytes: Uint8Array) {
	return new Blob([bytes as BlobPart], { type: "application/pdf" })
}
