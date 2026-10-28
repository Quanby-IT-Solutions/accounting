import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amount as boxedAmount,
	characterGrid,
	characterRows,
	characters,
	check,
	coverTemplateValue,
	dateCharacters,
	dateText,
	drawPaymentCharacterCells,
	equalCells,
	pageOneTinCells,
	percentageDigits,
	taxpayerTinCharacters,
	text,
} from "./1702-ex-pdf"
import {
	amountValue,
	calculateBir1702Mx,
	ORDINARY_DEDUCTION_FIELDS,
	REGIMES,
	type Bir1702MxFormData,
	type Regime,
} from "./1702-mx-model"
import { assertPdfAmountFits, drawPdfWholeAmountCells, pdfTinDigits } from "./pdf-character-cells"

export const BIR_1702_MX_TEMPLATE_URL = "/bir-forms/1702-MX-Jan-2018-ENCS-Final-with-OSDv2.pdf"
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
	taxpayerTinCharacters(
		page,
		font,
		data.taxpayerTin,
		equalCells(18.84, 230.64, 14),
		bottom,
		bottom === 113.4 ? 96.17 : bottom === 132 ? 116.93 : 100.85,
		bottom === 113.4 ? 110.21 : bottom === 132 ? 130.97 : 114.89
	)
	characterGrid(page, font, data.registeredName, 230.64, 593.52, 24, [bottom])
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
	check(page, font, data.periodType === "calendar", 49.8, 63.24, 146.52)
	check(page, font, data.periodType === "fiscal", 106.08, 119.52, 146.16)
	characters(page, font, data.yearEndedMonth, equalCells(33.84, 60.6, 2), 169.68)
	characters(page, font, data.yearEndedYear.slice(-2), equalCells(82.56, 108.72, 2), 169.68)
	check(page, font, data.amendedReturn === "yes", 160.32, 173.64, 162.36)
	check(page, font, data.amendedReturn === "no", 203.28, 216.72, 162.36)
	check(page, font, data.shortPeriodReturn === "yes", 256.08, 269.4, 162.36)
	check(page, font, data.shortPeriodReturn === "no", 299.4, 312.72, 162.36)
	check(page, font, true, 562.5, 576.5, 152.9)

	taxpayerTinCharacters(page, font, data.taxpayerTin, pageOneTinCells(), 204.5, 190.01, 204.05)
	characters(page, font, data.rdoCode, equalCells(533.74, 578.74, 3), 204.5)
	characterGrid(page, font, data.registeredName, 18.84, 593.52, 38, [234.86, 254.18, 273.65])
	characterRows(page, font, data.registeredAddress, [
		{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 303.89 },
		{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 323.33 },
		{ left: 18.84, right: 472.78, columns: 30, fieldBottom: 342.65 },
	])
	characters(page, font, data.zipCode, equalCells(533.5, 593.52, 4), 342.65)
	dateCharacters(page, font, data.dateOfIncorporation, 184.56, 336.43, 362.09)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		427.2,
		593.5,
		11,
		[362.09]
	)
	characterGrid(page, font, data.emailAddress, 109.22, 593.52, 32, [381.53])
	check(page, font, data.deductionMethod === "itemized", 124.22, 139.34, 397.08)
	check(page, font, data.deductionMethod === "osd", 336.48, 349.92, 397.08)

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
	const bottoms = [436.97, 456.41, 475.85, 506.09, 525.53, 544.85, 564.29, 583.73]
	partTwo.forEach((value, index) => boxedAmount(page, font, value, 411.7, 181.8, bottoms[index]!))
	check(page, font, data.overpaymentDisposition === "refund", 36.24, 49.68, 608.04)
	check(page, font, data.overpaymentDisposition === "tcc", 129.6, 142.92, 607.8)
	check(page, font, data.overpaymentDisposition === "carryover", 336.48, 349.8, 607.92)

	characters(page, font, data.numberOfAttachments, equalCells(533.74, 578.74, 3), 696.58)
	text(page, font, data.president.name, 23.4, 247, 677, 6.8, "center")
	text(page, font, data.treasurer.name, 281.1, 231.9, 677, 6.8, "center")
	text(page, font, data.president.title, 93.5, 81.5, 705, 5.2)
	text(page, font, pdfTinDigits(data.president.tin), 195.5, 80.31, 705, 5.2, "center")
	text(page, font, data.treasurer.title, 351.3, 78.5, 705, 5.2)
	text(page, font, pdfTinDigits(data.treasurer.tin), 453.5, 65.36, 705, 5.2, "center")

	const paymentBottoms = [757.18, 776.5, 795.94, 826.2]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		drawPaymentCharacterCells(page, font, row, bottom, index === 3 ? 826.2 : undefined)
		drawPdfWholeAmountCells(
			page,
			font,
			amountValue(row.amount),
			{ left: 421.99, right: 593.88, columns: 12, fieldBottom: bottom },
			{ size: 7, bottomGap: 2.25 }
		)
	})
	text(page, font, data.machineValidationDetails, 18.84, 402.43, 860.1, 5.8)
	text(page, font, data.receivingOfficeDetails, 421.27, 172.61, 860.1, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702MxFormData) {
	const computed = calculateBir1702Mx(data)
	drawHeader(page, font, data, 113.4)
	coverTemplateValue(page, 292, 587.4, 316.5, 600.5)
	coverTemplateValue(page, 474, 610.5, 498.4, 623.5)
	check(page, font, data.activityInstruction === "single", 82.3, 94.9, 136.3)
	check(page, font, data.activityInstruction === "multiple", 82.3, 94.9, 146.9)

	const basisColumns: Record<Regime, readonly [number, number, number]> = {
		exempt: [154.58, 305.69, 10],
		special: [306.17, 457.39, 10],
		regular: [457.87, 593.52, 9],
	}
	const dateColumns: Record<Regime, readonly [number, number]> = {
		exempt: [169.82, 290.69],
		special: [321.53, 442.27],
		regular: [473.14, 593.52],
	}
	REGIMES.forEach(regime => {
		const basis = data.taxReliefBasis[regime]
		const [left, right, columns] = basisColumns[regime]
		characterGrid(page, font, basis.agency, left, right, columns, [203.18])
		characterGrid(page, font, basis.legalBasis, left, right, columns, [219.14])
		characterGrid(page, font, basis.registeredActivity, left, right, columns, [235.1])
		if (regime === "special")
			percentageDigits(page, font, basis.specialTaxRate, 381.91, 412.15, 251.09, 427.39, 442.87)
		const [dateLeft, dateRight] = dateColumns[regime]
		characters(
			page,
			font,
			dateText(basis.effectivityFrom),
			equalCells(dateLeft, dateRight, 8),
			268.25,
			7
		)
		characters(
			page,
			font,
			dateText(basis.effectivityTo),
			equalCells(dateLeft, dateRight, 8),
			285.41,
			7
		)
	})

	const calculationRows = [
		{ values: data.sales, bottom: 323.57 },
		{ values: data.salesReturns, bottom: 341.81 },
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].netSales])
			) as Record<Regime, number>,
			bottom: 358.31,
		},
		{ values: data.costOfSales, bottom: 374.81 },
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].grossIncomeFromOperation])
			) as Record<Regime, number>,
			bottom: 391.31,
		},
		{ values: data.otherTaxableIncome, bottom: 407.81 },
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalTaxableIncome])
			) as Record<Regime, number>,
			bottom: 425.51,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalOrdinaryDeductions])
			) as Record<Regime, number>,
			bottom: 452.94,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalSpecialDeductions])
			) as Record<Regime, number>,
			bottom: 471.19,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalNolcoApplied])
			) as Record<Regime, number>,
			bottom: 497.17,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].totalItemizedDeductions])
			) as Record<Regime, number>,
			bottom: 521.41,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].optionalStandardDeduction])
			) as Record<Regime, number>,
			bottom: 543.37,
		},
		{
			values: Object.fromEntries(
				REGIMES.map(regime => [regime, computed.computations[regime].netTaxableIncome])
			) as Record<Regime, number>,
			bottom: 557.35,
		},
	]
	calculationRows.forEach(row => {
		const values = Object.fromEntries(
			REGIMES.map(regime => [regime, amountValue(String(row.values[regime]))])
		) as Record<Regime, number>
		drawRegimeAmounts(page, font, values, row.bottom)
	})
	REGIMES.forEach(regime => {
		if (regime === "special")
			percentageDigits(
				page,
				font,
				data.incomeTaxRates[regime],
				321.29,
				366.79,
				579.65,
				381.91,
				397.03
			)
		if (regime === "regular")
			percentageDigits(
				page,
				font,
				data.incomeTaxRates[regime],
				412.15,
				457.51,
				579.65,
				472.78,
				488.02
			)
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
	text(page, font, data.otherTaxCreditADescription, 30, 194, 846.5, 5.3)
	text(page, font, data.otherTaxCreditBDescription, 30, 194, 857.8, 5.3)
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
		text(page, font, row.description, 33.24, 143.76, bottom, 5.2)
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
	boxedAmount(page, font, computed.computations.regular.totalTaxableIncome, 412.15, 181.37, 820.68)
	boxedAmount(
		page,
		font,
		computed.computations.regular.totalOrdinaryDeductions,
		412.15,
		181.37,
		840
	)
	boxedAmount(page, font, computed.regularCurrentNetOperatingLoss, 412.15, 181.37, 860.4)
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
	boxedAmount(page, font, computed.computations.special.totalTaxableIncome, 412.15, 181.37, 282.17)
	boxedAmount(
		page,
		font,
		computed.computations.special.totalOrdinaryDeductions,
		412.15,
		181.37,
		301.49
	)
	boxedAmount(page, font, computed.specialCurrentNetOperatingLoss, 412.15, 181.37, 321.89)
	drawNolcoTable(page, font, data.nolcoSpecialRows, 386.1)
	amount(page, font, computed.computations.special.totalNolcoApplied, 386.2, 102.4, 445.5)

	const mcitFirstBottoms = [487.15, 506.47, 525.91]
	const mcitSecondBottoms = [592.87, 612.19, 631.66]
	data.mcitRows.slice(0, 3).forEach((row, index) => {
		text(page, font, row.year, 33.24, 60.14, mcitFirstBottoms[index]!, 6.2, "center")
		boxedAmount(
			page,
			font,
			amountValue(row.normalIncomeTax),
			94.34,
			165.74,
			mcitFirstBottoms[index]!
		)
		boxedAmount(page, font, amountValue(row.mcit), 261.05, 165.86, mcitFirstBottoms[index]!)
		const excess = Math.max(0, amountValue(row.mcit) - amountValue(row.normalIncomeTax))
		boxedAmount(page, font, excess, 427.87, 165.65, mcitFirstBottoms[index]!)
		boxedAmount(
			page,
			font,
			amountValue(row.appliedPreviousYears),
			33.24,
			135.86,
			mcitSecondBottoms[index]!
		)
		boxedAmount(page, font, amountValue(row.expired), 170.18, 135.38, mcitSecondBottoms[index]!)
		boxedAmount(
			page,
			font,
			amountValue(row.appliedCurrentYear),
			306.65,
			150.62,
			mcitSecondBottoms[index]!
		)
		boxedAmount(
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
	boxedAmount(page, font, computed.excessMcitAppliedCurrentYear, 306.65, 150.62, 652.06)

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
	drawRecon(data.reconciliationNetIncome, 695.86)
	const additionBottoms = [725.74, 740.62]
	data.reconciliationAdditions.forEach((row, index) => {
		text(page, font, row.description, 33.24, 190.76, additionBottoms[index]! - 2.5, 5.3)
		drawRecon(row.amounts, additionBottoms[index]!)
	})
	drawRecon(
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.reconciliation[regime].totalAdditions])
		) as Record<Regime, number>,
		755.5
	)
	const nonTaxableBottoms = [785.26, 800.14]
	data.reconciliationNonTaxable.forEach((row, index) => {
		text(page, font, row.description, 33.24, 190.76, nonTaxableBottoms[index]! - 2.5, 5.3)
		drawRecon(row.amounts, nonTaxableBottoms[index]!)
	})
	const specialBottoms = [830.04, 844.92]
	data.reconciliationSpecialDeductions.forEach((row, index) => {
		text(page, font, row.description, 33.24, 190.76, specialBottoms[index]! - 2.5, 5.3)
		drawRecon(row.amounts, specialBottoms[index]!)
	})
	drawRecon(
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.reconciliation[regime].totalDeductions])
		) as Record<Regime, number>,
		859.8
	)
	drawRecon(
		Object.fromEntries(
			REGIMES.map(regime => [regime, computed.reconciliation[regime].taxableIncome])
		) as Record<Regime, number>,
		874.68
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
	const font = await output.embedFont(StandardFonts.Helvetica)
	drawPageOne(output.getPage(0), font, data)
	drawPageTwo(output.getPage(1), font, data)
	drawPageThree(output.getPage(2), font, data)
	drawPageFour(output.getPage(3), font, data)
	output.setTitle("BIR Form No. 1702-MX - Annual Income Tax Return")
	output.setSubject("January 2018 ENCS")
	output.setCreator("Quanby Computerized Accounting System")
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
