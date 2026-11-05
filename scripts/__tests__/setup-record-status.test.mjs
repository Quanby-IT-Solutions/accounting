import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const repoRoot = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(repoRoot, "package.json"))("typescript")
const setupDirectory = "apps/web/app/(site)/(workspace)/accounting"
const clone = value => JSON.parse(JSON.stringify(value))
const jsx = (type, props) => ({ type, props })
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}

function loadSource(path, modules, fetch) {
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
			console,
			require(name) {
				if (Object.hasOwn(modules, name)) return modules[name]
				if (name === "sonner") return { toast: { success() {}, error() {} } }
				if (name.endsWith(".module.css")) return { default: {}, __esModule: true }
				if (name === "@/features/company-profile/api/use-company-tax-registration")
					return { useCompanyTaxRegistration: () => ({ regime: "vat", error: null }) }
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
				throw new Error(`Unexpected setup page import: ${name}`)
			},
		},
		{ filename }
	)
	return module.exports
}

function serverFixture(status = "Active") {
	let rows = [
		{
			id: "account-custom",
			referenceNo: "COA-42",
			status,
			accountCode: "4200",
			accountName: "Custom Revenue",
			accountType: "Income",
			normalBalance: "Credit",
			isPostingAccount: "Yes",
			isSystemRequired: "No",
			accountNotes: "Keep these notes and all account fields.",
		},
	]
	const requests = []
	const server = {
		requests,
		failure: null,
		beforePatch: null,
		get rows() {
			return clone(rows)
		},
		async fetch(url, options = {}) {
			const request = { url, method: options.method ?? "GET" }
			if (options.body) request.body = JSON.parse(options.body)
			requests.push(request)
			if (url === "/api/setup/module-records?module=chart-of-accounts") {
				assert.equal(options.cache, "no-store")
				return { ok: true, json: async () => ({ records: clone(rows) }) }
			}
			assert.match(url, /^\/api\/v1\/setup\/records\/(accounts|tax)\/account-custom\/status$/)
			assert.equal(options.method, "PATCH")
			assert.equal(options.headers["Content-Type"], "application/json")
			assert.deepEqual(Object.keys(request.body), ["status"])
			if (server.beforePatch) await server.beforePatch
			if (server.failure === "network") throw new Error("Network unavailable")
			if (server.failure === "http")
				return { ok: false, json: async () => ({ message: "Account is still mapped." }) }
			rows = rows.map(row => ({ ...row, status: request.body.status }))
			return { ok: true, json: async () => ({ record: clone(rows[0]) }) }
		},
	}
	return server
}

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	return text(value.props?.children)
}

async function mount(server, overrides = {}) {
	const states = [],
		effectDependencies = []
	let stateIndex = 0,
		effectIndex = 0,
		effects = [],
		tree
	const hooks = {
		useRef(initial) {
			return hooks.useState(() => ({ current: initial }))[0]
		},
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
		useEffect(callback, dependencies) {
			const index = effectIndex++
			if (
				!effectDependencies[index] ||
				dependencies?.some((value, i) => value !== effectDependencies[index][i])
			) {
				effectDependencies[index] = dependencies
				effects.push(callback)
			}
		},
	}
	const runtime = { jsx, jsxs: jsx, Fragment: "Fragment" }
	const props = loadSource(
		`${setupDirectory}/chart-of-accounts/page.tsx`,
		{
			"react/jsx-runtime": runtime,
			"../components/setup-module-page": { SetupModulePage: "SetupModulePage" },
			"./chart-of-account-records": { CHART_OF_ACCOUNT_RECORDS: [] },
		},
		server.fetch
	).default().props
	assert.equal(props.onArchive, undefined, "exercise the chart's missing custom callback")
	assert.equal(props.onRestore, undefined)
	const { SetupModulePage } = loadSource(
		`${setupDirectory}/components/setup-module-page.tsx`,
		{
			"react": hooks,
			"react/jsx-runtime": runtime,
			"next/navigation": {
				usePathname: () => "/accounting/chart-of-accounts",
				useRouter: () => ({ push() {}, refresh() {} }),
			},
			"@/core/lib/app-access": {
				canAccessAnyCapability: () => true,
				extractAppRoleOrDefault: () => "company_admin",
			},
			"@/services/better-auth/auth-client": {
				authClient: { useSession: () => ({ data: { user: {} }, isPending: false }) },
			},
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
			"@/features/auth/api/session.hooks": { useSignOutMutation: () => ({}) },
			"./setup-onboarding-context": {
				useSetupOnboardingMode: () => false,
				useSetupProgress: () => ({
					state: { companyId: "test-company" },
					drafts: {},
					storeDraft() {},
					clearDraft() {},
					refresh: async () => null,
				}),
			},
			"./setup-step-navigation": {},
			"@/core/lib/setup-progress": { SETUP_FLOW_STEPS: [] },
		},
		server.fetch
	)
	function render() {
		stateIndex = effectIndex = 0
		tree = SetupModulePage({ ...props, ...overrides })
		for (const callback of effects.splice(0)) callback()
		return tree
	}
	const fixture = {
		render,
		row: () => nodes(tree).find(node => node.type === "DataTableRowActions")?.props.row,
		pending: () => nodes(tree).find(node => node.type === "Dialog" && node.props.open),
		alert: () => text(nodes(tree).find(node => node.props?.role === "alert")),
		openAction(label) {
			const rowActions = nodes(tree).find(node => node.type === "DataTableRowActions")
			const action = rowActions.props.customActions.find(action => action.label === label)
			assert.ok(action, `${label} must be available for the current row`)
			action.onClick(rowActions.props.row)
			render()
		},
		confirm() {
			const button = nodes(fixture.pending()).find(
				node => node.type === "Button" && ["Archive", "Restore"].includes(text(node))
			)
			assert.ok(button, "confirmation is required before the mutation")
			return button.props.onClick()
		},
	}
	render()
	await settle()
	render()
	return fixture
}

