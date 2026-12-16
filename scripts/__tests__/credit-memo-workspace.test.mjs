import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const component =
	"apps/web/features/sales-invoice-official-receipt/components/credit-memo-workspace.tsx"
const jsx = (type, props, key) => ({ type, props, key })
const names = new Proxy({}, { get: (_, key) => String(key) })
const source = ts.createSourceFile(
	"credit-panel.tsx",
	readFileSync(
		resolve(
			root,
			"apps/web/features/sales-invoice-official-receipt/components/invoice-credit-panel.tsx"
		),
		"utf8"
	),
	ts.ScriptTarget.Latest,
	true,
	ts.ScriptKind.TSX
)
const helper = source.statements.find(
	node => ts.isFunctionDeclaration(node) && node.name?.text === "isCreditEligibleInvoice"
)
const eligibilityModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(helper.getText(source), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText,
	{ module: eligibilityModule, exports: eligibilityModule.exports }
)
const eligible = eligibilityModule.exports.isCreditEligibleInvoice
const invoice = (overrides = {}) => ({
	id: 42,
	companyId: "company-a",
	branchId: 2,
	invoiceNo: "QEI-000042",
	primaryDocumentNo: "QEI-000042",
	transactionDate: "2026-12-03",
	status: "posted",
	postingStatus: "posted",
	paymentStatus: "unpaid",
	recordOrigin: "system",
	lineItems: [],
	payments: [],
	...overrides,
})
function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join(" ")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

function fixture() {
	const state = {
		props: { companyId: "company-a", userId: "user-a" },
		auth: {
			isPending: false,
			data: {
				user: {
					id: "user-a",
					companyId: "company-a",
					role: "accountant",
					isAdmin: false,
					isReadOnlyWorkspace: false,
				},
			},
		},
		workspace: {
			branchId: null,
			identity: { userId: "user-a", companyId: "company-a" },
			isSwitching: false,
			isStale: false,
		},
		online: true,
		queries: [],
		requests: [],
		refetches: [],
		toasts: [],
		jsonReads: 0,
		directory: { data: { actorBranchId: null, branches: [] } },
		register: { data: [{ id: 7, salesInvoiceId: 42, branchId: 2 }] },
		list: { data: [invoice()] },
		detail: { data: invoice() },
		response: { ok: true, headers: new Headers(), body: [] },
	}
	const slots = []
	let cursor = 0,
		tree
	const options = kind => ({
		queryOptions: ({ input } = {}) => ({ kind, queryKey: [kind, { input }] }),
	})
	const imports = {
		"@/core/components/loading/workspace-page-skeleton": {
			WorkspacePageSkeleton: "WorkspacePageSkeleton",
		},
		"react": {
			useSyncExternalStore: () => state.online,
			useState(initial) {
				const index = cursor++
				if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial
				return [
					slots[index],
					value => {
						slots[index] = typeof value === "function" ? value(slots[index]) : value
					},
				]
			},
		},
		"@tanstack/react-query": {
			useQuery(options) {
				state.queries.push(options)
				return {
					isError: false,
					isFetching: false,
					isPending: false,
					isPlaceholderData: false,
					fetchStatus: "idle",
					...state[options.kind],
					refetch: async () => {
						state.refetches.push(options.kind)
					},
				}
			},
		},
		"sonner": { toast: { success: message => state.toasts.push(message) } },
		"@/services/orpc/client": {
			orpc: {
				einvoiceFunctional: { branchDirectory: options("directory") },
				invoiceCredits: { listCreditMemos: options("register") },
				salesInvoices: { list: options("list"), get: options("detail") },
			},
		},
		"@/services/better-auth/auth-client": { authClient: { useSession: () => state.auth } },
		"@/features/branch-workspaces/components/branch-workspaces-provider": {
			useBranchWorkspaces: () => state.workspace,
		},
		"@/core/lib/app-access": { extractAppRole: user => user?.role ?? null },
		"@/core/lib/utils": { getApiUrl: () => "/api/v1" },
		"./credit-memo-document-dialog": { CreditMemoDocumentDialog: "CreditMemoDocumentDialog" },
		"./credit-memo-editor": { CreditMemoEditor: "CreditMemoEditor" },
		"./credit-memo-register": { CreditMemoRegister: "CreditMemoRegister" },
		"./credit-memo-template-preview": { CreditMemoTemplatePreview: "CreditMemoTemplatePreview" },
		"./invoice-credit-panel": {
			InvoiceCreditPanel: "InvoiceCreditPanel",
			isCreditEligibleInvoice: eligible,
		},
		"./credit-memo-workspace.module.css": { default: names },
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, component), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			URLSearchParams,
			navigator: {
				get onLine() {
					return state.online
				},
			},
			fetch: async (url, options) => {
				state.requests.push({ url, ...options })
				return {
					...state.response,
					json: async () => {
						state.jsonReads++
						return state.response.body
					},
				}
			},
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name.startsWith("@/core/components/ui/")) return names
				assert.ok(Object.hasOwn(imports, name), `Unexpected import ${name}`)
				return imports[name]
			},
		}
	)
	state.render = () => {
		cursor = 0
		tree = module.exports.CreditMemoWorkspace(state.props)
		return tree
	}
	state.nodes = () => nodes(tree)
	state.text = () => text(tree)
	// The invoice's credit details: the history panel, or the new memo form once it has an invoice.
	state.editor = () => state.nodes().find(node => node.type === "CreditMemoEditor")
	state.panel = () =>
		state
			.nodes()
			.find(
				node =>
					node.type === "InvoiceCreditPanel" ||
					(node.type === "CreditMemoEditor" && node.props.invoice)
			)
	state.query = kind => state.queries.filter(query => query.kind === kind).at(-1)
	state.pick = id => {
		const select = state.nodes().find(node => node.props.id === "credit-memo-invoice")
		assert.ok(select)
		select.props.onChange({ target: { value: String(id) } })
		state.render()
	}
	state.button = label => {
		const button = state.nodes().find(node => node.type === "Button" && text(node) === label)
		assert.ok(button, `${label} exists`)
		return button
	}
	state.openPicker = (label = "New credit memo") => {
		state.button(label).props.onClick()
		state.render()
	}
	state.registerView = () => state.nodes().find(node => node.type === "CreditMemoRegister")
	state.render()
	return state
}

