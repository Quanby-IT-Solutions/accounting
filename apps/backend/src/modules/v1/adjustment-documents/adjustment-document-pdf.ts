import { resolve } from "node:path"
import PDFDocument from "pdfkit"

import { PRODUCT_NAME } from "@repo/contracts/product-identity"

import { loadCreditMemoLogo } from "./credit-memo-logo"

export type CreditMemoPdfDocument = {
	documentNo: string
	documentType: string
	originalDocumentNo: string
	issuedAt: Date | string
	originalSnapshot: unknown
	adjustmentSnapshot: unknown
	printCount?: number
	/** Both only locate the company's logo. The caller has already authorized the document. */
	companyId?: string | null
	originalSalesInvoiceId?: number | null
}

// The invoice form is drawn at 536 CSS pixels over A4's 190 mm printable width,
// so its stylesheet sizes (RECEIPT_DOCUMENT_CSS) carry over here as points.
const margin = 28
const gutter = 20
const footerBand = 22
const ink = "#000000"
const headerGrey = "#E5E5E5"
const muted = "#48576A"
const assetDirectory = resolve(__dirname, "../../../assets")
const inputTaxNotice = "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX."
const manilaDate = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	month: "2-digit",
	day: "2-digit",
	year: "numeric",
	hour: "numeric",
	minute: "2-digit",
})

function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {}
}

function capturedText(value: unknown) {
	if (typeof value === "string") return value.trim() || undefined
	if (typeof value === "number") return String(value)
}

