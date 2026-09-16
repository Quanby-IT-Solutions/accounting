import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, type PDFFont, type PDFPage } from "pdf-lib"

import { amountValue, calculateBir2550Q, formatMoney, type Bir2550QFormData } from "./2550q-model"
import { drawPdfCharacterRows, editableTinDigits } from "./pdf-character-cells"

export const BIR_2550Q_TEMPLATE_URL = "/bir-forms/2550Q-April-2024-ENCS-Final.pdf"
const BIR_2550Q_FONT_URL = "/bir-forms/noto-sans-v27-latin-regular.ttf"
const PAGE_HEIGHT = 1008
const BOTTOM_GAP = 2.25

type Cell = readonly [number, number]

let fontBytesPromise: Promise<ArrayBuffer> | null = null

function loadOverlayFont() {
	fontBytesPromise ??= fetch(BIR_2550Q_FONT_URL).then(response => {
		if (!response.ok) throw new Error("The embedded PDF overlay font could not be loaded.")
		return response.arrayBuffer()
	})
	return fontBytesPromise
}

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
	charactersRight(page, font, signedWhole, equalCells(wholeLeft, separatorLeft, 12), bottom, 6.7)
	characters(page, font, decimals, equalCells(decimalLeft, right, 2), bottom, 6.7, false)
}

const PAGE_ONE_TIN_CELLS: Cell[] = [
	...equalCells(233.1, 275.6, 3),
	...equalCells(289.8, 332.8, 3),
	...equalCells(347, 389.83, 3),
	...equalCells(404.33, 475.52, 5),
]

const PAGE_TWO_TIN_CELLS: Cell[] = [
	...equalCells(22.05, 64.25, 3),
	...equalCells(78.53, 120.72, 3),
	...equalCells(134.83, 177.23, 3),
	...equalCells(191.33, 262.35, 5),
]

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

	characters(page, font, editableTinDigits(data.taxpayerTin), PAGE_ONE_TIN_CELLS, 186.03)
	characters(page, font, data.rdoCode, equalCells(546.85, 592.25, 3), 186.03)
	characterGrid(page, font, data.taxpayerName, 22.9, 591.6, 40, [214.62])
	characterGrid(page, font, data.registeredAddress, 22.9, 591.6, 40, [243.23, 261.52])
	characters(page, font, data.zipCode, equalCells(532.9, 589.42, 4), 261.52)
	characterGrid(page, font, data.contactNumber.replace(/\D/g, ""), 22.9, 204.43, 12, [284.33])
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
	text(page, font, data.taxReliefDetails, 361.23, 231, 328.93, 6.2)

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
	text(page, font, data.otherCreditsDescription, 123, 244, 446.55, 5.5)
	payableRows.forEach((value, index) =>
		moneyGrid(page, font, value, 375.63, 549.1, 563.4, 592.25, payableBottoms[index]!)
	)

	text(page, font, data.individualSignatory.name, 22.9, 295.75, 649, 6.5, "center")
	text(page, font, data.nonIndividualSignatory.name, 319.15, 272.45, 649, 6.5, "center")
	text(
		page,
		font,
		`${data.individualSignatory.title} / ${data.individualSignatory.tin}`,
		22.9,
		295.75,
		659,
		4.6,
		"center"
	)
	text(
		page,
		font,
		`${data.nonIndividualSignatory.title} / ${data.nonIndividualSignatory.tin}`,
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
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		if (index === 3) {
			drawPdfCharacterRows(
				page,
				font,
				row.particulars,
				[{ left: 22.9, right: 107.22, columns: 6, fieldBottom: 800.48 }],
				{ size: 5.1, bottomGap: BOTTOM_GAP }
			)
		}
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 107.22, right: 177.72, columns: 5, fieldBottom: bottom }],
			{ size: 5.2, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 178.23, right: 263.15, columns: 6, fieldBottom: bottom }],
			{ size: 5.2, bottomGap: BOTTOM_GAP }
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

	characters(page, font, editableTinDigits(data.taxpayerTin), PAGE_TWO_TIN_CELLS, 106.7)
	characterGrid(page, font, data.taxpayerName, 262.35, 589.85, 23, [106.7])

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
	text(page, font, data.otherPreviousInputDescription, 110.83, 255.25, 335.43, 5.5)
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
	text(page, font, data.otherCurrentDescription, 109.33, 255.35, 429.45, 5.5)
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
	text(page, font, data.otherInputDeductionDescription, 110.83, 255.25, 586.85, 5.5)
	deductionRows.forEach((value, index) =>
		moneyGrid(page, font, value, 376.02, 546.75, 561.45, 589.85, deductionBottoms[index]!)
	)

	const capitalBottoms = [727.17, 735.67, 744.28]
	data.capitalGoodRows.slice(0, 3).forEach((row, index) => {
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
	money(page, font, data.commonInputTax, 355, 86, 806.6, 5.2)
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

export async function buildFilledBir2550Q(data: Bir2550QFormData, templateBytes?: ArrayBuffer) {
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

	output.registerFontkit(fontkit)
	const font = await output.embedFont(await loadOverlayFont(), { subset: true })
	drawPageOne(output.getPage(0), font, data)
	drawPageTwo(output.getPage(1), font, data)
	output.setTitle("BIR Form No. 2550Q - Quarterly Value-Added Tax Return")
	output.setSubject("April 2024 ENCS")
	output.setCreator("Quanby Accounting")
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
