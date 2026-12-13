import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const feature = "apps/web/features/trial-balance"
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, name) => name })
const clone = value => JSON.parse(JSON.stringify(value))

function load(path, imports = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
				esModuleInterop: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			URLSearchParams,
			Date,
			Error,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "next/link") return { __esModule: true, default: "Link" }
				if (name.startsWith("@/core/components/") || name.includes("/module-loading-skeleton"))
					return names
				throw new Error(`Unexpected Trial Balance fixture import: ${name}`)
			},
		}
	)
	return module.exports
}

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

const money = load(`${feature}/components/report-money.ts`)
const stateHelpers = load(`${feature}/lib/workspace-state.ts`)
const { AnnualTrialBalanceReport } = load(`${feature}/components/annual-trial-balance-report.tsx`, {
	"./report-money": money,
})

function run(overrides = {}) {
	return {
		id: 42,
		runNo: "TB-2023-0001",
		companyId: "fixture-company",
		companyName: "Recorded Company",
		currencyCode: "USD",
		reportScope: "annual",
		ledgerSnapshotAvailable: true,
		periodId: null,
		fiscalYear: "2023",
		periodLabel: "Annual 2023",
		periodStart: "2023-01-01",
		periodEnd: "2023-12-31",
		status: "generated",
		mode: "draft",
		totalDebit: "125.55",
		totalCredit: "125.55",
		variance: "0.00",
		isBalanced: true,
		sourceEntryCount: 1,
		sourceLineCount: 2,
		generatedAt: "2026-11-10T01:00:00Z",
		annotations: [],
		lines: [
			{
				id: 1,
				lineNo: 1,
				accountId: 101,
				accountCode: "1000",
				accountName: "Cash",
				beginningBalance: "25.00",
				beginningBalanceSide: "debit",
				periodDebit: "100.55",
				periodCredit: "0.00",
				endingDebit: "125.55",
				endingCredit: "0.00",
			},
			{
				id: 2,
				lineNo: 2,
				accountId: 201,
				accountCode: "2000",
				accountName: "Payable",
				beginningBalance: "0.00",
				beginningBalanceSide: "zero",
				periodDebit: "0.00",
				periodCredit: "125.55",
				endingDebit: "0.00",
				endingCredit: "125.55",
			},
			{
				id: 3,
				lineNo: 3,
				accountId: 301,
				accountCode: "3000",
				accountName: "Unused account",
				beginningBalance: "0.00",
				beginningBalanceSide: "zero",
				periodDebit: "0.00",
				periodCredit: "0.00",
				endingDebit: "0.00",
				endingCredit: "0.00",
			},
		],
		...overrides,
	}
}

function ledger(overrides = {}) {
	return {
		runId: 42,
		lineId: 1,
		accountId: 101,
		accountCode: "1000",
		accountName: "Cash",
		periodStart: "2023-01-01",
		periodEnd: "2023-12-31",
		status: "available",
		issues: [],
		openingBalance: "25.00",
		periodDebit: "100.55",
		periodCredit: "0.00",
		closingBalance: "125.55",
		controlDebit: "125.55",
		controlCredit: "0.00",
		difference: "0.00",
		isReconciled: true,
		months: [
			{
				month: 10,
				openingBalance: "25.00",
				debit: "100.55",
				credit: "0.00",
				closingBalance: "125.55",
			},
		],
		entries: [
			{
				id: 5,
				date: "2023-10-15",
				referenceNo: "GJ-2023-001",
				description: "Recorded transaction",
				debit: "100.55",
				credit: "0.00",
				runningBalance: "125.55",
				sourceModule: "general-journal",
				sourceRecordId: "10",
			},
		],
		...overrides,
	}
}

