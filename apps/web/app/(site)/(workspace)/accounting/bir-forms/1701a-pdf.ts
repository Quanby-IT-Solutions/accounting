import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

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
import { drawPdfCharacterRows, drawPdfWholeAmountCells, pdfTinDigits } from "./pdf-character-cells"

export const BIR_1701A_TEMPLATE_URL = "/bir-forms/1701A-Jan-2018-v5-with-rates.pdf"

const PAGE_HEIGHT = 936
const BOTTOM_GAP = 2.35
type Cell = readonly [number, number]

const YEAR_CELLS: readonly Cell[] = [
	[114.14, 127.94],
	[128.18, 142.1],
	[142.58, 156.62],
	[156.86, 171.14],
	[171.38, 183.14],
	[183.38, 197.33],
]
const RDO_CELLS: readonly Cell[] = [
	[298.37, 312.77],
	[313.01, 327.79],
	[328.03, 342.19],
]
const NAME_CELLS: readonly Cell[] = [
	[15.6, 28.56],
	[28.8, 42.36],
	[42.6, 56.16],
	[56.4, 70.1],
	[70.34, 84.14],
	[84.38, 98.3],
	[98.54, 112.34],
	[112.58, 126.38],
	[126.62, 140.54],
	[140.78, 154.7],
	[154.94, 168.86],
	[169.1, 183.14],
	[183.38, 197.45],
	[197.69, 211.73],
	[211.97, 226.13],
	[226.37, 240.41],
	[240.65, 255.17],
	[255.41, 269.57],
	[269.81, 283.85],
	[284.09, 298.13],
	[298.37, 312.77],
	[313.01, 327.79],
	[328.03, 342.19],
	[342.43, 356.71],
	[356.95, 371.23],
	[371.47, 386.47],
	[386.71, 401.71],
	[401.95, 416.95],
	[417.19, 432.55],
	[432.79, 447.79],
	[448.03, 462.7],
	[462.94, 477.7],
	[477.94, 491.74],
	[491.98, 505.9],
	[506.14, 522.34],
	[522.58, 538.66],
	[538.9, 552.82],
	[553.06, 568.18],
	[568.42, 583.42],
	[583.66, 598.32],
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
	[209.09, 222.17],
	[222.41, 235.73],
	[235.97, 249.29],
	[249.53, 262.85],
	[263.09, 276.41],
	[276.65, 289.85],
	[290.09, 303.53],
	[303.77, 317.09],
	[317.33, 330.67],
	[330.91, 344.11],
	[344.35, 357.67],
	[357.91, 371.59],
	[371.83, 385.51],
	[385.75, 403.15],
	[403.39, 420.91],
	[421.15, 438.55],
	[438.79, 456.19],
	[456.43, 473.98],
	[474.22, 491.02],
	[491.26, 508.06],
	[508.3, 526.06],
	[526.3, 544.06],
	[544.3, 557.62],
	[557.86, 571.18],
	[571.42, 584.74],
	[584.98, 598.2],
]

