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
	{
		module = "tax",
		rows = [{ code: "VAT12", name: "VAT 12%", detail: "12%" }],
		savedRecords = [],
		onApplied = async () =>
			rows.map(row => ({
				[module === "accounts" ? "accountCode" : "code"]: row.code,
				status: "Active",
			})),
	} = {}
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
			savedRecords,
			onApplied,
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
	assert.match(text(tree), /5 new tax codes saved/)
	assert.match(text(tree), /Verified 1 saved code/)
	assert.doesNotMatch(text(tree), /Review and save this setup step/)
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
	assert.match(text(fixture.render()), /already saved/)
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
		const before = props.beforeContent({ records: [], refreshRecords: async () => [] })
		const preset = flatten(before).find(node => node.type === "SetupPresetPanel")
		assert.equal(preset.props.module, module)
		assert.equal(preset.props.rows.length, count)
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
	const accountRows = flatten(
		chart.beforeContent({ records: [], refreshRecords: async () => [] })
	).find(node => node.type === "SetupPresetPanel").props.rows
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
		Array.from(
			flatten(tax.beforeContent({ records: [], refreshRecords: async () => [] })).find(
				node => node.type === "SetupPresetPanel"
			).props.rows,
			row => row.code
		),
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
		const before = tree.props.beforeContent({ records: [], refreshRecords: async () => [] })
		assert.equal(before.type, "p")
		assert.match(text(before), /Business Tax Registration in Company Profile/)
	}
})

test("preview distinguishes saved active and archived records from missing codes", () => {
	const rows = ["NONVAT", "VATEX", "OOS"].map(code => ({ code, name: code, detail: "0%" }))
	const savedRecords = [
		{ code: "NONVAT", name: "Customized name", status: "Active", isDefault: "Yes" },
		{ code: "VATEX", name: "Archived custom name", status: "Archived" },
	]
	const before = JSON.stringify(savedRecords)
	const fixture = panel(
		() => {
			throw new Error("Preview must not save")
		},
		{ rows, savedRecords }
	)
	button(fixture.render(), "Preview preset").props.onClick()
	const preview = text(fixture.render())
	assert.match(preview, /Already saved · Active/)
	assert.match(preview, /Already saved · Archived/)
	assert.match(preview, /Will add/)
	assert.equal(JSON.stringify(savedRecords), before)
})

test("apply waits for authoritative saved records before closing or notifying other pages", async () => {
	let resolveRead
	let reads = 0
	const fixture = panel(async () => ({ ok: true, json: async () => ({ ok: true, added: 1 }) }), {
		onApplied: () => {
			reads++
			return new Promise(resolve => {
				resolveRead = resolve
			})
		},
	})
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Apply preset to my company").props.onClick()
	await settle()
	const busy = fixture.render()
	assert.equal(reads, 1)
	assert.equal(busy.props.open, true)
	assert.equal(button(busy, "Verifying saved records...").props.disabled, true)
	assert.equal(fixture.refreshes, 0)
	assert.doesNotMatch(text(busy), /new tax code saved/)
	resolveRead([{ code: "VAT12", status: "Active" }])
	await settle()
	assert.equal(fixture.render().props.open, false)
	assert.equal(fixture.refreshes, 1)
	assert.match(text(fixture.render()), /1 new tax code saved/)
})

test("an already saved archived code is verified without reactivation or a second save step", async () => {
	const record = {
		code: "VATEX",
		status: "Archived",
		name: "Preserved exemption",
		outputVatAccount: "Custom mapping",
		isDefault: "No",
	}
	const before = JSON.stringify(record)
	let posts = 0
	const fixture = panel(
		async () => {
			posts++
			return { ok: true, json: async () => ({ ok: true, added: 0 }) }
		},
		{
			rows: [{ code: "VATEX", name: "Preset exemption", detail: "0%" }],
			savedRecords: [record],
			onApplied: async () => [record],
		}
	)
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Apply preset to my company").props.onClick()
	await settle()
	assert.equal(posts, 1)
	assert.match(text(fixture.render()), /already saved/)
	assert.match(text(fixture.render()), /1 remains archived/)
	assert.doesNotMatch(text(fixture.render()), /setup.ready|Review and save/i)
	assert.equal(JSON.stringify(record), before)
})

