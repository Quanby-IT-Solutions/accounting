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
	canDelete = canManage,
	request,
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
			workspaces: homeCompanyId ? [{ ...home }, { ...client, canEnter, canDelete }] : [],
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
		"@/core/components/loading/workspace-page-skeleton": ui(["WorkspacePageSkeleton"]),
		"@/core/components/ui/badge": ui(["Badge"]),
		"@/core/components/ui/button": ui(["Button"]),
		"@/core/components/ui/row-actions-menu": ui(["RowActionsMenu"]),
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
				if (request) return request(path, options)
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
		dialog(title) {
			return elements(
				tree,
				node => node.type === "Dialog" && node.props.open && text(node).includes(title)
			)[0]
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

test("the client register shows a skeleton until the directory is loaded", () => {
	const f = fixture()
	f.context.isLoading = true
	f.render()
	const skeleton = elements(f.tree, node => node.type === "WorkspacePageSkeleton")[0]
	assert.equal(skeleton?.props.pathname, "/accounting/client-workspaces")
	assert.equal(skeleton?.props.contentOnly, true)
	assert.equal(elements(f.tree, node => node.type === "table").length, 0)

	f.context.isLoading = false
	f.render()
	assert.equal(elements(f.tree, node => node.type === "WorkspacePageSkeleton").length, 0)
	assert.equal(elements(f.tree, node => node.type === "table").length, 1)
})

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

test("delete controls require the exact server capability and never appear on the home workspace", () => {
	for (const capability of [false, undefined, null, "true"]) {
		const f = fixture()
		f.context.directory.workspaces[1].canDelete = capability
		f.context.directory.workspaces[0].canDelete = true
		f.render()
		assert.equal(f.button("Delete client", f.row("Client B")), undefined)
		assert.equal(f.button("Delete client", f.row("Accounting Firm")), undefined)
		assert.equal(f.calls.length, 0)
	}
})

test("verified legacy client deletion does not depend on staff-management permission", () => {
	const f = fixture({ canManage: false, canDelete: true })
	f.context.directory.workspaces[1].canManage = false
	f.render()
	assert.ok(f.button("Delete client", f.row("Client B")))
	assert.equal(f.button("Staff access", f.row("Client B")), undefined)
	assert.equal(f.button("Archive", f.row("Client B")), undefined)
	assert.equal(f.calls.length, 0)
})

test("delete opens an explicit confirmation dialog and cancelling sends no request", () => {
	const f = fixture()
	f.render()
	f.button("Delete client", f.row("Client B")).props.onClick()
	f.render()
	const dialog = f.dialog("Delete client workspace?")
	assert.ok(dialog)
	assert.match(text(dialog), /Client B/)
	assert.match(text(dialog), /accounting records.*retain|retain.*accounting records/i)
	assert.equal(f.calls.length, 0)
	assert.equal(f.button("Delete client", dialog).props.disabled, true)
	f.button("Cancel", dialog).props.onClick()
	f.render()
	assert.equal(f.dialog("Delete client workspace?"), undefined)
	assert.equal(f.calls.length, 0)
	assert.equal(f.reloads, 0)
	assert.deepEqual(f.switches, [])
})

test("delete requires the exact client name and sends only its trimmed confirmation", async () => {
	const f = fixture()
	f.context.directory.workspaces[1].id = "client-name_1"
	f.render()
	f.button("Delete client", f.row("Client B")).props.onClick()
	f.render()
	for (const value of ["", "Client", "client b", "Different Client"]) {
		f.change("delete-client-name", value)
		const confirm = f.button("Delete client", f.dialog("Delete client workspace?"))
		assert.equal(confirm.props.disabled, true)
		confirm.props.onClick()
		await settle()
		assert.equal(f.calls.length, 0)
	}
	f.change("delete-client-name", "  Client B  ")
	const confirm = f.button("Delete client", f.dialog("Delete client workspace?"))
	assert.equal(confirm.props.disabled, false)
	confirm.props.onClick()
	await settle()
	f.render()
	assert.equal(f.calls.length, 1)
	assert.equal(f.calls[0].path, "/client-name_1")
	assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].options)), {
		method: "DELETE",
		body: { confirmationName: "Client B" },
	})
	assert.equal(f.reloads, 1)
	assert.equal(f.dialog("Delete client workspace?"), undefined)
	assert.match(text(f.tree), /Client workspace deleted\. Its accounting records are retained\./)
	assert.deepEqual(f.switches, [])
})

