import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props, key) => ({ type, props, key })
const names = new Proxy({}, { get: (_, name) => name })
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
			AbortController,
			Error,
			...globals,
			require(name) {
				if (name in imports) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name.startsWith("@/core/components/") || name.startsWith("@hugeicons/")) return names
				throw new Error(`Unexpected opening balance import: ${name}`)
			},
		}
	)
	return module.exports
}
const money = load("apps/web/features/trial-balance/lib/opening-balance-state.ts")
const clone = value => JSON.parse(JSON.stringify(value))
const nodes = tree =>
	Array.isArray(tree)
		? tree.flatMap(nodes)
		: tree && typeof tree === "object" && !(tree.type === "Dialog" && !tree.props.open)
			? [tree, ...nodes(tree.props?.children), ...nodes(tree.props?.headerChildren)]
			: []
const text = tree =>
	Array.isArray(tree)
		? tree.map(text).join("")
		: tree && typeof tree === "object"
			? text(tree.props?.children)
			: tree == null || typeof tree === "boolean"
				? ""
				: String(tree)
const settle = async () => {
	for (let i = 0; i < 30; i++) await Promise.resolve()
}
const deferred = () => {
	let resolve
	const promise = new Promise(yes => {
		resolve = yes
	})
	return { promise, resolve }
}
const row = (code, debit, credit) => ({
	id: code,
	accountCode: code,
	accountName: code === "1000" ? "Cash" : "Equity",
	normalBalance: code === "1000" ? "Debit" : "Credit",
	debit,
	credit,
	notes: "",
})
const balanced = () => [row("1000", "100.00", "0.00"), row("3000", "0.00", "100.00")]
function runtime() {
	const slots = []
	let cursor = 0
	const effects = []
	const same = (a, b) =>
		a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]))
	return {
		begin() {
			cursor = 0
		},
		useState(initial) {
			const at = cursor++
			if (!(at in slots)) slots[at] = typeof initial === "function" ? initial() : initial
			return [
				slots[at],
				value => {
					slots[at] = typeof value === "function" ? value(slots[at]) : value
				},
			]
		},
		useRef(initial) {
			const at = cursor++
			return (slots[at] ??= { current: initial })
		},
		useMemo(fn, deps) {
			const at = cursor++
			if (!same(slots[at]?.deps, deps)) slots[at] = { deps, value: fn() }
			return slots[at].value
		},
		useEffect(fn, deps) {
			const at = cursor++,
				previous = slots[at]
			if (same(previous?.deps, deps)) return
			slots[at] = { deps }
			effects.push(() => {
				previous?.cleanup?.()
				slots[at].cleanup = fn()
			})
		},
		flush() {
			effects.splice(0).forEach(fn => fn())
		},
		unmount() {
			slots.forEach(slot => slot?.cleanup?.())
		},
	}
}
async function fixture({
	rows = balanced(),
	status = "Draft",
	onboarding = false,
	pendingPost,
	pendingFinish,
	viewer = false,
} = {}) {
	let companyId = "company-a",
		hooks = runtime(),
		mountedKey,
		tree,
		pendingRead
	const server = {
		accounts: balanced().map(value => ({ ...value })),
		rows: clone(rows),
		status,
		savedAt: "2026-11-11T01:00:00Z",
	}
	const calls = { writes: [], reads: [], readiness: [], router: [], finish: [] }
	const Page = load(
		"apps/web/app/(site)/(workspace)/accounting/opening-trial-balance/page.tsx",
		{
			"react": Object.fromEntries(
				["useState", "useRef", "useMemo", "useEffect"].map(name => [
					name,
					(...args) => hooks[name](...args),
				])
			),
			"next/navigation": {
				useRouter: () => ({
					push: path => calls.router.push(path),
					refresh: () => calls.router.push("refresh"),
				}),
			},
			"@/core/lib/app-access": {
				extractAppRoleOrDefault: () => "accountant",
				canAccessAnyCapability: () => true,
			},
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({
						isPending: false,
						data: {
							user: {
								id: "actor",
								companyId,
								role: "accountant",
								workspaceRole: viewer ? "viewer" : "accountant",
								isReadOnlyWorkspace: viewer,
							},
						},
					}),
				},
			},
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
			"@/services/realtime/workspace-context": {
				useRealtimeWorkspace: () => ({ userId: "actor", companyId }),
			},
			"@/features/trial-balance/lib/opening-balance-state": money,
			"@/features/accounting-fmis/accounting-modules": {
				ACCOUNTING_MODULES: [
					{
						slug: "opening-trial-balance",
						title: "Opening Trial Balance",
						shortTitle: "Opening Trial Balance",
						category: "Setup",
					},
				],
				getAccountingCategorySlug: () => "setup",
			},
			"@/features/gam/components/module-primitives": names,
			"../components/setup-loading-skeleton": names,
			"../components/setup-module-page": { SetupOnboardingShell: "SetupOnboardingShell" },
			"../components/setup-onboarding-context": {
				useSetupOnboardingMode: () => onboarding,
				useSetupProgress: () => ({
					state: { companyId },
					skipStep: async () => {},
					refresh: async () => {
						calls.readiness.push(companyId)
						return { companyId }
					},
				}),
			},
			"../components/setup-step-navigation": names,
		},
		{
			fetch: async (url, options = {}) => {
				if (url.includes("finish-onboarding")) {
					calls.finish.push(companyId)
					if (pendingFinish) await pendingFinish.promise
					return { ok: true, json: async () => ({ redirectTo: "/dashboard" }) }
				}
				if (options.method === "POST") {
					const input = JSON.parse(options.body)
					calls.writes.push(input)
					if (pendingPost) await pendingPost.promise
					server.rows = clone(input.rows)
					server.status = input.draft ? "Draft" : "Posted"
					return { ok: true, json: async () => ({ ok: true, status: server.status }) }
				}
				const snapshot = clone(server),
					wait = pendingRead
				pendingRead = undefined
				calls.reads.push(companyId)
				if (wait) await wait.promise // Deliberately ignore abort: revision guards must still reject a late response.
				return { ok: true, json: async () => snapshot }
			},
		}
	).default
	function render() {
		const outer = Page()
		if (mountedKey !== outer.key) {
			if (mountedKey) hooks.unmount()
			hooks = runtime()
			mountedKey = outer.key
		}
		hooks.begin()
		tree = outer.type(outer.props)
		hooks.flush()
	}
	async function flush() {
		for (let i = 0; i < 7; i++) {
			await settle()
			render()
		}
	}
	const api = {
		calls,
		server,
		flush,
		all: () => nodes(tree),
		text: () => text(tree),
		button(label) {
			const found = nodes(tree).find(
				node =>
					node.type === "Button" && (text(node) === label || node.props["aria-label"] === label)
			)
			assert.ok(found, label)
			return found
		},
		click(label) {
			const button = this.button(label)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			render()
		},
		change(id, value) {
			const field = nodes(tree).find(node => node.props?.id === id)
			assert.ok(field, id)
			field.props.onChange({ target: { value } })
			render()
		},
		pauseNextRead(wait) {
			pendingRead = wait
		},
		setCompany(value) {
			companyId = value
			render()
		},
		unmount() {
			hooks.unmount()
		},
	}
	render()
	await flush()
	return api
}

