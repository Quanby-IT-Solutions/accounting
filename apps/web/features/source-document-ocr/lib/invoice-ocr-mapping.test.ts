import assert from "node:assert/strict"
import test from "node:test"

import { normalizePurchaseInvoiceOcr } from "../../accounts-payable/lib/purchase-invoice-ocr"
import {
	calculateInvoiceEditorTotals,
	createSalesInvoiceEditorLine,
	inferInvoiceOcrTax,
	normalizeSalesInvoiceOcr,
	reconcileSalesInvoiceOcrCustomer,
} from "../../sales-invoice-official-receipt/lib/sales-invoice-form-model"
import {
	invoiceOcrAmountMismatch,
	invoiceOcrField,
	invoiceOcrHasUnreadableAmounts,
	invoiceOcrLineReviewMessages,
	invoiceOcrLines,
	invoiceOcrSummaryAmounts,
	invoiceOcrSummaryDifferences,
	invoiceOcrTotals,
	matchInvoiceOcrParty,
	normalizeInvoiceOcrDate,
	parseInvoiceOcrNumber,
} from "./invoice-ocr-mapping"

test("invoice numbers preserve thousands and decimal separators", () => {
	for (const [source, expected] of [
		["₱12,345,678.90", 12345678.9],
		["1.234,56", 1234.56],
		["1,250", 1250],
		["125,50", 125.5],
		["0.00", 0],
		["1,250.00 PHP", 1250],
	] as const)
		assert.equal(parseInvoiceOcrNumber(source), expected)
	for (const unreadable of ["", "O.OO", "1,2,50", "1.2.3", "unknown"])
		assert.equal(parseInvoiceOcrNumber(unreadable), null)
})

test("dates accept unambiguous printed forms and reject ambiguous or impossible dates", () => {
	for (const [source, expected] of [
		["2026-07-28", "2026-07-28"],
		["28/07/2026", "2026-07-28"],
		["07/28/2026", "2026-07-28"],
		["July 28, 2026", "2026-07-28"],
		["28 Jul 2026", "2026-07-28"],
		["2024-02-29", "2024-02-29"],
		["2026/10/22", "2026-10-22"],
		["22-Oct-2026", "2026-10-22"],
		["Oct. 22, 2026", "2026-10-22"],
	] as const)
		assert.equal(normalizeInvoiceOcrDate(source), expected)
	for (const unreadable of ["03/04/2026", "2026-02-29", "February 30, 2026", "not a date"])
		assert.equal(normalizeInvoiceOcrDate(unreadable), "")
})

test("table mapping handles reordered columns without reading unit price as unit", () => {
	const lines = invoiceOcrLines({
		fields: {},
		tables: [
			{
				headers: ["Unit Price", "Description", "Quantity", "Amount"],
				rows: [
					["500.00", "Computer monitor", "2", "1,000.00"],
					["250.00", "HDMI cable", "1", "250.00"],
					["", "Grand total", "", "1,250.00"],
				],
			},
		],
	})
	assert.deepEqual(lines, [
		{
			description: "Computer monitor",
			quantity: "2",
			unit: "",
			unitPrice: "500.00",
			sourceAmount: "1000.00",
		},
		{
			description: "HDMI cable",
			quantity: "1",
			unit: "",
			unitPrice: "250.00",
			sourceAmount: "250.00",
		},
	])
})

test("line mapping derives a price only from readable quantity and amount", () => {
	const lines = invoiceOcrLines({
		fields: {},
		tables: [
			{
				headers: ["Qty", "Articles", "Amount"],
				rows: [
					["2", "Paper", "1,000.00"],
					["?", "Handwritten item", "unreadable"],
				],
			},
		],
	})
	assert.equal(lines[0]?.unitPrice, "500.00")
	assert.equal(lines[1]?.quantity, "")
	assert.equal(lines[1]?.unitPrice, "")
})

test("compact quantities and explicit line discounts populate the sales editor without changing the printed unit price", () => {
	const input = {
		fields: {},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Cost/Price", "Discount amount", "Amount"],
				rows: [["Paper A4", "2pcs", "350.00", "70.00", "630.00"]],
			},
		],
	}
	const line = normalizeSalesInvoiceOcr(input).lines[0]!
	assert.equal(line.quantity, "2")
	assert.equal(line.unit, "pcs")
	assert.equal(line.unitPrice, "350.00")
	assert.equal(line.discountAmount, "70.00")
	const totals = calculateInvoiceEditorTotals(
		[line],
		{ scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" },
		[],
		0
	)
	assert.equal(totals.totalAmountDue, "630.00")
	assert.deepEqual(invoiceOcrLineReviewMessages(input), [])
	assert.match(invoiceOcrLineReviewMessages(input, true)[0]!, /purchase.*discount/i)
})

