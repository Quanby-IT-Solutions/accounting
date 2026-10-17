import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	calculateAggregatePayable,
	calculateCompensation,
	calculateCredits,
	calculateEightPercentBusiness,
	calculateGraduatedBusiness,
	calculateNolco,
	calculatePayable,
	calculateReconciliation,
	calculateSummary,
	calculateTaxRelief,
	ORDINARY_DEDUCTION_LABELS,
	type Bir1701FormData,
	type Party,
} from "./1701-model"
import { drawPdfCharacterRows, drawPdfWholeAmountCells } from "./pdf-character-cells"

export const BIR_1701_TEMPLATE_URL = "/bir-forms/1701-Jan-2018-final-with-rates.pdf"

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
	const source = clean(value.trim())
	let size = preferred
	while (size > 3.5 && font.widthOfTextAtSize(source, size) > width - 4) size -= 0.25
	if (font.widthOfTextAtSize(source, size) <= width - 4) return { text: source, size }
	let shortened = source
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

function tinAt(
	page: PDFPage,
	font: PDFFont,
	value: string,
	fieldBottom: number,
	groups: readonly Cell[]
) {
	characters(
		page,
		font,
		value.slice(0, 9),
		groups.flatMap(([left, right]) => equalCells(left, right, 3)),
		fieldBottom
	)
}

function tin(page: PDFPage, font: PDFFont, value: string, fieldBottom: number) {
	tinAt(page, font, value, fieldBottom, [
		[14.4, 76],
		[81.8, 143.5],
		[149.4, 211],
	])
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
		y: baseline(font, size, boxBottom) - 0.8,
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
	value: number,
	x: number,
	width: number,
	bottom: number,
	size = 7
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
		{ size, bottomGap: BOTTOM_GAP }
	)
}

const TAXPAYER_X = 321.5
const SPOUSE_X = 453
const AMOUNT_WIDTH = 133

function partyAmount(page: PDFPage, font: PDFFont, party: Party, value: number, bottom: number) {
	money(page, font, value, party === "taxpayer" ? TAXPAYER_X : SPOUSE_X, AMOUNT_WIDTH, bottom)
}

function drawReturnChoices(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	const types = {
		"single-proprietor": [110.2, 123.2],
		"professional": [207.1, 220.1],
		"estate": [293.8, 306.8],
		"trust": [363.3, 376.3],
		"compensation-earner": [429.4, 442.4],
	} as const
	check(page, font, true, types[data.taxpayerType][0], types[data.taxpayerType][1], 165.8)
	const atcBoxes: Record<string, [number, number, number]> = {
		II012: [152.2, 165.2, 177],
		II014: [294.2, 307.2, 177],
		II013: [451.4, 464.4, 177],
		II011: [30.5, 43.5, 194],
		II015: [152.2, 165.2, 194],
		II017: [294.2, 307.2, 194],
		II016: [451.4, 464.4, 194],
	}
	const selected = atcBoxes[data.taxpayerAtc]
	if (selected) check(page, font, true, selected[0], selected[1], selected[2])
	else if (data.taxpayerAtc.trim())
		throw new Error("Select a supported taxpayer ATC before generating Form 1701.")
}

