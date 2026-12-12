import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, key) => key })
function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Error,
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name.endsWith(".module.css")) return { default: names }
				if (name.startsWith("@/core/components/ui/")) return names
				throw new Error(`Unexpected invoice report import: ${name}`)
			},
		}
	)
	return module.exports
}
const apiError = load("apps/web/core/lib/api-error.ts")
const days = load("packages/contracts/src/downtime-invoice-report.ts")
const baseRow = {
	id: 42,
	invoiceNo: "BR-000042",
	issueDate: "2026-12-02",
	branchId: 21,
	branchName: "Registered Branch",
	customerName: "Buyer",
	status: "paid",
	deliveryStatus: "sent",
	originalAmount: "112.00",
	creditAmount: "12.00",
	netAmount: "100.00",
	outstanding: "0.00",
	tenderRefunds: "5.00",
	includedInTotals: true,
}
const baseReport = {
	generatedAt: "2026-12-02T03:00:00.000Z",
	rowLimit: 100,
	truncated: false,
	rows: [baseRow],
	totals: {
		recordCount: 5,
		issuedCount: 2,
		draftCount: 1,
		voidedCount: 1,
		cancelledCount: 1,
		originalInvoiced: "9007199254740999.99",
		credits: "1000.01",
		netInvoiced: "9007199254739999.98",
		outstanding: "90.00",
		tenderRefunds: "20.00",
	},
}
const csvFile = {
	fileName: "invoice-report.csv",
	mimeType: "text/csv",
	bodyBase64: Buffer.from("invoice,amount\nBR-000042,112.00").toString("base64"),
	rowCount: 5,
}
function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
}
function text(value) {
	return Array.isArray(value)
		? value.map(text).join(" ")
		: !value || typeof value === "boolean"
			? ""
			: typeof value === "object"
				? text(value.props?.children)
				: String(value)
}
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve()
}

