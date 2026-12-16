import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const source = readFileSync(
	resolve(
		root,
		"apps/web/features/sales-invoice-official-receipt/components/invoice-series-setup.tsx"
	),
	"utf8"
)
const compiled = ts.transpileModule(source, {
	compilerOptions: {
		module: ts.ModuleKind.CommonJS,
		target: ts.ScriptTarget.ES2022,
		jsx: ts.JsxEmit.ReactJSX,
	},
}).outputText
const templateModule = { exports: loadContractModule("receipt-template.ts") }
const numberingModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/features/sales-invoice-official-receipt/lib/invoice-numbering.ts"),
			"utf8"
		),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{
		module: numberingModule,
		exports: numberingModule.exports,
		require(name) {
			if (name === "@repo/contracts/receipt-template") return templateModule.exports
			throw new Error(`Unexpected numbering import: ${name}`)
		},
	}
)
const { normalizeInvoiceNumbering } = numberingModule.exports
const rawSeries = (overrides = {}) => ({
	id: 1,
	companyId: "company-a",
	documentType: "sales_invoice",
	prefix: "INV",
	startNo: 101,
	nextNo: 105,
	endNo: 200,
	isActive: true,
	isPrimary: true,
	status: "active",
	...overrides,
})
const successResponse = (overrides = {}) => ({
	ok: true,
	status: 201,
	json: async () => ({ series: rawSeries(overrides) }),
})
const clone = value => JSON.parse(JSON.stringify(value))
const jsx = (type, props, key) => ({ type, props, key })
const settle = async () => {
	for (let index = 0; index < 15; index++) await Promise.resolve()
}

function nodes(tree) {
	if (!tree || typeof tree !== "object") return []
	if (Array.isArray(tree)) return tree.flatMap(nodes)
	return [tree, ...nodes(tree.props?.children)]
}

function text(tree) {
	if (typeof tree === "string" || typeof tree === "number") return String(tree)
	if (!tree || typeof tree !== "object") return ""
	if (Array.isArray(tree)) return tree.map(text).join("")
	return text(tree.props?.children)
}

function fixture(
	fetchResponse = async () => successResponse(),
	deadline = milliseconds => AbortSignal.timeout(milliseconds),
	component = "InvoiceSeriesSetup"
) {
	let states = [],
		cleanups = [],
		dependencies = [],
		effects = [],
		index = 0,
		effectIndex = 0
	let tree,
		formKey,
		saved = 0
	const savedSeries = []
	const seriesChanges = []
	let props = {
		companyId: "company-a",
		documentType: "sales_invoice",
		canConfigure: true,
		onSaved: series => {
			saved++
			savedSeries.push(clone(series))
		},
		onSeriesChange: series => seriesChanges.push(series ? clone(series) : null),
	}
	const requests = []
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
			if (!dependencies[slot] || next.some((value, i) => value !== dependencies[slot][i])) {
				dependencies[slot] = next
				effects.push(() => {
					cleanups[slot]?.()
					cleanups[slot] = callback()
				})
			}
		},
	}
	const module = { exports: {} }
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		AbortController,
		AbortSignal: { any: signals => AbortSignal.any(signals), timeout: deadline },
		Date,
		fetch: async (url, options = {}) => {
			requests.push({
				url,
				...options,
				method: options.method ?? "GET",
				...(options.body ? { payload: JSON.parse(options.body) } : {}),
			})
			return fetchResponse(url, options)
		},
		require(name) {
			if (name === "react") return hooks
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name.startsWith("@/core/components/ui/"))
				return new Proxy({}, { get: (_, key) => String(key) })
			if (name === "@/core/lib/api-error")
				return { getApiErrorMessage: (value, fallback) => value?.message ?? fallback }
			if (name === "../lib/invoice-numbering") return numberingModule.exports
			if (name === "./branch-series-setup") return { BranchSeriesSetup: "BranchSeriesSetup" }
			throw new Error(`Unexpected import: ${name}`)
		},
	})
	function unmount() {
		for (const cleanup of cleanups) cleanup?.()
		states = []
		cleanups = []
		dependencies = []
		effects = []
	}
	function render(nextProps = {}) {
		props = { ...props, ...nextProps }
		index = effectIndex = 0
		const outer = module.exports[component](props)
		const form = nodes(outer).find(node => typeof node.type === "function")
		if (component === "InvoiceSeriesSetup" && form?.key !== formKey) {
			unmount()
			formKey = form?.key
		}
		if (component === "InvoiceSeriesSetup") index = effectIndex = 0
		const expand = node => {
			if (!node || typeof node !== "object") return node
			if (Array.isArray(node)) return node.map(expand)
			if (typeof node.type === "function") return expand(node.type(node.props))
			return { ...node, props: { ...node.props, children: expand(node.props?.children) } }
		}
		tree = expand(outer)
		for (const effect of effects.splice(0)) effect()
		return tree
	}
	const result = {
		requests,
		seriesChanges,
		render,
		unmount,
		get saved() {
			return saved
		},
		get savedSeries() {
			return savedSeries
		},
		get tree() {
			return tree
		},
		text: () => text(tree),
		input(key) {
			return nodes(tree).find(node => node.type === "Input" && node.props.id.endsWith(`-${key}`))
		},
		set(key, value) {
			result.input(key).props.onChange({ target: { value } })
			render()
		},
		submit() {
			const button = nodes(tree).find(node => node.type === "Button")
			assert.ok(button)
			button.props.onClick()
			render()
		},
		fill() {
			for (const [key, value] of Object.entries({
				startNo: "000101",
				nextNo: "000105",
				endNo: "000200",
				ptuNo: " PTU-REAL ",
			}))
				result.set(key, value)
		},
	}
	render()
	return result
}

