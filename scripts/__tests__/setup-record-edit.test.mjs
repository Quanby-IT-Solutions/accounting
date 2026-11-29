import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const repoRoot = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(repoRoot, "package.json"))("typescript")
const accountingDirectory = "apps/web/app/(site)/(workspace)/accounting"
const clone = value => JSON.parse(JSON.stringify(value))
const jsx = (type, props) => ({ type, props })
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
const deferred = () => {
	let resolve
	const promise = new Promise(accept => {
		resolve = accept
	})
	return { promise, resolve }
}

function loadSource(path, modules, fetch, globals = {}) {
	const filename = resolve(repoRoot, path)
	const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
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
			crypto,
			console,
			...globals,
			require(name) {
				if (name === "sonner") return { toast: { success: () => {} } }
				if (Object.hasOwn(modules, name)) return modules[name]
				if (name === "@/features/company-profile/api/use-company-tax-registration")
					return { useCompanyTaxRegistration: () => ({ regime: "vat", error: null }) }
				if (name.endsWith(".module.css"))
					return { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
				if (name === "@repo/contracts/company-readiness")
					return loadSource("packages/contracts/src/company-readiness.ts", {}, fetch)
				if (name === "../components/setup-preset-panel")
					return { SetupPresetPanel: "SetupPresetPanel" }
				if (
					name.startsWith("@/core/components/") ||
					name === "@/features/gam/components/module-primitives" ||
					name.startsWith("@hugeicons/") ||
					name.startsWith("next/") ||
					[
						"./company-logo-upload",
						"./company-registered-taxes",
						"./setup-loading-skeleton",
					].includes(name)
				)
					return new Proxy({}, { get: (_, key) => key })
				throw new Error(`Unexpected chart page import: ${name}`)
			},
		},
		{ filename }
	)
	return module.exports
}

function serverFixture(status = "Active") {
	let row = {
		id: "42",
		referenceNo: "COA-42",
		accountCode: "4200",
		accountName: "Custom Revenue",
		accountType: "Income",
		normalBalance: "Credit",
		isPostingAccount: "Yes",
		isSystemRequired: "No",
		accountNotes: "Original account notes.",
	}
	let accountStatus = status.toLowerCase().replaceAll(" ", "_")
	let isActive = accountStatus === "active"
	const records = () => [
		{
			...row,
			status:
				{ draft: "Draft", active: "Active", for_review: "For Review", archived: "Archived" }[
					accountStatus
				] ?? (isActive ? "Active" : "Archived"),
		},
	]
	const requests = []
	const server = {
		requests,
		failure: null,
		nextRead: null,
		nextReadFailure: null,
		beforePatch: null,
		get rows() {
			return clone(records())
		},
		async fetch(url, options = {}) {
			const request = { url, method: options.method ?? "GET" }
			if (options.body) request.body = JSON.parse(options.body)
			requests.push(request)
			if (url === "/api/setup/module-records?module=chart-of-accounts") {
				const snapshot = clone(records())
				const read = server.nextRead
				const failure = server.nextReadFailure
				server.nextRead = null
				server.nextReadFailure = null
				if (read) await read
				if (failure === "http")
					return { ok: false, status: 503, json: async () => ({ message: "Read unavailable." }) }
				return { ok: true, json: async () => ({ records: snapshot }) }
			}
			assert.equal(url, "/api/v1/setup/records/accounts/42")
			assert.equal(options.method, "PATCH")
			assert.equal(options.headers["Content-Type"], "application/json")
			if (server.beforePatch) await server.beforePatch
			if (server.failure === "network") throw new Error("Network unavailable")
			if (server.failure === "http")
				return { ok: false, json: async () => ({ message: "Account code already exists." }) }
			const { status: nextStatus, ...fields } = request.body
			row = { ...row, ...fields }
			// Match the backend's explicit account lifecycle and posting eligibility.
			accountStatus = nextStatus.toLowerCase().replaceAll(" ", "_")
			isActive = accountStatus === "active"
			return { ok: true, json: async () => ({ ok: true }) }
		},
	}
	return server
}

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children), ...nodes(value.props?.headerChildren)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	return text(value.props?.children)
}

function visibleText(value) {
	if (Array.isArray(value)) return value.map(visibleText).join("")
	if (value?.type === "Dialog" && !value.props.open) return ""
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	return visibleText(value.props?.children)
}

function visibleNodes(value) {
	if (Array.isArray(value)) return value.flatMap(visibleNodes)
	if (!value || typeof value !== "object" || (value.type === "Dialog" && !value.props.open))
		return []
	return [
		value,
		...visibleNodes(value.props?.children),
		...visibleNodes(value.props?.headerChildren),
	]
}

