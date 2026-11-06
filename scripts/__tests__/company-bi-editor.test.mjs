import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import {
	CompanyBiDefinitionSchema,
	createCompanyBiOverviewWidgets,
	createDefaultCompanyBiDefinition,
	getCompanyBiDataset,
	getCompanyBiOverviewWidgets,
} from "../../packages/contracts/dist/company-bi.js"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function compile(path) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			Intl,
			Date,
			console,
			structuredClone,
			require: name => {
				if (name === "@repo/contracts/company-bi")
					return {
						createCompanyBiOverviewWidgets,
						getCompanyBiDataset,
						getCompanyBiOverviewWidgets,
					}
				throw new Error(`Unexpected test import: ${name}`)
			},
		}
	)
	return module.exports
}
const { createCompanyBiEditorStore } = compile(
	"apps/web/features/bi-analytics/lib/company-bi-editor-store.ts"
)
const dates = compile("apps/web/features/bi-analytics/lib/company-bi-format.ts")
const exportsModule = compile("apps/web/features/bi-analytics/lib/company-bi-export.ts")
const layouts = compile("apps/web/features/bi-analytics/components/bi-layout.ts")
const definition = title => ({
	widgets: [{ id: "widget-1", title, datasetKey: "revenue", visualization: "metric" }],
	layouts: { lg: [{ i: "widget-1", x: 0, y: 0, w: 4, h: 2 }] },
})
const response = (title, revision = 0, canEdit = true) => ({
	definition: definition(title),
	revision,
	canEdit,
	updatedAt: null,
})
const deferred = () => {
	let resolve, reject
	const promise = new Promise((yes, no) => {
		resolve = yes
		reject = no
	})
	return { promise, resolve, reject }
}
async function settle() {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
function fixture() {
	const writes = [],
		confirmations = []
	const store = createCompanyBiEditorStore({
		save: (value, revision) => {
			const task = deferred()
			writes.push({ value, revision, task })
			return task.promise
		},
		load: async () => response("Latest server", 8),
		onConfirmed: value => confirmations.push(value),
	})
	store.receive(response("Initial"))
	return { store, writes, confirmations }
}

test("duplicate-source widgets autosave with separate identities and retain the original widget", async () => {
	const { store, writes } = fixture()
	const duplicate = definition("Initial")
	duplicate.widgets.push({
		...duplicate.widgets[0],
		id: "other-widget",
		title: "Renamed",
		visualization: "table",
	})
	duplicate.layouts.lg.push({ i: "other-widget", x: 0, y: 2, w: 4, h: 2 })
	store.commit(duplicate)
	assert.equal(writes.length, 1)
	assert.deepEqual(structuredClone(writes[0].value), duplicate)
	assert.equal(writes[0].revision, 0)
	writes[0].task.resolve({ ...response("Initial", 1), definition: duplicate })
	await settle()
	assert.equal(store.getSnapshot().definition.widgets.length, 2)
	assert.deepEqual(
		structuredClone(store.getSnapshot().definition.widgets[0]),
		definition("Initial").widgets[0]
	)
	assert.equal(store.getSnapshot().committedRevision, 1)
	assert.equal(store.getSnapshot().status, "saved")
})

test("autosave serializes rapid changes with the acknowledged revision and preserves the newest draft", async () => {
	const { store, writes } = fixture()
	store.commit(definition("First"))
	store.commit(definition("Second"))
	store.commit(definition("Third"))
	assert.equal(writes.length, 1)
	writes[0].task.resolve(response("First", 1))
	await settle()
	assert.equal(writes.length, 2)
	assert.equal(writes[1].revision, 1)
	assert.equal(writes[1].value.widgets[0].title, "Third")
	assert.equal(store.getSnapshot().definition.widgets[0].title, "Third")
	writes[1].task.resolve(response("Third", 2))
	await settle()
	assert.equal(store.getSnapshot().status, "saved")
	assert.equal(store.getSnapshot().committedRevision, 2)
	assert.equal(store.getSnapshot().pending, false)
})

test("failed writes retain the draft, pause autosave, and retry the latest edit", async () => {
	const { store, writes } = fixture()
	store.commit(definition("First"))
	writes[0].task.reject(new Error("Network unavailable"))
	await settle()
	assert.equal(store.getSnapshot().status, "error")
	assert.equal(store.getSnapshot().definition.widgets[0].title, "First")
	store.commit(definition("Edited while offline"))
	assert.equal(writes.length, 1)
	store.retry()
	assert.equal(writes.length, 2)
	assert.equal(writes[1].revision, 0)
	assert.equal(writes[1].value.widgets[0].title, "Edited while offline")
	writes[1].task.resolve(response("Edited while offline", 1))
	await settle()
	assert.equal(store.getSnapshot().pending, false)
})

test("revision conflicts never retry or overwrite another administrator", async () => {
	const { store, writes } = fixture()
	store.commit(definition("My change"))
	writes[0].task.reject(Object.assign(new Error("Conflict"), { status: 409 }))
	await settle()
	store.retry()
	store.commit(definition("Unsafe overwrite"))
	assert.equal(writes.length, 1)
	assert.equal(store.getSnapshot().status, "conflict")
	assert.equal(store.getSnapshot().definition.widgets[0].title, "My change")
	await store.reload()
	assert.equal(store.getSnapshot().committedRevision, 8)
	assert.equal(store.getSnapshot().definition.widgets[0].title, "Latest server")
})

test("realtime reads do not discard an unsaved editor and stale reads are ignored", async () => {
	const { store, writes } = fixture()
	store.commit(definition("My change"))
	store.receive(response("Old query", 0))
	assert.equal(store.getSnapshot().definition.widgets[0].title, "My change")
	store.receive(response("Another admin", 2))
	writes[0].task.resolve(response("My change", 1))
	await settle()
	assert.equal(store.getSnapshot().definition.widgets[0].title, "Another admin")
	store.receive(response("Stale query", 1))
	assert.equal(store.getSnapshot().committedRevision, 2)
})

test("a remote newer revision pauses queued changes instead of silently rebasing them", async () => {
	const { store, writes } = fixture()
	store.commit(definition("First"))
	store.commit(definition("Pending"))
	store.receive(response("Other admin", 3))
	writes[0].task.resolve(response("First", 1))
	await settle()
	assert.equal(writes.length, 1)
	assert.equal(store.getSnapshot().status, "conflict")
	assert.equal(store.getSnapshot().definition.widgets[0].title, "Pending")
	store.discard()
	assert.equal(store.getSnapshot().definition.widgets[0].title, "Other admin")
})

test("viewer loads, no-op commits, and responsive data reads never save", () => {
	const { store, writes } = fixture()
	store.commit(definition("Initial"))
	store.receive(response("Viewer", 1, false))
	store.commit(definition("Denied"))
	assert.equal(writes.length, 0)
	assert.equal(store.getSnapshot().definition.widgets[0].title, "Viewer")
})

test("unmounting a workspace prevents queued writes from being dispatched", async () => {
	const { store, writes } = fixture()
	store.commit(definition("First"))
	store.commit(definition("Queued"))
	store.setActive(false)
	writes[0].task.resolve(response("First", 1))
	await settle()
	assert.equal(writes.length, 1)
})

test("Manila presets use the Philippine day and preserve branch and grouping", () => {
	const now = new Date("2026-10-31T17:30:00Z")
	const current = { dateFrom: "", dateTo: "", branchId: 7, granularity: "day" }
	assert.equal(dates.defaultCompanyBiFilters(now).dateTo, "2026-11-01")
	const lastMonth = dates.companyBiDatePreset("last-month", current, now)
	assert.equal(lastMonth.dateFrom, "2026-10-01")
	assert.equal(lastMonth.dateTo, "2026-10-31")
	assert.equal(lastMonth.branchId, 7)
	assert.equal(lastMonth.granularity, "day")
	assert.equal(dates.companyBiDatePreset("last-90-days", current, now).dateFrom, "2026-08-04")
})

test("responsive measurement derives valid layouts without changing the shared definition", () => {
	const original = createDefaultCompanyBiDefinition()
	const before = JSON.stringify(original)
	for (const breakpoint of ["lg", "md", "sm"]) {
		const derived = layouts.biLayoutFor(original, breakpoint)
		CompanyBiDefinitionSchema.parse({
			...original,
			layouts: { ...original.layouts, [breakpoint]: derived },
		})
	}
	assert.equal(JSON.stringify(original), before)
})

test("widget creation, keyboard movement, resize and removal preserve every authored breakpoint", () => {
	let value = createDefaultCompanyBiDefinition()
	value.layouts.md = layouts.biLayoutFor(value, "md")
	value.layouts.sm = layouts.biLayoutFor(value, "sm")
	const widget = {
		id: "dd5e4ff0-7f5a-4b46-a768-19338ff139ab",
		title: "Branch sales",
		datasetKey: "revenue-by-branch",
		visualization: "bar",
	}
	value = layouts.appendBiWidget(value, widget, "medium")
	CompanyBiDefinitionSchema.parse(value)
	value = layouts.moveBiWidget(value, widget.id, -1, "md")
	value = layouts.resizeBiWidget(value, widget.id, "wide", "md")
	CompanyBiDefinitionSchema.parse(value)
	assert.equal(value.layouts.md.find(item => item.i === widget.id).w, 6)
	value = layouts.removeBiWidget(value, widget.id)
	CompanyBiDefinitionSchema.parse(value)
	for (const layout of Object.values(value.layouts))
		assert.equal(
			layout.some(item => item.i === widget.id),
			false
		)
})

test("section projections do not save or duplicate widgets, and edits preserve the other section and breakpoints", () => {
	const charts = createDefaultCompanyBiDefinition()
	const metrics = createCompanyBiOverviewWidgets()
	const original = {
		widgets: [...metrics, ...charts.widgets],
		layouts: {
			lg: [
				...metrics.map((widget, i) => ({
					i: widget.id,
					x: (i % 3) * 4,
					y: Math.floor(i / 3) * 2,
					w: 4,
					h: 2,
				})),
				...charts.layouts.lg.map(item => ({ ...item, y: item.y + 4 })),
			],
		},
	}
	original.layouts.md = layouts.biLayoutFor(original, "md")
	original.layouts.sm = layouts.biLayoutFor(original, "sm")
	const before = JSON.stringify(original)
	const chartSection = layouts.biSectionDefinition(original, "charts")
	const metricSection = layouts.biSectionDefinition(original, "metrics")
	assert.equal(chartSection.widgets.length, 5)
	assert.equal(metricSection.widgets.length, 6)
	for (const section of [chartSection, metricSection]) CompanyBiDefinitionSchema.parse(section)
	assert.equal(chartSection.layouts.lg[0].y, 0)
	assert.equal(JSON.stringify(original), before)
	const withCopy = layouts.appendBiWidget(
		original,
		{ ...metrics[0], id: "20000000-0000-4000-8000-000000000001", title: "Revenue copy" },
		"medium"
	)
	const metricCopies = layouts.biSectionDefinition(withCopy, "metrics")
	assert.equal(metricCopies.widgets.length, 7)
	assert.equal(Math.max(...metricCopies.layouts.lg.map(item => item.y + item.h)), 6)
	const changed = layouts.resizeBiWidget(chartSection, charts.widgets[1].id, "wide", "md")
	const merged = layouts.mergeBiSectionDefinition(original, "charts", changed)
	CompanyBiDefinitionSchema.parse(merged)
	assert.deepEqual(structuredClone(merged.widgets), original.widgets)
	assert.deepEqual(structuredClone(merged.layouts.lg), original.layouts.lg)
	assert.deepEqual(structuredClone(merged.layouts.sm), structuredClone(original.layouts.sm))
	assert.deepEqual(
		structuredClone(merged.layouts.md.filter(item => metrics.some(widget => widget.id === item.i))),
		structuredClone(metricSection.layouts.md)
	)
	const removed = layouts.removeBiWidget(chartSection, charts.widgets[0].id)
	const afterRemove = layouts.mergeBiSectionDefinition(original, "charts", removed)
	CompanyBiDefinitionSchema.parse(afterRemove)
	assert.equal(afterRemove.widgets.length, 10)
	assert.equal(afterRemove.widgets.filter(widget => widget.visualization === "metric").length, 6)
	for (const layout of Object.values(afterRemove.layouts)) assert.equal(layout.length, 10)
	const movedMetric = layouts.moveBiWidget(metricSection, metrics[1].id, -1, "lg")
	CompanyBiDefinitionSchema.parse(
		layouts.mergeBiSectionDefinition(original, "metrics", movedMetric)
	)
})

test("exports retain overview totals, configured widgets and unique sheets; single-widget exports omit the overview", () => {
	const result = {
		definition: {
			widgets: [
				{ ...definition("Duplicate/title").widgets[0], id: "1" },
				{ ...definition("Duplicate/title").widgets[0], id: "2" },
			],
		},
		snapshot: {
			filters: { dateFrom: "2026-01-01", dateTo: "2026-11-01", granularity: "month" },
			branches: [],
			datasets: [
				{
					key: "revenue",
					label: "Revenue",
					status: "ready",
					detail: "Ledger",
					total: "-12.34",
					current: false,
					series: [{ key: "amount", label: "Revenue" }],
					rows: [{ key: "one", label: "A <script>&customer", values: { amount: "-12.34" } }],
				},
				{ key: "unused", label: "Not in layout" },
			],
		},
		revision: 4,
		auditEntityId: "audit-4",
		generatedAt: "2026-11-01T09:00:00Z",
		format: "xlsx",
	}
	const sheets = exportsModule.companyBiExportSheets(result)
	assert.equal(sheets.length, 3)
	assert.notEqual(sheets[1].name, sheets[2].name)
	assert.ok(sheets[1].rows.some(row => row.includes(-12.34)))
	const overview = exportsModule.companyBiExportOverview(result)
	assert.equal(overview.length, 7)
	assert.equal(overview.filter(dataset => dataset.key === "revenue").length, 2)
	assert.equal(overview.find(dataset => dataset.key === "revenue").total, "-12.34")
	const receivables = overview.find(dataset => dataset.key === "receivables")
	assert.equal(receivables.current, true)
	assert.equal(receivables.status, "unavailable")
	assert.equal(receivables.total, null)
	assert.equal(
		sheets[0].rows.filter(row => row[0] === "Duplicate/title" && row[2] === -12.34).length,
		2
	)
	const single = {
		...result,
		widgetId: "1",
		definition: { widgets: [result.definition.widgets[0]] },
	}
	assert.equal(exportsModule.companyBiExportOverview(single).length, 0)
	assert.equal(exportsModule.companyBiExportSheets(single).length, 2)
	assert.equal(
		exportsModule
			.companyBiExportSheets(single)[0]
			.rows.some(row => row[0] === "Financial overview"),
		false
	)
	const svg = exportsModule.companyBiChartSvg(result.snapshot.datasets[0], "donut")
	assert.match(svg, /&lt;script&gt;&amp;/)
	assert.doesNotMatch(svg, /<script>/)
	assert.doesNotMatch(svg, /<circle/)
})

test("export charts keep all donut categories and emit valid SVG text attributes", () => {
	const dataset = {
		key: "expenses-by-account",
		label: "Expenses",
		status: "ready",
		detail: "Ledger",
		total: "25.00",
		current: false,
		series: [{ key: "amount", label: "Expenses" }],
		rows: Array.from({ length: 25 }, (_, index) => ({
			key: String(index),
			label: `Account ${index}`,
			values: { amount: "1.00" },
		})),
	}
	const donut = exportsModule.companyBiChartSvg(dataset, "donut")
	assert.equal((donut.match(/<circle/g) ?? []).length, 25)
	assert.match(donut, /PHP 25/)
	const bar = exportsModule.companyBiChartSvg(dataset, "bar")
	assert.match(bar, /First 20 categories/)
	for (const element of bar.match(/<text[^>]*>/g))
		assert.equal((element.match(/font-size=/g) ?? []).length, 1)
})

test("a removed account stays visible as unavailable in exported widgets", () => {
	const result = {
		definition: {
			widgets: [{ ...definition("Removed account").widgets[0], datasetKey: "account:42" }],
		},
		snapshot: {
			filters: { dateFrom: "2026-01-01", dateTo: "2026-11-01", granularity: "month" },
			branches: [],
			datasets: [],
		},
		revision: 1,
		generatedAt: "2026-11-01T09:00:00Z",
		auditEntityId: "test-export",
		format: "xlsx",
	}
	const sheets = exportsModule.companyBiExportSheets(result)
	assert.equal(sheets.length, 2)
	assert.ok(
		sheets[0].rows.some(
			row => row[0] === "Removed account" && row[1] === "unavailable" && row[2] === "Unavailable"
		)
	)
	assert.ok(
		sheets[1].rows.some(row => row[0] === "Source" && row[1].includes("no longer available"))
	)
})