function branchFixture(component, saveFailure, directory = { branches: [], series: [] }) {
	const writes = []
	let directoryRefreshes = 0
	const states = []
	let index = 0
	let tree
	const functions = Object.fromEntries(
		["schemaStatus", "branchSeries", "branchDirectory", "saveBranch", "saveBranchSeries"].map(
			key => [key, { queryOptions: () => ({ key }), mutationOptions: () => ({ key }) }]
		)
	)
	const module = { exports: {} }
	const path =
		component === "settings"
			? "apps/web/app/(site)/(workspace)/settings/branches/page.tsx"
			: "apps/web/features/sales-invoice-official-receipt/components/branch-series-setup.tsx"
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
			require(name) {
				if (name === "react")
					return {
						useRef(initial) {
							const slot = index++
							if (!Object.hasOwn(states, slot)) states[slot] = { current: initial }
							return states[slot]
						},
						useState(initial) {
							const slot = index++
							if (!Object.hasOwn(states, slot)) states[slot] = initial
							return [
								states[slot],
								value => {
									states[slot] = typeof value === "function" ? value(states[slot]) : value
								},
							]
						},
					}
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name.startsWith("@hugeicons/")) return new Proxy({}, { get: (_, key) => String(key) })
				if (name === "./branch-table") return { BranchTable: "BranchTable" }
				if (name === "@/features/branch-workspaces/components/branch-workspaces-provider")
					return {
						useOptionalBranchWorkspaces: () => ({
							refreshDirectory: async () => {
								directoryRefreshes++
							},
						}),
					}
				if (name === "@tanstack/react-query")
					return {
						useQuery: ({ key }) => ({
							data:
								key === "schemaStatus"
									? { birFunctional: true }
									: key === "branchDirectory"
										? { ready: true, canWrite: true, ...directory }
										: [],
							refetch: async () => {},
						}),
						useMutation: ({ key }) => ({
							async mutateAsync(payload) {
								writes.push({ kind: key, payload: clone(payload) })
								if (key === "saveBranchSeries" && saveFailure) throw new Error(saveFailure)
							},
						}),
					}
				if (name.startsWith("@/core/components/ui/"))
					return new Proxy({}, { get: (_, key) => String(key) })
				if (name === "@/core/lib/api-error")
					return { getApiErrorMessage: (value, fallback) => value?.message ?? fallback }
				if (name === "@/services/orpc/client") return { orpc: { einvoiceFunctional: functions } }
				if (name.endsWith("/lib/invoice-numbering")) return numberingModule.exports
				if (name === "@/core/components/loading/workspace-page-skeleton")
					return { WorkspacePageSkeleton: "WorkspacePageSkeleton" }
				throw new Error(`Unexpected branch fixture import: ${name}`)
			},
		}
	)
	function render() {
		index = 0
		tree =
			component === "settings"
				? module.exports.default()
				: module.exports.BranchSeriesSetup({ documentType: "sales_invoice", canConfigure: true })
	}
	render()
	return {
		writes,
		get directoryRefreshes() {
			return directoryRefreshes
		},
		input: id => nodes(tree).find(node => node.type === "Input" && node.props.id === id),
		modal: () => nodes(tree).find(node => node.type === "Dialog" && node.props.open),
		text: () => text(tree),
		click(label) {
			const button = nodes(tree).find(node => node.type === "Button" && text(node).trim() === label)
			assert.ok(button, `${label} is available`)
			button.props.onClick()
			render()
		},
		openEditor(action, branchId, documentType) {
			const table = nodes(tree).find(node => node.type === "BranchTable")
			assert.ok(table, "The branch table is available")
			table.props[action](branchId, documentType)
			render()
		},
		set(id, value) {
			nodes(tree)
				.find(node => node.type === "Input" && node.props.id === id)
				.props.onChange({ target: { value } })
			render()
		},
		async submit() {
			if (component === "settings")
				nodes(tree)
					.find(node => node.type === "form")
					.props.onSubmit({ preventDefault() {} })
			else
				nodes(tree)
					.find(node => node.type === "Button")
					.props.onClick()
			await settle()
			render()
		},
	}
}