async function mount(
	server,
	overrides = {},
	pageSlug = "chart-of-accounts",
	onboarding = false,
	drafts = {},
	progressOptions = {}
) {
	const states = [],
		dependencies = []
	const focusEvents = []
	const navigation = []
	const readinessRefreshes = []
	const cleanups = []
	let stateIndex = 0,
		effectIndex = 0,
		effects = [],
		tree,
		refreshCallback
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
		useMemo: callback => callback(),
		useRef(initial) {
			const index = stateIndex++
			if (!Object.hasOwn(states, index)) states[index] = { current: initial }
			return states[index]
		},
		useEffect(callback, next) {
			const index = effectIndex++
			if (!dependencies[index] || next?.some((value, i) => value !== dependencies[index][i])) {
				dependencies[index] = next
				effects.push(callback)
			}
		},
	}
	const runtime = { jsx, jsxs: jsx, Fragment: "Fragment" }
	const props = loadSource(
		`${accountingDirectory}/${pageSlug}/page.tsx`,
		{
			"react/jsx-runtime": runtime,
			"@/core/lib/api-error": { getApiErrorMessage: (data, fallback) => data?.message ?? fallback },
			"../components/setup-module-page": { SetupModulePage: "SetupModulePage" },
			"./chart-of-account-records": { CHART_OF_ACCOUNT_RECORDS: [] },
		},
		server.fetch
	).default().props
	const { SetupModulePage } = loadSource(
		`${accountingDirectory}/components/setup-module-page.tsx`,
		{
			"react": hooks,
			"react/jsx-runtime": runtime,
			"next/navigation": {
				usePathname: () => `/accounting/${pageSlug}`,
				useRouter: () => ({
					push: href => navigation.push(href),
					refresh() {},
				}),
			},
			"@/core/lib/app-access": {
				canAccessAnyCapability: () => true,
				extractAppRoleOrDefault: () => "company_admin",
			},
			"@/services/better-auth/auth-client": {
				authClient: { useSession: () => ({ data: { user: {} }, isPending: false }) },
			},
			"@/services/realtime/use-realtime-refresh": {
				useRealtimeRefresh(callback) {
					refreshCallback = callback
				},
			},
			"@/features/auth/api/session.hooks": { useSignOutMutation: () => ({}) },
			"./setup-onboarding-context": {
				useSetupOnboardingMode: () => onboarding,
				useSetupProgress: () => ({
					state: { companyId: "test-company", ...progressOptions.state },
					drafts,
					storeDraft() {},
					clearDraft() {},
					refresh: async () => {
						readinessRefreshes.push("refresh")
						return progressOptions.refresh ? await progressOptions.refresh() : null
					},
				}),
			},
			"./setup-step-navigation": {},
			"@/core/lib/setup-progress": { SETUP_FLOW_STEPS: progressOptions.steps ?? [] },
		},
		server.fetch,
		{
			document: {
				getElementById(id) {
					if (!nodes(tree).some(node => node.props?.id === id)) return null
					return {
						focus: () => focusEvents.push(["focus", id]),
						scrollIntoView: () => focusEvents.push(["scroll", id]),
					}
				},
			},
			requestAnimationFrame: callback => queueMicrotask(() => callback(0)),
		}
	)
	function render() {
		stateIndex = effectIndex = 0
		tree = SetupModulePage({ ...props, ...overrides })
		for (const callback of effects.splice(0)) {
			const cleanup = callback()
			if (typeof cleanup === "function") cleanups.push(cleanup)
		}
		return tree
	}
	const fixture = {
		render,
		focusEvents,
		navigation,
		readinessRefreshes,
		unmount: () => cleanups.forEach(cleanup => cleanup()),
		refresh: () => refreshCallback(),
		row: () => nodes(tree).find(node => node.type === "DataTableRowActions")?.props.row,
		pending: () => nodes(tree).find(node => node.type === "Dialog" && node.props.open),
		text: () => text(tree),
		visibleText: () => visibleText(tree),
		continue() {
			const button = nodes(tree).find(
				node =>
					node.type === "Button" &&
					["Continue", "Save and Continue", "Finish Setup"].includes(text(node))
			)
			assert.ok(button, "onboarding must expose a Continue action")
			return button.props.onClick()
		},
		create() {
			const button = nodes(tree.props.headerChildren).find(
				node => node.type === "Button" && text(node) === `Add ${props.shortTitle}`
			)
			assert.ok(button, "creating a record must be available")
			button.props.onClick()
			render()
		},
		openAction(label) {
			const actions = nodes(tree).find(node => node.type === "DataTableRowActions")
			const action = actions.props.customActions.find(action => action.label === label)
			assert.ok(action, `${label} must be available`)
			action.onClick(actions.props.row)
			render()
		},
		confirmStatus() {
			const button = nodes(fixture.pending()).find(
				node => node.type === "Button" && ["Archive", "Restore"].includes(text(node))
			)
			assert.ok(button, "status changes must be confirmed")
			return button.props.onClick()
		},
		edit() {
			const actions = nodes(tree).find(node => node.type === "DataTableRowActions")
			if (actions) actions.props.onEdit(actions.props.row)
			else {
				const button = nodes(tree).find(
					node => node.type === "Button" && text(node) === "Edit Profile"
				)
				assert.ok(button, "an existing company profile must be editable")
				button.props.onClick()
			}
			render()
		},
		field(key) {
			return nodes(onboarding ? tree : fixture.pending()).find(
				node =>
					node.props?.id === `${props.shortTitle}-${key}` ||
					node.props?.id === `${props.shortTitle.replace(/\s+/g, "-")}-${key}` ||
					node.props?.id === `onboarding-${props.shortTitle}-${key}`
			)
		},
		set(key, value) {
			const field = fixture.field(key)
			assert.ok(field, `${props.shortTitle} ${key} field must exist`)
			field.props.onChange(
				field.type === "CompanyRegisteredTaxesEditor" ? value : { target: { value } }
			)
			render()
		},
		save() {
			const button = nodes(onboarding ? tree : fixture.pending()).find(
				node =>
					node.type === "Button" &&
					["Save Changes", `Add ${props.shortTitle}`, "Finish Setup", "Save and Continue"].includes(
						text(node)
					)
			)
			assert.ok(button, "editing must expose Save Changes")
			return button.props.onClick()
		},
	}
	render()
	await settle()
	render()
	return fixture
}

test("a new company setup form has no fabricated taxpayer identity", async () => {
	const fixture = await mount(
		serverFixture(),
		{ initialLoad: async () => [] },
		"company-profile",
		true
	)
	for (const key of [
		"legalName",
		"tradeName",
		"tin",
		"tinIssuanceDate",
		"registeringOffice",
		"rdoCode",
		"ptuAccreditationNo",
		"businessAddress",
		"zipCode",
		"registeredEmail",
		"registeredPhone",
		"dtiPsicDescriptor",
		"vatTaxpayerClassification",
		"taxRelief",
	]) {
		assert.equal(fixture.field(key).props.value, "", key)
	}
})

test("company setup hydrates genuine saved company values without substituting samples", async () => {
	const saved = {
		id: "real-company",
		referenceNo: "CP-REAL",
		status: "Active",
		legalName: "Client Registered Company",
		tradeName: "Client Trading",
		tin: "123-456-789-00000",
		rdoCode: "076",
		businessAddress: "Client registered address",
		registeredEmail: "finance@client.example",
		registeredPhone: "+639171234567",
	}
	const fixture = await mount(
		serverFixture(),
		{ initialLoad: async () => [saved] },
		"company-profile",
		true
	)
	for (const key of [
		"legalName",
		"tradeName",
		"tin",
		"rdoCode",
		"businessAddress",
		"registeredEmail",
		"registeredPhone",
	]) {
		assert.equal(fixture.field(key).props.value, saved[key], key)
	}
})

for (const onboarding of [true, false]) {
	test(`company accreditation is supplied by the owner and PTU stays editable during ${onboarding ? "onboarding" : "profile editing"}`, async () => {
		const fixture = await mount(
			serverFixture(),
			{
				initialLoad: async () => ({
					records: [
						{
							id: "client-company",
							referenceNo: "CP-CLIENT",
							status: "Active",
							tradeName: "Client Trading",
							ptuAccreditationNo: "CLIENT-PTU",
							posSupplierAccreditationNo: "STALE-TENANT-ACC",
						},
					],
					managedFields: {
						posSupplierAccreditationNo: "OWNER-ACC",
						tradeName: "MUST-NOT-REPLACE-EDITABLE-NAME",
					},
				}),
			},
			"company-profile",
			onboarding
		)
		if (!onboarding) fixture.edit()
		assert.equal(fixture.field("posSupplierAccreditationNo").props.value, "OWNER-ACC")
		assert.equal(fixture.field("posSupplierAccreditationNo").props.readOnly, true)
		assert.equal(fixture.field("posSupplierAccreditationNo").props.disabled, true)
		assert.equal(fixture.field("ptuAccreditationNo").props.value, "CLIENT-PTU")
		assert.notEqual(fixture.field("ptuAccreditationNo").props.readOnly, true)
		assert.equal(fixture.field("tradeName").props.value, "Client Trading")
		fixture.set("ptuAccreditationNo", "EDITED-PTU")
		assert.equal(fixture.field("ptuAccreditationNo").props.value, "EDITED-PTU")
		assert.equal(fixture.field("posSupplierAccreditationNo").props.value, "OWNER-ACC")
	})
}

test("a new company receives optional accreditation without a saved taxpayer profile", async () => {
	const fixture = await mount(
		serverFixture(),
		{
			initialLoad: async () => ({
				records: [],
				managedFields: { posSupplierAccreditationNo: "OWNER-ACC" },
			}),
		},
		"company-profile",
		true
	)
	assert.equal(fixture.field("posSupplierAccreditationNo").props.value, "OWNER-ACC")
	assert.equal(fixture.field("tradeName").props.value, "")
	assert.equal(fixture.field("ptuAccreditationNo").props.value, "")
})

