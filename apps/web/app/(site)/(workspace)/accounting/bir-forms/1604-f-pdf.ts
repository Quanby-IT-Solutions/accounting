import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { afAttachmentSheets } from "@repo/contracts/bir-1604f"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateFinalTaxWithheld,
	calculateFringeTaxWithheld,
	calculateQuarterAmountRemitted,
	calculateRemittancePenalties,
	calculateRemittanceTaxes,
	calculateRemittanceTotal,
	calculateSchedule4Total,
	calculateSchedule5Total,
	calculateSchedule6Total,
	formatMoney,
	type Bir1604FFormData,
	type QuarterlyRemittanceRow,
} from "./1604-f-model"
import {
	assertPdfScheduleFits,
	assertPdfTextFits,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_1604_F_TEMPLATE_URL = "/bir-forms/1604-F-Jan-2018-Final-2.pdf"
export const BIR_1604_F_TEMPLATE_DATA_URL = "/api/bir-forms/1604-f/template"

async function readBir1604FTemplate(bytes: ArrayBuffer | Uint8Array) {
	// Every preview owns its parser input; overlapping edits never consume cached bytes.
	const copy = Uint8Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))
	if (!/^%PDF-\d\.\d/.test(String.fromCharCode(...copy.subarray(0, 8))))
		throw new Error("The 1604-F template response is not a PDF. Reload the preview and try again.")
	let document: PDFDocument
	let pages: PDFPage[]
	try {
		document = await PDFDocument.load(copy)
		pages = document.getPages()
	} catch {
		throw new Error("The 1604-F PDF template could not be read. Reload the preview and try again.")
	}
	if (pages.length !== 2 || pages.some(page => page.getWidth() !== 612 || page.getHeight() !== 936))
		throw new Error(
			"The BIR Form 1604-F template must contain two official-size pages. Reload the preview and try again."
		)
	return document
}

/** JSON transport keeps browser download managers from capturing template requests. */
export async function loadBir1604FTemplate(signal?: AbortSignal): Promise<ArrayBuffer> {
	const response = await fetch(BIR_1604_F_TEMPLATE_DATA_URL, {
		cache: "no-store",
		headers: { Accept: "application/json" },
		signal,
	})
	if (!response.ok)
		throw new Error(
			"The BIR Form 1604-F template could not be loaded. Reload the preview and try again."
		)
	const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()
	if (contentType && contentType !== "application/json")
		throw new Error(
			"The 1604-F request did not return its preview data. Reload the preview and try again."
		)
	const payload: unknown = await response.json().catch(() => null)
	const base64 =
		payload && typeof payload === "object" && "base64" in payload ? payload.base64 : null
	if (
		typeof base64 !== "string" ||
		!base64 ||
		base64.length % 4 !== 0 ||
		!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
	)
		throw new Error("The 1604-F preview data is incomplete. Reload the preview and try again.")
	let binary: string
	try {
		binary = atob(base64)
	} catch {
		throw new Error(
			"The 1604-F preview data could not be decoded. Reload the preview and try again."
		)
	}
	const bytes = new ArrayBuffer(binary.length)
	const view = new Uint8Array(bytes)
	for (let index = 0; index < binary.length; index += 1) view[index] = binary.charCodeAt(index)
	await readBir1604FTemplate(bytes)
	return bytes
}

const PDF_PAGE_HEIGHT = 936
const FIELD_BOTTOM_GAP = 2.5

type CharacterCell = readonly [left: number, right: number]
type TextPlacement = {
	x: number
	width: number
	fieldBottom: number
	bottomGap?: number
	size?: number
	align?: "left" | "right" | "center"
}

function equalCells(left: number, right: number, count: number): CharacterCell[] {
	const width = (right - left) / count
	return Array.from({ length: count }, (_, index) => [
		left + width * index,
		left + width * (index + 1),
	])
}

function sanitizePdfText(value: string) {
	return value
		.replace(/[–—]/g, "-")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, " ")
}

function fitText(font: PDFFont, value: string, width: number, preferredSize: number) {
	const text = sanitizePdfText(value.trim())
	let size = preferredSize
	while (size > 3.5 && font.widthOfTextAtSize(text, size) > width - 5) size -= 0.25
	if (font.widthOfTextAtSize(text, size) <= width - 5) return { text, size }
	throw new Error(
		"The text is too long for the BIR form field. Shorten the value before generating the PDF."
	)
}

