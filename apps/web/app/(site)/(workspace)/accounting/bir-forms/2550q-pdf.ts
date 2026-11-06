import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeVatReturn, vatReturnIssues } from "@repo/contracts/bir-2550q"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import { amountValue, calculateBir2550Q, formatMoney, type Bir2550QFormData } from "./2550q-model"
import {
	assertPdfAmountFits,
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	drawPdfWrappedText,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_2550Q_TEMPLATE_URL = "/bir-forms/2550Q-April-2024-ENCS-Final.pdf"
const PAGE_HEIGHT = 1008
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
	throw new Error(
		"The text is too long for the BIR form field. Shorten the value before generating the PDF."
	)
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
	size = 7.2,
	digits = true
) {
	const normalized = digits ? value.replace(/\D/g, "") : clean(value)
	assertPdfTextFits(normalized, cells.length)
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

function charactersRight(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly Cell[],
	fieldBottom: number,
	size = 7.2
) {
	const normalized = clean(value).slice(-cells.length)
	const offset = cells.length - normalized.length
	const y = baseline(font, size, fieldBottom)
	for (const [index, character] of [...normalized].entries()) {
		if (character === " ") continue
		const [left, right] = cells[index + offset]!
		page.drawText(character, {
			x: left + (right - left - font.widthOfTextAtSize(character, size)) / 2,
			y,
			font,
			size,
		})
	}
}

function characterGrid(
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
		{ size: 6.4, bottomGap: BOTTOM_GAP }
	)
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

function dateText(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
}

function money(
	page: PDFPage,
	font: PDFFont,
	value: number | string,
	x: number,
	width: number,
	bottom: number,
	size = 7
) {
	const numeric = typeof value === "number" ? value : amountValue(value)
	text(page, font, formatMoney(numeric), x, width, bottom, size, "right")
}

function moneyGrid(
	page: PDFPage,
	font: PDFFont,
	value: number | string,
	wholeLeft: number,
	separatorLeft: number,
	decimalLeft: number,
	right: number,
	bottom: number
) {
	const numeric = typeof value === "number" ? value : amountValue(value)
	const [whole = "0", decimals = "00"] = Math.abs(numeric).toFixed(2).split(".")
	const signedWhole = numeric < 0 ? `-${whole}` : whole
	assertPdfAmountFits(signedWhole, 12)
	charactersRight(page, font, signedWhole, equalCells(wholeLeft, separatorLeft, 12), bottom, 6.7)
	characters(page, font, decimals, equalCells(decimalLeft, right, 2), bottom, 6.7, false)
}

const PAGE_ONE_TIN_CELLS: Cell[] = [
	...equalCells(233.1, 275.6, 3),
	...equalCells(289.8, 332.8, 3),
	...equalCells(347, 389.83, 3),
	...equalCells(404.33, 475.52, 5),
]

const PAGE_TWO_TIN_CELLS = equalCells(22.8, 219.35, 14)

// The official VAT PDF preprints a branch code of 00000. Cover each printed
// glyph inside its cell before placing the taxpayer's actual branch code.
function erasePrintedBranchCode(
	page: PDFPage,
	lefts: readonly number[],
	top: number,
	bottom: number
) {
	for (const left of lefts) {
		page.drawRectangle({
			x: left - 0.5,
			y: PAGE_HEIGHT - bottom,
			width: 7.4,
			height: bottom - top,
			color: rgb(1, 1, 1),
			borderWidth: 0,
		})
	}
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir2550QFormData) {
	const computed = calculateBir2550Q(data)

	check(page, font, data.periodType === "calendar", 74, 87.7, 122.5)
	check(page, font, data.periodType === "fiscal", 141.2, 154.8, 122.2)
	characters(
		page,
		font,
		`${data.yearEndedMonth}${data.yearEndedYear}`,
		equalCells(304.6, 390.02, 6),
		125
	)
	const quarterBoxes: Record<Bir2550QFormData["quarter"], Cell> = {
		first: [434.6, 448.3],
		second: [470.4, 484.1],
		third: [512.6, 526.2],
		fourth: [554.3, 567.9],
	}
	for (const [quarter, [left, right]] of Object.entries(quarterBoxes)) {
		check(page, font, data.quarter === quarter, left, right, 122.3)
	}
	characters(page, font, dateText(data.periodFrom), equalCells(64.25, 176.48, 8), 153.42)
	characters(page, font, dateText(data.periodTo), equalCells(204.68, 318.6, 8), 153.42)
	check(page, font, data.amendedReturn === "yes", 347.1, 360.7, 151.7)
	check(page, font, data.amendedReturn === "no", 389.6, 403.3, 151.1)
	check(page, font, data.shortPeriodReturn === "yes", 475.8, 489.5, 151.1)
	check(page, font, data.shortPeriodReturn === "no", 533.3, 546.9, 151.5)

	erasePrintedBranchCode(page, [406.98, 421.38, 435.57, 449.77, 463.97], 171.1, 185.9)
	characters(page, font, pdfTinDigits(data.taxpayerTin), PAGE_ONE_TIN_CELLS, 186.03)
	characters(page, font, data.rdoCode, equalCells(546.85, 592.25, 3), 186.03)
	characterGrid(page, font, data.taxpayerName, 22.9, 591.6, 40, [214.62])
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 22.9, right: 591.6, columns: 40, fieldBottom: 243.23 },
			{ left: 22.9, right: 463.23, columns: 31, fieldBottom: 261.52 },
		],
		{ size: 6.4, bottomGap: BOTTOM_GAP }
	)
	characters(page, font, data.zipCode, equalCells(532.9, 589.42, 4), 261.52)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		22.9,
		204.43,
		12,
		[284.33]
	)
	characterGrid(page, font, data.emailAddress, 204.73, 591.6, 27, [284.33])

	const classificationBoxes: Record<Bir2550QFormData["classification"], Cell> = {
		micro: [161.5, 174.9],
		small: [231.8, 245.2],
		medium: [302.3, 315.7],
		large: [389.6, 403],
	}
	for (const [classification, [left, right]] of Object.entries(classificationBoxes)) {
		check(page, font, data.classification === classification, left, right, 306.5)
	}
	check(page, font, data.taxRelief === "yes", 191.8, 205.2, 325.3)
	check(page, font, data.taxRelief === "no", 235.1, 248.5, 325.3)
	text(page, font, data.taxReliefDetails, 361.23, 231, 323.18, 6.2)

	const payableRows = [
		computed.netVatPayable,
		computed.creditableVatWithheld,
		computed.advanceVatPayments,
		amountValue(data.vatPaidPreviously),
		amountValue(data.otherCreditsAmount),
		computed.totalTaxCredits,
		computed.taxStillPayable,
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise),
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const payableBottoms = [
		362.62, 391.73, 410.05, 428.25, 446.55, 464.75, 483.05, 501.25, 519.55, 537.75, 556.05, 574.25,
	]
	// The printed underline is above the amount row's bottom edge.
	text(page, font, data.otherCreditsDescription, 173.33, 194.58, 442.25, 6)
	payableRows.forEach((value, index) =>
		moneyGrid(page, font, value, 375.63, 549.1, 563.4, 592.25, payableBottoms[index]!)
	)

	text(page, font, data.individualSignatory.name, 22.9, 295.75, 649, 6.5, "center")
	text(page, font, data.nonIndividualSignatory.name, 319.15, 272.45, 649, 6.5, "center")
	text(
		page,
		font,
		pdfSignatoryDetails(data.individualSignatory.title, data.individualSignatory.tin),
		22.9,
		295.75,
		659,
		4.6,
		"center"
	)
	text(
		page,
		font,
		pdfSignatoryDetails(data.nonIndividualSignatory.title, data.nonIndividualSignatory.tin),
		319.15,
		272.45,
		659,
		4.6,
		"center"
	)
	text(page, font, data.taxAgentAccreditationNo, 147.53, 141.53, 701.58, 5.5)
	text(page, font, dateText(data.accreditationDateIssued), 348.05, 84.63, 701.58, 5.5, "center")
	text(page, font, dateText(data.accreditationDateExpiry), 506, 85.5, 701.58, 5.5, "center")

	const paymentBottoms = [755.37, 772.48, 789.58, 817.58]
	data.paymentRows.forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		if (index === 3) {
			drawPdfCharacterRows(
				page,
				font,
				row.particulars,
				[{ left: 22.9, right: 107.22, columns: 6, fieldBottom: bottom }],
				{
					size: clean(row.particulars).length > 6 ? 6 : 5.1,
					bottomGap: clean(row.particulars).length > 6 ? 8.25 : BOTTOM_GAP,
					overflow: "fit",
				}
			)
		}
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 107.22, right: 177.72, columns: 5, fieldBottom: bottom }],
			{
				size: clean(row.draweeBank).length > 5 ? 6 : 5.2,
				bottomGap: clean(row.draweeBank).length > 5 ? 8.25 : BOTTOM_GAP,
				overflow: "fit",
			}
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 178.23, right: 263.15, columns: 6, fieldBottom: bottom }],
			{
				size: clean(row.number).length > 6 ? 6 : 5.2,
				bottomGap: clean(row.number).length > 6 ? 8.25 : BOTTOM_GAP,
				overflow: "fit",
			}
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 263.65, right: 377.38, columns: 8, fieldBottom: bottom }],
			{ size: 5.4, bottomGap: BOTTOM_GAP }
		)
		moneyGrid(page, font, row.amount, 377.28, 549.1, 563.3, 591.5, bottom)
	})
	text(page, font, data.machineValidationDetails, 22.9, 354.48, 847, 5.6)
	text(page, font, data.receivingOfficeDetails, 378.77, 212.73, 847, 5.4)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir2550QFormData) {
	const computed = calculateBir2550Q(data)

	erasePrintedBranchCode(page, [151.43, 165.63, 179.73, 193.83, 208.03], 92, 106.6)
	characters(page, font, pdfTinDigits(data.taxpayerTin), PAGE_TWO_TIN_CELLS, 106.7)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerName,
		[{ left: 219.85, right: 589.85, columns: 26, fieldBottom: 106.7 }],
		{ size: 6.4, bottomGap: BOTTOM_GAP, overflow: "fit" }
	)

	const salesRows = [
		[data.vatableSales, data.vatableOutputTax, 147.92],
		[data.zeroRatedSales, "", 163.83],
		[data.exemptSales, "", 179.83],
		[computed.totalSales, computed.totalOutputTax, 197.53],
	] as const
	for (const [sales, tax, bottom] of salesRows) {
		moneyGrid(page, font, sales, 162.48, 332.9, 347.6, 376.02, bottom)
		if (String(tax)) moneyGrid(page, font, tax, 376.02, 546.75, 561.45, 589.85, bottom)
	}
	moneyGrid(page, font, data.outputVatUncollected, 376.02, 546.75, 561.45, 589.85, 213.42)
	moneyGrid(page, font, data.outputVatRecovered, 376.02, 546.75, 561.45, 589.85, 229.42)
	moneyGrid(page, font, computed.adjustedOutputTax, 376.02, 546.75, 561.45, 589.85, 245.33)

	const previousInputRows = [
		data.inputTaxCarriedOver,
		data.inputTaxDeferredPrevious,
		data.transitionalInputTax,
		data.presumptiveInputTax,
		data.otherPreviousInputTax,
		computed.previousInputTax,
	]
	const previousBottoms = [271.62, 287.53, 303.52, 319.42, 335.43, 351.33]
	text(page, font, data.otherPreviousInputDescription, 110.83, 255.25, 331.13, 6)
	previousInputRows.forEach((value, index) =>
		moneyGrid(page, font, value, 376.02, 546.75, 561.45, 589.85, previousBottoms[index]!)
	)

	const currentRows = [
		[data.domesticPurchases, data.domesticPurchasesInputTax, 381.62],
		[data.nonResidentServices, data.nonResidentServicesInputTax, 397.53],
		[data.importations, data.importationsInputTax, 413.55],
		[data.otherCurrentPurchases, data.otherCurrentInputTax, 429.45],
		[data.domesticPurchasesNoInputTax, "", 445.45],
		[data.vatExemptImportations, "", 461.35],
		[computed.currentPurchases, computed.currentInputTax, 479.65],
	] as const
	drawPdfWrappedText(page, font, data.otherCurrentDescription, {
		x: 111.83,
		y: PAGE_HEIGHT - 419.45,
		width: 47.45,
		size: 4.5,
		lineHeight: 4.5,
		maxLines: 2,
	})
	for (const [purchases, tax, bottom] of currentRows) {
		moneyGrid(page, font, purchases, 162.48, 332.9, 347.6, 376.02, bottom)
		if (String(tax)) moneyGrid(page, font, tax, 376.02, 546.75, 561.45, 589.85, bottom)
	}
	moneyGrid(page, font, computed.availableInputTax, 376.02, 546.75, 561.45, 589.85, 495.65)

	const deductionRows = [
		data.capitalGoodsDeferredCurrent,
		computed.exemptInputTax,
		data.vatRefundClaimed,
		data.inputVatUnpaidPayables,
		data.otherInputDeduction,
		computed.inputTaxDeductions,
		data.settledUnpaidInputVat,
		computed.adjustedInputTaxDeductions,
		computed.allowableInputTax,
		computed.netVatPayable,
	]
	const deductionBottoms = [
		523.05, 539.05, 554.95, 570.95, 586.85, 602.85, 618.75, 634.75, 650.65, 666.65,
	]
	text(page, font, data.otherInputDeductionDescription, 110.83, 255.25, 582.55, 6)
	deductionRows.forEach((value, index) =>
		moneyGrid(page, font, value, 376.02, 546.75, 561.45, 589.85, deductionBottoms[index]!)
	)

	// The (A)-(I) row is a column-key header, followed by two entry rows.
	const capitalBottoms = [735.67, 744.28]
	data.capitalGoodRows.slice(0, 2).forEach((row, index) => {
		const bottom = capitalBottoms[index]!
		text(page, font, dateText(row.date), 22.05, 57.83, bottom, 4.6, "center")
		text(page, font, row.sourceCode, 79.88, 32.99, bottom, 5.2, "center")
		text(page, font, row.description, 112.87, 74.81, bottom, 4.5)
		money(page, font, row.purchaseAmount, 187.68, 82.62, bottom, 4.8)
		money(page, font, row.previousInputTaxBalance, 270.3, 66.3, bottom, 4.8)
		text(page, font, row.estimatedLife, 336.6, 53.92, bottom, 5, "center")
		text(page, font, row.remainingLife, 390.52, 58.5, bottom, 5, "center")
		money(page, font, row.allowableInputTax, 449.02, 69.13, bottom, 4.8)
		money(page, font, row.nextPeriodBalance, 518.15, 72.3, bottom, 4.8)
	})
	money(page, font, computed.scheduleOnePreviousBalance, 270.3, 66.3, 753.37, 4.8)
	money(page, font, computed.scheduleOneNextBalance, 518.15, 72.3, 753.37, 4.8)

	// Schedule 2 has a fraction and a multiplier, not six amount-column rows.
	money(page, font, data.exemptDirectInputTax, 449.27, 141.18, 783.87, 5.2)
	money(page, font, data.exemptSalesForAllocation, 110, 77, 802.17, 5.2)
	money(page, font, data.totalSalesForAllocation, 110, 77, 811.37, 5.2)
	money(page, font, data.commonInputTax, 355, 86, 802.3, 5.2)
	money(page, font, computed.ratableExemptInputTax, 449.27, 141.18, 811.37, 5.2)
	money(page, font, computed.exemptInputTax, 449.27, 141.18, 821.08, 5.2)

	const withholdingBottoms = [851.58, 860.67]
	data.withholdingRows.slice(0, 2).forEach((row, index) => {
		const bottom = withholdingBottoms[index]!
		text(page, font, row.periodCovered, 22.05, 85.03, bottom, 4.3, "center")
		text(page, font, row.agentName, 107.08, 283.44, bottom, 4.8)
		money(page, font, row.incomePayment, 390.52, 112.63, bottom, 4.8)
		money(page, font, row.taxWithheld, 503.15, 87.3, bottom, 4.8)
	})
	money(page, font, computed.creditableVatWithheld, 503.15, 87.3, 870.37, 4.8)

	const advanceBottoms = [899.58, 908.17]
	data.advanceVatRows.slice(0, 2).forEach((row, index) => {
		const bottom = advanceBottoms[index]!
		text(page, font, row.periodCovered, 22.05, 85.03, bottom, 4.1, "center")
		text(page, font, row.millerName, 107.08, 148.42, bottom, 4.4)
		text(page, font, row.taxpayerName, 255.5, 135.02, bottom, 4.3)
		text(page, font, row.officialReceiptNumber, 390.52, 112.63, bottom, 4.4, "center")
		money(page, font, row.amountPaid, 503.15, 87.3, bottom, 4.8)
	})
	money(page, font, computed.advanceVatPayments, 503.15, 87.3, 917.88, 4.8)
}