test("missing accreditation stays blank even when an old onboarding draft contains a value", async () => {
	const fixture = await mount(
		serverFixture(),
		{
			initialLoad: async () => ({ records: [], managedFields: { posSupplierAccreditationNo: "" } }),
		},
		"company-profile",
		true,
		{
			company: {
				tradeName: "Retained name",
				ptuAccreditationNo: "RETAINED-PTU",
				posSupplierAccreditationNo: "STALE-ACC",
			},
		}
	)
	assert.equal(fixture.field("posSupplierAccreditationNo").props.value, "")
	assert.notEqual(fixture.field("posSupplierAccreditationNo").props.required, true)
	assert.equal(fixture.field("tradeName").props.value, "Retained name")
	assert.equal(fixture.field("ptuAccreditationNo").props.value, "RETAINED-PTU")
})

test("failed company profile reads preserve genuine drafts and block overwriting unread saved data", async () => {
	const server = serverFixture()
	const retained = { legalName: "Unsaved Client Company", tin: "123-456-789-00000" }
	const fixture = await mount(
		server,
		{
			initialLoad: async () => {
				throw new Error("Company read unavailable")
			},
		},
		"company-profile",
		true,
		{ company: retained }
	)
	assert.match(fixture.text(), /Company read unavailable/)
	assert.equal(fixture.field("legalName").props.value, retained.legalName)
	fixture.set("tradeName", "Unsaved Client Trading")
	await fixture.save()
	fixture.render()
	assert.match(fixture.text(), /Reload this page before saving/)
	assert.equal(fixture.field("legalName").props.value, retained.legalName)
	assert.equal(fixture.field("tradeName").props.value, "Unsaved Client Trading")
	assert.deepEqual(server.requests, [], "a failed read cannot trigger a company write")
})

function companyProfileServer(status = "Draft", overrides = {}) {
	let saved = {
		id: "client-company",
		referenceNo: "CP-CLIENT",
		status,
		legalName: "Client Registered Company",
		tradeName: "Client Trading",
		tin: "123-456-789-00000",
		branchCode: "00000",
		tinIssuanceDate: "2020-01-15",
		registeringOffice: "Head office",
		rdoCode: "076",
		birCertificateOfRegistrationNo: "CLIENT-COR",
		ptuAccreditationNo: "CLIENT-PTU",
		businessAddress: "Client registered address",
		zipCode: "1605",
		registeredEmail: "finance@client.example",
		registeredPhone: "+639171234567",
		issuingScope: "Goods and Services",
		dtiPsicDescriptor: "Client registered activity",
		businessTaxRegime: "VAT registered",
		vatTaxpayerClassification: "small",
		taxRelief: "no",
		...overrides,
	}
	const requests = []
	return {
		requests,
		externalUpdate(patch) {
			saved = { ...saved, ...patch }
		},
		get row() {
			return clone(saved)
		},
		async fetch(url, options = {}) {
			if (!options.method || options.method === "GET") {
				assert.equal(url, "/api/setup/module-records?module=company-profile")
				return { ok: true, json: async () => ({ records: [clone(saved)] }) }
			}
			assert.equal(url, "/api/v1/setup/save-step")
			const body = JSON.parse(options.body)
			requests.push(body)
			saved = { ...saved, ...body.draft }
			return { ok: true, json: async () => ({ ok: true }) }
		},
	}
}

function assertProfileIssue(fixture, key, expected = true) {
	const field = fixture.field(key)
	assert.ok(field, `${key} must have a correction control`)
	assert.equal(
		field.props["aria-invalid"] === true || field.props["aria-invalid"] === "true",
		expected,
		`${key} invalid state`
	)
	if (expected) {
		assert.match(
			field.props.className ?? "",
			/(?:red|rose|destructive|d72f35)/i,
			`${key} red styling`
		)
		const descriptions = String(field.props["aria-describedby"] ?? "").split(/\s+/)
		assert.ok(
			nodes(fixture.render()).some(
				node => descriptions.includes(node.props?.id) && text(node).trim()
			),
			`${key} must link to an explanatory issue message`
		)
	}
}

test("new company setup highlights incomplete required details before submitting and leaves optional COR references alone", async () => {
	const server = companyProfileServer()
	const fixture = await mount(server, { initialLoad: async () => [] }, "company-profile", true)
	for (const key of [
		"legalName",
		"tradeName",
		"tin",
		"tinIssuanceDate",
		"registeringOffice",
		"businessAddress",
		"zipCode",
		"registeredEmail",
		"registeredPhone",
		"businessTaxRegime",
		"vatTaxpayerClassification",
		"taxRelief",
		"rdoCode",
	])
		assertProfileIssue(fixture, key)
	for (const key of [
		"taxpayerType",
		"psicCode",
		"businessRegistrationCategory",
		"businessRegistrationDate",
		"dtiPsicDescriptor",
		"ptuAccreditationNo",
		"posSupplierAccreditationNo",
	])
		assertProfileIssue(fixture, key, false)
	assert.equal(server.requests.length, 0, "showing readiness must not write or approve a profile")
})

test("profile readiness corrects live without replacing genuine in-progress company details", async () => {
	const server = companyProfileServer("Active", {
		rdoCode: "",
		registeredPhone: "",
		businessTaxRegime: "Unconfigured",
	})
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	for (const key of ["rdoCode", "registeredPhone", "businessTaxRegime"])
		assertProfileIssue(fixture, key)
	fixture.set("tradeName", "Client's unsaved business name")
	fixture.set("rdoCode", "076")
	assertProfileIssue(fixture, "rdoCode", false)
	assertProfileIssue(fixture, "registeredPhone")
	fixture.set("registeredPhone", "+639171234567")
	fixture.set("businessTaxRegime", "Non-VAT")
	for (const key of ["rdoCode", "registeredPhone", "businessTaxRegime"])
		assertProfileIssue(fixture, key, false)
	assert.equal(fixture.field("tradeName").props.value, "Client's unsaved business name")
	assert.equal(fixture.field("tin").props.value, server.row.tin)
	assert.equal(server.requests.length, 0, "live correction feedback must not save automatically")
})

for (const [savedScope, expected] of [
	["Goods And Services", "Goods and Services"],
	["GOODS AND SERVICES", "Goods and Services"],
	["goods_and_services", "Goods and Services"],
	["Goods", "Goods"],
	["GOODS_ONLY", "Goods"],
	["Service", "Service"],
	["Services Only", "Service"],
	["services_only", "Service"],
	["Service Only", "Service"],
]) {
	test(`saved Issuing Scope ${savedScope} reviews and edits as ${expected} without a false warning`, async () => {
		const server = companyProfileServer("Active", { issuingScope: savedScope })
		const fixture = await mount(server, {}, "company-profile")
		assert.equal(
			visibleNodes(fixture.render()).find(
				node =>
					["Button", "button"].includes(node.type) &&
					text(node) === "Issuing Scope" &&
					node.props.onClick
			),
			undefined,
			"a recognized saved scope must not produce a correction chip"
		)
		fixture.edit()
		assert.equal(fixture.field("issuingScope").props.value, expected)
		assertProfileIssue(fixture, "issuingScope", false)
		assert.ok(
			nodes(fixture.field("issuingScope")).some(
				node => node.type === "option" && node.props.value === expected
			),
			"the normalized value must match an actual select option"
		)
		assert.equal(server.requests.length, 0, "normalizing for display must not write automatically")
		await fixture.save()
		fixture.render()
		assert.equal(server.requests.length, 1)
		assert.equal(server.requests[0].draft.issuingScope, expected)
	})
}