function currency(value: unknown) {
	const captured = capturedText(value)
	if (captured === undefined || !Number.isFinite(Number(captured))) return "Not recorded"
	return `PHP ${Number(captured).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

/** "2026-11-01..." as the invoice prints its dates. A calendar date is never moved by a time zone. */
function calendarDate(value: unknown) {
	const captured = capturedText(value)
	const parts = captured?.match(/^(\d{4})-(\d{2})-(\d{2})/)
	return parts ? `${parts[2]}/${parts[3]}/${parts[1]}` : (captured ?? "Not recorded")
}

/** Render the captured adjustment and original invoice facts in the invoice form's layout. */
export async function renderCreditMemoPdf(document: CreditMemoPdfDocument): Promise<Buffer> {
	const original = record(document.originalSnapshot)
	const adjustment = record(document.adjustmentSnapshot)
	const seller = record(original.seller)
	const customer = record(original.customer)
	const tax = record(adjustment.taxBreakdown)
	const amountOnly = adjustment.memoKind === "price_reduction"
	const lines: unknown[] = Array.isArray(adjustment.creditedLines) ? adjustment.creditedLines : []
	const identity = capturedText(adjustment.softwareIdentity)
	const logo = await loadCreditMemoLogo(document)

	const pdf = new PDFDocument({
		size: "A4",
		margins: { top: margin, left: margin, right: margin, bottom: margin + footerBand + 10 },
		info: { Title: `Credit Memo ${document.documentNo}`, Creator: PRODUCT_NAME },
	})
	const formWidth = pdf.page.width - 2 * margin
	const formBottom = pdf.page.height - margin - footerBand
	const left = margin + gutter
	const width = formWidth - 2 * gutter
	const pageBottom = formBottom - 10
	const bytes: Buffer[] = []
	pdf.registerFont("Regular", resolve(assetDirectory, "fonts/LiberationSans-Regular.ttf"))
	pdf.registerFont("Bold", resolve(assetDirectory, "fonts/LiberationSans-Bold.ttf"))
	const output = new Promise<Buffer>((resolve, reject) => {
		pdf.on("data", chunk => bytes.push(Buffer.from(chunk)))
		pdf.on("end", () => resolve(Buffer.concat(bytes)))
		pdf.on("error", reject)
	})

	type Face = { size?: number; font?: "Regular" | "Bold" | "Times-Roman"; color?: string }
	let face: Required<Face> = { size: 10, font: "Regular", color: ink }
	const use = ({ size = 10, font = "Regular", color = ink }: Face = {}) => {
		face = { size, font, color }
		pdf.font(font).fontSize(size).fillColor(color)
	}
	type Align = "left" | "right" | "center"
	const put = (value: string, x: number, y: number, w: number, style?: Face, align?: Align) => {
		use(style)
		pdf.text(value, x, y, { width: w, align: align ?? "left" })
		return pdf.y
	}
	const heightOf = (value: string, w: number, style?: Face) => {
		use(style)
		return pdf.heightOfString(value, { width: w })
	}
	/** Keeps a number or amount on one line by stepping its size down, never below 7 points. */
	const oneLine = (value: string, w: number, style: Face = {}): Face => {
		let size = style.size ?? 10
		const wraps = () =>
			heightOf(value, w, { ...style, size }) > heightOf("0", w, { ...style, size }) * 1.5
		while (size > 7 && wraps()) size -= 0.5
		return { ...style, size }
	}
	const write = (value: string, style?: Face) => put(value, left, pdf.y, width, style)
	const line = (x: number, y: number, w: number, h: number) => pdf.rect(x, y, w, h).fill(ink)
	const box = (x: number, y: number, w: number, h: number) => {
		line(x, y, w, 0.75)
		line(x, y + h - 0.75, w, 0.75)
		line(x, y, 0.75, h)
		line(x + w - 0.75, y, 0.75, h)
	}
	const ensureRoom = (height: number) => {
		if (pdf.y + height > pageBottom) pdf.addPage()
	}
	const originalReference = `Reference Invoice No. ${document.originalDocumentNo}`

	const registeredName = capturedText(seller.registeredName)
	const tradeName = capturedText(seller.tradeName)
	const sellerTin = capturedText(seller.tin)
	const sellerAddress = capturedText(seller.address)
	const titleWidth = 190
	const titleX = left + width - titleWidth

	/** The page frame, accent bar and software line every page of the form carries. */
	function frame() {
		box(margin, margin, formWidth, formBottom - margin)
		line(margin, margin, formWidth, 12)
		if (identity) {
			use({ size: 9, color: muted })
			pdf.text(`Generated by ${identity}`, margin, formBottom + 8, { lineBreak: false })
		}
	}

	function sellerBlock(top: number) {
		const logoSpace = logo ? 52 : 0
		if (logo) {
			try {
				pdf.image(logo, left, top, { fit: [42, 42], align: "center", valign: "center" })
			} catch {
				// An unreadable logo never withholds the document.
			}
		}
		const x = left + logoSpace
		const w = width - titleWidth - 14 - logoSpace
		let y = top
		const brand = tradeName ?? registeredName
		if (brand) y = put(brand, x, y, w, { size: 15 }) + 2
		if (registeredName)
			y = put(registeredName.toUpperCase(), x, y, w, { size: 9, font: "Bold" }) + 1
		if (sellerTin) y = put(`TIN: ${sellerTin}`, x, y, w, { size: 8 }) + 1
		if (sellerAddress) y = put(sellerAddress.toUpperCase(), x, y, w, { size: 8 })
		if (!brand && !sellerTin && !sellerAddress)
			y = put("Seller identity was not captured in this legacy document.", x, y, w, {
				size: 8,
				color: muted,
			})
		return Math.max(y, logo ? top + 42 : y)
	}

	function firstHeading() {
		frame()
		const top = margin + 32
		const sellerBottom = sellerBlock(top)
		put("CREDIT", titleX, top + 4, titleWidth, { size: 14 }, "right")
		put("MEMO", titleX, top + 18, titleWidth, { size: 28, font: "Bold" }, "right")
		const number = `Credit Memo No. ${document.documentNo}`
		const numberStyle = oneLine(number, titleWidth, { size: 14, font: "Times-Roman" })
		const numberBottom = put(number, titleX, top + 70, titleWidth, numberStyle, "right")
		pdf.y = Math.max(sellerBottom, numberBottom) + 12
	}

	function continuedHeading() {
		// A page added by flowing text resumes in the style that text had.
		const resume = face
		frame()
		const top = margin + 24
		put("CREDIT MEMO - CONTINUED", left, top, width / 2, { size: 12, font: "Bold" })
		put(
			`Credit Memo No. ${document.documentNo}`,
			left + width / 2,
			top,
			width / 2,
			{ size: 12, font: "Times-Roman" },
			"right"
		)
		put(originalReference, left, top + 18, width, { size: 9 })
		put(inputTaxNotice, left, top + 31, width, { size: 9, font: "Bold" })
		use(resume)
		pdf.y = top + 52
	}

	pdf.on("pageAdded", continuedHeading)
	firstHeading()

	// What was adjusted, beside the issue date: the invoice's sale type row.
	const rowTop = pdf.y
	const dateWidth = 190
	const checks: Array<[string, boolean]> = [
		["Quantity return", adjustment.memoKind === "quantity_return"],
		["Amount reduction — no goods returned", amountOnly],
	]
	if (!checks.some(([, checked]) => checked)) checks.push(["Recorded invoice credit", true])
	const rowHeight = Math.max(29, checks.length * 13 + 3)
	checks.forEach(([label, checked], index) => {
		const y = rowTop + rowHeight - (checks.length - index) * 13 - 1
		box(left + 20, y, 9, 9)
		if (checked) put("x", left + 22, y - 1.6, 8, { size: 9 })
		put(label, left + 33, y, width - dateWidth - 40, { size: 9 })
	})
	box(left + width - dateWidth, rowTop, dateWidth, rowHeight)
	line(left + width - dateWidth + 46, rowTop, 0.75, rowHeight)
	const issued = new Date(document.issuedAt)
	const dateY = rowTop + rowHeight / 2 - 5.5
	put("Date:", left + width - dateWidth + 7, dateY, 38)
	put(
		Number.isFinite(issued.getTime()) ? manilaDate.format(issued) : "Not recorded",
		left + width - dateWidth + 53,
		dateY,
		dateWidth - 58
	)
	pdf.y = rowTop + rowHeight

	/** The invoice's bordered SOLD TO block: a ruled heading over label and value rows. */
	const factBox = (label: string, rows: Array<[string, string]>, gap: number) => {
		const valueWidth = width - 158
		const heights = rows.map(([, value]) => heightOf(value, valueWidth) + 6)
		const headingHeight = heightOf(label, width - 12, { size: 11, font: "Bold" }) + 7
		const height = headingHeight + heights.reduce((sum, value) => sum + value, 0) + 8
		// Only an exceptionally long captured value flows across pages, unboxed.
		const boxed = height <= pageBottom - margin - 80
		if (boxed) ensureRoom(height)
		const top = pdf.y
		if (boxed) box(left, top, width, height)
		put(label, left + 6, top + 4, width - 12, { size: 11, font: "Bold" })
		if (boxed) line(left, top + headingHeight, width, 0.75)
		let y = top + headingHeight + 6
		rows.forEach(([name, value], index) => {
			put(name, left + 18, y, 110)
			put(":", left + 128, y, 12)
			const end = put(value, left + 140, y, valueWidth)
			y = boxed ? y + heights[index]! : end + 6
		})
		pdf.y = (boxed ? top + height : y) + gap
	}
	factBox(
		"SOLD TO:",
		[
			[
				"Registered Name",
				capturedText(customer.name) ?? (customer.name === "" ? "-" : "Not recorded"),
			],
			["TIN", capturedText(customer.tin) ?? "-"],
			["Business Address", capturedText(customer.address) ?? "-"],
		],
		8
	)
	factBox(
		originalReference,
		[
			["Invoice Date", calendarDate(original.transactionDate)],
			["Reason for Credit", capturedText(adjustment.reason) ?? "Not recorded"],
		],
		4
	)
	const sourceReference = capturedText(original.sourceReference)
	const transactionReference = capturedText(original.transactionNo)
	if (sourceReference) write(`Original source reference: ${sourceReference}`, { size: 8 })
	if (transactionReference)
		write(`Original transaction reference: ${transactionReference}`, { size: 8 })
	pdf.y += 6

	const columnWidths = [width - 310, 72, 78, 76, 84]
	const headers = ["Description", "Qty. returned", "Unit Price", "VAT credited", "Amount credited"]
	const columnAlign: Align[] = ["left", "center", "right", "right", "right"]
	const cellWidth = (index: number) => columnWidths[index]! - 10
	const cellStyle = (value: string, index: number) =>
		index > 1 ? oneLine(value, cellWidth(index)) : {}
	const tableRow = (values: string[], height: number, header = false) => {
		const y = pdf.y
		if (header) pdf.rect(left, y, width, height).fill(headerGrey)
		let x = left
		values.forEach((value, index) => {
			box(x, y, columnWidths[index]! + (index < values.length - 1 ? 0.75 : 0), height + 0.75)
			if (value) {
				const w = cellWidth(index)
				const style = header ? {} : cellStyle(value, index)
				const textY = y + Math.max(3, (height - heightOf(value, w, style)) / 2 + 1)
				put(value, x + 5, textY, w, style, header ? "center" : columnAlign[index])
			}
			x += columnWidths[index]!
		})
		pdf.y = y + height
	}
	const tableHeaderHeight = 24
	let needsTableHeader = true
	for (const entry of lines) {
		const credited = record(entry)
		const lineNo = capturedText(credited.lineNo)
		const description = capturedText(credited.description) ?? "Description not recorded"
		const quantity = capturedText(credited.quantity)
		const unit = capturedText(credited.unit)
		const values = [
			lineNo ? `${lineNo}. ${description}` : description,
			amountOnly ? "0" : [quantity ?? "Not recorded", unit].filter(Boolean).join(" "),
			currency(credited.unitPrice),
			currency(credited.outputVatAmount),
			currency(credited.netAmount),
		]
		const measureRow = () =>
			Math.max(
				24,
				Math.ceil(
					Math.max(...values.map((value, i) => heightOf(value, cellWidth(i), cellStyle(value, i))))
				) + 8
			)
		// Exceptionally long captured labels flow across pages at full width.
		if (measureRow() > pageBottom - margin - 160) {
			write(`Item ${lineNo ?? "description"}: ${description}`)
			values[0] = lineNo ? `Item ${lineNo} (see description above)` : "See description above"
			if (values[1]!.length > 100) {
				write(`Quantity returned: ${values[1]}`)
				values[1] = "See above"
			}
			needsTableHeader = true
		}
		const height = measureRow()
		if (pdf.y + height + (needsTableHeader ? tableHeaderHeight : 0) > pageBottom) {
			pdf.addPage()
			needsTableHeader = true
		}
		if (needsTableHeader) {
			tableRow(headers, tableHeaderHeight, true)
			needsTableHeader = false
		}
		tableRow(values, height)
	}
	if (!lines.length)
		write("Credited line allocation was not captured in this legacy document.", { color: muted })
	const taxRows: Array<[string, string]> = [
		...(capturedText(tax.vatable) !== undefined
			? [["VATable amount credited", currency(tax.vatable)] as [string, string]]
			: []),
		["VAT credited", currency(adjustment.vatReversal ?? tax.vat)],
		...(capturedText(tax.exempt) !== undefined
			? [["VAT-exempt amount credited", currency(tax.exempt)] as [string, string]]
			: []),
		...(capturedText(tax.zeroRated) !== undefined
			? [["Zero-rated amount credited", currency(tax.zeroRated)] as [string, string]]
			: []),
	]
	const totalRows: Array<[string, string]> = [
		["TOTAL CREDIT", currency(adjustment.adjustmentAmount)],
		["Resulting invoice balance", currency(adjustment.resultingBalance)],
	]
	const halfWidth = (width - 16) / 2
	const summaryRow = 21
	const noticeHeight = 46
	const summaryHeight =
		Math.max(taxRows.length * summaryRow, totalRows.length * summaryRow + noticeHeight) + 8
	const notes = capturedText(adjustment.notes)
	// As on the invoice, a short memo's ruled rows fill the form down to its totals.
	const blankRows = lines.length ? Math.max(4 - lines.length, 0) : 0
	if (blankRows) {
		const notesHeight = notes ? heightOf(`Notes: ${notes}`, width, { size: 9 }) : 0
		const free = pageBottom - pdf.y - 14 - summaryHeight - notesHeight
		const height = Math.floor(free / blankRows)
		for (let row = 0; height >= 12 && row < blankRows; row++) tableRow(["", "", "", "", ""], height)
	}
	pdf.y += 14
	ensureRoom(summaryHeight)
	const summaryTop = pdf.y
	const summaryTable = (x: number, rows: Array<[string, string]>, bold: boolean) =>
		rows.forEach(([label, amount], index) => {
			const y = summaryTop + index * summaryRow
			const style: Face = bold && index === 0 ? { font: "Bold" } : { size: 9 }
			box(x, y, halfWidth, summaryRow + 0.75)
			line(x + halfWidth * 0.58, y, 0.75, summaryRow)
			put(label, x + 4, y + 6, halfWidth * 0.58 - 8, style, "right")
			const w = halfWidth * 0.42 - 9
			put(amount, x + halfWidth * 0.58 + 4, y + 6, w, oneLine(amount, w, style), "right")
		})
	summaryTable(left, taxRows, false)
	summaryTable(left + halfWidth + 16, totalRows, true)
	put(
		inputTaxNotice,
		left + halfWidth + 16,
		summaryTop + totalRows.length * summaryRow + 12,
		halfWidth,
		{ size: 11, font: "Bold" },
		"center"
	)
	pdf.y = summaryTop + summaryHeight
	if (notes) {
		ensureRoom(24)
		write(`Notes: ${notes}`, { size: 9 })
	}
	pdf.end()
	return output
}