test("historical annual state and generation use the selected year independently of monthly periods", () => {
	const selected = stateHelpers.readTrialBalanceState(
		new URLSearchParams("year=2023&runId=42&tab=rounded&lineId=3"),
		"2026"
	)
	assert.equal(selected.fiscalYear, "2023")
	assert.equal(selected.reportScope, "annual")
	assert.equal(selected.tab, "rounded")
	assert.equal(selected.runId, 42)
	assert.deepEqual(clone(stateHelpers.trialBalanceGenerationInput("annual", "2023", 12)), {
		reportScope: "annual",
		fiscalYear: "2023",
		mode: "draft",
	})
	assert.deepEqual(clone(stateHelpers.trialBalanceGenerationInput("monthly", "2023", 12)), {
		reportScope: "monthly",
		periodId: 12,
		mode: "draft",
	})
	assert.throws(() => stateHelpers.trialBalanceGenerationInput("annual", "1899", null), /1900/)
	assert.throws(
		() => stateHelpers.trialBalanceGenerationInput("monthly", "2023", null),
		/accounting period/
	)
})

test("URL changes retain report selection and reject invalid IDs, months, years and tab names", () => {
	const href = stateHelpers.trialBalanceHref("year=2023&runId=42&tab=annual", {
		tab: "ledger",
		lineId: 1,
		month: 10,
	})
	assert.equal(href, "/accounting/trial-balance?year=2023&runId=42&tab=ledger&lineId=1&month=10")
	const invalid = stateHelpers.readTrialBalanceState(
		new URLSearchParams("year=1899&runId=-1&lineId=no&tab=unknown&month=13"),
		"2026"
	)
	assert.equal(invalid.fiscalYear, "2026")
	assert.equal(invalid.runId, null)
	assert.equal(invalid.lineId, null)
	assert.equal(invalid.tab, "annual")
	assert.equal(invalid.month, undefined)
	assert.equal(
		stateHelpers.trialBalanceHref("year=2023&runId=42&lineId=1&month=10", {
			year: "2024",
			runId: null,
			lineId: null,
			month: null,
		}),
		"/accounting/trial-balance?year=2024"
	)
})

function annualRows(tree) {
	const table = nodes(tree).find(node => node.type === "Table")
	const body = nodes(table).find(node => node.type === "TableBody")
	return nodes(body)
		.filter(node => node.type === "TableRow")
		.map(row =>
			nodes(row)
				.filter(node => node.type === "TableCell")
				.map(text)
		)
}

test("both annual tabs render identical cents and zero rows, using the saved company and actual final status", () => {
	const record = run()
	const source = clone(record)
	const opened = []
	const annual = AnnualTrialBalanceReport({
		run: record,
		onOpenLedger: lineId => opened.push(lineId),
	})
	const rounded = AnnualTrialBalanceReport({ run: record, rounded: true, onOpenLedger: () => {} })
	assert.deepEqual(annualRows(annual), annualRows(rounded))
	assert.equal(annualRows(annual).length, 3)
	assert.deepEqual(annualRows(annual)[2].slice(1), ["0.00", "0.00"])
	assert.deepEqual(annualRows(annual)[0].slice(1), ["125.55", "0.00"])
	assert.match(text(annual), /Recorded Company/)
	assert.match(text(annual), /USD/)
	assert.doesNotMatch(text(rounded), /Final/)
	assert.match(
		text(
			AnnualTrialBalanceReport({
				run: run({ status: "final" }),
				rounded: true,
				onOpenLedger: () => {},
			})
		),
		/Final/
	)
	nodes(annual)
		.find(node => node.type === "button" && node.props["aria-label"] === "Open ledger for Cash")
		.props.onClick()
	assert.deepEqual(opened, [1])
	assert.deepEqual(record, source)
	assert.equal(money.reportAmount("99999999999999.99"), "99,999,999,999,999.99")
	assert.equal(money.reportMoney("-0.01", "USD"), "-USD 0.01")
})

function renderLedger(data, { month, onSelect = () => {}, savedRun = run(), lineId = 1 } = {}) {
	const calls = []
	const query = { data, isLoading: false, isFetching: false, error: null, refetch() {} }
	const module = load(`${feature}/components/trial-balance-ledger-panel.tsx`, {
		"react": { useState: initial => [initial, () => {}] },
		"./report-money": money,
		"../api/use-trial-balance": {
			useTrialBalanceLedgerQuery(...input) {
				calls.push(input)
				return query
			},
		},
	})
	return {
		tree: module.TrialBalanceLedgerPanel({ run: savedRun, lineId, month, onSelect }),
		calls,
		ledgerBalance: module.ledgerBalance,
	}
}