test("chart archive persists through an authoritative reload and a fresh page mount", async () => {
	const server = serverFixture()
	const original = server.rows[0]
	const page = await mount(server)
	assert.equal(page.row().status, "Active")
	page.openAction("Archive")
	assert.equal(server.requests.filter(request => request.method === "PATCH").length, 0)
	await page.confirm()
	page.render()
	assert.equal(page.row().status, "Archived")
	assert.equal(page.pending(), undefined)
	assert.deepEqual(server.rows[0], { ...original, status: "Archived" })
	assert.deepEqual(
		server.requests.map(request => request.method),
		["GET", "PATCH", "GET"]
	)
	assert.deepEqual(server.requests[1].body, { status: "Archived" })
	assert.equal((await mount(server)).row().status, "Archived")
})

test("chart restore persists Active status and describes its active availability", async () => {
	const server = serverFixture("Archived")
	const page = await mount(server)
	page.openAction("Restore")
	assert.match(text(page.pending()), /available for active .*use/i)
	await page.confirm()
	page.render()
	assert.equal(page.row().status, "Active")
	assert.deepEqual(server.requests[1].body, { status: "Active" })
	assert.equal((await mount(server)).row().status, "Active")
})

test("tax setup uses the same persisted status action", async () => {
	const server = serverFixture()
	const page = await mount(server, { setupStep: "tax" })
	page.openAction("Archive")
	await page.confirm()
	page.render()
	assert.equal(page.row().status, "Archived")
	assert.equal(server.requests[1].url, "/api/v1/setup/records/tax/account-custom/status")
})

for (const failure of ["http", "network"]) {
	for (const action of ["Archive", "Restore"]) {
		test(`${action} ${failure} failure retains the row, confirmation, and error`, async () => {
			const status = action === "Archive" ? "Active" : "Archived"
			const server = serverFixture(status)
			server.failure = failure
			const page = await mount(server)
			page.openAction(action)
			await page.confirm()
			page.render()
			assert.equal(page.row().status, status)
			assert.equal(server.rows[0].status, status)
			assert.ok(page.pending())
			assert.match(page.alert(), failure === "http" ? /still mapped/ : /Network unavailable/)
			assert.deepEqual(
				server.requests.map(request => request.method),
				["GET", "PATCH"]
			)
		})
	}
}

test("archive waits for persistence and keeps its original status while the request is pending", async () => {
	const server = serverFixture()
	let release
	server.beforePatch = new Promise(resolve => {
		release = resolve
	})
	const page = await mount(server)
	page.openAction("Archive")
	const confirmation = page.confirm()
	await settle()
	page.render()
	assert.equal(page.row().status, "Active")
	assert.ok(page.pending())
	assert.ok(
		nodes(page.pending()).some(
			node => node.type === "Button" && text(node) === "Saving..." && node.props.disabled
		)
	)
	release()
	await confirmation
	page.render()
	assert.equal(page.row().status, "Archived")
})