function drawPageOneAmounts(page: PDFPage, font: PDFFont, data: Bir1701FormData, party: Party) {
	const result = calculatePayable(data, party)
	const values = [
		result.taxDue,
		result.credits,
		result.taxPayable,
		result.secondInstallment,
		result.amountTaxPayable,
		result.interest,
		result.surcharge,
		result.compromise,
		result.penalties,
		result.totalAmountPayable,
	]
	const bottoms = [472.9, 490.8, 506.6, 524.5, 541.8, 558.7, 574.5, 590.8, 608.2, 624.5]
	for (const [index, value] of values.entries()) {
		partyAmount(page, font, party, value, bottoms[index]!)
	}
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	characters(page, font, data.year, equalCells(125.4, 180.4, 4), 117.3, 7.5)
	check(page, font, data.amendedReturn === "yes", 294.2, 307.2, 114.8)
	check(page, font, data.amendedReturn === "no", 337.2, 350.2, 114.8)
	check(page, font, data.shortPeriodReturn === "yes", 482.8, 495.8, 114.8)
	check(page, font, data.shortPeriodReturn === "no", 531.6, 544.6, 114.8)
	tinAt(page, font, data.taxpayerTin, 149, [
		[192, 235],
		[249, 292],
		[306, 349],
	])
	characters(page, font, data.taxpayerRdoCode, equalCells(542.5, 595.8, 3), 149)
	drawReturnChoices(page, font, data)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerName,
		[{ left: 14.88, right: 598.2, columns: 40, fieldBottom: 226.94 }],
		{ size: 7.5, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 14.88, right: 598.2, columns: 40, fieldBottom: 253.18 },
			{ left: 14.88, right: 447.79, columns: 30, fieldBottom: 263.8 },
		],
		{ size: 7, bottomGap: 2.35 }
	)
	characters(page, font, data.zipCode, equalCells(527.8, 595.8, 4), 263.8)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.dateOfBirth).replace(/\D/g, ""),
		[{ left: 14.88, right: 126.62, columns: 8, fieldBottom: 289.8 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 126.62, right: 598.2, columns: 32, fieldBottom: 289.8 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerCitizenship,
		[{ left: 14.88, right: 226.49, columns: 15, fieldBottom: 318.4 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "yes", 263.4, 276.4, 315)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "no", 304.7, 317.7, 315)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerForeignTaxNumber,
		[{ left: 350.2, right: 598.2, columns: 16, fieldBottom: 318.4 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.taxpayerContactNumber, 12),
		[{ left: 14.88, right: 192.9, columns: 12, fieldBottom: 344.4 }],
		{ size: 7, bottomGap: 2.35 }
	)
	const civilBoxes = {
		"single": [240.5, 253.5],
		"married": [326, 339],
		"legally-separated": [413, 426],
		"widowed": [517.2, 530.2],
	} as const
	check(page, font, true, civilBoxes[data.civilStatus][0], civilBoxes[data.civilStatus][1], 342.8)
	check(page, font, data.spouseHasIncome === "yes", 193.6, 206.6, 359.7)
	check(page, font, data.spouseHasIncome === "no", 259.4, 272.4, 359.7)
	check(page, font, data.filingStatus === "joint", 421.5, 434.5, 359.7)
	check(page, font, data.filingStatus === "separate", 494.8, 507.8, 359.7)
	check(page, font, data.taxpayerExemptIncome === "yes", 203.8, 216.8, 374.5)
	check(page, font, data.taxpayerExemptIncome === "no", 257.4, 270.4, 374.5)
	check(page, font, data.taxpayerSpecialRateIncome === "yes", 504.8, 517.8, 374.5)
	check(page, font, data.taxpayerSpecialRateIncome === "no", 553, 566, 374.5)
	check(page, font, data.taxpayerTaxRate === "graduated", 61, 74, 394.4)
	check(page, font, data.taxpayerTaxRate === "eight-percent", 61, 74, 426.5)
	check(page, font, data.taxpayerDeductionMethod === "itemized", 223.5, 236.5, 394.4)
	check(page, font, data.taxpayerDeductionMethod === "osd", 354.3, 367.3, 394.4)
	drawPageOneAmounts(page, font, data, "taxpayer")
	drawPageOneAmounts(page, font, data, "spouse")
	money(page, font, calculateAggregatePayable(data), 379.8, 129.5, 639.8)
	check(page, font, data.overpaymentChoice === "refund", 60.4, 73.4, 672)
	check(page, font, data.overpaymentChoice === "tcc", 158.3, 171.3, 672)
	check(page, font, data.overpaymentChoice === "carryover", 352.8, 365.8, 672)
	text(page, font, data.signatoryName, 14.3, 432, 737, 7.5, "center")
	characters(page, font, data.numberOfAttachments, equalCells(554.9, 595.8, 2), 737)
	const paymentBottoms = [795.6, 811.4, 827.7]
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
		money(page, font, amountValue(row.amount), 480.6, 115.2, bottom)
	}
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentParticulars,
		[{ left: 14.3, right: 111.5, columns: 7, fieldBottom: 850.7 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentDraweeBank,
		[{ left: 111.5, right: 194.4, columns: 6, fieldBottom: 850.7 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentNumber,
		[{ left: 194.4, right: 365.8, columns: 12, fieldBottom: 850.7 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.otherPaymentDate).replace(/\D/g, ""),
		[{ left: 365.8, right: 480.6, columns: 8, fieldBottom: 850.7 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	money(page, font, amountValue(data.otherPaymentAmount), 480.6, 115.2, 850.7)
	text(page, font, data.machineValidationDetails, 14.3, 379.5, 897.9, 6)
	text(page, font, data.receivingOfficeDetails, 393.8, 202, 897.9, 6, "center")
}

function drawPageHeader(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	tin(page, font, data.taxpayerTin, 92.9)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerLastName,
		[{ left: 207, right: 595.8, columns: 26, fieldBottom: 92.9 }],
		{ size: 7, bottomGap: 2.35 }
	)
}

function drawSpouseChoices(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	const types = {
		"single-proprietor": [122.3, 135.3],
		"professional": [272.9, 285.9],
		"estate": [437.5, 450.5],
		"trust": [437.5, 450.5],
		"compensation-earner": [437.5, 450.5],
	} as const
	check(page, font, true, types[data.spouseType][0], types[data.spouseType][1], 136.2)
	const atcBoxes: Record<string, [number, number, number]> = {
		II012: [152.2, 165.2, 149.3],
		II014: [294.2, 307.2, 149.3],
		II013: [451.4, 464.4, 149.3],
		II011: [30.5, 43.5, 164.8],
		II015: [152.2, 165.2, 164.8],
		II017: [294.2, 307.2, 164.8],
		II016: [451.4, 464.4, 164.8],
	}
	const atc = atcBoxes[data.spouseAtc]
	if (atc) check(page, font, true, atc[0], atc[1], atc[2])
	else if (data.spouseAtc.trim())
		throw new Error("Select a supported spouse ATC before generating Form 1701.")
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	drawPageHeader(page, font, data)
	tinAt(page, font, data.spouseTin, 122.4, [
		[197, 240],
		[255, 298],
		[313, 356],
	])
	characters(page, font, data.spouseRdoCode, equalCells(542.5, 595.8, 3), 122.4)
	drawSpouseChoices(page, font, data)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseName,
		[{ left: 14.88, right: 598.2, columns: 40, fieldBottom: 191.3 }],
		{ size: 7.5, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.spouseContactNumber, 15),
		[{ left: 14.88, right: 235.6, columns: 15, fieldBottom: 214 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseCitizenship,
		[{ left: 253.6, right: 598.2, columns: 24, fieldBottom: 214 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.spouseClaimsForeignTaxCredits === "yes", 152.2, 165.2, 223.5)
	check(page, font, data.spouseClaimsForeignTaxCredits === "no", 194.4, 207.4, 223.5)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseForeignTaxNumber,
		[{ left: 343.51, right: 598.32, columns: 17, fieldBottom: 231.5 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.spouseExemptIncome === "yes", 203.8, 216.8, 240)
	check(page, font, data.spouseExemptIncome === "no", 257.4, 270.4, 240)
	check(page, font, data.spouseSpecialRateIncome === "yes", 504.8, 517.8, 240)
	check(page, font, data.spouseSpecialRateIncome === "no", 553, 566, 240)
	check(page, font, data.spouseTaxRate === "graduated", 61, 74, 261)
	check(page, font, data.spouseTaxRate === "eight-percent", 61, 74, 281)
	check(page, font, data.spouseDeductionMethod === "itemized", 223.5, 236.5, 261)
	check(page, font, data.spouseDeductionMethod === "osd", 354.3, 367.3, 261)

	const employerBottoms = [378.6, 409.7]
	for (const [index, employer] of data.employers.entries()) {
		const bottom = employerBottoms[index]!
		check(page, font, employer.owner === "taxpayer", 30.5, 43.5, bottom - 10)
		check(page, font, employer.owner === "spouse", 30.5, 43.5, bottom)
		drawPdfCharacterRows(
			page,
			font,
			employer.name,
			[{ left: 87, right: 303.8, columns: 15, fieldBottom: bottom - 15.2 }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		tinAt(page, font, employer.tin, bottom, [
			[379, 422],
			[437, 480],
			[495, 538],
		])
	}
	const employerContinuation = [435.7, 450.5]
	for (const [index, employer] of data.employers.entries()) {
		partyAmount(
			page,
			font,
			"taxpayer",
			amountValue(employer.compensationIncome),
			employerContinuation[index]!
		)
		money(
			page,
			font,
			amountValue(employer.taxWithheld),
			SPOUSE_X,
			AMOUNT_WIDTH,
			employerContinuation[index]!
		)
	}
	const taxpayerComp = calculateCompensation(data, "taxpayer")
	const spouseComp = calculateCompensation(data, "spouse")
	partyAmount(page, font, "taxpayer", taxpayerComp.gross, 467.3)
	money(page, font, spouseComp.gross, TAXPAYER_X, AMOUNT_WIDTH, 485.7)
	money(page, font, taxpayerComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 467.3)
	money(page, font, spouseComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 485.7)
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		const comp = calculateCompensation(data, party)
		for (const [value, bottom] of [
			[comp.gross, 538.4],
			[comp.nonTaxable, 553.8],
			[comp.taxable, 569.1],
			[comp.taxDue, 585.5],
		] as const) {
			partyAmount(page, font, party, value, bottom)
		}
		const graduated = calculateGraduatedBusiness(data, party)
		const input = party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated
		const scheduleValues = [
			amountValue(input.sales),
			amountValue(input.returns),
			graduated.netSales,
			amountValue(input.costOfSales),
			graduated.grossIncome,
			graduated.ordinaryDeductions,
			graduated.specialDeductions,
			graduated.nolco,
			graduated.totalItemizedDeductions,
			graduated.osd,
			graduated.netIncome,
			amountValue(input.other1Amount),
			amountValue(input.other2Amount),
			amountValue(input.gppShare),
			graduated.totalOtherIncome,
			graduated.taxableBusinessIncome,
			graduated.totalTaxableIncome,
			graduated.taxDue,
		]
		const bottoms = [
			623.5, 639.5, 655.5, 670.1, 685.9, 711.4, 726.2, 742, 757.8, 775.7, 792, 822.6, 838.5, 854.5,
			870.1, 886.4, 901.7, 917.5,
		]
		for (const [index, value] of scheduleValues.entries()) {
			partyAmount(page, font, party, value, bottoms[index]!)
		}
	}
	text(page, font, data.taxpayerGraduated.other1Description, 30.5, 276.7, 822.6, 6)
	text(page, font, data.taxpayerGraduated.other2Description, 30.5, 276.7, 838.5, 6)
}

function drawPageThree(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	drawPageHeader(page, font, data)
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		const input = party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
		const eight = calculateEightPercentBusiness(data, party)
		const values = [
			amountValue(input.sales),
			amountValue(input.otherAmount),
			eight.totalIncome,
			eight.reduction,
			eight.taxableIncome,
			eight.businessTaxDue,
			eight.totalTaxDue,
		]
		const bottoms = [131.1, 158.7, 174.5, 192.3, 208.7, 225, 241.3]
		for (const [index, value] of values.entries()) {
			partyAmount(page, font, party, value, bottoms[index]!)
		}
	}
	text(page, font, data.taxpayerEightPercent.otherDescription, 30.5, 276.7, 158.7, 6)

	const ordinaryBottoms = [
		270.4, 286.3, 302.2, 318.1, 334, 349.9, 365.8, 381.7, 397.6, 413.5, 429.4, 445.3, 461.2, 477.1,
		493, 508.9, 540.7, 556.6, 572.5, 588.4,
	]
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		const deductions =
			party === "taxpayer" ? data.taxpayerOrdinaryDeductions : data.spouseOrdinaryDeductions
		for (const [index, [key]] of ORDINARY_DEDUCTION_LABELS.entries()) {
			partyAmount(page, font, party, amountValue(deductions[key]), ordinaryBottoms[index]!)
		}
		partyAmount(page, font, party, calculateGraduatedBusiness(data, party).ordinaryDeductions, 608)
	}
	text(page, font, data.taxpayerOrdinaryDeductions.otherDescription, 42, 265, 588.5, 6)

	for (const party of ["taxpayer", "spouse"] as Party[]) {
		const rows =
			party === "taxpayer" ? data.taxpayerSpecialDeductions : data.spouseSpecialDeductions
		const bottoms = party === "taxpayer" ? [654.7, 668.9] : [710.9, 726.6]
		for (const [index, row] of rows.entries()) {
			text(page, font, row.description, 28, 281, bottoms[index]!, 6)
			text(page, font, row.legalBasis, 321.5, 133, bottoms[index]!, 6)
			money(page, font, amountValue(row.amount), 453, 133, bottoms[index]!)
		}
		money(
			page,
			font,
			calculateGraduatedBusiness(data, party).specialDeductions,
			453,
			133,
			party === "taxpayer" ? 685.3 : 742.9
		)
		const grad = calculateGraduatedBusiness(data, party)
		for (const [value, bottom] of [
			[grad.grossIncome, 789.9],
			[grad.ordinaryDeductions, 805.9],
			[Math.max(0, grad.grossIncome - grad.ordinaryDeductions), 821.9],
		] as const) {
			partyAmount(page, font, party, value, bottom)
		}
	}
	const taxpayerNolco = calculateNolco(data, "taxpayer")
	for (const [index, row] of data.taxpayerNolco.entries()) {
		const bottom = [875, 886, 897, 908][index]!
		text(page, font, row.yearIncurred, 28, 55, bottom, 6.5, "center")
		money(page, font, amountValue(row.amount), 83, 98, bottom, 6.5)
		money(page, font, amountValue(row.appliedPrevious), 181, 98, bottom, 6.5)
		money(page, font, amountValue(row.expired), 279, 98, bottom, 6.5)
		money(page, font, amountValue(row.appliedCurrent), 377, 98, bottom, 6.5)
		money(page, font, taxpayerNolco[index]!.remaining, 475, 111, bottom, 6.5)
	}
	money(
		page,
		font,
		taxpayerNolco.reduce((sum, row) => sum + row.appliedCurrent, 0),
		377,
		98,
		912,
		6.5
	)
}

function drawPageFour(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	drawPageHeader(page, font, data)
	const spouseNolco = calculateNolco(data, "spouse")
	for (const [index, row] of data.spouseNolco.entries()) {
		const bottom = [150, 160.7, 171.4, 182][index]!
		text(page, font, row.yearIncurred, 28, 55, bottom, 6.5, "center")
		money(page, font, amountValue(row.amount), 83, 98, bottom, 6.5)
		money(page, font, amountValue(row.appliedPrevious), 181, 98, bottom, 6.5)
		money(page, font, amountValue(row.expired), 279, 98, bottom, 6.5)
		money(page, font, amountValue(row.appliedCurrent), 377, 98, bottom, 6.5)
		money(page, font, spouseNolco[index]!.remaining, 475, 111, bottom, 6.5)
	}
	money(
		page,
		font,
		spouseNolco.reduce((sum, row) => sum + row.appliedCurrent, 0),
		377,
		98,
		192.9,
		6.5
	)
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		const summary = calculateSummary(data, party)
		const summaryValues = [
			summary.regularTaxDue,
			summary.specialTaxDue,
			summary.governmentAgencyShare,
			summary.netSpecialRateTaxDue,
			summary.totalIncomeTaxDue,
		]
		for (const [index, value] of summaryValues.entries()) {
			partyAmount(page, font, party, value, [221.4, 236.7, 251, 265.3, 280][index]!)
		}
		const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
		const compensation = calculateCompensation(data, party)
		const creditValues = [
			amountValue(credits.priorYearExcess),
			amountValue(credits.firstThreeQuarterPayments),
			amountValue(credits.firstThreeQuarterWithheld),
			amountValue(credits.fourthQuarterWithheld),
			compensation.withheld,
			amountValue(credits.previouslyFiled),
			amountValue(credits.foreignTaxCredits),
			amountValue(credits.specialTaxCredit),
			amountValue(credits.otherAmount),
			calculateCredits(data, party),
		]
		for (const [index, value] of creditValues.entries()) {
			partyAmount(page, font, party, value, 307.1 + index * 14.75)
		}
		const relief = calculateTaxRelief(data, party)
		const reliefInput = party === "taxpayer" ? data.taxpayerTaxRelief : data.spouseTaxRelief
		const reliefValues = [
			amountValue(reliefInput.specialRegularTaxOtherwiseDue),
			amountValue(reliefInput.specialDeductionTaxRelief),
			relief.specialSubtotal,
			amountValue(reliefInput.specialIncomeTaxDue),
			relief.specialBeforeCredit,
			relief.specialCredit,
			relief.specialTotal,
			amountValue(reliefInput.exemptRegularTaxOtherwiseDue),
			amountValue(reliefInput.exemptDeductionTaxRelief),
			relief.exemptTotal,
		]
		const reliefBottoms = [488, 504.5, 519.4, 535, 551, 567, 582.5, 609.7, 625.5, 641]
		for (const [index, value] of reliefValues.entries()) {
			partyAmount(page, font, party, value, reliefBottoms[index]!)
		}
		const reconciliation =
			party === "taxpayer" ? data.taxpayerReconciliation : data.spouseReconciliation
		const result = calculateReconciliation(data, party)
		partyAmount(page, font, party, amountValue(reconciliation.netIncomePerBooks), 680)
		for (const [index, row] of reconciliation.nonDeductible.entries()) {
			const bottom = [699, 716, 733][index]!
			if (party === "taxpayer") text(page, font, row.description, 35, 272, bottom, 6)
			partyAmount(page, font, party, amountValue(row.amount), bottom)
		}
		partyAmount(page, font, party, result.totalBeforeDeductions, 749)
		for (const [index, row] of reconciliation.nonTaxable.entries()) {
			const bottom = [771, 786][index]!
			if (party === "taxpayer") text(page, font, row.description, 35, 272, bottom, 6)
			partyAmount(page, font, party, amountValue(row.amount), bottom)
		}
		for (const [index, row] of reconciliation.specialDeductions.entries()) {
			const bottom = [811, 826][index]!
			if (party === "taxpayer") text(page, font, row.description, 35, 272, bottom, 6)
			partyAmount(page, font, party, amountValue(row.amount), bottom)
		}
		partyAmount(page, font, party, result.deductions, 840)
		partyAmount(page, font, party, result.netTaxableIncome, 856)
	}
	text(page, font, data.taxpayerCredits.otherDescription, 168, 138, 425.1, 5.5)
}

export async function buildFilledBir1701(data: Bir1701FormData, template?: ArrayBuffer) {
	assertValidBirAmounts(data, true)
	let bytes: ArrayBuffer
	if (template) {
		bytes = template
	} else {
		bytes = await fetch(BIR_1701_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 1701 template could not be loaded.")
			return response.arrayBuffer()
		})
	}
	const pdf = await PDFDocument.load(bytes.slice(0))
	if (pdf.getPageCount() !== 4) {
		throw new Error("The supplied BIR Form 1701 must contain four pages.")
	}
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPageOne(pdf.getPage(0), font, data)
	drawPageTwo(pdf.getPage(1), font, data)
	drawPageThree(pdf.getPage(2), font, data)
	drawPageFour(pdf.getPage(3), font, data)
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