for (const invalidScope of ["", "Retail and consulting"]) {
	test(`${invalidScope ? "an unsupported" : "a blank"} saved Issuing Scope remains highlighted until explicitly corrected`, async () => {
		const server = companyProfileServer("Active", { issuingScope: invalidScope })
		const fixture = await mount(server, {}, "company-profile")
		assert.ok(
			visibleNodes(fixture.render()).some(
				node =>
					["Button", "button"].includes(node.type) &&
					text(node) === "Issuing Scope" &&
					node.props.onClick
			),
			"the saved review must expose the invalid scope"
		)
		fixture.edit()
		assertProfileIssue(fixture, "issuingScope")
		assert.notEqual(fixture.field("issuingScope").props.value, "Goods and Services")
		fixture.set("tradeName", "Preserved draft while choosing a scope")
		fixture.set("issuingScope", "Service")
		assertProfileIssue(fixture, "issuingScope", false)
		assert.equal(fixture.field("tradeName").props.value, "Preserved draft while choosing a scope")
		assert.equal(server.requests.length, 0)
	})
}

test("saved company review and its edit form explain the same live-readiness issues", async () => {
	const server = companyProfileServer("Active", {
		rdoCode: "",
		businessTaxRegime: "Unconfigured",
	})
	const fixture = await mount(server, {}, "company-profile")
	const issues = loadSource(
		"packages/contracts/src/company-readiness.ts",
		{}
	).getCompanyReadinessIssues({
		...server.row,
		status: "active",
		businessTaxRegime: "unconfigured",
	})
	assert.deepEqual(Array.from(issues, issue => issue.field).sort(), [
		"businessTaxRegime",
		"rdoCode",
	])
	for (const issue of issues)
		assert.ok(
			fixture.visibleText().includes(issue.message),
			`saved review must explain ${issue.field}`
		)
	fixture.edit()
	for (const issue of issues) {
		assertProfileIssue(fixture, issue.field)
		assert.ok(
			text(fixture.pending()).includes(issue.message),
			`edit form must explain ${issue.field}`
		)
	}
	assert.equal(server.requests.length, 0)
})

test("a saved readiness issue opens the existing profile and focuses its correction field", async () => {
	const server = companyProfileServer("Active", { rdoCode: "" })
	const fixture = await mount(server, {}, "company-profile")
	const issue = visibleNodes(fixture.render()).find(
		node =>
			["Button", "button"].includes(node.type) &&
			text(node).includes("RDO Code") &&
			node.props.onClick
	)
	assert.ok(issue, "the saved readiness warning must provide an RDO correction action")
	issue.props.onClick()
	fixture.render()
	await settle()
	fixture.render()
	assert.ok(fixture.pending(), "the correction action opens Edit Profile")
	assertProfileIssue(fixture, "rdoCode")
	assert.ok(
		fixture.focusEvents.some(
			([action, id]) => action === "focus" && id === "Company-Profile-rdoCode"
		),
		"the correction action focuses the matching existing input"
	)
	assert.equal(fixture.field("tradeName").props.value, server.row.tradeName)
	assert.equal(fixture.field("tin").props.value, server.row.tin)
	assert.equal(server.requests.length, 0)
})

test("a readiness chip in an old View Record opens the latest realtime company details", async () => {
	const server = companyProfileServer("Active", { rdoCode: "" })
	const fixture = await mount(server, {}, "company-profile")
	const view = visibleNodes(fixture.render()).find(
		node => node.type === "Button" && text(node) === "View Record"
	)
	assert.ok(view, "saved profile review must be available")
	view.props.onClick()
	fixture.render()
	assert.match(text(fixture.pending()), /Company profile/i)
	server.externalUpdate({
		tradeName: "Current business name from another session",
		tin: "987-654-321-00000",
		registeredEmail: "updated@client.example",
	})
	await fixture.refresh()
	fixture.render()
	const chip = nodes(fixture.pending()).find(
		node =>
			["Button", "button"].includes(node.type) &&
			text(node).includes("RDO Code") &&
			node.props.onClick
	)
	assert.ok(chip, "the existing view retains an actionable readiness warning")
	chip.props.onClick()
	fixture.render()
	assert.match(text(fixture.pending()), /Edit Company Profile/)
	for (const key of ["tradeName", "tin", "registeredEmail"])
		assert.equal(
			fixture.field(key).props.value,
			server.row[key],
			`editing must use the latest ${key}`
		)
	assertProfileIssue(fixture, "rdoCode")
	assert.equal(
		server.requests.length,
		0,
		"opening the refreshed editor cannot write stale profile data"
	)
})

test("a retained placeholder COR reference has a conditional correction control and can be cleared without replacing taxpayer details", async () => {
	const server = companyProfileServer("Active", { birCertificateOfRegistrationNo: "SAMPLE-COR" })
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	assertProfileIssue(fixture, "birCertificateOfRegistrationNo")
	const control = fixture.field("birCertificateOfRegistrationNo")
	assert.notEqual(control.props.required, true)
	fixture.set("birCertificateOfRegistrationNo", "")
	assert.ok(
		fixture.field("birCertificateOfRegistrationNo"),
		"clearing the reference must leave the original editing control available"
	)
	assertProfileIssue(fixture, "birCertificateOfRegistrationNo", false)
	fixture.set("birCertificateOfRegistrationNo", "CLIENT-COR-ACTUAL-2026")
	assert.equal(fixture.field("tradeName").props.value, server.row.tradeName)
	assert.equal(fixture.field("tin").props.value, server.row.tin)
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 1)
	assert.equal(server.row.birCertificateOfRegistrationNo, "CLIENT-COR-ACTUAL-2026")
	const reloaded = await mount(server, {}, "company-profile")
	reloaded.edit()
	assert.equal(
		reloaded.field("birCertificateOfRegistrationNo").props.value,
		"CLIENT-COR-ACTUAL-2026"
	)
	assertProfileIssue(reloaded, "birCertificateOfRegistrationNo", false)
	reloaded.set("birCertificateOfRegistrationNo", "")
	assert.ok(
		reloaded.field("birCertificateOfRegistrationNo"),
		"clearing is reversible until Save Changes"
	)
	await reloaded.save()
	reloaded.render()
	assert.equal(server.requests.length, 2)
	assert.equal(server.row.birCertificateOfRegistrationNo, "")
	const cleared = await mount(server, {}, "company-profile")
	cleared.edit()
	assert.equal(
		cleared.field("birCertificateOfRegistrationNo"),
		undefined,
		"empty legacy metadata remains hidden"
	)
})

test("a complete active profile is unflagged without presenting system completeness as BIR approval", async () => {
	const server = companyProfileServer("Active")
	const fixture = await mount(server, {}, "company-profile")
	assert.doesNotMatch(
		fixture.visibleText(),
		/BIR[- ]approved|BIR verification complete|certified by BIR/i
	)
	fixture.edit()
	for (const key of [
		"legalName",
		"tradeName",
		"tin",
		"tinIssuanceDate",
		"registeringOffice",
		"businessAddress",
		"zipCode",
		"registeredEmail",
		"registeredPhone",
		"rdoCode",
		"businessTaxRegime",
		"vatTaxpayerClassification",
		"taxRelief",
		"ptuAccreditationNo",
	])
		assertProfileIssue(fixture, key, false)
	assert.equal(server.requests.length, 0)
})