test("ledger selectors request saved account/month and preserve the full-report control label", () => {
	const selected = []
	const { tree, calls, ledgerBalance } = renderLedger(ledger(), {
		month: 10,
		onSelect: (...input) => selected.push(input),
	})
	assert.deepEqual(calls, [[42, 1, 10]])
	assert.match(text(tree), /Full report reconciliation/)
	assert.match(text(tree), /Month filters do not change this control/)
	assert.match(text(tree), /GJ-2023-001/)
	const selectors = nodes(tree).filter(node => node.type === "Select")
	assert.equal(text(nodes(selectors[0]).find(node => node.type === "SelectValue")), "1000 · Cash")
	assert.equal(text(nodes(selectors[1]).find(node => node.type === "SelectValue")), "October")
	selectors[0].props.onValueChange("2")
	selectors[1].props.onValueChange("11")
	assert.deepEqual(selected, [
		[2, 10],
		[1, 11],
	])
	assert.equal(ledgerBalance("-125.55"), "125.55 Cr")
	assert.equal(ledgerBalance("125.55"), "125.55 Dr")
	assert.equal(ledgerBalance("0.00"), "0.00")
})

test("stale saved ledgers retain their transactions while unavailable snapshots never present zero totals", () => {
	const stale = renderLedger(
		ledger({ status: "stale", issues: ["A posted journal changed."] })
	).tree
	assert.match(text(stale), /Ledger has changed since this report was generated/)
	assert.match(text(stale), /A posted journal changed/)
	assert.match(text(stale), /Recorded transaction/)
	const unavailable = renderLedger(
		ledger({
			status: "unavailable",
			isReconciled: false,
			months: [],
			entries: [],
			issues: ["This historical run predates saved ledgers."],
		})
	).tree
	assert.match(text(unavailable), /Saved ledger unavailable/)
	assert.match(text(unavailable), /Generate a new Trial Balance/)
	assert.doesNotMatch(text(unavailable), /0\.00|Monthly summary|Opening balance|Transactions/)
})

test("monthly ledgers offer only saved-period months and ignore out-of-period deep links", () => {
	const { tree, calls } = renderLedger(ledger(), {
		month: 12,
		savedRun: run({ reportScope: "monthly", periodStart: "2023-10-01", periodEnd: "2023-10-31" }),
	})
	const monthSelect = nodes(tree).filter(node => node.type === "Select")[1]
	assert.deepEqual(
		nodes(monthSelect)
			.filter(node => node.type === "SelectItem")
			.map(node => node.props.value),
		["all", "10"]
	)
	assert.equal(monthSelect.props.value, "all")
	assert.equal(
		text(nodes(monthSelect).find(node => node.type === "SelectValue")),
		"Full report period"
	)
	assert.deepEqual(calls, [[42, 1, undefined]])
	const noAccount = renderLedger(undefined, { lineId: null }).tree
	assert.equal(nodes(noAccount).filter(node => node.type === "Select")[1].props.disabled, true)
})

