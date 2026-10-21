import { parsePaddleOcrResult } from "./paddleocr-extractor"
import type { PaddleOcrLine, PaddleOcrResponse } from "./paddleocr.types"

function line(
	text: string,
	left: number,
	top: number,
	width = 180,
	score = 0.99,
	height = 25
): PaddleOcrLine {
	return {
		text,
		confidence: score,
		box: [
			[left, top],
			[left + width, top],
			[left + width, top + height],
			[left, top + height],
		],
	}
}

function response(lines: PaddleOcrLine[]): PaddleOcrResponse {
	return { schemaVersion: 1, engine: "paddleocr", width: 1500, height: 2000, lines, warnings: [] }
}

function printedInvoice() {
	return response([
		line("SALES INVOICE", 100, 200, 400),
		line("SOLD BY", 100, 380, 120),
		line("Example Supply Co.", 100, 420, 350),
		line("123 Example Street, Sample City 1000, Philippines", 100, 480, 720),
		line("TIN", 100, 540, 50),
		line("000-000-000-001", 166, 530, 270),
		line("BILL TO", 100, 625, 100),
		line("Sample Buyer Ltd.", 100, 665, 300),
		line("456 Test Avenue,", 100, 725, 300),
		line("Demo City 2000, Philippines", 100, 775, 450),
		line("TIN", 100, 845, 50),
		line("000-000-000-002", 166, 835, 270),
		line("INVOICE NUMBER", 910, 625, 240),
		line("INV-TEST-20261021", 910, 665, 380),
		line("INVOICE DATE (YYYY-MM-DD)", 910, 740, 420),
		line("2026-10-21", 910, 775, 220),
		line("PAYMENT TERMS", 910, 845, 240),
		line("30 days", 910, 880, 140),
		line("QTY", 120, 980, 60),
		line("UNIT", 245, 980, 60),
		line("DESCRIPTION", 385, 980, 170),
		line("UNIT PRICE", 940, 980, 150),
		line("AMOUNT", 1240, 980, 140),
		line("2", 128, 1070, 30),
		line("pcs", 245, 1070, 60),
		line("Paper", 385, 1070, 100),
		line("350.00", 970, 1070, 120),
		line("700.00", 1260, 1070, 120),
		line("3", 128, 1180, 30),
		line("pcs", 245, 1180, 60),
		line("Pens", 385, 1180, 100),
		line("100.00", 970, 1180, 120),
		line("300.00", 1260, 1180, 120),
		line("Subtotal (VAT exclusive)", 705, 1360, 340),
		line("1,000.00", 1220, 1360, 160),
		line("VAT (12%)", 705, 1440, 160),
		line("120.00", 1240, 1440, 140),
		line("TOTAL DUE", 705, 1540, 260),
		line("1,120.00", 1200, 1540, 180),
	])
}

