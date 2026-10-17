import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	calculateAggregatePayable,
	calculatePartyTax,
	type Bir1701QFormData,
	type Party,
} from "./1701q-model"
import {
	drawPdfCharacterRows,
	drawPdfWholeAmountCells,
	editableTinDigits,
} from "./pdf-character-cells"

export const BIR_1701Q_TEMPLATE_URL = "/bir-forms/1701Q-Jan-2018-final-rev2-copy.pdf"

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
	size = 7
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
	boxBottom: number,
	size = 8
) {
	if (!checked) return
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
	const groups: Cell[] = []
	for (let group = 0; group < 4; group += 1) {
		const groupLeft = left + group * (groupWidth + gap)
		groups.push(...equalCells(groupLeft, groupLeft + groupWidth, group === 3 ? 5 : 3))
	}
	return groups
}

function drawPartyBackground(page: PDFPage, font: PDFFont, data: Bir1701QFormData, party: Party) {
	const taxpayer = party === "taxpayer"
	const info = taxpayer ? data.taxpayer : data.spouse
	const tinBottom = taxpayer ? 142.2 : 404.9
	const typeBottom = taxpayer ? 159.3 : 419.8
	const firstAtcBottom = taxpayer ? 176.4 : 434.7
	const secondAtcBottom = taxpayer ? 190.8 : 449.1
	const tinLeft = taxpayer ? 201.5 : 200
	const tinRight = taxpayer ? 446.5 : 445.8
	characters(page, font, editableTinDigits(info.tin), tinCells(tinLeft, tinRight), tinBottom, 7.2)
	characters(
		page,
		font,
		info.rdoCode,
		equalCells(taxpayer ? 532.5 : 534.3, 594.7, 3),
		tinBottom,
		7.2
	)

	if (taxpayer) {
		const boxes = {
			"single-proprietor": [112.9, 126.2],
			"professional": [220.4, 233.9],
			"estate": [323, 336.4],
			"trust": [407.6, 421],
		} as const
		const box = boxes[data.taxpayer.type]
		check(page, font, true, box[0], box[1], typeBottom)
	} else {
		const boxes = {
			"single-proprietor": [141.1, 152.4],
			"professional": [271.6, 282.8],
			"compensation-earner": [405.2, 416.5],
		} as const
		const box = boxes[data.spouse.type]
		check(page, font, true, box[0], box[1], typeBottom)
	}

	const graduatedBoxes: Partial<Record<string, Cell>> = taxpayer
		? {
				II012: [156.8, 170.3],
				II014: [302.6, 316.1],
				II013: [464.5, 478],
			}
		: {
				II012: [52.4, 63.8],
				II014: [186.8, 198.1],
				II013: [331.8, 343.1],
				II011: [468, 479.4],
			}
	const eightPercentBoxes: Partial<Record<string, Cell>> = taxpayer
		? {
				II015: [157, 170.4],
				II017: [303, 316.3],
				II016: [464.8, 478.2],
			}
		: {
				II015: [52.6, 63.8],
				II017: [186.8, 198.1],
				II016: [331.8, 343.1],
			}
	const atcBox = graduatedBoxes[info.atc] ?? eightPercentBoxes[info.atc]
	if (atcBox) {
		check(
			page,
			font,
			true,
			atcBox[0],
			atcBox[1],
			graduatedBoxes[info.atc] ? firstAtcBottom : secondAtcBottom
		)
	}
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1701QFormData) {
	characters(page, font, data.year, equalCells(87.4, 145.8, 4), 110.8, 7.4)
	const quarterBoxes = {
		first: [189.6, 200.9],
		second: [233.6, 244.9],
		third: [291.5, 302.8],
	} as const
	const quarter = quarterBoxes[data.quarter]
	check(page, font, true, quarter[0], quarter[1], 110.8)
	check(page, font, data.amendedReturn === "yes", 423.2, 434.5, 110.8)
	check(page, font, data.amendedReturn === "no", 464.9, 476.2, 110.8)
	characters(page, font, data.numberOfAttachments, equalCells(566.6, 594.7, 2), 110.8)

	drawPartyBackground(page, font, data, "taxpayer")
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayer.name,
		[{ left: 15.74, right: 595.42, columns: 40, fieldBottom: 218.5 }],
		{ size: 7.25, bottomGap: 2.25 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayer.registeredAddress,
		[
			{ left: 15.74, right: 595.42, columns: 40, fieldBottom: 245.7 },
			{ left: 15.74, right: 475.57, columns: 32, fieldBottom: 259.7 },
		],
		{ size: 7, bottomGap: 2.25 }
	)
	characters(page, font, data.taxpayer.zipCode, equalCells(533.4, 594.7, 4), 262.8)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.taxpayer.dateOfBirth).replace(/\D/g, ""),
		[{ left: 21, right: 122, columns: 8, fieldBottom: 290.7 }],
		{ size: 7, bottomGap: 2.25 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayer.emailAddress,
		[{ left: 247.2, right: 470.1, columns: 15, fieldBottom: 290.7 }],
		{ size: 6.6, bottomGap: 2.25 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayer.citizenship,
		[{ left: 21, right: 236.4, columns: 15, fieldBottom: 318.2 }],
		{ size: 7, bottomGap: 2.25 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayer.foreignTaxNumber,
		[{ left: 247.2, right: 469.6, columns: 15, fieldBottom: 318.2 }],
		{ size: 7, bottomGap: 2.25 }
	)
	check(page, font, data.taxpayer.claimsForeignTaxCredits === "yes", 504, 517.4, 318.2)
	check(page, font, data.taxpayer.claimsForeignTaxCredits === "no", 550.2, 563.5, 318.2)
	check(page, font, data.taxpayer.taxRate === "graduated", 59.9, 73.2, 341.9)
	check(page, font, data.taxpayer.taxRate === "eight-percent", 60.5, 73.9, 363.7)
	check(page, font, data.taxpayer.deductionMethod === "itemized", 227.3, 240.6, 341.9)
	check(page, font, data.taxpayer.deductionMethod === "osd", 358, 371.4, 341.8)

	drawPartyBackground(page, font, data, "spouse")
	drawPdfCharacterRows(
		page,
		font,
		data.spouse.name,
		[{ left: 98, right: 590, columns: 34, fieldBottom: 477.1 }],
		{ size: 7.25, bottomGap: 2.25 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.spouse.citizenship,
		[{ left: 21, right: 236.2, columns: 15, fieldBottom: 504.6 }],
		{ size: 7, bottomGap: 2.25 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.spouse.foreignTaxNumber,
		[{ left: 247, right: 469.4, columns: 15, fieldBottom: 504.6 }],
		{ size: 7, bottomGap: 2.25 }
	)
	check(page, font, data.spouse.claimsForeignTaxCredits === "yes", 504.2, 515.5, 504.6)
	check(page, font, data.spouse.claimsForeignTaxCredits === "no", 550.7, 562, 504.6)
	check(page, font, data.spouse.taxRate === "graduated", 60, 73.3, 528.2)
	check(page, font, data.spouse.taxRate === "eight-percent", 60.4, 73.8, 550)
	check(page, font, data.spouse.deductionMethod === "itemized", 227.2, 240.6, 528.2)
	check(page, font, data.spouse.deductionMethod === "osd", 358, 371.4, 528.2)

	const taxpayer = calculatePartyTax(data, "taxpayer")
	const spouse = calculatePartyTax(data, "spouse")
	const partThreeBottoms = [602.1, 618.1, 634.1, 650, 666]
	const taxpayerValues = [
		taxpayer.selectedTaxDue,
		taxpayer.totalCredits,
		taxpayer.taxPayable,
		taxpayer.totalPenalties,
		taxpayer.totalAmountPayable,
	]
	const spouseValues = [
		spouse.selectedTaxDue,
		spouse.totalCredits,
		spouse.taxPayable,
		spouse.totalPenalties,
		spouse.totalAmountPayable,
	]
	for (const [index, bottom] of partThreeBottoms.entries()) {
		amount(page, font, taxpayerValues[index]!, 362.6, 116.4, bottom)
		amount(page, font, spouseValues[index]!, 479.5, 115.3, bottom)
	}
	amount(page, font, calculateAggregatePayable(data), 362.6, 232.2, 681.9)

	text(page, font, data.signatoryName, 93.4, 353.8, 738.6, 7, "center")
	characters(page, font, data.authorizedRepresentativeTin, tinCells(458, 590.1), 738.6, 5.5)

	const paymentBottoms = [788.4, 804.2, 820.2, 846]
	for (const [index, row] of data.paymentRows.entries()) {
		const bottom = paymentBottoms[index]!
		if (index === 3) {
			drawPdfCharacterRows(
				page,
				font,
				row.particulars,
				[{ left: 21, right: 111.9, columns: 6, fieldBottom: bottom }],
				{ size: 5.3, bottomGap: BOTTOM_GAP }
			)
		}
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 122.7, right: 198.5, columns: 5, fieldBottom: bottom }],
			{ size: 5.8, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 209.3, right: 357.6, columns: 10, fieldBottom: bottom }],
			{ size: 5.8, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 368.4, right: 474.2, columns: 8, fieldBottom: bottom }],
			{ size: 5.8, bottomGap: BOTTOM_GAP }
		)
		amount(page, font, amountValue(row.amount), 485, 105.1, bottom)
	}
	text(page, font, data.machineValidationDetails, 21, 405, 904, 5.8)
	text(page, font, data.receivingOfficeDetails, 430, 160, 904, 5.5, "center")
}

