import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const read = path => readFileSync(resolve(root, path), "utf8")

function dashboardReport(today) {
	const exports = {}
	vm.runInNewContext(
		ts.transpileModule(
			read("apps/web/features/sales-invoice-official-receipt/components/invoice-report-panel.tsx"),
			{ compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
		).outputText,
		{
			exports,
			require: name =>
				name === "@repo/contracts/downtime-invoice-report"
					? { philippineDay: () => today }
					: new Proxy({}, { get: () => ({}) }),
		}
	)
	return exports.dashboardReport
}

test("the dashboard covers the last 12 months, so a new month never hides earlier invoices", () => {
	for (const [today, from] of [
		["2026-12-16", "2025-12-17"],
		["2027-01-01", "2026-01-02"],
		["2028-03-01", "2027-03-03"],
	]) {
		const input = dashboardReport(today)(7)
		assert.equal(input.from, from)
		assert.equal(input.to, today)
		assert.equal(input.branchId, 7)
		// The server accepts 1 to 366 days.
		assert.equal((Date.parse(today) - Date.parse(from)) / 86_400_000 + 1, 365)
	}
	assert.equal("branchId" in dashboardReport("2026-12-16")(null), false)
})

test("the cards and the report below them open on the same period", () => {
	const dashboard = read("apps/web/features/dashboard/components/invoice-dashboard.tsx")
	assert.match(dashboard, /input: dashboardReport\(workspaceBranchId\)/)
	assert.match(dashboard, /initialPeriod="twelve-months"/)
	assert.doesNotMatch(dashboard, /this month/i)
})