async function fixture({
	data = structuredClone(baseReport),
	queryState = {},
	online = true,
	exportResult,
	branchesReady = true,
	workspaceBranchId = null,
	initialLoadingFallback,
} = {}) {
	const states = [],
		deps = [],
		cleanups = [],
		queries = [],
		exports = [],
		downloads = [],
		listeners = new Map()
	let index = 0,
		effectIndex = 0,
		effects = [],
		tree
	const navigator = { onLine: online }
	const props = {
		companyId: "company-a",
		userId: "user-a",
		branches: [{ id: "21", name: "Registered Branch", seriesCode: "001" }],
		branchesReady,
		workspaceBranchId,
		initialLoadingFallback,
	}
	const hooks = {
		useState(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot))
				states[slot] = typeof initial === "function" ? initial() : initial
			return [
				states[slot],
				value => {
					states[slot] = typeof value === "function" ? value(states[slot]) : value
				},
			]
		},
		useRef(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot)) states[slot] = { current: initial }
			return states[slot]
		},
		useEffect(callback, next) {
			const slot = effectIndex++
			if (!deps[slot] || next.some((value, i) => value !== deps[slot][i])) {
				deps[slot] = next
				effects.push(() => {
					cleanups[slot]?.()
					cleanups[slot] = callback()
				})
			}
		},
	}
	const orpc = {
		invoiceReports: Object.fromEntries(
			["overview", "exportCsv"].map(action => [
				action,
				{
					queryOptions: ({ input }) => ({
						action,
						input,
						queryKey: ["invoiceReports", action, { input }],
					}),
				},
			])
		),
	}
	const queryClient = {
		async fetchQuery(options) {
			exports.push(options)
			return typeof exportResult === "function" ? exportResult(options) : (exportResult ?? csvFile)
		},
	}
	const module = load(
		"apps/web/features/sales-invoice-official-receipt/components/invoice-report-panel.tsx",
		{
			"react": hooks,
			"@repo/contracts/downtime-invoice-report": days,
			"@/core/lib/api-error": apiError,
			"@/core/components/loading/workspace-page-skeleton": {
				WorkspacePageSkeleton: "WorkspacePageSkeleton",
			},
			"@/services/orpc/client": { orpc },
			"@tanstack/react-query": {
				useQueryClient: () => queryClient,
				useQuery(options) {
					queries.push(options)
					return {
						data,
						isPending: false,
						isError: false,
						isFetching: false,
						isFetchedAfterMount: false,
						isPlaceholderData: false,
						fetchStatus: "idle",
						...queryState,
						async refetch() {
							queries.push({ ...options, refresh: true })
							await queryState.refetch?.()
						},
					}
				},
			},
		},
		{
			navigator,
			Uint8Array,
			Blob,
			atob,
			Date: class extends Date {
				constructor(...args) {
					super(...(args.length ? args : ["2026-12-01T18:30:00.000Z"]))
				}
			},
			URL: { createObjectURL: () => "blob:invoice-report", revokeObjectURL() {} },
			document: {
				createElement() {
					return {
						click() {
							downloads.push({ name: this.download, href: this.href })
						},
					}
				},
			},
			window: {
				addEventListener: (name, callback) => listeners.set(name, callback),
				removeEventListener: name => listeners.delete(name),
			},
		}
	)
	function render() {
		index = effectIndex = 0
		tree = module.InvoiceReportPanel(props)
		for (const callback of effects.splice(0)) callback()
	}
	async function flush() {
		for (let i = 0; i < 5; i++) {
			await settle()
			render()
		}
	}
	render()
	await flush()
	return {
		props,
		queries,
		exports,
		downloads,
		queryState,
		navigator,
		flush,
		render,
		format: module.formatInvoiceReportMoney,
		text: () => text(tree),
		nodes: () => nodes(tree),
		part(id) {
			return nodes(tree).find(node => node.props["data-testid"] === id)
		},
		input(id, value) {
			const input = nodes(tree).find(node => node.props.id === id)
			assert.ok(input, `${id} is available`)
			input.props.onChange({ target: { value } })
			render()
		},
		button(label) {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(button, `${label} exists`)
			return button
		},
		async click(label) {
			const button = this.button(label)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			await flush()
		},
		async apply() {
			nodes(tree)
				.find(node => node.props["data-testid"] === "invoice-report-filters")
				.props.onSubmit({ preventDefault() {} })
			await flush()
		},
		applyNow() {
			nodes(tree)
				.find(node => node.props["data-testid"] === "invoice-report-filters")
				.props.onSubmit({ preventDefault() {} })
		},
		setOnline(value) {
			navigator.onLine = value
			listeners.get(value ? "online" : "offline")?.()
			render()
		},
		setProps(next) {
			Object.assign(props, next)
			render()
		},
		unmount() {
			for (const cleanup of cleanups) cleanup?.()
		},
	}
}

for (const availability of [undefined, false]) {
	test(`own billing is not offered without server availability ${availability}`, async () => {
		const page = await fixture({
			data: { ...structuredClone(baseReport), ownBillingAvailable: availability },
		})
		assert.equal(
			page.nodes().find(node => node.props.id === "invoice-report-own-billing"),
			undefined
		)
		assert.equal(Object.hasOwn(page.queries.at(-1).input, "ownBillingOnly"), false)
	})
}