function mountWorkspace({
	user = { role: "accountant" },
	query = "year=2023",
	mutationError,
	runOverrides = {},
	runs,
	listState = {},
	detailState = {},
	deferNavigation = false,
} = {}) {
	const state = [],
		dependencies = [],
		requests = [],
		mutations = []
	let cursor = 0,
		effectCursor = 0,
		effects = [],
		route = new URLSearchParams(query),
		pendingRoute = null,
		tree
	const react = {
		useTransition: () => [pendingRoute !== null, callback => callback()],
		useState(initial) {
			const slot = cursor++
			if (!Object.hasOwn(state, slot)) state[slot] = initial
			return [
				state[slot],
				value => {
					state[slot] = typeof value === "function" ? value(state[slot]) : value
				},
			]
		},
		useEffect(callback, values) {
			const slot = effectCursor++
			if (
				!dependencies[slot] ||
				values.some((value, index) => value !== dependencies[slot][index])
			) {
				dependencies[slot] = values
				effects.push(callback)
			}
		},
	}
	const mutation = kind => ({
		isPending: false,
		async mutateAsync(input) {
			mutations.push({ kind, input: clone(input) })
			if (mutationError) throw mutationError
			return run(runOverrides)
		},
	})
	const hooks = {
		useTrialBalanceRunsQuery(input, enabled) {
			requests.push({ kind: "list", input: clone(input), enabled })
			return {
				data: runs ? runs.map(overrides => run(overrides)) : [run(runOverrides)],
				isLoading: Boolean(listState.isLoading),
				error: listState.error ?? null,
				refetch() {},
			}
		},
		useTrialBalanceRunQuery(id, enabled) {
			requests.push({ kind: "detail", id, enabled })
			if (!enabled) return { data: undefined, isLoading: false, error: null, refetch() {} }
			if (detailState.error)
				return { data: undefined, isLoading: false, error: detailState.error, refetch() {} }
			return {
				data: run({ ...runOverrides, id }),
				isLoading: Boolean(detailState.isLoading),
				error: null,
				refetch() {},
			}
		},
		useGenerateTrialBalanceMutation: () => mutation("generate"),
		useReviewTrialBalanceMutation: () => mutation("review"),
		useExportTrialBalanceMutation: () => mutation("export"),
	}
	const { TrialBalanceWorkspace } = load(`${feature}/components/trial-balance-workspace.tsx`, {
		"react": react,
		"next/navigation": {
			useSearchParams: () => route,
			useRouter: () => ({
				replace(href) {
					const nextRoute = new URL(href, "https://fixture.test").searchParams
					if (deferNavigation) pendingRoute = nextRoute
					else route = nextRoute
				},
			}),
		},
		"@/core/lib/app-access": {
			extractAppRoleOrDefault: () => user.role,
			canAccessAnyCapability: () => true,
		},
		"@/services/better-auth/auth-client": {
			authClient: { useSession: () => ({ data: { user }, isPending: false }) },
		},
		"@/features/accounting-fmis/accounting-modules": {
			ACCOUNTING_MODULES: [
				{ slug: "trial-balance", category: "Books", shortTitle: "Trial Balance" },
			],
			getAccountingCategorySlug: () => "books",
		},
		"@/features/general-ledger/api/use-general-ledger": {
			useGlPeriodsQuery(input) {
				requests.push({ kind: "periods", input })
				return {
					data: [
						{ id: 7, label: "October 2023", status: "Open" },
						{ id: 8, label: "November 2023", status: "Open" },
					],
					isLoading: false,
				}
			},
		},
		"../api/use-trial-balance": hooks,
		"../lib/workspace-state": stateHelpers,
		"./report-money": money,
		"./annual-trial-balance-report": { AnnualTrialBalanceReport: "AnnualReport" },
		"./trial-balance-ledger-panel": { TrialBalanceLedgerPanel: "LedgerPanel" },
	})
	function render() {
		cursor = effectCursor = 0
		tree = TrialBalanceWorkspace()
		const pending = effects
		effects = []
		pending.forEach(callback => callback())
		return tree
	}
	render()
	return {
		render,
		nodes: () => nodes(tree),
		text: () => text(tree),
		requests,
		mutations,
		route: () => route,
		finishNavigation() {
			assert.ok(pendingRoute)
			route = pendingRoute
			pendingRoute = null
			render()
		},
		async click(label) {
			await nodes(tree)
				.find(node => node.type === "Button" && text(node) === label)
				.props.onClick()
			render()
		},
	}
}

test("workspace changes historic year and generates the annual payload without a period", async () => {
	const page = mountWorkspace()
	assert.equal(
		text(
			page
				.nodes()
				.find(node => node.type === "SelectTrigger" && node.props["aria-label"] === "Report scope")
		),
		"Annual"
	)
	assert.equal(
		text(
			page
				.nodes()
				.find(
					node => node.type === "SelectTrigger" && node.props["aria-label"] === "Run status filter"
				)
		),
		"All statuses"
	)
	assert.equal(page.requests.find(request => request.kind === "list").input.fiscalYear, "2023")
	assert.equal(page.requests.find(request => request.kind === "list").input.reportScope, "annual")
	await page.click("Generate Trial Balance")
	assert.deepEqual(page.mutations[0], {
		kind: "generate",
		input: { reportScope: "annual", fiscalYear: "2023", mode: "draft" },
	})
	assert.equal(page.route().get("runId"), "42")
	const year = () =>
		page.nodes().find(node => node.type === "Input" && node.props.id === "tb-report-year")
	year().props.onChange({ target: { value: "2024" } })
	page.render()
	year().props.onBlur()
	page.render()
	assert.equal(page.route().get("year"), "2024")
	assert.equal(page.route().get("runId"), null)
	assert.equal(
		page.requests.filter(request => request.kind === "list").at(-1).input.fiscalYear,
		"2024"
	)
})

