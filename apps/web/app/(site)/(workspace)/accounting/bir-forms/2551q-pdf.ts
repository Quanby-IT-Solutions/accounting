import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	calculateBir2551Q,
	calculatePercentageRowTax,
	formatMoney,
	type Bir2551QFormData,
} from "./2551q-model"
import {
	assertPdfAmountFits,
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_2551Q_TEMPLATE_URL = "/bir-forms/2551Q-Jan-2018-ENCS-final-rev-3.pdf"
export const BIR_2551Q_TEMPLATE_DATA_URL = "/api/bir-forms/2551q/template"
export const BIR_2551Q_OVERLAY_REVISION = "template-grid-alignment-v4"

/** Reject cached login/error pages before handing their bytes to the PDF parser. */
export function assertBir2551QTemplate(bytes: ArrayBuffer) {
	const header = new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength))
	if (header.length < 8 || String.fromCharCode(...header).match(/^%PDF-\d\.\d/) === null) {
		throw new Error("The 2551Q template response is not a PDF. Reload the template and try again.")
	}
}

async function readBir2551QTemplate(bytes: ArrayBuffer) {
	assertBir2551QTemplate(bytes)
	let source: PDFDocument
	let pageCount: number
	try {
		source = await PDFDocument.load(bytes)
		pageCount = source.getPageCount()
	} catch {
		throw new Error("The 2551Q PDF template could not be read. Reload the template and try again.")
	}
	if (pageCount !== 2) {
		throw new Error("The BIR Form 2551Q template must have two pages.")
	}
	return source
}

export async function loadBir2551QTemplate(signal?: AbortSignal): Promise<ArrayBuffer> {
	// PDF downloads can be intercepted by browser download-manager extensions.
	// Keep preview transport as JSON and create the PDF blob inside this page.
	const response = await fetch(BIR_2551Q_TEMPLATE_DATA_URL, {
		cache: "no-store",
		headers: { Accept: "application/json" },
		signal,
	})
	if (!response.ok) throw new Error("The BIR Form 2551Q template could not be loaded. Try again.")
	const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()
	if (contentType && contentType !== "application/json") {
		throw new Error(
			"The 2551Q template request did not return its preview data. Reload the template and try again."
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
		throw new Error("The 2551Q preview data is incomplete. Reload the template and try again.")
	}
	let binary: string
	try {
		binary = atob(base64)
	} catch {
		throw new Error(
			"The 2551Q preview data could not be decoded. Reload the template and try again."
		)
	}
	const bytes = new ArrayBuffer(binary.length)
	const view = new Uint8Array(bytes)
	for (let index = 0; index < binary.length; index += 1) view[index] = binary.charCodeAt(index)
	await readBir2551QTemplate(bytes)
	return bytes
}
const PAGE_HEIGHT = 936
// Keep local text, checkmarks, and amount cells on the same measured baseline
// as the shared character-row renderer and the validated 0605 overlay.
const BOTTOM_GAP = 2.5
const YEAR_ENDED_BOTTOM_GAP = 0.8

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

function baseline(font: PDFFont, size: number, fieldBottom: number, bottomGap = BOTTOM_GAP) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return PAGE_HEIGHT - fieldBottom + bottomGap + descender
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
	digits = true,
	bottomGap = BOTTOM_GAP
) {
	const normalized = digits ? value.replace(/\D/g, "") : clean(value)
	assertPdfTextFits(normalized, cells.length)
	const y = baseline(font, size, fieldBottom, bottomGap)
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
	bottom: number,
	size = 6.5
) {
	characters(page, font, value, equalCells(left, right, columns), bottom, size, false)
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
	...equalCells(220.61, 263.57, 3),
	...equalCells(277.25, 320.45, 3),
	...equalCells(334.15, 377.23, 3),
	...equalCells(390.91, 462.46, 5),
]

