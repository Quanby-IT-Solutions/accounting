import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import {
	birContactCapacity,
	normalizeBirContactNumber,
} from "@/features/bir-compliance/lib/contact-number"
import {
	assertValidBirAmounts,
	subtractTaxAmounts,
} from "@/features/bir-compliance/lib/tax-arithmetic"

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
	validateBir1701Form,
	type Bir1701FormData,
	type Party,
} from "./1701-model"
import {
	drawPdfWholeAmountCells,
	drawStrictPdfCharacterRows,
	pdfTinDigits,
	type PdfCharacterRow,
} from "./pdf-character-cells"

export const BIR_1701_TEMPLATE_URL = "/bir-forms/1701-Jan-2018-final-with-rates.pdf"

const PAGE_HEIGHT = 936
const BOTTOM_GAP = 2.35
type Cell = readonly [number, number]

const EMAIL_CELLS: readonly Cell[] = [
	[126.98, 140.9],
	[141.14, 154.94],
	[155.18, 169.22],
	[169.46, 183.5],
	[183.74, 197.81],
	[198.05, 212.09],
	[212.33, 226.49],
	[226.73, 240.77],
	[241.01, 255.41],
	[255.65, 269.81],
	[270.05, 284.21],
	[284.45, 298.37],
	[298.61, 313.13],
	[313.37, 328.15],
	[328.39, 342.55],
	[342.79, 356.95],
	[357.19, 371.47],
	[371.71, 386.71],
	[386.95, 402.07],
	[402.31, 417.31],
	[417.55, 432.55],
	[432.79, 447.79],
	[448.03, 462.7],
	[462.94, 477.58],
	[477.82, 491.74],
	[491.98, 505.9],
	[506.14, 522.22],
	[522.46, 538.54],
	[538.78, 552.7],
	[552.94, 568.06],
	[568.3, 583.42],
	[583.66, 598.2],
]
const FOREIGN_TAX_CELLS: readonly Cell[] = [
	[357.19, 371.47],
	[371.71, 386.71],
	[386.95, 402.07],
	[402.31, 417.31],
	[417.55, 432.55],
	[432.79, 447.79],
	[448.03, 462.7],
	[462.94, 477.58],
	[477.82, 491.74],
	[491.98, 505.9],
	[506.14, 522.22],
	[522.46, 538.54],
	[538.78, 552.7],
	[552.94, 568.06],
	[568.3, 583.42],
	[583.66, 598.2],
]

const PAGE_TWO_TIN_CELLS: readonly Cell[] = [
	[15.6, 27.96],
	[28.2, 41.28],
	[41.52, 54.0],
	[55.44, 68.06],
	[68.3, 81.5],
	[81.74, 94.34],
	[95.78, 108.38],
	[108.62, 121.82],
	[122.06, 134.66],
	[136.1, 149.78],
	[150.26, 164.54],
	[165.02, 179.18],
	[179.66, 193.94],
	[194.42, 208.61],
]
const PAGE_TWO_NAME_CELLS: readonly Cell[] = [
	[209.09, 223.73],
	[223.97, 238.73],
	[238.97, 253.73],
	[253.97, 268.73],
	[268.97, 283.73],
	[283.97, 298.73],
	[298.97, 313.73],
	[313.97, 328.75],
	[328.99, 343.75],
	[343.99, 358.75],
	[358.99, 373.75],
	[373.99, 388.75],
	[388.99, 403.75],
	[403.99, 418.75],
	[418.99, 433.75],
	[433.99, 448.75],
	[448.99, 463.78],
	[464.02, 478.78],
	[479.02, 493.78],
	[494.02, 508.78],
	[509.02, 523.78],
	[524.02, 538.78],
	[539.02, 553.78],
	[554.02, 568.78],
	[569.02, 583.78],
	[584.02, 598.2],
]

// Remove only preprinted value glyphs, preserving the template cell dividers.
function clearPrintedTinValues(pdf: PDFDocument) {
	const glyphBounds: readonly (readonly (readonly [number, number, number, number])[])[] = [
		[
			[374.83, 381.5, 137.62, 149.62],
			[390.07, 396.74, 137.62, 149.62],
			[405.43, 412.1, 137.62, 149.62],
			[420.67, 427.34, 137.62, 149.62],
			[435.91, 442.58, 137.62, 149.62],
		],
		[
			[139.22, 145.89, 79.78, 91.78],
			[153.86, 160.53, 79.78, 91.78],
			[168.62, 175.29, 79.78, 91.78],
			[183.26, 189.93, 79.78, 91.78],
			[198.05, 204.72, 79.78, 91.78],
			[377.11, 383.78, 110.74, 122.74],
			[392.23, 398.9, 110.74, 122.74],
			[407.35, 414.02, 110.74, 122.74],
			[422.47, 429.14, 110.74, 122.74],
			[437.59, 444.26, 110.74, 122.74],
		],
		[
			[140.54, 147.21, 80.38, 92.38],
			[155.18, 161.85, 80.38, 92.38],
			[169.94, 176.61, 80.38, 92.38],
			[184.58, 191.25, 80.38, 92.38],
			[199.37, 206.04, 80.38, 92.38],
		],
		[
			[138.74, 145.41, 77.74, 89.74],
			[153.5, 160.17, 77.74, 89.74],
			[168.14, 174.81, 77.74, 89.74],
			[182.9, 189.57, 77.74, 89.74],
			[197.57, 204.24, 77.74, 89.74],
		],
	]
	for (const [index, bounds] of glyphBounds.entries()) {
		const page = pdf.getPage(index)
		for (const [left, right, top, bottom] of bounds) {
			page.drawRectangle({
				x: left - 0.3,
				y: page.getHeight() - bottom,
				width: right - left + 0.6,
				height: bottom - top,
				color: rgb(1, 1, 1),
			})
		}
	}
}

function equalCells(left: number, right: number, count: number): Cell[] {
	const width = (right - left) / count
	return Array.from({ length: count }, (_, index) => [
		left + width * index,
		left + width * (index + 1),
	])
}

