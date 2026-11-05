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
			? node.props?.["aria-hidden"]
				? ""
				: text(node.props?.children)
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

function panel(
	fetch,
	{ module = "tax", rows = [{ code: "VAT12", name: "VAT 12%", detail: "12%" }] } = {}
) {
	const state = []
	let cursor = 0
	let refreshes = 0
	const { SetupPresetPanel } = source(
		`${accounting}/components/setup-preset-panel.tsx`,
		{
			"react": {
				useRef(initial) {
					const index = cursor++
					if (!(index in state)) state[index] = { current: initial }
					return state[index]
				},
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
			"@/core/components/ui/dialog": Object.fromEntries(
				[
					"Dialog",
					"DialogClose",
					"DialogContent",
					"DialogDescription",
					"DialogFooter",
					"DialogHeader",
					"DialogTitle",
					"DialogTrigger",
				].map(name => [name, name])
			),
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
		const tree = SetupPresetPanel({
			module,
			title: "Tax",
			description: "Scoped tax preset",
			rows,
		})
		// The dialog portal only exposes its content while open.
		return tree.props.open
			? tree
			: {
					...tree,
					props: {
						...tree.props,
						children: tree.props.children.filter(node => node.type !== "DialogContent"),
					},
				}
	}
	return {
		render,
		get refreshes() {
			return refreshes
		},
	}
}

function button(tree, label) {
	const match = flatten(tree).find(
		node => ["Button", "DialogTrigger", "DialogClose"].includes(node.type) && text(node) === label
	)
	assert.ok(match, `Missing button: ${label}`)
	return {
		...match,
		props: {
			...match.props.render?.props,
			...match.props,
			onClick:
				match.props.onClick ??
				(() => tree.props.onOpenChange(match.type === "DialogTrigger", { cancel() {} })),
		},
	}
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
	assert.equal(tree.props.open, false)
	assert.doesNotMatch(text(tree), /VAT12/)
	button(tree, "Preview preset").props.onClick()
	tree = fixture.render()
	assert.equal(tree.props.open, true)
	assert.match(text(tree), /VAT12/)
	assert.equal(requests.length, 0)
	button(tree, "Cancel").props.onClick()
	tree = fixture.render()
	assert.equal(tree.props.open, false)
	assert.doesNotMatch(text(tree), /VAT12/)
	assert.equal(requests.length, 0)
	button(tree, "Preview preset").props.onClick()
	tree = fixture.render()
	button(tree, "Apply preset to my company").props.onClick()
	await settle()
	tree = fixture.render()
	assert.equal(requests.length, 1)
	assert.equal(requests[0].url, "/api/v1/setup/initialize-records")
	assert.equal(requests[0].method, "POST")
	assert.deepEqual(JSON.parse(requests[0].body), { module: "tax" })
	assert.equal(fixture.refreshes, 1)
	assert.equal(tree.props.open, false)
	assert.match(text(tree), /5 records added/)
	assert.match(text(tree), /Review and save this setup step/)
})

test("preset failures remain in the modal and can be retried without losing the preview", async () => {
	let requests = 0
	const fixture = panel(async () => {
		requests++
		return requests === 1
			? {
					ok: false,
					json: async () => ({ error: { message: "Review account 2100 in your company." } }),
				}
			: { ok: true, json: async () => ({ ok: true, added: 0 }) }
	})
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Apply preset to my company").props.onClick()
	await settle()
	const tree = fixture.render()
	assert.equal(tree.props.open, true)
	assert.match(text(tree), /VAT12/)
	assert.match(text(tree), /Review account 2100 in your company/)
	assert.equal(fixture.refreshes, 0)
	assert.equal(button(tree, "Apply preset to my company").props.disabled, false)
	button(tree, "Apply preset to my company").props.onClick()
	await settle()
	assert.equal(requests, 2)
	assert.equal(fixture.render().props.open, false)
	assert.match(text(fixture.render()), /All preset codes already exist in your company/)
	assert.equal(fixture.refreshes, 1)
})

test("an in-flight preset cannot be submitted twice or dismissed before its result is known", async () => {
	let resolveRequest
	let requests = 0
	const fixture = panel(() => {
		requests++
		return new Promise(resolve => {
			resolveRequest = resolve
		})
	})
	button(fixture.render(), "Preview preset").props.onClick()
	const apply = button(fixture.render(), "Apply preset to my company")
	apply.props.onClick()
	apply.props.onClick()
	const busy = fixture.render()
	assert.equal(requests, 1)
	assert.equal(button(busy, "Applying preset...").props.disabled, true)
	assert.equal(button(busy, "Cancel").props.disabled, true)
	assert.equal(busy.props.disablePointerDismissal, true)
	assert.equal(
		flatten(busy).find(node => node.type === "DialogContent").props.showCloseButton,
		false
	)
	for (const reason of ["escape-key", "outside-press", "close-press"]) {
		let cancelled = false
		busy.props.onOpenChange(false, {
			reason,
			cancel() {
				cancelled = true
			},
		})
		assert.equal(cancelled, true)
		assert.equal(fixture.render().props.open, true)
	}
	resolveRequest({ ok: true, json: async () => ({ ok: true, added: 1 }) })
	await settle()
	assert.equal(fixture.render().props.open, false)
	assert.equal(fixture.refreshes, 1)
})

test("account previews use natural code order without changing the source preset; tax order stays curated", () => {
	for (const [module, codes, expected] of [
		["accounts", ["5000", "4010", "1100", "900"], ["900", "1100", "4010", "5000"]],
		[
			"tax",
			["VAT12", "VATEX", "ZERO", "NONVAT", "OOS"],
			["VAT12", "VATEX", "ZERO", "NONVAT", "OOS"],
		],
	]) {
		const rows = codes.map(code => ({ code, name: code, detail: "Preset item" }))
		const fixture = panel(
			() => {
				throw new Error("Preview must never send a request")
			},
			{ module, rows }
		)
		button(fixture.render(), "Preview preset").props.onClick()
		const actual = flatten(fixture.render())
			.filter(node => node.type === "tbody")
			.flatMap(node => flatten(node).filter(child => child.type === "tr"))
			.map(node => text(node.props.children[0]))
		assert.deepEqual(actual, expected)
		assert.deepEqual(
			rows.map(row => row.code),
			codes
		)
	}
})

test("chart and tax pages offer separate presets while loading only company records", async () => {
	for (const [page, module, count] of [
		["chart-of-accounts", "accounts", 13],
		["tax-configuration", "tax", 5],
	]) {
		const requests = []
		const accounts = Array.from({ length: 13 }, (_, index) => ({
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
				"@/features/company-profile/api/use-company-tax-registration": {
					useCompanyTaxRegistration: () => ({ regime: "vat", error: null }),
				},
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

function registrationPage(
	page,
	regime,
	fetch = async () => ({ ok: true, json: async () => ({ records: [] }) })
) {
	const accounts = source(
		`${accounting}/chart-of-accounts/chart-of-account-records.ts`,
		{}
	).CHART_OF_ACCOUNT_RECORDS
	return source(
		`${accounting}/${page}/page.tsx`,
		{
			"../components/setup-module-page": { SetupModulePage: "SetupModulePage" },
			"../components/setup-preset-panel": { SetupPresetPanel: "SetupPresetPanel" },
			"./chart-of-account-records": { CHART_OF_ACCOUNT_RECORDS: accounts },
			"@/features/company-profile/api/use-company-tax-registration": {
				useCompanyTaxRegistration: () => ({ regime, error: null }),
			},
		},
		fetch
	).default()
}

test("NON-VAT presets omit output VAT accounts and VAT sales treatments", () => {
	const chart = registrationPage("chart-of-accounts", "non_vat").props
	const accountRows = chart.beforeContent.props.rows
	assert.equal(accountRows.length, 13)
	assert.equal(
		accountRows.some(row => ["1310", "2100"].includes(row.code)),
		false
	)
	assert.equal(
		accountRows.some(row => row.code === "2190" && row.name === "Percentage Tax Payable"),
		true
	)
	assert.equal(
		accountRows.some(row => row.code === "5100" && row.name === "Percentage Tax Expense"),
		true
	)
	const tax = registrationPage("tax-configuration", "non_vat").props
	assert.deepEqual(
		Array.from(tax.beforeContent.props.rows, row => row.code),
		["NONVAT", "VATEX", "OOS"]
	)
	assert.deepEqual(Array.from(tax.fields.find(field => field.key === "taxType").options), [
		"Non-VAT",
		"Exempt sales (no VAT / percentage tax)",
		"Out of Scope",
	])
	assert.equal(tax.defaultDraft.taxType, "Non-VAT")
	assert.equal(
		tax.columns.some(column => column.key === "outputVatAccount"),
		false
	)
	assert.match(tax.description, /seller's liability/)
	assert.match(tax.description, /8% election/)
	assert.match(tax.description, /Withholding can still apply/)
})

test("NON-VAT sales classifications need no output VAT account or payment-form mapping and cannot charge tax", () => {
	const props = registrationPage("tax-configuration", "non_vat").props
	const exempt = "Exempt sales (no VAT / percentage tax)"
	const draft = {
		id: "new",
		code: "CUSTOM",
		taxType: "Non-VAT",
		rate: "0",
		effectiveFrom: "2026-11-05",
		status: "Active",
	}
	assert.equal(props.validateDraft(draft, []), null)
	assert.equal(props.validateDraft({ ...draft, taxType: exempt }, []), null)
	assert.match(props.validateDraft({ ...draft, rate: "3" }, []), /zero-tax/)
	assert.match(props.validateDraft({ ...draft, taxType: "VATable" }, []), /NON-VAT companies/)
	assert.match(props.validateDraft({ ...draft, taxType: "Zero Rated" }, []), /NON-VAT companies/)
	assert.equal(
		props.fields.find(field => field.key === "outputVatAccount").visibleWhen(draft),
		false
	)
	const requirements = props.requirements([draft])
	assert.equal(requirements.find(item => item.label === "NON-VAT sales classification").met, true)
	assert.equal(requirements.find(item => item.label === "No VAT sales rules").met, true)
	assert.equal(
		props
			.requirements([{ ...draft, taxType: "VATable" }])
			.find(item => item.label === "No VAT sales rules").met,
		false
	)
	assert.equal(props.canArchive({ code: "VAT12", taxType: "VATable", isDefault: "No" }, []), null)
})

test("NON-VAT lists label exempt sales and retain existing company rows", async () => {
	const props = registrationPage("tax-configuration", "non_vat", async () => ({
		ok: true,
		json: async () => ({
			records: [
				{ id: "historic", code: "VATEX", taxType: "VAT Exempt" },
				{ id: "old-vat", code: "VAT12", taxType: "VATable" },
			],
		}),
	})).props
	const rows = await props.initialLoad()
	assert.equal(rows[0].taxType, "Exempt sales (no VAT / percentage tax)")
	assert.equal(rows[1].code, "VAT12")
})

test("presets wait for company registration and ask for configuration when it is missing", () => {
	for (const page of ["chart-of-accounts", "tax-configuration"]) {
		assert.equal(registrationPage(page, "loading").type, "p")
		const tree = registrationPage(page, "unconfigured")
		assert.equal(tree.props.beforeContent.type, "p")
		assert.match(text(tree.props.beforeContent), /Business Tax Registration in Company Profile/)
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