for (const status of ["For Review", "Archived"]) {
	test(`${status} company status explains administrator review without silently activating the profile`, async () => {
		const server = companyProfileServer(status)
		const fixture = await mount(server, {}, "company-profile")
		assert.match(fixture.visibleText(), /administrator/i)
		fixture.edit()
		assert.equal(
			fixture.field("status"),
			undefined,
			"profile completeness cannot expose implicit activation"
		)
		fixture.set("tradeName", "Updated business details")
		await fixture.save()
		fixture.render()
		assert.equal(server.requests.length, 1)
		assert.equal(server.requests[0].draft.status, status)
		assert.equal(server.row.status, status)
	})
}

test("placeholder registration and zero ZIP values are highlighted without flagging owner accreditation", async () => {
	const server = companyProfileServer("Active", {
		businessAddress: "SAMPLE registered address",
		zipCode: "0000",
		ptuAccreditationNo: "TMP-PERMIT",
		posSupplierAccreditationNo: "DUMMY-ACCREDITATION",
	})
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	for (const key of ["businessAddress", "zipCode", "ptuAccreditationNo"])
		assertProfileIssue(fixture, key)
	assertProfileIssue(fixture, "posSupplierAccreditationNo", false)
	fixture.set("businessAddress", "Unit 2, 100 Acacia Street, Quezon City")
	fixture.set("zipCode", "1605")
	fixture.set("ptuAccreditationNo", "")
	for (const key of ["businessAddress", "zipCode", "ptuAccreditationNo"])
		assertProfileIssue(fixture, key, false)
	assert.equal(server.requests.length, 0)
})

test("RDO is visibly required for live operations but an incomplete live profile can still be saved", async () => {
	const server = companyProfileServer("Active", { rdoCode: "" })
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	assertProfileIssue(fixture, "rdoCode")
	const label = nodes(fixture.pending()).find(
		node => node.type === "Label" && node.props.htmlFor === "Company-Profile-rdoCode"
	)
	assert.match(text(label), /Required for live use/)
	assert.notEqual(
		fixture.field("rdoCode").props.required,
		true,
		"RDO cannot block a basic profile save"
	)
	fixture.set("tradeName", "Preserved work while preparing registration")
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 1)
	assert.equal(server.row.tradeName, "Preserved work while preparing registration")
	assert.equal(server.row.rdoCode, "")
	const reloaded = await mount(server, {}, "company-profile")
	reloaded.edit()
	assertProfileIssue(reloaded, "rdoCode")
})

test("Company Profile saves the full five-digit TIN suffix without truncation", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	fixture.set("tin", "24873264901234")
	assert.equal(fixture.field("tin").props.value, "248-732-649-01234")
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 1)
	assert.equal(server.requests[0].draft.tin, "248-732-649-01234")
	assert.equal(server.row.tin, "248-732-649-01234")
})

test("Company Profile retains the certificate date and office through save and reload", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	fixture.set("tinIssuanceDate", "2024-02-29")
	fixture.set("registeringOffice", "Branch")
	fixture.set("rdoCode", "")
	fixture.set("ptuAccreditationNo", "")
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 1)
	assert.equal(server.requests[0].draft.tinIssuanceDate, "2024-02-29")
	assert.equal(server.requests[0].draft.registeringOffice, "Branch")
	const reloaded = await mount(server, {}, "company-profile")
	reloaded.edit()
	assert.equal(reloaded.field("tinIssuanceDate").props.value, "2024-02-29")
	assert.equal(reloaded.field("registeringOffice").props.value, "Branch")
})

test("Company Profile preserves COR tax details and Issuing Scope through save and reload", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	const registeredTaxes = [
		{
			id: "tax-entry-1",
			taxType: "Example registered tax",
			formType: "EXAMPLE-FORM",
			filingStartDate: "2024-02-29",
			filingFrequency: "Quarterly",
			filingDueDate: "Filing instructions supplied by the taxpayer",
		},
	]
	for (const [key, value] of Object.entries({
		taxpayerType: "Example taxpayer type",
		psicCode: "12345",
		businessRegistrationCategory: "Primary",
		businessRegistrationDate: "2024-02-29",
		dtiPsicDescriptor: "Example registered activity",
		registeredTaxTypes: JSON.stringify(registeredTaxes),
	}))
		fixture.set(key, value)
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 1)
	assert.deepEqual(JSON.parse(server.row.registeredTaxTypes), registeredTaxes)
	assert.equal(server.row.issuingScope, "Goods and Services")
	assert.equal(server.row.businessTaxRegime, "VAT registered")
	const reloaded = await mount(server, {}, "company-profile")
	reloaded.edit()
	assert.equal(reloaded.field("taxpayerType").props.value, "Example taxpayer type")
	assert.equal(reloaded.field("psicCode").props.value, "12345")
	assert.equal(reloaded.field("businessRegistrationCategory").props.value, "Primary")
	assert.equal(reloaded.field("businessRegistrationDate").props.value, "2024-02-29")
	assert.equal(reloaded.field("dtiPsicDescriptor").props.value, "Example registered activity")
	assert.deepEqual(JSON.parse(reloaded.field("registeredTaxTypes").props.value), registeredTaxes)
	assert.equal(reloaded.field("issuingScope").props.value, "Goods and Services")
})

test("partially entered COR tax references can be saved without filling the other columns", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	const rows = [
		{
			id: "entry-1",
			taxType: "Entered tax",
			formType: "",
			filingStartDate: "",
			filingFrequency: "",
			filingDueDate: "",
		},
	]
	fixture.set("registeredTaxTypes", JSON.stringify(rows))
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 1)
	assert.deepEqual(JSON.parse(server.row.registeredTaxTypes), rows)
})

test("Company Profile can save without COR tax references while retaining operational settings", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	for (const key of [
		"taxpayerType",
		"psicCode",
		"businessRegistrationCategory",
		"businessRegistrationDate",
		"dtiPsicDescriptor",
	])
		fixture.set(key, "")
	fixture.set("registeredTaxTypes", "[]")
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 1)
	assert.equal(server.row.dtiPsicDescriptor, "")
	assert.equal(server.row.registeredTaxTypes, "[]")
	assert.equal(server.row.issuingScope, "Goods and Services")
	assert.equal(server.row.businessTaxRegime, "VAT registered")
})

test("invalid supplied COR reference dates still preserve the draft and block writing", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	const rows = [
		{
			id: "entry-1",
			taxType: "",
			formType: "",
			filingStartDate: "2024-02-30",
			filingFrequency: "",
			filingDueDate: "",
		},
	]
	fixture.set("registeredTaxTypes", JSON.stringify(rows))
	await fixture.save()
	fixture.render()
	assert.equal(server.requests.length, 0)
	assert.match(fixture.text(), /Enter a valid Filing Start Date/)
	assert.deepEqual(JSON.parse(fixture.field("registeredTaxTypes").props.value), rows)
})

test("invalid Company Profile Save makes no API writes or status changes", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile")
	fixture.edit()
	fixture.set("legalName", "")
	await fixture.save()
	fixture.render()
	assert.match(fixture.text(), /Name of Taxpayer is required/)
	assert.equal(server.requests.length, 0)
	assert.equal(server.row.status, "Draft")
	assert.equal(server.row.legalName, "Client Registered Company")
})

test("invalid initial Company wizard Save makes no API writes", async () => {
	const server = companyProfileServer("Draft")
	const fixture = await mount(server, {}, "company-profile", true)
	fixture.set("legalName", "")
	await fixture.save()
	fixture.render()
	assert.match(fixture.text(), /Name of Taxpayer is required/)
	assert.equal(server.requests.length, 0)
	assert.equal(server.row.status, "Draft")
})

