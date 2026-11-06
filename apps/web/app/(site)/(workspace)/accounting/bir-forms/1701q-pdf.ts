import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	calculateAggregatePayable,
	calculatePartyTax,
	hasBir1701QSpouse,
	type Bir1701QFormData,
	type Party,
} from "./1701q-model"
import { drawPdfCharacterRows, drawPdfWholeAmountCells, pdfTinDigits } from "./pdf-character-cells"

export const BIR_1701Q_TEMPLATE_URL = "/bir-forms/1701Q-Jan-2018-final-rev2-copy.pdf"
export const BIR_1701Q_TEMPLATE_DATA_URL = "/api/bir-forms/1701q/template"

function assertBir1701QTemplate(bytes: ArrayBuffer | Uint8Array) {
	const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
	const header = String.fromCharCode(...view.subarray(0, 8))
	if (!/^%PDF-\d\.\d/.test(header)) {
		throw new Error("The 1701Q template response is not a PDF. Reload the template and try again.")
	}
}

async function readBir1701QTemplate(bytes: ArrayBuffer | Uint8Array) {
	assertBir1701QTemplate(bytes)
	let source: PDFDocument
	let pageCount: number
	try {
		source = await PDFDocument.load(bytes, { ignoreEncryption: true })
		pageCount = source.getPageCount()
	} catch {
		throw new Error("The 1701Q PDF template could not be read. Reload the template and try again.")
	}
	if (pageCount !== 2) throw new Error("The BIR 1701Q template must contain two pages.")
	return source
}

export async function loadBir1701QTemplate(signal?: AbortSignal): Promise<ArrayBuffer> {
	// JSON transport avoids browser download managers taking over the PDF request.
	const response = await fetch(BIR_1701Q_TEMPLATE_DATA_URL, {
		cache: "no-store",
		headers: { Accept: "application/json" },
		signal,
	})
	if (!response.ok) throw new Error("The BIR Form 1701Q template could not be loaded. Try again.")
	const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()
	if (contentType && contentType !== "application/json") {
		throw new Error(
			"The 1701Q template request did not return its preview data. Reload the template and try again."
		)
	}
	const payload: unknown = await response.json().catch(() => null)
	const base64 =
		payload && typeof payload === "object" && "base64" in payload ? payload.base64 : null
	if (
		typeof base64 !== "string" ||
		!base64 ||
		base64.length % 4 !== 0 ||
		!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
	) {
		throw new Error("The 1701Q preview data is incomplete. Reload the template and try again.")
	}
	let binary: string
	try {
		binary = atob(base64)
	} catch {
		throw new Error(
			"The 1701Q preview data could not be decoded. Reload the template and try again."
		)
	}
	const bytes = new ArrayBuffer(binary.length)
	const view = new Uint8Array(bytes)
	for (let index = 0; index < binary.length; index += 1) view[index] = binary.charCodeAt(index)
	await readBir1701QTemplate(bytes)
	return bytes
}

const PAGE_HEIGHT = 936
const BOTTOM_GAP = 2.25
type Cell = readonly [number, number]