test("server-enabled ESP own billing is opt-in and CSV retains the same applied date/filter", async () => {
	const page = await fixture({
		data: { ...structuredClone(baseReport), ownBillingAvailable: true },
	})
	let checkbox = page.nodes().find(node => node.props.id === "invoice-report-own-billing")
	assert.ok(checkbox)
	assert.equal(checkbox.props.checked, false)
	assert.equal(
		text(page.nodes().find(node => node.props.htmlFor === checkbox.props.id)),
		"ESP own billing only"
	)
	assert.equal(Object.hasOwn(page.queries.at(-1).input, "ownBillingOnly"), false)
	page.input("invoice-report-from", "2026-11-01")
	page.input("invoice-report-to", "2026-11-30")
	checkbox.props.onChange({ target: { checked: true } })
	page.render()
	await page.apply()
	assert.deepEqual(JSON.parse(JSON.stringify(page.queries.at(-1).input)), {
		from: "2026-11-01",
		to: "2026-11-30",
		ownBillingOnly: true,
	})
	assert.match(text(page.part("invoice-report-applied")), /ESP own billing only/)
	checkbox = page.nodes().find(node => node.props.id === "invoice-report-own-billing")
	checkbox.props.onChange({ target: { checked: false } })
	page.render()
	await page.click("Export applied report CSV")
	assert.deepEqual(JSON.parse(JSON.stringify(page.exports[0].input)), {
		from: "2026-11-01",
		to: "2026-11-30",
		ownBillingOnly: true,
	})
})

test("a late own-billing CSV is discarded when server availability is lost", async () => {
	let resolve
	const response = new Promise(done => {
		resolve = done
	})
	const queryState = { data: { ...structuredClone(baseReport), ownBillingAvailable: true } }
	const page = await fixture({ queryState, exportResult: () => response })
	page
		.nodes()
		.find(node => node.props.id === "invoice-report-own-billing")
		.props.onChange({ target: { checked: true } })
	page.render()
	await page.apply()
	page.button("Export applied report CSV").props.onClick()
	queryState.data.ownBillingAvailable = false
	page.render()
	resolve(csvFile)
	await page.flush()
	assert.equal(page.downloads.length, 0)
})

for (const state of ["false", "error", "refreshing", "offline"]) {
	test(`own billing has no stale authorization claim after availability becomes ${state}`, async () => {
		const queryState = { data: { ...structuredClone(baseReport), ownBillingAvailable: true } }
		const page = await fixture({ queryState })
		page
			.nodes()
			.find(node => node.props.id === "invoice-report-own-billing")
			.props.onChange({ target: { checked: true } })
		page.render()
		await page.apply()
		page.input("invoice-report-search", "Unapplied draft")
		if (state === "false") queryState.data.ownBillingAvailable = false
		if (state === "error") queryState.isError = true
		if (state === "refreshing") queryState.isFetching = true
		if (state === "offline") page.setOnline(false)
		page.render()
		assert.equal(
			page.nodes().find(node => node.props.id === "invoice-report-own-billing"),
			undefined
		)
		assert.equal(page.part("invoice-report-financial-totals"), undefined)
		assert.equal(page.button("Export applied report CSV").props.disabled, true)
		await page.click("Clear ESP own-billing filter")
		assert.equal(Object.hasOwn(page.queries.at(-1).input, "ownBillingOnly"), false)
		assert.equal(Object.hasOwn(page.queries.at(-1).input, "search"), false)
		assert.doesNotMatch(text(page.part("invoice-report-applied")), /ESP own billing only/)
		assert.equal(page.exports.length, 0)
	})
}

test("initial report loading reserves the shared dashboard layout without displaying financial values", async () => {
	const queryState = {
		data: undefined,
		isPending: true,
		isFetching: true,
		fetchStatus: "fetching",
	}
	const page = await fixture({ queryState })
	const skeleton = page.nodes().find(node => node.type === "WorkspacePageSkeleton")
	assert.ok(skeleton)
	assert.equal(skeleton.props.pathname, "/dashboard")
	assert.equal(skeleton.props.contentOnly, true)
	assert.equal(page.part("invoice-report-financial-totals"), undefined)
	assert.equal(page.part("invoice-report-preview"), undefined)
	assert.ok(!page.text().includes("BR-000042"))
	Object.assign(queryState, {
		data: structuredClone(baseReport),
		isPending: false,
		isFetching: false,
		fetchStatus: "idle",
	})
	await page.flush()
	assert.equal(
		page.nodes().find(node => node.type === "WorkspacePageSkeleton"),
		undefined
	)
	assert.ok(page.part("invoice-report-financial-totals"))
	assert.ok(page.text().includes("BR-000042"))
})

