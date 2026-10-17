import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	calculateAggregatePayable,
	calculatePartyTax,
	type Bir1701AFormData,
	type ComputedPartyTax,
	type Party,
} from "./1701a-model"
import { drawPdfCharacterRows, drawPdfWholeAmountCells } from "./pdf-character-cells"

export const BIR_1701A_TEMPLATE_URL = "/bir-forms/1701A-Jan-2018-v5-with-rates.pdf"

const PAGE_HEIGHT = 936
const BOTTOM_GAP = 2.35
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
}

function fit(font: PDFFont, value: string, width: number, preferred: number) {
	const text = clean(value.trim())
	let size = preferred
	while (size > 3.5 && font.widthOfTextAtSize(text, size) > width - 4) size -= 0.25
	if (font.widthOfTextAtSize(text, size) <= width - 4) return { text, size }
	let shortened = text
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

function tin(
	page: PDFPage,
	font: PDFFont,
	value: string,
	fieldBottom: number,
	groups: readonly [number, number][]
) {
	const cells = groups.slice(0, 3).flatMap(([left, right]) => equalCells(left, right, 3))
	characters(page, font, value.slice(0, 9), cells, fieldBottom)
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
	const y = baseline(font, size, boxBottom) - 0.8
	page.drawText("X", {
		x: left + (right - left - font.widthOfTextAtSize("X", size)) / 2,
		y,
		font,
		size,
	})
}

function dateText(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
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

function drawPageOneAmounts(page: PDFPage, font: PDFFont, computed: ComputedPartyTax, x: number) {
	const values = [
		computed.selectedTaxDue,
		computed.totalCredits,
		computed.netTaxPayable,
		computed.secondInstallment,
		computed.amountTaxPayable,
		computed.surcharge,
		computed.interest,
		computed.compromise,
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const bottoms = [458.5, 476.5, 494.5, 513, 531, 549, 567, 585, 603, 621]
	for (const [index, value] of values.entries()) {
		amount(page, font, value, x, 115, bottoms[index]!)
	}
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1701AFormData) {
	characters(
		page,
		font,
		`${data.filingMonth.padStart(2, "0")}${data.year}`,
		equalCells(112.5, 194.6, 6),
		131.5,
		7.5
	)
	check(page, font, data.amendedReturn === "yes", 294.2, 307.1, 125.2)
	check(page, font, data.amendedReturn === "no", 337.2, 350.2, 125.2)
	check(page, font, data.shortPeriodReturn === "yes", 482.8, 495.8, 125.2)
	check(page, font, data.shortPeriodReturn === "no", 531.6, 544.6, 125.2)

	tin(page, font, data.taxpayerTin, 169.6, [
		[27.8, 71.6],
		[85.9, 129.6],
		[143.7, 187.4],
		[201.6, 265.5],
	])
	characters(page, font, data.taxpayerRdoCode, equalCells(285.5, 350.5, 3), 169.6)
	check(page, font, data.taxpayerType === "single-proprietor", 392.6, 405.5, 167.5)
	check(page, font, data.taxpayerType === "professional", 496.5, 509.5, 167.5)

	const atcBoxes: Record<string, [number, number, number]> = {
		II012: [156.4, 169.4, 184.7],
		II014: [339.2, 352.2, 184.7],
		II015: [156.4, 169.4, 202.4],
		II017: [339.2, 352.2, 202.4],
	}
	const selectedAtc = atcBoxes[data.taxpayerAtc]
	if (selectedAtc) check(page, font, true, selectedAtc[0], selectedAtc[1], selectedAtc[2])
	else if (data.taxpayerAtc.trim())
		throw new Error("Select a supported taxpayer ATC before generating Form 1701A.")

	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerName,
		[{ left: 14.9, right: 598.3, columns: 40, fieldBottom: 232.6 }],
		{ size: 7.5, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 14.9, right: 598.3, columns: 40, fieldBottom: 261.3 },
			{ left: 14.9, right: 462.8, columns: 31, fieldBottom: 279.5 },
		],
		{ size: 7, bottomGap: 2.35 }
	)
	characters(page, font, data.zipCode, equalCells(528.5, 595.8, 4), 278.8)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.dateOfBirth).replace(/\D/g, ""),
		[{ left: 14.9, right: 126.5, columns: 8, fieldBottom: 309.5 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 126.5, right: 598.3, columns: 32, fieldBottom: 309.5 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerCitizenship,
		[{ left: 14.9, right: 226.3, columns: 15, fieldBottom: 338.5 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "yes", 263.4, 276.4, 336.2)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "no", 304.7, 317.7, 336.2)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerForeignTaxNumber,
		[{ left: 350.2, right: 598.3, columns: 16, fieldBottom: 338.5 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.taxpayerContactNumber, 12),
		[{ left: 14.9, right: 192.9, columns: 12, fieldBottom: 370.8 }],
		{ size: 7, bottomGap: 2.35 }
	)
	const civilBoxes = {
		"single": [233.8, 246.8],
		"married": [304.8, 317.8],
		"legally-separated": [377.3, 390.3],
		"widowed": [489.5, 502.5],
	} as const
	check(page, font, true, civilBoxes[data.civilStatus][0], civilBoxes[data.civilStatus][1], 363)
	check(page, font, data.spouseHasIncome === "yes", 193.6, 206.6, 386.6)
	check(page, font, data.spouseHasIncome === "no", 259.4, 272.4, 386.6)
	check(page, font, data.filingStatus === "joint", 421.5, 434.5, 386.6)
	check(page, font, data.filingStatus === "separate", 494.8, 507.8, 386.6)
	check(page, font, data.taxpayerTaxRate === "graduated", 80.5, 93.5, 409.5)
	check(page, font, data.taxpayerTaxRate === "eight-percent", 263.5, 276.5, 409.5)

	const taxpayer = calculatePartyTax(data, "taxpayer")
	const spouse = calculatePartyTax(data, "spouse")
	drawPageOneAmounts(page, font, taxpayer, 365.1)
	drawPageOneAmounts(page, font, spouse, 480.6)
	amount(page, font, calculateAggregatePayable(data), 407.2, 122.5, 639.2)

	check(page, font, data.overpaymentChoice === "refund", 60.4, 73.4, 660.1)
	check(page, font, data.overpaymentChoice === "tcc", 158.3, 171.3, 660.1)
	check(page, font, data.overpaymentChoice === "carryover", 352.8, 365.8, 660.1)
	text(page, font, data.signatoryName, 14.3, 432, 721.5, 7, "center")
	characters(page, font, data.numberOfAttachments, equalCells(554.9, 595.8, 2), 734.7)

	const paymentBottoms = [780.5, 798.8, 817]
	for (const [index, row] of data.paymentRows.entries()) {
		const bottom = paymentBottoms[index]!
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 111.5, right: 194.4, columns: 6, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 194.4, right: 365.8, columns: 12, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 365.8, right: 480.6, columns: 8, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		amount(page, font, amountValue(row.amount), 480.6, 115.2, bottom)
	}
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentParticulars,
		[{ left: 14.3, right: 111.5, columns: 7, fieldBottom: 850 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentDraweeBank,
		[{ left: 111.5, right: 194.4, columns: 6, fieldBottom: 850 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentNumber,
		[{ left: 194.4, right: 365.8, columns: 12, fieldBottom: 850 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.otherPaymentDate).replace(/\D/g, ""),
		[{ left: 365.8, right: 480.6, columns: 8, fieldBottom: 850 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	amount(page, font, amountValue(data.otherPaymentAmount), 480.6, 115.2, 850)
	text(page, font, data.machineValidationDetails, 14.3, 413, 898, 6)
	text(page, font, data.receivingOfficeDetails, 427.3, 168.5, 898, 6, "center")
}

function drawComputationAmounts(
	page: PDFPage,
	font: PDFFont,
	data: Bir1701AFormData,
	party: Party,
	x: number
) {
	const computed = calculatePartyTax(data, party)
	const grad = party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated
	const eight = party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
	const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits

	const values: [number, number][] = [
		[amountValue(grad.sales), 164],
		[amountValue(grad.returns), 181],
		[computed.graduated.netSales, 198],
		[computed.graduated.osd, 215],
		[computed.graduated.netIncome, 232],
		[amountValue(grad.other1Amount), 262],
		[amountValue(grad.other2Amount), 280],
		[amountValue(grad.gppShare), 296],
		[computed.graduated.totalOtherIncome, 312],
		[computed.graduated.totalTaxableIncome, 328],
		[computed.graduated.taxDue, 345],
		[amountValue(eight.sales), 374],
		[amountValue(eight.returns), 391],
		[computed.eightPercent.netSales, 408],
		[amountValue(eight.other1Amount), 438],
		[amountValue(eight.other2Amount), 456],
		[computed.eightPercent.totalOtherIncome, 472],
		[computed.eightPercent.totalTaxableIncome, 486],
		[computed.eightPercent.reduction, 509],
		[computed.eightPercent.taxableIncome, 526],
		[computed.eightPercent.taxDue, 543],
		[amountValue(credits.priorYearExcess), 570],
		[amountValue(credits.firstThreeQuarterPayments), 586],
		[amountValue(credits.firstThreeQuarterWithheld), 602],
		[amountValue(credits.fourthQuarterWithheld), 618],
		[amountValue(credits.previouslyFiled), 634],
		[amountValue(credits.foreignTaxCredits), 650],
		[amountValue(credits.otherAmount), 666],
		[computed.totalCredits, 682],
		[computed.netTaxPayable, 699],
	]
	for (const [value, bottom] of values) amount(page, font, value, x, 115.3, bottom)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1701AFormData) {
	tin(page, font, data.taxpayerTin, 109.5, [
		[14.3, 57.5],
		[71.8, 115],
		[129.3, 172.5],
		[186.8, 250.6],
	])
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerLastName,
		[{ left: 207, right: 595.8, columns: 26, fieldBottom: 109.5 }],
		{ size: 7, bottomGap: 2.35 }
	)

	const taxX = 365.5
	const spouseX = 480.7
	drawComputationAmounts(page, font, data, "taxpayer", taxX)
	drawComputationAmounts(page, font, data, "spouse", spouseX)
	text(
		page,
		font,
		`${data.taxpayerGraduated.other1Description} / ${data.spouseGraduated.other1Description}`,
		14.3,
		337.7,
		262,
		6
	)
	text(
		page,
		font,
		`${data.taxpayerGraduated.other2Description} / ${data.spouseGraduated.other2Description}`,
		14.3,
		337.7,
		280,
		6
	)
	// The shared printed description cells show the taxpayer description; both amount columns remain distinct.
	text(page, font, data.taxpayerEightPercent.other1Description, 14.3, 337.7, 438, 6)
	text(page, font, data.taxpayerEightPercent.other2Description, 14.3, 337.7, 456, 6)
	text(page, font, data.taxpayerCredits.otherDescription, 171.5, 170.5, 666, 5.5)

	tin(page, font, data.spouseTin, 746, [
		[27.8, 71.5],
		[85.8, 129.5],
		[143.8, 187.5],
		[201.8, 265.6],
	])
	characters(page, font, data.spouseRdoCode, equalCells(294, 337.5, 3), 746)
	check(page, font, data.spouseType === "single-proprietor", 395.4, 408.4, 743.8)
	check(page, font, data.spouseType === "professional", 496.1, 509.1, 743.8)

	const atcBoxes: Record<string, [number, number, number]> = {
		II012: [154.7, 167.7, 762],
		II014: [341.5, 354.5, 762],
		II015: [154.7, 167.7, 779],
		II017: [341.5, 354.5, 779],
	}
	const selectedAtc = atcBoxes[data.spouseAtc]
	if (selectedAtc) check(page, font, true, selectedAtc[0], selectedAtc[1], selectedAtc[2])
	else if (data.spouseAtc.trim())
		throw new Error("Select a supported spouse ATC before generating Form 1701A.")
	drawPdfCharacterRows(
		page,
		font,
		data.spouseName,
		[{ left: 14.9, right: 598.3, columns: 40, fieldBottom: 800 }],
		{ size: 7.5, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.spouseContactNumber, 11),
		[{ left: 109.5, right: 262.2, columns: 11, fieldBottom: 817 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseCitizenship,
		[{ left: 335, right: 595.8, columns: 18, fieldBottom: 817 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.spouseClaimsForeignTaxCredits === "yes", 152.2, 165.2, 832)
	check(page, font, data.spouseClaimsForeignTaxCredits === "no", 194.4, 207.4, 832)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseForeignTaxNumber,
		[{ left: 342.67, right: 598.32, columns: 17, fieldBottom: 833 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.spouseTaxRate === "graduated", 80.5, 93.5, 854)
	check(page, font, data.spouseTaxRate === "eight-percent", 263.4, 276.4, 854)
}

export async function buildFilledBir1701A(data: Bir1701AFormData, template?: ArrayBuffer) {
	assertValidBirAmounts(data, true)
	let bytes: ArrayBuffer
	if (template) {
		bytes = template
	} else {
		bytes = await fetch(BIR_1701A_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 1701A template could not be loaded.")
			return response.arrayBuffer()
		})
	}
	const pdf = await PDFDocument.load(bytes.slice(0))
	if (pdf.getPageCount() !== 2)
		throw new Error("The supplied BIR Form 1701A must contain two pages.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPageOne(pdf.getPage(0), font, data)
	drawPageTwo(pdf.getPage(1), font, data)
	return pdf.save()
}

export function pdfBlobFromBytes(bytes: Uint8Array) {
	return new Blob([bytes as BlobPart], { type: "application/pdf" })
}

export function pdfDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	const chunkSize = 0x8000
	for (let index = 0; index < bytes.length; index += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
	}
	return `data:application/pdf;base64,${btoa(binary)}`
}