test("chart edit saves every editable account field through an authoritative reload", async () => {
	const server = serverFixture()
	const page = await mount(server)
	page.edit()
	const edits = {
		accountCode: "6100",
		accountName: "Office Expenses",
		accountType: "Expense",
		normalBalance: "Debit",
		isPostingAccount: "No",
		isSystemRequired: "Yes",
		accountNotes: "Updated chart of accounts notes.",
		status: "Active",
	}
	for (const [key, value] of Object.entries(edits)) page.set(key, value)
	await page.save()
	page.render()
	assert.equal(page.pending(), undefined)
	for (const [key, value] of Object.entries(edits)) assert.equal(page.row()[key], value, key)
	assert.deepEqual(
		server.requests.map(request => request.method),
		["GET", "PATCH", "GET"]
	)
	assert.equal(server.requests[1].body.id, "42")
	const reloaded = await mount(server)
	for (const [key, value] of Object.entries(edits)) assert.equal(reloaded.row()[key], value, key)
})

for (const [accountType, normalBalance, accountNotes] of [
	["Contra Asset", "Credit", "Accumulated depreciation"],
	["Contra Equity", "Debit", "Treasury shares"],
])
	test(`${accountType} is available when adding an account and retains its normal balance after save and reload`, async () => {
		const server = serverFixture()
		const page = await mount(server)
		page.create()
		assert.ok(
			nodes(page.field("accountType")).some(
				node => node.type === "option" && node.props.value === accountType
			)
		)
		assert.equal(page.field("normalBalance").props.value, "Debit")
		page.set("normalBalance", normalBalance === "Credit" ? "Debit" : "Credit")
		page.set("accountType", accountType)
		assert.equal(page.field("normalBalance").props.value, normalBalance)
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)

		page.edit()
		page.set("normalBalance", normalBalance === "Credit" ? "Debit" : "Credit")
		page.set("accountType", accountType)
		await page.save()
		const reloaded = await mount(server)
		assert.equal(reloaded.row().accountType, accountType)
		assert.equal(reloaded.row().normalBalance, normalBalance)
		reloaded.edit()
		reloaded.set("accountNotes", accountNotes)
		assert.equal(reloaded.field("normalBalance").props.value, normalBalance)
	})

test("editing an archived account can restore Active while changing account information", async () => {
	const server = serverFixture("Archived")
	const page = await mount(server)
	page.edit()
	page.set("accountName", "Restored Revenue")
	page.set("status", "Active")
	await page.save()
	page.render()
	assert.equal(page.row().status, "Active")
	assert.equal((await mount(server)).row().accountName, "Restored Revenue")
})

test("account persistence does not depend on showing onboarding seed records", async () => {
	const server = serverFixture()
	const page = await mount(server, { showOnboardingRecords: false })
	page.edit()
	page.set("accountName", "Company account edit")
	await page.save()
	page.render()
	assert.equal(page.row().accountName, "Company account edit")
	assert.deepEqual(
		server.requests.map(request => request.method),
		["GET", "PATCH", "GET"]
	)
	assert.equal((await mount(server)).row().accountName, "Company account edit")
})

for (const failure of ["http", "network"]) {
	test(`chart edit ${failure} failure retains the existing row and unsaved fields`, async () => {
		const server = serverFixture()
		const original = server.rows[0]
		server.failure = failure
		const page = await mount(server)
		page.edit()
		page.set("accountName", "Unsaved account")
		await page.save()
		page.render()
		assert.deepEqual(clone(page.row()), original)
		assert.ok(page.pending())
		assert.equal(page.field("accountName").props.value, "Unsaved account")
		assert.match(
			page.text(),
			failure === "http" ? /Account code already exists/ : /Network unavailable/
		)
	})
}

test("a realtime read started before Save Changes cannot revert the successful edit", async () => {
	const server = serverFixture()
	const page = await mount(server)
	page.edit()
	page.set("accountName", "Saved account name")
	const staleRead = deferred()
	server.nextRead = staleRead.promise
	const refresh = page.refresh()
	await page.save()
	page.render()
	assert.equal(page.row().accountName, "Saved account name")
	staleRead.resolve()
	await refresh
	page.render()
	assert.equal(page.row().accountName, "Saved account name")
	assert.equal((await mount(server)).row().accountName, "Saved account name")
})

test("post-save HTTP refresh failure keeps the committed fields visible with a reload warning", async () => {
	const server = serverFixture()
	const page = await mount(server)
	page.edit()
	page.set("accountName", "Committed account name")
	page.set("accountNotes", "Committed account notes")
	page.set("status", "For Review")
	server.nextReadFailure = "http"
	await page.save()
	page.render()
	assert.equal(page.pending(), undefined)
	assert.equal(page.row().accountName, "Committed account name")
	assert.equal(page.row().accountNotes, "Committed account notes")
	assert.equal(page.row().status, "For Review")
	assert.match(page.text(), /Saved successfully, but the table could not refresh\. Please reload\./)
	assert.deepEqual(
		server.requests.map(request => request.method),
		["GET", "PATCH", "GET"]
	)
	const reloaded = await mount(server)
	assert.equal(reloaded.row().accountName, "Committed account name")
	assert.equal(reloaded.row().accountNotes, "Committed account notes")
	assert.equal(reloaded.row().status, "For Review")
})

test("a custom account save callback owns persistence without an additional setup PATCH", async () => {
	const server = serverFixture()
	const calls = []
	const page = await mount(server, {
		onSave: async (draft, mode) => {
			calls.push({ draft: clone(draft), mode })
			return null
		},
	})
	page.edit()
	page.set("accountName", "Custom save account")
	await page.save()
	page.render()
	assert.equal(calls.length, 1)
	assert.equal(calls[0].mode, "edit")
	assert.equal(calls[0].draft.accountName, "Custom save account")
	assert.equal(server.requests.filter(request => request.method === "PATCH").length, 0)
	assert.equal(server.requests.filter(request => request.method === "GET").length, 2)
})

test("repeated Save Changes clicks send only one account mutation", async () => {
	const server = serverFixture()
	const page = await mount(server)
	page.edit()
	page.set("accountName", "Saved once")
	const pendingPatch = deferred()
	server.beforePatch = pendingPatch.promise
	const firstSave = page.save()
	const secondSave = page.save()
	assert.equal(server.requests.filter(request => request.method === "PATCH").length, 1)
	pendingPatch.resolve()
	await Promise.all([firstSave, secondSave])
	page.render()
	assert.equal(page.row().accountName, "Saved once")
	assert.equal(server.requests.filter(request => request.method === "GET").length, 2)
})

for (const status of ["Draft", "For Review", "Archived"]) {
	test(`chart edit persists ${status} status and edited fields after reload`, async () => {
		const server = serverFixture()
		const page = await mount(server)
		page.edit()
		const options = nodes(page.field("status"))
			.filter(node => node.type === "option")
			.map(node => node.props.value)
		assert.ok(options.includes(status), `${status} must be available for account editing`)
		page.set("status", status)
		page.set("accountName", `${status} account name`)
		await page.save()
		page.render()
		assert.equal(page.row().status, status)
		const reloaded = await mount(server)
		assert.equal(reloaded.row().status, status)
		assert.equal(reloaded.row().accountName, `${status} account name`)
	})
}