const ADDRESS_FIRST_CELLS: readonly Cell[] = [
	[15.6, 28.56],
	[28.8, 42.36],
	[42.6, 56.16],
	[56.4, 70.1],
	[70.34, 84.14],
	[84.38, 98.3],
	[98.54, 112.34],
	[112.58, 126.38],
	[126.62, 140.54],
	[140.78, 154.7],
	[154.94, 168.86],
	[169.1, 183.14],
	[183.38, 197.45],
	[197.69, 211.73],
	[211.97, 226.13],
	[226.37, 240.41],
	[240.65, 255.17],
	[255.41, 269.57],
	[269.81, 283.85],
	[284.09, 298.13],
	[298.37, 312.77],
	[313.01, 327.79],
	[328.03, 342.19],
	[342.43, 356.71],
	[356.95, 371.23],
	[371.47, 386.47],
	[386.71, 401.71],
	[401.95, 416.95],
	[417.19, 432.55],
	[432.79, 447.79],
	[448.03, 462.7],
	[462.94, 477.7],
	[477.94, 491.74],
	[491.98, 505.9],
	[506.14, 522.34],
	[522.58, 538.66],
	[538.9, 552.82],
	[553.06, 568.18],
	[568.42, 583.42],
	[583.66, 598.32],
]
const ADDRESS_SECOND_CELLS: readonly Cell[] = [
	[15.6, 28.56],
	[28.8, 42.36],
	[42.6, 56.16],
	[56.4, 70.1],
	[70.34, 84.14],
	[84.38, 98.3],
	[98.54, 112.34],
	[112.58, 126.38],
	[126.62, 140.54],
	[140.78, 154.7],
	[154.94, 168.86],
	[169.1, 183.14],
	[183.38, 197.45],
	[197.69, 211.73],
	[211.97, 226.13],
	[226.37, 240.41],
	[240.65, 255.17],
	[255.41, 269.57],
	[269.81, 283.85],
	[284.09, 298.13],
	[298.37, 312.77],
	[313.01, 327.79],
	[328.03, 342.19],
	[342.43, 356.71],
	[356.95, 371.23],
	[371.47, 386.47],
	[386.71, 401.71],
	[401.95, 416.95],
	[417.19, 432.55],
	[432.79, 447.79],
	[448.03, 462.58],
]
const EMAIL_CELLS: readonly Cell[] = [
	[126.74, 140.54],
	[140.78, 154.7],
	[154.94, 168.86],
	[169.1, 183.14],
	[183.38, 197.45],
	[197.69, 211.73],
	[211.97, 226.13],
	[226.37, 240.41],
	[240.65, 255.17],
	[255.41, 269.57],
	[269.81, 283.85],
	[284.09, 298.13],
	[298.37, 312.77],
	[313.01, 327.79],
	[328.03, 342.19],
	[342.43, 356.71],
	[356.95, 371.23],
	[371.47, 386.47],
	[386.71, 401.71],
	[401.95, 416.95],
	[417.19, 432.55],
	[432.79, 447.79],
	[448.03, 462.7],
	[462.94, 477.7],
	[477.94, 491.74],
	[491.98, 505.9],
	[506.14, 522.34],
	[522.58, 538.66],
	[538.9, 552.82],
	[553.06, 568.18],
	[568.42, 583.42],
	[583.66, 598.32],
]
const ZIP_CELLS: readonly Cell[] = [
	[539.02, 552.82],
	[553.06, 568.18],
	[568.42, 583.42],
	[583.66, 598.32],
]

const FOREIGN_TAX_CELLS: readonly Cell[] = [
	[357.07, 371.23],
	[371.47, 386.47],
	[386.71, 401.71],
	[401.95, 416.95],
	[417.19, 432.55],
	[432.79, 447.79],
	[448.03, 462.7],
	[462.94, 477.7],
	[477.94, 491.74],
	[491.98, 505.9],
	[506.14, 522.34],
	[522.58, 538.66],
	[538.9, 552.82],
	[553.06, 568.18],
	[568.42, 583.42],
	[583.66, 598.32],
]
const CONTACT_CELLS: readonly Cell[] = [
	[15.6, 28.56],
	[28.8, 42.36],
	[42.6, 56.16],
	[56.4, 70.1],
	[70.34, 84.14],
	[84.38, 98.3],
	[98.54, 112.34],
	[112.58, 126.38],
	[126.62, 140.54],
	[140.78, 154.7],
	[154.94, 168.86],
	[169.1, 183.14],
	[183.38, 197.33],
]

const SPOUSE_NAME_CELLS: readonly Cell[] = [
	[15.6, 28.68],
	[28.92, 42.72],
	[42.96, 56.52],
	[56.76, 70.46],
	[70.7, 84.5],
	[84.74, 98.42],
	[98.66, 112.7],
	[112.94, 126.98],
	[127.22, 141.38],
	[141.62, 155.66],
	[155.9, 170.06],
	[170.3, 184.34],
	[184.58, 198.65],
	[198.89, 212.93],
	[213.17, 227.33],
	[227.57, 241.61],
	[241.85, 256.13],
	[256.37, 270.53],
	[270.77, 284.93],
	[285.17, 299.21],
	[299.45, 313.73],
	[313.97, 328.15],
	[328.39, 342.55],
	[342.79, 356.95],
	[357.19, 371.71],
	[371.95, 386.95],
	[387.19, 402.07],
	[402.31, 417.55],
	[417.79, 433.15],
	[433.39, 448.39],
	[448.63, 463.54],
	[463.78, 478.78],
	[479.02, 492.94],
	[493.18, 507.22],
	[507.46, 524.02],
	[524.26, 540.58],
	[540.82, 554.86],
	[555.1, 569.38],
	[569.62, 583.9],
	[584.14, 598.32],
]
const SPOUSE_CONTACT_CELLS: readonly Cell[] = [
	[113.06, 126.98],
	[127.22, 141.38],
	[141.62, 155.66],
	[155.9, 170.06],
	[170.3, 184.34],
	[184.58, 198.65],
	[198.89, 212.93],
	[213.17, 227.33],
	[227.57, 241.61],
	[241.85, 256.13],
	[256.37, 270.41],
]
const SPOUSE_CITIZENSHIP_CELLS: readonly Cell[] = [
	[342.91, 356.95],
	[357.19, 371.71],
	[371.95, 386.95],
	[387.19, 402.07],
	[402.31, 417.55],
	[417.79, 433.15],
	[433.39, 448.39],
	[448.63, 463.54],
	[463.78, 478.78],
	[479.02, 492.94],
	[493.18, 507.22],
	[507.46, 524.02],
	[524.26, 540.58],
	[540.82, 554.86],
	[555.1, 569.38],
	[569.62, 583.9],
	[584.14, 598.32],
]
const SPOUSE_RDO_CELLS: readonly Cell[] = [
	[301.25, 315.41],
	[315.65, 330.19],
	[330.43, 344.35],
]

