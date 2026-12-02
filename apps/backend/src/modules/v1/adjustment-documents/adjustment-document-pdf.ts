import { resolve } from "node:path"
import PDFDocument from "pdfkit"

export type CreditMemoPdfDocument = {
	documentNo: string
	documentType: string
	originalDocumentNo: string
	issuedAt: Date | string
	originalSnapshot: unknown
	adjustmentSnapshot: unknown
	printCount?: number
}
const record = (value: unknown): Record<string, any> =>
	value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {}
const text = (value: unknown) =>
	typeof value === "string" || typeof value === "number" ? String(value) : "Not recorded"
const currency = (value: unknown) => {
	const number = Number(value)
	return Number.isFinite(number)
		? `PHP ${number.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
		: "Not recorded"
}

/** Render immutable captured facts only; this function never reads today's company or catalog. */
export async function renderCreditMemoPdf(document: CreditMemoPdfDocument): Promise<Buffer> {
	const original = record(document.originalSnapshot),
		adjustment = record(document.adjustmentSnapshot)
	const seller = record(original.seller),
		customer = record(original.customer)
	const amountOnly = adjustment.memoKind === "price_reduction"
	const lines = Array.isArray(adjustment.creditedLines) ? adjustment.creditedLines : []
	const pdf = new PDFDocument({
		size: "A4",
		margin: 42,
		info: { Title: `Credit Memo ${document.documentNo}` },
	})
	const bytes: Buffer[] = []
	pdf.registerFont(
		"CapturedRegular",
		resolve(__dirname, "../../../assets/fonts/LiberationSans-Regular.ttf")
	)
	pdf.registerFont(
		"CapturedBold",
		resolve(__dirname, "../../../assets/fonts/LiberationSans-Bold.ttf")
	)
	const output = new Promise<Buffer>((resolve, reject) => {
		pdf.on("data", chunk => bytes.push(Buffer.from(chunk)))
		pdf.on("end", () => resolve(Buffer.concat(bytes)))
		pdf.on("error", reject)
	})
	const write = (value: unknown, bold = false, size = 10) => {
		pdf
			.font(bold ? "CapturedBold" : "CapturedRegular")
			.fontSize(size)
			.text(text(value))
	}
	const ensureRoom = (height: number) => {
		if (pdf.y + height > pdf.page.height - pdf.page.margins.bottom) pdf.addPage()
	}
	pdf.on("pageAdded", () => {
		write(`Credit Memo ${document.documentNo} - continued`, true, 10)
		write(`Reference Invoice No. ${document.originalDocumentNo}`, false, 9)
		pdf.moveDown()
	})
	write("CREDIT MEMO", true, 20)
	write(document.documentNo, true, 15)
	write(
		amountOnly
			? "Amount reduction — no goods returned"
			: adjustment.memoKind === "quantity_return"
				? "Quantity return"
				: "Recorded invoice credit"
	)
	pdf.moveDown()
	if (seller.registeredName || seller.tradeName || seller.tin || seller.address) {
		write(seller.registeredName || seller.tradeName, true, 12)
		if (seller.tin) write(`TIN: ${text(seller.tin)}`)
		if (seller.address) write(seller.address)
	} else write("Seller identity was not captured in this legacy document.")
	pdf.moveDown()
	write(`Reference Invoice No. ${document.originalDocumentNo}`, true, 13)
	write(`Invoice date: ${text(original.transactionDate).slice(0, 10)}`)
	if (original.sourceReference)
		write(`Original source reference: ${text(original.sourceReference)}`)
	if (original.transactionNo)
		write(`Original transaction reference: ${text(original.transactionNo)}`)
	write(`Customer: ${text(customer.name)}`)
	if (customer.tin) write(`Customer TIN: ${text(customer.tin)}`)
	const issued = new Date(document.issuedAt)
	write(
		`Credit issued: ${Number.isFinite(issued.getTime()) ? new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }).format(issued) : "Not recorded"} Philippine time`
	)
	write(`Reason: ${text(adjustment.reason)}`)
	pdf.moveDown()
	for (const line of lines) {
		const captured = record(line)
		pdf.font("CapturedBold").fontSize(10)
		ensureRoom(
			Math.min(
				pdf.heightOfString(`Line ${text(captured.lineNo)}: ${text(captured.description)}`) + 65,
				250
			)
		)
		write(`Line ${text(captured.lineNo)}: ${text(captured.description)}`, true)
		write(
			`Returned quantity: ${amountOnly ? "0 (amount reduction only)" : text(captured.quantity)} ${amountOnly ? "" : text(captured.unit)}`
		)
		write(`Original unit price: ${currency(captured.unitPrice)}`)
		write(
			`Amount credited: ${currency(captured.netAmount)}   VAT credited: ${currency(captured.outputVatAmount)}`
		)
		pdf.moveDown(0.5)
	}
	if (!lines.length) write("Credited line allocation was not captured in this legacy document.")
	pdf.moveDown()
	ensureRoom(110)
	write(`Total credit: ${currency(adjustment.adjustmentAmount)}`, true, 13)
	write(`VAT credit: ${currency(adjustment.vatReversal)}`)
	write(`Resulting invoice balance: ${currency(adjustment.resultingBalance)}`)
	if (adjustment.notes) write(`Notes: ${text(adjustment.notes)}`)
	write("A credit memo adjusts the invoice. It does not by itself confirm a cash refund.")
	if (typeof adjustment.softwareIdentity === "string" && adjustment.softwareIdentity.trim()) {
		pdf.moveDown()
		write(`Generated by ${adjustment.softwareIdentity}`, false, 9)
	}
	pdf.end()
	return output
}