test("a successful save followed by failed reload stays visible and retries the read only", async () => {
	let posts = 0,
		reads = 0
	const fixture = panel(
		async () => {
			posts++
			return { ok: true, json: async () => ({ ok: true, added: 1 }) }
		},
		{
			onApplied: async () => {
				if (++reads === 1) throw new Error("Saved records are temporarily unavailable.")
				return [{ code: "VAT12", status: "Active" }]
			},
		}
	)
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Apply preset to my company").props.onClick()
	await settle()
	let tree = fixture.render()
	assert.equal(tree.props.open, true)
	assert.equal(fixture.refreshes, 0)
	const footer = flatten(tree).find(node => node.type === "DialogFooter")
	assert.match(text(footer), /save request succeeded/)
	assert.match(text(footer), /Saved records are temporarily unavailable/)
	assert.equal(flatten(footer).filter(node => node.props?.role === "alert").length, 1)
	assert.equal(flatten(tree).filter(node => node.props?.role === "alert").length, 1)
	button(tree, "Close").props.onClick()
	assert.match(text(fixture.render()), /save request succeeded/)
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Retry saved records").props.onClick()
	await settle()
	tree = fixture.render()
	assert.equal(posts, 1)
	assert.equal(reads, 2)
	assert.equal(tree.props.open, false)
	assert.equal(fixture.refreshes, 1)
	assert.match(text(tree), /1 new tax code saved/)
})

test("a successful older backend response cannot claim the preview was saved when codes are missing", async () => {
	let posts = 0
	const fixture = panel(
		async () => {
			posts++
			return { ok: true, json: async () => ({ ok: true, added: 0 }) }
		},
		{
			module: "accounts",
			rows: [{ code: "2190", name: "Percentage tax payable", detail: "Liability" }],
			onApplied: async () => [{ accountCode: "2100", status: "Active" }],
		}
	)
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Apply preset to my company").props.onClick()
	await settle()
	assert.equal(fixture.render().props.open, true)
	assert.match(text(fixture.render()), /Missing codes: 2190/)
	assert.match(text(fixture.render()), /different versions/)
	assert.doesNotMatch(text(fixture.render()), /already saved/)
	button(fixture.render(), "Retry saved records").props.onClick()
	await settle()
	assert.equal(posts, 1)
	assert.equal(fixture.refreshes, 0)
})

test("NON-VAT setup identifies preserved incompatible rules and default without changing saved facts", () => {
	const records = [
		{
			code: "VAT12",
			name: "Existing sales VAT",
			taxType: "VATable",
			rate: "12",
			status: "Active",
			isDefault: "Yes",
		},
		{
			code: "ZERO",
			name: "Existing zero rating",
			taxType: "Zero Rated",
			rate: "0",
			status: "Active",
			isDefault: "No",
		},
		{
			code: "NONVAT",
			name: "Custom Non-VAT",
			taxType: "Non-VAT",
			rate: "0",
			status: "Active",
			isDefault: "No",
		},
	]
	const before = JSON.stringify(records)
	const props = registrationPage("tax-configuration", "non_vat").props
	const content = props.beforeContent({ records, refreshRecords: async () => records })
	const alert = flatten(content).find(node => node.props?.role === "alert")
	assert.match(text(alert), /VAT12 \(Existing sales VAT, default\)/)
	assert.match(text(alert), /ZERO \(Existing zero rating\)/)
	assert.match(text(alert), /choose a compatible zero-tax default/)
	assert.match(text(alert), /does not rename existing records/)
	assert.equal(JSON.stringify(records), before)
	const compatible = props.beforeContent({
		records: [records[2]],
		refreshRecords: async () => [records[2]],
	})
	assert.equal(
		flatten(compatible).some(node => node.props?.role === "alert"),
		false
	)
})

