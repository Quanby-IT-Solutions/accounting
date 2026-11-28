import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "packages/contracts/src/invoice-calculation.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{ module, exports: module.exports }
)
const { calculateInvoiceAmounts, parseInvoiceMoneyCents } = module.exports
const buckets = ["vatableSales", "vatAmount", "vatExemptSales", "vatZeroRatedSales"]
const mixedLines = vatInclusive => [
	{
		quantity: "1",
		unitPrice: vatInclusive ? "1120.00" : "1000.00",
		taxType: "vatable",
		taxRate: "0.12",
		vatInclusive,
	},
	{ quantity: "1", unitPrice: "500.00", taxType: "vat_exempt", taxRate: "0", vatInclusive: true },
	{ quantity: "1", unitPrice: "200.00", taxType: "zero_rated", taxRate: "0", vatInclusive: true },
]

for (const inclusive of [true, false]) {
	test(`mixed sales separate the VAT base from VAT for ${inclusive ? "inclusive" : "exclusive"} prices`, () => {
		const totals = calculateInvoiceAmounts({ lines: mixedLines(inclusive) })
		assert.equal(totals.isComplete, true)
		assert.deepEqual(
			buckets.map(key => totals[key]),
			["1000.00", "120.00", "500.00", "200.00"]
		)
		assert.equal(totals.totalAmountDue, "1820.00")
		assert.equal(
			buckets.reduce((sum, key) => sum + parseInvoiceMoneyCents(totals[key]), 0n),
			parseInvoiceMoneyCents(totals.netAmount)
		)
	})
}

test("mixed sales keep each category's discount and keep withholding separate from sales", () => {
	const discounts = ["112.00", "50.00", "20.00"]
	const totals = calculateInvoiceAmounts({
		lines: mixedLines(true).map((line, index) => ({ ...line, discountAmount: discounts[index] })),
		withholdingTax: "20.00",
	})
	assert.equal(totals.isComplete, true)
	assert.deepEqual(
		buckets.map(key => totals[key]),
		["900.00", "108.00", "450.00", "180.00"]
	)
	assert.equal(totals.netAmount, "1638.00")
	assert.equal(totals.totalAmountDue, "1618.00")
})

test("cent rounding keeps a VATable line classified even when rounded VAT is zero", () => {
	const totals = calculateInvoiceAmounts({
		lines: mixedLines(true).map((line, index) => ({ ...line, unitPrice: index ? "0.01" : "0.03" })),
	})
	assert.equal(totals.isComplete, true)
	assert.deepEqual(
		buckets.map(key => totals[key]),
		["0.03", "0.00", "0.01", "0.01"]
	)
	assert.equal(totals.totalAmountDue, "0.05")
})

test("unconfirmed mixed tax facts remain pending instead of producing a zero tax breakdown", () => {
	const totals = calculateInvoiceAmounts({
		lines: mixedLines(true).map((line, index) =>
			index === 0 ? { ...line, taxType: undefined } : line
		),
	})
	assert.equal(totals.isComplete, false)
	assert.deepEqual(
		buckets.map(key => totals[key]),
		["", "", "", ""]
	)
})

test("mixed tax entry does not allow a NON-VAT seller to charge VAT or make a zero-rated VAT sale", () => {
	const totals = calculateInvoiceAmounts({ sellerIsNonVat: true, lines: mixedLines(true) })
	assert.equal(totals.isComplete, false)
	assert.match(
		totals.errors.join(" "),
		/NON-VAT seller cannot charge VAT or issue a zero-rated VAT sale/
	)
})
