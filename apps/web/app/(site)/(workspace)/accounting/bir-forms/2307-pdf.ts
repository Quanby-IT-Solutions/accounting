import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import {
	bir2307AmountCents,
	isBir2307RowEntered,
	normalizeBir2307FormData,
	validateBir2307FormData,
	type Bir2307FormData,
	type Bir2307Row,
} from "./2307-model"
import { pdfTinDigits } from "./pdf-character-cells"

export const BIR_2307_TEMPLATE_URL = "/bir-forms/2307-Jan-2018-ENCS-v3.pdf"
export const BIR_2307_TEMPLATE_DATA_URL = "/api/bir-forms/2307/template"
export const BIR_2307_OVERLAY_REVISION = "2307-jan2018-v3-overlay-1"

async function readTemplate(bytes: ArrayBuffer | Uint8Array) {
	const copy = Uint8Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))
	if (!/^%PDF-\d\.\d/.test(String.fromCharCode(...copy.subarray(0, 8)))) {
		throw new Error("The 2307 template response is not a PDF. Reload the preview and try again.")
	}
	let document: PDFDocument
	let pages: PDFPage[]
	try {
		document = await PDFDocument.load(copy)
		pages = document.getPages()
	} catch {
		throw new Error("The 2307 PDF template could not be read. Reload the preview and try again.")
	}
	if (
		pages.length !== 2 ||
		pages.some(page => page.getWidth() !== 612 || page.getHeight() !== 936)
	) {
		throw new Error(
			"The 2307 template must be the two-page January 2018 official form. Reload the preview and try again."
		)
	}
	return document
}

/** JSON transport prevents browser download managers from intercepting the template. */
export async function loadBir2307Template(signal?: AbortSignal): Promise<ArrayBuffer> {
	const response = await fetch(BIR_2307_TEMPLATE_DATA_URL, {
		cache: "no-store",
		headers: { Accept: "application/json" },
		signal,
	})
	if (!response.ok)
		throw new Error(
			"The BIR Form 2307 template could not be loaded. Reload the preview and try again."
		)
	const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()
	if (contentType && contentType !== "application/json")
		throw new Error(
			"The 2307 request did not return its preview data. Reload the preview and try again."
		)
	const payload: unknown = await response.json().catch(() => null)
	const base64 =
		payload && typeof payload === "object" && "base64" in payload ? payload.base64 : null
	if (
		typeof base64 !== "string" ||
		!base64 ||
		base64.length % 4 !== 0 ||
		!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
	) {
		throw new Error("The 2307 preview data is incomplete. Reload the preview and try again.")
	}
	let binary: string
	try {
		binary = atob(base64)
	} catch {
		throw new Error("The 2307 preview data could not be decoded. Reload the preview and try again.")
	}
	const bytes = new ArrayBuffer(binary.length)
	const view = new Uint8Array(bytes)
	for (let index = 0; index < binary.length; index += 1) view[index] = binary.charCodeAt(index)
	await readTemplate(bytes)
	return bytes
}

const HEIGHT = 936
const COLOR = rgb(0, 0, 0)

function printable(value: string, label: string) {
	const text = value
		.trim()
		.replace(/[\r\n\t]+/g, " ")
		.replace(/[–—]/g, "-")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
	if (/[^\x20-\x7e\u00a0-\u00ff]/.test(text))
		throw new Error(
			`${label} contains characters unsupported by the printed PDF. Use a supported spelling before downloading.`
		)
	return text
}

function drawText(
	page: PDFPage,
	font: PDFFont,
	value: string,
	label: string,
	left: number,
	right: number,
	top: number,
	bottom: number,
	options?: { size?: number; minimum?: number; align?: "left" | "center" | "right"; lines?: number }
) {
	const text = printable(value, label)
	if (!text) return
	const width = right - left - 4
	const lineCount = options?.lines ?? 1
	let lines: string[] = []
	let size = options?.size ?? 8
	const minimum = options?.minimum ?? 5.5
	for (; size >= minimum - 0.001; size -= 0.25) {
		lines = []
		let line = ""
		for (const word of text.split(/\s+/)) {
			const next = line ? `${line} ${word}` : word
			if (font.widthOfTextAtSize(next, size) <= width) line = next
			else {
				if (line) lines.push(line)
				line = word
			}
		}
		if (line) lines.push(line)
		if (
			lines.length <= lineCount &&
			lines.length * size * 1.1 <= bottom - top - 1 &&
			lines.every(line => font.widthOfTextAtSize(line, size) <= width)
		)
			break
	}
	if (size < minimum - 0.001 || lines.length * size * 1.1 > bottom - top - 1)
		throw new Error(
			`${label} is too long for its space on BIR Form 2307. Shorten the value or use a separate certificate.`
		)
	const lineHeight = size * 1.1
	const firstBaseline = top + (bottom - top - lines.length * lineHeight) / 2 + size * 0.85
	lines.forEach((line, index) => {
		const measured = font.widthOfTextAtSize(line, size)
		const x =
			options?.align === "right"
				? right - 2 - measured
				: options?.align === "center"
					? left + (right - left - measured) / 2
					: left + 2
		page.drawText(line, {
			x,
			y: HEIGHT - firstBaseline - index * lineHeight,
			size,
			font,
			color: COLOR,
		})
	})
}