function taxServerFixture() {
	const createdRows = []
	let record = {
		id: "9",
		referenceNo: "TAX-0009",
		status: "Active",
		code: "CUSTOM-VAT",
		name: "Custom VAT",
		taxType: "VATable",
		rate: "12.0000",
		outputVatAccount: "2100 - Output VAT Payable",
		birPaymentTaxTypeCode: "VAT",
		birPaymentAtc: "VT010",
		effectiveFrom: "2026-01-01",
		effectiveTo: "2026-12-31",
		isDefault: "No",
		discountVatRule: "Original discount rule",
		taxNotes: "Original notes",
	}
	return {
		requests: [],
		failure: null,
		nextRead: null,
		nextReadFailure: null,
		get rows() {
			return [clone(record), ...clone(createdRows)]
		},
		async fetch(url, options = {}) {
			const request = { url, method: options.method ?? "GET" }
			if (options.body) request.body = JSON.parse(options.body)
			this.requests.push(request)
			if (url === "/api/setup/module-records?module=tax-configuration") {
				const snapshot = this.rows
				const waiting = this.nextRead
				const failure = this.nextReadFailure
				this.nextRead = this.nextReadFailure = null
				if (waiting) await waiting
				if (failure) return { ok: false, json: async () => ({ message: "Read unavailable" }) }
				return { ok: true, json: async () => ({ records: snapshot }) }
			}
			if (url === "/api/v1/setup/save-step") {
				assert.equal(options.method, "POST")
				assert.equal(request.body.step, "tax")
				createdRows.push({ ...request.body.draft, id: "10", referenceNo: "TAX-0010" })
				return { ok: true, json: async () => ({ ok: true }) }
			}
			assert.match(url, /^\/api\/v1\/setup\/records\/tax\/9(?:\/status)?$/)
			assert.equal(options.method, "PATCH")
			if (this.failure === "network") throw new Error("Network unavailable")
			if (this.failure === "http")
				return { ok: false, json: async () => ({ error: { message: "Unable to save tax code" } }) }
			record = { ...record, ...request.body }
			return { ok: true, json: async () => ({ ok: true }) }
		},
	}
}

const mountTax = (server, overrides = {}) =>
	mount({ fetch: server.fetch.bind(server) }, overrides, "tax-configuration")

test("tax edit saves every editable field by record ID and preserves its percentage after reload", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	page.edit()
	assert.equal(page.field("rate").props.value, "12.0000")
	const changes = {
		code: "RENAMED-TAX",
		name: "Updated rule",
		taxType: "VATable",
		rate: "0.5000",
		outputVatAccount: "2110 - Tax Control",
		birPaymentTaxTypeCode: "PT",
		birPaymentAtc: "PT010",
		effectiveFrom: "2026-02-01",
		effectiveTo: "2027-01-31",
		isDefault: "Yes",
		discountVatRule: "Updated discount rule",
		taxNotes: "Updated notes",
		status: "For Review",
	}
	for (const [key, value] of Object.entries(changes)) page.set(key, value)
	await page.save()
	page.render()
	assert.equal(page.pending(), undefined)
	assert.deepEqual(
		server.requests.map(request => request.method),
		["GET", "PATCH", "GET"]
	)
	assert.equal(server.requests[1].url, "/api/v1/setup/records/tax/9")
	const reloaded = await mountTax(server)
	for (const [key, value] of Object.entries(changes)) {
		assert.equal(server.requests[1].body[key], value)
		assert.equal(page.row()[key], value)
		assert.equal(reloaded.row()[key], value)
	}
})

for (const status of ["Draft", "Active", "For Review", "Archived"]) {
	test(`tax ${status} edits survive reload with their notes`, async () => {
		const server = taxServerFixture()
		const page = await mountTax(server)
		page.edit()
		page.set("status", status)
		page.set("taxNotes", `${status} notes`)
		await page.save()
		const reloaded = await mountTax(server)
		assert.equal(reloaded.row().status, status)
		assert.equal(reloaded.row().taxNotes, `${status} notes`)
	})
}

test("tax notes and expiry can be cleared and remain cleared after reload", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	page.edit()
	for (const key of ["taxNotes", "discountVatRule", "effectiveTo"]) page.set(key, "")
	await page.save()
	const reloaded = await mountTax(server)
	for (const key of ["taxNotes", "discountVatRule", "effectiveTo"])
		assert.equal(reloaded.row()[key], "")
})

test("VATable tax requires an explicit posting account rather than restoring a cleared mapping", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	page.edit()
	page.set("outputVatAccount", "")
	await page.save()
	page.render()
	assert.ok(page.pending())
	assert.match(page.text(), /Output VAT Account is required/)
	assert.equal(server.requests.length, 1)
})

test("exempt sales can clear the output VAT mapping and save without one", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	page.edit()
	page.set("outputVatAccount", "")
	page.set("taxType", "VAT Exempt")
	page.set("rate", "0")
	assert.equal(page.field("outputVatAccount"), undefined)
	await page.save()
	page.render()
	assert.equal(page.pending(), undefined)
	const reloaded = await mountTax(server)
	assert.equal(reloaded.row().taxType, "VAT Exempt")
	assert.equal(reloaded.row().outputVatAccount, "")
})

for (const failure of ["network", "http"]) {
	test(`tax ${failure} failure preserves the edit draft and displays an error`, async () => {
		const server = taxServerFixture()
		server.failure = failure
		const page = await mountTax(server)
		page.edit()
		page.set("name", "Unsaved name")
		await page.save()
		page.render()
		assert.equal(page.row().name, "Custom VAT")
		assert.equal(page.field("name").props.value, "Unsaved name")
		assert.match(
			page.text(),
			failure === "network" ? /Network unavailable/ : /Unable to save tax code/
		)
	})
}

test("a tax realtime read started before saving cannot undo a successful edit", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	const waiting = deferred()
	server.nextRead = waiting.promise
	const oldRefresh = page.refresh()
	page.edit()
	page.set("name", "Saved tax name")
	await page.save()
	page.render()
	waiting.resolve()
	await oldRefresh
	page.render()
	assert.equal(page.row().name, "Saved tax name")
})

test("tax archive and restore persist through the status endpoint", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	page.edit()
	page.set("taxType", "VAT Exempt")
	await page.save()
	page.render()
	for (const [action, status] of [
		["Archive", "Archived"],
		["Restore", "Active"],
	]) {
		page.openAction(action)
		await page.confirmStatus()
		page.render()
		assert.equal(page.row().status, status)
		assert.equal((await mountTax(server)).row().status, status)
	}
})

test("a failed post-save tax read preserves the committed row and shows a reload warning", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	page.edit()
	page.set("name", "Saved despite refresh failure")
	server.nextReadFailure = true
	await page.save()
	page.render()
	assert.equal(page.pending(), undefined)
	assert.equal(page.row().name, "Saved despite refresh failure")
	assert.match(page.text(), /Saved successfully.*reload/)
})

