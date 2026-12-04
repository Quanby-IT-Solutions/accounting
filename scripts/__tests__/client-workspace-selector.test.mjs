import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const React = require("react")
function load(path, modules = {}, globals = {}) {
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
			require: name => {
				assert.ok(Object.hasOwn(modules, name), name)
				return modules[name]
			},
			...globals,
		}
	)
	return module.exports
}
const policy = load("apps/web/features/client-workspaces/lib/client-workspace-selector.ts")
const home = {
	id: "home",
	name: "Example Accounting Firm",
	tradeName: "Example Firm",
	tin: "12345678900000",
	isHome: true,
	isArchived: false,
	canEnter: true,
	role: "administrator",
	onboardingFinished: true,
}
const client = (id, changes = {}) => ({
	id,
	name: `Registered Client ${id} Inc.`,
	tradeName: `Client ${id}`,
	tin: "98765432100000",
	isHome: false,
	isArchived: false,
	canEnter: true,
	role: "accountant",
	onboardingFinished: true,
	...changes,
})
function directory(mode = "firm_admin", clients = [client("a")], changes = {}) {
	return {
		homeCompanyId: "home",
		activeCompanyId: "home",
		canCreate: true,
		canSelectClients: true,
		canManage: mode === "firm_admin",
		firm: { id: "home", name: "Example Firm", enabled: true },
		selectorPolicy: { visible: true, mode, activeClientCount: clients.length },
		workspaces: [home, ...clients],
		staff: [],
		...changes,
	}
}

test("only verified firm admins with active clients or accountants with multiple assigned clients see the picker", () => {
	assert.equal(policy.clientWorkspaceSelector(directory("firm_admin", [])).visible, false)
	assert.equal(policy.clientWorkspaceSelector(directory()).visible, true)
	assert.equal(
		policy.clientWorkspaceSelector(directory("accountant", [client("a")])).visible,
		false
	)
	const accountant = policy.clientWorkspaceSelector(
		directory("accountant", [client("a"), client("b")])
	)
	assert.equal(accountant.visible, true)
	assert.equal(accountant.home, undefined)
	assert.equal(
		policy.clientWorkspaceSelector(directory("hidden", [client("a"), client("b")])).visible,
		false
	)
	assert.equal(
		policy.clientWorkspaceSelector(directory("firm_admin", [client("a")], { canManage: false }))
			.visible,
		true
	)
	assert.equal(
		policy.clientWorkspaceSelector(
			directory("firm_admin", [client("a")], { firm: { id: "home", enabled: false } })
		).visible,
		false
	)
	assert.equal(
		policy.clientWorkspaceSelector(
			directory("firm_admin", [client("a")], { firm: { id: "foreign", enabled: true } })
		).visible,
		false
	)
	assert.equal(policy.clientWorkspaceSelector(undefined).visible, false)
})

test("home, archived, unavailable and duplicate clients never inflate selector eligibility", () => {
	const clients = [
		client("a"),
		client("a"),
		client("archived", { isArchived: true }),
		client("unavailable", { canEnter: false }),
		{ ...home, isHome: false },
	]
	const result = policy.clientWorkspaceSelector(directory("accountant", clients))
	assert.equal(result.visible, false)
	assert.equal(result.clients.length, 1)
	const manager = policy.clientWorkspaceSelector(directory("firm_admin", clients))
	assert.equal(manager.visible, true)
	assert.equal(manager.home.id, "home")
	assert.equal(
		policy.clientWorkspaceSelector(
			directory("accountant", [client("a"), client("b")], {
				selectorPolicy: { visible: false, mode: "accountant", activeClientCount: 2 },
			})
		).visible,
		false
	)
	assert.equal(
		policy.clientWorkspaceSelector(
			directory("firm_admin", [client("a")], { selectorPolicy: undefined })
		).visible,
		false
	)
})

