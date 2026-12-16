import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"

const ts = createRequire(import.meta.url)("typescript")
const module = { exports: {} }
const source = new URL(
	"../../apps/web/features/sales-invoice-official-receipt/components/invoice-report-panel.tsx",
	import.meta.url
)
vm.runInNewContext(
	ts.transpileModule(readFileSync(source, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}).outputText,
	{ module, exports: module.exports, require: () => ({}) }
)

const bucketsFor = (...args) => structuredClone(module.exports.invoiceSalesBuckets(...args))

test("sales chart includes zero-activity calendar days and preserves exact cents", () => {
	const daily = [
		{ issueDate: "2026-11-29", netInvoiced: "1.00", issuedCount: 1 },
		{ issueDate: "2026-12-01", netInvoiced: "9007199254740999.01", issuedCount: 2 },
	]
	assert.deepEqual(bucketsFor("2026-11-30", "2026-12-02", daily), [
		{ from: "2026-11-30", to: "2026-11-30", net: 0n, issued: 0 },
		{ from: "2026-12-01", to: "2026-12-01", net: 900719925474099901n, issued: 2 },
		{ from: "2026-12-02", to: "2026-12-02", net: 0n, issued: 0 },
	])
})

test("sales chart groups longer ranges into months with partial first and last buckets", () => {
	const buckets = bucketsFor("2025-12-20", "2026-06-05", [
		{ issueDate: "2026-01-03", netInvoiced: "90.25", issuedCount: 3 },
		{ issueDate: "2026-01-31", netInvoiced: "9.75", issuedCount: 1 },
	])
	assert.equal(buckets[0].to, "2025-12-31")
	assert.deepEqual(buckets[1], { from: "2026-01-01", to: "2026-01-31", net: 10000n, issued: 4 })
	assert.equal(buckets.at(-1).to, "2026-06-05")
})

test("the change is exact and has no percentage without earlier sales", () => {
	const { salesChange } = module.exports
	assert.equal(salesChange(15000n, 10000n), 50)
	assert.equal(salesChange(6667n, 10000n), -33.3)
	assert.equal(salesChange(10000n, 10000n), 0)
	assert.equal(salesChange(10000n, 0n), null)
})

test("this month is compared with the same days of last month only", () => {
	const monthToDate = (...args) => structuredClone(module.exports.monthToDateSales(...args))
	const daily = [
		{ issueDate: "2026-11-01", netInvoiced: "40.00", issuedCount: 1 },
		{ issueDate: "2026-11-17", netInvoiced: "60.00", issuedCount: 1 },
		{ issueDate: "2026-11-18", netInvoiced: "500.00", issuedCount: 1 },
		{ issueDate: "2026-12-17", netInvoiced: "150.00", issuedCount: 1 },
	]
	assert.deepEqual(monthToDate("2025-12-18", "2026-12-17", daily), {
		from: "2026-12-01",
		net: 15000n,
		before: { from: "2026-11-01", to: "2026-11-17", net: 10000n },
	})
	assert.equal(
		monthToDate("2025-12-18", "2026-12-31", daily).before.to,
		"2026-11-30",
		"a whole month is compared with the whole month before"
	)
	assert.equal(monthToDate("2026-01-01", "2026-03-29", []).before.to, "2026-02-28")
	assert.equal(monthToDate("2026-12-01", "2026-12-17", daily).before, null)
})
