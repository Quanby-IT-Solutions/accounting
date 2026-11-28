import { readFileSync } from "node:fs"
import { join } from "node:path"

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

function recognizedServiceInvoice() {
	// Bounding envelopes and recognition scores from a local PP-OCRv5 run over a
	// Philippine service invoice. In particular, the total is below and to the
	// right of its label, and neither merchant details nor its No. use full labels.
	const raw = response([
		line("EXAMPLE PROFESSIONAL SERVICES INC.", 68, 58, 710, 0.940607, 39),
		line("123 Sample Street, Makati City", 68, 110, 396, 0.981748, 35),
		line("VAT Reg. TIN: 123-456-789-000", 69, 156, 412, 0.985722, 31),
		line("SERVICE INVOICE", 68, 248, 302, 0.98827, 38),
		line("No.SI-2026-0187", 938, 251, 273, 0.976588, 37),
		line("Date:10/22/2026", 938, 311, 223, 0.999222, 31),
		line("Sold To: SAMPLE CUSTOMER CORPORATION", 68, 364, 618, 0.967998, 34),
		line("TIN: 987-654-321-000", 69, 421, 282, 0.99475, 31),
		line("Terms: 30 days", 935, 419, 202, 0.994483, 37),
		line("Address: 45 Test Avenue, Quezon City", 67, 473, 496, 0.970935, 38),
		line("QTY", 62, 613, 73, 0.998465, 46),
		line("UNIT", 185, 617, 74, 0.998908, 38),
		line("NATURE OF SERVICE", 327, 618, 297, 0.978724, 33),
		line("UNIT PRICE", 1057, 618, 163, 0.994054, 34),
		line("AMOUNT", 1295, 617, 129, 0.995969, 38),
		line("2", 69, 697, 27, 0.997683, 42),
		line("hours", 182, 696, 85, 0.999016, 40),
		line("On-site network troubleshooting", 328, 696, 404, 0.998436, 40),
		line("1,500.00", 1055, 696, 121, 0.99602, 42),
		line("3,000.00", 1295, 698, 121, 0.996598, 41),
		line("1", 70, 789, 25, 0.999375, 37),
		line("lot", 184, 787, 43, 0.990898, 40),
		line("Accounting system configuration", 328, 791, 412, 0.982114, 34),
		line("2,000.00", 1053, 786, 123, 0.996846, 42),
		line("2,000.00", 1293, 785, 124, 0.996282, 44),
		line("VATable Sales", 905, 1027, 196, 0.981597, 37),
		line("5,000.00", 1263, 1025, 123, 0.995892, 44),
		line("VAT (12%)", 903, 1096, 150, 0.959131, 42),
		line("600.00", 1265, 1098, 97, 0.998977, 36),
		line("TOTAL AMOUNT DUE", 909, 1198, 288, 0.981988, 34),
		line("5,600.00", 1265, 1258, 121, 0.997049, 39),
	])
	raw.height = 1900
	return raw
}