test("directory loading honors verified policy and treats missing or malformed policy as hidden", async () => {
	for (const selectorPolicy of [
		undefined,
		null,
		{ visible: true, mode: "owner", activeClientCount: 2 },
		{ visible: true, mode: "accountant", activeClientCount: -1 },
		{ visible: true, mode: "accountant", activeClientCount: "2" },
	]) {
		const api = load(
			"apps/web/features/client-workspaces/api/client-workspaces.ts",
			{ "@/core/lib/api-error": { getApiErrorMessage: (_payload, fallback) => fallback } },
			{
				fetch: async () =>
					Response.json(directory("firm_admin", [client("a")], { selectorPolicy })),
			}
		)
		const result = await api.loadClientWorkspaces()
		assert.equal(result.selectorPolicy.visible, false)
		assert.equal(result.selectorPolicy.mode, "hidden")
	}
	const api = load(
		"apps/web/features/client-workspaces/api/client-workspaces.ts",
		{ "@/core/lib/api-error": { getApiErrorMessage: (_payload, fallback) => fallback } },
		{ fetch: async () => Response.json(directory()) }
	)
	assert.equal((await api.loadClientWorkspaces()).selectorPolicy.mode, "firm_admin")
})

test("directory loading treats client creation as an explicit permission separate from management", async () => {
	for (const canCreate of [undefined, null, false, "true", true]) {
		const api = load(
			"apps/web/features/client-workspaces/api/client-workspaces.ts",
			{ "@/core/lib/api-error": { getApiErrorMessage: (_payload, fallback) => fallback } },
			{
				fetch: async () =>
					Response.json(directory("accountant", [client("a")], { canCreate, canManage: false })),
			}
		)
		const result = await api.loadClientWorkspaces()
		assert.equal(result.canCreate, canCreate === true)
		assert.equal(result.canManage, false)
	}
})

test("creation scope copy is accepted only from explicit server metadata and does not change permissions", async () => {
	for (const creationScope of ["firm", "standalone", undefined, null, true, "personal"]) {
		const api = load(
			"apps/web/features/client-workspaces/api/client-workspaces.ts",
			{ "@/core/lib/api-error": { getApiErrorMessage: (_payload, fallback) => fallback } },
			{
				fetch: async () =>
					Response.json(
						directory("accountant", [client("a")], { creationScope, canManage: false })
					),
			}
		)
		const result = await api.loadClientWorkspaces()
		assert.equal(
			result.creationScope,
			["firm", "standalone"].includes(creationScope) ? creationScope : undefined
		)
		assert.equal(result.canManage, false)
		assert.equal(result.workspaces.length, 2)
	}
})

function elements(tree, predicate) {
	const found = []
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk)
		if (!React.isValidElement(node)) return
		if (predicate(node)) found.push(node)
		walk(node.props.children)
	}
	walk(tree)
	return found
}
function text(node) {
	return Array.isArray(node)
		? node.map(text).join("")
		: React.isValidElement(node)
			? text(node.props.children)
			: typeof node === "string" || typeof node === "number"
				? String(node)
				: ""
}
function picker(contextChanges = {}) {
	const slots = []
	let cursor = 0,
		tree
	const switches = []
	let reloads = 0
	const context = {
		directory: directory(),
		identity: { userId: "sample-user", sessionId: "sample-session", companyId: "home" },
		isLoading: false,
		error: null,
		isSwitching: false,
		isStale: false,
		reload: async () => reloads++,
		switchTo: async workspace => switches.push(workspace.id),
		...contextChanges,
	}
	const ui = names => Object.fromEntries(names.map(name => [name, name]))
	const modules = {
		"react": {
			createContext: () => ({}),
			useContext: () => context,
			useState(initial) {
				const index = cursor++
				if (!(index in slots)) slots[index] = initial
				return [
					slots[index],
					value => {
						slots[index] = typeof value === "function" ? value(slots[index]) : value
					},
				]
			},
		},
		"react/jsx-runtime": require("react/jsx-runtime"),
		"next/link": { __esModule: true, default: "Link" },
		"@tanstack/react-query": {},
		"@hugeicons/core-free-icons": {
			UnfoldMoreIcon: "Unfold",
			ArrowRight01Icon: "Right",
			Building03Icon: "Building",
		},
		"@hugeicons/react": { HugeiconsIcon: "Icon" },
		"@/core/components/ui/button": ui(["Button"]),
		"@/core/components/ui/alert-dialog": ui([
			"AlertDialog",
			"AlertDialogAction",
			"AlertDialogCancel",
			"AlertDialogContent",
			"AlertDialogDescription",
			"AlertDialogFooter",
			"AlertDialogHeader",
			"AlertDialogTitle",
		]),
		"@/core/components/ui/command": ui([
			"Command",
			"CommandEmpty",
			"CommandGroup",
			"CommandInput",
			"CommandItem",
			"CommandList",
		]),
		"@/core/components/ui/dialog": ui([
			"Dialog",
			"DialogContent",
			"DialogHeader",
			"DialogDescription",
			"DialogTitle",
			"DialogTrigger",
		]),
		"../api/client-workspaces": {},
		"../lib/client-workspace-selector": policy,
		"../lib/workspace-session": {},
	}
	const component = load(
		"apps/web/features/client-workspaces/components/client-workspaces-provider.tsx",
		modules
	)
	return {
		context,
		switches,
		render(props = {}) {
			cursor = 0
			tree = component.ClientWorkspaceSwitcher(props)
			return tree
		},
		find(type) {
			return elements(tree, node => node.type === type)
		},
		get reloads() {
			return reloads
		},
	}
}

