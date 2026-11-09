import assert from "node:assert/strict"
import test from "node:test"

import {
	COMPANY_BI_DATASETS,
	CompanyBiDatasetSchema,
	CompanyBiDefinitionSchema,
	CompanyBiFiltersSchema,
	CompanyBiRecordsQuerySchema,
	CompanyBiWidgetSchema,
	createCompanyBiOverviewWidgets,
	createDefaultCompanyBiDefinition,
	getCompanyBiOverviewWidgets,
	SaveCompanyBiDefinitionSchema,
} from "../dist/company-bi.js"

test("the shared preset is valid, stable, complete, and isolated between readers", () => {
	const first = createDefaultCompanyBiDefinition()
	const second = createDefaultCompanyBiDefinition()
	assert.equal(first.widgets.length, 5)
	assert.deepEqual(first, second)
	assert.equal(CompanyBiDefinitionSchema.safeParse(first).success, true)
	assert.equal(COMPANY_BI_DATASETS.length, 11)
	first.widgets[0].title = "Edited by one reader"
	assert.notEqual(first.widgets[0].title, second.widgets[0].title)
	assert.equal(second.layouts.md, undefined)
})

test("saved metric widgets replace automatic summaries without discarding deliberate copies or custom accounts", () => {
	const metrics = createCompanyBiOverviewWidgets()
	metrics[0].title = "My revenue"
	const charts = createDefaultCompanyBiDefinition().widgets
	const saved = [...metrics, ...charts]
	const before = JSON.stringify(saved)
	assert.deepEqual(getCompanyBiOverviewWidgets(saved), metrics)
	assert.equal(JSON.stringify(saved), before)
	const copy = { ...metrics[0], id: "20000000-0000-4000-8000-000000000001", title: "Revenue copy" }
	const account = {
		...copy,
		id: "20000000-0000-4000-8000-000000000002",
		datasetKey: "account:12",
		title: "Account balance",
	}
	assert.deepEqual(getCompanyBiOverviewWidgets([...saved, copy, account]), [
		...metrics,
		copy,
		account,
	])
	assert.equal(getCompanyBiOverviewWidgets(charts).length, 6)
	const partial = getCompanyBiOverviewWidgets([metrics[0]])
	assert.equal(partial.length, 6)
	assert.equal(partial.filter(widget => widget.datasetKey === "revenue").length, 1)
	assert.equal(partial.find(widget => widget.datasetKey === "revenue").id, metrics[0].id)
})

test("saves allow repeated sources while requiring distinct widget IDs and layout entries", () => {
	const definition = createDefaultCompanyBiDefinition()
	definition.widgets[1] = {
		...definition.widgets[1],
		datasetKey: definition.widgets[0].datasetKey,
		title: `${definition.widgets[0].title} copy`,
		visualization: "bar",
	}
	assert.equal(
		SaveCompanyBiDefinitionSchema.safeParse({ definition, expectedRevision: 1 }).success,
		true
	)
	definition.widgets[0].datasetKey = "account:12"
	definition.widgets[1].datasetKey = "account:12"
	definition.widgets[1].visualization = definition.widgets[0].visualization
	assert.equal(
		SaveCompanyBiDefinitionSchema.safeParse({ definition, expectedRevision: 1 }).success,
		true
	)
	definition.widgets[1].id = definition.widgets[0].id
	const result = SaveCompanyBiDefinitionSchema.safeParse({ definition, expectedRevision: 1 })
	assert.equal(result.success, false)
	assert.ok(result.error.issues.some(issue => issue.message === "Widget IDs must be unique."))
})

test("widget datasets restrict compatible visualizations and reject extra query instructions", () => {
	const widget = {
		...createDefaultCompanyBiDefinition().widgets[0],
		datasetKey: "revenue",
		visualization: "metric",
	}
	assert.equal(CompanyBiWidgetSchema.safeParse({ ...widget, visualization: "line" }).success, false)
	assert.equal(
		CompanyBiWidgetSchema.safeParse({ ...widget, sql: "SELECT * FROM users" }).success,
		false
	)
	assert.equal(CompanyBiWidgetSchema.safeParse({ ...widget, title: "   " }).success, false)
	assert.equal(
		CompanyBiWidgetSchema.safeParse({ ...widget, title: "  Revenue  " }).data.title,
		"Revenue"
	)
})