// These cells are the lower Year Ended input row in the supplied 2551Q
// template. The hairline separators make the columns slightly uneven, so an
// equal-width calculation leaves the digits visibly off-center at higher zoom.
const PAGE_ONE_YEAR_ENDED_CELLS: Cell[] = [
	[136.578125, 150.378906],
	[150.621094, 164.421875],
	[165.019531, 178.820312],
	[178.941406, 192.980469],
	[193.21875, 207.164062],
	[207.410156, 221.210938],
]

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir2551QFormData) {
	const computed = calculateBir2551Q(data)

	check(page, font, data.periodType === "calendar", 85.08, 98.52, 125.04)
	check(page, font, data.periodType === "fiscal", 157.44, 170.76, 125.04)
	characters(
		page,
		font,
		`${data.yearEndedMonth}${data.yearEndedYear}`,
		PAGE_ONE_YEAR_ENDED_CELLS,
		144.621094,
		8,
		true,
		YEAR_ENDED_BOTTOM_GAP
	)
	const quarterBoxes: Record<Bir2551QFormData["quarter"], Cell> = {
		first: [244.44, 257.76],
		second: [286.68, 300.12],
		third: [329.16, 342.48],
		fourth: [371.16, 384.6],
	}
	for (const [quarter, [left, right]] of Object.entries(quarterBoxes)) {
		check(page, font, data.quarter === quarter, left, right, 138.36)
	}
	check(page, font, data.amendedReturn === "yes", 425.64, 439.08, 139.2)
	check(page, font, data.amendedReturn === "no", 467.4, 480.84, 139.8)
	characters(page, font, data.numberOfSheets, equalCells(561.94, 589.42, 2), 144.62)

	characters(page, font, pdfTinDigits(data.taxpayerTin), PAGE_ONE_TIN_CELLS, 177.86)
	characters(page, font, data.rdoCode, equalCells(547.18, 589.42, 3), 177.86)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerName,
		[{ left: 23.18, right: 590, columns: 40, fieldBottom: 207.5 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 23.18, right: 590, columns: 40, fieldBottom: 236.2 },
			{ left: 23.18, right: 447.94, columns: 30, fieldBottom: 254.42 },
		],
		{ size: 6.8 }
	)
	characters(page, font, data.zipCode, equalCells(532.9, 589.42, 4), 254.42)
	characterGrid(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		23.76,
		192.14,
		12,
		284.21
	)
	characterGrid(page, font, data.emailAddress, 192.62, 589.41, 28, 284.21, 6.1)
	check(page, font, data.taxRelief === "yes", 191.88, 205.32, 299.28)
	check(page, font, data.taxRelief === "no", 235.08, 248.4, 299.52)
	text(page, font, data.taxReliefDetails, 362.47, 226.95, 297.3, 6.2)
	check(page, font, data.incomeTaxRate === "graduated", 181.2, 194.52, 339.96)
	check(page, font, data.incomeTaxRate === "eightPercent", 348.48, 361.92, 340.2)

	const payableRows = [
		computed.totalTaxDue,
		amountValue(data.creditablePercentageTaxWithheld),
		amountValue(data.taxPaidPreviously),
		amountValue(data.otherTaxCreditAmount),
		computed.totalTaxCredits,
		computed.taxStillPayable,
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise),
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const payableBottoms = [
		379.85, 409.49, 427.85, 446.09, 464.35, 482.59, 512.23, 530.47, 548.71, 566.95, 585.67,
	]
	text(page, font, data.otherTaxCreditDescription, 224.09, 151.22, 441.79, 5.8)
	payableRows.forEach((value, index) =>
		moneyGrid(page, font, value, 376.51, 547.66, 561.46, 589.42, payableBottoms[index]!)
	)

	check(page, font, data.overpaymentOption === "refund", 198, 211.32, 599.16)
	check(page, font, data.overpaymentOption === "taxCreditCertificate", 296.4, 309.84, 599.04)
	text(
		page,
		font,
		[
			data.individualSignatory.name,
			pdfSignatoryDetails(data.individualSignatory.title, data.individualSignatory.tin),
		]
			.filter(Boolean)
			.join(" / "),
		24.6,
		282.05,
		672.82,
		5.2,
		"center"
	)
	text(
		page,
		font,
		[
			data.nonIndividualSignatory.name,
			pdfSignatoryDetails(data.nonIndividualSignatory.title, data.nonIndividualSignatory.tin),
		]
			.filter(Boolean)
			.join(" / "),
		307.25,
		282.17,
		672.82,
		5.2,
		"center"
	)
	text(page, font, data.taxAgentAccreditationNo, 135.62, 118.83, 718.66, 5.5)
	text(page, font, dateText(data.accreditationDateIssued), 321.41, 102.62, 718.66, 5.5, "center")
	text(page, font, dateText(data.accreditationDateExpiry), 483.33, 106.09, 718.66, 5.5, "center")

	const paymentBottoms = [768.58, 786.82, 805.06, 835.56]
	data.paymentRows.forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		if (index === 3) {
			drawPdfCharacterRows(
				page,
				font,
				row.particulars,
				[{ left: 36.48, right: 124.22, columns: 7, fieldBottom: bottom }],
				{
					size: clean(row.particulars).length > 7 ? 6 : 5.1,
					bottomGap: clean(row.particulars).length > 7 ? 8.25 : BOTTOM_GAP,
					overflow: "fit",
				}
			)
		}
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 124.7, right: 187.46, columns: 5, fieldBottom: bottom }],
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
			[{ left: 187.94, right: 276.28, columns: 7, fieldBottom: bottom }],
			{
				size: clean(row.number).length > 7 ? 6 : 5.2,
				bottomGap: clean(row.number).length > 7 ? 8.25 : BOTTOM_GAP,
				overflow: "fit",
			}
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 276.77, right: 378.43, columns: 8, fieldBottom: bottom }],
			{ size: 5.2, bottomGap: BOTTOM_GAP }
		)
		moneyGrid(page, font, row.amount, 378.91, 548.86, 562.54, 589.53, bottom)
	})
	text(page, font, data.machineValidationDetails, 24.6, 354.31, 900, 5.4)
	text(page, font, data.receivingOfficeDetails, 378.91, 210.62, 900, 5.2)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir2551QFormData) {
	// Use the measured input-row border with the same bottom spacing as the
	// other character fields, including the registered address on page 1.
	const identityBottom = 126.26
	characters(
		page,
		font,
		pdfTinDigits(data.taxpayerTin),
		equalCells(23.76, 221.33, 14),
		identityBottom,
		7.2,
		true,
		BOTTOM_GAP
	)
	drawPdfCharacterRows(
		page,
		font,
		data.taxpayerName,
		[{ left: 221.81, right: 589.42, columns: 26, fieldBottom: identityBottom }],
		{ size: 6.8, bottomGap: BOTTOM_GAP, overflow: "fit" }
	)

	const rowBottoms = [180.26, 198.5, 216.74, 234.98, 253.22, 271.49]
	data.scheduleRows.forEach((row, index) => {
		const bottom = rowBottoms[index]!
		characterGrid(page, font, row.atc.replace(/\s/g, ""), 36.96, 108.38, 5, bottom, 6.6)
		moneyGrid(page, font, row.taxableAmount, 108.38, 278.45, 292.13, 320.44, bottom)
		if (/^\d{1,2}$/.test(row.taxRate.trim())) {
			charactersRight(page, font, row.taxRate, equalCells(321.05, 349.39, 2), bottom, 6.6)
		} else {
			// Fractional rates need their decimal point; keep the full value above the ticks.
			text(page, font, row.taxRate, 321.05, 28.34, bottom - 6.8, 6.6, "center")
		}
		moneyGrid(page, font, calculatePercentageRowTax(row), 363.55, 533.74, 547.3, 576.1, bottom)
	})
	moneyGrid(page, font, calculateBir2551Q(data).totalTaxDue, 363.55, 533.74, 547.3, 576.1, 289.73)
}