function baselineForFieldBottom(
	font: PDFFont,
	size: number,
	fieldBottom: number,
	bottomGap = FIELD_BOTTOM_GAP
) {
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	return PDF_PAGE_HEIGHT - fieldBottom + bottomGap + descender
}

function drawPlacedText(page: PDFPage, font: PDFFont, value: string, placement: TextPlacement) {
	if (!value.trim()) return
	const { text, size } = fitText(font, value, placement.width, placement.size ?? 7)
	const textWidth = font.widthOfTextAtSize(text, size)
	const x =
		placement.align === "right"
			? placement.x + placement.width - textWidth - 3
			: placement.align === "center"
				? placement.x + (placement.width - textWidth) / 2
				: placement.x + 3
	page.drawText(text, {
		x,
		y: baselineForFieldBottom(font, size, placement.fieldBottom, placement.bottomGap),
		font,
		size,
		maxWidth: placement.width - 5,
	})
}

function drawCharactersInCells(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly CharacterCell[],
	fieldBottom: number,
	digitsOnly = true
) {
	const normalized = (digitsOnly ? value.replace(/\D/g, "") : sanitizePdfText(value)).toUpperCase()
	assertPdfTextFits(normalized, cells.length)
	const size = 7
	const y = baselineForFieldBottom(font, size, fieldBottom)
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

function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function dateText(value: string) {
	const digits = dateDigits(value)
	return digits.length === 8
		? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
		: value
}

function amountText(value: string | number) {
	if (typeof value === "number") return formatMoney(value)
	const parsed = Number(value.replaceAll(",", ""))
	return value.trim() && Number.isFinite(parsed) ? formatMoney(parsed) : ""
}

function drawAmount(
	page: PDFPage,
	font: PDFFont,
	value: string | number,
	x: number,
	width: number,
	fieldBottom: number,
	size = 6
) {
	drawPlacedText(page, font, amountText(value), {
		x,
		width,
		fieldBottom,
		size,
		align: "right",
	})
}

function drawCheck(
	page: PDFPage,
	font: PDFFont,
	checked: boolean,
	left: number,
	right: number,
	boxBottom: number,
	size = 8
) {
	if (!checked) return
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	page.drawText("X", {
		x: left + (right - left - font.widthOfTextAtSize("X", size)) / 2,
		y: PDF_PAGE_HEIGHT - boxBottom + 1.5 + descender,
		font,
		size,
	})
}

function drawRemittanceSchedule(
	page: PDFPage,
	font: PDFFont,
	rows: QuarterlyRemittanceRow[],
	rowBottoms: readonly number[],
	totalBottom: number
) {
	for (const [index, row] of rows.entries()) {
		const fieldBottom = rowBottoms[index]!
		drawPlacedText(page, font, dateText(row.dateOfRemittance), {
			x: 86.18,
			width: 100.56,
			fieldBottom,
			size: 6.5,
			align: "center",
		})
		drawPlacedText(page, font, row.referenceNumber, {
			x: 186.74,
			width: 100.47,
			fieldBottom,
			size: 6.5,
			align: "center",
		})
		drawAmount(page, font, row.taxesWithheld, 287.21, 100.34, fieldBottom, 6.5)
		drawAmount(page, font, row.penalties, 387.55, 100.35, fieldBottom, 6.5)
		drawAmount(page, font, calculateQuarterAmountRemitted(row), 487.9, 104.28, fieldBottom, 6.5)
	}
	drawAmount(page, font, calculateRemittanceTaxes(rows), 287.21, 100.34, totalBottom, 7)
	drawAmount(page, font, calculateRemittancePenalties(rows), 387.55, 100.35, totalBottom, 7)
	drawAmount(page, font, calculateRemittanceTotal(rows), 487.9, 104.28, totalBottom, 7)
}

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir1604FFormData) {
	drawCharactersInCells(page, font, data.year, equalCells(143.3, 200.93, 4), 129.02)
	drawCharactersInCells(page, font, data.sheetsAttached, equalCells(546.1, 592.18, 2), 129.02)
	drawCheck(page, font, data.amendedReturn === "yes", 312.72, 326.16, 124.44)
	drawCheck(page, font, data.amendedReturn === "no", 365.88, 379.2, 124.68)

	drawCharactersInCells(
		page,
		font,
		pdfTinDigits(data.tin),
		[
			...equalCells(228.17, 272.69, 3),
			...equalCells(285.65, 328.99, 3),
			...equalCells(343.39, 386.35, 3),
			...equalCells(400.75, 473.26, 5),
		],
		163.82
	)
	drawCharactersInCells(page, font, data.rdoCode, equalCells(546.1, 590.74, 3), 163.82)
	drawPdfCharacterRows(
		page,
		font,
		data.withholdingAgentName,
		[{ left: 14.8, right: 591.3, columns: 40, fieldBottom: 194.06 }],
		{ size: 7.5 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.registeredAddress,
		[
			{ left: 14.8, right: 591.3, columns: 40, fieldBottom: 223.3 },
			{ left: 14.8, right: 458.83, columns: 31, fieldBottom: 241.58 },
		],
		{ size: 7 }
	)
	drawCharactersInCells(page, font, data.zipCode, equalCells(531.58, 590.74, 4), 241.58)

	drawCheck(page, font, data.category === "private", 172.08, 185.52, 256.56)
	drawCheck(page, font, data.category === "government", 228.48, 241.8, 256.8)
	drawCheck(page, font, data.topWithholdingAgent === "yes", 486.84, 500.28, 256.68)
	drawCheck(page, font, data.topWithholdingAgent === "no", 545.28, 558.72, 256.92)

	drawPdfCharacterRows(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 11),
		[{ left: 14.8, right: 170.54, columns: 11, fieldBottom: 290.09 }],
		{ size: 7 }
	)
	drawPdfCharacterRows(
		page,
		font,
		data.emailAddress,
		[{ left: 170.54, right: 591.3, columns: 29, fieldBottom: 290.09 }],
		{ size: 7 }
	)

	drawCheck(page, font, data.hasTaxRelief === "yes", 185.64, 199.08, 303.72, 7)
	drawCheck(page, font, data.hasTaxRelief === "no", 230.16, 243.6, 303.84, 7)
	drawPlacedText(page, font, data.taxReliefDetails, {
		x: 357.67,
		width: 234.51,
		fieldBottom: 307.85,
		bottomGap: 8.25,
		size: 6.5,
	})

	drawRemittanceSchedule(page, font, data.schedule1, [384.53, 405.17, 426.89, 448.15], 469.75)
	drawRemittanceSchedule(page, font, data.schedule2, [530.35, 551.23, 572.47, 594.07], 615.31)
	drawRemittanceSchedule(page, font, data.schedule3, [678.58, 699.34, 720.58, 742.06], 763.18)

	drawPlacedText(page, font, data.individualSignatoryName, {
		x: 15.36,
		width: 286.01,
		fieldBottom: 835,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.individualTitle, data.individualTin), {
		x: 15.36,
		width: 286.01,
		fieldBottom: 850,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.nonIndividualSignatoryName, {
		x: 301.37,
		width: 290.81,
		fieldBottom: 835,
		size: 7,
		align: "center",
	})
	drawPlacedText(page, font, pdfSignatoryDetails(data.nonIndividualTitle, data.nonIndividualTin), {
		x: 301.37,
		width: 290.81,
		fieldBottom: 850,
		size: 5.5,
		align: "center",
	})
	drawPlacedText(page, font, data.taxAgentAccreditationNo, {
		x: 129.5,
		width: 143.19,
		fieldBottom: 895.8,
		size: 6,
	})
	drawPlacedText(page, font, dateText(data.accreditationDateOfIssue), {
		x: 344.47,
		width: 86.04,
		fieldBottom: 895.8,
		size: 6,
		align: "center",
	})
	drawPlacedText(page, font, dateText(data.accreditationDateOfExpiry), {
		x: 502.06,
		width: 90.12,
		fieldBottom: 895.8,
		size: 6,
		align: "center",
	})
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1604FFormData) {
	drawCharactersInCells(page, font, pdfTinDigits(data.tin), equalCells(21, 225.65, 14), 121.1)
	drawPdfCharacterRows(
		page,
		font,
		data.agentKind === "individual" ? (data.agentLastName ?? "") : data.withholdingAgentName,
		[{ left: 225.65, right: 597.84, columns: 26, fieldBottom: 121.1 }],
		{ size: 6.5, overflow: "fit" }
	)

	if (data.afVersion === 1) {
		for (const [schedule, bottom] of [
			[4, 199.1],
			[5, 300.41],
			[6, 402.65],
		] as const) {
			if (data[`schedule${schedule}`].length)
				drawPlacedText(page, font, `SEE ATTACHED SCHEDULE ${schedule} - COMPLETE PAYEE DETAIL`, {
					x: 21,
					width: 576,
					fieldBottom: bottom,
					size: 6,
				})
		}
	}
	for (const [index, row] of (data.afVersion === 1 ? [] : data.schedule4).entries()) {
		const fieldBottom = [199.1, 209.9, 220.82][index]!
		drawPlacedText(page, font, row.sequenceNumber, {
			x: 21,
			width: 28.68,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.tin, {
			x: 49.68,
			width: 61.1,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.name, {
			x: 110.78,
			width: 96.75,
			fieldBottom,
			size: 4.75,
		})
		drawPlacedText(page, font, row.address, {
			x: 207.53,
			width: 100.8,
			fieldBottom,
			size: 4.75,
		})
		drawPlacedText(page, font, row.status, {
			x: 308.33,
			width: 57.5,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.atc, {
			x: 365.83,
			width: 28.56,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.natureOfIncome, {
			x: 394.39,
			width: 71.91,
			fieldBottom,
			size: 4.75,
		})
		drawAmount(page, font, row.amountOfIncomePayment, 466.3, 43.56, fieldBottom, 4.75)
		drawPlacedText(page, font, `${row.taxRate}%`, {
			x: 509.86,
			width: 29.04,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawAmount(page, font, calculateFinalTaxWithheld(row), 538.9, 58.94, fieldBottom, 4.75)
	}
	drawAmount(page, font, calculateSchedule4Total(data), 538.9, 58.94, 231.74, 5.5)

	for (const [index, row] of (data.afVersion === 1 ? [] : data.schedule5).entries()) {
		const fieldBottom = [300.41, 311.21, 322.13][index]!
		drawPlacedText(page, font, row.sequenceNumber, {
			x: 21,
			width: 28.68,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.tin, {
			x: 49.68,
			width: 61.1,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.name, {
			x: 110.78,
			width: 96.75,
			fieldBottom,
			size: 4.75,
		})
		drawPlacedText(page, font, row.atc, {
			x: 207.53,
			width: 28.8,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.natureOfFringeBenefit, {
			x: 236.33,
			width: 86.28,
			fieldBottom,
			size: 4.75,
		})
		drawAmount(page, font, row.amountOfFringeBenefit, 322.61, 86.18, fieldBottom, 4.75)
		drawAmount(page, font, row.grossedUpMonetaryValue, 408.79, 86.55, fieldBottom, 4.75)
		drawPlacedText(page, font, `${row.taxRate}% / ${amountText(calculateFringeTaxWithheld(row))}`, {
			x: 495.34,
			width: 102.5,
			fieldBottom,
			size: 4.75,
			align: "right",
		})
	}
	drawAmount(page, font, calculateSchedule5Total(data), 495.34, 102.5, 333.05, 5.5)

	for (const [index, row] of (data.afVersion === 1 ? [] : data.schedule6).entries()) {
		const fieldBottom = [402.65, 413.57, 424.37][index]!
		drawPlacedText(page, font, row.sequenceNumber, {
			x: 21,
			width: 32.28,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.tin, {
			x: 53.28,
			width: 57.5,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.name, {
			x: 110.78,
			width: 114.87,
			fieldBottom,
			size: 4.75,
		})
		drawPlacedText(page, font, row.address, {
			x: 225.65,
			width: 114.74,
			fieldBottom,
			size: 4.75,
		})
		drawPlacedText(page, font, row.status, {
			x: 340.39,
			width: 57.36,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.atc, {
			x: 397.75,
			width: 45,
			fieldBottom,
			size: 4.75,
			align: "center",
		})
		drawPlacedText(page, font, row.natureOfIncome, {
			x: 442.75,
			width: 55.35,
			fieldBottom,
			size: 4.75,
		})
		drawAmount(page, font, row.amountOfIncomePayment, 498.1, 99.74, fieldBottom, 4.75)
	}
	drawAmount(page, font, calculateSchedule6Total(data), 498.1, 99.74, 435.29, 5.5)
}

export async function buildFilledBir1604F(
	data: Bir1604FFormData,
	cachedTemplateBytes?: ArrayBuffer | Uint8Array
) {
	assertValidBirAmounts(data, false)
	assertPdfScheduleFits(data.schedule1.length, 4)
	assertPdfScheduleFits(data.schedule2.length, 4)
	assertPdfScheduleFits(data.schedule3.length, 4)
	if (data.afVersion !== 1) {
		assertPdfScheduleFits(data.schedule4.length, 3)
		assertPdfScheduleFits(data.schedule5.length, 3)
		assertPdfScheduleFits(data.schedule6.length, 3)
	} else if (String(afAttachmentSheets(data)) !== data.sheetsAttached) {
		throw new Error("Refresh the annual draft to reconcile its attachment count.")
	}

	const templateBytes = cachedTemplateBytes ?? (await loadBir1604FTemplate())
	const pdf = await readBir1604FTemplate(templateBytes)
	const [pageOne, pageTwo] = pdf.getPages()
	if (!pageOne || !pageTwo) throw new Error("The BIR Form 1604-F template must have two pages.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	drawPageOne(pageOne, font, data)
	drawPageTwo(pageTwo, font, data)
	if (data.afVersion === 1) drawAnnualAttachments(pdf, font, data)
	return pdf.save()
}

function drawAnnualAttachments(pdf: PDFDocument, font: PDFFont, data: Bir1604FFormData) {
	function heading(title: string) {
		const page = pdf.addPage([612, 936])
		page.drawText(title, { x: 36, y: 895, font, size: 13 })
		page.drawText(`BIR 1604-F | ${data.year} | TIN ${data.tin}`, { x: 36, y: 874, font, size: 9 })
		page.drawText("Review attachment. Electronic alphalist validation/submission is separate.", {
			x: 36,
			y: 856,
			font,
			size: 8,
		})
		page.drawText(`Page ${pdf.getPageCount()}`, { x: 36, y: 25, font, size: 8 })
		return page
	}
	function paragraph(page: PDFPage, value: string, y: number) {
		const text = sanitizePdfText(value)
		let line = ""
		const flush = () => {
			if (!line) return
			page.drawText(line, { x: 36, y, font, size: 9 })
			y -= 12
			line = ""
		}
		for (const word of text.split(/\s+/)) {
			const candidate = line ? `${line} ${word}` : word
			if (font.widthOfTextAtSize(candidate, 9) <= 538) {
				line = candidate
				continue
			}
			flush()
			// Character count is not a width limit: wide unbroken references must wrap too.
			for (const character of word) {
				if (font.widthOfTextAtSize(line + character, 9) > 538) flush()
				line += character
			}
		}
		flush()
		return y
	}
	for (const schedule of [4, 5, 6] as const) {
		const rows = data[`schedule${schedule}`]
		for (let index = 0; index < rows.length; index += 2) {
			const page = heading(`Schedule ${schedule} - complete payee detail`)
			for (const [offset, row] of rows.slice(index, index + 2).entries()) {
				let y = 820 - offset * 375
				const fringe = row as (typeof data.schedule5)[number]
				const regular = row as (typeof data.schedule4)[number]
				const details = [
					`${row.sequenceNumber}. ${row.name}`,
					`TIN: ${row.tin} | ATC: ${row.atc}`,
					...(schedule === 5 ? [] : [`Status: ${regular.status} | Address: ${regular.address}`]),
					`Income / benefit: ${schedule === 5 ? fringe.natureOfFringeBenefit : regular.natureOfIncome}`,
					...(schedule === 5
						? [
								`Benefit value: ${fringe.amountOfFringeBenefit}`,
								`Grossed-up base: ${fringe.grossedUpMonetaryValue}`,
							]
						: [`Income base: ${regular.amountOfIncomePayment}`]),
					...(schedule === 6
						? []
						: [
								`Rate: ${regular.taxRate}% | Actual tax withheld: ${regular.actualTaxWithheld ?? ""}`,
							]),
				]
				for (const line of details) y = paragraph(page, line, y)
				if (y < 820 - offset * 375 - 350)
					throw new Error("Payee detail exceeds its attachment area. Review overly long values.")
			}
		}
	}
	const payments = data.afPayments ?? []
	for (let i = 0; i < payments.length; i += 6) {
		const page = heading("Remittance detail - all payment references")
		for (const [offset, row] of payments.slice(i, i + 6).entries()) {
			let y = 820 - offset * 125
			for (const text of [
				`${row.stream} Q${row.quarter} | Paid ${row.date}`,
				`Reference: ${row.reference}`,
				`Basic tax: ${row.basic} | Penalties: ${row.penalties}`,
				`Source journal line: ${row.journalLineId}`,
			])
				y = paragraph(page, text, y)
			if (y < 820 - offset * 125 - 115)
				throw new Error("Payment reference is too long for the remittance attachment.")
		}
	}
}

export function pdfBlobFromBytes(bytes: Uint8Array) {
	return new Blob([Uint8Array.from(bytes)], { type: "application/pdf" })
}

export function pdfDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (const byte of bytes) binary += String.fromCharCode(byte)
	return `data:application/pdf;base64,${btoa(binary)}`
}