const TP_RDO_CELLS: readonly Cell[] = [
	[533.14, 548.74],
	[548.98, 564.7],
	[564.94, 580.66],
]
const SP_RDO_CELLS: readonly Cell[] = [
	[534.82, 550.18],
	[550.42, 566.02],
	[566.26, 581.74],
]
const TP_NAME_CELLS: readonly Cell[] = [
	[16.32, 29.4],
	[29.64, 43.2],
	[43.44, 57.12],
	[57.36, 71.06],
	[71.3, 84.98],
	[85.22, 99.02],
	[99.26, 113.06],
	[113.3, 127.22],
	[127.46, 141.26],
	[141.5, 155.54],
	[155.78, 169.7],
	[169.94, 183.98],
	[184.22, 198.41],
	[198.65, 212.69],
	[212.93, 227.09],
	[227.33, 241.73],
	[241.97, 256.49],
	[256.73, 270.77],
	[271.01, 285.17],
	[285.41, 299.57],
	[299.81, 314.09],
	[314.33, 328.51],
	[328.75, 342.91],
	[343.15, 357.19],
	[357.43, 371.95],
	[372.19, 386.95],
	[387.19, 401.83],
	[402.07, 416.83],
	[417.07, 431.95],
	[432.19, 446.71],
	[446.95, 461.14],
	[461.38, 475.42],
	[475.66, 489.7],
	[489.94, 503.98],
	[504.22, 518.38],
	[518.62, 532.78],
	[533.02, 548.74],
	[548.98, 564.7],
	[564.94, 580.78],
	[581.02, 594.84],
]
const ADDRESS1_CELLS: readonly Cell[] = [
	[16.32, 29.4],
	[29.64, 43.2],
	[43.44, 57.12],
	[57.36, 71.06],
	[71.3, 84.98],
	[85.22, 99.02],
	[99.26, 113.06],
	[113.3, 127.22],
	[127.46, 141.26],
	[141.5, 155.54],
	[155.78, 169.7],
	[169.94, 183.98],
	[184.22, 198.41],
	[198.65, 212.69],
	[212.93, 227.09],
	[227.33, 241.73],
	[241.97, 256.49],
	[256.73, 270.77],
	[271.01, 285.17],
	[285.41, 299.57],
	[299.81, 314.09],
	[314.33, 328.51],
	[328.75, 342.91],
	[343.15, 357.19],
	[357.43, 371.95],
	[372.19, 386.95],
	[387.19, 401.83],
	[402.07, 416.83],
	[417.07, 431.95],
	[432.19, 446.71],
	[446.95, 461.14],
	[461.38, 475.42],
	[475.66, 489.7],
	[489.94, 503.98],
	[504.22, 518.38],
	[518.62, 532.78],
	[533.02, 548.74],
	[548.98, 564.7],
	[564.94, 580.78],
	[581.02, 594.84],
]
const ADDRESS2_CELLS: readonly Cell[] = [
	[16.32, 29.4],
	[29.64, 43.2],
	[43.44, 57.12],
	[57.36, 71.06],
	[71.3, 84.98],
	[85.22, 99.02],
	[99.26, 113.06],
	[113.3, 127.22],
	[127.46, 141.26],
	[141.5, 155.54],
	[155.78, 169.7],
	[169.94, 183.98],
	[184.22, 198.41],
	[198.65, 212.69],
	[212.93, 227.09],
	[227.33, 241.73],
	[241.97, 256.49],
	[256.73, 270.77],
	[271.01, 285.17],
	[285.41, 299.57],
	[299.81, 314.09],
	[314.33, 328.51],
	[328.75, 342.91],
	[343.15, 357.19],
	[357.43, 371.95],
	[372.19, 386.95],
	[387.19, 401.83],
	[402.07, 416.83],
	[417.07, 431.95],
	[432.19, 446.71],
	[446.95, 461.14],
	[461.38, 475.3],
]
const ZIP_CELLS: readonly Cell[] = [
	[533.14, 548.74],
	[548.98, 564.7],
	[564.94, 580.78],
	[581.02, 594.84],
]
const BIRTH_CELLS: readonly Cell[] = [
	[16.32, 29.4],
	[29.64, 43.08],
	[43.56, 57.12],
	[57.36, 70.94],
	[71.42, 84.98],
	[85.22, 99.02],
	[99.26, 113.06],
	[113.3, 127.1],
]
const EMAIL_CELLS: readonly Cell[] = [
	[127.58, 141.26],
	[141.5, 155.54],
	[155.78, 169.7],
	[169.94, 183.98],
	[184.22, 198.41],
	[198.65, 212.69],
	[212.93, 227.09],
	[227.33, 241.73],
	[241.97, 256.49],
	[256.73, 270.77],
	[271.01, 285.17],
	[285.41, 299.57],
	[299.81, 314.09],
	[314.33, 328.51],
	[328.75, 342.91],
	[343.15, 357.19],
	[357.43, 371.95],
	[372.19, 386.95],
	[387.19, 401.83],
	[402.07, 416.83],
	[417.07, 431.95],
	[432.19, 446.71],
	[446.95, 461.14],
	[461.38, 475.42],
	[475.66, 489.7],
	[489.94, 503.98],
	[504.22, 518.38],
	[518.62, 532.78],
	[533.02, 548.74],
	[548.98, 564.7],
	[564.94, 580.78],
	[581.02, 594.84],
]
const TP_CITIZEN_CELLS: readonly Cell[] = [
	[16.32, 29.4],
	[29.64, 43.2],
	[43.44, 57.12],
	[57.36, 71.06],
	[71.3, 84.98],
	[85.22, 99.02],
	[99.26, 113.06],
	[113.3, 127.22],
	[127.46, 141.26],
	[141.5, 155.54],
	[155.78, 169.7],
	[169.94, 183.98],
	[184.22, 198.41],
	[198.65, 212.69],
	[212.93, 227.09],
	[227.33, 241.61],
]
const TP_FOREIGN_CELLS: readonly Cell[] = [
	[242.09, 256.49],
	[256.73, 270.77],
	[271.01, 285.17],
	[285.41, 299.57],
	[299.81, 314.09],
	[314.33, 328.51],
	[328.75, 342.91],
	[343.15, 357.19],
	[357.43, 371.95],
	[372.19, 386.95],
	[387.19, 401.83],
	[402.07, 416.83],
	[417.07, 431.95],
	[432.19, 446.71],
	[446.95, 461.14],
	[461.38, 475.3],
]
const SP_NAME_CELLS: readonly Cell[] = [
	[16.32, 29.28],
	[29.52, 42.96],
	[43.2, 56.76],
	[57.0, 70.58],
	[70.82, 84.26],
	[84.5, 98.18],
	[98.42, 112.34],
	[112.58, 126.26],
	[126.5, 140.3],
	[140.54, 154.46],
	[154.7, 168.5],
	[168.74, 185.06],
	[185.3, 199.25],
	[199.49, 213.53],
	[213.77, 227.57],
	[227.81, 241.49],
	[241.73, 256.13],
	[256.37, 270.29],
	[270.53, 284.45],
	[284.69, 298.73],
	[298.97, 313.49],
	[313.73, 327.91],
	[328.15, 342.31],
	[342.55, 356.59],
	[356.83, 371.35],
	[371.59, 386.23],
	[386.47, 401.23],
	[401.47, 416.11],
	[416.35, 431.23],
	[431.47, 446.11],
	[446.35, 460.42],
	[460.66, 474.7],
	[474.94, 491.62],
	[491.86, 505.78],
	[506.02, 519.94],
	[520.18, 533.98],
	[534.22, 549.82],
	[550.06, 565.66],
	[565.9, 581.38],
	[581.62, 594.84],
]
const SP_CITIZEN_CELLS: readonly Cell[] = [
	[16.32, 29.28],
	[29.52, 42.96],
	[43.2, 56.76],
	[57.0, 70.58],
	[70.82, 84.26],
	[84.5, 98.18],
	[98.42, 112.34],
	[112.58, 126.26],
	[126.5, 140.3],
	[140.54, 154.46],
	[154.7, 168.5],
	[168.74, 185.06],
	[185.3, 199.25],
	[199.49, 213.53],
	[213.77, 227.57],
	[227.81, 241.37],
]
const SP_FOREIGN_CELLS: readonly Cell[] = [
	[241.85, 256.13],
	[256.37, 270.17],
	[270.65, 284.33],
	[284.81, 298.61],
	[299.09, 313.37],
	[313.85, 327.79],
	[328.27, 342.19],
	[342.67, 356.47],
	[356.95, 371.23],
	[371.71, 386.11],
	[386.59, 401.11],
	[401.59, 415.99],
	[416.47, 431.11],
	[431.59, 445.99],
	[446.47, 460.42],
	[460.66, 474.58],
]
const PAY_PARTICULARS_CELLS: readonly Cell[] = [
	[16.32, 30.12],
	[30.36, 44.64],
	[44.88, 59.16],
	[59.4, 73.7],
	[73.94, 88.22],
	[88.46, 102.62],
	[102.86, 117.02],
]
const PAY_BANK_CELLS: readonly Cell[] = [
	[117.5, 131.54],
	[131.78, 146.06],
	[146.3, 160.46],
	[160.7, 174.86],
	[175.1, 189.38],
	[189.62, 203.69],
]
const PAY_NUMBER_CELLS: readonly Cell[] = [
	[204.17, 218.33],
	[218.57, 232.73],
	[232.97, 247.13],
	[247.37, 261.65],
	[261.89, 276.05],
	[276.29, 290.57],
	[290.81, 304.97],
	[305.21, 319.49],
	[319.73, 333.91],
	[334.15, 348.31],
	[348.55, 362.71],
]
const PAY_DATE_CELLS: readonly Cell[] = [
	[363.19, 377.35],
	[377.59, 391.63],
	[392.11, 406.27],
	[406.51, 421.27],
	[421.75, 435.91],
	[436.15, 450.43],
	[450.67, 464.98],
	[465.22, 479.38],
]
const PAY_AMOUNT_CELLS: readonly Cell[] = [
	[479.86, 493.9],
	[494.14, 507.82],
	[509.26, 523.54],
	[523.78, 537.94],
	[538.18, 551.74],
	[553.18, 566.86],
	[567.1, 581.26],
	[581.5, 594.84],
]
const HEADER_TIN_CELLS: readonly Cell[] = [
	[14.16, 26.52],
	[26.76, 39.84],
	[40.08, 52.56],
	[54.0, 66.62],
	[66.86, 80.06],
	[80.3, 92.9],
	[94.34, 106.94],
	[107.18, 120.38],
	[120.62, 133.22],
	[134.66, 148.34],
	[148.82, 163.1],
	[163.58, 177.74],
	[178.22, 192.5],
	[192.98, 207.17],
]
const HEADER_NAME_CELLS: readonly Cell[] = [
	[207.65, 220.73],
	[220.97, 234.29],
	[234.53, 247.85],
	[248.09, 261.41],
	[261.65, 274.97],
	[275.21, 288.41],
	[288.65, 302.09],
	[302.33, 315.65],
	[315.89, 329.23],
	[329.47, 342.67],
	[342.91, 356.23],
	[356.47, 370.15],
	[370.39, 384.07],
	[384.31, 401.71],
	[401.95, 419.47],
	[419.71, 437.11],
	[437.35, 454.75],
	[454.99, 472.54],
	[472.78, 489.58],
	[489.82, 506.62],
	[506.86, 524.62],
	[524.86, 542.62],
	[542.86, 556.18],
	[556.42, 569.74],
	[569.98, 583.3],
	[583.54, 596.76],
]