test("a labeled percentage discount uses the explicit quantity and price, while conflicting discounts require review", () => {
	const input = {
		fields: {},
		tables: [
			{
				headers: ["Description", "Quantity", "Unit Price", "Discount rate", "Amount"],
				rows: [["Paper", "2", "350", "10%", "630"]],
			},
		],
	}
	assert.equal(normalizeSalesInvoiceOcr(input).lines[0]?.discountAmount, "70.00")
	assert.deepEqual(invoiceOcrLineReviewMessages(input), [])
	const conflicting = {
		fields: {},
		tables: [
			{
				headers: [...input.tables[0]!.headers, "Discount amount"],
				rows: [["Paper", "2", "350", "10%", "630", "25"]],
			},
		],
	}
	assert.equal(normalizeSalesInvoiceOcr(conflicting).lines[0]?.discountAmount, "25.00")
	assert.match(invoiceOcrLineReviewMessages(conflicting).join(" "), /do not reconcile/)
})

test("a discounted net amount never silently replaces an unreadable printed unit price", () => {
	const input = {
		fields: {},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price", "Discount amount", "Amount"],
				rows: [["Paper", "2", "?", "70", "630"]],
			},
		],
	}
	assert.equal(invoiceOcrLines(input)[0]?.unitPrice, "")
	const unreadable = {
		fields: {},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price", "Discount rate"],
				rows: [["Paper", "2", "350", "?%"]],
			},
		],
	}
	assert.equal(invoiceOcrLines(unreadable)[0]?.discountAmount, undefined)
	assert.match(invoiceOcrLineReviewMessages(unreadable).join(" "), /unreadable/)
})

test("an explicit percent sign in a generic discount cell retains its percentage meaning", () => {
	const input = {
		fields: {},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price", "Discount", "Amount"],
				rows: [["Ruled notebook", "3", "65.00", "10%", "175.50"]],
			},
		],
	}
	const line = normalizeSalesInvoiceOcr(input).lines[0]!
	assert.equal(line.unitPrice, "65.00")
	assert.equal(line.discountAmount, "19.50")
	assert.equal(
		calculateInvoiceEditorTotals(
			[line],
			{ scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" },
			[],
			0
		).totalAmountDue,
		"175.50"
	)
})

test("specific description and unit price columns take priority over item numbers and generic prices", () => {
	assert.deepEqual(
		invoiceOcrLines({
			fields: {},
			tables: [
				{
					headers: ["Item", "Description of Items", "Qty", "Price", "Unit Price (PHP)"],
					rows: [["001", "Inspection and service report", "2", "2500.00", "1250.00"]],
				},
			],
		}),
		[
			{
				description: "Inspection and service report",
				quantity: "2",
				unit: "",
				unitPrice: "1250.00",
			},
		]
	)
})

test("reviewed values and intentional blanks supersede OCR aliases in both forms", () => {
	const input = {
		fields: {
			"customer_name": { value: "Reviewed buyer", source: "manual" },
			"Buyer Name": { value: "Original buyer" },
			"seller_name": { value: "Original supplier" },
			"vendor_name": { value: "", source: "manual" },
			"invoice_date": { value: "2026-10-22" },
			"document_date": { value: "", source: "manual" },
			"total_amount": { value: "1120.00" },
			"total_amount_due": { value: "", source: "manual" },
			"service_invoice_number": { value: "SVC-105" },
		},
		tables: [],
	}
	assert.equal(normalizeSalesInvoiceOcr(input).customerName, "Reviewed buyer")
	assert.equal(normalizeSalesInvoiceOcr(input).transactionDate, "")
	assert.equal(normalizePurchaseInvoiceOcr(input).supplierName, "")
	assert.equal(normalizePurchaseInvoiceOcr(input).invoiceDate, "")
	assert.equal(normalizePurchaseInvoiceOcr(input).invoiceNo, "SVC-105")
	assert.equal(invoiceOcrTotals(input).total, "")
})

test("editing a separately labeled gross total does not override a recognized amount due", () => {
	assert.equal(
		invoiceOcrTotals({
			fields: {
				total_amount_due: { value: "1000.00" },
				total_amount: { value: "1120.00", source: "manual" },
			},
			tables: [],
		}).total,
		"1000.00"
	)
})

test("party selection requires a unique exact name or TIN and never picks the first record", () => {
	const records = [
		{ id: 1, name: "Other supplier", tin: "111-222-333-000" },
		{ id: 2, name: "Exact supplier", tin: "123-456-789-000" },
	]
	assert.equal(matchInvoiceOcrParty(records, "exact supplier", "")?.id, 2)
	assert.equal(matchInvoiceOcrParty(records, "", "123456789000")?.id, 2)
	assert.equal(matchInvoiceOcrParty(records, "Exact supplier", "999-999-999-000"), undefined)
	assert.equal(matchInvoiceOcrParty(records, "unmatched", ""), undefined)
	assert.equal(
		matchInvoiceOcrParty([...records, { ...records[1]!, id: 3 }], "Exact supplier", ""),
		undefined
	)
})

test("customer options arriving after OCR reconcile only a unique active customer and preserve the draft", () => {
	const draft = {
		customerId: "",
		customerName: "Scanned customer",
		customerTin: "123-456-789-000",
		customerAddress: "Reviewed source address",
		transactionDate: "2026-10-22",
		notes: "Manual draft",
	}
	const customer = {
		id: "customer-1",
		name: "Scanned customer",
		tin: "123456789000",
		address: "Catalog address",
		status: "Active",
	}
	assert.equal(reconcileSalesInvoiceOcrCustomer(draft, []), draft)
	const resolved = reconcileSalesInvoiceOcrCustomer(draft, [customer])
	assert.deepEqual(resolved, { ...draft, customerId: customer.id })
	const selected = { ...draft, customerId: "manually-selected-customer" }
	assert.equal(reconcileSalesInvoiceOcrCustomer(selected, [customer]), selected)
	for (const customers of [
		[{ ...customer, status: "Inactive" }],
		[{ ...customer, status: "Deleted" }],
		[customer, { ...customer, id: "duplicate" }],
		[{ ...customer, tin: "999999999000" }],
	])
		assert.equal(reconcileSalesInvoiceOcrCustomer(draft, customers), draft)
})