export async function buildFilledBir2551Q(data: Bir2551QFormData, templateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, false)
	assertPdfScheduleFits(data.paymentRows.length, 4)
	assertPdfScheduleFits(data.scheduleRows.length, 6)

	// Each preview owns its bytes, so overlapping renders cannot consume or alter
	// the cached template used by the next edit or download.
	const sourceBytes = templateBytes ? templateBytes.slice(0) : await loadBir2551QTemplate()
	const source = await readBir2551QTemplate(sourceBytes)
	const output = await PDFDocument.create()
	const embeddedPages = await output.embedPdf(source, source.getPageIndices())
	for (const embeddedPage of embeddedPages) {
		const page = output.addPage([embeddedPage.width, embeddedPage.height])
		page.drawPage(embeddedPage)
	}
	if (output.getPageCount() !== 2) {
		throw new Error("The BIR Form 2551Q template must have two pages.")
	}
	// Match the validated 0605 form: its clean, print-style Helvetica overlay
	// remains crisp inside the narrow boxes of the 2551Q template.
	const font = await output.embedFont(StandardFonts.Helvetica)
	drawPageOne(output.getPage(0), font, data)
	drawPageTwo(output.getPage(1), font, data)
	output.setTitle("BIR Form No. 2551Q - Quarterly Percentage Tax Return")
	output.setSubject("Filled January 2018 ENCS BIR Form 2551Q")
	output.setCreator("Quanby Computerized Accounting System")
	return output.save()
}

export function pdf2551QDataUrlFromBytes(bytes: Uint8Array) {
	const chunks: string[] = []
	for (let offset = 0; offset < bytes.length; offset += 0x8000) {
		chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)))
	}
	return `data:application/pdf;base64,${btoa(chunks.join(""))}`
}

export function pdf2551QBlobFromBytes(bytes: Uint8Array) {
	const buffer = new ArrayBuffer(bytes.byteLength)
	new Uint8Array(buffer).set(bytes)
	return new Blob([buffer], { type: "application/pdf" })
}