test("monthly generation waits for the selected period to finish navigating", async () => {
	const page = mountWorkspace({
		query: "year=2023&scope=monthly&periodId=7",
		deferNavigation: true,
	})
	const generate = () =>
		page.nodes().find(node => node.type === "Button" && text(node) === "Generate Trial Balance")
	assert.equal(generate().props.disabled, false)
	page
		.nodes()
		.find(
			node =>
				node.type === "Select" &&
				nodes(node).some(child => child.props?.id === "tb-accounting-period")
		)
		.props.onValueChange("8")
	page.render()
	assert.equal(page.route().get("periodId"), "7")
	assert.equal(generate().props.disabled, true)
	await page.click("Generate Trial Balance")
	assert.deepEqual(page.mutations, [])

	page.finishNavigation()
	assert.equal(page.route().get("periodId"), "8")
	assert.equal(generate().props.disabled, false)
	await page.click("Generate Trial Balance")
	assert.deepEqual(page.mutations, [
		{
			kind: "generate",
			input: { reportScope: "monthly", periodId: 8, mode: "draft" },
		},
	])
})

test("workspace tab changes preserve selected run and viewers cannot mutate or download", () => {
	for (const user of [
		{ role: "accountant", workspaceRole: "viewer" },
		{ role: "accountant", isReadOnlyWorkspace: true },
	]) {
		const page = mountWorkspace({
			user,
			query: "year=2023&runId=42",
			runOverrides: { status: "reviewed" },
		})
		assert.ok(
			!page
				.nodes()
				.some(
					node =>
						node.type === "Button" &&
						/Generate Trial Balance|Mark reviewed|Export Excel|Finalize|^CSV$|^PDF$/.test(
							text(node)
						)
				)
		)
		page
			.nodes()
			.find(node => node.type === "Tabs")
			.props.onValueChange("ledger")
		page.render()
		assert.equal(page.route().get("tab"), "ledger")
		assert.equal(page.route().get("runId"), "42")
		assert.ok(page.nodes().some(node => node.type === "LedgerPanel"))
		assert.equal(page.mutations.length, 0)
	}
})

test("final Excel export is explicit and offered only for reviewed balanced reports", async () => {
	for (const runOverrides of [
		{ status: "generated" },
		{ status: "reviewed", isBalanced: false },
		{ status: "final" },
	]) {
		const page = mountWorkspace({ runOverrides })
		assert.ok(
			!page.nodes().some(node => node.type === "Button" && text(node) === "Finalize & export Excel")
		)
	}
	const page = mountWorkspace({
		query: "year=2023&runId=42",
		runOverrides: { status: "reviewed" },
		mutationError: new Error("The source changed; regenerate before finalizing."),
	})
	await page.click("Finalize & export Excel")
	assert.deepEqual(page.mutations, [
		{ kind: "export", input: { id: 42, format: "xlsx", final: true } },
	])
	assert.match(page.text(), /The source changed; regenerate before finalizing/)
})

test("failed annual generation keeps historical selection and shows the actual failure", async () => {
	const page = mountWorkspace({
		query: "year=2023&runId=42&tab=rounded",
		mutationError: new Error("No posted historical entries are available."),
	})
	await page.click("Generate Trial Balance")
	assert.match(page.text(), /No posted historical entries are available/)
	assert.equal(page.route().get("year"), "2023")
	assert.equal(page.route().get("runId"), "42")
	assert.equal(page.route().get("tab"), "rounded")
})

function savedSelect(page) {
	return page
		.nodes()
		.find(
			node =>
				node.type === "Select" &&
				nodes(node).some(child => child.props?.["aria-label"] === "Saved trial balance")
		)
}

