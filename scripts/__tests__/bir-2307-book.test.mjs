import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "packages/contracts/package.json"))
const ts = require("typescript")
const cache = new Map()
function load(path) {
	const filename = resolve(path)
	if (cache.has(filename)) return cache.get(filename)
	const module = { exports: {} }
	cache.set(filename, module.exports)
	const source = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	new Function("module", "exports", "require", source)(module, module.exports, name =>
		name.startsWith(".")
			? load(resolve(dirname(filename), `${name.replace(/\.js$/, "")}.ts`))
			: require(name)
	)
	return module.exports
}
const { aggregateCwtBookAllocations } = load(
	resolve(root, "packages/contracts/src/bir-2307-book.ts")
)
const contract = load(resolve(root, "packages/contracts/src/bir-2307.ts"))
const period = { direction: "sales", year: 2026, quarter: 1 }
function allocation(id = 1, extra = {}) {
	return {
		sourceId: id,
		journalLineId: 100 + id,
		section: "income",
		atc: "WC010",
		incomePayment: "Consulting services",
		taxBase: "100.00",
		recognitionDate: "2026-01-15",
		confirmed: true,
		...extra,
	}
}
function line(item, extra = {}) {
	return {
		id: item.journalLineId,
		entryId: 200 + item.sourceId,
		date: item.recognitionDate,
		reference: `SYNTHETIC-${item.sourceId}`,
		accountId: 3,
		accountCode: "TAX-CREDIT",
		accountName: "Reviewed EWT account",
		debitAmount: "5.00",
		creditAmount: "0.00",
		customerId: 1,
		supplierId: null,
		partyTin: "98765432100000",
		partyName: "Sample counterparty",
		sourceId: item.sourceId,
		...extra,
	}
}
function ready(rows) {
	return contract.CwtFormDataSchema.parse({
		periodFrom: "2026-01-01",
		periodTo: "2026-03-31",
		payeeTin: "12345678900000",
		payeeName: "Sample payee",
		payeeAddress: "Makati City",
		payorTin: "98765432100000",
		payorName: "Sample payor",
		payorAddress: "Manila",
		...rows,
		ewtConfirmed: true,
		evidenceReference: "Synthetic posted-ledger proof",
	})
}

test("sales groups exact actual debits by section, normalized ATC and nature with explicit zero months", () => {
	const allocations = [
		allocation(1, { atc: " wc010 ", incomePayment: " Consulting services ", taxBase: "0.10" }),
		allocation(2, { taxBase: "0.20", recognitionDate: "2026-03-31" }),
	]
	const snapshots = allocations.map(item => line(item, { debitAmount: "0.01" }))
	const result = aggregateCwtBookAllocations(allocations, snapshots, period)
	assert.deepEqual(result, {
		incomeRows: [
			{
				atc: "WC010",
				incomePayment: "Consulting services",
				firstMonth: "0.10",
				secondMonth: "0.00",
				thirdMonth: "0.20",
				taxWithheld: "0.02",
			},
		],
		businessRows: [],
	})
	assert.doesNotThrow(() => contract.assertCwtReady(ready(result)))
	assert.deepEqual(
		aggregateCwtBookAllocations([...allocations].reverse(), [...snapshots].reverse(), period),
		result
	)
})

test("purchases use actual credits and preserve income/business sections and different natures", () => {
	const allocations = [
		allocation(1),
		allocation(2, {
			section: "business",
			atc: "WB080",
			incomePayment: "Supported business-tax withholding",
		}),
		allocation(3, { incomePayment: "Other consulting services", recognitionDate: "2026-02-01" }),
	]
	const result = aggregateCwtBookAllocations(
		allocations,
		allocations.map(item => line(item, { debitAmount: "0.00", creditAmount: "3.17" })),
		{ ...period, direction: "purchases" }
	)
	assert.equal(result.incomeRows.length, 2)
	assert.equal(result.businessRows.length, 1)
	assert.equal(result.businessRows[0].taxWithheld, "3.17")
	assert.equal(
		result.incomeRows.find(row => row.incomePayment === "Other consulting services").secondMonth,
		"100.00"
	)
	assert.doesNotThrow(() => contract.assertCwtReady(ready(result)))
})

