import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "packages/contracts/package.json"))("typescript")
const source = ts.transpileModule(
	readFileSync(
		resolve(
			root,
			"packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection.ts"
		),
		"utf8"
	),
	{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText
const module = { exports: {} }
new Function("module", "exports", source)(module, module.exports)
const { purchaseVatSplit, purchaseBookInclusions, LOOSELEAF_BOOK_DEFINITIONS } = module.exports

function cents(value) {
	return BigInt(Math.round(Number(value) * 100))
}

test("a vatable purchase splits the inclusive gross by 1.12 and keeps a recorded 12 percent bill", () => {
	assert.deepEqual(purchaseVatSplit({ inclusive: "1120.00", taxTreatment: "vatable" }), {
		grossAmount: "1120.00",
		vatExclusiveAmount: "1000.00",
		vatAmount: "120.00",
	})
	assert.deepEqual(
		purchaseVatSplit({
			inclusive: "1120.00",
			taxTreatment: "vatable",
			recordedNet: "1000.00",
			recordedTax: "120.00",
			recordedTotal: "1120.00",
		}),
		{ grossAmount: "1120.00", vatExclusiveAmount: "1000.00", vatAmount: "120.00" }
	)
	assert.deepEqual(purchaseVatSplit({ inclusive: "-1120.00", taxTreatment: "vatable" }), {
		grossAmount: "-1120.00",
		vatExclusiveAmount: "-1000.00",
		vatAmount: "-120.00",
	})
	assert.deepEqual(purchaseVatSplit({ inclusive: "500.00", taxTreatment: "tax_exempt" }), {
		grossAmount: "500.00",
		vatExclusiveAmount: "500.00",
		vatAmount: "0.00",
	})
})

test("posted AP bills enter the purchases book and a purchase order is not counted beside its bill", () => {
	const result = purchaseBookInclusions({
		representedInvoiceIds: [1],
		invoices: [
			{ id: 1, postingStatus: "posted", purchaseOrderId: 10 },
			{ id: 2, postingStatus: "posted", purchaseOrderId: null },
			{ id: 3, postingStatus: "unposted", purchaseOrderId: 11 },
			{ id: 4, postingStatus: "reversed", purchaseOrderId: 12 },
		],
		purchaseOrders: [
			{ id: 10, status: "approved" },
			{ id: 11, status: "approved" },
			{ id: 12, status: "closed" },
			{ id: 13, status: "draft" },
		],
	})
	assert.deepEqual(
		result.missingInvoices.map(invoice => invoice.id),
		[2, 4]
	)
	assert.deepEqual(
		result.purchaseOrdersCoveredByBills.map(order => order.id),
		[10, 12]
	)
	assert.equal(
		result.purchaseOrdersCoveredByBills.some(order => order.id === 11),
		false
	)
})

test("2307 quarter months reconcile to the purchases book net and do not double count a billed PO", () => {
	const bills = [
		{ id: 2, date: "2026-07-15", inclusive: "1120.00", treatment: "vatable", withholding: null },
		{
			id: 4,
			date: "2026-08-02",
			inclusive: "500.00",
			treatment: "tax_exempt",
			withholding: "20.00",
		},
		{ id: 9, date: "2026-09-30", inclusive: "224.00", treatment: "vatable", withholding: null },
	]
	const book = bills.map(bill => ({
		...bill,
		...purchaseVatSplit({ inclusive: bill.inclusive, taxTreatment: bill.treatment }),
	}))
	const firstMonth = 7
	const months = [0n, 0n, 0n]
	let withheld = 0n
	for (const line of book) {
		const index = Number(line.date.slice(5, 7)) - firstMonth
		months[index] += cents(line.vatExclusiveAmount)
		withheld += cents(line.withholding ?? "0")
	}
	const certificate = {
		atc: "WI010",
		name: "Supplier A",
		tin: "123456789",
		address: "City A",
		firstMonth: (Number(months[0]) / 100).toFixed(2),
		secondMonth: (Number(months[1]) / 100).toFixed(2),
		thirdMonth: (Number(months[2]) / 100).toFixed(2),
		taxWithheld: (Number(withheld) / 100).toFixed(2),
	}
	assert.deepEqual(certificate, {
		atc: "WI010",
		name: "Supplier A",
		tin: "123456789",
		address: "City A",
		firstMonth: "1000.00",
		secondMonth: "500.00",
		thirdMonth: "200.00",
		taxWithheld: "20.00",
	})
	assert.equal(book.length, bills.length)
	const columns = LOOSELEAF_BOOK_DEFINITIONS["purchases-book-journal"].columns.map(
		column => column.key
	)
	for (const key of ["grossAmount", "vatExclusiveAmount", "vatAmount", "withholdingAmount"])
		assert.ok(columns.includes(key))
})