test("the dashboard loader covers the first report request and keeps later filter loading inline", async () => {
	const queryState = { isFetching: true, fetchStatus: "fetching" }
	const initialLoadingFallback = jsx("InvoiceLogoLoader", {})
	const page = await fixture({ queryState, initialLoadingFallback })
	assert.deepEqual(page.nodes(), [initialLoadingFallback])

	Object.assign(queryState, {
		isFetching: false,
		fetchStatus: "idle",
		isFetchedAfterMount: true,
	})
	await page.flush()
	assert.ok(page.part("invoice-report-financial-totals"))
	page.input("invoice-report-search", "Buyer")
	Object.assign(queryState, {
		data: undefined,
		isPending: true,
		isFetching: true,
		isFetchedAfterMount: false,
		fetchStatus: "fetching",
	})
	await page.apply()
	assert.equal(page.nodes()[0].type, "WorkspacePageSkeleton")
	assert.equal(page.nodes()[0].props.contentOnly, true)
})

test("background refresh keeps its existing stale-data notice instead of restarting the initial skeleton", async () => {
	const page = await fixture({ queryState: { isFetching: true, fetchStatus: "fetching" } })
	assert.equal(
		page.nodes().find(node => node.type === "WorkspacePageSkeleton"),
		undefined
	)
	assert.match(page.text(), /Refreshing the applied report/)
	assert.equal(page.part("invoice-report-financial-totals"), undefined)
	assert.ok(page.part("invoice-report-filters"))
})

for (const state of ["offline", "error", "paused"]) {
	test(`${state} report states do not get covered by the initial loading skeleton`, async () => {
		const page = await fixture({
			online: state !== "offline",
			queryState: {
				data: undefined,
				isPending: true,
				isFetching: false,
				isError: state === "error",
				fetchStatus: state === "paused" ? "paused" : "idle",
			},
		})
		assert.equal(
			page.nodes().find(node => node.type === "WorkspacePageSkeleton"),
			undefined
		)
		assert.ok(page.part("invoice-report-filters"))
		if (state === "offline") assert.match(page.text(), /require a connection/)
		if (state === "error") assert.match(page.text(), /report could not be refreshed/)
	})
}

test("report defaults to the Philippine month-to-date and displays server totals without precision loss", async () => {
	const page = await fixture()
	assert.equal(page.queries.at(-1).input.from, "2026-12-01")
	assert.equal(page.queries.at(-1).input.to, "2026-12-02")
	assert.match(text(page.part("invoice-report-financial-totals")), /9,007,199,254,740,999\.99/)
	assert.match(text(page.part("invoice-report-financial-totals")), /9,007,199,254,739,999\.98/)
	for (const [key, label, count] of [
		["records", "Matching records", 5],
		["issued", "Issued", 2],
		["drafts", "Drafts", 1],
		["voided", "Voided", 1],
		["cancelled", "Cancelled", 1],
	]) {
		const card = page.part(`invoice-dashboard-count-${key}`)
		assert.equal(text(nodes(card).find(node => node.type === "dt")), label)
		assert.equal(text(nodes(card).find(node => node.type === "dd")), String(count))
	}
	assert.equal(page.format("9007199254740999.01"), "₱9,007,199,254,740,999.01")
	assert.equal(page.format("-0.05"), "-₱0.05")
	assert.equal(page.format("invalid"), "—")
})