function clean(value: string) {
	const normalized = value
		.replace(/[\r\n\t]/g, " ")
		.replace(/[–—]/g, "-")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
	if (/[^\u0020-\u007e\u00a0-\u00ff]/.test(normalized))
		throw new Error(
			"A Form 1701 text field contains characters unsupported by the PDF font. Review the value or use a supporting attachment; no characters have been removed."
		)
	return normalized
}

function drawPdfCharacterRows(
	page: PDFPage,
	font: PDFFont,
	value: string,
	rows: readonly PdfCharacterRow[],
	options: { size?: number; bottomGap?: number } = {}
) {
	return drawStrictPdfCharacterRows(page, font, clean(value), rows, options)
}

function fit(font: PDFFont, value: string, width: number, preferred: number) {
	const source = clean(value.trim())
	let size = preferred
	while (size > 3.5 && font.widthOfTextAtSize(source, size) > width - 4) size -= 0.25
	if (font.widthOfTextAtSize(source, size) <= width - 4) return { text: source, size }
	throw new Error(
		"The full text cannot fit in the printed Form 1701 field. Review the description or use a supporting attachment; no text has been truncated."
	)
}

function sharedDescription(taxpayer: string, spouse: string) {
	const first = taxpayer.trim(),
		second = spouse.trim()
	if (!second || first === second) return first
	return first ? `Taxpayer: ${first}; Spouse: ${second}` : `Spouse: ${second}`
}

function usesBusinessRate(
	data: Bir1701FormData,
	party: Party,
	rate: "graduated" | "eight-percent"
) {
	return data[`${party}TaxRate`] === rate && data[`${party}Type`] !== "compensation-earner"
}

function usesItemized(data: Bir1701FormData, party: Party) {
	return (
		usesBusinessRate(data, party, "graduated") && data[`${party}DeductionMethod`] === "itemized"
	)
}

function hasTaxCalculation(data: Bir1701FormData, party: Party) {
	return (
		data[`${party}TaxRate`] === "eight-percent" ||
		(data[`${party}TaxRate`] === "graduated" &&
			(data[`${party}Type`] === "compensation-earner" || Boolean(data[`${party}DeductionMethod`])))
	)
}

function entered(value: string) {
	return value.trim() !== ""
}
function anyAmount(values: readonly string[]) {
	return values.some(entered)
}
function compIncomeEntered(data: Bir1701FormData, party: Party) {
	return data.employers.some(row => row.owner === party && entered(row.compensationIncome))
}
function compWithheldEntered(data: Bir1701FormData, party: Party) {
	return data.employers.some(row => row.owner === party && entered(row.taxWithheld))
}
function creditsEntered(data: Bir1701FormData, party: Party) {
	const { otherDescription: _description, ...amounts } = data[`${party}Credits`]
	return anyAmount(Object.values(amounts)) || compWithheldEntered(data, party)
}
function ordinaryEntered(data: Bir1701FormData, party: Party) {
	return anyAmount(
		ORDINARY_DEDUCTION_LABELS.map(([key]) => data[`${party}OrdinaryDeductions`][key])
	)
}
function specialEntered(data: Bir1701FormData, party: Party) {
	return data[`${party}SpecialDeductions`].some(row => entered(row.amount))
}
function nolcoEntered(data: Bir1701FormData, party: Party) {
	return data[`${party}Nolco`].some(row => entered(row.appliedCurrent))
}
function incomeCalculationEntered(data: Bir1701FormData, party: Party) {
	if (!hasTaxCalculation(data, party)) return false
	const compReady =
		compIncomeEntered(data, party) && entered(data[`${party}NonTaxableCompensation`])
	if (data[`${party}Type`] === "compensation-earner") return compReady
	if (["II013", "II016"].includes(data[`${party}Atc`]) && !compReady) return false
	if (usesBusinessRate(data, party, "eight-percent"))
		return entered(data[`${party}EightPercent`].sales)
	const input = data[`${party}Graduated`]
	return (
		entered(input.sales) &&
		entered(input.returns) &&
		(data[`${party}DeductionMethod`] === "osd" ||
			(entered(input.costOfSales) &&
				(ordinaryEntered(data, party) || specialEntered(data, party) || nolcoEntered(data, party))))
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

/** Long registered contact fields use their full printed area, without truncation. */
function longRegisteredText(
	page: PDFPage,
	font: PDFFont,
	value: string,
	rows: readonly { left: number; right: number; fieldBottom: number }[],
	label: string
) {
	const source = clean(value).trim().replace(/\s+/g, " ").toUpperCase()
	if (!source) return
	for (let size = 7; size >= 4.5; size -= 0.25) {
		let remaining = source
		const lines: string[] = []
		for (const row of rows) {
			if (!remaining) break
			const width = row.right - row.left - 5
			let end = remaining.length
			while (end > 0 && font.widthOfTextAtSize(remaining.slice(0, end), size) > width) end--
			if (!end) break
			if (end < remaining.length) {
				const wordBreak = remaining.lastIndexOf(" ", end)
				if (wordBreak > 0) end = wordBreak
			}
			lines.push(remaining.slice(0, end))
			remaining = remaining.slice(end).trimStart()
		}
		if (remaining) continue
		for (const [index, line] of lines.entries()) {
			const row = rows[index]!
			const y = baseline(font, size, row.fieldBottom)
			// Clear only the value interior; the outer field rules and nearby TIN/ZIP stay intact.
			page.drawRectangle({
				x: row.left + 1,
				y: y - 1,
				width: row.right - row.left - 2,
				height: font.heightAtSize(size) + 2,
				color: rgb(1, 1, 1),
			})
			page.drawText(line, { x: row.left + 2.5, y, font, size })
		}
		return
	}
	throw new Error(
		`${label} cannot fit in the printed field without losing text. The full registered value has been preserved in the form.`
	)
}

function characters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly Cell[],
	fieldBottom: number,
	size = 7
) {
	const normalized = value.replace(/\D/g, "")
	if (normalized.length > cells.length)
		throw new Error(
			`The number exceeds the ${cells.length} cells available on Form 1701; no digits have been truncated.`
		)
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
		pdfTinDigits(value),
		[
			...groups.flatMap(([left, right]) => equalCells(left, right, 3)),
			...equalCells(fieldBottom > 140 ? 371.59 : 373.03, fieldBottom > 140 ? 447.91 : 448.63, 5),
		],
		fieldBottom
	)
}

