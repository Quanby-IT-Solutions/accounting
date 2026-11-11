import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const React = require("react")
const ts = require("typescript")
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
function text(node) {
	if (Array.isArray(node)) return node.map(text).join("")
	if (React.isValidElement(node)) return text(node.props.children)
	return typeof node === "string" || typeof node === "number" ? String(node) : ""
}
function elements(tree, predicate) {
	const found = []
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk)
		if (!React.isValidElement(node) || (node.type === "Dialog" && !node.props.open)) return
		if (predicate(node)) found.push(node)
		walk(node.props.children)
	}
	walk(tree)
	return found
}
const home = {
	id: "home",
	name: "Accounting Firm",
	tradeName: "Firm",
	tin: "111",
	role: "administrator",
	isHome: true,
	isArchived: false,
	onboardingFinished: true,
	canEnter: true,
	canManage: false,
}
const client = {
	id: "client-b",
	name: "Client B",
	tradeName: null,
	tin: null,
	role: "administrator",
	isHome: false,
	isArchived: false,
	onboardingFinished: false,
	canEnter: true,
	canManage: true,
}
function fixture({
	canManage = true,
	canCreate = true,
	homeCompanyId = "home",
	fail = false,
	canEnter = true,
	creationScope,
} = {}) {
	const slots = []
	let index = 0
	const calls = []
	const switches = []
	let reloads = 0
	let memberReloads = 0
	const queries = []
	const context = {
		identity: { userId: "owner", sessionId: "session", companyId: "home" },
		directory: {
			homeCompanyId,
			activeCompanyId: "home",
			canCreate,
			canManage,
			creationScope,
			firm: { id: "home", name: "Firm", enabled: true },
			workspaces: homeCompanyId ? [home, { ...client, canEnter }] : [],
			staff: [{ id: "staff-a", name: "Staff A", email: "staff@example.test" }],
		},
		isLoading: false,
		error: null,
		isSwitching: false,
		reload: async () => reloads++,
		switchTo: async workspace => switches.push(workspace.id),
	}
	const ui = names => Object.fromEntries(names.map(name => [name, name]))
	const modules = {
		"react": {
			useState(initial) {
				const at = index++
				if (!slots[at]) slots[at] = { value: initial }
				return [
					slots[at].value,
					value => {
						slots[at].value = typeof value === "function" ? value(slots[at].value) : value
					},
				]
			},
			useRef(initial) {
				const at = index++
				if (!slots[at]) slots[at] = { current: initial }
				return slots[at]
			},
		},
		"react/jsx-runtime": require("react/jsx-runtime"),
		"next/link": { __esModule: true, default: "Link" },
		"@tanstack/react-query": {
			useQuery(options) {
				queries.push(options)
				return {
					isPending: false,
					isError: false,
					data: options.enabled
						? {
								members: [
									{
										userId: "staff-a",
										name: "Staff A",
										email: "staff@example.test",
										role: "accountant",
									},
								],
							}
						: undefined,
					refetch: async () => memberReloads++,
				}
			},
		},
		"@/core/components/ui/badge": ui(["Badge"]),
		"@/core/components/ui/button": ui(["Button"]),
		"@/core/components/ui/input": ui(["Input"]),
		"@/core/components/ui/label": ui(["Label"]),
		"@/core/components/ui/dialog": ui([
			"Dialog",
			"DialogContent",
			"DialogDescription",
			"DialogFooter",
			"DialogHeader",
			"DialogTitle",
		]),
		"./client-workspaces-provider": { useClientWorkspaces: () => context },
		"../api/client-workspaces": {
			clientWorkspaceRequest: async (path, options) => {
				calls.push({ path, options })
				if (fail) throw new Error("Client name already exists.")
				return { companyId: "new-client" }
			},
		},
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/features/client-workspaces/components/client-workspaces-page.tsx"),
				"utf8"
			),
			{
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}
		).outputText,
		{
			module,
			exports: module.exports,
			Error,
			window: { confirm: () => true },
			require(name) {
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected workspace page dependency ${name}`)
			},
		}
	)
	let tree
	const render = () => {
		index = 0
		tree = module.exports.ClientWorkspacesPage()
		return tree
	}
	return {
		calls,
		switches,
		context,
		queries,
		render,
		get tree() {
			return tree
		},
		get reloads() {
			return reloads
		},
		get memberReloads() {
			return memberReloads
		},
		button(name, within = tree) {
			return elements(within, node => node.type === "Button" && text(node) === name)[0]
		},
		change(id, value) {
			const field = elements(tree, node => node.props.id === id)[0]
			assert.ok(field, id)
			field.props.onChange({ target: { value } })
			render()
		},
		row(name) {
			return elements(tree, node => node.type === "tr" && text(node).includes(name))[0]
		},
		submit() {
			const form = elements(tree, node => node.type === "form")[0]
			assert.ok(form)
			form.props.onSubmit({ preventDefault() {} })
		},
	}
}

test("create requires explicit input, sends only the new client's details once and does not switch implicitly", async () => {
	const f = fixture()
	f.render()
	assert.equal(f.calls.length, 0)
	f.button("Add client workspace").props.onClick()
	f.render()
	f.change("client-legal-name", "  New Client Inc.  ")
	f.change("client-trade-name", "New Client")
	f.change("client-tin", "123-456-789")
	f.submit()
	f.submit()
	await settle()
	f.render()
	assert.equal(f.calls.length, 1)
	assert.equal(f.calls[0].path, "")
	assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].options)), {
		method: "POST",
		body: { legalName: "New Client Inc.", tradeName: "New Client", tin: "123-456-789" },
	})
	assert.equal(f.reloads, 1)
	assert.deepEqual(f.switches, [])
	assert.match(text(f.tree), /Client workspace created/)
})

test("failed creation keeps the client draft available for correction", async () => {
	const f = fixture({ fail: true })
	f.render()
	f.button("Add client workspace").props.onClick()
	f.render()
	f.change("client-legal-name", "Keep this draft")
	f.submit()
	await settle()
	f.render()
	assert.match(text(f.tree), /Client name already exists/)
	assert.equal(
		elements(f.tree, node => node.props.id === "client-legal-name")[0].props.value,
		"Keep this draft"
	)
	assert.equal(f.reloads, 0)
})

test("successful creation clears a previous search so the new client is not hidden", async () => {
	const f = fixture({ canManage: false })
	f.render()
	elements(
		f.tree,
		node => node.props["aria-label"] === "Search client workspaces"
	)[0].props.onChange({ target: { value: "Different old client" } })
	f.render()
	f.button("Add client workspace").props.onClick()
	f.render()
	f.change("client-legal-name", "New visible client")
	f.submit()
	await settle()
	f.render()
	assert.equal(
		elements(f.tree, node => node.props["aria-label"] === "Search client workspaces")[0].props
			.value,
		""
	)
})

test("staff assignments and revocation target the explicitly selected client and refresh its membership list", async () => {
	const f = fixture()
	f.render()
	f.button("Staff access", f.row("Client B")).props.onClick()
	f.render()
	assert.equal(f.queries.at(-1).enabled, true)
	assert.equal(f.queries.at(-1).queryKey.at(-1), "client-b")
	f.change("client-staff-user", "staff-a")
	f.change("client-staff-role", "viewer")
	f.submit()
	await settle()
	f.render()
	assert.equal(f.calls[0].path, "/client-b/members")
	assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].options)), {
		method: "POST",
		body: { userId: "staff-a", role: "viewer" },
	})
	f.button("Remove access").props.onClick()
	await settle()
	f.render()
	assert.equal(f.calls[1].path, "/client-b/members/staff-a")
	assert.equal(f.calls[1].options.method, "DELETE")
	assert.equal(f.memberReloads, 2)
	assert.deepEqual(f.switches, [])
})

test("non-managers can create clients without receiving archive or staff-management controls", async () => {
	const f = fixture({ canManage: false })
	f.render()
	for (const label of ["Staff access", "Archive"]) assert.equal(f.button(label), undefined)
	assert.equal(f.queries.at(-1).enabled, false)
	f.button("Continue setup", f.row("Client B")).props.onClick()
	assert.deepEqual(f.switches, ["client-b"])
	assert.equal(f.calls.length, 0)
	f.button("Add client workspace").props.onClick()
	f.render()
	f.change("client-legal-name", "Accountant's new client")
	f.submit()
	await settle()
	f.render()
	assert.equal(f.calls.length, 1)
	assert.equal(f.calls[0].options.method, "POST")
	assert.equal(f.calls[0].options.body.legalName, "Accountant's new client")
	assert.equal(f.reloads, 1)
	assert.deepEqual(
		f.switches,
		["client-b"],
		"creating a client never changes the selected workspace"
	)
})

test("client creation requires its own verified permission independently of management access", () => {
	for (const canCreate of [false, undefined, null, "true"]) {
		const f = fixture()
		f.context.directory.canCreate = canCreate
		f.render()
		assert.equal(f.button("Add client workspace"), undefined)
		assert.ok(f.button("Staff access", f.row("Client B")))
		assert.equal(f.calls.length, 0)
	}
})

test("management-only clients cannot be entered and new accounts can create without a Company Profile", async () => {
	const manager = fixture({ canEnter: false })
	manager.render()
	assert.equal(manager.button("Continue setup", manager.row("Client B")).props.disabled, true)
	const fresh = fixture({ homeCompanyId: null, canManage: false })
	fresh.render()
	assert.ok(fresh.button("Add client workspace"))
	assert.equal(fresh.button("Continue Company Profile"), undefined)
	assert.equal(fresh.calls.length, 0)
	fresh.button("Add client workspace").props.onClick()
	fresh.render()
	fresh.change("client-legal-name", "First client without home profile")
	fresh.submit()
	await settle()
	fresh.render()
	assert.equal(fresh.calls[0].options.method, "POST")
	assert.equal(fresh.reloads, 1)
	assert.deepEqual(fresh.switches, [])
})

test("users without a home profile can see and open clients they already created", () => {
	const f = fixture({ homeCompanyId: null, canManage: false })
	f.context.directory.workspaces = [client]
	f.render()
	assert.ok(f.row("Client B"))
	f.button("Continue setup", f.row("Client B")).props.onClick()
	assert.deepEqual(f.switches, ["client-b"])
})

test("firm managers only receive management controls for their home firm's managed client rows", () => {
	const f = fixture()
	f.context.directory.workspaces[1].canManage = false
	f.render()
	const row = f.row("Client B")
	assert.ok(f.button("Continue setup", row))
	assert.equal(f.button("Staff access", row), undefined)
	assert.equal(f.button("Archive", row), undefined)
	assert.equal(f.queries.at(-1).enabled, false)
})

test("verified business-company management shows proven clients without a misleading first-client banner", () => {
	const f = fixture()
	f.context.directory.firm = { id: "home", name: "Sample Trading Company", enabled: true }
	f.context.directory.workspaces[1].canManage = false
	f.render()
	assert.ok(f.row("Client B"))
	assert.doesNotMatch(text(f.tree), /Adding your first client enables client workspace management/)
	assert.equal(f.button("Staff access", f.row("Client B")), undefined)
	f.button("Continue setup", f.row("Client B")).props.onClick()
	assert.deepEqual(f.switches, ["client-b"])
	assert.equal(f.calls.length, 0)
})

test("creation copy uses the server's firm scope even while staff are viewing another client", () => {
	const f = fixture({ canManage: false, creationScope: "firm" })
	f.context.identity.companyId = "client-b"
	f.context.directory.activeCompanyId = "client-b"
	f.context.directory.workspaces[1].role = "viewer"
	f.render()
	f.button("Add client workspace").props.onClick()
	f.render()
	assert.match(text(f.tree), /created under Firm/)
	assert.match(text(f.tree), /company administrator can see and open it without a staff assignment/)
	assert.equal(f.calls.length, 0)
})

test("standalone and older directory responses do not promise exclusive creator access", () => {
	for (const creationScope of ["standalone", undefined]) {
		const f = fixture({ homeCompanyId: null, canManage: false, creationScope })
		f.render()
		f.button("Add client workspace").props.onClick()
		f.render()
		assert.match(text(f.tree), /Create a separate set of books/)
		assert.doesNotMatch(text(f.tree), /company administrator can see and open/)
		assert.doesNotMatch(text(f.tree), /only you|private workspace|exclusive access/i)
		if (creationScope === "standalone")
			assert.match(text(f.tree), /You receive administrator access/)
	}
})
