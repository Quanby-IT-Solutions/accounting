import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"

const ts = createRequire(import.meta.url)("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			new URL("../../apps/web/features/bi-analytics/lib/company-bi-financials.ts", import.meta.url),
			"utf8"
		),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module, exports: module.exports }
)
const { biCents, biDecimal, biBalanceSum, biCashTrend } = module.exports

const templates = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			new URL(
				"../../apps/web/features/bi-analytics/lib/company-bi-chart-template.ts",
				import.meta.url
			),
			"utf8"
		),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module: templates, exports: templates.exports }
)
const { biSelectedAllocation, biAccountActivityWidgets } = templates.exports

test("account charts follow financial categories and preserve signed ledger data", () => {
 for (const [type, expected] of Object.entries({asset: "area", liability: "line", equity: "line", income: "bar", contra_income: "bar", expense: "bar"})) {
  const dataset = { key: "account:1", account: { type }, total: "-12.34", rows: [{ key: "2026-01-01", values: { value: "-12.34" } }] }
  const result = templates.exports.biAccountItemChart(dataset, [])
  assert.equal(result.visualization, expected)
  assert.equal(result.dataset, dataset)
 }
})

test("legacy account metric/chart pairs render once, retaining metric-only selections", () => {
	const widgets = [
		{ id: "metric", datasetKey: "account:1", visualization: "metric" },
		{ id: "chart", datasetKey: "account:1", visualization: "area" },
		{ id: "metric-only", datasetKey: "account:2", visualization: "metric" },
		{ id: "company", datasetKey: "profit", visualization: "metric" },
	]
	const activities = biAccountActivityWidgets(widgets)
	assert.equal(activities.length, 2)
	assert.equal(activities[0].id, "chart")
	assert.equal(activities[1].id, "metric-only")
	assert.equal(widgets.length, 4)
})

test("selected allocation uses closing balances, keeps contra signs and excludes other categories", () => {
	const result = biSelectedAllocation(
		[
			{
				key: "account:1",
				label: "Asset",
				account: { type: "asset", normalBalance: "debit" },
				total: "10",
				balances: { closing: "100" },
			},
			{
				key: "account:2",
				label: "Contra asset",
				account: { type: "asset", normalBalance: "credit" },
				total: "5",
				balances: { closing: "20" },
			},
			{
				key: "account:3",
				label: "Liability",
				account: { type: "liability", normalBalance: "credit" },
				balances: { closing: "50" },
			},
		],
		"asset"
	)
	assert.equal(result.rows.length, 2)
	assert.equal(result.rows[0].values.value, "100")
	assert.equal(result.rows[1].values.value, "-20")
	assert.equal(result.unavailable, false)
	assert.equal(
		biSelectedAllocation(
			[
				{
					key: "account:1",
					label: "Asset",
					account: { type: "asset", normalBalance: "debit" },
					total: "10",
				},
			],
			"asset"
		).unavailable,
		true
	)
})

test("expense allocation uses period movement rather than lifetime balance and keeps negative adjustments", () => {
	const result = biSelectedAllocation(
		[
			{
				key: "account:1",
				label: "Expense",
				account: { type: "expense", normalBalance: "debit" },
				total: "-10",
				balances: { closing: "100" },
			},
		],
		"expense"
	)
	assert.equal(result.rows[0].values.value, "-10")
	assert.equal(result.unavailable, false)
})

test("financial sums retain cents and deduct contra assets", () => {
	assert.equal(biDecimal(biCents("-0.01")), "-0.01")
	assert.equal(biDecimal(biCents("99999999999999.99") + biCents("0.01")), "100000000000000.00")
	const accounts = [
		{ account: { type: "asset", normalBalance: "debit" }, balances: { closing: "100.10" } },
		{ account: { type: "asset", normalBalance: "credit" }, balances: { closing: "20.05" } },
		{ account: { type: "liability", normalBalance: "credit" }, balances: { closing: "50.00" } },
	]
	assert.equal(biBalanceSum(accounts, "closing", "asset"), "80.05")
	assert.equal(biBalanceSum(accounts, "closing", "liability"), "50.00")
	assert.equal(
		biBalanceSum([...accounts, { account: { type: "asset" } }], "closing", "asset"),
		null
	)
	assert.equal(biBalanceSum([], "closing", "asset"), null)
})

test("cash transfers cancel in net movement while retaining gross inflows and outflows", () => {
	const rows = biCashTrend([
		{ rows: [{ key: "2026-01-01", label: "Jan", values: { debits: "100.10", credits: "40.05" } }] },
		{ rows: [{ key: "2026-01-01", label: "Jan", values: { debits: "40.05", credits: "0" } }] },
	])
	assert.equal(rows.length, 1)
	assert.equal(rows[0].values.inflow, "140.15")
	assert.equal(rows[0].values.outflow, "40.05")
	assert.equal(rows[0].values.net, "100.10")
})
