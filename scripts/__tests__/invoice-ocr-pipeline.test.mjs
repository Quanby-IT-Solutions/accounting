import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "package.json"))
const ts = require("typescript")
const modules = new Map()

// Exercise the actual parser and both form adapters together, without a database
// or native OCR installation. These fixtures represent measured OCR boxes.
function sourceModule(path) {
	if (modules.has(path)) return modules.get(path).exports
	const module = { exports: {} }
	modules.set(path, module)
	const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	vm.runInNewContext(
		compiled,
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "@repo/contracts/invoice-calculation")
					return sourceModule(resolve(root, "packages/contracts/src/invoice-calculation.ts"))
				assert.ok(name.startsWith("."), `Unexpected runtime dependency: ${name}`)
				return sourceModule(resolve(dirname(path), `${name.replace(/\.js$/, "")}.ts`))
			},
			Date,
			console,
		},
		{ filename: path }
	)
	return module.exports
}

const { parsePaddleOcrResult } = sourceModule(
	resolve(root, "apps/backend/src/modules/ocr/paddleocr-extractor.ts")
)
const { normalizeSalesInvoiceOcr } = sourceModule(
	resolve(root, "apps/web/features/sales-invoice-official-receipt/lib/sales-invoice-form-model.ts")
)
const { normalizePurchaseInvoiceOcr } = sourceModule(
	resolve(root, "apps/web/features/accounts-payable/lib/purchase-invoice-ocr.ts")
)
const plain = value => JSON.parse(JSON.stringify(value))

function box(text, left, top, width = 250) {
	return {
		text,
		confidence: 0.99,
		box: [
			[left, top],
			[left + width, top],
			[left + width, top + 25],
			[left, top + 25],
		],
	}
}

function recognizedInvoice(date = "2026-11-02") {
	return {
		schemaVersion: 1,
		engine: "paddleocr",
		width: 1500,
		height: 2000,
		warnings: [],
		lines: [
			box("SALES INVOICE", 100, 100, 400),
			box("SOLD BY", 100, 200),
			box("Cedar Supply Co.", 100, 240, 400),
			box("123 Cedar Street, Sample City", 100, 280, 600),
			box("TIN: 123-456-789-000", 100, 320, 400),
			box("BILL TO", 100, 420),
			box("Acacia Buyer Ltd.", 100, 460, 400),
			box("456 Acacia Avenue, Demo City", 100, 500, 600),
			box("TIN: 987-654-321-000", 100, 540, 400),
			box("Invoice # SI-0042", 950, 420, 400),
			box(`Invoice Date: ${date}`, 950, 480, 450),
			box("QTY", 100, 700, 70),
			box("UNIT", 240, 700, 70),
			box("DESCRIPTION", 390, 700, 250),
			box("UNIT PRICE", 950, 700, 180),
			box("AMOUNT", 1250, 700, 170),
			box("2", 100, 780, 30),
			box("pcs", 240, 780, 70),
			box("Paper", 390, 780, 250),
			box("350.00", 970, 780, 130),
			box("700.00", 1270, 780, 130),
			box("3", 100, 860, 30),
			box("pcs", 240, 860, 70),
			box("Pens", 390, 860, 250),
			box("100.00", 970, 860, 130),
			box("300.00", 1270, 860, 130),
			box("VATable Sales", 850, 1040, 250),
			box("1,000.00", 1250, 1040, 170),
			box("VAT (12%)", 850, 1120, 250),
			box("120.00", 1250, 1120, 170),
			box("TOTAL AMOUNT DUE", 850, 1200, 350),
			box("1,120.00", 1250, 1200, 170),
		],
	}
}

function rotateDocument(raw, turns) {
	const { width, height } = raw
	return {
		...raw,
		width: turns % 2 ? height : width,
		height: turns % 2 ? width : height,
		lines: raw.lines.map(line => ({
			...line,
			box: line.box.map(([x, y]) =>
				turns === 1
					? [height - y, x]
					: turns === 2
						? [width - x, height - y]
						: turns === 3
							? [y, width - x]
							: [x, y]
			),
		})),
	}
}

for (const turns of [0, 1, 2, 3]) {
	test(`recognized invoice at ${turns * 90} degrees fills both forms with the same line items`, () => {
		const raw = rotateDocument(recognizedInvoice(), turns)
		const sales = normalizeSalesInvoiceOcr(parsePaddleOcrResult(raw, "invoices"))
		const purchase = normalizePurchaseInvoiceOcr(parsePaddleOcrResult(raw, "purchase-invoices"))
		assert.equal(sales.invoiceNumber, "SI-0042")
		assert.equal(purchase.invoiceNo, "SI-0042")
		assert.equal(sales.transactionDate, "2026-11-02")
		assert.equal(purchase.invoiceDate, "2026-11-02")
		assert.equal(sales.customerName, "Acacia Buyer Ltd.")
		assert.equal(sales.customerTin, "987-654-321-000")
		assert.equal(purchase.supplierName, "Cedar Supply Co.")
		assert.equal(purchase.supplierTin, "123-456-789-000")
		assert.equal(sales.totalAmountDue, "1120.00")
		assert.equal(sales.vatAmount, "120.00")
		assert.deepEqual(plain(purchase.sourceAmounts), { total: "1120.00", vat: "120.00" })
		assert.deepEqual(
			plain(
				sales.lines.map(({ description, quantity, unitPrice }) => ({
					description,
					quantity,
					unitPrice,
				}))
			),
			[
				{ description: "Paper", quantity: "2", unitPrice: "350.00" },
				{ description: "Pens", quantity: "3", unitPrice: "100.00" },
			]
		)
		assert.deepEqual(
			plain(
				purchase.lines.map(({ description, quantity, unitCost }) => ({
					description,
					quantity,
					unitCost,
				}))
			),
			[
				{ description: "Paper", quantity: "2", unitCost: "350.00" },
				{ description: "Pens", quantity: "3", unitCost: "100.00" },
			]
		)
	})
}

test("an ambiguous recognized date remains flagged for review in both invoice forms", () => {
	const raw = recognizedInvoice("03/04/2026")
	const sales = normalizeSalesInvoiceOcr(parsePaddleOcrResult(raw, "invoices"))
	const purchase = normalizePurchaseInvoiceOcr(parsePaddleOcrResult(raw, "purchase-invoices"))
	assert.equal(sales.transactionDate, "")
	assert.equal(purchase.invoiceDate, "")
	assert.equal(sales.dateNeedsReview, true)
	assert.equal(purchase.dateNeedsReview, true)
	assert.equal(sales.invoiceNumber, "SI-0042")
})