// Remove only preprinted value glyphs, preserving the template cell dividers.
function clearPrintedTinValues(pdf: PDFDocument) {
	const glyphBounds: readonly (readonly (readonly [number, number, number, number])[])[] = [
		[
			[376.15, 382.29, 129.51, 140.55],
			[391.99, 398.13, 129.51, 140.55],
			[405.43, 411.57, 129.51, 140.55],
			[421.15, 427.29, 129.51, 140.55],
			[437.23, 443.37, 129.51, 140.55],
			[374.47, 379.94, 391.73, 403.73],
			[392.23, 397.7, 391.73, 403.73],
			[406.27, 411.74, 391.73, 403.73],
			[419.47, 424.94, 391.73, 403.73],
			[437.35, 442.82, 391.73, 403.73],
		],
		[
			[140.06, 145.53, 101.3, 113.3],
			[153.26, 158.73, 101.3, 113.3],
			[167.06, 172.53, 101.3, 113.3],
			[180.38, 185.85, 101.3, 113.3],
			[197.69, 203.16, 101.3, 113.3],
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

// Bounds measured from the checkbox interiors in the supplied BIR template.
const CHECKBOX_BOUNDS: readonly (readonly (readonly [number, number, number, number])[])[] = [
	[
		[291.48, 302.76, 94.8, 106.08],
		[423.24, 434.52, 95.76, 107.16],
		[189.6, 200.88, 95.88, 107.16],
		[233.64, 244.92, 95.88, 107.16],
		[464.88, 476.16, 96.84, 108.12],
		[112.92, 126.24, 145.32, 156.84],
		[407.64, 420.96, 145.44, 156.96],
		[323.04, 336.36, 145.68, 157.2],
		[220.44, 233.88, 145.8, 157.2],
		[302.64, 316.08, 161.76, 173.28],
		[156.84, 170.28, 162.36, 173.88],
		[464.52, 477.96, 163.32, 174.84],
		[303.0, 316.32, 175.68, 187.2],
		[156.96, 170.4, 176.28, 187.8],
		[464.76, 478.2, 176.76, 188.28],
		[550.2, 563.52, 304.32, 315.84],
		[504.0, 517.44, 304.56, 316.08],
		[357.96, 371.4, 330.24, 341.76],
		[227.28, 240.6, 330.36, 341.88],
		[59.88, 73.2, 330.72, 342.24],
		[60.48, 73.92, 352.2, 363.72],
		[405.24, 416.52, 406.8, 418.32],
		[141.12, 152.4, 406.92, 418.2],
		[271.56, 282.84, 406.92, 418.2],
		[331.8, 343.08, 421.68, 433.08],
		[52.44, 63.84, 422.16, 433.68],
		[186.84, 198.12, 422.88, 434.28],
		[468.0, 479.4, 423.0, 434.52],
		[52.56, 63.84, 435.24, 446.52],
		[186.84, 198.12, 435.48, 446.76],
		[331.8, 343.08, 436.08, 447.48],
		[504.24, 515.52, 489.72, 501.0],
		[550.68, 561.96, 489.84, 501.12],
		[357.96, 371.4, 516.6, 528.12],
		[227.28, 240.6, 516.72, 528.24],
		[59.88, 73.2, 517.08, 528.6],
		[60.48, 73.92, 538.56, 550.08],
	],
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
	// The three printed hyphens each occupy one character cell.
	return equalCells(left, right, 17).filter((_, index) => ![3, 7, 11].includes(index))
}

function drawPartyBackground(page: PDFPage, font: PDFFont, data: Bir1701QFormData, party: Party) {
	const taxpayer = party === "taxpayer"
	const info = taxpayer ? data.taxpayer : data.spouse
	const tinBottom = taxpayer ? 142.2 : 404.9
	const typeBottom = taxpayer ? 159.3 : 419.8
	const firstAtcBottom = taxpayer ? 176.4 : 434.7
	const secondAtcBottom = taxpayer ? 190.8 : 449.1
	const tinLeft = taxpayer ? 198.53 : 199.37
	const tinRight = taxpayer ? 446.83 : 446.23
	characters(page, font, pdfTinDigits(info.tin), tinCells(tinLeft, tinRight), tinBottom, 7.2)
	characters(page, font, info.rdoCode, taxpayer ? TP_RDO_CELLS : SP_RDO_CELLS, tinBottom, 7.2)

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
	textInCells(page, font, data.taxpayer.name, TP_NAME_CELLS, 218.18)
	const address = clean(data.taxpayer.registeredAddress)
	textInCells(page, font, address.slice(0, 40), ADDRESS1_CELLS, 245.66)
	textInCells(page, font, address.slice(40), ADDRESS2_CELLS, 262.82)
	characters(page, font, data.taxpayer.zipCode, ZIP_CELLS, 262.82)
	characters(page, font, dateText(data.taxpayer.dateOfBirth), BIRTH_CELLS, 290.21)
	textInCells(page, font, data.taxpayer.emailAddress, EMAIL_CELLS, 290.21)
	textInCells(page, font, data.taxpayer.citizenship, TP_CITIZEN_CELLS, 318.17)
	textInCells(page, font, data.taxpayer.foreignTaxNumber, TP_FOREIGN_CELLS, 318.17)
	check(page, font, data.taxpayer.claimsForeignTaxCredits === "yes", 504, 517.4, 318.2)
	check(page, font, data.taxpayer.claimsForeignTaxCredits === "no", 550.2, 563.5, 318.2)
	check(page, font, data.taxpayer.taxRate === "graduated", 59.9, 73.2, 341.9)
	check(page, font, data.taxpayer.taxRate === "eight-percent", 60.5, 73.9, 363.7)
	check(page, font, data.taxpayer.deductionMethod === "itemized", 227.3, 240.6, 341.9)
	check(page, font, data.taxpayer.deductionMethod === "osd", 358, 371.4, 341.8)

	const hasSpouse = hasBir1701QSpouse(data)
	if (hasSpouse) {
		drawPartyBackground(page, font, data, "spouse")
		textInCells(page, font, data.spouse.name, SP_NAME_CELLS, 476.59)
		textInCells(page, font, data.spouse.citizenship, SP_CITIZEN_CELLS, 504.55)
		textInCells(page, font, data.spouse.foreignTaxNumber, SP_FOREIGN_CELLS, 504.55)
		check(page, font, data.spouse.claimsForeignTaxCredits === "yes", 504.2, 515.5, 504.6)
		check(page, font, data.spouse.claimsForeignTaxCredits === "no", 550.7, 562, 504.6)
		check(page, font, data.spouse.taxRate === "graduated", 60, 73.3, 528.2)
		check(page, font, data.spouse.taxRate === "eight-percent", 60.4, 73.8, 550)
		check(page, font, data.spouse.deductionMethod === "itemized", 227.2, 240.6, 528.2)
		check(page, font, data.spouse.deductionMethod === "osd", 358, 371.4, 528.2)
	}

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
		if (hasSpouse) amount(page, font, spouseValues[index]!, 479.5, 115.3, bottom)
	}
	amount(page, font, calculateAggregatePayable(data), 362.6, 232.2, 681.9)

	text(page, font, data.signatoryName, 93.4, 353.8, 738.6, 7, "center")
	characters(page, font, data.authorizedRepresentativeTin, tinCells(458, 590.1), 738.6, 5.5)

	const paymentBottoms = [788.38, 804.22, 820.2, 846.6]
	for (const [index, row] of data.paymentRows.entries()) {
		const bottom = paymentBottoms[index]!
		const fields: readonly (readonly [string, readonly Cell[]])[] = [
			[index === 3 ? row.particulars : "", PAY_PARTICULARS_CELLS],
			index === 2 ? ["", PAY_BANK_CELLS] : [row.draweeBank, PAY_BANK_CELLS],
			[row.number, PAY_NUMBER_CELLS],
		] as const
		for (const [value, cells] of fields) {
			if (clean(value).length <= cells.length) textInCells(page, font, value, cells, bottom)
			else
				drawPdfCharacterRows(
					page,
					font,
					value,
					[
						{
							left: cells[0]![0],
							right: cells[cells.length - 1]![1],
							columns: cells.length,
							fieldBottom: bottom,
						},
					],
					{ size: 7, overflow: "fit" }
				)
		}
		characters(page, font, dateText(row.date), PAY_DATE_CELLS, bottom)
		const paymentAmount = Math.round(amountValue(row.amount)).toString()
		textInCells(page, font, paymentAmount, PAY_AMOUNT_CELLS.slice(-paymentAmount.length), bottom)
	}

	text(page, font, data.machineValidationDetails, 21, 395, 891, 5.8)
	text(page, font, data.receivingOfficeDetails, 422, 168, 891, 5.5, "center")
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
		176.9, 192.86, 208.82, 235.7, 262.46, 278.45, 294.41, 310.37, 327.29, 343.25, 359.21,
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
	const hasSpouse = hasBir1701QSpouse(data)
	const description = (taxpayer: string, spouse: string) =>
		[taxpayer, ...(hasSpouse ? [spouse] : [])].filter(value => value.trim()).join(" / ")
	characters(page, font, pdfTinDigits(data.taxpayer.tin), HEADER_TIN_CELLS, 114.5, 6.5)
	textInCells(page, font, data.taxpayer.name, HEADER_NAME_CELLS, 114.5)
	text(
		page,
		font,
		description(
			data.taxpayerGraduated.nonOperatingDescription,
			data.spouseGraduated.nonOperatingDescription
		),
		185.18,
		160.13,
		310.37,
		4.6
	)
	text(
		page,
		font,
		description(
			data.taxpayerEightPercent.nonOperatingDescription,
			data.spouseEightPercent.nonOperatingDescription
		),
		173.54,
		175.25,
		406.61,
		4.6
	)
	text(
		page,
		font,
		description(data.taxpayerCredits.otherDescription, data.spouseCredits.otherDescription),
		175,
		175,
		631.7,
		4.6
	)
	drawScheduleAmounts(page, font, data, "taxpayer", 355.99)
	if (hasSpouse) drawScheduleAmounts(page, font, data, "spouse", 476.5)
}

/** Blank previews remove only the source form's preprinted branch-code glyphs. */
export async function buildBlankBir1701Q(templateBytes?: ArrayBuffer | Uint8Array) {
	const bytes = templateBytes ? templateBytes.slice(0) : await loadBir1701QTemplate()
	const source = await readBir1701QTemplate(bytes)
	clearPrintedTinValues(source)
	return source.save({ useObjectStreams: false })
}

export async function buildFilledBir1701Q(
	data: Bir1701QFormData,
	templateBytes?: ArrayBuffer | Uint8Array
) {
	assertValidBirAmounts(data, true)
	// TIN cleanup and overlapping preview renders each own their template bytes.
	const bytes = templateBytes ? templateBytes.slice(0) : await loadBir1701QTemplate()
	const source = await readBir1701QTemplate(bytes)
	clearPrintedTinValues(source)

	const output = await PDFDocument.create()
	const pages = await output.copyPages(source, [0, 1])
	for (const page of pages) output.addPage(page)
	const font = await output.embedFont(StandardFonts.Helvetica)
	drawPageOne(pages[0]!, font, data)
	drawPageTwo(pages[1]!, font, data)
	output.setTitle("BIR Form No. 1701Q - Quarterly Income Tax Return")
	output.setSubject("Completed BIR Form No. 1701Q")
	output.setCreator("Quanby Computerized Accounting System")
	output.setProducer("Quanby Computerized Accounting System")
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