test("delete blocks the selected client and workspace switches", () => {
	for (const currentField of ["identity", "directory"]) {
		const f = fixture()
		if (currentField === "identity") f.context.identity.companyId = "client-b"
		else f.context.directory.activeCompanyId = "client-b"
		f.render()
		const button = f.button("Delete client", f.row("Client B"))
		assert.equal(button.props.disabled, true)
		assert.match(button.props.title, /switch/i)
		assert.equal(f.calls.length, 0)
	}
	const switching = fixture()
	switching.context.isSwitching = true
	switching.render()
	assert.equal(switching.button("Delete client", switching.row("Client B")).props.disabled, true)
	assert.equal(switching.calls.length, 0)
})

test("an open delete dialog rechecks refreshed permissions and workspace selection before confirming", async () => {
	for (const change of [
		context => {
			context.directory.workspaces[1].canDelete = false
		},
		context => {
			context.directory.workspaces = [context.directory.workspaces[0]]
		},
		context => {
			context.identity.companyId = "client-b"
		},
		context => {
			context.directory.activeCompanyId = "client-b"
		},
		context => {
			context.isSwitching = true
		},
	]) {
		const f = fixture()
		f.render()
		f.button("Delete client", f.row("Client B")).props.onClick()
		f.render()
		f.change("delete-client-name", "Client B")
		change(f.context)
		f.render()
		const confirm = f.button("Delete client", f.dialog("Delete client workspace?"))
		assert.equal(confirm.props.disabled, true)
		confirm.props.onClick()
		await settle()
		assert.equal(f.calls.length, 0)
	}
})

test("pending deletion cannot duplicate requests or dismiss its confirmation", async () => {
	let finish
	const completion = new Promise(resolve => {
		finish = resolve
	})
	const f = fixture({ request: () => completion })
	f.render()
	f.button("Delete client", f.row("Client B")).props.onClick()
	f.render()
	f.change("delete-client-name", "Client B")
	const confirm = f.button("Delete client", f.dialog("Delete client workspace?"))
	confirm.props.onClick()
	confirm.props.onClick()
	f.render()
	const pendingDialog = f.dialog("Delete client workspace?")
	assert.ok(pendingDialog)
	assert.equal(f.calls.length, 1)
	assert.equal(f.button("Cancel", pendingDialog).props.disabled, true)
	assert.equal(f.button("Add client workspace").props.disabled, true)
	assert.equal(
		elements(pendingDialog, node => node.props.id === "delete-client-name")[0].props.disabled,
		true
	)
	pendingDialog.props.onOpenChange(false)
	f.render()
	assert.ok(f.dialog("Delete client workspace?"))
	assert.equal(f.reloads, 0)
	finish({ ok: true })
	await settle()
	f.render()
	assert.equal(f.calls.length, 1)
	assert.equal(f.reloads, 1)
	assert.equal(f.dialog("Delete client workspace?"), undefined)
})

test("failed deletion keeps the confirmation available for correction and retry", async () => {
	let attempts = 0
	const f = fixture({
		request: async () => {
			if (++attempts === 1) throw new Error("This workspace is now in use. Switch first.")
			return { ok: true }
		},
	})
	f.render()
	f.button("Delete client", f.row("Client B")).props.onClick()
	f.render()
	f.change("delete-client-name", "Client B")
	f.button("Delete client", f.dialog("Delete client workspace?")).props.onClick()
	await settle()
	f.render()
	const dialog = f.dialog("Delete client workspace?")
	assert.ok(dialog)
	assert.match(text(dialog), /This workspace is now in use\. Switch first\./)
	assert.equal(
		elements(dialog, node => node.props.id === "delete-client-name")[0].props.value,
		"Client B"
	)
	assert.equal(f.reloads, 0)
	assert.equal(f.calls.length, 1)
	f.button("Delete client", dialog).props.onClick()
	await settle()
	f.render()
	assert.equal(f.calls.length, 2)
	assert.equal(f.reloads, 1)
	assert.equal(f.dialog("Delete client workspace?"), undefined)
})