test("branch pagination keeps every series for a branch together", () => {
	const states = []
	let stateIndex = 0
	const react = {
		useState(initial) {
			const slot = stateIndex++
			if (!Object.hasOwn(states, slot)) states[slot] = initial
			return [
				states[slot],
				value => {
					states[slot] = typeof value === "function" ? value(states[slot]) : value
				},
			]
		},
		useEffect() {},
		useMemo: callback => callback(),
	}
	function load(path, imports = {}) {
		const module = { exports: {} }
		vm.runInNewContext(
			ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
				compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
			}).outputText,
			{
				module,
				exports: module.exports,
				require(name) {
					if (name === "react") return react
					if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
					if (name.startsWith("@/core/components/ui/") || name.startsWith("@hugeicons/"))
						return new Proxy({}, { get: (_, key) => String(key) })
					assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`)
					return imports[name]
				},
			}
		)
		return module.exports
	}
	const pager = load("apps/web/app/(site)/(workspace)/accounting/components/record-pagination.tsx")
	const { BranchTable } = load(
		"apps/web/app/(site)/(workspace)/settings/branches/branch-table.tsx",
		{
			"../../accounting/components/record-pagination": pager,
		}
	)
	const branches = Array.from({ length: 11 }, (_, index) => ({
		id: index + 1,
		code: String(index).padStart(3, "0"),
		name: `Branch ${index + 1}`,
		address: "Registered address",
		tinBranchSuffix: String(index).padStart(5, "0"),
		isHeadOffice: index === 0,
	}))
	const series = ["sales_invoice", "service_invoice"].map((documentType, index) => ({
		id: index + 1,
		branchCode: branches[9].code,
		branchName: branches[9].name,
		documentType,
		prefix: "B09-",
		startNo: 100,
		nextNo: 110,
		endNo: 200,
		lastIssued: 109,
		atpNo: null,
		ptuNo: null,
		source: "branch",
	}))
	function render() {
		stateIndex = 0
		const tree = BranchTable({
			branches,
			series,
			canWrite: true,
			onEditBranch() {},
			onManageSeries() {},
		})
		const table = nodes(tree).find(node => node.type === "Table")
		const pagerNode = nodes(tree).find(node => node.type === pager.RecordPagination)
		assert.ok(pagerNode, "the table renders the shared pagination controls")
		const controls = pager.RecordPagination(pagerNode.props)
		return {
			table,
			groups: nodes(table).filter(node => node.type === "TableBody"),
			controls,
			button: label => nodes(controls).find(node => node.type === "Button" && text(node) === label),
		}
	}

	let page = render()
	assert.ok(page.table.props.stackOnSmallScreens)
	assert.notEqual(page.table.props.sizing, "natural")
	const firstPageIds = branches.slice(0, 10).map(branch => branch.id)
	assert.deepEqual(
		page.groups.map(group => group.key),
		firstPageIds
	)
	const branchTen = page.groups.at(-1)
	assert.equal(nodes(branchTen).filter(node => node.type === "TableRow").length, 2)
	assert.match(text(branchTen), /sales invoice.*service invoice/)
	const actionMenus = nodes(branchTen).filter(node => node.type === "RowActionsMenu")
	assert.equal(actionMenus.length, 1)
	assert.equal(actionMenus[0].props.label, "Actions for Branch 10")
	assert.equal(
		nodes(actionMenus[0]).filter(node => node.props["aria-label"] === "Manage series for Branch 10")
			.length,
		1
	)
	assert.match(text(page.controls), /Showing 1-10 of 11 branches/)
	assert.equal(page.button("Previous").props.disabled, true)
	page.button("Next").props.onClick()

	page = render()
	assert.deepEqual(
		page.groups.map(group => group.key),
		[11]
	)
	assert.match(text(page.controls), /Showing 11-11 of 11 branches/)
	assert.equal(page.button("Next").props.disabled, true)
	page.button("Previous").props.onClick()
	assert.deepEqual(
		render().groups.map(group => group.key),
		firstPageIds
	)
})

test("adding a branch opens a clean modal and saves registration without allocating numbers", async () => {
	const f = branchFixture("settings", null, { actorBranchId: 8, branches: [], series: [] })
	assert.equal(f.input("branch-code"), undefined, "the form starts closed")
	f.click("Add branch")
	assert.ok(f.modal())
	f.set("branch-name", "Discarded name")
	f.click("Cancel")
	assert.equal(f.modal(), undefined)
	f.click("Add branch")
	assert.equal(f.input("branch-name").props.value, "")
	f.set("branch-code", "009")
	f.set("branch-name", "West")
	f.set("branch-address", "West Road")
	await f.submit()
	assert.deepEqual(
		f.writes.map(write => write.kind),
		["saveBranch"]
	)
	assert.equal(f.writes[0].payload.code, "009")
	assert.equal(f.modal(), undefined)
	assert.equal(f.directoryRefreshes, 1)
})

test("branch settings use the selected registration and preserve the active serial cursor", async () => {
	const f = branchFixture("settings", null, {
		actorBranchId: 8,
		branches: [
			{ id: 8, code: "008", name: "East", address: "East Road", tinBranchSuffix: "10208" },
		],
		series: [
			{
				branchCode: "008",
				source: "branch",
				documentType: "service_invoice",
				prefix: "E",
				startNo: 10,
				nextNo: 23,
				endNo: 99,
				ptuNo: "East permit",
			},
		],
	})
	f.openEditor("onEditBranch", 8)
	assert.equal(f.input("branch-code").props.value, "008")
	assert.equal(f.input("branch-code").props.readOnly, true)
	assert.equal(f.input("tin-suffix").props.value, "10208")
	assert.equal(f.input("ptu-no"), undefined)
	f.set("branch-address", "New East Road")
	await f.submit()
	assert.deepEqual(
		f.writes.map(write => write.kind),
		["saveBranch"]
	)
	f.openEditor("onManageSeries", 8, "service_invoice")
	assert.equal(f.input("ptu-no").props.value, "East permit")
	f.set("range-end", "150")
	await f.submit()
	const saved = f.writes.at(-1).payload
	assert.equal(saved.documentType, "service_invoice")
	assert.equal(saved.nextNo, 23)
	assert.equal(saved.prefix, "E")
	assert.equal(saved.ptuNo, undefined)
	assert.deepEqual(
		f.writes.map(write => write.kind),
		["saveBranch", "saveBranchSeries"]
	)
})

for (const component of ["settings", "embedded"]) {
	const ids =
		component === "settings"
			? { code: "branch-code", start: "range-start", end: "range-end" }
			: { code: "branch-series-code", start: "branch-series-start", end: "branch-series-end" }
	function fillBranch(fixture) {
		if (component === "settings") {
			fixture.openEditor("onManageSeries", 1, "sales_invoice")
			assert.equal(fixture.input("series-prefix"), undefined, "no prefix is asked for")
			fixture.set("ptu-no", "PTU-TEST")
		} else fixture.set(ids.code, "00001")
		fixture.set(ids.start, "000101")
		fixture.set(ids.end, "000200")
	}
	function rangeFixture(message) {
		return branchFixture(component, message, {
			branches: [
				{
					id: 1,
					code: "001",
					name: "Test branch",
					address: "Test address",
					tinBranchSuffix: "00001",
				},
			],
			series: [],
		})
	}

	test(`${component} branch ranges reject invalid and reversed serials before either RPC`, async () => {
		for (const [field, value] of [
			[ids.start, ""],
			[ids.start, "0"],
			[ids.start, "-1"],
			[ids.start, "1.5"],
			[ids.start, "1e3"],
			[ids.end, "1000000000000"],
			[ids.end, "9007199254740992"],
			[ids.end, "000100"],
		]) {
			const f = rangeFixture()
			fillBranch(f)
			f.set(field, value)
			await f.submit()
			assert.equal(f.writes.length, 0, `${field}: ${value}`)
			assert.equal(f.input(field).props.value, value)
			assert.match(
				f.text(),
				value === "000100"
					? /(Range end|Last allowed number) cannot be lower/
					: /whole numbers from 1 to 999,999,999,999/
			)
		}
	})

	test(`${component} branch ranges retain all entered fields after stale or collision rejection`, async () => {
		for (const message of [
			"This series changed while you were editing. Reload its current range.",
			"This range would duplicate an existing invoice number. Choose a distinct prefix or range.",
		]) {
			const f = rangeFixture(message)
			fillBranch(f)
			await f.submit()
			assert.ok(f.text().includes(message))
			assert.match(f.text(), /Your entries are kept.*next unused number before retrying/)
			if (component === "embedded") assert.equal(f.input(ids.code).props.value, "00001")
			assert.equal(f.input(ids.start).props.value, "000101")
			assert.equal(f.input(ids.end).props.value, "000200")
			if (component === "settings") {
				for (const [id, value] of Object.entries({
					"ptu-no": "PTU-TEST",
				}))
					assert.equal(f.input(id).props.value, value)
			}
			assert.equal(f.writes.at(-1).kind, "saveBranchSeries")
			assert.equal(f.writes.at(-1).payload.nextNo, 101)
		}
	})

	test(`${component} branch ranges accept the exact twelve-digit maximum without truncation`, async () => {
		const f = rangeFixture()
		fillBranch(f)
		f.set(ids.start, "999999999999")
		f.set(ids.end, "999999999999")
		await f.submit()
		const saved = f.writes.at(-1)
		assert.equal(saved.kind, "saveBranchSeries")
		assert.equal(saved.payload.startNo, 999_999_999_999)
		assert.equal(saved.payload.nextNo, 999_999_999_999)
		assert.equal(saved.payload.endNo, 999_999_999_999)
		assert.equal(f.input("atp-no"), undefined)
		assert.doesNotMatch(f.text(), /\bATP\b|Authority to Print/i)
		assert.equal(Object.hasOwn(saved.payload, "atpNo"), false)
	})
}

test("normalizing a usable series binds context and preserves missing versus null references", () => {
	assert.deepEqual(
		clone(
			normalizeInvoiceNumbering(
				rawSeries({ atpNo: " ATP-SAVED ", ptuNo: null }),
				"company-a",
				"sales_invoice"
			)
		),
		{
			companyId: "company-a",
			documentType: "sales_invoice",
			prefix: "INV",
			startNo: 101,
			nextNo: 105,
			endNo: 200,
			atpNo: "ATP-SAVED",
			ptuNo: null,
		}
	)
	const legacy = rawSeries({ documentType: "invoice", dateIssued: " 2026-10-27 " })
	delete legacy.companyId
	const normalized = normalizeInvoiceNumbering(legacy, "company-a", "service_invoice")
	assert.equal(normalized.companyId, "company-a")
	assert.equal(normalized.documentType, "service_invoice")
	assert.equal(normalized.dateIssued, "2026-10-27")
	assert.equal(Object.hasOwn(normalized, "atpNo"), false)
	assert.equal(Object.hasOwn(normalized, "ptuNo"), false)
})

test("normalization rejects malformed, mismatched, exhausted and inactive series", () => {
	for (const value of [
		null,
		[],
		"series",
		{},
		...[
			{ prefix: null },
			{ startNo: "101" },
			{ startNo: 0 },
			{ nextNo: 1.5 },
			{ endNo: 1_000_000_000_000 },
			{ endNo: Number.MAX_SAFE_INTEGER + 1 },
			{ startNo: 106 },
			{ nextNo: 201 },
			{ companyId: "company-b" },
			{ companyId: null },
			{ documentType: "service_invoice" },
			{ documentType: "payment_receipt" },
			{ isActive: false },
			{ isPrimary: false },
			{ status: "exhausted" },
			{ atpNo: 123 },
			{ ptuNo: false },
			{ dateIssued: {} },
		].map(rawSeries),
	])
		assert.equal(normalizeInvoiceNumbering(value, "company-a", "sales_invoice"), null)
})

test("footer references normalize separate dates without copying legacy POS data", () => {
	const normalized = normalizeInvoiceNumbering(
		rawSeries({
			atpNo: " ATP-REAL ",
			atpIssuedAt: " 2024-02-23 ",
			looseLeafPermitNo: " LLSM-REAL ",
			looseLeafPermitIssuedAt: " 2024-02-06 ",
			ptuNo: "POS-ONLY",
			dateIssued: "2025-12-01",
		}),
		"company-a",
		"sales_invoice"
	)
	assert.equal(normalized.atpIssuedAt, "2024-02-23")
	assert.equal(normalized.looseLeafPermitNo, "LLSM-REAL")
	assert.equal(normalized.looseLeafPermitIssuedAt, "2024-02-06")
	assert.equal(normalized.dateIssued, "2025-12-01")
	for (const overrides of [
		{ looseLeafPermitNo: "LLSM", looseLeafPermitIssuedAt: "2024-02-30" },
		{ looseLeafPermitIssuedAt: "2024-02-06" },
	])
		assert.equal(
			normalizeInvoiceNumbering(rawSeries(overrides), "company-a", "sales_invoice"),
			null
		)
})

test("new electronic series saves applicable permit dates and omits every ATP field", async () => {
	const f = fixture(async (_url, options) => successResponse(JSON.parse(options.body)))
	f.fill()
	f.set("looseLeafPermitNo", " LLSM-REAL ")
	f.set("looseLeafPermitIssuedAt", "2024-02-06")
	f.set("dateIssued", "2025-12-01")
	f.submit()
	await settle()
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].payload.looseLeafPermitNo, "LLSM-REAL")
	assert.equal(f.requests[0].payload.looseLeafPermitIssuedAt, "2024-02-06")
	for (const key of ["atpNo", "atpIssuedAt", "atpValidUntil"]) {
		assert.equal(f.input(key), undefined)
		assert.equal(Object.hasOwn(f.requests[0].payload, key), false)
	}
	assert.doesNotMatch(f.text(), /\bATP\b|Authority to Print/i)
	assert.equal(f.requests[0].payload.dateIssued, "2025-12-01")
	assert.equal(f.savedSeries[0].looseLeafPermitIssuedAt, "2024-02-06")
})

test("footer issue dates require real calendar dates and their own authorization number", () => {
	for (const [key, value, clearNumber] of [
		["looseLeafPermitIssuedAt", "2024-02-30", false],
		["looseLeafPermitIssuedAt", "2024-02-06", true],
	]) {
		const f = fixture()
		f.fill()
		if (clearNumber) f.set("looseLeafPermitNo", "")
		f.set(key, value)
		f.submit()
		assert.equal(f.requests.length, 0)
		assert.match(f.text(), /Enter (?:a valid|the).*?(?:issue date|number)/)
	}
})

test("electronic footer edits omit hidden ATP fields and ignore their invalid legacy dates", async () => {
	const existing = {
		atpNo: "ATP-OLD",
		atpIssuedAt: "not-a-date",
		atpValidUntil: "2024-02-30",
		looseLeafPermitNo: "LLSM-OLD",
		looseLeafPermitIssuedAt: "2024-02-06",
		ptuNo: "POS-ONLY",
		dateIssued: "2025-12-01",
	}
	const f = fixture(
		async (_url, options) =>
			successResponse({ ...existing, ...(options.body ? JSON.parse(options.body) : {}) }),
		undefined,
		"InvoiceFooterSettings"
	)
	await settle()
	f.render()
	assert.equal(f.input("looseLeafPermitIssuedAt").props.value, "2024-02-06")
	for (const key of ["atpNo", "atpIssuedAt", "atpValidUntil"]) assert.equal(f.input(key), undefined)
	assert.doesNotMatch(f.text(), /\bATP\b|Authority to Print/i)
	f.set("looseLeafPermitNo", " LLSM-UPDATED ")
	f.set("looseLeafPermitIssuedAt", "2024-02-07")
	f.submit()
	await settle()
	f.render()
	assert.equal(f.requests[1].method, "PATCH")
	assert.deepEqual(f.requests[1].payload, {
		id: 1,
		looseLeafPermitNo: "LLSM-UPDATED",
		looseLeafPermitIssuedAt: "2024-02-07",
		looseLeafPermitValidUntil: "",
	})
	assert.equal(f.seriesChanges.at(-1).nextNo, 105)
	assert.equal(f.seriesChanges.at(-1).dateIssued, "2025-12-01")
	assert.equal(f.seriesChanges.at(-1).atpNo, "ATP-OLD")
	assert.equal(f.seriesChanges.at(-1).atpIssuedAt, "not-a-date")
	assert.equal(f.seriesChanges.at(-1).atpValidUntil, "2024-02-30")
	assert.match(f.text(), /footer details saved/)
})

test("existing footer fields can be cleared explicitly without touching cursor or POS fields", async () => {
	const f = fixture(
		async (_url, options) =>
			successResponse(
				options.body
					? JSON.parse(options.body)
					: {
							atpNo: "ATP",
							atpIssuedAt: "2024-02-23",
							looseLeafPermitNo: "LLSM",
							looseLeafPermitIssuedAt: "2024-02-06",
						}
			),
		undefined,
		"InvoiceFooterSettings"
	)
	await settle()
	f.render()
	for (const key of ["looseLeafPermitNo", "looseLeafPermitIssuedAt"]) f.set(key, "")
	f.submit()
	await settle()
	f.render()
	assert.deepEqual(f.requests[1].payload, {
		id: 1,
		looseLeafPermitNo: "",
		looseLeafPermitIssuedAt: "",
		looseLeafPermitValidUntil: "",
	})
	assert.equal(f.seriesChanges.at(-1).looseLeafPermitNo, "")
})

test("a resolved branch series cannot be edited by the company footer form", async () => {
	const f = fixture(
		async () =>
			successResponse({ source: "branch", branchId: 22, prefix: "BR2-", ptuNo: "PTU-002" }),
		undefined,
		"InvoiceFooterSettings"
	)
	await settle()
	f.render()
	assert.equal(f.input("looseLeafPermitNo"), undefined)
	assert.ok(nodes(f.tree).some(node => node.props?.href === "/settings/branches"))
	assert.equal(f.seriesChanges.at(-1).branchId, 22)
	assert.deepEqual(
		f.requests.map(request => request.method),
		["GET"]
	)
})

test("numbering is blank and never saved automatically; non-admins see a useful instruction", () => {
	const f = fixture()
	for (const key of ["startNo", "nextNo", "endNo", "ptuNo", "dateIssued", "prefix"])
		assert.equal(f.input(key).props.value, "")
	assert.equal(f.requests.length, 0)
	f.render({ canConfigure: false })
	assert.match(f.text(), /Ask your company administrator/)
	assert.equal(
		nodes(f.tree).filter(node => node.type === "Input" || node.type === "Button").length,
		0
	)
})

test("explicit save sends the actual company series without assigning branch, terminal or guessed VAT treatment", async () => {
	const f = fixture(async () => successResponse({ nextNo: 107, atpNo: " ATP-SAVED ", ptuNo: null }))
	f.fill()
	f.set("prefix", " INV ")
	f.set("dateIssued", "2026-10-27")
	f.submit()
	await settle()
	f.render()
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].url, "/api/setup/document-series")
	assert.equal(f.requests[0].method, "POST")
	assert.equal(f.requests[0].headers["Content-Type"], "application/json")
	assert.deepEqual(f.requests[0].payload, {
		documentType: "sales_invoice",
		documentTitle: "Sales Invoice",
		startNo: 101,
		nextNo: 105,
		endNo: 200,
		ptuNo: "PTU-REAL",
		dateIssued: "2026-10-27",
		prefix: "INV",
		isPrimary: true,
	})
	assert.equal(f.saved, 1)
	assert.deepEqual(f.savedSeries[0], {
		companyId: "company-a",
		documentType: "sales_invoice",
		prefix: "INV",
		startNo: 101,
		nextNo: 107,
		endNo: 200,
		atpNo: "ATP-SAVED",
		ptuNo: null,
	})
	assert.match(f.text(), /Set up sales invoice numbering/)
})

test("each invalid numbering input explains its own whole-number, zero or maximum error", () => {
	for (const [key, label] of [
		["startNo", "Starting number"],
		["nextNo", "Next unused number"],
		["endNo", "Last allowed number"],
	]) {
		for (const invalid of ["", " ", "-1", "1.5", "1e3", "text"]) {
			const f = fixture()
			f.fill()
			f.set(key, invalid)
			f.submit()
			assert.equal(f.requests.length, 0)
			assert.equal(f.input(key).props["aria-invalid"], true)
			assert.ok(f.text().includes(`Enter a whole number for ${label.toLowerCase()} (digits only).`))
		}
		for (const invalid of ["0", "00000"]) {
			const f = fixture()
			f.fill()
			f.set(key, invalid)
			f.submit()
			assert.equal(f.requests.length, 0)
			assert.equal(f.input(key).props["aria-invalid"], true)
			assert.ok(f.text().includes(`${label} must be at least 1.`))
		}
		const f = fixture()
		f.fill()
		f.set(key, "1000000000000")
		f.submit()
		assert.equal(f.requests.length, 0)
		assert.ok(f.text().includes(`${label} cannot exceed 999,999,999,999.`))
	}
})

test("twelve-digit serials normalize and save without integer truncation", async () => {
	const numbering = {
		startNo: 100_000_000_000,
		nextNo: 123_456_789_012,
		endNo: 999_999_999_999,
	}
	const normalized = normalizeInvoiceNumbering(rawSeries(numbering), "company-a", "sales_invoice")
	assert.equal(normalized.nextNo, numbering.nextNo)
	const f = fixture(async () => successResponse(numbering))
	for (const [key, value] of Object.entries(numbering)) f.set(key, String(value))
	f.submit()
	await settle()
	f.render()
	assert.equal(f.requests.length, 1)
	for (const [key, value] of Object.entries(numbering))
		assert.equal(f.requests[0].payload[key], value)
	assert.equal(f.saved, 1)
	assert.equal(f.savedSeries[0].nextNo, numbering.nextNo)
})

test("a zero first number is explained separately from an exhausted range", () => {
	const zero = fixture()
	zero.fill()
	zero.set("startNo", "00000")
	zero.set("nextNo", "00006")
	zero.set("endNo", "00005")
	zero.submit()
	assert.equal(zero.requests.length, 0)
	assert.match(zero.text(), /Starting number must be at least 1/)
	assert.equal(zero.input("startNo").props.value, "00000")

	const exhausted = fixture()
	exhausted.fill()
	exhausted.set("startNo", "00001")
	exhausted.set("nextNo", "00006")
	exhausted.set("endNo", "00005")
	exhausted.submit()
	assert.equal(exhausted.requests.length, 0)
	assert.ok(
		exhausted
			.text()
			.includes(
				"Next unused number exceeds the last number. This range has no unused numbers; check the range or set up a new one."
			)
	)
	assert.doesNotMatch(exhausted.text(), /must be at least 1/)
})

test("range validation distinguishes reversed boundaries from an already-used next number", () => {
	for (const [values, message] of [
		[
			{ startNo: "201", nextNo: "205", endNo: "200" },
			"Starting number cannot exceed the last number.",
		],
		[
			{ startNo: "101", nextNo: "100", endNo: "200" },
			"Next unused number cannot be lower than the starting number.",
		],
		[
			{ startNo: "101", nextNo: "201", endNo: "200" },
			"Next unused number exceeds the last number. This range has no unused numbers; check the range or set up a new one.",
		],
	]) {
		const f = fixture()
		f.fill()
		for (const [key, value] of Object.entries(values)) f.set(key, value)
		f.submit()
		assert.equal(f.requests.length, 0)
		assert.ok(f.text().includes(message))
	}
})

test("client PTU details are optional and electronic setup never sends ATP fields", async () => {
	for (const ptuNo of ["", " PTU-REAL "]) {
		const f = fixture()
		f.fill()
		f.set("ptuNo", ptuNo)
		f.submit()
		await settle()
		assert.equal(f.requests.length, 1)
		assert.equal(f.saved, 1)
		const payload = f.requests[0].payload
		for (const key of ["atpNo", "atpIssuedAt", "atpValidUntil"])
			assert.equal(Object.hasOwn(payload, key), false)
		assert.equal(Object.hasOwn(payload, "ptuNo"), Boolean(ptuNo.trim()))
		if (ptuNo.trim()) assert.equal(payload.ptuNo, ptuNo.trim())
		assert.equal(Object.hasOwn(payload, "dateIssued"), false)
	}
})

test("optional registration references do not imply CAS registration advice or product approval", () => {
	const f = fixture()
	const optional = nodes(f.tree).find(node => node.type === "details")
	assert.ok(optional, "optional registration details should be disclosed separately")
	for (const key of ["ptuNo", "dateIssued"])
		assert.ok(
			nodes(optional).some(node => node.type === "Input" && node.props.id.endsWith(`-${key}`))
		)
	assert.match(f.text(), /Provider references.*separate source information/i)
	assert.match(f.text(), /client.*PTU|PTU.*client/i)
	assert.match(f.text(), /Leave references blank when no applicable source document is available/)
	assert.match(f.text(), /does not verify approval for this product/)
	assert.match(f.text(), /does not register the client or grant BIR approval/)
	assert.doesNotMatch(f.text(), /\bCAS\b|Acknowledg|\bAC\b|supplier applies/i)
	assert.doesNotMatch(f.text(), /\bATP\b|Authority to Print/i)
})

test("an invalid client PTU issue date does not send a mutation", () => {
	for (const value of ["2026-02-30", "not-a-date"]) {
		const f = fixture()
		f.fill()
		f.set("dateIssued", value)
		f.submit()
		assert.equal(f.requests.length, 0)
		assert.ok(f.text().includes("Enter a valid client PTU issue date."))
	}
})

test("a client PTU date requires its matching PTU number and remains editable after validation", async () => {
	const f = fixture()
	f.fill()
	f.set("ptuNo", " ")
	f.set("dateIssued", "2026-10-27")
	f.submit()
	assert.equal(f.requests.length, 0)
	assert.ok(
		f
			.text()
			.includes("Enter the client's PTU number for this issue date, or leave the PTU date blank.")
	)
	assert.equal(f.input("ptuNo").props["aria-invalid"], true)
	assert.equal(f.input("dateIssued").props.value, "2026-10-27")
	f.set("ptuNo", "CLIENT-PTU")
	f.submit()
	await settle()
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].payload.ptuNo, "CLIENT-PTU")
	assert.equal(f.requests[0].payload.dateIssued, "2026-10-27")
	assert.equal(f.saved, 1)
})

test("server and network errors preserve entries and allow retry", async () => {
	for (const failure of ["server", "network"]) {
		let attempt = 0
		const f = fixture(async () => {
			if (++attempt > 1) return successResponse()
			if (failure === "network") throw new Error("Connection failed")
			return {
				ok: false,
				json: async () => ({ message: "An active primary series already exists." }),
			}
		})
		f.fill()
		f.submit()
		await settle()
		f.render()
		assert.equal(f.saved, 0)
		assert.match(f.text(), failure === "server" ? /already exists/ : /Check your connection/)
		assert.equal(f.input("nextNo").props.value, "000105")
		f.submit()
		await settle()
		assert.equal(f.saved, 1)
		assert.equal(f.requests.length, 2)
	}
})

test("rapid clicks cannot save duplicate series", async () => {
	let finish
	const f = fixture(
		() =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	f.fill()
	f.submit()
	f.submit()
	assert.equal(f.requests.length, 1)
	assert.match(f.text(), /Saving numbering/)
	finish(successResponse())
	await settle()
	assert.equal(f.saved, 1)
})

test("a stalled save reaches its deadline, preserves inputs and permits retry", async () => {
	let attempts = 0
	let timeout
	const f = fixture(
		async (_url, options) => {
			if (++attempts > 1) return successResponse()
			return new Promise((_resolve, reject) => {
				options.signal.addEventListener("abort", () => reject(options.signal.reason), {
					once: true,
				})
			})
		},
		milliseconds => {
			assert.equal(milliseconds, 30_000)
			timeout = new AbortController()
			return timeout.signal
		}
	)
	f.fill()
	f.submit()
	timeout.abort(new DOMException("Request timed out", "TimeoutError"))
	await settle()
	f.render()
	assert.equal(f.saved, 0)
	assert.match(f.text(), /Check your connection/)
	assert.equal(f.input("nextNo").props.value, "000105")
	assert.equal(nodes(f.tree).find(node => node.type === "Button").props.disabled, false)
	f.submit()
	await settle()
	assert.equal(f.requests.length, 2)
	assert.equal(f.saved, 1)
})

test("an existing series conflict succeeds only after verifying the active company series", async () => {
	const f = fixture(async (_url, options) =>
		options.method === "POST"
			? {
					ok: false,
					status: 409,
					json: async () => ({
						message: "An active primary series already exists for this company and document type.",
					}),
				}
			: successResponse({ nextNo: 111 })
	)
	f.fill()
	f.submit()
	await settle()
	f.render()
	assert.equal(f.saved, 1)
	assert.equal(f.requests.length, 2)
	assert.equal(f.requests[1].method, "GET")
	assert.equal(f.requests[1].url, "/api/setup/document-series/resolve?documentType=sales_invoice")
	assert.equal(f.requests[1].cache, "no-store")
	assert.equal(f.requests[1].signal, f.requests[0].signal)
	assert.equal(f.savedSeries[0].nextNo, 111)
	assert.equal(
		nodes(f.tree).some(node => node.props?.role === "alert"),
		false
	)
})

test("missing or malformed successful save payloads are verified once before reporting saved", async () => {
	for (const payload of [
		{},
		{ series: { id: 1 } },
		{ series: rawSeries({ companyId: "company-b" }) },
	]) {
		const f = fixture(async (_url, options) =>
			options.method === "POST"
				? { ok: true, status: 201, json: async () => payload }
				: successResponse({ nextNo: 109 })
		)
		f.fill()
		f.submit()
		await settle()
		f.render()
		assert.equal(f.requests.length, 2)
		assert.equal(f.requests[1].method, "GET")
		assert.equal(f.requests[1].signal, f.requests[0].signal)
		assert.equal(f.saved, 1)
		assert.equal(f.savedSeries[0].nextNo, 109)
	}
})

test("a conflict with missing, exhausted or failed verification is not a successful save", async () => {
	for (const failure of [404, 409, 503, "network", "malformed", "inactive", "mismatched"]) {
		const f = fixture(async (_url, options) => {
			if (options.method === "POST")
				return {
					ok: false,
					status: 409,
					json: async () => ({ message: "A primary series conflicts with this save." }),
				}
			if (failure === "network") throw new Error("Connection failed")
			if (typeof failure === "number")
				return {
					ok: false,
					status: failure,
					json: async () => ({ message: `Verification failed (${failure}).` }),
				}
			return {
				ok: true,
				status: 200,
				json: async () => ({
					series:
						failure === "malformed"
							? {}
							: rawSeries(
									failure === "inactive" ? { isActive: false } : { companyId: "company-b" }
								),
				}),
			}
		})
		f.fill()
		f.submit()
		await settle()
		f.render()
		assert.equal(f.requests.length, 2)
		assert.equal(f.saved, 0)
		assert.equal(f.input("nextNo").props.value, "000105")
		assert.equal(nodes(f.tree).find(node => node.type === "Button").props.disabled, false)
		if (typeof failure === "number")
			assert.ok(f.text().includes(`Verification failed (${failure}).`))
		else
			assert.match(
				f.text(),
				failure === "network" ? /Check your connection/ : /could not be verified/
			)
	}
})

test("verification shares the original save deadline and allows an unknown outcome to be retried", async () => {
	let deadline,
		timeoutCount = 0
	const f = fixture(
		async (_url, options) => {
			if (options.method === "POST")
				return { ok: false, status: 409, json: async () => ({ message: "Series conflict." }) }
			return new Promise((_resolve, reject) =>
				options.signal.addEventListener("abort", () => reject(options.signal.reason), {
					once: true,
				})
			)
		},
		milliseconds => {
			assert.equal(milliseconds, 30_000)
			timeoutCount++
			deadline = new AbortController()
			return deadline.signal
		}
	)
	f.fill()
	f.submit()
	await settle()
	assert.equal(f.requests.length, 2)
	assert.equal(timeoutCount, 1)
	deadline.abort(new DOMException("Request timed out", "TimeoutError"))
	await settle()
	f.render()
	assert.equal(f.saved, 0)
	assert.equal(f.input("nextNo").props.value, "000105")
	assert.match(f.text(), /Check your connection/)
})

test("service invoice setup reports the verified service series rather than another invoice type", async () => {
	const f = fixture(async () => successResponse({ documentType: "service_invoice" }))
	f.render({ documentType: "service_invoice" })
	assert.match(f.text(), /Set up service invoice numbering/)
	f.fill()
	f.submit()
	await settle()
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].payload.documentType, "service_invoice")
	assert.equal(f.savedSeries[0].documentType, "service_invoice")
})

test("switching invoice type aborts stale completion and resets manual fields", async () => {
	let finish
	const f = fixture(
		() =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	f.fill()
	f.submit()
	f.render({ documentType: "service_invoice" })
	assert.equal(f.requests[0].signal.aborted, true)
	assert.equal(f.input("startNo").props.value, "")
	finish(successResponse())
	await settle()
	assert.equal(f.saved, 0)
	assert.match(f.text(), /service invoice range/)
})

test("workspace or invoice-type changes during verification cannot apply a stale series", async () => {
	for (const nextProps of [{ companyId: "company-b" }, { documentType: "service_invoice" }]) {
		let finish
		const f = fixture(async (_url, options) => {
			if (options.method === "POST")
				return { ok: false, status: 409, json: async () => ({ message: "Series conflict." }) }
			return new Promise(resolve => {
				finish = resolve
			})
		})
		f.fill()
		f.submit()
		await settle()
		assert.equal(f.requests.length, 2)
		f.render(nextProps)
		assert.equal(f.requests[1].signal.aborted, true)
		assert.equal(f.input("startNo").props.value, "")
		finish(successResponse())
		await settle()
		assert.equal(f.saved, 0)
	}
})

test("unmounting or removing configuration access cancels stale save callbacks", async () => {
	for (const remove of [f => f.unmount(), f => f.render({ canConfigure: false })]) {
		let finish
		const f = fixture(
			() =>
				new Promise(resolve => {
					finish = resolve
				})
		)
		f.fill()
		f.submit()
		remove(f)
		assert.equal(f.requests[0].signal.aborted, true)
		finish(successResponse())
		await settle()
		assert.equal(f.saved, 0)
	}
})

const DIGIT_LABELS = [
	["startNo", "Starting number"],
	["nextNo", "Next unused number"],
	["endNo", "Last allowed number"],
]

test("numbers are typed at the chosen length, exactly as they print", async () => {
	for (const digits of [6, 8, 12]) {
		const first = "1".padStart(digits, "0")
		const f = fixture(async () => successResponse({ startNo: 1, nextNo: 1, endNo: 500 }))
		f.render({ digits })
		assert.match(f.text(), new RegExp(`have ${digits} digits.*first invoice is ${first}, not 1`))
		assert.doesNotMatch(f.text(), /leading zeros|means 1/i)
		for (const [key, label] of DIGIT_LABELS) {
			f.set("startNo", first)
			f.set("nextNo", first)
			f.set("endNo", "500".padStart(digits, "0"))
			f.set(key, "")
			f.set(key, "5")
			f.submit()
			assert.equal(f.requests.length, 0)
			assert.equal(f.input(key).props["aria-invalid"], true)
			assert.ok(
				f
					.text()
					.includes(
						`${label} must have exactly ${digits} digits. You typed 1. To use 5, type ${"5".padStart(digits, "0")}.`
					)
			)
		}
		f.set("endNo", "500".padStart(digits, "0"))
		f.submit()
		await settle()
		assert.equal(f.requests.length, 1)
		assert.equal(f.requests[0].payload.startNo, 1)
		assert.equal(f.requests[0].payload.endNo, 500)
	}
})

test("a number field refuses letters and extra digits, and the next number follows the start", () => {
	const f = fixture()
	f.render({ digits: 6 })
	f.set("startNo", "000101")
	assert.equal(f.input("nextNo").props.value, "000101")
	for (const refused of ["0001011", "00010a", "-00101", "0001.1"]) {
		f.set("startNo", refused)
		assert.equal(f.input("startNo").props.value, "000101")
	}
	f.set("nextNo", "000105")
	f.set("startNo", "000100")
	assert.equal(f.input("nextNo").props.value, "000105", "a chosen next number is kept")
	f.set("startNo", "000000")
	f.set("endNo", "000200")
	f.submit()
	assert.match(f.text(), /Starting number cannot be 000000. The lowest number is 000001/)
	assert.equal(f.requests.length, 0)
})

test("another length rewrites complete entries and is saved before the range", async () => {
	const order = []
	const f = fixture(async () => {
		order.push("range")
		return successResponse({ startNo: 1, nextNo: 1, endNo: 500 })
	})
	const drafts = []
	f.render({
		digits: 6,
		onDraftChange: values => drafts.push(clone(values)),
		saveDigits: async () => {
			order.push("digits")
			return true
		},
	})
	f.set("startNo", "000001")
	f.set("endNo", "000500")
	f.render({ digits: 8 })
	f.render()
	assert.equal(f.input("startNo").props.value, "00000001")
	assert.equal(f.input("nextNo").props.value, "00000001")
	assert.equal(f.input("endNo").props.value, "00000500")
	assert.deepEqual(drafts.at(-1), {
		startNo: "00000001",
		nextNo: "00000001",
		endNo: "00000500",
	})
	f.submit()
	await settle()
	assert.deepEqual(order, ["digits", "range"])

	const failed = fixture()
	failed.render({ digits: 6, saveDigits: async () => false })
	failed.set("startNo", "000001")
	failed.set("endNo", "000500")
	failed.submit()
	await settle()
	failed.render()
	assert.equal(failed.requests.length, 0)
	assert.match(failed.text(), /length could not be saved, so the numbers were not saved either/)
})

test("branch ranges use the company's number length", async () => {
	const f = branchFixture("settings", undefined, {
		invoiceNumberDigits: 6,
		branches: [
			{ id: 1, code: "001", name: "Test branch", address: "Test", tinBranchSuffix: "00001" },
		],
		series: [
			{
				id: 1,
				branchCode: "001",
				source: "branch",
				documentType: "sales_invoice",
				prefix: "",
				startNo: 1,
				nextNo: 1,
				endNo: 999_999_999_999,
				lastIssued: null,
			},
		],
	})
	f.openEditor("onManageSeries", 1, "sales_invoice")
	assert.equal(f.input("range-start").props.value, "000001")
	// A saved longer number can be shortened, but never saved at the wrong length.
	f.set("range-end", "99999999999")
	assert.equal(f.input("range-end").props.value, "99999999999")
	await f.submit()
	assert.match(f.text(), /Last allowed number must have exactly 6 digits. You typed 11\./)
	f.set("range-end", "000500")
	await f.submit()
	assert.equal(f.writes.length, 1)
	assert.equal(f.writes[0].payload.endNo, 500)
})