test("a saved tax create with a failed reload never fabricates an unusable local record ID", async () => {
	const server = taxServerFixture()
	const page = await mountTax(server)
	page.create()
	const draft = { ...server.rows[0], code: "NEW-TAX", name: "New tax rule", status: "Draft" }
	for (const key of [
		"code",
		"name",
		"taxType",
		"rate",
		"outputVatAccount",
		"birPaymentTaxTypeCode",
		"birPaymentAtc",
		"effectiveFrom",
		"isDefault",
		"status",
	])
		page.set(key, draft[key])
	server.nextReadFailure = true
	await page.save()
	page.render()
	assert.equal(page.pending(), undefined)
	assert.equal(page.row().id, "9", "existing rows remain until an authoritative reload succeeds")
	assert.equal(server.rows[1].id, "10", "the record was created with a server-assigned ID")
	assert.match(page.text(), /Saved successfully.*reload/)
	assert.equal(server.requests.filter(request => request.method === "POST").length, 1)
})

const onboardingSteps = loadSource(
	"apps/web/core/lib/setup-progress.ts",
	{},
	() => {}
).SETUP_FLOW_STEPS

function onboardingRecordServer() {
	const records = []
	const requests = []
	return {
		requests,
		records,
		async fetch(url, options = {}) {
			const method = options.method ?? "GET"
			const body = options.body ? JSON.parse(options.body) : undefined
			requests.push({ url, method, body })
			if (method === "GET") return { ok: true, json: async () => ({ records: clone(records) }) }
			assert.equal(url, "/api/v1/setup/save-step")
			assert.equal(method, "POST")
			records.push({ ...body.draft, id: String(records.length + 1), referenceNo: "SETUP-TEST" })
			return { ok: true, json: async () => ({ ok: true }) }
		},
	}
}

for (const [module, slug, nextHref, guidance] of [
	[
		"accounts",
		"chart-of-accounts",
		"/accounting/tax-configuration",
		/activate an account with Posting Account set to Yes/,
	],
	[
		"tax",
		"tax-configuration",
		"/accounting/receipt-template",
		/activate the sales tax codes required/,
	],
]) {
	const readiness = ready => ({ companyId: "test-company", setupSteps: { [module]: ready } })
	const setup = (server, refresh, overrides = {}, state = {}) =>
		mount(server, overrides, slug, true, {}, { steps: onboardingSteps, refresh, state })
	test(`blank ${module} Continue does not post an empty draft or advance incomplete setup`, async () => {
		const server = onboardingRecordServer()
		const page = await setup(server, async () => readiness(false))
		await page.continue()
		page.render()
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
		assert.deepEqual(page.navigation, [])
		assert.match(page.visibleText(), guidance)
		assert.match(page.visibleText(), /Skip for now/)
		assert.match(page.visibleText(), /Saved drafts do not complete this step/)
		assert.equal(page.readinessRefreshes.length, 1)
	})
	test(`blank already-ready ${module} Continue advances without any save mutation`, async () => {
		const server = onboardingRecordServer()
		const page = await setup(server, async () => readiness(true))
		await page.continue()
		page.render()
		assert.deepEqual(page.navigation, [nextHref])
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
		assert.equal(page.readinessRefreshes.length, 1)
	})
	test(`${module} Continue uses refreshed readiness instead of a stale saved-step flag`, async () => {
		const server = onboardingRecordServer()
		const page = await setup(server, async () => readiness(false), {}, readiness(true))
		await page.continue()
		page.render()
		assert.deepEqual(page.navigation, [])
		assert.match(page.visibleText(), guidance)
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
	})
	for (const response of [null, { companyId: "different-company", setupSteps: { [module]: true } }])
		test(`${module} Continue refuses unverifiable or different-company readiness: ${response?.companyId ?? "unavailable"}`, async () => {
			const server = onboardingRecordServer()
			const page = await setup(server, async () => response)
			await page.continue()
			page.render()
			assert.deepEqual(page.navigation, [])
			assert.match(page.visibleText(), /Unable to verify this company’s setup readiness/)
			assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
		})
	for (const status of ["Draft", "For Review", "Active"])
		test(`${module} Continue preserves ${status} and advances only when its saved step is actually ready`, async () => {
			const server = onboardingRecordServer()
			const page = await setup(server, async () => readiness(status === "Active"), {
				showOnboardingRecords: false,
			})
			const values =
				module === "accounts"
					? {
							accountCode: "4201",
							accountName: "Reviewed service revenue",
							accountType: "Income",
							normalBalance: "Credit",
							isPostingAccount: "Yes",
							isSystemRequired: "No",
							status,
						}
					: {
							code: "VAT12-REVIEW",
							name: "Reviewed VAT code",
							taxType: "VATable",
							rate: "12.0000",
							outputVatAccount: "2100 - Output VAT Payable",
							birPaymentTaxTypeCode: "VAT",
							birPaymentAtc: "VT010",
							effectiveFrom: "2026-11-16",
							isDefault: "No",
							status,
						}
			for (const [key, value] of Object.entries(values)) page.set(key, value)
			await page.continue()
			page.render()
			const writes = server.requests.filter(request => request.method !== "GET")
			assert.equal(writes.length, 1)
			assert.equal(writes[0].body.step, module)
			assert.equal(writes[0].body.draft.status, status)
			assert.equal(
				server.records[0].status,
				status,
				"Continue cannot silently activate saved records"
			)
			assert.deepEqual(page.navigation, status === "Active" ? [nextHref] : [])
			if (status !== "Active") {
				assert.match(page.visibleText(), guidance)
				await page.continue()
				page.render()
				assert.equal(
					server.requests.filter(request => request.method !== "GET").length,
					1,
					"retrying an incomplete saved step must not create the same record again"
				)
			}
		})
	test(`pending ${module} readiness verification deduplicates Continue without saving`, async () => {
		const server = onboardingRecordServer()
		const waiting = deferred()
		const page = await setup(server, () => waiting.promise)
		const first = page.continue()
		const duplicate = page.continue()
		assert.equal(page.readinessRefreshes.length, 1)
		assert.deepEqual(page.navigation, [])
		waiting.resolve(readiness(true))
		await Promise.all([first, duplicate])
		page.render()
		assert.deepEqual(page.navigation, [nextHref])
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
	})
	test(`${module} readiness from the previous workspace cannot advance the current workspace`, async () => {
		const server = onboardingRecordServer()
		const waiting = deferred()
		const state = { companyId: "test-company" }
		const page = await setup(server, () => waiting.promise, {}, state)
		const continuing = page.continue()
		state.companyId = "new-company"
		page.render()
		waiting.resolve(readiness(true))
		await continuing
		page.render()
		assert.deepEqual(page.navigation, [])
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
		assert.ok(
			!nodes(page.render()).find(
				node => node.props?.step === module && node.props.disabled === true
			),
			"the stale continuation must release pending state for the new workspace"
		)
	})
	test(`${module} readiness completed after unmount cannot navigate`, async () => {
		const server = onboardingRecordServer()
		const waiting = deferred()
		const page = await setup(server, () => waiting.promise)
		const continuing = page.continue()
		page.unmount()
		waiting.resolve(readiness(true))
		await continuing
		assert.deepEqual(page.navigation, [])
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
	})
	test(`${module} readiness failure releases Continue so a read-only retry can succeed`, async () => {
		const server = onboardingRecordServer()
		let attempts = 0
		const page = await setup(server, async () => {
			if (++attempts === 1) throw new Error("Readiness request unavailable")
			return readiness(true)
		})
		await page.continue()
		page.render()
		assert.match(page.visibleText(), /Unable to verify this company’s setup readiness/)
		assert.deepEqual(page.navigation, [])
		await page.continue()
		page.render()
		assert.deepEqual(page.navigation, [nextHref])
		assert.equal(server.requests.filter(request => request.method !== "GET").length, 0)
	})
}