function populatedContinuationRows<T extends Record<string, string>>(rows: T[]) {
	return rows
		.slice(2)
		.filter(row =>
			Object.values(row).some(value => value.trim() && !/^0(?:\.0+)?$/.test(value.trim()))
		)
}

function appendScheduleContinuations(pdf: PDFDocument, font: PDFFont, data: Bir2550QFormData) {
	const capitalRows = populatedContinuationRows(data.capitalGoodRows)
	const withholdingRows = populatedContinuationRows(data.withholdingRows)
	const advanceRows = populatedContinuationRows(data.advanceVatRows)
	if (!capitalRows.length && !withholdingRows.length && !advanceRows.length) return

	const continuedSchedules = [
		capitalRows.length ? "1" : "",
		withholdingRows.length ? "3" : "",
		advanceRows.length ? "4" : "",
	]
		.filter(Boolean)
		.join(" and ")
	text(
		pdf.getPage(1),
		font,
		`SCHEDULE ${continuedSchedules} CONTINUED ON ATTACHED SUPPORTING PAGES. TOTALS INCLUDE ALL ENTRIES.`,
		22.05,
		568.4,
		940,
		6
	)
	const computed = calculateBir2550Q(data)
	const schedules = [
		{
			title: "Schedule 1 - Amortized Input Tax from Capital Goods",
			columns: [32, 84, 115, 225, 291, 357, 393, 429, 498, 580],
			headings: [
				"Date",
				"Code",
				"Description",
				"Purchase amount",
				"Prior input tax",
				"Life (mo.)",
				"Life left",
				"Input tax allowed",
				"Next balance",
			],
			rows: capitalRows.map(row => [
				dateText(row.date),
				row.sourceCode,
				row.description,
				formatMoney(amountValue(row.purchaseAmount)),
				formatMoney(amountValue(row.previousInputTaxBalance)),
				row.estimatedLife,
				row.remainingLife,
				formatMoney(amountValue(row.allowableInputTax)),
				formatMoney(amountValue(row.nextPeriodBalance)),
			]),
			numericColumns: [3, 4, 5, 6, 7, 8],
			total: computed.scheduleOneNextBalance,
			totalLabel: "Total next-period input tax balance (official Schedule 1, Column I)",
		},
		{
			title: "Schedule 3 - Creditable VAT Withheld",
			columns: [32, 137, 352, 462, 580],
			headings: ["Period covered", "Withholding agent", "Income payment", "Tax withheld"],
			rows: withholdingRows.map(row => [
				row.periodCovered,
				row.agentName,
				formatMoney(amountValue(row.incomePayment)),
				formatMoney(amountValue(row.taxWithheld)),
			]),
			numericColumns: [2, 3],
			total: computed.creditableVatWithheld,
			totalLabel: "Total creditable VAT withheld (official return, Item 16)",
		},
		{
			title: "Schedule 4 - Advance Payment of VAT",
			columns: [32, 115, 260, 405, 500, 580],
			headings: ["Period covered", "Miller / company", "Taxpayer", "Receipt number", "Amount paid"],
			rows: advanceRows.map(row => [
				row.periodCovered,
				row.millerName,
				row.taxpayerName,
				row.officialReceiptNumber,
				formatMoney(amountValue(row.amountPaid)),
			]),
			numericColumns: [4],
			total: computed.advanceVatPayments,
			totalLabel: "Total advance VAT payments (official return, Item 17)",
		},
	]
	for (const schedule of schedules) {
		for (let offset = 0; offset < schedule.rows.length; offset += 20) {
			const page = pdf.addPage([612, PAGE_HEIGHT])
			text(page, font, "BIR FORM 2550Q - SUPPORTING SCHEDULE", 32, 548, 54, 14)
			text(page, font, `${schedule.title} (continuation)`, 32, 548, 80, 11)
			text(page, font, `Taxpayer: ${data.taxpayerName}`, 32, 548, 105, 9)
			text(
				page,
				font,
				`TIN: ${pdfTinDigits(data.taxpayerTin)}    Period: ${dateText(data.periodFrom)} - ${dateText(data.periodTo)}`,
				32,
				548,
				124,
				8
			)
			text(
				page,
				font,
				"Entries 1 and 2 appear on the official return. Additional entries follow below.",
				32,
				548,
				149,
				8
			)
			const rows = schedule.rows.slice(offset, offset + 20)
			const tableTop = 170
			const headerHeight = schedule.columns.length > 7 ? 38 : 26
			const rowHeight = 30
			page.drawRectangle({
				x: 32,
				y: PAGE_HEIGHT - tableTop - headerHeight,
				width: 548,
				height: headerHeight,
				color: rgb(0.91, 0.92, 0.93),
			})
			for (const [index, heading] of schedule.headings.entries()) {
				drawPdfWrappedText(page, font, heading, {
					x: schedule.columns[index]! + 3,
					y: PAGE_HEIGHT - tableTop - 12,
					width: schedule.columns[index + 1]! - schedule.columns[index]! - 6,
					size: 7,
					lineHeight: 8,
					maxLines: 3,
				})
			}
			for (const [index, row] of rows.entries()) {
				const bottom = tableTop + headerHeight + (index + 1) * rowHeight
				for (const [column, value] of row.entries()) {
					text(
						page,
						font,
						value,
						schedule.columns[column]!,
						schedule.columns[column + 1]! - schedule.columns[column]!,
						bottom - 9,
						7.5,
						schedule.numericColumns.includes(column) ? "right" : "left"
					)
				}
			}
			const tableBottom = tableTop + headerHeight + rows.length * rowHeight
			for (const x of schedule.columns)
				page.drawLine({
					start: { x, y: PAGE_HEIGHT - tableTop },
					end: { x, y: PAGE_HEIGHT - tableBottom },
					thickness: 0.5,
					color: rgb(0.35, 0.35, 0.35),
				})
			for (const top of [
				tableTop,
				...Array.from(
					{ length: rows.length + 1 },
					(_, index) => tableTop + headerHeight + index * rowHeight
				),
			]) {
				page.drawLine({
					start: { x: 32, y: PAGE_HEIGHT - top },
					end: { x: 580, y: PAGE_HEIGHT - top },
					thickness: 0.5,
					color: rgb(0.35, 0.35, 0.35),
				})
			}
			text(page, font, schedule.totalLabel, 32, 430, tableBottom + 32, 8)
			text(page, font, formatMoney(schedule.total), 462, 118, tableBottom + 32, 9, "right")
			text(
				page,
				font,
				`Supporting page ${pdf.getPageCount() - 2} - retain with the completed BIR Form 2550Q`,
				32,
				548,
				974,
				7
			)
		}
	}
}

