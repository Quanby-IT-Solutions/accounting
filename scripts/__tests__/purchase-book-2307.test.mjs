import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "packages/contracts/package.json"))("typescript")
const cache = new Map()
function load(path) {
	const filename = resolve(path)
	if (cache.has(filename)) return cache.get(filename)
	const module = { exports: {} }
	cache.set(filename, module.exports)
	const source = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	new Function("module", "exports", "require", source)(module, module.exports, name => {
		if (name.includes("expanding-withholding-tax"))
			return load(resolve(root, "packages/contracts/src/expanding-withholding-tax.ts"))
		throw new Error(`Unexpected import ${name}`)
	})
	return module.exports
}
const { purchaseVatSplit, purchaseBookInclusions, LOOSELEAF_BOOK_DEFINITIONS, sourceAdjustedBook } =
	load(
		resolve(root, "packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection.ts")
	)
const { withholdingForAtc } = load(resolve(root, "packages/contracts/src/withholding-amount.ts"))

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

test("sales and purchases books reconcile with 2307 for posted, voided, mismatched and PO-linked rows", () => {
	const quarter = { year: 2026, quarter: 3, firstMonth: 7 }
	const sales = [
		{
			id: 1,
			date: "2026-07-02",
			gross: "1120.00",
			storedGross: "900.00",
			storedDate: "2026-06-01",
			branchId: 1,
			storedBranchId: 2,
			withholding: "56.00",
			voided: false,
		},
		{
			id: 2,
			date: "2026-08-10",
			gross: "500.00",
			storedGross: "500.00",
			storedDate: "2026-08-10",
			branchId: null,
			storedBranchId: null,
			withholding: null,
			voided: true,
			voidDate: "2026-08-20",
		},
	]
	const purchases = [
		{
			id: 7,
			date: "2026-07-15",
			inclusive: "1120.00",
			treatment: "vatable",
			atc: "WI010",
			purchaseOrderId: 10,
			storedGross: "100.00",
			storedDate: "2026-01-01",
			branchId: 4,
			storedBranchId: 4,
		},
		{
			id: 8,
			date: "2026-09-01",
			inclusive: "224.00",
			treatment: "vatable",
			atc: null,
			purchaseOrderId: null,
			storedGross: "224.00",
			storedDate: "2026-09-01",
			branchId: null,
			storedBranchId: null,
			voided: true,
			voidDate: "2026-09-05",
		},
	]
	function monthsOf(lines) {
		const months = [0n, 0n, 0n]
		let withheld = 0n
		for (const line of lines) {
			const index = Number(line.date.slice(5, 7)) - quarter.firstMonth
			if (index < 0 || index > 2) continue
			months[index] += cents(line.net)
			withheld += cents(line.withholding ?? "0")
		}
		return {
			firstMonth: (Number(months[0]) / 100).toFixed(2),
			secondMonth: (Number(months[1]) / 100).toFixed(2),
			thirdMonth: (Number(months[2]) / 100).toFixed(2),
			taxWithheld: (Number(withheld) / 100).toFixed(2),
		}
	}
	function bookLines(rows, kind) {
		const lines = []
		for (const row of rows) {
			const reversal = false
			const aligned = sourceAdjustedBook({
				storedDate: row.storedDate,
				storedGross: row.storedGross,
				storedBranchId: row.storedBranchId,
				sourceDate: row.date,
				sourceGross: kind === "sales" ? row.gross : row.inclusive,
				sourceBranchId: row.branchId,
				reversal,
			})
			const split =
				kind === "sales"
					? purchaseVatSplit({ inclusive: aligned.grossAmount, taxTreatment: "vatable" })
					: purchaseVatSplit({ inclusive: aligned.grossAmount, taxTreatment: row.treatment })
			const withholding =
				kind === "sales"
					? row.withholding
					: withholdingForAtc(split.vatExclusiveAmount, row.atc).withholding
			lines.push({
				id: row.id,
				date: aligned.documentDate,
				net: split.vatExclusiveAmount,
				withholding,
				adjusted: aligned.adjustedFromSource,
				purchaseOrderId: row.purchaseOrderId ?? null,
			})
			if (row.voided) {
				lines.push({
					id: row.id,
					date: row.voidDate,
					net: `-${split.vatExclusiveAmount.replace("-", "")}`,
					withholding: withholding ? `-${String(withholding).replace("-", "")}` : null,
					adjusted: false,
					purchaseOrderId: row.purchaseOrderId ?? null,
				})
			}
		}
		return lines
	}
	const salesBook = bookLines(sales, "sales")
	const purchaseBook = bookLines(purchases, "purchases")
	const salesCertificate = monthsOf(salesBook)
	const purchaseCertificate = monthsOf(purchaseBook)
	assert.deepEqual(salesCertificate, {
		firstMonth: "1000.00",
		secondMonth: "0.00",
		thirdMonth: "0.00",
		taxWithheld: "56.00",
	})
	assert.deepEqual(purchaseCertificate, {
		firstMonth: "1000.00",
		secondMonth: "0.00",
		thirdMonth: "0.00",
		taxWithheld: "50.00",
	})
	assert.equal(salesBook[0].adjusted, true)
	assert.equal(salesBook[0].date, "2026-07-02")
	assert.equal(salesBook[0].net, "1000.00")
	assert.equal(purchaseBook[0].net, "1000.00")
	assert.equal(purchaseBook[0].withholding, "50.00")
	assert.equal(purchaseBook.filter(line => line.purchaseOrderId === 10).length, 1)
	assert.equal(
		purchaseBook.some(line => line.id === 8 && line.net.startsWith("-")),
		true
	)
	const covered = purchaseBookInclusions({
		representedInvoiceIds: purchases.map(row => row.id),
		invoices: purchases.map(row => ({
			id: row.id,
			postingStatus: "posted",
			purchaseOrderId: row.purchaseOrderId,
		})),
		purchaseOrders: [{ id: 10, status: "approved" }],
	})
	assert.deepEqual(covered.missingInvoices, [])
	assert.deepEqual(
		covered.purchaseOrdersCoveredByBills.map(order => order.id),
		[10]
	)
})