test("account sources accept stable account IDs and compatible charts while retaining saved summary widgets", () => {
	const widget = createDefaultCompanyBiDefinition().widgets[0]
	for (const datasetKey of ["account:1", "account:235", "revenue", "expenses"])
		assert.equal(
			CompanyBiWidgetSchema.safeParse({ ...widget, datasetKey, visualization: "metric" }).success,
			true
		)
	for (const datasetKey of [
		"account:0",
		"account:-1",
		"account:1 OR 1=1",
		"account:",
		"account:1.5",
		"account:01",
		"account:99999999999",
	])
		assert.equal(
			CompanyBiWidgetSchema.safeParse({ ...widget, datasetKey }).success,
			false,
			datasetKey
		)
	assert.equal(
		CompanyBiWidgetSchema.safeParse({ ...widget, datasetKey: "account:12", visualization: "donut" })
			.success,
		false
	)
})

test("every saved breakpoint must contain each widget exactly once within its column bounds", () => {
	const definition = createDefaultCompanyBiDefinition()
	const invalid = modify => {
		const copy = structuredClone(definition)
		modify(copy)
		assert.equal(CompanyBiDefinitionSchema.safeParse(copy).success, false)
	}
	invalid(copy => copy.widgets.push(copy.widgets[0]))
	invalid(copy => copy.layouts.lg.pop())
	invalid(copy => {
		copy.layouts.lg[1].i = copy.layouts.lg[0].i
	})
	invalid(copy => {
		copy.layouts.lg[0].x = 11
	})
	invalid(copy => {
		copy.layouts.lg[0].y = 1e9
	})
	invalid(copy => {
		copy.layouts.lg[0].h = Number.POSITIVE_INFINITY
	})
	invalid(copy => {
		copy.layouts.lg[1].y = 0
	})
	invalid(copy => {
		copy.layouts.sm = copy.layouts.lg
	})
	const mobile = definition.widgets.map((widget, index) => ({
		i: widget.id,
		x: 0,
		y: index * 5,
		w: 1,
		h: 5,
	}))
	assert.equal(
		CompanyBiDefinitionSchema.safeParse({
			...definition,
			layouts: { ...definition.layouts, sm: mobile },
		}).success,
		true
	)
	assert.equal(
		CompanyBiDefinitionSchema.safeParse({ widgets: [], layouts: { lg: [] } }).success,
		true
	)
})

test("filters validate calendar dates, ordered ranges, IDs, and preserve refinements in records queries", () => {
	const filters = { dateFrom: "2026-01-01", dateTo: "2026-11-05" }
	assert.equal(CompanyBiFiltersSchema.parse(filters).granularity, "month")
	for (const invalid of [
		{ ...filters, dateFrom: "2026-02-30" },
		{ ...filters, dateFrom: "2027-01-01" },
		{ ...filters, companyId: "another-company" },
		{ ...filters, branchId: 0 },
	])
		assert.equal(CompanyBiFiltersSchema.safeParse(invalid).success, false)
	const records = CompanyBiRecordsQuerySchema.parse({ ...filters, datasetKey: "profit" })
	assert.equal(records.page, 1)
	assert.equal(records.pageSize, 25)
	assert.equal(
		CompanyBiRecordsQuerySchema.safeParse({ ...records, dateTo: "2025-01-01" }).success,
		false
	)
	assert.equal(CompanyBiRecordsQuerySchema.safeParse({ ...records, pageSize: 101 }).success, false)
})

test("accounting responses retain signed money and distinguish unavailable values from zeros", () => {
	const dataset = {
		key: "profit",
		label: "Net profit",
		status: "ready",
		detail: "Ledger revenue less expenses.",
		series: [{ key: "value", label: "Net profit" }],
		rows: [{ key: "total", label: "Net profit", values: { value: "-100.25" } }],
		total: "-100.25",
		comparison: { previous: "0.00", change: "-100.25", percent: null },
		current: false,
	}
	assert.equal(CompanyBiDatasetSchema.safeParse(dataset).success, true)
	assert.equal(CompanyBiDatasetSchema.safeParse({ ...dataset, total: "Infinity" }).success, false)
	assert.equal(
		CompanyBiDatasetSchema.safeParse({
			...dataset,
			status: "unavailable",
			rows: [],
			total: null,
			comparison: null,
		}).success,
		true
	)
	assert.equal(
		SaveCompanyBiDefinitionSchema.safeParse({
			definition: createDefaultCompanyBiDefinition(),
			expectedRevision: -1,
		}).success,
		false
	)
})