function drawScheduleAmounts(
	page: PDFPage,
	font: PDFFont,
	data: Bir1701QFormData,
	party: Party,
	x: number
) {
	const computed = calculatePartyTax(data, party)
	const grad = party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated
	const eight = party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
	const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const graduatedValues = [
		amountValue(grad.sales),
		data[party].deductionMethod === "itemized" ? amountValue(grad.costOfSales) : 0,
		computed.graduated.grossIncome,
		computed.graduated.itemizedDeductions,
		computed.graduated.osd,
		computed.graduated.netIncome,
		amountValue(grad.previousQuarterTaxableIncome),
		amountValue(grad.nonOperatingIncome),
		amountValue(grad.gppShare),
		computed.graduated.totalTaxableIncome,
		computed.graduated.taxDue,
	]
	const graduatedBottoms = [
		176.9, 192.9, 208.8, 235.7, 246.5, 262.5, 278.5, 294.4, 310.4, 327.3, 343.2,
	]
	const eightValues = [
		amountValue(eight.sales),
		amountValue(eight.nonOperatingIncome),
		computed.eightPercent.currentQuarterIncome,
		amountValue(eight.previousQuarterTaxableIncome),
		computed.eightPercent.cumulativeTaxableIncome,
		computed.eightPercent.allowableReduction,
		computed.eightPercent.taxableIncome,
		computed.eightPercent.taxDue,
	]
	const eightBottoms = [390.6, 406.6, 422.6, 438.4, 454.4, 471.6, 487.5, 504.4]
	const creditValues = [
		amountValue(credits.priorYearExcess),
		amountValue(credits.previousQuarterPayments),
		amountValue(credits.previousQuarterWithheld),
		amountValue(credits.currentQuarterWithheld),
		amountValue(credits.previouslyFiled),
		amountValue(credits.foreignTaxCredits),
		amountValue(credits.otherAmount),
		computed.totalCredits,
		computed.taxPayable,
	]
	const creditBottoms = [535.9, 551.8, 567.8, 583.8, 599.7, 615.7, 631.7, 647.5, 667.2]
	const penaltyValues = [
		computed.surcharge,
		computed.interest,
		computed.compromise,
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const penaltyBottoms = [698.6, 714.6, 730.5, 746.5, 766.1]
	for (const [index, value] of graduatedValues.entries())
		amount(page, font, value, x, 120, graduatedBottoms[index]!)
	for (const [index, value] of eightValues.entries())
		amount(page, font, value, x, 120, eightBottoms[index]!)
	for (const [index, value] of creditValues.entries())
		amount(page, font, value, x, 120, creditBottoms[index]!)
	for (const [index, value] of penaltyValues.entries())
		amount(page, font, value, x, 120, penaltyBottoms[index]!)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1701QFormData) {
	characters(page, font, data.taxpayer.tin, tinCells(18.8, 202), 98.4, 5.8)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayer.name,
		[{ left: 212.8, right: 592, columns: 26, fieldBottom: 98.4 }],
		{ size: 6.2, bottomGap: 2.25 }
	)
	text(
		page,
		font,
		`${data.taxpayerGraduated.nonOperatingDescription} / ${data.spouseGraduated.nonOperatingDescription}`,
		170,
		180,
		294.4,
		4.6
	)
	text(
		page,
		font,
		`${data.taxpayerEightPercent.nonOperatingDescription} / ${data.spouseEightPercent.nonOperatingDescription}`,
		165,
		185,
		406.6,
		4.6
	)
	text(
		page,
		font,
		`${data.taxpayerCredits.otherDescription} / ${data.spouseCredits.otherDescription}`,
		175,
		175,
		631.7,
		4.6
	)
	drawScheduleAmounts(page, font, data, "taxpayer", 356)
	drawScheduleAmounts(page, font, data, "spouse", 476)
}

