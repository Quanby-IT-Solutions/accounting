import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import {
	CompanyBiDefinitionSchema,
	createDefaultCompanyBiDefinition,
} from "../../packages/contracts/dist/company-bi.js"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function compile(path) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{ module, exports: module.exports, Intl, Date, console, structuredClone }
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

test("exports retain signed amounts, only configured datasets, and unique worksheet names", () => {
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