test("system-required accounts retain the archive guard without sending a mutation", async () => {
	const server = serverFixture()
	const page = await mount(server, {
		initialLoad: async () => [{ ...server.rows[0], isSystemRequired: "Yes" }],
	})
	page.openAction("Archive")
	await page.confirm()
	page.render()
	assert.equal(page.row().status, "Active")
	assert.match(page.alert(), /system-required account/)
	assert.ok(page.pending())
	assert.equal(server.requests.length, 0)
})

test("explicit custom archive and restore callbacks retain ownership of persistence", async () => {
	for (const action of ["Archive", "Restore"]) {
		const server = serverFixture(action === "Archive" ? "Active" : "Archived")
		const calls = []
		const page = await mount(server, {
			[`on${action}`]: async record => {
				calls.push(clone(record))
				return "Custom validation prevented this action."
			},
		})
		page.openAction(action)
		await page.confirm()
		page.render()
		assert.equal(calls.length, 1)
		assert.equal(calls[0].id, "account-custom")
		assert.match(page.alert(), /Custom validation prevented/)
		assert.deepEqual(
			server.requests.map(request => request.method),
			["GET"]
		)
	}
})

test("a custom status callback succeeds without invoking the default PATCH", async () => {
	const server = serverFixture()
	let persisted = server.rows[0]
	const page = await mount(server, {
		initialLoad: async () => [clone(persisted)],
		onArchive: async record => {
			persisted = { ...record, status: "Archived", accountNotes: "Updated on the server" }
			return null
		},
	})
	page.openAction("Archive")
	await page.confirm()
	page.render()
	assert.equal(page.row().status, "Archived")
	assert.equal(page.row().accountNotes, "Updated on the server")
	assert.equal(page.pending(), undefined)
	assert.deepEqual(server.requests, [])
})

test("a refresh failure after an accepted archive retains persisted status and asks for reload", async () => {
	const server = serverFixture()
	let loads = 0
	const page = await mount(server, {
		initialLoad: async () => {
			if (++loads > 1) throw new Error("Read unavailable")
			return server.rows
		},
	})
	page.openAction("Archive")
	await page.confirm()
	page.render()
	assert.equal(server.rows[0].status, "Archived")
	assert.equal(page.row().status, "Archived")
	assert.equal(page.pending(), undefined)
	assert.match(page.alert(), /Saved successfully.*reload/)
})

for (const restoredStatus of ["Draft", "Active"]) {
	test(`shared record actions persist archive and ${restoredStatus} restore through the save adapter`, async () => {
		const server = serverFixture()
		let stored = server.rows[0]
		const saves = []
		const page = await mount(server, {
			setupStep: undefined,
			restoreStatus: restoredStatus,
			initialLoad: async () => [clone(stored)],
			onSave: async (draft, mode) => {
				saves.push({ draft: clone(draft), mode })
				stored = clone(draft)
				return null
			},
		})
		for (const [action, status] of [
			["Archive", "Archived"],
			["Restore", restoredStatus],
		]) {
			page.openAction(action)
			await page.confirm()
			page.render()
			assert.equal(stored.status, status)
			assert.equal(page.row().status, status)
			assert.equal(page.pending(), undefined)
		}
		assert.deepEqual(
			saves.map(save => save.mode),
			["edit", "edit"]
		)
		assert.deepEqual(
			saves.map(save => save.draft.status),
			["Archived", restoredStatus]
		)
		assert.equal(stored.accountName, "Custom Revenue")
		assert.equal(server.requests.length, 0, "the supplied save adapter owns persistence")
	})
}

test("status actions fail visibly instead of succeeding only in memory when no save adapter exists", async () => {
	const server = serverFixture()
	const page = await mount(server, { setupStep: undefined })
	page.openAction("Archive")
	await page.confirm()
	page.render()
	assert.equal(page.row().status, "Active")
	assert.ok(page.pending())
	assert.match(page.alert(), /Unable to archive this record/)
	assert.equal(server.requests.length, 1)
})