describe("PaddleOCR invoice extraction", () => {
	it("reads unsorted layout rows, distinct parties, metadata, complete line items and totals", () => {
		const raw = printedInvoice()
		raw.lines.reverse()
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.fields.invoice_number?.value).toBe("INV-TEST-20261021")
		expect(result.fields.document_date?.value).toBe("2026-10-21")
		expect(result.fields.terms?.value).toBe("30 days")
		expect(result.fields.customer_name?.value).toBe("Sample Buyer Ltd.")
		expect(result.fields.customer_tin?.value).toBe("000-000-000-002")
		expect(result.fields.customer_address?.value).toBe(
			"456 Test Avenue, Demo City 2000, Philippines"
		)
		expect(result.fields.vendor_name?.value).toBe("Example Supply Co.")
		expect(result.fields.vendor_tin?.value).toBe("000-000-000-001")
		expect(result.fields.vendor_address?.value).toBe(
			"123 Example Street, Sample City 1000, Philippines"
		)
		expect(result.fields.subtotal?.value).toBe("1,000.00")
		expect(result.fields.vat_amount?.value).toBe("120.00")
		expect(result.fields.total_amount_due?.value).toBe("1,120.00")
		expect(result.tables).toEqual([
			{
				headers: ["Quantity", "Unit", "Description", "Unit price", "Amount"],
				rows: [
					["2", "pcs", "Paper", "350.00", "700.00"],
					["3", "pcs", "Pens", "100.00", "300.00"],
				],
			},
		])
		expect(result.extractedText.indexOf("SOLD BY")).toBeLessThan(
			result.extractedText.indexOf("BILL TO")
		)
		expect(result.overallConfidence).toBe(99)
		expect(result).not.toHaveProperty("hasHandwriting")
	})

	it("keeps vendor and customer values separate on purchase invoices", () => {
		const result = parsePaddleOcrResult(printedInvoice(), "purchase-invoices")
		expect(result.fields.vendor_name?.value).toBe("Example Supply Co.")
		expect(result.fields.vendor_tin?.value).toBe("000-000-000-001")
		expect(result.fields.customer_tin?.value).toBe("000-000-000-002")
	})

	it("reassembles party fragments from the measured PP-OCRv5 printed-image output", () => {
		// Measured boxes from the local synthetic-image recognition run. Paddle split names and
		// address text into overlapping boxes and gave some right-hand fragments a higher top edge.
		const result = parsePaddleOcrResult(
			response([
				line("SOLD BY", 95, 383, 96, 0.990164, 28),
				line("Example", 97, 420, 176, 0.999422, 52),
				line("Supply Co.", 261, 420, 223, 0.998152, 53),
				line("123Example", 98, 480, 183, 0.996805, 37),
				line("Street,", 267, 484, 104, 0.9803, 32),
				line("Sample City 10o0, Philippines", 356, 480, 397, 0.919331, 39),
				line("BILL TO", 95, 623, 87, 0.987885, 29),
				line("INVOICE NUMBER", 907, 626, 180, 0.985503, 24),
				line("Sample", 95, 662, 141, 0.998261, 47),
				line("Buyer Ltd.", 221, 664, 177, 0.974741, 46),
				line("INV-TEST-20261021", 908, 662, 307, 0.999453, 35),
				line("456 Test Avenue,", 94, 721, 238, 0.98984, 41),
				line("INVOICE DATE (YYYY-MM-DD)", 906, 740, 295, 0.989277, 27),
				line("Demo", 97, 772, 89, 0.999369, 36),
				line("City 2000, Philippines", 176, 771, 288, 0.955724, 38),
				line("2026-10-21", 907, 773, 170, 0.999564, 35),
			]),
			"invoices"
		)
		expect(result.fields.vendor_name?.value).toBe("Example Supply Co.")
		expect(result.fields.customer_name?.value).toBe("Sample Buyer Ltd.")
		expect(result.fields.vendor_address?.value).toBe(
			"123Example Street, Sample City 10o0, Philippines"
		)
		expect(result.fields.customer_address?.value).toBe(
			"456 Test Avenue, Demo City 2000, Philippines"
		)
		expect(result.fields.invoice_number?.value).toBe("INV-TEST-20261021")
		expect(result.fields.document_date?.value).toBe("2026-10-21")
	})

	it("recognizes common printed label punctuation without copying the punctuation into values", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Invoice No.: INV-001", 100, 100, 500),
				line("SOLD BY", 100, 200),
				line("Example Supply Co.", 100, 240, 350),
				line("TIN No.: 000-000-000-001", 100, 300, 450),
			]),
			"purchase-invoices"
		)
		expect(result.fields.invoice_number?.value).toBe("INV-001")
		expect(result.fields.vendor_tin?.value).toBe("000-000-000-001")
		expect(result.fields.customer_tin).toBeUndefined()
	})

	it("treats a printed VAT percentage as a rate label and reads the adjacent amount", () => {
		const result = parsePaddleOcrResult(
			response([line("VAT 12%", 705, 1440, 160), line("120.00", 1240, 1440, 140)]),
			"invoices"
		)
		expect(result.fields.vat_amount?.value).toBe("120.00")
		const inline = parsePaddleOcrResult(
			response([line("VAT 12%: 120.00", 705, 1440, 400)]),
			"invoices"
		)
		expect(inline.fields.vat_amount?.value).toBe("120.00")
	})

	it("never infers an unqualified merchant TIN as a customer TIN", () => {
		const result = parsePaddleOcrResult(
			response([
				line("TIN: 123-456-789-000", 100, 100),
				line("Vendor TIN: 987-654-321-000", 100, 200),
				line("Invoice No: INV-001", 100, 300),
			]),
			"invoices"
		)
		expect(result.fields.customer_tin).toBeUndefined()
		expect(result.fields.vendor_tin?.value).toBe("987-654-321-000")
		expect(result.warnings.join(" ")).toMatch(/could not be assigned confidently/)
	})

	it("does not invent identity or totals from unlabelled text", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Some Company Inc.", 100, 100),
				line("123-456-789-000", 100, 150),
				line("1,120.00", 100, 200),
			]),
			"invoices"
		)
		expect(result.fields).toEqual({})
		expect(result.warnings.join(" ")).toMatch(/No structured fields/)
	})

	it("does not borrow another label's value when a stacked field is empty", () => {
		const result = parsePaddleOcrResult(
			response([
				line("VAT (12%)", 100, 100, 160),
				line("TOTAL DUE", 100, 130, 200),
				line("1,120.00", 100, 165, 180),
			]),
			"invoices"
		)
		expect(result.fields.vat_amount).toBeUndefined()
		expect(result.fields.total_amount_due?.value).toBe("1,120.00")
	})

	it("preserves uncertain handwriting text without replacing letters with invented digits", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Invoice No: INV-O01", 100, 100),
				line("Total Due: 1,I2O.OO", 100, 200, 400, 0.54),
			]),
			"invoices"
		)
		expect(result.fields.total_amount_due).toEqual({
			value: "1,I2O.OO",
			confidence: 54,
			source: "text",
		})
		expect(result.warnings.join(" ")).toMatch(/low-confidence fields: total amount due/)
		expect(result.warnings.join(" ")).toMatch(/Handwriting recognition may be incomplete/)
	})

	it("leaves conflicting equally specific invoice values for manual review", () => {
		const result = parsePaddleOcrResult(
			response([line("Invoice Number: A-001", 100, 100), line("Invoice Number: B-002", 100, 200)]),
			"invoices"
		)
		expect(result.fields.invoice_number).toBeUndefined()
		expect(result.warnings.join(" ")).toMatch(/Multiple values were found for invoice number/)
	})

	it("keeps amount due distinct from total amount due and does not treat VAT-exempt sales as VAT", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Amount Due: 1000.00", 100, 100),
				line("Total Amount Due: 1120.00", 100, 200),
				line("VAT-exempt sales: 500.00", 100, 300),
				line("Less Withholding Tax: 100.00", 100, 400),
			]),
			"invoices"
		)
		expect(result.fields.amount_due?.value).toBe("1000.00")
		expect(result.fields.total_amount_due?.value).toBe("1120.00")
		expect(result.fields.total_amount).toBeUndefined()
		expect(result.fields.vat_exempt_sales?.value).toBe("500.00")
		expect(result.fields.withholding_tax?.value).toBe("100.00")
		expect(result.fields.vat_amount).toBeUndefined()
	})

	it("stops inline values before the next explicit metadata label", () => {
		const result = parsePaddleOcrResult(
			response([line("Invoice No: INV-001 Date: 2026-10-21", 100, 100, 600)]),
			"invoices"
		)
		expect(result.fields.invoice_number?.value).toBe("INV-001")
		// The date remains available in extracted text if both labels were merged into one OCR box.
		expect(result.extractedText).toContain("2026-10-21")
	})

	it("retains incomplete line-item cells in their columns rather than shifting neighboring values", () => {
		const raw = printedInvoice()
		raw.lines = raw.lines.filter(item => item.text !== "2")
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows[0]).toEqual(["", "pcs", "Paper", "350.00", "700.00"])
	})

	it("warns on an individual low-confidence line item even when metadata confidence is high", () => {
		const raw = printedInvoice()
		raw.lines.find(item => item.text === "350.00")!.confidence = 0.31
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.overallConfidence).toBe(99)
		expect(result.warnings.join(" ")).toMatch(/line-item text has low recognition confidence/)
	})

	it("retains the first data row in unlabelled tables without inventing header meanings", () => {
		const raw = response([
			line("Paper", 100, 100),
			line("2", 400, 100, 30),
			line("700.00", 600, 100, 120),
			line("Pens", 100, 160),
			line("3", 400, 160, 30),
			line("300.00", 600, 160, 120),
		])
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables).toEqual([
			{
				headers: ["Column 1", "Column 2", "Column 3"],
				rows: [
					["Paper", "2", "700.00"],
					["Pens", "3", "300.00"],
				],
			},
		])
		expect(result.fields).toEqual({})
		expect(result.warnings.join(" ")).toMatch(/unlabelled table/)
	})

	it("does not turn a merchant TIN on a receipt into the customer's TIN", () => {
		const result = parsePaddleOcrResult(
			response([
				line("TIN: 123-456-789-000", 100, 100),
				line("Receipt No: OR-001", 100, 200),
				line("Received From: Customer One", 100, 300),
				line("Amount Paid: 1120.00", 100, 400),
			]),
			"receipts"
		)
		expect(result.fields.customer_tin).toBeUndefined()
		expect(result.fields.receipt_number?.value).toBe("OR-001")
		expect(result.fields.customer_name?.value).toBe("Customer One")
		expect(result.fields.amount?.value).toBe("1120.00")
	})

	it("supports explicitly labelled bank and time-sheet fields without guessing document identities", () => {
		const bank = parsePaddleOcrResult(
			response([
				line("Bank Name: Example Bank", 100, 100),
				line("Account Number: 1234567", 100, 200),
				line("Closing Balance: 5000.00", 100, 300),
			]),
			"bank-statements"
		)
		expect(bank.fields.bank_name?.value).toBe("Example Bank")
		expect(bank.fields.account_number?.value).toBe("1234567")
		expect(bank.fields.balance?.value).toBe("5000.00")
		const time = parsePaddleOcrResult(
			response([
				line("Employee Name: Person One", 100, 100),
				line("Regular Hours: 8", 100, 200),
				line("Overtime Hours: 2", 100, 300),
			]),
			"time-sheets"
		)
		expect(time.fields.employee_name?.value).toBe("Person One")
		expect(time.fields.regular_hours?.value).toBe("8")
		expect(time.fields.overtime_hours?.value).toBe("2")
	})

	it("keeps empty recognition results empty and propagates worker warnings", () => {
		const raw = response([])
		raw.warnings = ["The image is low resolution."]
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.fields).toEqual({})
		expect(result.tables).toEqual([])
		expect(result.extractedText).toBe("")
		expect(result.overallConfidence).toBe(0)
		expect(result.warnings).toContain("The image is low resolution.")
	})
})