test("sales and purchase forms import the same distinct invoice line items", () => {
	const input = {
		fields: {
			invoice_number: { value: "INV-1001" },
			document_date: { value: "2026-07-28" },
			vendor_name: { value: "Exact supplier" },
		},
		tables: [
			{
				headers: ["Qty", "Unit", "Articles", "Unit Price", "Amount"],
				rows: [
					["2", "pc", "Computer monitor", "500.00", "1000.00"],
					["1", "box", "HDMI cable", "250.00", "250.00"],
				],
			},
		],
	}
	const sales = normalizeSalesInvoiceOcr(input)
	const purchase = normalizePurchaseInvoiceOcr(input)
	assert.equal(sales.lines.length, 2)
	assert.equal(sales.lines[0]?.productServiceId, "")
	assert.equal(sales.vatAmount, "")
	assert.equal(purchase.invoiceNo, "INV-1001")
	assert.equal(purchase.invoiceDate, "2026-07-28")
	assert.equal(purchase.lines[0]?.unitCost, "500.00")
	assert.equal(purchase.lines[1]?.quantity, "1")
	assert.equal(
		calculateInvoiceEditorTotals(
			sales.lines,
			{ scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" },
			[],
			0
		).vatAmount,
		"0.00"
	)
})

test("an explicitly matched non-VAT catalog item retains its invoice amount", () => {
	const input = {
		fields: {},
		tables: [
			{ headers: ["Quantity", "Description", "Unit Price"], rows: [["2", "Exempt item", "500"]] },
		],
	}
	const line = normalizeSalesInvoiceOcr(input).lines[0]!
	line.taxConfigId = "exempt"
	const totals = calculateInvoiceEditorTotals(
		[line],
		{ scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" },
		[{ id: "exempt", taxType: "vat_exempt", rate: "0" }],
		0
	)
	assert.equal(totals.vatAmount, "0.00")
	assert.equal(totals.totalAmountDue, "1000.00")
})

test("purchase VAT remains separate from unit cost and reconciles against the source", () => {
	const input = {
		fields: { total_amount: { value: "1120.00" }, vat_amount: { value: "120.00" } },
		tables: [{ headers: ["Quantity", "Description", "Unit Price"], rows: [["2", "Paper", "500"]] }],
	}
	const result = normalizePurchaseInvoiceOcr(input)
	assert.equal(result.lines[0]?.unitCost, "500.00")
	assert.equal(result.lines[0]?.taxAmount, "120.00")
	assert.equal(
		invoiceOcrAmountMismatch(
			2 * Number(result.lines[0]!.unitCost) + Number(result.lines[0]!.taxAmount),
			result.sourceAmounts.total
		),
		false
	)
	const multiple = normalizePurchaseInvoiceOcr({
		...input,
		tables: [
			{
				headers: ["Quantity", "Description", "Unit Price"],
				rows: [
					["1", "Paper", "500"],
					["1", "Ink", "500"],
				],
			},
		],
	})
	assert.equal(multiple.lines[0]?.taxAmount, "")
	assert.equal(multiple.lines[1]?.taxAmount, "")
	assert.equal(invoiceOcrAmountMismatch(1000, multiple.sourceAmounts.total), true)
})

test("purchase VAT is allocated across verified taxable lines without changing their unit costs", () => {
	const input = {
		fields: {
			vatable_sales: { value: "5000.00" },
			vat_amount: { value: "600.00" },
			total_amount_due: { value: "5600.00" },
		},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price"],
				rows: [
					["Equipment inspection", "1", "3000.00"],
					["Service report", "1", "2000.00"],
				],
			},
		],
	}
	const result = normalizePurchaseInvoiceOcr(input)
	assert.deepEqual(
		result.lines.map(line => line.taxAmount),
		["360.00", "240.00"]
	)
	assert.deepEqual(
		result.lines.map(line => line.unitCost),
		["3000.00", "2000.00"]
	)
	const total = result.lines.reduce(
		(sum, line) => sum + Number(line.quantity) * Number(line.unitCost) + Number(line.taxAmount),
		0
	)
	assert.equal(invoiceOcrAmountMismatch(total, result.sourceAmounts.total), false)
	assert.equal(
		result.lines.reduce((sum, line) => sum + Number(line.taxAmount), 0),
		600
	)
	for (const fields of [
		{
			...input.fields,
			vatable_sales: { value: "3000.00" },
			vat_exempt_sales: { value: "2000.00" },
		},
		{ ...input.fields, vat_exempt_sales: { value: "?" } },
		{ ...input.fields, vat_zero_rated_sales: { value: "100.00" } },
		{ ...input.fields, total_amount_due: { value: "5500.00" } },
	]) {
		assert.deepEqual(
			normalizePurchaseInvoiceOcr({ ...input, fields }).lines.map(line => line.taxAmount),
			["", ""]
		)
	}
	const partial = normalizePurchaseInvoiceOcr({
		...input,
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price", "VAT"],
				rows: [
					["Inspection", "1", "3000", "360"],
					["Report", "1", "2000", ""],
				],
			},
		],
	})
	assert.deepEqual(
		partial.lines.map(line => line.taxAmount),
		["360.00", ""]
	)
})