async function modulePage(initialLoad) {
	const states = [],
		dependencies = []
	let stateIndex = 0,
		effectIndex = 0,
		effects = [],
		context,
		tree
	const component = new Proxy({}, { get: (_, name) => name })
	const hooks = {
		useState(initial) {
			const index = stateIndex++
			if (!Object.hasOwn(states, index))
				states[index] = typeof initial === "function" ? initial() : initial
			return [
				states[index],
				value => {
					states[index] = typeof value === "function" ? value(states[index]) : value
				},
			]
		},
		useRef(initial) {
			return hooks.useState(() => ({ current: initial }))[0]
		},
		useMemo: callback => callback(),
		useEffect(callback, values) {
			const index = effectIndex++
			if (
				!dependencies[index] ||
				values.some((value, offset) => value !== dependencies[index][offset])
			) {
				dependencies[index] = values
				effects.push(callback)
			}
		},
	}
	const imports = Object.fromEntries(
		[
			"@/core/components/brand/qaccounting-brand",
			"@/core/components/data-table/data-table-row-actions",
			"@/core/components/directory-summary-card",
			"@/core/components/psms-module-page",
			"@/core/components/ui/badge",
			"@/core/components/ui/button",
			"@/core/components/ui/dialog",
			"@/core/components/ui/input",
			"@/core/components/ui/label",
			"@/core/components/ui/record-table-viewport",
			"@/core/components/ui/row-actions-menu",
			"@/core/components/ui/textarea",
			"@/features/gam/components/module-primitives",
			"@hugeicons/core-free-icons",
			"@hugeicons/react",
			"./company-logo-upload",
			"./company-registered-taxes",
			"./setup-loading-skeleton",
			"./setup-step-navigation",
		].map(name => [name, component])
	)
	Object.assign(imports, {
		"react": hooks,
		"next/image": { default: "Image" },
		"next/navigation": {
			usePathname: () => "/accounting/chart-of-accounts",
			useRouter: () => ({ push() {}, refresh() {} }),
		},
		"sonner": { toast: { success() {}, error() {} } },
		"@/core/lib/app-access": {
			canAccessAnyCapability: () => true,
			extractAppRoleOrDefault: () => "company_admin",
		},
		"@/core/lib/setup-progress": { SETUP_FLOW_STEPS: [] },
		"@/services/better-auth/auth-client": {
			authClient: {
				useSession: () => ({ data: { user: { companyId: "test-company" } }, isPending: false }),
			},
		},
		"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
		"@/features/auth/api/session.hooks": { useSignOutMutation: () => ({}) },
		"./setup-record-table.module.css": { default: {} },
		"./setup-onboarding-context": {
			useSetupOnboardingMode: () => false,
			useSetupProgress: () => ({
				state: { companyId: "test-company" },
				drafts: {},
				clearDraft() {},
				storeDraft() {},
			}),
		},
	})
	const { SetupModulePage } = source(
		`${accounting}/components/setup-module-page.tsx`,
		imports,
		() => {
			throw new Error("Unexpected write")
		}
	)
	const props = registrationPage("chart-of-accounts", "non_vat").props
	const render = () => {
		stateIndex = effectIndex = 0
		tree = SetupModulePage({
			...props,
			initialLoad,
			beforeContent(value) {
				context = value
				return null
			},
		})
		for (const effect of effects.splice(0)) effect()
		return tree
	}
	render()
	await settle()
	render()
	return {
		render,
		get context() {
			return context
		},
		get tree() {
			return tree
		},
	}
}

test("the setup page awaited reload updates its actual saved rows and rejects stale parallel reads", async () => {
	const old = { id: "old", accountCode: "1010", accountName: "Preserved", status: "Archived" }
	const added = {
		id: "added",
		accountCode: "2190",
		accountName: "Percentage tax payable",
		status: "Active",
	}
	let next = async () => [old]
	const page = await modulePage(() => next())
	assert.equal(page.context.records.length, 1)
	let finishRead
	next = () =>
		new Promise(resolve => {
			finishRead = resolve
		})
	const pending = page.context.refreshRecords()
	page.render()
	assert.equal(page.context.records.length, 1)
	finishRead([old, added])
	const saved = await pending
	page.render()
	assert.equal(saved.length, 2)
	assert.equal(page.context.records.length, 2)
	assert.equal(page.context.records[0].status, "Archived")
	assert.ok(
		flatten(page.tree).some(
			node => node.type === "DataTableRowActions" && node.props.row.id === "added"
		)
	)
	const staleRead = page.context.refreshRecords()
	const staleRejected = assert.rejects(staleRead, /Setup changed while records were loading/)
	const finishStale = finishRead
	const currentRead = page.context.refreshRecords()
	finishRead([old, added])
	await currentRead
	finishStale([old])
	await staleRejected
	page.render()
	assert.equal(page.context.records.length, 2)
})

