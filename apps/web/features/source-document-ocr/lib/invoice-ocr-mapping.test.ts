import assert from "node:assert/strict"
import test from "node:test"

import { normalizePurchaseInvoiceOcr } from "../../accounts-payable/lib/purchase-invoice-ocr"
import {
	calculateInvoiceEditorTotals,
	inferInvoiceOcrTax,
	normalizeSalesInvoiceOcr,
} from "../../sales-invoice-official-receipt/lib/sales-invoice-form-model"
import {
	invoiceOcrAmountMismatch,
	invoiceOcrLines,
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
		{ description: "Computer monitor", quantity: "2", unit: "", unitPrice: "500.00" },
		{ description: "HDMI cable", quantity: "1", unit: "", unitPrice: "250.00" },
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