test("purchase VAT allocation preserves every source cent when shares need rounding", () => {
	const result = normalizePurchaseInvoiceOcr({
		fields: {
			vatable_sales: { value: "0.15" },
			vat_amount: { value: "0.02" },
			total_amount_due: { value: "0.17" },
		},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price"],
				rows: [
					["A", "1", "0.05"],
					["B", "1", "0.05"],
					["C", "1", "0.05"],
				],
			},
		],
	})
	assert.deepEqual(
		result.lines.map(line => line.taxAmount),
		["0.01", "0.01", "0.00"]
	)
	assert.equal(
		result.lines.reduce((sum, line) => sum + Math.round(Number(line.taxAmount) * 100), 0),
		2
	)
})

test("reconciliation prefers the amount due and blocks differences above one cent", () => {
	const source = invoiceOcrTotals({
		fields: { total_amount_due: { value: "1120" }, total_amount: { value: "1200" } },
		tables: [],
	})
	assert.equal(source.total, "1120.00")
	assert.equal(invoiceOcrAmountMismatch(1120.01, source.total), false)
	assert.equal(invoiceOcrAmountMismatch(1120.02, source.total), true)
	assert.equal(invoiceOcrAmountMismatch(1120, ""), false)
})

test("sales VAT basis is inferred only when source tax and totals reconcile", () => {
	const lines = normalizeSalesInvoiceOcr({
		fields: {},
		tables: [{ headers: ["Quantity", "Description", "Unit Price"], rows: [["2", "Paper", "500"]] }],
	}).lines
	assert.deepEqual(inferInvoiceOcrTax(lines, { total: "1120.00", vat: "120.00" }), {
		priceBasis: "exclusive",
		rate: 0.12,
	})
	assert.equal(inferInvoiceOcrTax(lines, { total: "1120.00", vat: "" }), null)
	assert.equal(inferInvoiceOcrTax(lines, { total: "1500.00", vat: "120.00" }), null)
})

test("sales tax inference rejects mixed, unreadable and inconsistent printed tax bases", () => {
	const input = {
		fields: {
			vatable_sales: { value: "1000.00" },
			vat_exempt_sales: { value: "0.00" },
			vat_zero_rated_sales: { value: "0.00" },
		},
		tables: [{ headers: ["Quantity", "Description", "Unit Price"], rows: [["2", "Paper", "500"]] }],
	}
	const lines = normalizeSalesInvoiceOcr(input).lines
	const source = { total: "1120.00", vat: "120.00" }
	assert.deepEqual(inferInvoiceOcrTax(lines, source, input), {
		priceBasis: "exclusive",
		rate: 0.12,
	})
	for (const fields of [
		{ ...input.fields, vat_exempt_sales: { value: "100.00" } },
		{ ...input.fields, vat_zero_rated_sales: { value: "100.00" } },
		{ ...input.fields, vat_exempt_sales: { value: "?" } },
		{ ...input.fields, vat_zero_rated_sales: { value: "unreadable" } },
		{ ...input.fields, vatable_sales: { value: "900.00" } },
		{ ...input.fields, vatable_sales: { value: "?" } },
	])
		assert.equal(inferInvoiceOcrTax(lines, source, { ...input, fields }), null)
	const inclusiveLines = lines.map(line => ({ ...line, unitPrice: "560.00" }))
	assert.deepEqual(inferInvoiceOcrTax(inclusiveLines, source, input), {
		priceBasis: "inclusive",
		rate: 0.12,
	})
	assert.equal(
		inferInvoiceOcrTax(inclusiveLines, source, {
			...input,
			fields: { ...input.fields, vatable_sales: { value: "1120.00" } },
		}),
		null
	)
})