test("a missing directory or unavailable current company never renders workspace controls", () => {
	const invalid = [
		{ directory: undefined },
		{ directory: directory("hidden", [client("a")]), companyId: "missing-company" },
		{ directory: directory("hidden", [], { workspaces: [{ ...home, canEnter: false }] }) },
		{ directory: directory("hidden", [], { workspaces: [{ ...home, isArchived: true }] }) },
		{ directory: directory("accountant", [client("a", { canEnter: false })]), companyId: "a" },
		{ directory: directory("accountant", [client("a", { isArchived: true })]), companyId: "a" },
	]
	for (const { directory: data, companyId = "home" } of invalid) {
		const app = picker({
			directory: data,
			identity: { userId: "sample-user", sessionId: "sample-session", companyId },
			isLoading: true,
			error: "List unavailable",
		})
		assert.equal(app.render(), null)
		assert.equal(app.switches.length, 0)
	}
})

test("hidden and single-workspace contexts expose only the valid current company without enabling the client picker", () => {
	const ordinary = {
		...home,
		id: "ordinary-company",
		name: "Ordinary Company Inc.",
		tradeName: "Ordinary Company",
	}
	const cases = [
		{
			data: directory("hidden", [], {
				homeCompanyId: ordinary.id,
				activeCompanyId: ordinary.id,
				firm: null,
				workspaces: [ordinary],
			}),
			active: ordinary,
		},
		{ data: directory("hidden", [client("a"), client("b")]), active: home },
		{ data: directory("accountant", [client("a")]), active: client("a") },
		{ data: directory("firm_admin", []), active: home },
		{
			data: directory("firm_admin", [client("a"), client("b")], { selectorPolicy: undefined }),
			active: client("a"),
		},
		{
			data: directory("firm_admin", [client("a"), client("b")], {
				selectorPolicy: { visible: false, mode: "firm_admin", activeClientCount: 2 },
			}),
			active: client("a"),
		},
		{
			data: directory("firm_admin", [client("a"), client("b")], {
				firm: { id: "foreign-firm", enabled: true },
			}),
			active: client("a"),
		},
	]
	for (const { data, active } of cases) {
		assert.equal(policy.clientWorkspaceSelector(data).visible, false)
		const app = picker({
			directory: data,
			identity: { userId: "sample-user", sessionId: "sample-session", companyId: active.id },
		})
		app.render({ compact: true })
		const trigger = app.find("DialogTrigger")[0].props.render
		assert.equal(
			trigger.props["aria-label"],
			`Open company workspace, current ${active.tradeName || active.name}`
		)
		assert.equal(app.find("Dialog")[0].props.open, false)
		assert.equal(app.switches.length, 0)
		app.find("Dialog")[0].props.onOpenChange(true)
		app.render({ compact: true })
		assert.equal(app.find("Dialog")[0].props.open, true)
		assert.equal(text(app.find("DialogTitle")[0]), "Company workspace")
		assert.equal(app.find("CommandInput").length, 0)
		assert.equal(app.find("Command")[0].props.shouldFilter, false)
		const choices = app.find("CommandItem")
		assert.equal(choices.length, 1)
		assert.ok(choices[0].props.value.startsWith(`${active.id} `))
		assert.equal(choices[0].props["aria-current"], "true")
		assert.equal(choices[0].props["data-checked"], true)
		assert.match(text(choices[0]), /Current/)
		const content = app.find("DialogContent")[0]
		assert.match(text(content), new RegExp(active.tradeName || active.name))
		const footer = elements(
			content,
			node => node.type === "Link" && node.props.href === "/accounting/client-workspaces"
		)[0]
		assert.equal(text(footer), data.canManage ? "Manage clients" : "View workspaces")
		for (const other of data.workspaces.filter(workspace => workspace.id !== active.id))
			assert.ok(!text(content).includes(other.name))
		choices[0].props.onSelect()
		app.render({ compact: true })
		assert.equal(app.find("Dialog")[0].props.open, false)
		assert.equal(app.switches.length, 0)
	}
})