describe("PaddleOCR invoice extraction", () => {
	it.each([1, 2, 3])(
		"parses a recovered invoice in its upright layout after %i quarter turns",
		turns => {
			const raw = printedInvoice()
			const expected = parsePaddleOcrResult(raw, "purchase-invoices")
			const rotated = response(
				raw.lines.map(item => ({
					...item,
					box: item.box.map(([x, y]) =>
						turns === 1
							? [raw.height - y, x]
							: turns === 2
								? [raw.width - x, raw.height - y]
								: [y, raw.width - x]
					) as PaddleOcrLine["box"],
				}))
			)
			rotated.width = turns % 2 ? raw.height : raw.width
			rotated.height = turns % 2 ? raw.width : raw.height
			const original = structuredClone(rotated)
			const result = parsePaddleOcrResult(rotated, "purchase-invoices")
			expect(result.fields).toEqual(expected.fields)
			expect(result.tables).toEqual(expected.tables)
			expect(result.extractedText).toEqual(expected.extractedText)
			expect(result.fields.total_amount_due?.value).toBe("1,120.00")
			expect(result.fields.vat_amount?.value).toBe("120.00")
			expect(rotated).toEqual(original)
		}
	)

	it("does not rotate an upright invoice because of an isolated vertical note", () => {
		const raw = printedInvoice()
		const expected = parsePaddleOcrResult(raw, "invoices")
		raw.lines.push({
			text: "Vertical note",
			confidence: 0.99,
			box: [
				[1475, 100],
				[1475, 300],
				[1450, 300],
				[1450, 100],
			],
		})
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.fields).toEqual(expected.fields)
		expect(result.tables).toEqual(expected.tables)
	})

	it.each(["mixed", "uncertain", "single", "low-confidence"])(
		"keeps %s orientation evidence in the original layout",
		kind => {
			const raw = response([
				line("Invoice Number: A-001", 100, 100, 400),
				line("Invoice Date: 2026-10-21", 100, 200, 400),
				line("Total Due: 1,120.00", 100, 300, 400),
			])
			const expected = parsePaddleOcrResult(raw, "invoices")
			for (const [index, item] of raw.lines.entries()) {
				if (kind === "mixed" && index === 0) continue
				if (kind === "single" && index !== 0) {
					item.confidence = 0.5
					continue
				}
				if (kind === "low-confidence") item.confidence = 0.5
				if (kind === "uncertain") {
					// A 30-degree edge is not evidence of a quarter-turn orientation.
					item.box = [
						[100, item.box[0][1]],
						[446, item.box[0][1] + 200],
						[434, item.box[0][1] + 222],
						[88, item.box[0][1] + 22],
					]
				} else {
					// Preserve each envelope, varying only the ordered edge direction.
					const [a, b, c, d] = item.box
					item.box = [b, a, d, c]
				}
			}
			const result = parsePaddleOcrResult(raw, "invoices")
			expect(
				Object.fromEntries(Object.entries(result.fields).map(([key, field]) => [key, field.value]))
			).toEqual(
				Object.fromEntries(
					Object.entries(expected.fields).map(([key, field]) => [key, field.value])
				)
			)
		}
	)

	it("extracts the measured service invoice's actual parties, service rows, and stacked total", () => {
		const raw = recognizedServiceInvoice()
		raw.lines.reverse()
		const result = parsePaddleOcrResult(raw, "purchase-invoices")
		expect(
			Object.fromEntries(Object.entries(result.fields).map(([key, field]) => [key, field.value]))
		).toEqual({
			invoice_document_type: "service_invoice",
			invoice_number: "SI-2026-0187",
			document_date: "10/22/2026",
			vendor_name: "EXAMPLE PROFESSIONAL SERVICES INC.",
			vendor_address: "123 Sample Street, Makati City",
			vendor_tin: "123-456-789-000",
			customer_name: "SAMPLE CUSTOMER CORPORATION",
			customer_address: "45 Test Avenue, Quezon City",
			customer_tin: "987-654-321-000",
			terms: "30 days",
			vatable_sales: "5,000.00",
			vat_amount: "600.00",
			total_amount_due: "5,600.00",
		})
		expect(result.tables).toEqual([
			{
				headers: ["Quantity", "Unit", "Description", "Unit price", "Amount"],
				rows: [
					["2", "hours", "On-site network troubleshooting", "1,500.00", "3,000.00"],
					["1", "lot", "Accounting system configuration", "2,000.00", "2,000.00"],
				],
			},
		])
		expect(result.warnings.join(" ")).not.toMatch(/could not be identified|could not be assigned/)
	})

	it("keeps long service descriptions in their column and does not mistake VAT services for totals", () => {
		const raw = recognizedServiceInvoice()
		raw.lines.find(item => item.text === "On-site network troubleshooting")!.text =
			"VAT compliance review and bookkeeping for the month of October"
		raw.lines.find(item => item.text.startsWith("VAT compliance"))!.box[1][0] = 1240
		raw.lines.find(item => item.text.startsWith("VAT compliance"))!.box[2][0] = 1240
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows[0]).toEqual([
			"2",
			"hours",
			"VAT compliance review and bookkeeping for the month of October",
			"1,500.00",
			"3,000.00",
		])
		expect(result.tables[0]?.rows).toHaveLength(2)
	})

	it("reassembles stacked service headers and handwritten descriptions on a different baseline", () => {
		const result = parsePaddleOcrResult(
			response([
				line("QTY", 100, 100, 60),
				line("UNIT", 200, 100, 60),
				line("NATURE OF", 320, 100, 160),
				line("SERVICE", 320, 130, 130),
				line("UNIT", 1030, 100, 70),
				line("PRICE", 1030, 130, 80),
				line("AMOUNT", 1280, 100, 130),
				line("Emergency", 320, 210, 180, 0.65),
				line("server repair", 510, 215, 240, 0.74),
				line("2", 110, 245, 30, 0.72),
				line("hrs", 205, 240, 60, 0.79),
				line("1,5OO.OO", 1030, 245, 140, 0.62),
				line("3,000.00", 1280, 243, 150, 0.81),
				line("including on-site configuration", 320, 275, 490, 0.76),
				line("Total Due: 3,000.00", 1000, 380, 420),
			]),
			"invoices"
		)
		expect(result.tables).toEqual([
			{
				headers: ["Quantity", "Unit", "Description", "Unit price", "Amount"],
				rows: [
					[
						"2",
						"hrs",
						"Emergency server repair including on-site configuration",
						"1,5OO.OO",
						"3,000.00",
					],
				],
			},
		])
		expect(result.warnings.join(" ")).toMatch(/line-item text has low recognition confidence/)
	})

	it("recognizes a complete header row returned in a single OCR box", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description Quantity Unit price Amount", 100, 100, 1300),
				line("Monthly technical support", 100, 180, 550),
				line("3", 700, 180, 30),
				line("500.00", 1000, 180, 120),
				line("1,500.00", 1280, 180, 130),
			]),
			"invoices"
		)
		expect(result.tables).toEqual([
			{
				headers: ["Description", "Quantity", "Unit price", "Amount"],
				rows: [["Monthly technical support", "3", "500.00", "1,500.00"]],
			},
		])
	})

	it.each(["UNIT COST/PRICE", "UnitCost/Price", "Price per unit"])(
		"keeps quantities, cost and amounts separate under the %s heading",
		heading => {
			const result = parsePaddleOcrResult(
				response([
					line("Description of Goods/Services", 100, 100, 500),
					line("Quantity", 700, 100, 100),
					line(heading, 930, 100, 180),
					line("Amount", 1260, 100, 140),
					line("Printer paper A4", 100, 180, 450),
					line("2 pcs", 710, 180, 80),
					line("350.00", 970, 180, 120),
					line("700.00", 1270, 180, 120),
				]),
				"invoices"
			)
			expect(result.tables).toEqual([
				{
					headers: ["Description", "Quantity", "Unit price", "Amount"],
					rows: [["Printer paper A4", "2 pcs", "350.00", "700.00"]],
				},
			])
		}
	)

	it("joins centered three-line cost headings before reading the first item", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description", 100, 100, 200),
				line("Qty", 700, 100, 60),
				line("Unit", 1010, 100, 60),
				line("Cost /", 995, 130, 90),
				line("Price", 1000, 160, 80),
				line("Amount", 1260, 100, 140),
				line("Paper", 100, 230, 100),
				line("2", 710, 230, 30),
				line("350.00", 970, 230, 120),
				line("700.00", 1270, 230, 120),
			]),
			"invoices"
		)
		expect(result.tables[0]).toEqual({
			headers: ["Description", "Quantity", "Unit price", "Amount"],
			rows: [["Paper", "2", "350.00", "700.00"]],
		})
	})

	it("splits merged numeric boxes only across the known numeric columns they cover", () => {
		const raw = printedInvoice()
		raw.lines = raw.lines.filter(item => !["350.00", "700.00"].includes(item.text))
		raw.lines.push(line("PHP 350.00 700.00", 970, 1070, 410))
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows[0]).toEqual(["2", "pcs", "Paper", "PHP 350.00", "700.00"])
	})

	it("does not assign a merged numeric box to more columns than its layout supports", () => {
		const raw = printedInvoice()
		raw.lines = raw.lines.filter(item => !["350.00", "700.00"].includes(item.text))
		raw.lines.push(line("350.00 700.00", 1260, 1070, 120))
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows[0]).toEqual(["2", "pcs", "Paper", "", "350.00 700.00"])
	})

	it("reads a complete item returned as one box using the explicit column order", () => {
		const raw = printedInvoice()
		raw.lines = raw.lines.filter(item => item.box[0][1] !== 1070)
		raw.lines.push(line("2 pcs Paper A4 350.00 700.00", 120, 1070, 1260))
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows[0]).toEqual(["2", "pcs", "Paper A4", "350.00", "700.00"])
	})

	it("retains explicitly delimited missing cells without filling or shifting them", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description", 100, 100, 300),
				line("Qty", 700, 100, 60),
				line("Unit price", 970, 100, 140),
				line("Amount", 1260, 100, 140),
				line("Paper A4 | 2 | | 700.00", 100, 180, 1300),
			]),
			"invoices"
		)
		expect(result.tables[0]?.rows[0]).toEqual(["Paper A4", "2", "", "700.00"])
		expect(result.warnings.join(" ")).toMatch(/line-item cells are incomplete/)
	})

	it("retains separate explicit discount and VAT columns, including percent headings", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description", 80, 100, 240),
				line("Qty", 470, 100, 50),
				line("Unit Cost/Price", 620, 100, 170),
				line("Disc (%)", 840, 100, 100),
				line("Discount Amount", 970, 100, 160),
				line("VAT (%)", 1160, 100, 100),
				line("Amount", 1320, 100, 140),
				line("Paper A4", 80, 180, 200),
				line("2", 480, 180, 20),
				line("350.00", 650, 180, 120),
				line("10%", 870, 180, 50),
				line("70.00", 1000, 180, 90),
				line("12%", 1190, 180, 50),
				line("705.60", 1330, 180, 120),
			]),
			"purchase-invoices"
		)
		expect(result.tables[0]).toEqual({
			headers: [
				"Description",
				"Quantity",
				"Unit price",
				"Discount rate",
				"Discount amount",
				"Tax rate",
				"Amount",
			],
			rows: [["Paper A4", "2", "350.00", "10%", "70.00", "12%", "705.60"]],
		})
		expect(result.warnings.join(" ")).not.toMatch(/does not match/)
	})

	it("warns about inconsistent recognized arithmetic without replacing either number", () => {
		const raw = printedInvoice()
		raw.lines.find(item => item.text === "700.00")!.text = "7000.00"
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows[0]).toEqual(["2", "pcs", "Paper", "350.00", "7000.00"])
		expect(result.warnings.join(" ")).toMatch(/line-item amount does not match/)
	})

	it("warns about ambiguous numeric OCR without replacing O with zero", () => {
		const raw = printedInvoice()
		raw.lines.find(item => item.text === "350.00")!.text = "35O.OO"
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows[0]?.[3]).toBe("35O.OO")
		expect(result.warnings.join(" ")).toMatch(
			/numeric line-item cells contain ambiguous characters/
		)
	})

	it("does not reinterpret a percentage in an amount column as a currency amount", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description", 80, 100, 240),
				line("Qty", 470, 100, 50),
				line("Unit price", 620, 100, 170),
				line("VAT", 1000, 100, 100),
				line("Amount", 1320, 100, 140),
				line("Paper", 80, 180, 200),
				line("2", 480, 180, 20),
				line("350.00", 650, 180, 120),
				line("12%", 1020, 180, 50),
				line("784.00", 1330, 180, 120),
			]),
			"invoices"
		)
		expect(result.tables[0]?.rows[0]).toEqual(["Paper", "2", "350.00", "12%", "784.00"])
		expect(result.warnings.join(" ")).toMatch(/percentage was recognized under an amount column/)
	})

	// Actual Paddle text and quadrilaterals from the same synthetic six-row camera
	// fixture encoded at two JPEG qualities. No image or customer record is stored.
	it.each(["95", "85"])(
		"keeps dense Discount and Amount headings separate in the quality%s camera layout",
		quality => {
			const raw = JSON.parse(
				readFileSync(join(__dirname, "fixtures", `printed-dense-quality${quality}.json`), "utf8")
			) as PaddleOcrResponse
			const original = structuredClone(raw)
			const result = parsePaddleOcrResult(raw, "invoices")
			expect(result.fields.invoice_number?.value).toBe("TEST-2026-FAST")
			expect(result.fields.invoice_document_type?.value).toBe("sales_invoice")
			expect(result.tables[0]?.headers).toEqual([
				"Description",
				"Quantity",
				"Unit",
				"Unit price",
				"Discount amount",
				"Amount",
			])
			expect(result.tables[0]?.rows).toHaveLength(6)
			expect(result.tables[0]?.rows[0]).toEqual([
				"P001 A4 Paper",
				"2",
				"box",
				"350.00",
				"0%",
				"700.00",
			])
			expect(result.tables[0]?.rows[2]).toEqual([
				"P003 Ruled Notebook",
				"3",
				"pcs",
				"65.00",
				"10%",
				"175.50",
			])
			expect(result.tables[0]?.rows.map(row => row.at(-1))).toEqual([
				"700.00",
				"102.00",
				"175.50",
				"125.00",
				"120.00",
				"320.00",
			])
			expect(result.warnings.join(" ")).toMatch(/percentage was recognized under an amount column/)
			expect(raw).toEqual(original)
		}
	)

	it("still combines word-spaced Discount Amount headings within a single column", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description", 100, 100, 200),
				line("Qty", 700, 100, 60),
				line("Unit", 900, 100, 60),
				line("Price", 970, 100, 70),
				line("Discount", 1100, 100, 110),
				line("Amount", 1220, 100, 95),
				line("Total", 1370, 100, 100),
				line("Paper", 100, 180, 150),
				line("2", 700, 180, 30),
				line("350.00", 940, 180, 100),
				line("70.00", 1140, 180, 100),
				line("630.00", 1370, 180, 100),
			]),
			"invoices"
		)
		expect(result.tables[0]).toEqual({
			headers: ["Description", "Quantity", "Unit price", "Discount amount", "Amount"],
			rows: [["Paper", "2", "350.00", "70.00", "630.00"]],
		})
	})

	it.each(["SALESINVOICE NO: INV-0042", "SERVICEINVOICE#INV-0042", "PURCHASEINVOICE No. INV-0042"])(
		"recognizes only fixed joined invoice label words in %s",
		heading => {
			const result = parsePaddleOcrResult(response([line(heading, 100, 100, 900)]), "invoices")
			expect(result.fields.invoice_number?.value).toBe("INV-0042")
			if (!heading.startsWith("PURCHASE"))
				expect(result.fields.invoice_document_type?.value).toBe(
					heading.startsWith("SALES") ? "sales_invoice" : "service_invoice"
				)
		}
	)

	it.each(["SalesInvoice Notebook", "Reference: SALESINVOICE NO: INV-0042"])(
		"does not treat unrelated or unanchored joined invoice text as a label: %s",
		text => {
			const result = parsePaddleOcrResult(response([line(text, 100, 100, 900)]), "invoices")
			expect(result.fields.invoice_number?.value).toBeUndefined()
			expect(result.fields.invoice_document_type?.value).toBeUndefined()
		}
	)

	it("reads each explicit metadata label when OCR returns several fields in one box", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Invoice No: SI-0187 Date: 10/22/2026 Terms: 30 days", 100, 100, 1300),
				line(
					"Sold To: Customer Corporation TIN: 987-654-321-000 Address: 45 Test Avenue, Quezon City",
					100,
					200,
					1300
				),
			]),
			"invoices"
		)
		expect(result.fields.invoice_number?.value).toBe("SI-0187")
		expect(result.fields.document_date?.value).toBe("10/22/2026")
		expect(result.fields.terms?.value).toBe("30 days")
		expect(result.fields.customer_name?.value).toBe("Customer Corporation")
		expect(result.fields.customer_tin?.value).toBe("987-654-321-000")
		expect(result.fields.customer_address?.value).toBe("45 Test Avenue, Quezon City")
	})

	it("reads hash invoice numbers and punctuation-free number labels in combined metadata boxes", () => {
		for (const numberLabel of ["Invoice #SI-0187", "Invoice No. SI-0187"]) {
			const raw = response([
				line(`${numberLabel} Date: 22-Oct-2026 Terms: 30 days`, 100, 100, 1300),
			])
			const result = parsePaddleOcrResult(raw, "invoices")
			expect(result.fields.invoice_number?.value).toBe("SI-0187")
			expect(result.fields.document_date?.value).toBe("22-Oct-2026")
			expect(result.fields.terms?.value).toBe("30 days")
			expect(result.extractedText).toBe(raw.lines[0]!.text)
		}
	})

	it("reads a standalone hash invoice-number label without assigning the heading as a number", () => {
		const result = parsePaddleOcrResult(
			response([
				line("SALES INVOICE", 100, 100, 400),
				line("Invoice #", 1000, 200, 180),
				line("SI-0187", 1000, 240, 160),
			]),
			"invoices"
		)
		expect(result.fields.invoice_number?.value).toBe("SI-0187")
		expect(result.fields.vendor_name).toBeUndefined()
	})

	it("stops a punctuation-free party label at generic TIN and address labels in the same box", () => {
		const result = parsePaddleOcrResult(
			response([
				line(
					"Sold To SAMPLE RETAIL TIN: 987-654-321-000 Address: 45 Test Avenue, Quezon City",
					100,
					200,
					1300
				),
			]),
			"purchase-invoices"
		)
		expect(result.fields.customer_name?.value).toBe("SAMPLE RETAIL")
		expect(result.fields.customer_tin?.value).toBe("987-654-321-000")
		expect(result.fields.customer_address?.value).toBe("45 Test Avenue, Quezon City")
		expect(result.fields.vendor_name).toBeUndefined()
		expect(result.fields.vendor_tin).toBeUndefined()
	})

	it("recognizes a sole merchant heading without a corporate suffix when issuer details support it", () => {
		const raw = recognizedServiceInvoice()
		raw.lines[0]!.text = "SUNRISE HARDWARE"
		const result = parsePaddleOcrResult(raw, "purchase-invoices")
		expect(result.fields.vendor_name?.value).toBe("SUNRISE HARDWARE")
		expect(result.fields.vendor_address?.value).toBe("123 Sample Street, Makati City")
		expect(result.fields.vendor_tin?.value).toBe("123-456-789-000")
		expect(result.fields.customer_name?.value).toBe("SAMPLE CUSTOMER CORPORATION")
		expect(result.fields.customer_tin?.value).toBe("987-654-321-000")
	})

	it("leaves an ambiguous merchant header or an unsupported title for manual review", () => {
		const raw = recognizedServiceInvoice()
		raw.lines[0]!.text = "SUNRISE HARDWARE"
		raw.lines.push(line("NORTHSTAR HARDWARE", 68, 12, 500))
		const ambiguous = parsePaddleOcrResult(raw, "purchase-invoices")
		expect(ambiguous.fields.vendor_name).toBeUndefined()
		expect(ambiguous.fields.vendor_tin).toBeUndefined()
		const unsupported = parsePaddleOcrResult(
			response([line("SUNRISE HARDWARE", 100, 100, 500), line("SALES INVOICE", 100, 200, 500)]),
			"invoices"
		)
		expect(unsupported.fields.vendor_name).toBeUndefined()
	})

	it("keeps unit of measure table columns when printed as U/M", () => {
		const raw = printedInvoice()
		raw.lines.find(item => item.text === "UNIT")!.text = "U/M"
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.headers).toEqual([
			"Quantity",
			"Unit",
			"Description",
			"Unit price",
			"Amount",
		])
		expect(result.tables[0]?.rows[0]).toEqual(["2", "pcs", "Paper", "350.00", "700.00"])
	})

	it("retains an explicitly labelled nature of service without replacing it with a product name", () => {
		const result = parsePaddleOcrResult(
			response([line("Nature of Service: Repair of customer's existing printer", 100, 100, 1000)]),
			"invoices"
		)
		expect(result.fields.description?.value).toBe("Repair of customer's existing printer")
	})

	it("requires invoice-heading context for bare No. and merchant-header identities", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Example Services Inc.", 100, 100, 500),
				line("No. 00123", 1000, 150),
				line("TIN: 123-456-789-000", 100, 200, 450),
			]),
			"invoices"
		)
		expect(result.fields).toEqual({})
	})

	it("does not fill amounts from dates, TINs, or invoice-number text", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Total Due: 2026-10-22", 100, 100, 500),
				line("VAT Amount: Invoice 001", 100, 200, 500),
				line("Amount Due: 123-456-789-000", 100, 300, 500),
			]),
			"invoices"
		)
		expect(result.fields).toEqual({})
		expect(result.warnings.join(" ")).toMatch(/could not be identified as an amount/)
	})

	it("keeps the invoice date separate from its payment due date", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Invoice Date: 10/22/2026 Payment Due Date: 11/21/2026", 100, 100, 1200),
				line("Date Prepared: 10/20/2026", 100, 200, 500),
			]),
			"invoices"
		)
		expect(result.fields.document_date?.value).toBe("10/22/2026")
		expect(result.fields.due_date?.value).toBe("11/21/2026")
	})

	it("does not mistake unknown date-prefixed labels for an invoice date", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Date Prepared: 10/20/2026", 100, 100, 500),
				line("Payment Due: November 21, 2026", 100, 200, 600),
			]),
			"invoices"
		)
		expect(result.fields.document_date).toBeUndefined()
		expect(result.fields.due_date?.value).toBe("November 21, 2026")
	})

	it("reassembles merchant-header fragments while keeping generic TINs in their party section", () => {
		const raw = recognizedServiceInvoice()
		raw.lines = raw.lines.filter(item => item.text !== "EXAMPLE PROFESSIONAL SERVICES INC.")
		raw.lines.push(
			line("EXAMPLE PROFESSIONAL", 68, 58, 430, 0.98, 39),
			line("SERVICES INC.", 510, 58, 268, 0.97, 39)
		)
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.fields.vendor_name?.value).toBe("EXAMPLE PROFESSIONAL SERVICES INC.")
		expect(result.fields.vendor_tin?.value).toBe("123-456-789-000")
		expect(result.fields.customer_tin?.value).toBe("987-654-321-000")
	})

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

	it("does not borrow a later total when its label is indented differently from an empty VAT field", () => {
		const result = parsePaddleOcrResult(
			response([
				line("VAT (12%)", 100, 100, 160),
				line("TOTAL DUE", 500, 130, 200),
				line("1,120.00", 1000, 165, 180),
			]),
			"invoices"
		)
		expect(result.fields.vat_amount).toBeUndefined()
		expect(result.fields.total_amount_due?.value).toBe("1,120.00")
	})

	it("keeps a tall handwritten total out of neighboring blank Add VAT and withholding rows", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Add: VAT", 800, 1000, 180),
				line("Less: Withholding Tax", 800, 1030, 270),
				line("TOTAL AMOUNT DUE", 800, 1060, 300),
				line("2,064.00", 1230, 1052, 180, 0.93, 40),
			]),
			"invoices"
		)
		expect(result.fields.total_amount_due?.value).toBe("2,064.00")
		expect(result.fields.additional_vat).toBeUndefined()
		expect(result.fields.withholding_tax).toBeUndefined()
	})

	it("does not borrow an amount across another financial label in the same row", () => {
		const result = parsePaddleOcrResult(
			response([
				line("VAT", 100, 1000, 150),
				line("TOTAL AMOUNT DUE", 600, 1000, 300),
				line("2,064.00", 1200, 1000, 180),
			]),
			"invoices"
		)
		expect(result.fields.vat_amount).toBeUndefined()
		expect(result.fields.total_amount_due?.value).toBe("2,064.00")
	})

	it("leaves a value between two overlapping financial rows unassigned for review", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Less: Withholding Tax", 800, 1000, 270),
				line("TOTAL AMOUNT DUE", 800, 1030, 300),
				line("2,064.00", 1230, 1005, 180, 0.93, 45),
			]),
			"invoices"
		)
		expect(result.fields.withholding_tax).toBeUndefined()
		expect(result.fields.total_amount_due).toBeUndefined()
		expect(result.warnings.join(" ")).toMatch(/ambiguous amounts were left empty/)
	})

	it("does not borrow a total through an unreadable summary label", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Less: Withholding Tax", 800, 1000, 270),
				line("T0TAL AM0UNT DUE", 800, 1030, 300),
				line("2,064.00", 1230, 1022, 180, 0.93, 40),
			]),
			"invoices"
		)
		expect(result.fields.withholding_tax).toBeUndefined()
		expect(result.fields.total_amount_due).toBeUndefined()
	})

	it("does not concatenate separate amount tokens into a financial total", () => {
		const result = parsePaddleOcrResult(
			response([line("Total Amount Due: 177 1113", 800, 1000, 600)]),
			"invoices"
		)
		expect(result.fields.total_amount_due).toBeUndefined()
		expect(result.warnings.join(" ")).toMatch(/could not be identified as an amount/)
		const grouped = parsePaddleOcrResult(
			response([line("Total Amount Due: PHP 2 064.00", 800, 1000, 600)]),
			"invoices"
		)
		expect(grouped.fields.total_amount_due?.value).toBe("PHP 2 064.00")
	})

	it("leaves a merged number spanning price and amount columns blank instead of guessing a huge price", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description", 100, 500, 350),
				line("Quantity", 600, 500, 100),
				line("Unit Price", 900, 500, 160),
				line("Amount", 1200, 500, 120),
				line("Chicken", 100, 570, 350),
				line("6.290", 600, 570, 100),
				line("1,771,113", 900, 570, 500),
			]),
			"invoices"
		)
		expect(result.tables[0]?.rows[0]).toEqual(["Chicken", "6.290", "", ""])
		expect(result.extractedText).toContain("1,771,113")
		expect(result.warnings.join(" ")).toMatch(/number spans multiple line-item columns/)
	})

	it("keeps an ambiguous numeric row distinct instead of joining its description to the next item", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Description", 100, 500, 350),
				line("Quantity", 600, 500, 100),
				line("Unit Price", 900, 500, 160),
				line("Amount", 1200, 500, 120),
				line("Chicken", 100, 570, 350),
				line("1 771 113", 600, 570, 800),
				line("Pens", 100, 640, 350),
				line("2", 600, 640, 60),
				line("50.00", 900, 640, 160),
				line("100.00", 1200, 640, 120),
			]),
			"invoices"
		)
		expect(result.tables[0]?.rows).toEqual([
			["Chicken", "", "", ""],
			["Pens", "2", "50.00", "100.00"],
		])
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

	it("reads inline printed financial labels with their internal colon without swapping amounts", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Less: VAT: 120.00", 800, 1000, 600),
				line("Amount: Net of VAT: 1,000.00", 800, 1050, 600),
				line("Less: Discount: 50.00", 800, 1100, 600),
				line("Add: VAT: 114.00", 800, 1150, 600),
				line("Less: Withholding Tax: 20.00", 800, 1200, 600),
			]),
			"invoices"
		)
		expect(result.fields.less_vat?.value).toBe("120.00")
		expect(result.fields.amount_net_of_vat?.value).toBe("1,000.00")
		expect(result.fields.discount_amount?.value).toBe("50.00")
		expect(result.fields.additional_vat?.value).toBe("114.00")
		expect(result.fields.withholding_tax?.value).toBe("20.00")
	})

	it.each(["Less: Creditable Withholding Tax (CWT)", "Creditable Withholding Tax (CWT)"])(
		"keeps %s separate from neighboring VAT and total amounts",
		label => {
			const result = parsePaddleOcrResult(
				response([
					line("VAT Amount", 700, 1000, 350),
					line("120.00", 1250, 1000, 150),
					line(label, 700, 1050, 500),
					line("20.00", 1250, 1050, 150),
					line("TOTAL AMOUNT DUE", 700, 1100, 350),
					line("1,100.00", 1250, 1100, 150),
				]),
				"invoices"
			)
			expect(result.fields.withholding_tax?.value).toBe("20.00")
			expect(result.fields.vat_amount?.value).toBe("120.00")
			expect(result.fields.total_amount_due?.value).toBe("1,100.00")
		}
	)

	it("reads inline CWT wording from newly generated invoices", () => {
		const result = parsePaddleOcrResult(
			response([line("Less: Creditable Withholding Tax (CWT): 20.00", 700, 1000, 700)]),
			"invoices"
		)
		expect(result.fields.withholding_tax?.value).toBe("20.00")
	})

	it("does not assign the amount due to an empty CWT row", () => {
		const result = parsePaddleOcrResult(
			response([
				line("Less: Creditable Withholding Tax (CWT)", 700, 1000, 500),
				line("TOTAL AMOUNT DUE", 700, 1050, 350),
				line("1,120.00", 1250, 1050, 150),
			]),
			"invoices"
		)
		expect(result.fields.withholding_tax).toBeUndefined()
		expect(result.fields.total_amount_due?.value).toBe("1,120.00")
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

	it("keeps an item named Service with UOM Unit instead of mistaking it for repeated headings", () => {
		const raw = printedInvoice()
		raw.lines.find(item => item.text === "Paper")!.text = "Service"
		raw.lines.find(item => item.text === "pcs")!.text = "Unit"
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.tables[0]?.rows).toHaveLength(2)
		expect(result.tables[0]?.rows[0]).toEqual(["2", "Unit", "Service", "350.00", "700.00"])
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

	// Measured native-PDF word boxes from the two supplied layouts. Names and TINs
	// are anonymized; typography, columns, split headings and numeric values remain.
	function nativeInvoice(kind: "sales" | "service"): PaddleOcrResponse {
		return JSON.parse(
			readFileSync(join(__dirname, "fixtures", `native-${kind}-invoice.json`), "utf8")
		)
	}
	it.each(["sales", "service"] as const)(
		"extracts the %s PDF's word layout without guessing blank fields",
		kind => {
			const raw = nativeInvoice(kind)
			const original = structuredClone(raw)
			const result = parsePaddleOcrResult(raw, "invoices")
			const service = kind === "service"
			expect(result.fields).toMatchObject({
				invoice_document_type: { value: `${kind}_invoice` },
				invoice_number: { value: service ? "7000042" : "000000000042" },
				payment_method: { value: "cash" },
				document_date: { value: service ? "10/26/2026" : "11/06/2026" },
				customer_name: { value: service ? "Atty. Juan Tester" : "Sample General Merchants" },
				customer_tin: { value: service ? "000-111-222-333" : "111-222-333" },
				vendor_name: { value: "EXAMPLE SERVICES INC." },
				vendor_tin: { value: "123-456-789-00000" },
				vendor_address: { value: expect.stringContaining("EXAMPLE") },
				vat_amount: { value: service ? "160.71" : "91.07" },
				vatable_sales: { value: service ? "1,339.29" : "758.93" },
				vat_exempt_sales: { value: "0.00" },
				vat_zero_rated_sales: { value: "0.00" },
				total_amount_due: { value: service ? "1,500.00" : "850.00" },
			})
			expect(result.tables).toEqual([
				{
					headers: ["Description", "Unit", "Quantity", "Unit price", "Amount"],
					rows: [
						service
							? ["DEMO-SERVICE", "PCS", "10", "150.00", "1,500.00"]
							: ["TEST Office Supply", "piece", "1", "850.00", "850.00"],
					],
				},
			])
			for (const absent of [
				"due_date",
				"terms",
				"osca_pwd_id_no",
				"cardholder_signature",
				"receipt_number",
				"payment_received_amount",
			])
				expect(result.fields[absent]).toBeUndefined()
			expect(result.warnings.join(" ")).not.toMatch(
				/Multiple values|could not be identified|could not be assigned/
			)
			expect(raw).toEqual(original)
		}
	)
	it("does not infer CASH from unselected printed choices or accept contradictory marks", () => {
		const raw = nativeInvoice("sales")
		const mark = raw.lines.find(item => item.text === "x")!
		raw.lines = raw.lines.filter(item => item !== mark)
		expect(parsePaddleOcrResult(raw, "invoices").fields.payment_method).toBeUndefined()
		raw.lines.push(mark, {
			...mark,
			box: mark.box.map(([x, y]) => [x, y + 29]) as PaddleOcrLine["box"],
		})
		const result = parsePaddleOcrResult(raw, "invoices")
		expect(result.fields.payment_method).toBeUndefined()
		expect(result.warnings.join(" ")).toMatch(/Both cash and charge/)
	})
	it("does not replace a missing native-PDF invoice number with ATP or approved series metadata", () => {
		const raw = nativeInvoice("sales")
		raw.lines = raw.lines.filter(item => item.text !== "000000000042")
		expect(parsePaddleOcrResult(raw, "invoices").fields.invoice_number).toBeUndefined()
	})
})