test("the selected invoice tax and price basis override stale line settings", () => {
	const line = normalizeSalesInvoiceOcr({
		fields: {},
		tables: [
			{ headers: ["Quantity", "Description", "Unit Price"], rows: [["1", "Paper", "1000"]] },
		],
	}).lines[0]!
	line.taxConfigId = "vat"
	line.vatInclusive = true
	const taxes = [
		{ id: "vat", taxType: "vatable" as const, rate: "0.12" },
		{ id: "non-vat", taxType: "non_vat" as const, rate: "0" },
	]
	const adjustments = { scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" }
	const nonVat = calculateInvoiceEditorTotals([line], adjustments, taxes, 0, {
		taxConfigId: "non-vat",
		priceBasis: "inclusive",
	})
	assert.equal(nonVat.vatAmount, "0.00")
	assert.equal(nonVat.totalAmountDue, "1000.00")
	const exclusive = calculateInvoiceEditorTotals([line], adjustments, taxes, 0, {
		taxConfigId: "vat",
		priceBasis: "exclusive",
	})
	assert.equal(exclusive.vatAmount, "120.00")
	assert.equal(exclusive.totalAmountDue, "1120.00")
})

test("scanned service descriptions, combined quantity/unit and zero prices survive both forms", () => {
	const description = "Site inspection and report\nCovering the October maintenance visit"
	const input = {
		fields: {},
		tables: [
			{
				headers: ["Nature of Service", "QTY. / UNIT", "Unit Price (PHP)", "Amount"],
				rows: [
					[description, "2 hrs", "0.00", "0.00"],
					["VAT-Exempt Sales", "", "", "0.00"],
				],
			},
		],
	}
	const sales = normalizeSalesInvoiceOcr(input).lines
	const purchase = normalizePurchaseInvoiceOcr(input).lines
	assert.equal(sales.length, 1)
	assert.equal(sales[0]?.description, description)
	assert.equal(sales[0]?.productServiceId, "")
	assert.equal(sales[0]?.quantity, "2")
	assert.equal(sales[0]?.unit, "hrs")
	assert.equal(sales[0]?.unitPrice, "0.00")
	assert.equal(purchase[0]?.description, description)
	assert.equal(purchase[0]?.unitCost, "0.00")
})

test("buyer and seller field aliases stay separate and recognize printed field labels", () => {
	const input = {
		fields: {
			"Buyer Name": { value: "Scanned Buyer" },
			"buyerTIN": { value: "123-456-789-000" },
			"buyer_address": { value: "Scanned buyer address" },
			"seller_name": { value: "Scanned Seller" },
			"seller_tin": { value: "987-654-321-000" },
			"seller_address": { value: "Scanned seller address" },
			"document_number": { value: "SVC-2026-105" },
			"invoice_date": { value: "22 October 2026" },
		},
		tables: [],
	}
	const sales = normalizeSalesInvoiceOcr(input)
	const purchase = normalizePurchaseInvoiceOcr(input)
	assert.equal(sales.customerName, "Scanned Buyer")
	assert.equal(sales.customerTin, "123-456-789-000")
	assert.equal(sales.customerAddress, "Scanned buyer address")
	assert.equal(purchase.supplierName, "Scanned Seller")
	assert.equal(purchase.supplierTin, "987-654-321-000")
	assert.equal(purchase.supplierAddress, "Scanned seller address")
	assert.equal(sales.invoiceNumber, "SVC-2026-105")
	assert.equal(purchase.invoiceNo, "SVC-2026-105")
	assert.equal(sales.transactionDate, "2026-10-22")
	assert.equal(purchase.invoiceDate, "2026-10-22")
	assert.equal(
		invoiceOcrField(
			{ fields: { ...input.fields, customer_name: { value: "Reviewed buyer" } }, tables: [] },
			"customer_name",
			"buyer_name"
		),
		"Reviewed buyer"
	)
})

test("a labeled service without a table stays a custom line without invented quantity or price", () => {
	const input = {
		fields: {
			nature_of_service: { value: "Custom engineering consultation" },
			total_amount: { value: "1500.00" },
		},
		tables: [],
	}
	const sales = normalizeSalesInvoiceOcr(input).lines[0]!
	assert.equal(sales.description, "Custom engineering consultation")
	assert.equal(sales.productServiceId, "")
	assert.equal(sales.quantity, "")
	assert.equal(sales.unitPrice, "")
	assert.equal(sales.unit, "")
	assert.equal(normalizePurchaseInvoiceOcr(input).lines[0]?.description, sales.description)
})

test("unreadable or invalid amounts remain empty and are flagged for review", () => {
	const input = {
		fields: { total_amount: { value: "O.OO" }, vat_amount: { value: "unknown" } },
		tables: [
			{ headers: ["Description", "Qty", "Unit Price"], rows: [["Custom service", "-1", "?"]] },
		],
	}
	assert.equal(invoiceOcrHasUnreadableAmounts(input), true)
	assert.deepEqual(invoiceOcrTotals(input), { total: "", vat: "" })
	assert.equal(invoiceOcrLines(input)[0]?.quantity, "")
	assert.equal(invoiceOcrLines(input)[0]?.unitPrice, "")
	assert.equal(
		invoiceOcrHasUnreadableAmounts({ fields: { vat_amount: { value: "0.00" } }, tables: [] }),
		false
	)
})

test("canonical single-service fields from the parser populate description, quantity and unit price", () => {
	const input = {
		fields: {
			description: { value: "Quarterly equipment inspection\nIncluding the signed service report" },
			quantity: { value: "2" },
			unit_price: { value: "1,250.00" },
		},
		tables: [],
	}
	assert.deepEqual(invoiceOcrLines(input), [
		{
			description: input.fields.description.value,
			quantity: "2",
			unit: "",
			unitPrice: "1250.00",
		},
	])
	assert.equal(normalizeSalesInvoiceOcr(input).lines[0]?.productServiceId, "")
	assert.equal(normalizePurchaseInvoiceOcr(input).lines[0]?.unitCost, "1250.00")
	for (const name of ["Description of Service", "Description of Services"]) {
		assert.equal(
			invoiceOcrLines({
				fields: {},
				tables: [{ headers: [name, "Qty", "Rate"], rows: [["Inspection", "1", "100"]] }],
			})[0]?.description,
			"Inspection"
		)
	}
})

test("document type and payment terms come from explicit source wording", () => {
	const result = normalizeSalesInvoiceOcr({
		fields: {
			terms: { value: "Net 30" },
			due_date: { value: "2026-11-21" },
		},
		tables: [],
		extractedText: "Example Services Ltd.\nSERVICE INVOICE\nInvoice No. SVC-105",
	})
	assert.equal(result.documentType, "service_invoice")
	assert.equal(result.salesType, "credit")
	assert.equal(result.dueDate, "2026-11-21")
	const cash = normalizeSalesInvoiceOcr({
		fields: { invoice_type: { value: "sales_invoice" } },
		tables: [],
		extractedText: "CASH SALES",
	})
	assert.equal(cash.documentType, "sales_invoice")
	assert.equal(cash.salesType, "cash")
})

test("missing or conflicting invoice and payment headings require confirmation", () => {
	const missing = normalizeSalesInvoiceOcr({
		fields: { due_date: { value: "2026-11-21" } },
		tables: [],
	})
	assert.equal(missing.documentType, null)
	assert.equal(missing.salesType, null)
	const conflicting = normalizeSalesInvoiceOcr({
		fields: {},
		tables: [],
		extractedText: "SALES INVOICE\nSERVICE INVOICE\nCASH SALES\nCHARGE SALES",
	})
	assert.equal(conflicting.documentType, null)
	assert.equal(conflicting.salesType, null)
})

test("OCR does not join adjacent price and amount cells into a million-peso unit price", () => {
	assert.equal(parseInvoiceOcrNumber("177 1113"), null)
	assert.equal(parseInvoiceOcrNumber("177 1,113"), null)
	assert.equal(parseInvoiceOcrNumber("2 064.00"), 2064)
	assert.equal(parseInvoiceOcrNumber("₱ 2 064.00"), 2064)
	const line = normalizeSalesInvoiceOcr({
		fields: {},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price", "Amount"],
				rows: [["Handwritten meat item", "?", "177 1113", "?"]],
			},
		],
	}).lines[0]!
	assert.equal(line.quantity, "")
	assert.equal(line.unitPrice, "")
	const readableAmount = normalizeSalesInvoiceOcr({
		fields: {},
		tables: [
			{
				headers: ["Description", "Qty", "Unit Price", "Amount"],
				rows: [["Handwritten meat item", "6.290", "177 1113", "1113"]],
			},
		],
	}).lines[0]!
	assert.equal(readableAmount.quantity, "6.29")
	assert.equal(readableAmount.unitPrice, "")
	assert.equal(readableAmount.sourceAmount, "1113.00")
	const totals = calculateInvoiceEditorTotals(
		[line],
		{
			scPwdDiscount: "0",
			withholdingTax: "0",
			additionalVat: "0",
		},
		[],
		0
	)
	assert.equal(totals.isComplete, false)
	assert.equal(totals.lines[0]?.totalAmount, "")
	assert.equal(totals.totalAmountDue, "")
})

