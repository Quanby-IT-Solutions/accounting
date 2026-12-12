import { resolve } from "node:path"
import PDFDocument from "pdfkit"

import { PRODUCT_NAME } from "@repo/contracts/product-identity"

export type CreditMemoPdfDocument = {
	documentNo: string
	documentType: string
	originalDocumentNo: string
	issuedAt: Date | string
	originalSnapshot: unknown
	adjustmentSnapshot: unknown
	printCount?: number
}

const margin = 42
const ink = "#152235"
const quanbyBlue = "#204888"
const quanbyRed = "#D72F35"
const muted = "#48576A"
const border = "#CCD4DF"
const tint = "#EFF3F8"
const assetDirectory = resolve(__dirname, "../../../assets")
const brandMark = resolve(assetDirectory, "quanby-e-invoicing-mark.png")
const inputTaxNotice = "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX."
const manilaDateTime = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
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

/** Render the captured adjustment and original invoice facts into the credit memo layout. */
export async function renderCreditMemoPdf(document: CreditMemoPdfDocument): Promise<Buffer> {
	const original = record(document.originalSnapshot)
	const adjustment = record(document.adjustmentSnapshot)
	const seller = record(original.seller)
	const customer = record(original.customer)
	const tax = record(adjustment.taxBreakdown)
	const amountOnly = adjustment.memoKind === "price_reduction"
	const lines: unknown[] = Array.isArray(adjustment.creditedLines) ? adjustment.creditedLines : []

	const pdf = new PDFDocument({
		size: "A4",
		margin,
		info: { Title: `Credit Memo ${document.documentNo}`, Creator: PRODUCT_NAME },
	})
	const width = pdf.page.width - 2 * margin
	const pageBottom = pdf.page.height - margin
	const bytes: Buffer[] = []
	pdf.registerFont("Regular", resolve(assetDirectory, "fonts/LiberationSans-Regular.ttf"))
	pdf.registerFont("Bold", resolve(assetDirectory, "fonts/LiberationSans-Bold.ttf"))
	const output = new Promise<Buffer>((resolve, reject) => {
		pdf.on("data", chunk => bytes.push(Buffer.from(chunk)))
		pdf.on("end", () => resolve(Buffer.concat(bytes)))
		pdf.on("error", reject)
	})

	const write = (value: string, { size = 10, bold = false, color = ink } = {}) => {
		pdf
			.font(bold ? "Bold" : "Regular")
			.fontSize(size)
			.fillColor(color)
		pdf.text(value, margin, pdf.y, { width })
	}
	const rule = () => {
		pdf.rect(margin, pdf.y, width, 0.7).fill(border)
		pdf.y += 10
	}
	const ensureRoom = (height: number) => {
		if (pdf.y + height > pageBottom) pdf.addPage()
	}
	const section = (label: string) => {
		ensureRoom(44)
		write(label, { size: 9, bold: true, color: muted })
		pdf.y += 4
	}
	const writeIfCaptured = (value: unknown, prefix = "") => {
		const captured = capturedText(value)
		if (captured) write(prefix + captured)
	}
	const originalReference = `Reference Invoice No. ${document.originalDocumentNo}`

	function heading(continued: boolean) {
		const ruleTop = pdf.y
		pdf.rect(margin, ruleTop, width, 3).fill(quanbyBlue)
		pdf.rect(margin + width - 38, ruleTop, 38, 3).fill(quanbyRed)
		pdf.y += 12
		const brandTop = pdf.y
		const markSize = continued ? 20 : 30
		pdf.image(brandMark, margin, brandTop, { width: markSize, height: markSize })
		pdf
			.font("Bold")
			.fontSize(continued ? 9 : 12)
			.fillColor(quanbyBlue)
		pdf.text(PRODUCT_NAME, margin + markSize + 8, brandTop + (continued ? 5 : 8), {
			width: width - markSize - 8,
		})
		pdf.y = brandTop + markSize + 8
		write(continued ? "CREDIT MEMO - CONTINUED" : "CREDIT MEMO", {
			size: continued ? 14 : 27,
			bold: true,
		})
		write(`Credit Memo No. ${document.documentNo}`, { size: 12, bold: true })
		if (continued) write(originalReference)
		pdf.y += 8
		const noticeTop = pdf.y
		pdf.rect(margin, noticeTop, width, 24).fill(tint)
		pdf.font("Bold").fontSize(9.5).fillColor(ink)
		pdf.text(inputTaxNotice, margin + 8, noticeTop + 6, { width: width - 16 })
		pdf.y = noticeTop + 30
	}

	pdf.on("pageAdded", () => heading(true))
	heading(false)
	const issued = new Date(document.issuedAt)
	const issuedDate = Number.isFinite(issued.getTime())
		? `${manilaDateTime.format(issued)} (Philippine time)`
		: "Not recorded"
	write(`Date issued: ${issuedDate}`, { color: muted })
	pdf.y += 12
	rule()

	section("SELLER")
	const registeredName = capturedText(seller.registeredName)
	const tradeName = capturedText(seller.tradeName)
	const sellerName = registeredName ?? tradeName
	if (sellerName) write(sellerName, { bold: true, size: 12 })
	if (registeredName && tradeName && registeredName !== tradeName) write(tradeName)
	writeIfCaptured(seller.tin, "TIN: ")
	writeIfCaptured(seller.address)
	if (!registeredName && !tradeName && !seller.tin && !seller.address) {
		write("Seller identity was not captured in this legacy document.", { color: muted })
	}
	pdf.y += 12

	section("CUSTOMER")
	write(capturedText(customer.name) ?? "Not recorded", { bold: true })
	writeIfCaptured(customer.tin, "TIN: ")
	writeIfCaptured(customer.address)
	pdf.y += 12

	section("ORIGINAL INVOICE")
	write(originalReference, { bold: true })
	const invoiceDate = capturedText(original.transactionDate)
	write(`Invoice date: ${invoiceDate?.slice(0, 10) ?? "Not recorded"}`)
	writeIfCaptured(original.sourceReference, "Original source reference: ")
	writeIfCaptured(original.transactionNo, "Original transaction reference: ")
	pdf.y += 12

	section("ADJUSTMENT")
	const memoKind = amountOnly
		? "Amount reduction — no goods returned"
		: adjustment.memoKind === "quantity_return"
			? "Quantity return"
			: "Recorded invoice credit"
	write(memoKind, { bold: true })
	write(`Reason: ${capturedText(adjustment.reason) ?? "Not recorded"}`)
	pdf.y += 10

	const columnWidths = [width - 328, 72, 86, 78, 92]
	const headers = [
		"Description",
		"Qty. returned",
		"Original unit price",
		"VAT credited",
		"Amount credited",
	]
	const cellOptions = (index: number) => ({
		width: columnWidths[index]! - 16,
		align: index === 0 ? ("left" as const) : ("right" as const),
	})
	const tableRow = (values: string[], height: number, header = false) => {
		const y = pdf.y
		pdf.rect(margin, y, width, height).fill(header ? quanbyBlue : "#FFFFFF")
		pdf.font(header ? "Bold" : "Regular").fontSize(header ? 8 : 9)
		pdf.fillColor(header ? "#FFFFFF" : ink)
		let x = margin
		values.forEach((value, index) => {
			pdf.text(value, x + 8, y + 7, cellOptions(index))
			x += columnWidths[index]!
		})
		pdf.rect(margin, y + height - 0.5, width, 0.5).fill(border)
		pdf.y = y + height
	}
	const tableHeaderHeight = 24
	let needsTableHeader = true
	for (const entry of lines) {
		const line = record(entry)
		const lineNo = capturedText(line.lineNo)
		const description = capturedText(line.description) ?? "Description not recorded"
		const quantity = capturedText(line.quantity)
		const unit = capturedText(line.unit)
		const values = [
			lineNo ? `${lineNo}. ${description}` : description,
			amountOnly ? "0" : [quantity ?? "Not recorded", unit].filter(Boolean).join(" "),
			currency(line.unitPrice),
			currency(line.outputVatAmount),
			currency(line.netAmount),
		]
		const measureRow = () => {
			pdf.font("Regular").fontSize(9)
			return (
				Math.ceil(
					Math.max(...values.map((value, i) => pdf.heightOfString(value, cellOptions(i))))
				) + 14
			)
		}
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
	if (!lines.length) {
		write("Credited line allocation was not captured in this legacy document.", { color: muted })
	}
	pdf.y += 16

	const summary = [
		...(capturedText(tax.vatable) !== undefined
			? [["VATable amount credited", currency(tax.vatable)]]
			: []),
		...(capturedText(tax.exempt) !== undefined
			? [["VAT-exempt amount credited", currency(tax.exempt)]]
			: []),
		...(capturedText(tax.zeroRated) !== undefined
			? [["Zero-rated amount credited", currency(tax.zeroRated)]]
			: []),
		["VAT credited", currency(adjustment.vatReversal ?? tax.vat)],
		["TOTAL CREDIT", currency(adjustment.adjustmentAmount)],
		["Resulting invoice balance", currency(adjustment.resultingBalance)],
	]
	const notes = capturedText(adjustment.notes)
	const identity = capturedText(adjustment.softwareIdentity)
	// Keep the footer with the totals when no optional notes follow the table.
	const footerHeight = identity && !notes ? 32 : 0
	ensureRoom(30 + summary.length * 23 + footerHeight)
	section("CREDIT SUMMARY")
	for (const [label, amount] of summary) {
		const y = pdf.y
		const isTotal = label === "TOTAL CREDIT"
		pdf.rect(margin, y, width, 22).fill(isTotal ? quanbyBlue : tint)
		pdf
			.font(isTotal ? "Bold" : "Regular")
			.fontSize(10)
			.fillColor(isTotal ? "#FFFFFF" : ink)
		pdf.text(label!, margin + 8, y + 6, { width: width - 165 })
		pdf.text(amount!, margin + width - 148, y + 6, { width: 140, align: "right" })
		pdf.y = y + 23
	}
	pdf.y += 12
	if (notes) write(`Notes: ${notes}`)
	if (identity) {
		ensureRoom(25)
		pdf.y += 5
		write(`Generated by ${identity}`, { size: 9, color: muted })
	}
	pdf.end()
	return output
}