export async function buildFilledBir2550Q(
	data: Bir2550QFormData,
	templateBytes?: ArrayBuffer,
	draftPreview = false
) {
	data = normalizeVatReturn(data)
	if (!draftPreview) {
		const issues = vatReturnIssues(data, true)
		if (Object.keys(issues).length) throw new Error(Object.values(issues)[0])
	}
	assertValidBirAmounts(data, false)
	assertPdfScheduleFits(data.paymentRows.length, 4)
	assertPdfScheduleFits(data.capitalGoodRows.length, 3)

	let sourceBytes: ArrayBuffer
	if (templateBytes) sourceBytes = templateBytes
	else {
		sourceBytes = await fetch(BIR_2550Q_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 2550Q template could not be loaded.")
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
	if (output.getPageCount() !== 2)
		throw new Error("The BIR Form 2550Q template must have two pages.")

	const font = await output.embedFont(StandardFonts.Helvetica)
	drawPageOne(output.getPage(0), font, data)
	drawPageTwo(output.getPage(1), font, data)
	appendScheduleContinuations(output, font, data)
	if (draftPreview && Object.keys(vatReturnIssues(data, true)).length) {
		for (const page of output.getPages())
			page.drawText("DRAFT - REVIEW REQUIRED", {
				x: 90,
				y: page.getHeight() / 2,
				size: 28,
				font,
				rotate: degrees(30),
				color: rgb(0.65, 0.2, 0.15),
				opacity: 0.25,
			})
	}
	output.setTitle("BIR Form No. 2550Q - Quarterly Value-Added Tax Return")
	output.setSubject("April 2024 ENCS")
	output.setCreator("Quanby Computerized Accounting System")
	return output.save({ useObjectStreams: false })
}

export function pdf2550QDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!)
	return `data:application/pdf;base64,${btoa(binary)}`
}

export function pdf2550QBlobFromBytes(bytes: Uint8Array) {
	return new Blob([bytes as BlobPart], { type: "application/pdf" })
}