test("the register opens first, and an existing memo opens its source without loading the picker", () => {
	const f = fixture()
	assert.equal(f.query("register").enabled, true)
	assert.equal(f.query("list").enabled, false)
	assert.equal(f.query("detail").enabled, false)
	assert.equal(f.registerView().props.memos, f.register.data)
	f.registerView().props.onOpenInvoice(f.register.data[0])
	f.render()
	assert.equal(f.query("register").enabled, false)
	assert.equal(f.query("list").enabled, false)
	assert.equal(f.query("detail").enabled, true)
	assert.equal(f.panel().props.invoice.id, 42)
	f.button("Back to credit memos").props.onClick()
	f.render()
	assert.ok(f.registerView())
	assert.equal(f.panel(), undefined)
})

test("register reads are restricted to the live authorized branch and reject offline fallback", async () => {
	const f = fixture()
	f.workspace.branchId = 2
	f.directory.data.actorBranchId = 2
	f.render()
	const query = f.query("register")
	const signal = new AbortController().signal
	f.response.body = [...f.register.data, { id: 9, branchId: 3, salesInvoiceId: 49 }]
	assert.deepEqual(await query.queryFn({ signal }), f.register.data)
	assert.match(f.requests.at(-1).url, /invoice-credits\?branchId=2$/)
	f.response.headers = new Headers({ "X-QAcctg-Offline-Data": "1" })
	await assert.rejects(query.queryFn({ signal }), /verified online/)
	assert.equal(f.jsonReads, 1)
	for (const change of [
		() => {
			f.directory.isPending = true
		},
		() => {
			f.online = false
		},
	]) {
		change()
		f.render()
		assert.equal(f.query("register").enabled, false)
		assert.equal(f.registerView(), undefined)
	}
})