test("opening amounts preserve exact cents including the numeric(16,2) maximum and reject fractional cents", () => {
	assert.equal(money.openingAmountCents("99999999999999.99"), 9999999999999999n)
	assert.equal(money.openingMoney(9999999999999999n), "PHP 99,999,999,999,999.99")
	assert.equal(money.openingAmountCents("1.005"), null)
	assert.equal(money.openingAmountCents("-1"), null)
	assert.equal(money.openingAmountCents("1e2"), null)
	assert.equal(
		money.openingTotals([row("1", "0.10", "0"), row("2", "0.20", "0"), row("3", "0", "0.30")])
			.canApply,
		true
	)
	const oneCent = money.openingTotals([
		row("1", "99999999999999.99", "0"),
		row("2", "0", "99999999999999.98"),
	])
	assert.equal(oneCent.variance, 1n)
	assert.equal(oneCent.canApply, false)
})

test("normal workspace applies a balanced Draft as Posted and refreshes readiness without finishing onboarding", async () => {
	const f = await fixture()
	assert.match(f.text(), /Saved Draft/)
	assert.match(f.text(), /Balanced/)
	const apply = f.button("Apply balanced opening").props.onClick
	apply()
	apply()
	await f.flush()
	assert.equal(f.calls.writes.length, 1)
	assert.equal(f.calls.writes[0].draft, false)
	assert.match(f.text(), /Saved Posted/)
	assert.equal(f.button("Apply balanced opening").props.disabled, true)
	assert.deepEqual(f.calls.readiness, ["company-a"])
	assert.deepEqual(f.calls.router, ["refresh"])
	assert.equal(f.calls.finish.length, 0)
	f.unmount()
})