test("workspace dialog opens explicitly with the current name and selecting the current workspace resets search without switching", () => {
	const app = picker({
		identity: { userId: "sample-user", sessionId: "sample-session", companyId: "a" },
	})
	app.render({ compact: true })
	const trigger = app.find("DialogTrigger")[0].props.render
	assert.notEqual(trigger.props.role, "combobox")
	assert.match(trigger.props["aria-label"], /Switch workspace, current Client a/)
	assert.equal(app.find("Dialog")[0].props.open, false)
	assert.equal(app.switches.length, 0)
	app.find("Dialog")[0].props.onOpenChange(true)
	app.render({ compact: true })
	assert.equal(app.find("Dialog")[0].props.open, true)
	assert.equal(text(app.find("DialogTitle")[0]), "Switch workspace")
	assert.ok(text(app.find("DialogDescription")[0]).length > 0)
	const content = app.find("DialogContent")[0]
	const input = elements(content, node => node.type === "CommandInput")[0]
	assert.equal(input.props["aria-label"], "Search client workspaces")
	input.props.onValueChange("registered client")
	app.render({ compact: true })
	assert.equal(app.find("CommandInput")[0].props.value, "registered client")
	const selected = app.find("CommandItem").find(item => item.props["data-checked"])
	assert.equal(selected.props["aria-current"], "true")
	assert.match(text(selected), /Current/)
	assert.match(selected.props.value, /Registered Client a Inc.*98765432100000/)
	selected.props.onSelect()
	app.render({ compact: true })
	assert.equal(app.switches.length, 0)
	assert.equal(app.find("Dialog")[0].props.open, false)
	assert.equal(app.find("CommandInput")[0].props.value, "")
})

test("verified firm administration keeps every authorized managed client visible despite active-client staff roles", () => {
	const data = directory(
		"firm_admin",
		[
			client("a", { role: "viewer" }),
			client("b", { role: null, canManage: false, invoiceCount: 31 }),
			client("c", { role: "accountant" }),
		],
		{ activeCompanyId: "a", staff: [], canManage: false, portfolioInvoiceCount: 253 }
	)
	const app = picker({
		directory: data,
		identity: { userId: "company-superadmin", sessionId: "session", companyId: "a" },
	})
	app.render()
	assert.match(app.find("DialogTrigger")[0].props.render.props["aria-label"], /Switch workspace/)
	app.find("Dialog")[0].props.onOpenChange(true)
	app.render()
	assert.deepEqual(
		app.find("CommandItem").map(option => option.props.value.split(" ")[0]),
		["home", "a", "b", "c"]
	)
	assert.match(text(app.find("DialogDescription")[0]), /managed by your company/)
	assert.match(text(app.find("DialogDescription")[0]), /253 invoices across your portfolio/)
	assert.match(text(app.find("DialogContent")[0]), /31 invoices/)
	assert.match(text(app.find("DialogContent")[0]), /View assigned clients/)
	app
		.find("CommandItem")
		.find(option => option.props.value.startsWith("b "))
		.props.onSelect()
	assert.deepEqual(app.switches, ["b"])
})

test("verified business-company scope exposes proven client access with company wording", () => {
	const origin = client("legacy", { role: "administrator", canManage: false })
	const data = directory("firm_admin", [origin], {
		firm: { id: "home", name: "Sample Trading Company", enabled: true },
		workspaces: [{ ...home, name: "Sample Trading Company", tradeName: null }, origin],
	})
	const app = picker({ directory: data })
	app.render()
	app.find("Dialog")[0].props.onOpenChange(true)
	app.render()
	assert.match(text(app.find("DialogDescription")[0]), /1 active client managed by your company/)
	assert.ok(app.find("CommandGroup").some(group => group.props.heading === "Your company"))
	assert.doesNotMatch(text(app.find("DialogContent")[0]), /Your firm|Firm workspace/)
	const option = app.find("CommandItem").find(item => item.props.value.startsWith("legacy "))
	assert.ok(option)
	option.props.onSelect()
	assert.deepEqual(app.switches, ["legacy"])
})