function tin(page: PDFPage, font: PDFFont, value: string, fieldBottom: number) {
	characters(page, font, pdfTinDigits(value), equalCells(14.88, 208.85, 14), fieldBottom)
}

// Bounds measured from the checkbox interiors in the supplied BIR template.
const CHECKBOX_BOUNDS: readonly (readonly (readonly [number, number, number, number])[])[] = [
	[
		[299.76, 312.48, 103.44, 114.72],
		[343.44, 356.16, 103.44, 114.72],
		[543.36, 556.08, 103.56, 114.84],
		[493.56, 506.4, 103.68, 114.96],
		[112.56, 125.4, 153.6, 165.0],
		[211.56, 224.28, 153.6, 165.0],
		[437.52, 450.24, 153.96, 165.24],
		[299.4, 312.24, 154.08, 165.36],
		[370.92, 383.64, 154.2, 165.48],
		[300.12, 313.08, 170.88, 182.4],
		[460.2, 473.16, 171.36, 182.88],
		[155.04, 168.0, 171.48, 183.0],
		[300.0, 312.96, 185.28, 196.68],
		[155.16, 168.12, 185.4, 196.92],
		[31.68, 44.64, 185.64, 197.16],
		[460.44, 473.4, 185.88, 197.4],
		[320.04, 332.76, 309.84, 321.12],
		[271.2, 283.92, 310.08, 321.36],
		[421.2, 433.92, 337.56, 348.84],
		[526.92, 539.64, 337.56, 348.84],
		[245.76, 258.48, 337.68, 348.96],
		[332.52, 345.24, 337.68, 348.96],
		[438.48, 451.2, 352.8, 364.08],
		[511.08, 523.8, 352.92, 364.32],
		[195.12, 207.84, 353.04, 364.32],
		[276.0, 288.72, 353.04, 364.32],
		[209.28, 222.0, 367.32, 375.84],
		[514.92, 527.76, 367.32, 375.96],
		[261.0, 273.84, 367.68, 376.32],
		[555.96, 568.68, 367.68, 376.32],
		[62.04, 75.36, 396.48, 408.0],
		[228.24, 241.68, 396.96, 408.48],
		[359.88, 373.32, 396.96, 408.48],
		[62.16, 75.6, 418.44, 429.96],
		[62.52, 75.96, 663.36, 674.88],
		[162.96, 176.4, 663.48, 675.0],
		[360.12, 373.56, 663.48, 675.0],
	],
	[
		[125.28, 138.0, 125.76, 137.16],
		[279.6, 292.44, 126.0, 137.4],
		[438.96, 451.8, 126.12, 137.4],
		[299.64, 312.6, 141.0, 152.4],
		[460.2, 473.16, 141.6, 153.0],
		[155.04, 168.0, 141.72, 153.24],
		[299.52, 312.48, 155.04, 166.56],
		[155.28, 168.24, 155.64, 167.16],
		[460.56, 473.4, 156.12, 167.52],
		[33.12, 46.08, 156.6, 167.88],
		[156.96, 169.92, 211.56, 222.84],
		[200.04, 213.0, 211.68, 222.84],
		[514.8, 527.64, 229.08, 237.6],
		[261.0, 273.84, 229.56, 238.2],
		[555.96, 568.68, 229.56, 238.2],
		[209.28, 222.0, 229.68, 238.32],
		[61.2, 74.64, 255.96, 267.48],
		[227.52, 240.96, 258.84, 270.36],
		[359.16, 372.6, 258.84, 270.36],
		[61.2, 74.64, 279.12, 290.64],
		[31.44, 42.72, 359.76, 370.56],
		[31.44, 42.72, 370.32, 381.12],
		[31.2, 42.48, 391.56, 402.24],
		[31.2, 42.48, 402.12, 412.8],
	],
	[],
	[],
]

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
	const expectedX = (left + right) / 2
	const expectedY = boxBottom - 5.5
	const candidates = CHECKBOX_BOUNDS[page.doc.getPages().indexOf(page)] ?? []
	const box = candidates.reduce<readonly [number, number, number, number] | undefined>(
		(nearest, candidate) => {
			const distance = (bounds: readonly [number, number, number, number]) =>
				Math.hypot(
					(bounds[0] + bounds[1]) / 2 - expectedX,
					((bounds[2] + bounds[3]) / 2 - expectedY) * 3
				)
			return !nearest || distance(candidate) < distance(nearest) ? candidate : nearest
		},
		undefined
	)
	if (!box) throw new Error("The checkbox is not mapped to the BIR template.")
	const [boxLeft, boxRight, top, bottom] = box
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	page.drawText("X", {
		x: boxLeft + (boxRight - boxLeft - font.widthOfTextAtSize("X", size)) / 2,
		y: page.getHeight() - bottom + (bottom - top - font.heightAtSize(size)) / 2 + descender,
		font,
		size,
	})
}

function textInCells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly Cell[],
	fieldBottom: number
) {
	const text = clean(value).trim().toUpperCase()
	if (text.length > cells.length)
		throw new Error(`The text exceeds the ${cells.length}-character field capacity.`)
	const size = 7
	for (const [index, character] of [...text].entries()) {
		const [left, right] = cells[index]!
		page.drawText(character, {
			x: (left + right - font.widthOfTextAtSize(character, size)) / 2,
			y: baseline(font, size, fieldBottom),
			font,
			size,
		})
	}
}