function cells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	boundaries: readonly number[],
	top: number,
	bottom: number
) {
	if (value.length > boundaries.length - 1)
		throw new Error("The value exceeds the printed 2307 character cells.")
	for (let index = 0; index < value.length; index += 1)
		drawText(
			page,
			font,
			value[index]!,
			"Character field",
			boundaries[index]!,
			boundaries[index + 1]!,
			top,
			bottom,
			{ size: 10, align: "center" }
		)
}

function equalCells(left: number, right: number, count: number) {
	return Array.from({ length: count + 1 }, (_, index) => left + ((right - left) * index) / count)
}

function dateCells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	top: number,
	bottom: number
) {
	if (!value) return
	const digits = `${value.slice(5, 7)}${value.slice(8, 10)}${value.slice(0, 4)}`
	cells(page, font, digits, equalCells(left, right, 8), top, bottom)
}

function tinCells(page: PDFPage, font: PDFFont, value: string, payee: boolean) {
	if (!value.trim()) return
	const digits = pdfTinDigits(value)
	const groups = payee
		? [
				[207.2, 246.75],
				[258.85, 298.4],
				[310.2, 349.75],
			]
		: [
				[208.01, 247.61],
				[259.5, 299.1],
				[310.9, 350.5],
			]
	groups.forEach(([left, right], index) =>
		cells(
			page,
			font,
			digits.slice(index * 3, index * 3 + 3),
			equalCells(left!, right!, 3),
			payee ? 137.25 : 252.48,
			payee ? 152.89 : 268.55
		)
	)
	cells(
		page,
		font,
		digits.slice(9),
		payee
			? [361.51, 375.89, 391.03, 407, 421.85, 435.43]
			: [362.27, 376.67, 391.82, 407.81, 422.68, 436.28],
		payee ? 137.25 : 252.48,
		payee ? 152.89 : 268.55
	)
}

function money(cents: bigint) {
	const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")
	return `${whole}.${(cents % 100n).toString().padStart(2, "0")}`
}

const COLUMNS = [
	[220.61, 291.65],
	[292.61, 365.95],
	[366.91, 437.98],
	[438.94, 509.98],
	[510.94, 596.04],
] as const
function drawAmounts(
	page: PDFPage,
	font: PDFFont,
	values: (bigint | null)[],
	top: number,
	bottom: number,
	label: string
) {
	values.forEach((value, index) => {
		if (value === null) return
		drawText(
			page,
			font,
			money(value),
			`${label}, ${["first month", "second month", "third month", "quarter total", "tax withheld"][index]}`,
			COLUMNS[index]![0],
			COLUMNS[index]![1],
			top,
			bottom,
			{ size: 7, minimum: 5.25, align: "right" }
		)
	})
}

function drawRows(
	page: PDFPage,
	font: PDFFont,
	rows: Bir2307Row[],
	top: number,
	totalsTop: number,
	section: string
) {
	const totals: (bigint | null)[] = [0n, 0n, 0n, 0n, 0n]
	let entered = false
	rows.forEach((row, index) => {
		if (!isBir2307RowEntered(row)) return
		entered = true
		const rowTop = top + index * 13.684
		drawText(
			page,
			font,
			row.incomePayment,
			`${section}, row ${index + 1}: income payment description`,
			19.44,
			176.42,
			rowTop,
			rowTop + 12.72,
			{ size: 6.5, minimum: 4.75, lines: 2 }
		)
		drawText(page, font, row.atc.toUpperCase(), "ATC", 177.38, 219.65, rowTop, rowTop + 12.72, {
			size: 7,
			align: "center",
		})
		const months = [row.firstMonth, row.secondMonth, row.thirdMonth].map(value =>
			value.trim() ? bir2307AmountCents(value) : null
		)
		const values = [
			...months,
			months.every(value => value !== null)
				? months.reduce<bigint>((sum, value) => sum + (value ?? 0n), 0n)
				: null,
			row.taxWithheld.trim() ? bir2307AmountCents(row.taxWithheld) : null,
		]
		drawAmounts(page, font, values, rowTop, rowTop + 12.72, `${section}, row ${index + 1}`)
		values.forEach((value, column) => {
			totals[column] = totals[column] === null || value === null ? null : totals[column]! + value
		})
	})
	if (entered) drawAmounts(page, font, totals, totalsTop, totalsTop + 12.72, `${section} totals`)
}