test("cancelled or failed workspace switches retain search and feedback inside the open dialog", async () => {
	for (const outcome of ["cancelled", "failed"]) {
		const app = picker({
			identity: { userId: "sample-user", sessionId: "sample-session", companyId: "a" },
		})
		app.context.switchTo = async workspace => {
			app.switches.push(workspace.id)
			if (outcome === "failed")
				app.context.error = "Switch failed. Your current client is unchanged."
		}
		app.render()
		app.find("Dialog")[0].props.onOpenChange(true)
		app.find("CommandInput")[0].props.onValueChange("firm")
		app.render()
		await app
			.find("CommandItem")
			.find(item => item.props.value.startsWith("home "))
			.props.onSelect()
		app.render()
		assert.deepEqual(app.switches, ["home"])
		assert.equal(app.context.identity.companyId, "a")
		assert.equal(app.find("Dialog")[0].props.open, true)
		assert.equal(app.find("CommandInput")[0].props.value, "firm")
		const content = app.find("DialogContent")[0]
		if (outcome === "failed") {
			assert.match(text(content), /Switch failed.*current client is unchanged/)
			assert.ok(elements(content, node => node.props.role === "alert").length > 0)
		} else assert.doesNotMatch(text(content), /Switch failed/)
		app.find("Dialog")[0].props.onOpenChange(false)
		app.render()
		assert.equal(app.find("CommandInput")[0].props.value, "")
		app.find("Dialog")[0].props.onOpenChange(true)
		app.render()
		assert.equal(app.find("CommandInput")[0].props.value, "")
		assert.deepEqual(app.switches, ["home"])
	}
})

test("switching or stale sessions hide the modal portal and disable options while preserving open intent and search", () => {
	for (const blockedBy of ["isSwitching", "isStale"]) {
		const app = picker()
		app.render()
		app.find("Dialog")[0].props.onOpenChange(true)
		app.find("CommandInput")[0].props.onValueChange("retained client search")
		app.context[blockedBy] = true
		app.render()
		assert.equal(app.find("Dialog")[0].props.open, false)
		assert.equal(app.find("DialogTrigger")[0].props.render.props.disabled, true)
		assert.ok(app.find("CommandItem").length > 0)
		assert.ok(app.find("CommandItem").every(item => item.props.disabled === true))
		app.find("Dialog")[0].props.onOpenChange(false)
		app.render()
		assert.equal(app.find("CommandInput")[0].props.value, "retained client search")
		assert.equal(app.switches.length, 0)
		app.context[blockedBy] = false
		app.render()
		assert.equal(app.find("Dialog")[0].props.open, true)
		assert.equal(app.find("DialogTrigger")[0].props.render.props.disabled, false)
		assert.ok(app.find("CommandItem").every(item => item.props.disabled === false))
		assert.equal(app.find("CommandInput")[0].props.value, "retained client search")
		assert.equal(app.switches.length, 0)
	}
})

test("accountants only get client options and directory errors offer retry within the dialog", async () => {
	const app = picker({
		directory: directory("accountant", [client("a"), client("b")]),
		error: "Unable to refresh clients",
		isLoading: true,
	})
	const tree = app.render({ compact: true })
	assert.match(tree.props.className, /w-full/)
	assert.equal(app.switches.length, 0)
	app.find("Dialog")[0].props.onOpenChange(true)
	app.render({ compact: true })
	const content = app.find("DialogContent")[0]
	assert.equal(elements(content, node => node.type === "CommandItem").length, 2)
	assert.equal(
		app.find("CommandItem").some(item => item.props.value.startsWith("home ")),
		false
	)
	assert.match(text(content), /Updating client list/)
	assert.match(text(content), /Unable to refresh clients/)
	assert.match(text(content), /View assigned clients/)
	const retry = app.find("Button").find(item => text(item) === "Retry client list")
	assert.equal(retry.props.disabled, true)
	app.context.isLoading = false
	app.render({ compact: true })
	await app
		.find("Button")
		.find(item => text(item) === "Retry client list")
		.props.onClick()
	assert.equal(app.reloads, 1)
	assert.equal(app.switches.length, 0)
})