test("empty allocations invent no amounts and aggregation never mutates book inputs", () => {
	assert.deepEqual(aggregateCwtBookAllocations([], [], period), {
		incomeRows: [],
		businessRows: [],
	})
	const item = Object.freeze(allocation())
	const snapshot = Object.freeze(line(item))
	const original = JSON.stringify([item, snapshot])
	aggregateCwtBookAllocations(Object.freeze([item]), Object.freeze([snapshot]), period)
	assert.equal(JSON.stringify([item, snapshot]), original)
})

test("duplicate journal allocation, ambiguous snapshots and unavailable lines fail closed", () => {
	const item = allocation()
	assert.throws(
		() =>
			aggregateCwtBookAllocations(
				[item, { ...item, section: "business", sourceId: 9 }],
				[line(item)],
				period
			),
		/only be allocated once/
	)
	assert.throws(
		() => aggregateCwtBookAllocations([item], [line(item), line(item)], period),
		/duplicate journal line/
	)
	assert.throws(() => aggregateCwtBookAllocations([item], [], period), /unavailable.*Reload/)
	assert.throws(
		() => aggregateCwtBookAllocations([{ ...item, confirmed: false }], [line(item)], period),
		/explicit EWT review/
	)
	assert.throws(
		() => aggregateCwtBookAllocations([{ ...item, sourceId: 0 }], [line(item)], period),
		/valid source and journal line ID/
	)
	assert.throws(
		() => aggregateCwtBookAllocations([item], [line(item, { sourceId: 7 })], period),
		/different invoice/
	)
	assert.doesNotThrow(
		() => aggregateCwtBookAllocations([item], [line(item, { sourceId: null })], period),
		"the backend separately verifies manual-journal allocations"
	)
})

test("both directions require a pure positive tax side and actual tax no greater than allocated base", () => {
	const item = allocation()
	for (const direction of ["sales", "purchases"]) {
		const valid =
			direction === "sales"
				? { debitAmount: "5.00", creditAmount: "0" }
				: { debitAmount: "0", creditAmount: "5.00" }
		assert.doesNotThrow(() =>
			aggregateCwtBookAllocations([item], [line(item, valid)], { ...period, direction })
		)
		for (const invalid of [
			{ debitAmount: "0", creditAmount: "0" },
			{ debitAmount: "5", creditAmount: "5" },
			direction === "sales"
				? { debitAmount: "0", creditAmount: "5" }
				: { debitAmount: "5", creditAmount: "0" },
		])
			assert.throws(
				() => aggregateCwtBookAllocations([item], [line(item, invalid)], { ...period, direction }),
				/positive EWT/
			)
		const tooSmall = { ...item, taxBase: "4.99" }
		assert.throws(
			() =>
				aggregateCwtBookAllocations([tooSmall], [line(tooSmall, valid)], { ...period, direction }),
			/base must be positive.*actual posted tax/
		)
	}
	assert.throws(
		() => aggregateCwtBookAllocations([{ ...item, taxBase: "0" }], [line(item)], period),
		/base must be positive/
	)
})

test("recognition dates are canonical, within the calendar quarter and identical to the posted date", () => {
	for (const recognitionDate of [
		"2025-12-31",
		"2026-04-01",
		"2026-02-29",
		"2026-02-30",
		"2026-1-15",
		"2026-01-15T00:00:00Z",
	]) {
		const item = allocation(1, { recognitionDate })
		assert.throws(
			() => aggregateCwtBookAllocations([item], [line(item)], period),
			/valid recognition date within/
		)
	}
	const item = allocation()
	assert.throws(
		() => aggregateCwtBookAllocations([item], [line(item, { date: "2026-01-16" })], period),
		/match the posted journal date/
	)
	for (const bad of [
		{ quarter: 0 },
		{ quarter: 5 },
		{ year: 1899 },
		{ year: NaN },
		{ direction: "final" },
	])
		assert.throws(
			() => aggregateCwtBookAllocations([], [], { ...period, ...bad }),
			/valid certificate direction/
		)
	const leap = allocation(1, { recognitionDate: "2024-02-29" })
	assert.doesNotThrow(() =>
		aggregateCwtBookAllocations([leap], [line(leap)], { ...period, year: 2024 })
	)
})