// Remove only preprinted value glyphs, preserving the template cell dividers.
function clearPrintedTinValues(pdf: PDFDocument) {
	const glyphBounds: readonly (readonly (readonly [number, number, number, number])[])[] = [
		[
			[200.69, 208.5, 155.69, 169.73],
			[214.97, 222.78, 155.69, 169.73],
			[229.25, 237.06, 155.69, 169.73],
			[243.77, 251.58, 155.69, 169.73],
			[258.41, 266.22, 155.69, 169.73],
		],
		[
			[139.22, 145.62, 93.21, 107.25],
			[153.86, 160.26, 93.21, 107.25],
			[168.62, 175.02, 93.21, 107.25],
			[183.26, 189.66, 93.21, 107.25],
			[198.05, 204.45, 93.21, 107.25],
			[200.33, 207.54, 723.14, 736.1],
			[215.69, 222.9, 723.14, 736.1],
			[230.93, 238.14, 723.14, 736.1],
			[246.29, 253.5, 723.14, 736.1],
			[261.53, 268.74, 723.14, 736.1],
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
	const cells = [
		...groups.slice(0, 3).flatMap(([left, right]) => equalCells(left, right, 3)),
		...equalCells(fieldBottom > 700 ? 196.49 : 197.57, fieldBottom > 700 ? 273.05 : 269.69, 5),
	]
	characters(page, font, pdfTinDigits(value), cells, fieldBottom)
}

// Bounds measured from the checkbox interiors in the supplied BIR template.
const CHECKBOX_BOUNDS: readonly (readonly (readonly [number, number, number, number])[])[] = [
	[
		[299.76, 312.48, 110.88, 122.16],
		[343.44, 356.16, 110.88, 122.16],
		[543.36, 556.08, 111.0, 122.28],
		[493.56, 506.4, 111.12, 122.4],
		[393.24, 406.08, 155.52, 166.8],
		[508.56, 521.28, 156.6, 168.0],
		[159.48, 172.44, 174.96, 186.48],
		[348.0, 360.96, 174.96, 186.48],
		[347.76, 360.72, 188.04, 199.56],
		[159.24, 172.2, 188.76, 200.28],
		[270.36, 283.2, 323.28, 334.56],
		[312.84, 325.56, 323.52, 334.8],
		[239.64, 252.36, 350.88, 362.28],
		[312.72, 325.56, 351.0, 362.28],
		[386.88, 399.6, 351.36, 362.64],
		[501.6, 514.32, 351.36, 362.64],
		[265.92, 278.64, 368.52, 379.8],
		[198.36, 211.08, 368.76, 380.04],
		[432.24, 444.96, 368.76, 380.04],
		[506.16, 518.88, 369.12, 380.52],
		[82.2, 95.16, 388.92, 400.44],
		[269.4, 282.36, 389.28, 400.8],
		[62.52, 75.96, 643.8, 655.32],
		[162.96, 176.4, 643.92, 655.44],
		[360.12, 373.56, 643.92, 655.44],
	],
	[
		[405.36, 418.2, 723.6, 734.88],
		[508.56, 521.4, 725.28, 736.56],
		[158.64, 171.6, 744.24, 755.76],
		[349.92, 362.88, 744.24, 755.76],
		[349.8, 362.76, 757.32, 768.84],
		[158.76, 171.72, 757.92, 769.44],
		[155.28, 168.24, 815.4, 826.56],
		[198.84, 211.8, 815.4, 826.56],
		[82.2, 95.16, 835.44, 846.96],
		[269.4, 282.36, 835.92, 847.32],
	],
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
	const bottoms = [450.31, 468.55, 486.79, 505.15, 523.39, 541.63, 559.87, 578.11, 596.35, 614.59]
	for (const [index, value] of values.entries()) {
		amount(page, font, value, x, 119.4, bottoms[index]!)
	}
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1701AFormData) {
	characters(
		page,
		font,
		`${data.filingMonth.padStart(2, "0")}${data.year}`,
		YEAR_CELLS,
		126.14,
		7.5
	)
	check(page, font, data.amendedReturn === "yes", 294.2, 307.1, 125.2)
	check(page, font, data.amendedReturn === "no", 337.2, 350.2, 125.2)
	check(page, font, data.shortPeriodReturn === "yes", 482.8, 495.8, 125.2)
	check(page, font, data.shortPeriodReturn === "no", 531.6, 544.6, 125.2)

	tin(page, font, data.taxpayerTin, 170.78, [
		[27.8, 71.6],
		[85.9, 129.6],
		[143.7, 187.4],
		[201.6, 265.5],
	])
	characters(page, font, data.taxpayerRdoCode, RDO_CELLS, 170.78)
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

	textInCells(page, font, data.taxpayerName, NAME_CELLS, 232.58)
	const address = clean(data.registeredAddress).trim().toUpperCase()
	textInCells(page, font, address.slice(0, 40), ADDRESS_FIRST_CELLS, 261.26)
	textInCells(page, font, address.slice(40), ADDRESS_SECOND_CELLS, 279.53)
	characters(page, font, data.zipCode, ZIP_CELLS, 279.53)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.dateOfBirth).replace(/\D/g, ""),
		[{ left: 14.9, right: 126.5, columns: 8, fieldBottom: 308.09 }],
		{ size: 7, bottomGap: 2.35 }
	)
	textInCells(page, font, data.emailAddress, EMAIL_CELLS, 308.09)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerCitizenship,
		[{ left: 14.9, right: 226.3, columns: 15, fieldBottom: 337.13 }],
		{ size: 7, bottomGap: 2.35 }
	)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "yes", 263.4, 276.4, 336.2)
	check(page, font, data.taxpayerClaimsForeignTaxCredits === "no", 304.7, 317.7, 336.2)
	textInCells(page, font, data.taxpayerForeignTaxNumber, FOREIGN_TAX_CELLS, 337.13)
	textInCells(
		page,
		font,
		normalizeBirContactNumber(data.taxpayerContactNumber, 12),
		CONTACT_CELLS,
		366.29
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
	drawPageOneAmounts(page, font, taxpayer, 358.51)
	drawPageOneAmounts(page, font, spouse, 478.9)
	amount(page, font, calculateAggregatePayable(data), 358.51, 239.93, 632.86)

	check(page, font, data.overpaymentChoice === "refund", 60.4, 73.4, 660.1)
	check(page, font, data.overpaymentChoice === "tcc", 158.3, 171.3, 660.1)
	check(page, font, data.overpaymentChoice === "carryover", 352.8, 365.8, 660.1)
	text(page, font, data.signatoryName, 14.3, 432, 721.5, 7, "center")
	characters(page, font, data.numberOfAttachments, equalCells(569.74, 598.44, 2), 723.22)

	const paymentBottoms = [777.46, 795.7, 813.96]
	for (const [index, row] of data.paymentRows.entries()) {
		const bottom = paymentBottoms[index]!
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 114.02, right: 199.97, columns: 6, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 200.45, right: 358.15, columns: 11, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 358.63, right: 478.54, columns: 8, fieldBottom: bottom }],
			{ size: 6.5, bottomGap: BOTTOM_GAP }
		)
		amount(page, font, amountValue(row.amount), 479.02, 119.42, bottom)
	}
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentParticulars,
		[{ left: 14.88, right: 113.54, columns: 7, fieldBottom: 842.52 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentDraweeBank,
		[{ left: 114.02, right: 199.97, columns: 6, fieldBottom: 842.52 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.otherPaymentNumber,
		[{ left: 200.45, right: 358.15, columns: 11, fieldBottom: 842.52 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	drawPdfCharacterRows(
		page,
		font,
		dateText(data.otherPaymentDate).replace(/\D/g, ""),
		[{ left: 358.63, right: 478.54, columns: 8, fieldBottom: 842.52 }],
		{ size: 5.5, bottomGap: BOTTOM_GAP }
	)
	amount(page, font, amountValue(data.otherPaymentAmount), 479.02, 119.42, 842.52)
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
		[amountValue(grad.sales), 159.62],
		[amountValue(grad.returns), 176.66],
		[computed.graduated.netSales, 193.58],
		[computed.graduated.osd, 210.5],
		[computed.graduated.netIncome, 227.42],
		[amountValue(grad.other1Amount), 256.58],
		[amountValue(grad.other2Amount), 274.85],
		[amountValue(grad.gppShare), 291.77],
		[computed.graduated.totalOtherIncome, 307.73],
		[computed.graduated.totalTaxableIncome, 323.69],
		[computed.graduated.taxDue, 339.65],
		[amountValue(eight.sales), 369.41],
		[amountValue(eight.returns), 386.45],
		[computed.eightPercent.netSales, 403.37],
		[amountValue(eight.other1Amount), 432.41],
		[amountValue(eight.other2Amount), 450.67],
		[computed.eightPercent.totalOtherIncome, 467.71],
		[computed.eightPercent.totalTaxableIncome, 484.63],
		[computed.eightPercent.reduction, 504.07],
		[computed.eightPercent.taxableIncome, 520.99],
		[computed.eightPercent.taxDue, 537.91],
		[amountValue(credits.priorYearExcess), 565.75],
		[amountValue(credits.firstThreeQuarterPayments), 581.71],
		[amountValue(credits.firstThreeQuarterWithheld), 597.67],
		[amountValue(credits.fourthQuarterWithheld), 613.63],
		[amountValue(credits.previouslyFiled), 629.59],
		[amountValue(credits.foreignTaxCredits), 645.58],
		[amountValue(credits.otherAmount), 661.42],
		[computed.totalCredits, 677.38],
		[computed.netTaxPayable, 694.42],
	]
	for (const [value, bottom] of values) amount(page, font, value, x, 120.74, bottom)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1701AFormData) {
	characters(page, font, pdfTinDigits(data.taxpayerTin), PAGE_TWO_TIN_CELLS, 107.66)
	textInCells(page, font, data.taxpayerLastName, PAGE_TWO_NAME_CELLS, 107.66)

	const taxX = 356.23
	const spouseX = 477.7
	drawComputationAmounts(page, font, data, "taxpayer", taxX)
	drawComputationAmounts(page, font, data, "spouse", spouseX)
	text(
		page,
		font,
		`${data.taxpayerGraduated.other1Description} / ${data.spouseGraduated.other1Description}`,
		29.5,
		312.5,
		256.58,
		6
	)
	text(
		page,
		font,
		`${data.taxpayerGraduated.other2Description} / ${data.spouseGraduated.other2Description}`,
		29.5,
		312.5,
		274.85,
		6
	)
	// The shared printed description cells show the taxpayer description; both amount columns remain distinct.
	text(page, font, data.taxpayerEightPercent.other1Description, 29.5, 312.5, 432.41, 6)
	text(page, font, data.taxpayerEightPercent.other2Description, 29.5, 312.5, 450.67, 6)
	text(page, font, data.taxpayerCredits.otherDescription, 174.74, 173.45, 661.42, 5.5)

	tin(page, font, data.spouseTin, 737.86, [
		[28.56, 69.62],
		[84.14, 125.54],
		[140.06, 181.94],
		[201.8, 265.6],
	])
	characters(page, font, data.spouseRdoCode, SPOUSE_RDO_CELLS, 737.86)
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
	textInCells(page, font, data.spouseName, SPOUSE_NAME_CELLS, 798.46)
	textInCells(
		page,
		font,
		normalizeBirContactNumber(data.spouseContactNumber, 11),
		SPOUSE_CONTACT_CELLS,
		813.36
	)
	textInCells(page, font, data.spouseCitizenship, SPOUSE_CITIZENSHIP_CELLS, 813.36)
	check(page, font, data.spouseClaimsForeignTaxCredits === "yes", 152.2, 165.2, 832)
	check(page, font, data.spouseClaimsForeignTaxCredits === "no", 194.4, 207.4, 832)
	drawPdfCharacterRows(
		page,
		font,
		data.spouseForeignTaxNumber,
		[{ left: 342.67, right: 598.32, columns: 17, fieldBottom: 831.12 }],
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
	clearPrintedTinValues(pdf)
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