const calculationTaxes = [
	{ id: "vat", taxType: "vatable" as const, rate: "0.12" },
	{ id: "non-vat", taxType: "non_vat" as const, rate: "0" },
	{ id: "exempt", taxType: "vat_exempt" as const, rate: "0" },
]
const noAdjustments = { scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" }

function calculatedLine(quantity: string, unitPrice: string, discountAmount = "0") {
	return createSalesInvoiceEditorLine({ quantity, unitPrice, discountAmount, taxConfigId: "vat" })
}

test("VAT-inclusive and exclusive entry produce the same economic amount without adding VAT twice", () => {
	for (const [priceBasis, unitPrice] of [
		["inclusive", "112"],
		["exclusive", "100"],
	] as const) {
		const totals = calculateInvoiceEditorTotals(
			[calculatedLine("1", unitPrice)],
			// A previously populated Add VAT display is never another charge.
			{ ...noAdjustments, additionalVat: "12" },
			calculationTaxes,
			0,
			{ taxConfigId: "vat", priceBasis }
		)
		assert.equal(totals.isComplete, true)
		assert.equal(totals.totalSalesVatInclusive, "112.00")
		assert.equal(totals.lessVat, "12.00")
		assert.equal(totals.amountNetOfVat, "100.00")
		assert.equal(totals.vatAmount, "12.00")
		assert.equal(totals.additionalVat, "12.00")
		assert.equal(totals.netAmount, "112.00")
		assert.equal(totals.totalAmountDue, "112.00")
		assert.equal(totals.lines[0]?.totalAmount, "112.00")
	}
})

test("VAT-inclusive trade discount removes its VAT portion and is deducted once", () => {
	const totals = calculateInvoiceEditorTotals(
		[calculatedLine("2", "112", "22.40")],
		noAdjustments,
		calculationTaxes,
		0,
		{ taxConfigId: "vat", priceBasis: "inclusive" }
	)
	assert.equal(totals.isComplete, true)
	assert.equal(totals.totalSalesVatInclusive, "224.00")
	assert.equal(totals.lessVat, "24.00")
	assert.equal(totals.amountNetOfVat, "200.00")
	assert.equal(totals.lineDiscount, "22.40")
	assert.equal(totals.discountBase, "20.00")
	assert.equal(totals.scPwdDiscount, "0.00")
	assert.equal(totals.vatableSales, "180.00")
	assert.equal(totals.vatAmount, "21.60")
	assert.equal(totals.lines[0]?.totalAmount, "201.60")
	assert.equal(totals.totalAmountDue, "201.60")
})

test("NON-VAT discount and eligible PWD discount keep VAT removal distinct from discount", () => {
	const nonVat = calculateInvoiceEditorTotals(
		[calculatedLine("2", "100", "20")],
		noAdjustments,
		calculationTaxes,
		0,
		{ taxConfigId: "non-vat", priceBasis: "inclusive", sellerIsNonVat: true }
	)
	assert.equal(nonVat.isComplete, true)
	assert.equal(nonVat.totalSalesVatInclusive, "200.00")
	assert.equal(nonVat.discountBase, "20.00")
	assert.equal(nonVat.lessVat, "0.00")
	assert.equal(nonVat.vatAmount, "0.00")
	assert.equal(nonVat.totalAmountDue, "180.00")
	const pwd = calculateInvoiceEditorTotals(
		[{ ...calculatedLine("1", "112"), vatExemptionRate: "0.12" }],
		{ ...noAdjustments, scPwdDiscount: "20", additionalVat: "12" },
		calculationTaxes,
		0,
		{ taxConfigId: "exempt", priceBasis: "inclusive", statutoryDiscountEligible: true }
	)
	assert.equal(pwd.isComplete, true)
	assert.equal(pwd.totalSalesVatInclusive, "112.00")
	assert.equal(pwd.lessVat, "12.00")
	assert.equal(pwd.amountNetOfVat, "100.00")
	assert.equal(pwd.discountBase, "20.00")
	assert.equal(pwd.scPwdDiscount, "20.00")
	assert.equal(pwd.lines[0]?.discountAmount, "32.00")
	assert.equal(pwd.lines[0]?.statutoryDiscount, "20.00")
	assert.equal(pwd.vatAmount, "0.00")
	assert.equal(pwd.totalAmountDue, "80.00")
})

test("withholding reduces cash due without changing sales or output VAT", () => {
	const totals = calculateInvoiceEditorTotals(
		[calculatedLine("1", "112")],
		{ ...noAdjustments, withholdingTax: "2" },
		calculationTaxes,
		0,
		{ taxConfigId: "vat", priceBasis: "inclusive" }
	)
	assert.equal(totals.isComplete, true)
	assert.equal(totals.vatableSales, "100.00")
	assert.equal(totals.vatAmount, "12.00")
	assert.equal(totals.netAmount, "112.00")
	assert.equal(totals.withholdingTax, "2.00")
	assert.equal(totals.totalAmountDue, "110.00")
})

test("incomplete or invalid quantity, price and tax never become a zero-value invoice", () => {
	for (const line of [
		calculatedLine("", "100"),
		calculatedLine("0", "100"),
		calculatedLine("1", ""),
		calculatedLine("1", "177 1113"),
		calculatedLine("1", "100", "101"),
	]) {
		const totals = calculateInvoiceEditorTotals([line], noAdjustments, calculationTaxes, 0, {
			taxConfigId: "vat",
			priceBasis: "inclusive",
		})
		assert.equal(totals.isComplete, false)
		assert.ok(totals.errors.length > 0)
		assert.equal(totals.totalAmountDue, "")
		assert.equal(totals.lines[0]?.totalAmount, "")
	}
	const missingTax = calculateInvoiceEditorTotals(
		[calculatedLine("1", "100")],
		noAdjustments,
		[],
		0,
		{ taxConfigId: "", priceBasis: "inclusive" }
	)
	assert.equal(missingTax.isComplete, false)
	assert.match(missingTax.errors.join(" "), /tax treatment/i)
	assert.equal(missingTax.totalAmountDue, "")
})

test("fractional quantity is rounded per line and a handwritten total difference stays visible", () => {
	const source = invoiceOcrSummaryAmounts({
		fields: { total_amount_due: { value: "2064.00" } },
		tables: [],
	})
	const totals = calculateInvoiceEditorTotals(
		[calculatedLine("6.290", "177"), calculatedLine("3", "167"), calculatedLine("3", "150")],
		noAdjustments,
		calculationTaxes,
		0,
		{ taxConfigId: "non-vat", priceBasis: "exclusive", sellerIsNonVat: true }
	)
	assert.equal(totals.isComplete, true)
	assert.deepEqual(
		totals.lines.map(line => line.totalAmount),
		["1113.33", "501.00", "450.00"]
	)
	assert.equal(totals.totalAmountDue, "2064.33")
	assert.deepEqual(invoiceOcrSummaryDifferences(totals, source), [
		{
			label: "Total amount due",
			source: "2064.00",
			calculated: "2064.33",
			difference: "0.33",
		},
	])
	assert.equal(Number(totals.lines[0]?.quantity), 6.29)
	assert.equal(totals.lines[0]?.unitPrice, "177.00")
})

test("reconciliation checks every detected summary field independently and omits unknown values", () => {
	const totals = calculateInvoiceEditorTotals(
		[calculatedLine("2", "112", "22.40")],
		{ ...noAdjustments, withholdingTax: "2" },
		calculationTaxes,
		0,
		{ taxConfigId: "vat", priceBasis: "inclusive" }
	)
	const source = invoiceOcrSummaryAmounts({
		fields: {
			total_amount_due: { value: "199.60" },
			vat_amount: { value: "21.60" },
			total_sales_vat_inclusive: { value: "224.00" },
			less_vat: { value: "24.00" },
			amount_net_of_vat: { value: "200.00" },
			discount_amount: { value: "20.00" },
			additional_vat: { value: "21.60" },
			withholding_tax: { value: "2.00" },
			vatable_sales: { value: "180.00" },
			vat_exempt_sales: { value: "0.00" },
			vat_zero_rated_sales: { value: "0.00" },
		},
		tables: [],
	})
	assert.deepEqual(invoiceOcrSummaryDifferences(totals, source), [])
	for (const [key, label] of [
		["total", "Total amount due"],
		["vat", "VAT amount"],
		["totalSales", "Total sales"],
		["lessVat", "Less: VAT"],
		["netOfVat", "Net of VAT"],
		["discount", "Discount"],
		["additionalVat", "Add: VAT"],
		["withholding", "Withholding tax"],
		["vatableSales", "VATable sales"],
		["vatExemptSales", "VAT-exempt sales"],
		["vatZeroRatedSales", "Zero-rated sales"],
	] as const) {
		const differences = invoiceOcrSummaryDifferences(totals, { ...source, [key]: "1.00" })
		assert.equal(differences.length, 1)
		assert.equal(differences[0]?.label, label)
	}
	const unknown = invoiceOcrSummaryAmounts({
		fields: { total_amount_due: { value: "199.60" }, additional_vat: { value: "?" } },
		tables: [],
	})
	assert.equal(unknown.additionalVat, "")
	assert.equal(unknown.withholding, "")
	assert.deepEqual(invoiceOcrSummaryDifferences(totals, unknown), [])
	assert.deepEqual(invoiceOcrSummaryDifferences({ ...totals, isComplete: false }, source), [])
})

test("gross sales never stand in for amount due after discount, and generic discount remains distinct from SC metadata", () => {
	const totals = calculateInvoiceEditorTotals(
		[calculatedLine("2", "112", "22.40")],
		noAdjustments,
		calculationTaxes,
		0,
		{ taxConfigId: "vat", priceBasis: "inclusive" }
	)
	const source = invoiceOcrSummaryAmounts({
		fields: {
			total_sales_vat_inclusive: { value: "224.00" },
			discount_amount: { value: "20.00" },
			sc_pwd_discount: { value: "0.00" },
		},
		tables: [],
	})
	assert.equal(source.total, "")
	assert.equal(source.totalSales, "224.00")
	assert.equal(source.discount, "20.00")
	assert.equal(totals.totalAmountDue, "201.60")
	assert.deepEqual(invoiceOcrSummaryDifferences(totals, source), [])
})

test("summary reconciliation shows every cent difference instead of claiming an exact match", () => {
	const source = invoiceOcrSummaryAmounts({
		fields: { total_amount_due: { value: "112.00" } },
		tables: [],
	})
	const computed = calculateInvoiceEditorTotals(
		[createSalesInvoiceEditorLine({ quantity: "1", unitPrice: "112.01", taxConfigId: "non-vat" })],
		{ scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" },
		[{ id: "non-vat", taxType: "non_vat", rate: "0" }],
		0,
		{ taxConfigId: "non-vat", priceBasis: "exclusive", sellerIsNonVat: true }
	)
	assert.equal(computed.isComplete, true)
	assert.deepEqual(invoiceOcrSummaryDifferences(computed, source), [
		{ label: "Total amount due", source: "112.00", calculated: "112.01", difference: "0.01" },
	])
})

test("a matching amount due cannot hide a wrong VAT sales bucket, while unknown buckets remain unchecked", () => {
	const totals = calculateInvoiceEditorTotals(
		[calculatedLine("1", "112")],
		noAdjustments,
		calculationTaxes,
		0,
		{ taxConfigId: "vat", priceBasis: "inclusive" }
	)
	const source = invoiceOcrSummaryAmounts({
		fields: {
			total_amount_due: { value: "112.00" },
			vatable_sales: { value: "101.00" },
			vat_exempt_sales: { value: "0.00" },
			vat_zero_rated_sales: { value: "0.00" },
		},
		tables: [],
	})
	assert.deepEqual(invoiceOcrSummaryDifferences(totals, source), [
		{ label: "VATable sales", source: "101.00", calculated: "100.00", difference: "-1.00" },
	])
	assert.deepEqual(
		invoiceOcrSummaryDifferences(
			{
				...totals,
				vatableSales: undefined,
				vatExemptSales: undefined,
				vatZeroRatedSales: undefined,
			},
			source
		),
		[]
	)
	for (const key of ["vatable_sales", "vat_exempt_sales", "vat_zero_rated_sales"]) {
		assert.equal(
			invoiceOcrHasUnreadableAmounts({ fields: { [key]: { value: "?" } }, tables: [] }),
			true
		)
		assert.equal(
			invoiceOcrHasUnreadableAmounts({ fields: { [key]: { value: "0.00" } }, tables: [] }),
			false
		)
	}
})