test("malformed or excessive amounts and unsupported descriptions are never guessed or clipped", () => {
	const item = allocation()
	for (const taxBase of ["", "-1", "1,000", "1e3", "1.001", "NaN", "10000000000.00"])
		assert.throws(
			() => aggregateCwtBookAllocations([{ ...item, taxBase }], [line(item)], period),
			/amount|limit/
		)
	for (const debitAmount of ["", "-1", "NaN", "1.001", "10000000000.00"])
		assert.throws(
			() => aggregateCwtBookAllocations([item], [line(item, { debitAmount })], period),
			/amount|limit/
		)
	for (const changes of [
		{ atc: "" },
		{ atc: "INVALID" },
		{ section: "final" },
		{ incomePayment: "" },
		{ incomePayment: "x".repeat(101) },
	])
		assert.throws(
			() => aggregateCwtBookAllocations([{ ...item, ...changes }], [line(item)], period),
			/ATC|section|description/
		)
})

test("both sections retain the exact inclusive grouped-row cent limit and reject one cent more", () => {
	for (const section of ["income", "business"]) {
		const allocations = [1, 2, 3].map((id, index) =>
			allocation(id, {
				section,
				taxBase: "3333333333.33",
				recognitionDate: `2026-${String(index + 1).padStart(2, "0")}-01`,
			})
		)
		const snapshots = allocations.map(item => line(item, { debitAmount: "0.01" }))
		const result = aggregateCwtBookAllocations(allocations, snapshots, period)
		assert.doesNotThrow(() => contract.assertCwtReady(ready(result)))
		const rows = section === "income" ? result.incomeRows : result.businessRows
		assert.equal(rows[0].taxWithheld, "0.03")
		assert.equal(rows[0].thirdMonth, "3333333333.33")
		assert.throws(
			() =>
				aggregateCwtBookAllocations(
					[allocations[0], allocations[1], { ...allocations[2], taxBase: "3333333333.34" }],
					snapshots,
					period
				),
			/grouped certificate row.*limit/
		)
	}
})

test("different rows cannot bypass each section's exact income and withholding total cap", () => {
	for (const section of ["income", "business"]) {
		const allocations = [
			allocation(1, { section, taxBase: "5000000000.00" }),
			allocation(2, { section, atc: "WC011", taxBase: "4999999999.99" }),
		]
		const snapshots = allocations.map(item => line(item, { debitAmount: item.taxBase }))
		const result = aggregateCwtBookAllocations(allocations, snapshots, period)
		assert.doesNotThrow(() => contract.assertCwtReady(ready(result)))
		const exceeded = [allocations[0], { ...allocations[1], taxBase: "5000000000.00" }]
		assert.throws(
			() =>
				aggregateCwtBookAllocations(
					exceeded,
					exceeded.map(item => line(item, { debitAmount: item.taxBase })),
					period
				),
			/section totals.*limit/
		)
	}
})

test("ten groups in each official section fit; an eleventh group is rejected without truncation", () => {
	const allocations = Array.from({ length: 20 }, (_, index) =>
		allocation(index + 1, {
			section: index < 10 ? "income" : "business",
			incomePayment: `Verified income ${(index % 10) + 1}`,
		})
	)
	const result = aggregateCwtBookAllocations(
		allocations,
		allocations.map(item => line(item)),
		period
	)
	assert.equal(result.incomeRows.length, 10)
	assert.equal(result.businessRows.length, 10)
	const extra = allocation(21, { incomePayment: "Eleventh group" })
	assert.throws(
		() =>
			aggregateCwtBookAllocations(
				[...allocations, extra],
				[...allocations.map(item => line(item)), line(extra)],
				period
			),
		/ten rows per section.*no rows were dropped/
	)
})