export async function buildFilledBir1701Q(
	data: Bir1701QFormData,
	templateBytes?: ArrayBuffer | Uint8Array
) {
	assertValidBirAmounts(data, true)
	const bytes: ArrayBuffer | Uint8Array =
		templateBytes ??
		(await fetch(BIR_1701Q_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("Unable to load the BIR 1701Q PDF template.")
			return response.arrayBuffer()
		}))
	const source = await PDFDocument.load(bytes, { ignoreEncryption: true })
	if (source.getPageCount() !== 2) throw new Error("The BIR 1701Q template must contain two pages.")

	const output = await PDFDocument.create()
	const pages = await output.copyPages(source, [0, 1])
	for (const page of pages) output.addPage(page)
	const font = await output.embedFont(StandardFonts.Helvetica)
	drawPageOne(pages[0]!, font, data)
	drawPageTwo(pages[1]!, font, data)
	output.setTitle("BIR Form No. 1701Q - Quarterly Income Tax Return")
	output.setSubject("Completed BIR Form No. 1701Q")
	output.setCreator("Quanby POS + Accounting")
	output.setProducer("Quanby POS + Accounting")
	return output.save({ useObjectStreams: false })
}

export function pdf1701QBlobFromBytes(bytes: Uint8Array) {
	return new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
}

export function pdf1701QDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (const byte of bytes) binary += String.fromCharCode(byte)
	return `data:application/pdf;base64,${btoa(binary)}`
}