test("dashboard presents distinct financial cards and an open record overview without invented trends", async () => {
	const page = await fixture()
	assert.equal(page.nodes().filter(node => node.type === "h1").length, 0)
	assert.ok(page.nodes().some(node => node.type === "h2" && text(node) === "Invoice performance"))
	assert.match(text(page.part("invoice-dashboard-net")), /Net invoiced.*9,007,199,254,739,999\.98/)
	assert.match(
		text(page.part("invoice-dashboard-original")),
		/Original invoiced.*9,007,199,254,740,999\.99/
	)
	assert.match(text(page.part("invoice-dashboard-credits")), /Posted credits.*1,000\.01/)
	assert.match(text(page.part("invoice-dashboard-outstanding")), /Outstanding.*90\.00/)
	assert.match(text(page.part("invoice-dashboard-refunds")), /Recorded tender refunds.*20\.00/)
	assert.ok(
		page.nodes().some(node => node.type === "h3" && text(node) === "Matching invoice records")
	)
	assert.equal(
		page.nodes().some(node => node.type === "details"),
		false
	)
	assert.doesNotMatch(
		page.text(),
		/register below|previous period|growth|trend|conversion|bank balance|cash collected/i
	)
	assert.equal(page.exports.length, 0)
})

test("dashboard status counts use full server totals rather than counting preview rows", async () => {
	const data = structuredClone(baseReport)
	data.truncated = true
	data.totals.recordCount = 412
	data.totals.issuedCount = 287
	data.totals.draftCount = 83
	data.totals.voidedCount = 28
	data.totals.cancelledCount = 14
	const page = await fixture({ data })
	for (const [key, count] of [
		["records", 412],
		["issued", 287],
		["drafts", 83],
		["voided", 28],
		["cancelled", 14],
	])
		assert.equal(
			text(nodes(page.part(`invoice-dashboard-count-${key}`)).find(node => node.type === "dd")),
			String(count)
		)
	assert.equal(
		page.nodes().filter(node => node.props["data-testid"]?.startsWith("invoice-report-row-"))
			.length,
		1
	)
})

test("applying all report filters changes the server query and scopes its cache by current user and company", async () => {
	const page = await fixture()
	page.input("invoice-report-from", "2026-11-01")
	page.input("invoice-report-to", "2026-11-30")
	page.input("invoice-report-branch", "21")
	page.input("invoice-report-status", "paid")
	page.input("invoice-report-delivery", "sent")
	page.input("invoice-report-search", " Buyer ")
	assert.match(page.text(), /Unapplied changes/)
	assert.equal(page.queries.at(-1).input.from, "2026-12-01")
	await page.apply()
	assert.deepEqual(JSON.parse(JSON.stringify(page.queries.at(-1).input)), {
		from: "2026-11-01",
		to: "2026-11-30",
		branchId: 21,
		status: "paid",
		deliveryStatus: "sent",
		search: "Buyer",
	})
	assert.deepEqual(JSON.parse(JSON.stringify(page.queries.at(-1).queryKey.at(-1))), {
		companyId: "company-a",
		userId: "user-a",
	})
	assert.match(
		text(page.part("invoice-report-applied")),
		/2026-11-01.*Registered Branch.*paid.*SMTP accepted.*Buyer/
	)
	assert.doesNotMatch(page.text(), /Unapplied changes/)
})

test("CSV always uses the applied filters even while the user is editing a different draft filter", async () => {
	const page = await fixture()
	page.input("invoice-report-status", "paid")
	await page.apply()
	const applied = JSON.stringify(page.queries.at(-1).input)
	page.input("invoice-report-status", "voided")
	page.input("invoice-report-search", "Unapplied buyer")
	await page.click("Export applied report CSV")
	assert.equal(JSON.stringify(page.exports[0].input), applied)
	assert.equal(page.exports[0].input.status, "paid")
	assert.equal(page.exports[0].input.search, undefined)
	assert.equal(page.exports[0].retry, false)
	assert.equal(page.exports[0].networkMode, "always")
	assert.equal(page.exports[0].staleTime, 0)
	assert.equal(page.exports[0].gcTime, 0)
	assert.equal(page.downloads.length, 1)
	assert.match(page.text(), /CSV exported with 5 matching records using the applied filters/)
})