test("selecting an issued invoice fills the new credit memo form after a scoped detail read", () => {
	const f = fixture()
	f.openPicker()
	assert.match(f.text(), /Credit Memo/)
	assert.equal(f.nodes().filter(node => node.type === "h1").length, 1)
	assert.equal(f.panel(), undefined)
	assert.equal(f.query("detail").enabled, false)
	f.pick(42)
	assert.equal(f.query("detail").enabled, true)
	assert.equal(f.panel().props.invoice, f.detail.data)
	assert.equal(f.panel().props.userId, "user-a")
	assert.equal(f.panel().props.online, true)
	assert.equal(f.panel().type, "CreditMemoEditor")
	assert.equal(f.panel().key, "user-a:company-a:42")
	assert.doesNotMatch(f.text(), /Create invoice|Create sales invoice/i)
	for (const kind of ["directory", "list", "detail"]) {
		const q = f.query(kind)
		assert.equal(q.retry, false)
		assert.equal(q.staleTime, 0)
		assert.equal(q.networkMode, "always")
		assert.match(JSON.stringify(q.queryKey), /company-a.*user-a/)
	}
})

test("the sample template is available before invoices load and follows the current workspace", () => {
	const f = fixture()
	f.directory.isPending = true
	f.render()
	const findPreview = () => f.nodes().find(node => node.type === "CreditMemoTemplatePreview")
	const preview = findPreview()
	assert.ok(preview)
	assert.equal(preview.props.companyId, "company-a")
	assert.equal(preview.props.userId, "user-a")
	assert.equal(f.panel(), undefined)
	f.workspace.branchId = 2
	f.render()
	assert.notEqual(findPreview()?.key, preview.key)
	f.online = false
	f.render()
	assert.equal(findPreview(), undefined)
})

for (const [name, change] of [
	["pending authentication", f => (f.auth.isPending = true)],
	["expired session", f => (f.auth.data = null)],
	["different session user", f => (f.auth.data.user.id = "user-b")],
	["different session company", f => (f.auth.data.user.companyId = "company-b")],
	["different workspace user", f => (f.workspace.identity.userId = "user-b")],
	["different workspace company", f => (f.workspace.identity.companyId = "company-b")],
	["switching workspace", f => (f.workspace.isSwitching = true)],
	["stale workspace", f => (f.workspace.isStale = true)],
	["offline", f => (f.online = false)],
])
	test(`${name} hides invoices and the selected credit workflow`, () => {
		const f = fixture()
		f.openPicker()
		f.pick(42)
		assert.ok(f.panel())
		change(f)
		f.render()
		assert.equal(f.panel(), undefined)
		assert.equal(
			f.nodes().find(node => node.props.id === "credit-memo-invoice"),
			undefined
		)
		for (const kind of ["directory", "register", "list", "detail"])
			assert.equal(f.query(kind).enabled, false)
	})

for (const flags of [
	{ isError: true },
	{ isPending: true },
	{ isPlaceholderData: true },
	{ fetchStatus: "paused" },
]) {
	for (const kind of ["directory", "list", "detail"])
		test(`${kind} ${JSON.stringify(flags)} cannot expose stale credit details`, () => {
			const f = fixture()
			f.openPicker()
			f.pick(42)
			Object.assign(f[kind], flags)
			f.render()
			assert.equal(f.panel(), undefined)
			if (kind !== "detail")
				assert.equal(
					f.nodes().find(node => node.props.id === "credit-memo-invoice"),
					undefined
				)
		})
}

test("viewer and non-accountant access stays read-only while a company admin can write", () => {
	for (const [fields, readOnly] of [
		[{ role: "viewer" }, true],
		[{ role: "bookkeeper" }, true],
		[{ role: null }, true],
		[{ role: "accountant", isReadOnlyWorkspace: true }, true],
		[{ role: "accountant", workspaceRole: "viewer" }, true],
		[{ role: "viewer", isAdmin: true }, false],
	]) {
		const f = fixture()
		Object.assign(f.auth.data.user, fields)
		f.render()
		f.openPicker(readOnly ? "Find original invoice" : "New credit memo")
		f.pick(42)
		assert.equal(f.panel().type, readOnly ? "InvoiceCreditPanel" : "CreditMemoEditor")
		if (readOnly) assert.equal(f.panel().props.readOnly, true)
	}
})