export async function generateBir2307Pdf(
	data: Bir2307FormData,
	options?: { templateBytes?: ArrayBuffer | Uint8Array; preview?: boolean }
): Promise<Uint8Array> {
	const form = normalizeBir2307FormData(data)
	const errors = validateBir2307FormData(form, { preview: options?.preview })
	if (Object.keys(errors).length) throw new Error(Object.values(errors).slice(0, 3).join(" "))
	const template = options?.templateBytes ?? (await loadBir2307Template())
	const document = await readTemplate(template)
	const page = document.getPage(0)
	const font = await document.embedFont(StandardFonts.Helvetica)
	dateCells(page, font, form.periodFrom, 151.49, 256.76, 106.4, 122.28)
	dateCells(page, font, form.periodTo, 399.06, 504.44, 105.71, 122.2)
	tinCells(page, font, form.payeeTin, true)
	tinCells(page, font, form.payorTin, false)
	drawText(page, font, form.payeeName, "Payee name", 33.91, 592.33, 164.28, 180.2, { size: 9 })
	drawText(page, font, form.payeeAddress, "Payee address", 34.49, 536.26, 192.72, 208.64)
	cells(page, font, form.payeeZipCode, equalCells(541.82, 591.82, 4), 192.72, 208.57)
	drawText(page, font, form.payeeForeignAddress, "Foreign address", 34.49, 591.31, 221.16, 237.08)
	drawText(page, font, form.payorName, "Payor name", 33.91, 592.33, 279.48, 295.4, { size: 9 })
	drawText(page, font, form.payorAddress, "Payor address", 34.49, 536.26, 307.92, 323.84)
	cells(page, font, form.payorZipCode, equalCells(541.82, 591.82, 4), 307.92, 323.77)
	drawRows(page, font, form.incomeRows, 365.81, 502.63, "Expanded withholding")
	drawRows(page, font, form.businessRows, 535.27, 672.1, "Business-tax withholding")
	for (const party of ["payor", "payee"] as const) {
		const isPayor = party === "payor"
		const top = isPayor ? 733 : 810
		drawText(
			page,
			font,
			form[`${party}SignatoryName`],
			`${party} signatory name`,
			95,
			525,
			top,
			top + 10,
			{ size: 8, align: "center" }
		)
		const details = [
			form[`${party}SignatoryTitle`],
			form[`${party}SignatoryTin`] ? `TIN ${form[`${party}SignatoryTin`]}` : "",
		]
			.filter(Boolean)
			.join(" / ")
		drawText(page, font, details, `${party} signatory title and TIN`, 80, 540, top + 10, top + 18, {
			size: 6.5,
			align: "center",
		})
		const dateTop = isPayor ? 771.29 : 848.57
		drawText(
			page,
			font,
			form[`${party}AccreditationNo`],
			`${party} accreditation number`,
			135.21,
			257.84,
			dateTop,
			dateTop + 16.28,
			{ size: 8 }
		)
		dateCells(
			page,
			font,
			form[`${party}AccreditationIssuedAt`],
			317.07,
			421.93,
			dateTop,
			dateTop + 16.12
		)
		dateCells(
			page,
			font,
			form[`${party}AccreditationExpiresAt`],
			487.28,
			592.55,
			dateTop,
			dateTop + 16.12
		)
	}
	document.setTitle("BIR Form 2307 - Certificate of Creditable Tax Withheld at Source")
	document.setSubject("January 2018 (ENCS) official BIR template; entered certificate data")
	return document.save()
}

export function pdf2307BlobFromBytes(bytes: Uint8Array | ArrayBuffer) {
	return new Blob(
		[Uint8Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).buffer],
		{ type: "application/pdf" }
	)
}