for (const change of [
	["invoice-report-from", "2026-12-03"],
	["invoice-report-from", "2024-01-01"],
	["invoice-report-to", "2026-02-30"],
	["invoice-report-branch", "999"],
]) {
	test(`invalid report scope cannot update the applied query: ${change.join("=")}`, async () => {
		const page = await fixture()
		const original = JSON.stringify(page.queries.at(-1).input)
		page.input(...change)
		await page.apply()
		assert.equal(JSON.stringify(page.queries.at(-1).input), original)
		assert.match(page.text(), /valid report date range|no more than 366 days|available branch/)
		assert.equal(page.exports.length, 0)
	})
}

test("only available current-company branch options are offered and unresolved options cannot be applied", async () => {
	const page = await fixture({ branchesReady: false })
	assert.equal(
		page.nodes().find(node => node.props.id === "invoice-report-branch").props.disabled,
		true
	)
	page.input("invoice-report-branch", "21")
	await page.apply()
	assert.equal(page.queries.at(-1).input.branchId, undefined)
	assert.match(page.text(), /available branch from the current company setup/)
})

for (const queryState of [
	{ isError: true },
	{ isFetching: true },
	{ isPending: true },
	{ isPlaceholderData: true },
	{ fetchStatus: "paused" },
]) {
	test(`cached totals and rows are hidden when report freshness is uncertain: ${JSON.stringify(queryState)}`, async () => {
		const page = await fixture({ queryState })
		assert.equal(page.part("invoice-report-financial-totals"), undefined)
		assert.equal(page.part("invoice-report-counts"), undefined)
		assert.equal(page.part("invoice-report-row-42"), undefined)
		assert.equal(page.button("Export applied report CSV").props.disabled, true)
		page.button("Export applied report CSV").props.onClick()
		await page.flush()
		assert.equal(page.exports.length, 0)
	})
}

test("offline reports never present cached totals as fresh or export CSV, including a connection change before dispatch", async () => {
	const page = await fixture()
	const click = page.button("Export applied report CSV").props.onClick
	page.setOnline(false)
	assert.equal(page.part("invoice-report-financial-totals"), undefined)
	assert.equal(page.part("invoice-report-counts"), undefined)
	assert.equal(page.part("invoice-report-row-42"), undefined)
	assert.match(page.text(), /Last-loaded totals and rows are hidden while offline/)
	click()
	await page.flush()
	assert.equal(page.exports.length, 0)
	assert.equal(page.queries.at(-1).enabled, false)
})

test("a truncated preview retains full server totals and permits a complete CSV export", async () => {
	const data = structuredClone(baseReport)
	data.truncated = true
	data.rowLimit = 100
	data.totals.recordCount = 250
	const page = await fixture({ data, exportResult: { ...csvFile, rowCount: 250 } })
	assert.match(page.text(), /Preview limited to 100 rows of 250 matching records/)
	assert.match(page.text(), /Totals cover all matched records/)
	await page.click("Export applied report CSV")
	assert.equal(page.downloads.length, 1)
	assert.match(page.text(), /CSV exported with 250 matching records/)
})

test("an over-limit CSV failure leaves no partial download and exposes the server's narrowing guidance", async () => {
	const page = await fixture({
		exportResult: async () => {
			throw new Error("More than 10000 records match. Narrow the report filters before exporting.")
		},
	})
	await page.click("Export applied report CSV")
	assert.equal(page.downloads.length, 0)
	assert.match(page.text(), /Narrow the report filters before exporting/)
})