test("successful preset verification clears an earlier snapshot load failure in the workspace", async () => {
	let next = async () => {
		throw new Error("Unable to load saved chart.")
	}
	const page = await modulePage(() => next())
	assert.match(text(page.tree), /Unable to load saved chart/)
	next = async () => [
		{ id: "saved", accountCode: "2190", accountName: "Saved payable", status: "Active" },
	]
	const fixture = panel(async () => ({ ok: true, json: async () => ({ ok: true, added: 1 }) }), {
		module: "accounts",
		rows: [{ code: "2190", name: "Preset payable", detail: "Liability" }],
		onApplied: () => page.context.refreshRecords(),
	})
	button(fixture.render(), "Preview preset").props.onClick()
	button(fixture.render(), "Apply preset to my company").props.onClick()
	await settle()
	page.render()
	assert.equal(fixture.render().props.open, false)
	assert.equal(page.context.records[0].accountCode, "2190")
	assert.doesNotMatch(text(page.tree), /Unable to load saved chart/)
})

test("saved-record refresh does not clear an editor's later validation error", async () => {
	let next = async () => {
		throw new Error("Unable to load saved chart.")
	}
	const page = await modulePage(() => next())
	page.tree.props.headerChildren.props.onClick()
	page.render()
	const dialog = flatten(page.tree).find(node => node.type === "Dialog" && node.props.open)
	await button(dialog, "Add Account").props.onClick()
	page.render()
	assert.match(text(page.tree), /Account Code is required/)
	next = async () => [
		{ id: "saved", accountCode: "2190", accountName: "Saved payable", status: "Active" },
	]
	await page.context.refreshRecords()
	page.render()
	assert.match(text(page.tree), /Account Code is required/)
	assert.doesNotMatch(text(page.tree), /Unable to load saved chart/)
})

function ledgerPage({ accounts = [], selected = "all", ledger } = {}) {
	let cursor = 0
	const componentImports = new Proxy({}, { get: (_, key) => key })
	const pageImports = {
		"next/link": { default: "Link" },
		"next/navigation": { useSearchParams: () => new URLSearchParams() },
		"react": {
			Suspense: "Suspense",
			useMemo: callback => callback(),
			useEffect() {},
			useState(initial) {
				const index = cursor++
				const value = typeof initial === "function" ? initial() : initial
				if (index === 1) return [selected, () => {}]
				if (index === 8) return [{ ...value, accountCode: selected }, () => {}]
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
		"@/core/components/accounting/override-delete-button",
		"@/core/components/psms-module-page",
		"@/core/components/ui/alert",
		"@/core/components/ui/button",
		"@/core/components/ui/input",
		"@/core/components/ui/label",
		"@/core/components/ui/row-actions-menu",
		"@/core/components/ui/select",
		"@/core/components/ui/table",
		"@/features/accounting-fmis/components/finance-summary-strip",
		"@/features/e-journal/components/e-journal-export-button",
		"@/features/gam/components/create-record-modal",
		"@/features/gam/components/module-loading-skeleton",
		"@/features/gam/components/module-primitives",
	])
		pageImports[path] = componentImports
	pageImports["@/core/lib/api-error"] = source("apps/web/core/lib/api-error.ts", {})
	const render = node => {
		if (typeof node?.type === "function") return render(node.type(node.props))
		if (node?.type === "Suspense") return render(node.props.children)
		return node
	}
	return render(source(`${accounting}/general-ledger/page.tsx`, pageImports).default())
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
