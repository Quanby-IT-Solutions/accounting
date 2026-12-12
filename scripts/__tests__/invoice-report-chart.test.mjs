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
		{ issueDate: "2026-11-29", netInvoiced: "1.00", appliedPayments: "1.00" },
		{ issueDate: "2026-12-01", netInvoiced: "9007199254740999.01", appliedPayments: "0.02" },
	]
	assert.deepEqual(bucketsFor("2026-11-30", "2026-12-02", daily), [
		{ from: "2026-11-30", to: "2026-11-30", net: 0n, paid: 0n },
		{ from: "2026-12-01", to: "2026-12-01", net: 900719925474099901n, paid: 2n },
		{ from: "2026-12-02", to: "2026-12-02", net: 0n, paid: 0n },
	])
})

test("sales chart groups longer ranges into months with partial first and last buckets", () => {
	const buckets = bucketsFor("2025-12-20", "2026-06-05", [
		{ issueDate: "2026-01-03", netInvoiced: "90.25", appliedPayments: "80.05" },
		{ issueDate: "2026-01-31", netInvoiced: "9.75", appliedPayments: "5.00" },
	])
	assert.equal(buckets[0].to, "2025-12-31")
	assert.deepEqual(buckets[1], { from: "2026-01-01", to: "2026-01-31", net: 10000n, paid: 8505n })
	assert.equal(buckets.at(-1).to, "2026-06-05")
})