test("the page shows saved runs and no figures until one is selected", async () => {
	const page = mountWorkspace({
		runs: [
			{
				id: 1,
				runNo: "TB-OLD",
				generatedAt: "2023-01-01T00:00:00.000Z",
				periodLabel: "January 2023",
				periodStart: "2023-01-01",
				periodEnd: "2023-01-31",
			},
			{
				id: 9,
				runNo: "TB-NEW",
				generatedAt: "2026-11-01T00:00:00.000Z",
				periodLabel: "Annual 2026",
				periodStart: "2026-01-01",
				periodEnd: "2026-12-31",
			},
		],
	})
	const savedLabels = page
		.nodes()
		.filter(node => node.type === "SelectItem")
		.map(text)
		.filter(label => label.includes("TB-"))
	assert.match(savedLabels[0], /TB-NEW · Annual 2026/)
	assert.match(savedLabels[1], /TB-OLD · January 2023/)
	assert.equal(
		text(
			page.nodes().find(node => node.type === "Label" && node.props.htmlFor === "tb-saved-report")
		),
		"Saved trial balance"
	)
	assert.match(page.text(), /Select a saved trial balance to display its figures/)
	assert.equal(
		page.nodes().some(node => node.type === "AnnualReport"),
		false
	)
	assert.equal(page.text().includes("125.55"), false)
	assert.equal(page.requests.find(request => request.kind === "detail").enabled, false)
	for (const label of ["CSV", "PDF", "Export Excel"]) {
		assert.equal(
			page.nodes().find(node => node.type === "Button" && text(node) === label).props.disabled,
			true
		)
	}
	savedSelect(page).props.onValueChange("9")
	page.render()
	assert.equal(page.route().get("runId"), "9")
	assert.equal(page.requests.filter(request => request.kind === "detail").at(-1).id, 9)
	assert.equal(page.requests.filter(request => request.kind === "detail").at(-1).enabled, true)
	assert.ok(page.nodes().some(node => node.type === "AnnualReport"))
	assert.equal(
		page.nodes().find(node => node.type === "Button" && text(node) === "CSV").props.disabled,
		false
	)
	await page.click("CSV")
	assert.deepEqual(page.mutations.at(-1), {
		kind: "export",
		input: { id: 9, format: "csv", final: false },
	})
	savedSelect(page).props.onValueChange("1")
	page.render()
	assert.equal(page.route().get("runId"), "1")
	assert.equal(page.requests.filter(request => request.kind === "detail").at(-1).id, 1)
	await page.click("PDF")
	assert.deepEqual(page.mutations.at(-1), {
		kind: "export",
		input: { id: 1, format: "pdf", final: false },
	})
})

test("saved trial balance loading, empty, and error states show no figures", () => {
	const loading = mountWorkspace({ listState: { isLoading: true } })
	assert.match(loading.text(), /Loading saved trial balances/)
	assert.equal(
		loading.nodes().some(node => node.type === "AnnualReport"),
		false
	)
	assert.equal(loading.text().includes("125.55"), false)

	const empty = mountWorkspace({ runs: [] })
	assert.match(empty.text(), /No saved annual trial balances for 2023/)
	assert.equal(savedSelect(empty).props.disabled, true)
	assert.equal(
		empty.nodes().find(node => node.type === "Button" && text(node) === "Export Excel").props
			.disabled,
		true
	)
	assert.equal(
		empty.nodes().some(node => node.type === "AnnualReport"),
		false
	)

	const failed = mountWorkspace({
		listState: { error: new Error("Saved reports could not be loaded.") },
	})
	assert.match(failed.text(), /Saved reports could not be loaded/)
	assert.equal(
		failed.nodes().some(node => node.type === "AnnualReport"),
		false
	)
	assert.equal(failed.text().includes("125.55"), false)

	const detailFailed = mountWorkspace({
		query: "year=2023&runId=42",
		detailState: { error: new Error("This saved trial balance could not be loaded.") },
	})
	assert.match(detailFailed.text(), /This saved trial balance could not be loaded/)
	assert.equal(
		detailFailed.nodes().some(node => node.type === "AnnualReport"),
		false
	)
	assert.equal(
		detailFailed.nodes().find(node => node.type === "Button" && text(node) === "CSV").props
			.disabled,
		true
	)
})