test("picker excludes drafts, source records, unconfirmed invoices and other companies", () => {
	const f = fixture()
	f.openPicker()
	f.list.data = [
		invoice(),
		invoice({ id: 43, status: "draft" }),
		invoice({ id: 44, recordOrigin: "historical" }),
		invoice({ id: 45, pendingSync: true }),
		invoice({ id: 46, paymentStatus: "unconfirmed" }),
		invoice({ id: 47, companyId: "company-b" }),
		invoice({ id: 48, manualSerial: "PAPER-01" }),
		invoice({ id: 49, postingStatus: "not_posted" }),
	]
	f.render()
	assert.deepEqual(
		f
			.nodes()
			.filter(node => node.type === "option")
			.map(node => node.props.value),
		["", "42"]
	)
	f.pick(47)
	assert.equal(f.panel(), undefined)
})

test("fresh branch restriction scopes list input, options and the selected invoice", async () => {
	const f = fixture()
	f.openPicker()
	f.directory.data.actorBranchId = 2
	f.list.data = [invoice(), invoice({ id: 43, branchId: 3 })]
	f.render()
	assert.deepEqual(
		f
			.nodes()
			.filter(node => node.type === "option")
			.map(node => node.props.value),
		["", "42"]
	)
	assert.match(JSON.stringify(f.query("list").queryKey), /"branchId":2/)
	f.response.body = f.list.data
	await f.query("list").queryFn({ signal: new AbortController().signal })
	assert.match(f.requests.at(-1).url, /branchId=2/)
	f.pick(42)
	f.detail.data = invoice({ branchId: 3 })
	f.render()
	assert.equal(f.panel(), undefined)
})

test("a detail response for the wrong invoice or company never mounts the panel", () => {
	for (const fields of [
		{ id: 99 },
		{ companyId: "company-b" },
		{ status: "draft" },
		{ paymentStatus: "unconfirmed" },
	]) {
		const f = fixture()
		f.openPicker()
		f.pick(42)
		f.detail.data = invoice(fields)
		f.render()
		assert.equal(f.panel(), undefined)
		assert.match(f.text(), /no longer eligible/)
	}
})

test("changing workspace identity scopes new reads and never reuses the former selection", () => {
	const f = fixture()
	f.openPicker()
	f.pick(42)
	f.props = { companyId: "company-b", userId: "user-b" }
	f.auth.data.user.id = "user-b"
	f.auth.data.user.companyId = "company-b"
	f.workspace.identity = { companyId: "company-b", userId: "user-b" }
	f.list.data = [invoice({ companyId: "company-b" })]
	f.detail.data = invoice({ companyId: "company-b" })
	f.render()
	assert.equal(f.panel(), undefined)
	assert.equal(f.query("detail").enabled, false)
	assert.match(JSON.stringify(f.query("list").queryKey), /company-b.*user-b/)
})

test("live reads carry workspace headers and reject saved fallback before parsing any JSON", async () => {
	const f = fixture()
	f.openPicker()
	f.pick(42)
	for (const kind of ["directory", "list", "detail"]) {
		const signal = new AbortController().signal
		f.response.headers = new Headers({ "X-QAcctg-Offline-Data": "1" })
		await assert.rejects(f.query(kind).queryFn({ signal }), /verified online/)
		assert.equal(f.jsonReads, 0)
		const request = f.requests.at(-1)
		assert.equal(request.cache, "no-store")
		assert.equal(request.credentials, "include")
		assert.equal(request.headers["x-workspace-company-id"], "company-a")
		assert.equal(request.headers["x-workspace-user-id"], "user-a")
		assert.equal(request.signal, signal)
	}
	f.response.headers = new Headers()
	f.response.body = f.detail.data
	assert.equal(
		await f.query("detail").queryFn({ signal: new AbortController().signal }),
		f.detail.data
	)
	f.online = false
	const count = f.requests.length
	await assert.rejects(
		f.query("detail").queryFn({ signal: new AbortController().signal }),
		/live connection/
	)
	assert.equal(f.requests.length, count)
})

