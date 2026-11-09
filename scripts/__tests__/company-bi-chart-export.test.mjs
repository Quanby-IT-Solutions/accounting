import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"

const ts = createRequire(import.meta.url)("typescript")
function fixture() {
	const calls = {}
	const module = { exports: {} }
	class Pdf {
		setFontSize() {}
		splitTextToSize(value) {
			return [value]
		}
		text() {}
		addPage() {}
		addImage() {
			calls.chart = true
		}
		save(filename) {
			calls.filename = filename
		}
		autoPrint() {
			calls.print = true
		}
		output() {
			return new Blob(["PDF"])
		}
	}
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				new URL(
					"../../apps/web/features/bi-analytics/lib/company-bi-chart-export.ts",
					import.meta.url
				),
				"utf8"
			),
			{
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}
		).outputText,
		{
			module,
			exports: module.exports,
			URL: { createObjectURL: () => "blob:chart-print", revokeObjectURL: () => {} },
			setTimeout: () => 0,
			require: name => {
				if (name === "./company-bi-export")
					return {
						companyBiChartSvg: () => "<svg/>",
						svgPng: async () => "data:image/png;base64,AA==",
					}
				if (name === "jspdf") return { default: Pdf }
				if (name === "jspdf-autotable")
					return {
						default: (_doc, options) => {
							calls.table = options
						},
					}
				if (name === "xlsx")
					return {
						utils: {
							book_new: () => ({}),
							aoa_to_sheet: rows => {
								calls.rows = rows
								return {}
							},
							book_append_sheet: () => {},
						},
						writeFile: (_book, filename) => {
							calls.filename = filename
						},
					}
				throw new Error(`Unexpected import ${name}`)
			},
		}
	)
	return { calls, download: module.exports.downloadBiChart }
}
const input = {
	widget: {
		id: "display-chart",
		title: "Selected assets",
		datasetKey: "expenses-by-account",
		visualization: "donut",
	},
	dataset: {
		detail: "Closing balances",
		status: "ready",
		total: null,
		series: [{ key: "value", label: "Closing balance" }],
		rows: [{ key: "account:1", label: "Cash", values: { value: "99999999999999.99" } }],
	},
	filters: { dateFrom: "2026-01-01", dateTo: "2026-11-09", branchId: 7, granularity: "month" },
	generatedAt: "2026-11-09T00:00:00Z",
}
test("individual Excel export retains displayed allocation, exact amounts and filter context", async () => {
	const { download, calls } = fixture()
	await download({ ...input, format: "xlsx" })
	assert.equal(calls.filename, "Selected-assets.xlsx")
	assert.equal(calls.rows.find(row => row[0] === "Branch")[1], "7")
	assert.equal(calls.rows.find(row => row[0] === "Period")[1], "2026-01-01 to 2026-11-09")
	assert.equal(calls.rows.at(-1)[1], "99999999999999.99")
	assert.equal(calls.rows.filter(row => row[0] === "Cash").length, 1)
})
test("individual PDF includes chart and complete underlying data table", async () => {
	const { download, calls } = fixture()
	await download({ ...input, format: "pdf" })
	assert.equal(calls.chart, true)
	assert.equal(calls.filename, "Selected-assets.pdf")
	assert.equal(calls.table.body[0][0], "Cash")
	assert.equal(calls.table.body[0][1], "99999999999999.99")
})

test("print opens the generated chart PDF with its print action enabled", async () => {
	const { download, calls } = fixture()
	let target
	await download({
		...input,
		format: "pdf",
		printWindow: {
			closed: false,
			location: {
				replace: value => {
					target = value
				},
			},
		},
	})
	assert.equal(calls.print, true)
	assert.equal(target, "blob:chart-print")
	assert.equal(calls.filename, undefined)
})