test("one-cent variance and empty openings cannot be applied", async () => {
	for (const rows of [[row("1000", "100.01", "0"), row("3000", "0", "100.00")], []]) {
		const f = await fixture({ rows })
		assert.equal(f.button("Apply balanced opening").props.disabled, true)
		assert.equal(f.calls.writes.length, 0)
		f.unmount()
	}
})

test("editing Posted balances stays Draft, freezes submitted inputs and requires applying again", async () => {
	const pending = deferred(),
		f = await fixture({ status: "Posted", pendingPost: pending })
	f.click("Edit 1000")
	f.change("opening-debit", "100.01")
	f.click("Save Changes")
	assert.equal(f.calls.writes[0].draft, true)
	assert.ok(f.all().some(node => node.type === "fieldset" && node.props.disabled === true))
	pending.resolve()
	await f.flush()
	assert.match(f.text(), /Saved Draft/)
	assert.match(f.text(), /Unbalanced/)
	assert.equal(f.button("Apply balanced opening").props.disabled, true)
	f.unmount()
})

test("a stale GET cannot replace a successful edit with old Posted balances", async () => {
	const f = await fixture({ status: "Posted" }),
		stale = deferred()
	f.pauseNextRead(stale)
	f.click("Reload saved balances")
	f.click("Edit 1000")
	f.change("opening-debit", "100.01")
	f.click("Save Changes")
	await f.flush()
	stale.resolve()
	await f.flush()
	assert.match(f.text(), /Saved Draft/)
	assert.match(f.text(), /Unbalanced/)
	assert.equal(f.server.rows.find(row => row.accountCode === "1000").debit, "100.01")
	assert.equal(f.button("Apply balanced opening").props.disabled, true)
	f.unmount()
})

test("switching workspace ignores a late onboarding finish response", async () => {
	const pending = deferred(),
		f = await fixture({ onboarding: true, pendingFinish: pending })
	f.click("Save and open workspace")
	await f.flush()
	assert.equal(f.calls.finish.length, 1)
	f.setCompany("company-b")
	await f.flush()
	pending.resolve()
	await f.flush()
	assert.deepEqual(f.calls.router, [])
	f.unmount()
})

test("read-only workspace users cannot apply or edit opening balances", async () => {
	const f = await fixture({ viewer: true })
	assert.equal(f.button("Apply balanced opening").props.disabled, true)
	assert.equal(f.button("Add Opening Balance").props.disabled, true)
	assert.equal(f.button("Edit 1000").props.disabled, true)
	assert.equal(f.calls.writes.length, 0)
	f.unmount()
})

test("fractional-cent input is rejected before saving rather than silently rounded", async () => {
	const f = await fixture({ status: "Posted" })
	f.click("Edit 1000")
	f.change("opening-debit", "100.005")
	f.click("Save Changes")
	await f.flush()
	assert.match(f.text(), /no more than two decimal places/)
	assert.equal(f.calls.writes.length, 0)
	f.unmount()
})