test("recorded refunds stay visible for excluded invoice statuses and SMTP acceptance is never inbox confirmation", async () => {
	const data = structuredClone(baseReport)
	data.rows = [
		baseRow,
		{ ...baseRow, id: 43, status: "voided", includedInTotals: false, tenderRefunds: "9.99" },
	]
	const page = await fixture({ data })
	assert.match(
		text(page.part("invoice-report-row-43")),
		/voided.*9\.99.*Excluded from sales totals/
	)
	assert.match(page.text(), /Verified tender refunds are reported across all matching records/)
	assert.match(
		text(page.part("invoice-report-counts")).replace(/\s+/g, " "),
		/not subtracted again/
	)
	assert.match(text(page.part("invoice-report-row-42")), /SMTP accepted/)
	assert.match(page.text(), /SMTP acceptance does not confirm inbox delivery/)
	assert.doesNotMatch(text(page.part("invoice-report-row-42")), /Delivered|Bounced/)
	assert.match(page.text(), /Historical source records and manual paper invoices are excluded/)
})

test("an absent legacy email tracking status is a missing send record rather than proof email was never sent", async () => {
	const data = structuredClone(baseReport)
	data.rows[0].deliveryStatus = "not_sent"
	const page = await fixture({ data })
	assert.match(text(page.part("invoice-report-row-42")), /No recorded send/)
	assert.doesNotMatch(text(page.part("invoice-report-row-42")), /Not sent|Never sent/)
})

test("previous workspace placeholder data cannot appear in the next company's report", async () => {
	const queryState = {}
	const page = await fixture({ queryState })
	queryState.isPlaceholderData = true
	page.setProps({ companyId: "company-b", userId: "user-b" })
	await page.flush()
	assert.deepEqual(JSON.parse(JSON.stringify(page.queries.at(-1).queryKey.at(-1))), {
		companyId: "company-b",
		userId: "user-b",
	})
	assert.equal(page.part("invoice-report-financial-totals"), undefined)
	assert.equal(page.part("invoice-report-row-42"), undefined)
	assert.equal(page.button("Export applied report CSV").props.disabled, true)
})

test("applying new filters cancels a pending CSV before the next render commits", async () => {
	let resolve
	const response = new Promise(done => {
		resolve = done
	})
	const page = await fixture({ exportResult: () => response })
	page.button("Export applied report CSV").props.onClick()
	await page.flush()
	page.input("invoice-report-status", "paid")
	page.applyNow()
	resolve(csvFile)
	await settle()
	assert.equal(page.downloads.length, 0)
	await page.flush()
	assert.equal(page.queries.at(-1).input.status, "paid")
})

for (const change of ["filters", "company", "unmount", "offline"]) {
	test(`a late CSV response cannot download after ${change} changes`, async () => {
		let resolve
		const promise = new Promise(done => {
			resolve = done
		})
		const page = await fixture({ exportResult: () => promise })
		page.button("Export applied report CSV").props.onClick()
		page.button("Export applied report CSV").props.onClick()
		await page.flush()
		assert.equal(page.exports.length, 1, "rapid repeated clicks remain one export")
		if (change === "filters") {
			page.input("invoice-report-status", "paid")
			await page.apply()
		}
		if (change === "company") {
			page.setProps({ companyId: "company-b", userId: "user-b" })
			await page.flush()
			assert.equal(page.queries.at(-1).queryKey.at(-1).companyId, "company-b")
		}
		if (change === "unmount") page.unmount()
		if (change === "offline") page.setOnline(false)
		resolve(csvFile)
		await page.flush()
		assert.equal(page.downloads.length, 0)
	})
}

test("a selected branch workspace fixes the report branch and labels the applied totals accurately", async () => {
	const page = await fixture({ workspaceBranchId: 21 })
	const branch = page.nodes().find(node => node.props.id === "invoice-report-branch")
	assert.equal(branch.props.value, "21")
	assert.equal(branch.props.disabled, true)
	assert.equal(page.queries.at(-1).input.branchId, 21)
	assert.match(page.text(), /Registered Branch/)
	assert.equal(page.exports.length, 0)
})
