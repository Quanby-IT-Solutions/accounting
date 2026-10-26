import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const accounting = "apps/web/app/(site)/(workspace)/accounting"
const jsx = (type, props) => ({ type, props })
const flatten = value =>
	Array.isArray(value)
		? value.flatMap(flatten)
		: value && typeof value === "object"
			? [value, ...flatten(value.props?.children)]
			: []
const text = node =>
	Array.isArray(node)
		? node.map(text).join("")
		: node && typeof node === "object"
			? text(node.props?.children)
			: String(node ?? "")

function source(path, imports, fetch) {
	const filename = resolve(root, path)
	const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(
		compiled,
		{
			module,
			exports: module.exports,
			fetch,
			Error,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected preset import: ${name}`)
			},
		},
		{ filename }
	)
	return module.exports
}

function panel(fetch) {
	const state = []
	let cursor = 0
	let refreshes = 0
	const { SetupPresetPanel } = source(
		`${accounting}/components/setup-preset-panel.tsx`,
		{
			"react": {
				useState(initial) {
					const index = cursor++
					if (!(index in state)) state[index] = initial
					return [
						state[index],
						value => {
							state[index] = typeof value === "function" ? value(state[index]) : value
						},
					]
				},
			},
			"@/core/components/ui/button": { Button: "Button" },
			"@/core/lib/api-error": {
				getApiErrorMessage: (payload, fallback) => payload?.error?.message ?? fallback,
			},
			"@/services/realtime/workspace-events": {
				notifyWorkspaceRefresh() {
					refreshes++
				},
			},
		},
		fetch
	)
	const render = () => {
		cursor = 0
		return SetupPresetPanel({
			module: "tax",
			title: "Tax",
			description: "Scoped tax preset",
			rows: [{ code: "VAT12", name: "VAT 12%", detail: "12%" }],
		})
	}
	return {
		render,
		get refreshes() {
			return refreshes
		},
	}
}

function button(tree, label) {
	const match = flatten(tree).find(node => node.type === "Button" && text(node) === label)
	assert.ok(match, `Missing button: ${label}`)
	return match
}

const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}

test("preset previews never initialize records; explicit apply sends only the module and refreshes company snapshots", async () => {
	const requests = []
	const fixture = panel(async (url, options) => {
		requests.push({ url, ...options })
		return { ok: true, json: async () => ({ ok: true, added: 5 }) }
	})
	let tree = fixture.render()
	assert.equal(requests.length, 0)
	button(tree, "Preview preset").props.onClick()
	tree = fixture.render()
	assert.match(text(tree), /VAT12/)
	assert.equal(requests.length, 0)
	button(tree, "Apply preset to my company").props.onClick()
	await settle()
	tree = fixture.render()
	assert.equal(requests.length, 1)
	assert.equal(requests[0].url, "/api/v1/setup/initialize-records")
	assert.equal(requests[0].method, "POST")
	assert.deepEqual(JSON.parse(requests[0].body), { module: "tax" })
	assert.equal(fixture.refreshes, 1)
	assert.match(text(tree), /5 records added/)
	assert.match(text(tree), /Review and save this setup step/)
})

test("preset failures remain visible and never report a successful refresh", async () => {
	const fixture = panel(async () => ({
		ok: false,
		json: async () => ({ error: { message: "Review account 2100 in your company." } }),
	}))
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Apply preset to my company").props.onClick()
	await settle()
	const tree = fixture.render()
	assert.match(text(tree), /Review account 2100 in your company/)
	assert.equal(fixture.refreshes, 0)
	assert.equal(button(tree, "Apply preset to my company").props.disabled, false)
})

test("chart and tax pages offer separate presets while loading only company records", async () => {
	for (const [page, module, count] of [
		["chart-of-accounts", "accounts", 12],
		["tax-configuration", "tax", 5],
	]) {
		const requests = []
		const accounts = Array.from({ length: 12 }, (_, index) => ({
			accountCode: String(index),
			accountName: `Account ${index}`,
			accountType: "Asset",
			normalBalance: "Debit",
		}))
		const loaded = source(
			`${accounting}/${page}/page.tsx`,
			{
				"../components/setup-module-page": { SetupModulePage: "SetupModulePage" },
				"../components/setup-preset-panel": { SetupPresetPanel: "SetupPresetPanel" },
				"./chart-of-account-records": { CHART_OF_ACCOUNT_RECORDS: accounts },
			},
			async url => {
				requests.push(url)
				return { ok: true, json: async () => ({ records: [] }) }
			}
		)
		const props = loaded.default().props
		assert.equal(props.records.length, 0)
		assert.equal(props.beforeContent.props.module, module)
		assert.equal(props.beforeContent.props.rows.length, count)
		assert.equal(requests.length, 0)
		assert.equal((await props.initialLoad()).length, 0)
		assert.deepEqual(requests, [`/api/setup/module-records?module=${page}`])
	}
})

function ledgerPage({ accounts = [], selected = "all", ledger } = {}) {
	let cursor = 0
	const componentImports = new Proxy({}, { get: (_, key) => key })
	const pageImports = {
		"react": {
			useMemo: callback => callback(),
			useEffect() {},
			useState(initial) {
				const index = cursor++
				const value = typeof initial === "function" ? initial() : initial
				if (index === 0) return [selected, () => {}]
				if (index === 7) return [{ ...value, accountCode: selected }, () => {}]
				return [value, () => {}]
			},
		},
		"sonner": { toast: componentImports },
		"@/core/lib/app-access": {
			canAccessAnyCapability: () => true,
			extractAppRoleOrDefault: () => "accountant",
		},
		"@/services/better-auth/auth-client": {
			authClient: { useSession: () => ({ data: { user: {} }, isPending: false }) },
		},
		"@/features/accounting-fmis/accounting-modules": {
			ACCOUNTING_MODULES: [
				{
					slug: "general-ledger",
					category: "Books",
					title: "General Ledger",
					shortTitle: "General Ledger",
				},
			],
			getAccountingCategorySlug: () => "books",
		},
		"@/features/general-ledger/api/use-general-ledger": {
			useGlChartAccountsQuery: () => ({ data: accounts, isLoading: false, isRefetching: false }),
			useGlPeriodsQuery: () => ({ data: [] }),
			useGlAccountLedgerQuery: () => ({ data: ledger, isLoading: false }),
			useCreateGlJournalEntryMutation: () => ({}),
			useExportGlLedgerMutation: () => ({}),
		},
		"@/features/general-ledger/lib/manual-journal-presets": {
			isBookJournalSource: () => false,
			MANUAL_JOURNAL_SOURCES: [],
			manualJournalSourceLabel: value => value,
		},
		"@/features/looseleaf-books/api/use-looseleaf-books": {
			useLooseleafBooksQuery: () => ({ data: { records: [] } }),
		},
	}
	for (const path of [
		"@hugeicons/core-free-icons",
		"@hugeicons/react",
		"@/core/components/psms-module-page",
		"@/core/components/ui/alert",
		"@/core/components/ui/button",
		"@/core/components/ui/input",
		"@/core/components/ui/label",
		"@/core/components/ui/select",
		"@/core/components/ui/table",
		"@/features/accounting-fmis/components/finance-summary-strip",
		"@/features/e-journal/components/e-journal-export-button",
		"@/features/gam/components/create-record-modal",
		"@/features/gam/components/module-loading-skeleton",
		"@/features/gam/components/module-primitives",
	])
		pageImports[path] = componentImports
	return source(`${accounting}/general-ledger/page.tsx`, pageImports).default()
}

test("general ledger account selector shows company API accounts and stays empty for a new company", () => {
	const empty = flatten(ledgerPage()).find(node => node.type === "select")
	assert.deepEqual(
		flatten(empty)
			.filter(node => node.type === "option")
			.map(node => node.props.value),
		["all"]
	)
	const tree = ledgerPage({
		accounts: [
			{
				id: 42,
				accountCode: "PRIVATE-77",
				accountName: "Private company account",
				normalBalance: "debit",
				classification: "Asset",
			},
		],
	})
	const selector = flatten(tree).find(node => node.type === "select")
	assert.deepEqual(
		flatten(selector)
			.filter(node => node.type === "option")
			.map(node => node.props.value),
		["all", "PRIVATE-77"]
	)
	assert.match(text(selector), /Private company account/)
	assert.doesNotMatch(text(selector), /Cash on Hand|Service Revenue/)
})

test("general ledger keeps selected historical code and loaded financial activity visible after account options change", () => {
	const tree = ledgerPage({
		selected: "ARCHIVED-17",
		ledger: {
			accountCode: "ARCHIVED-17",
			beginningBalance: "0",
			totalDebit: "125",
			totalCredit: "0",
			endingBalance: "125",
			lines: [
				{
					lineId: 1,
					entryDate: "2026-10-26",
					referenceNo: "HISTORY-1",
					description: "Historical company transaction",
					accountCode: "ARCHIVED-17",
					accountTitle: "Historical account title",
					debit: "125",
					credit: "0",
					runningBalance: "125",
					source: {},
				},
			],
		},
	})
	const selector = flatten(tree).find(node => node.type === "select")
	assert.match(text(selector), /ARCHIVED-17 — Previously selected account/)
	assert.match(text(tree), /Historical company transaction/)
	assert.match(text(tree), /Historical account title/)
	assert.match(text(tree), /PHP 125.00/)
	assert.doesNotMatch(text(tree), /Loading ledger account mapping/)
})