test("search is an explicit scoped read and clears the previous selection", async () => {
	const f = fixture()
	f.openPicker()
	f.pick(42)
	f.nodes()
		.find(node => node.props.id === "credit-memo-search")
		.props.onChange({ target: { value: " QEI-000042 " } })
	f.render()
	assert.ok(f.panel())
	f.nodes()
		.find(node => node.type === "form")
		.props.onSubmit({ preventDefault() {} })
	f.render()
	assert.equal(f.panel(), undefined)
	assert.match(JSON.stringify(f.query("list").queryKey), /"search":"QEI-000042"/)
	f.response.body = f.list.data
	await f.query("list").queryFn({ signal: new AbortController().signal })
	assert.match(f.requests.at(-1).url, /search=QEI-000042/)
})

test("empty and failed reads offer explicit recovery without selecting or creating a record", async () => {
	const f = fixture()
	f.openPicker()
	f.list.data = []
	f.render()
	assert.match(f.text(), /No confirmed issued invoices/)
	assert.equal(f.panel(), undefined)
	f.list.isError = true
	f.render()
	await f.button("Retry invoices").props.onClick()
	assert.deepEqual(f.refetches, ["list"])
	f.list.isError = false
	f.list.data = [invoice()]
	f.render()
	f.pick(42)
	f.detail.isError = true
	f.render()
	await f.button("Retry selected invoice").props.onClick()
	assert.deepEqual(f.refetches, ["list", "detail"])
})

test("a new credit memo opens in a window over the register, and closing it clears the selection", () => {
	const f = fixture()
	const dialog = () => f.nodes().find(node => node.type === "Dialog")
	assert.equal(dialog().props.open, false)
	f.openPicker()
	assert.equal(dialog().props.open, true)
	assert.ok(f.registerView(), "the register stays behind the window")
	f.pick(42)
	assert.ok(f.panel())
	dialog().props.onOpenChange(false)
	f.render()
	assert.equal(dialog().props.open, false)
	assert.equal(f.panel(), undefined)
	f.openPicker()
	assert.equal(f.panel(), undefined)
	f.online = false
	f.render()
	assert.equal(dialog().props.open, false)
})

test("the new credit memo form is open before an invoice is chosen, and posting returns to the register", () => {
	const f = fixture()
	f.openPicker()
	assert.equal(f.editor().props.invoice, null)
	f.pick(42)
	f.editor().props.onCreated({ salesInvoiceId: 42, adjustmentDocumentNo: "CM-000007" })
	f.render()
	assert.equal(f.editor(), undefined)
	assert.equal(f.panel(), undefined, "no second window opens after posting")
	assert.equal(f.query("register").enabled, true)
	assert.deepEqual(f.toasts, ["Credit memo CM-000007 was created and posted."])
	f.registerView().props.onOpenInvoice(f.register.data[0])
	f.render()
	f.panel().props.onNewCreditMemo()
	f.render()
	assert.equal(f.editor().props.invoice.id, 42, "another memo starts on the same invoice")
})

test("a background refresh keeps the register, picker and form on screen", () => {
	const f = fixture()
	for (const kind of ["directory", "register", "list", "detail"]) f[kind].isFetching = true
	f.render()
	assert.equal(f.registerView().props.memos, f.register.data)
	f.openPicker()
	f.pick(42)
	assert.equal(f.editor().props.invoice, f.detail.data)
	assert.ok(f.nodes().find(node => node.props.id === "credit-memo-invoice"))
})

test("viewing a memo shows its document only, and an unposted one leads to posting", () => {
	const f = fixture()
	const view = () => f.nodes().find(node => node.type === "CreditMemoDocumentDialog")
	f.registerView().props.onView(f.register.data[0])
	f.render()
	assert.equal(view().props.memo, f.register.data[0])
	assert.equal(f.panel(), undefined)
	assert.ok(f.registerView(), "the register stays behind the document")
	view().props.onClose()
	f.render()
	assert.equal(view(), undefined)
	f.registerView().props.onView(f.register.data[0])
	f.render()
	view().props.onManage()
	f.render()
	assert.equal(view(), undefined)
	assert.equal(f.panel().type, "InvoiceCreditPanel")
	f.auth.data.user.role = "viewer"
	f.registerView()?.props.onView(f.register.data[0])
	f.render()
	assert.equal(view().props.onManage, undefined, "read-only access cannot post or reject")
	f.workspace.branchId = 2
	f.render()
	assert.equal(view(), undefined, "a workspace switch closes the document")
})