function centeredCheck(
	page: PDFPage,
	font: PDFFont,
	checked: boolean,
	[left, top, right, bottom]: readonly [number, number, number, number]
) {
	if (!checked) return
	const size = 8
	page.drawText("X", {
		x: (left + right - font.widthOfTextAtSize("X", size)) / 2,
		y: PAGE_HEIGHT - (top + bottom) / 2 - font.heightAtSize(size, { descender: false }) / 2,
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
	if (typeof value === "string" && !entered(value)) return
	drawPdfWholeAmountCells(
		page,
		font,
		typeof value === "string" ? amountValue(value) : value,
		{
			left: x,
			right: x + width,
			columns: Math.max(1, Math.round(width / 15.2)),
			fieldBottom: bottom,
		},
		{ size, bottomGap: BOTTOM_GAP }
	)
}

const TAXPAYER_X = 328.15
const SPOUSE_X = 462.34
const AMOUNT_WIDTH = 134.1

function partyAmount(
	page: PDFPage,
	font: PDFFont,
	party: Party,
	value: number | string,
	bottom: number
) {
	money(page, font, value, party === "taxpayer" ? TAXPAYER_X : SPOUSE_X, AMOUNT_WIDTH, bottom)
}

function partyOperatingResult(
	page: PDFPage,
	font: PDFFont,
	party: Party,
	value: number,
	bottom: number
) {
	if (value >= 0) return partyAmount(page, font, party, value, bottom)
	const amount = `(${Math.round(Math.abs(value))})`
	const columns = Math.round(AMOUNT_WIDTH / 15.2)
	if (amount.length > columns)
		throw new Error("The operating loss exceeds the printed Form 1701 amount field.")
	const x = party === "taxpayer" ? TAXPAYER_X : SPOUSE_X
	drawPdfCharacterRows(
		page,
		font,
		amount,
		[
			{
				left: x + ((columns - amount.length) * AMOUNT_WIDTH) / columns,
				right: x + AMOUNT_WIDTH,
				columns: amount.length,
				fieldBottom: bottom,
			},
		],
		{ size: 7, bottomGap: BOTTOM_GAP }
	)
}

function drawReturnChoices(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	const types = {
		"single-proprietor": [110.2, 123.2],
		"professional": [207.1, 220.1],
		"estate": [293.8, 306.8],
		"trust": [363.3, 376.3],
		"compensation-earner": [429.4, 442.4],
	} as const
	const taxpayerType = data.taxpayerType && types[data.taxpayerType]
	if (taxpayerType) check(page, font, true, taxpayerType[0], taxpayerType[1], 165.8)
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
	const payable = data[`${party}Payable`]
	const incomeReady = incomeCalculationEntered(data, party)
	const creditReady = creditsEntered(data, party)
	const balanceReady = incomeReady && creditReady
	const penaltiesReady = anyAmount([payable.interest, payable.surcharge, payable.compromise])
	const values = [
		incomeReady ? result.taxDue : null,
		creditReady ? result.credits : null,
		balanceReady ? result.taxPayable : null,
		payable.secondInstallment,
		balanceReady && entered(payable.secondInstallment) ? result.amountTaxPayable : null,
		payable.interest,
		payable.surcharge,
		payable.compromise,
		penaltiesReady ? result.penalties : null,
		balanceReady && entered(payable.secondInstallment) && penaltiesReady
			? result.totalAmountPayable
			: null,
	]
	const bottoms = [481.39, 498.43, 515.47, 533.83, 550.99, 568.03, 585.19, 602.23, 619.39, 636.46]
	for (const [index, value] of values.entries()) {
		if (value !== null) partyAmount(page, font, party, value, bottoms[index]!)
	}
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	characters(
		page,
		font,
		data.year,
		[
			[128.3, 142.22],
			[142.46, 156.62],
			[156.86, 171.14],
			[171.38, 183.02],
		],
		118.7,
		7.5
	)
	check(page, font, data.amendedReturn === "yes", 294.2, 307.2, 114.8)
	check(page, font, data.amendedReturn === "no", 337.2, 350.2, 114.8)
	check(page, font, data.shortPeriodReturn === "yes", 482.8, 495.8, 114.8)
	check(page, font, data.shortPeriodReturn === "no", 531.6, 544.6, 114.8)
	tinAt(page, font, data.taxpayerTin, 151.34, [
		[195.41, 238.13],
		[252.77, 296.45],
		[313.25, 357.07],
	])
	characters(page, font, data.taxpayerRdoCode, equalCells(552.34, 598.92, 3), 151.34)
	drawReturnChoices(page, font, data)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerName,
		[{ left: 14.88, right: 598.2, columns: 40, fieldBottom: 226.94 }],
		{ size: 7.5, bottomGap: 2.35 }
	)
	const addressRows = [
		{ left: 14.88, right: 598.2, columns: 40, fieldBottom: 253.18 },
		{ left: 14.88, right: 447.79, columns: 30, fieldBottom: 269.21 },
	]
	if (clean(data.registeredAddress).trim().length > 70)
		longRegisteredText(page, font, data.registeredAddress, addressRows, "Registered address")
	else
		drawPdfCharacterRows(page, font, data.registeredAddress, addressRows, {
			size: 7,
			bottomGap: 2.35,
		})
	characters(
		page,
		font,
		data.zipCode,
		[
			[538.9, 552.7],
			[552.94, 568.06],
			[568.3, 583.42],
			[583.66, 598.2],
		],
		269.21
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.dateOfBirth).replace(/\D/g, ""),
		[{ left: 14.88, right: 126.62, columns: 8, fieldBottom: 295.49 }],
		{ size: 7, bottomGap: 2.35 }
	)
	if (clean(data.emailAddress).trim().length > EMAIL_CELLS.length)
		longRegisteredText(
			page,
			font,
			data.emailAddress,
			[{ left: EMAIL_CELLS[0]![0], right: EMAIL_CELLS.at(-1)![1], fieldBottom: 295.49 }],
			"Registered email"
		)
	else textInCells(page, font, data.emailAddress, EMAIL_CELLS, 295.49)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerCitizenship,
		[{ left: 14.88, right: 226.49, columns: 15, fieldBottom: 324.65 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "yes", 263.4, 276.4, 315)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "no", 304.7, 317.7, 315)
	textInCells(page, font, data.taxpayerForeignTaxNumber, FOREIGN_TAX_CELLS, 324.65)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.taxpayerContactNumber, 12),
		[{ left: 14.88, right: 192.9, columns: 12, fieldBottom: 351.41 }],
		{ size: 7, bottomGap: 2.35 }
	)
	const civilBoxes = {
		"single": [240.5, 253.5],
		"married": [326, 339],
		"legally-separated": [413, 426],
		"widowed": [517.2, 530.2],
	} as const
	const civilStatus = data.civilStatus && civilBoxes[data.civilStatus]
	if (civilStatus) check(page, font, true, civilStatus[0], civilStatus[1], 342.8)
	check(page, font, data.spouseHasIncome === "yes", 193.6, 206.6, 359.7)
	check(page, font, data.spouseHasIncome === "no", 259.4, 272.4, 359.7)
	centeredCheck(page, font, data.filingStatus === "joint", [438.48, 352.8, 451.2, 364.08])
	centeredCheck(page, font, data.filingStatus === "separate", [511.08, 352.92, 523.8, 364.32])
	centeredCheck(page, font, data.taxpayerExemptIncome === "yes", [209.28, 367.32, 222, 375.84])
	centeredCheck(page, font, data.taxpayerExemptIncome === "no", [261, 367.68, 273.84, 376.32])
	centeredCheck(
		page,
		font,
		data.taxpayerSpecialRateIncome === "yes",
		[514.92, 367.32, 527.76, 375.96]
	)
	centeredCheck(
		page,
		font,
		data.taxpayerSpecialRateIncome === "no",
		[555.96, 367.68, 568.68, 376.32]
	)
	check(page, font, data.taxpayerTaxRate === "graduated", 61, 74, 394.4)
	check(page, font, data.taxpayerTaxRate === "eight-percent", 61, 74, 426.5)
	check(page, font, usesItemized(data, "taxpayer"), 223.5, 236.5, 394.4)
	check(
		page,
		font,
		usesBusinessRate(data, "taxpayer", "graduated") && data.taxpayerDeductionMethod === "osd",
		354.3,
		367.3,
		394.4
	)
	drawPageOneAmounts(page, font, data, "taxpayer")
	drawPageOneAmounts(page, font, data, "spouse")
	if (
		["taxpayer", ...(data.spouseHasIncome === "yes" ? ["spouse"] : [])].every(party => {
			const side = party as Party,
				payable = data[`${side}Payable`]
			return (
				incomeCalculationEntered(data, side) &&
				creditsEntered(data, side) &&
				entered(payable.secondInstallment) &&
				anyAmount([payable.interest, payable.surcharge, payable.compromise])
			)
		})
	)
		money(page, font, calculateAggregatePayable(data), 328.63, 269.81, 652.42)
	check(page, font, data.overpaymentChoice === "refund", 60.4, 73.4, 672)
	check(page, font, data.overpaymentChoice === "tcc", 158.3, 171.3, 672)
	check(page, font, data.overpaymentChoice === "carryover", 352.8, 365.8, 672)
	text(page, font, data.signatoryName, 14.3, 432, 737, 7.5, "center")
	characters(page, font, data.numberOfAttachments, equalCells(569.74, 598.44, 2), 739.3)
	const paymentBottoms = [791.26, 807.22, 823.2]
	for (const [index, row] of data.paymentRows.entries()) {
		const bottom = paymentBottoms[index]!
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 113.06, right: 197.56, columns: 6, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 198.29, right: 342.31, columns: 10, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 343.03, right: 462.45, columns: 8, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		money(page, font, row.amount, 463.18, 134.9, bottom)
	}
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentParticulars,
		[{ left: 14.88, right: 112.34, columns: 7, fieldBottom: 849.48 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentDraweeBank,
		[{ left: 113.06, right: 197.56, columns: 6, fieldBottom: 849.48 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentNumber,
		[{ left: 198.29, right: 342.31, columns: 10, fieldBottom: 849.48 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.otherPaymentDate).replace(/\D/g, ""),
		[{ left: 343.03, right: 462.45, columns: 8, fieldBottom: 849.48 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	money(page, font, data.otherPaymentAmount, 463.18, 134.9, 849.48)
	text(page, font, data.machineValidationDetails, 14.3, 379.5, 897.9, 6)
	text(page, font, data.receivingOfficeDetails, 393.8, 202, 897.9, 6, "center")
}

function drawPageHeader(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	if (page.doc.getPages().indexOf(page) === 1) {
		characters(page, font, pdfTinDigits(data.taxpayerTin), PAGE_TWO_TIN_CELLS, 93.02)
		textInCells(page, font, data.taxpayerLastName, PAGE_TWO_NAME_CELLS, 93.02)
		return
	}

	tin(
		page,
		font,
		data.taxpayerTin,
		[0, 93.02, 93.5, 90.14][page.doc.getPages().indexOf(page)] ?? 93.02
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerLastName,
		[{ left: 207, right: 595.8, columns: 26, fieldBottom: 92.9 }],
		{ size: 7, bottomGap: 2.35 }
	)
}

function drawSpouseChoices(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	if (data.spouseType === "estate" || data.spouseType === "trust")
		throw new Error(
			"Form 1701 spouse classification must be Single Proprietor, Professional or Compensation Earner."
		)
	const types = {
		"single-proprietor": [122.3, 135.3],
		"professional": [272.9, 285.9],
		"compensation-earner": [437.5, 450.5],
	} as const
	const spouseType = data.spouseType && types[data.spouseType]
	if (spouseType) check(page, font, true, spouseType[0], spouseType[1], 136.2)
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
	tinAt(page, font, data.spouseTin, 124.34, [
		[200.33, 243.17],
		[257.69, 300.89],
		[315.29, 358.51],
	])
	characters(page, font, data.spouseRdoCode, equalCells(554.86, 599.04, 3), 124.34)
	drawSpouseChoices(page, font, data)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseName,
		[{ left: 14.88, right: 598.2, columns: 40, fieldBottom: 194.78 }],
		{ size: 7.5, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(
			data.spouseContactNumber,
			birContactCapacity("1701", "spouse"),
			"Spouse contact number"
		),
		[{ left: 99.5, right: 257.21, columns: 11, fieldBottom: 209.54 }],
		{ size: 7, bottomGap: 2.35 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseCitizenship,
		[{ left: 329.35, right: 599.04, columns: 18, fieldBottom: 209.54 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.spouseClaimsForeignTaxCredits === "yes", 152.2, 165.2, 223.5)
	check(page, font, data.spouseClaimsForeignTaxCredits === "no", 194.4, 207.4, 223.5)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseForeignTaxNumber,
		[{ left: 343.51, right: 598.32, columns: 17, fieldBottom: 227.78 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.spouseExemptIncome === "yes", 203.8, 216.8, 240)
	check(page, font, data.spouseExemptIncome === "no", 257.4, 270.4, 240)
	check(page, font, data.spouseSpecialRateIncome === "yes", 504.8, 517.8, 240)
	check(page, font, data.spouseSpecialRateIncome === "no", 553, 566, 240)
	check(page, font, data.spouseTaxRate === "graduated", 61, 74, 261)
	check(page, font, data.spouseTaxRate === "eight-percent", 61, 74, 281)
	check(page, font, usesItemized(data, "spouse"), 223.5, 236.5, 261)
	check(
		page,
		font,
		usesBusinessRate(data, "spouse", "graduated") && data.spouseDeductionMethod === "osd",
		354.3,
		367.3,
		261
	)

	const employerBottoms = [385.85, 417.77]
	for (const [index, employer] of data.employers.entries()) {
		const bottom = employerBottoms[index]!
		const supplied = Boolean(
			employer.name || employer.tin || employer.compensationIncome || employer.taxWithheld
		)
		check(page, font, supplied && employer.owner === "taxpayer", 30.5, 43.5, bottom - 10)
		check(page, font, supplied && employer.owner === "spouse", 30.5, 43.5, bottom)
		drawPdfCharacterRows(
			page,
			font,
			employer.name,
			[{ left: 89.18, right: 598.92, columns: 35, fieldBottom: bottom - 15.96 }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		characters(page, font, pdfTinDigits(employer.tin), equalCells(386.11, 598.92, 14), bottom, 6.5)
	}
	const employerContinuation = [443.45, 459.43]
	for (const [index, employer] of data.employers.entries()) {
		partyAmount(page, font, "taxpayer", employer.compensationIncome, employerContinuation[index]!)
		money(page, font, employer.taxWithheld, SPOUSE_X, AMOUNT_WIDTH, employerContinuation[index]!)
	}
	const taxpayerComp = calculateCompensation(data, "taxpayer")
	const spouseComp = calculateCompensation(data, "spouse")
	if (compIncomeEntered(data, "taxpayer"))
		partyAmount(page, font, "taxpayer", taxpayerComp.gross, 477.07)
	if (compIncomeEntered(data, "spouse"))
		money(page, font, spouseComp.gross, TAXPAYER_X, AMOUNT_WIDTH, 494.83)
	if (compWithheldEntered(data, "taxpayer"))
		money(page, font, taxpayerComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 477.07)
	if (compWithheldEntered(data, "spouse"))
		money(page, font, spouseComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 494.83)
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		const comp = calculateCompensation(data, party)
		const compGrossReady = compIncomeEntered(data, party)
		const compReady = compGrossReady && entered(data[`${party}NonTaxableCompensation`])
		for (const [value, bottom] of [
			[compGrossReady ? comp.gross : null, 532.15],
			[data[`${party}NonTaxableCompensation`], 548.11],
			[compReady ? comp.taxable : null, 564.07],
			[compReady ? comp.taxDue : null, 580.03],
		] as const) {
			if (value !== null) partyAmount(page, font, party, value, bottom)
		}
		if (!usesBusinessRate(data, party, "graduated")) continue
		const graduated = calculateGraduatedBusiness(data, party)
		const itemized = usesItemized(data, party)
		const method = data[`${party}DeductionMethod`]
		const input = party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated
		const netReady = entered(input.sales) && entered(input.returns)
		const grossReady = netReady && entered(input.costOfSales)
		const deductionsReady =
			ordinaryEntered(data, party) || specialEntered(data, party) || nolcoEntered(data, party)
		const incomeReady = incomeCalculationEntered(data, party)
		const scheduleValues = [
			input.sales,
			input.returns,
			netReady ? graduated.netSales : null,
			itemized ? input.costOfSales : null,
			itemized && grossReady ? graduated.grossIncome : null,
			itemized && ordinaryEntered(data, party) ? graduated.ordinaryDeductions : null,
			itemized && specialEntered(data, party) ? graduated.specialDeductions : null,
			itemized && nolcoEntered(data, party) ? graduated.nolco : null,
			itemized && deductionsReady ? graduated.totalItemizedDeductions : null,
			method === "osd" && netReady ? graduated.osd : null,
			incomeReady ? graduated.netIncome : null,
			input.other1Amount,
			input.other2Amount,
			input.gppShare,
			anyAmount([input.other1Amount, input.other2Amount, input.gppShare])
				? graduated.totalOtherIncome
				: null,
			incomeReady ? graduated.taxableBusinessIncome : null,
			incomeReady ? graduated.totalTaxableIncome : null,
			incomeReady ? graduated.taxDue : null,
		]
		const bottoms = [
			619.03, 635.02, 650.98, 666.94, 682.9, 708.46, 724.42, 740.38, 756.34, 782.02, 797.98, 822.48,
			837.24, 852, 866.88, 881.64, 898.08, 918.6,
		]
		for (const [index, value] of scheduleValues.entries()) {
			if (value !== null) partyAmount(page, font, party, value, bottoms[index]!)
		}
	}
	text(
		page,
		font,
		sharedDescription(
			usesBusinessRate(data, "taxpayer", "graduated")
				? data.taxpayerGraduated.other1Description
				: "",
			usesBusinessRate(data, "spouse", "graduated") ? data.spouseGraduated.other1Description : ""
		),
		30.5,
		285.6,
		822.48,
		6
	)
	text(
		page,
		font,
		sharedDescription(
			usesBusinessRate(data, "taxpayer", "graduated")
				? data.taxpayerGraduated.other2Description
				: "",
			usesBusinessRate(data, "spouse", "graduated") ? data.spouseGraduated.other2Description : ""
		),
		30.5,
		285.6,
		837.24,
		6
	)
}

function drawPageThree(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	drawPageHeader(page, font, data)
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		if (!usesBusinessRate(data, party, "eight-percent")) continue
		const input = party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
		const eight = calculateEightPercentBusiness(data, party)
		const ready = entered(input.sales)
		const values = [
			input.sales,
			input.otherAmount,
			ready ? eight.totalIncome : null,
			ready ? eight.reduction : null,
			ready ? eight.taxableIncome : null,
			ready ? eight.businessTaxDue : null,
			incomeCalculationEntered(data, party) ? eight.totalTaxDue : null,
		]
		const bottoms = [133.46, 161.42, 177.38, 196.22, 212.18, 228.14, 245.06]
		for (const [index, value] of values.entries()) {
			if (value !== null) partyAmount(page, font, party, value, bottoms[index]!)
		}
	}
	text(
		page,
		font,
		sharedDescription(
			usesBusinessRate(data, "taxpayer", "eight-percent")
				? data.taxpayerEightPercent.otherDescription
				: "",
			usesBusinessRate(data, "spouse", "eight-percent")
				? data.spouseEightPercent.otherDescription
				: ""
		),
		30.5,
		285.6,
		161.42,
		6
	)

	const ordinaryBottoms = [
		275.33, 291.29, 307.25, 323.21, 339.17, 355.13, 371.09, 387.05, 403.01, 418.97, 434.93, 450.79,
		466.75, 482.71, 498.67, 514.63, 541.99, 559.15, 576.19, 593.35,
	]
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		if (!usesItemized(data, party)) continue
		const deductions =
			party === "taxpayer" ? data.taxpayerOrdinaryDeductions : data.spouseOrdinaryDeductions
		for (const [index, [key]] of ORDINARY_DEDUCTION_LABELS.entries()) {
			partyAmount(page, font, party, deductions[key], ordinaryBottoms[index]!)
		}
		if (ordinaryEntered(data, party))
			partyAmount(
				page,
				font,
				party,
				calculateGraduatedBusiness(data, party).ordinaryDeductions,
				609.31
			)
	}
	text(
		page,
		font,
		sharedDescription(
			usesItemized(data, "taxpayer") ? data.taxpayerOrdinaryDeductions.otherDescription : "",
			usesItemized(data, "spouse") ? data.spouseOrdinaryDeductions.otherDescription : ""
		),
		42,
		278.5,
		593.35,
		6
	)

	for (const party of ["taxpayer", "spouse"] as Party[]) {
		if (!usesItemized(data, party)) continue
		const rows =
			party === "taxpayer" ? data.taxpayerSpecialDeductions : data.spouseSpecialDeductions
		const bottoms = party === "taxpayer" ? [649.3, 665.26] : [707.86, 723.82]
		for (const [index, row] of rows.entries()) {
			text(page, font, row.description, 28, 281, bottoms[index]!, 6)
			text(page, font, row.legalBasis, 328.75, 134.67, bottoms[index]!, 6)
			money(page, font, row.amount, 463.78, 134.67, bottoms[index]!)
		}
		if (specialEntered(data, party))
			money(
				page,
				font,
				calculateGraduatedBusiness(data, party).specialDeductions,
				463.78,
				134.67,
				party === "taxpayer" ? 681.22 : 739.78
			)
		const grad = calculateGraduatedBusiness(data, party)
		const input = data[`${party}Graduated`]
		const grossReady = [input.sales, input.returns, input.costOfSales].every(entered)
		for (const [value, bottom] of [
			[grossReady ? grad.grossIncome : null, 789.46],
			[ordinaryEntered(data, party) ? grad.ordinaryDeductions : null, 805.42],
		] as const) {
			if (value !== null) partyAmount(page, font, party, value, bottom)
		}
		if (grossReady && ordinaryEntered(data, party))
			partyOperatingResult(
				page,
				font,
				party,
				subtractTaxAmounts(grad.grossIncome, grad.ordinaryDeductions),
				821.28
			)
	}
	const taxpayerNolco = calculateNolco(data, "taxpayer")
	for (const [index, row] of (usesItemized(data, "taxpayer") ? data.taxpayerNolco : []).entries()) {
		const bottom = [869.88, 880.68, 891.48, 902.4][index]!
		text(page, font, row.yearIncurred, 28, 55, bottom, 6.5, "center")
		money(page, font, row.amount, 84.98, 99.36, bottom, 6.5)
		money(page, font, row.appliedPrevious, 184.82, 100.11, bottom, 6.5)
		money(page, font, row.expired, 285.41, 102.02, bottom, 6.5)
		money(page, font, row.appliedCurrent, 387.91, 105.63, bottom, 6.5)
		if ([row.amount, row.appliedPrevious, row.expired, row.appliedCurrent].every(entered))
			money(page, font, taxpayerNolco[index]!.remaining, 494.02, 104.18, bottom, 6.5)
	}
	if (usesItemized(data, "taxpayer") && nolcoEntered(data, "taxpayer"))
		money(
			page,
			font,
			taxpayerNolco.reduce((sum, row) => sum + row.appliedCurrent, 0),
			387.91,
			105.63,
			913.32,
			6.5
		)
}

function drawPageFour(page: PDFPage, font: PDFFont, data: Bir1701FormData) {
	drawPageHeader(page, font, data)
	const spouseNolco = calculateNolco(data, "spouse")
	for (const [index, row] of (usesItemized(data, "spouse") ? data.spouseNolco : []).entries()) {
		const bottom = [152.42, 163.22, 174.14, 184.94][index]!
		text(page, font, row.yearIncurred, 28, 55, bottom, 6.5, "center")
		money(page, font, row.amount, 84.98, 99.36, bottom, 6.5)
		money(page, font, row.appliedPrevious, 184.82, 100.11, bottom, 6.5)
		money(page, font, row.expired, 285.41, 102.02, bottom, 6.5)
		money(page, font, row.appliedCurrent, 387.91, 105.63, bottom, 6.5)
		if ([row.amount, row.appliedPrevious, row.expired, row.appliedCurrent].every(entered))
			money(page, font, spouseNolco[index]!.remaining, 494.02, 104.18, bottom, 6.5)
	}
	if (usesItemized(data, "spouse") && nolcoEntered(data, "spouse"))
		money(
			page,
			font,
			spouseNolco.reduce((sum, row) => sum + row.appliedCurrent, 0),
			387.91,
			105.63,
			195.86,
			6.5
		)
	for (const party of ["taxpayer", "spouse"] as Party[]) {
		const summary = calculateSummary(data, party)
		const specialDue = data[`${party}SpecialRateTaxDue`],
			governmentShare = data[`${party}GovernmentAgencyShare`]
		const incomeReady = incomeCalculationEntered(data, party)
		const specialReady = entered(specialDue) && entered(governmentShare)
		const summaryValues = [
			incomeReady ? summary.regularTaxDue : null,
			specialDue,
			governmentShare,
			specialReady ? summary.netSpecialRateTaxDue : null,
			incomeReady && (specialReady || data[`${party}SpecialRateIncome`] === "no")
				? summary.totalIncomeTaxDue
				: null,
		]
		for (const [index, value] of summaryValues.entries()) {
			if (value !== null)
				partyAmount(page, font, party, value, [224.9, 239.78, 254.54, 269.33, 284.21][index]!)
		}
		const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
		const compensation = calculateCompensation(data, party)
		const creditValues = [
			credits.priorYearExcess,
			credits.firstThreeQuarterPayments,
			credits.firstThreeQuarterWithheld,
			credits.fourthQuarterWithheld,
			compWithheldEntered(data, party) ? compensation.withheld : "",
			credits.previouslyFiled,
			credits.foreignTaxCredits,
			credits.specialTaxCredit,
			credits.otherAmount,
			creditsEntered(data, party) ? calculateCredits(data, party) : "",
		]
		for (const [index, value] of creditValues.entries()) {
			partyAmount(
				page,
				font,
				party,
				value,
				[313.37, 328.13, 342.89, 357.77, 372.53, 387.29, 402.17, 416.93, 431.69, 446.57][index]!
			)
		}
		const relief = calculateTaxRelief(data, party)
		const reliefInput = party === "taxpayer" ? data.taxpayerTaxRelief : data.spouseTaxRelief
		const specialRelief = anyAmount([
			reliefInput.specialRegularTaxOtherwiseDue,
			reliefInput.specialDeductionTaxRelief,
		])
		const specialBalance = specialRelief && entered(reliefInput.specialIncomeTaxDue)
		const exemptRelief = anyAmount([
			reliefInput.exemptRegularTaxOtherwiseDue,
			reliefInput.exemptDeductionTaxRelief,
		])
		const reliefValues = [
			reliefInput.specialRegularTaxOtherwiseDue,
			reliefInput.specialDeductionTaxRelief,
			specialRelief ? relief.specialSubtotal : "",
			reliefInput.specialIncomeTaxDue,
			specialBalance ? relief.specialBeforeCredit : "",
			credits.specialTaxCredit,
			specialBalance && entered(credits.specialTaxCredit) ? relief.specialTotal : "",
			reliefInput.exemptRegularTaxOtherwiseDue,
			reliefInput.exemptDeductionTaxRelief,
			exemptRelief ? relief.exemptTotal : "",
		]
		const reliefBottoms = [
			485.83, 502.99, 517.87, 532.63, 547.39, 562.15, 577.03, 605.71, 622.75, 637.66,
		]
		for (const [index, value] of reliefValues.entries()) {
			partyAmount(page, font, party, value, reliefBottoms[index]!)
		}
		const reconciliation =
			party === "taxpayer" ? data.taxpayerReconciliation : data.spouseReconciliation
		const result = calculateReconciliation(data, party)
		const addbacksReviewed = reconciliation.nonDeductible.some(row => entered(row.amount))
		const deductionsReviewed = [
			...reconciliation.nonTaxable,
			...reconciliation.specialDeductions,
		].some(row => entered(row.amount))
		const bookEntered = entered(reconciliation.netIncomePerBooks)
		partyAmount(page, font, party, reconciliation.netIncomePerBooks, 676.42)
		for (const [index, row] of reconciliation.nonDeductible.entries()) {
			const bottom = [701.02, 715.78, 730.54][index]!
			if (party === "taxpayer")
				text(
					page,
					font,
					sharedDescription(
						row.description,
						data.spouseReconciliation.nonDeductible[index]!.description
					),
					35,
					272,
					bottom,
					6
				)
			partyAmount(page, font, party, row.amount, bottom)
		}
		if (bookEntered && addbacksReviewed)
			partyAmount(page, font, party, result.totalBeforeDeductions, 745.42)
		for (const [index, row] of reconciliation.nonTaxable.entries()) {
			const bottom = [769.9, 784.66][index]!
			if (party === "taxpayer")
				text(
					page,
					font,
					sharedDescription(
						row.description,
						data.spouseReconciliation.nonTaxable[index]!.description
					),
					35,
					272,
					bottom,
					6
				)
			partyAmount(page, font, party, row.amount, bottom)
		}
		for (const [index, row] of reconciliation.specialDeductions.entries()) {
			const bottom = [809.14, 823.92][index]!
			if (party === "taxpayer")
				text(
					page,
					font,
					sharedDescription(
						row.description,
						data.spouseReconciliation.specialDeductions[index]!.description
					),
					35,
					272,
					bottom,
					6
				)
			partyAmount(page, font, party, row.amount, bottom)
		}
		if (deductionsReviewed) partyAmount(page, font, party, result.deductions, 838.8)
		if (bookEntered && addbacksReviewed && deductionsReviewed)
			partyAmount(page, font, party, result.netTaxableIncome, 853.68)
	}
	text(
		page,
		font,
		sharedDescription(data.taxpayerCredits.otherDescription, data.spouseCredits.otherDescription),
		168,
		154,
		431.69,
		5.5
	)
}

export async function buildFilledBir1701(
	data: Bir1701FormData,
	template?: ArrayBuffer,
	unconfirmed = false
) {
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
	clearPrintedTinValues(pdf)
	if (pdf.getPageCount() !== 4) {
		throw new Error("The supplied BIR Form 1701 must contain four pages.")
	}
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPageOne(pdf.getPage(0), font, data)
	drawPageTwo(pdf.getPage(1), font, data)
	drawPageThree(pdf.getPage(2), font, data)
	drawPageFour(pdf.getPage(3), font, data)
	if (unconfirmed || Object.keys(validateBir1701Form(data, true)).length > 0) {
		for (const page of pdf.getPages()) {
			page.drawText("UNCONFIRMED DRAFT", {
				x: 78,
				y: 390,
				size: 36,
				font,
				rotate: degrees(35),
				color: rgb(0.65, 0.1, 0.1),
				opacity: 0.25,
			})
			page.drawText("UNCONFIRMED DRAFT - NOT REVIEWED FOR FILING", {
				x: 120,
				y: PAGE_HEIGHT - 12,
				size: 8,
				font,
				color: rgb(0.65, 0.1, 0.1),
			})
		}
	}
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
