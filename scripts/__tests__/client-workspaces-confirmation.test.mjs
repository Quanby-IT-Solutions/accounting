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
const jsx = require("react/jsx-runtime")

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
			Error,
			Promise,
			require: name => {
				assert.ok(Object.hasOwn(modules, name), `Missing test module: ${name}`)
				return modules[name]
			},
			...globals,
		}
	)
	return module.exports
}
const returnPath = load("apps/web/core/lib/return-path.ts")
const { switchClientWorkspace } = load(
	"apps/web/features/client-workspaces/lib/workspace-session.ts",
	{ "@/core/lib/return-path": returnPath }
)
const identity = { userId: "test-user", sessionId: "test-session", companyId: "company-a" }
const workspace = (id, changes = {}) => ({
	id,
	name: `Registered ${id}`,
	tradeName: `Client ${id}`,
	canEnter: true,
	isArchived: false,
	...changes,
})
function nodes(tree, predicate = () => true) {
	const result = []
	function visit(node) {
		if (Array.isArray(node)) return node.forEach(visit)
		if (!React.isValidElement(node)) return
		if (predicate(node)) result.push(node)
		visit(node.props.children)
	}
	visit(tree)
	return result
}
function visibleNodes(tree, predicate) {
	const result = []
	function visit(node) {
		if (Array.isArray(node)) return node.forEach(visit)
		if (!React.isValidElement(node)) return
		// Closed primitive roots do not mount their portal content in the DOM.
		if (["Dialog", "AlertDialog"].includes(node.type) && !node.props.open) return
		if (predicate(node)) result.push(node)
		visit(node.props.children)
	}
	visit(tree)
	return result
}
function text(node) {
	if (Array.isArray(node)) return node.map(text).join("")
	if (React.isValidElement(node)) return text(node.props.children)
	return typeof node === "string" || typeof node === "number" ? String(node) : ""
}
async function flush() {
	for (let index = 0; index < 10; index++) await Promise.resolve()
}

function provider() {
	const slots = []
	const effects = []
	let cursor = 0,
		dirty = false,
		tree,
		stale,
		disposed = false
	const actions = []
	const requests = []
	const ui = names => Object.fromEntries(names.map(name => [name, name]))
	const offline = {
		getState: async () => ({
			syncing: false,
			context: { userId: identity.userId, companyId: identity.companyId },
		}),
		suspend: async () => actions.push("suspend"),
		activate: async context => actions.push(["activate", context.companyId]),
	}
	const window = {
		qacctgOffline: offline,
		confirm: () => {
			throw new Error("Native window.confirm must not be used")
		},
		location: { assign: path => actions.push(["navigate", path]) },
	}
	const useEffect = (callback, dependencies) => {
		const index = cursor++
		const previous = slots[index]
		if (
			previous &&
			dependencies?.length === previous.dependencies?.length &&
			dependencies.every((value, position) => Object.is(value, previous.dependencies[position]))
		)
			return
		previous?.cleanup?.()
		const effect = { dependencies, cleanup: undefined }
		slots[index] = effect
		effects.push(() => {
			effect.cleanup = callback()
		})
	}
	const hooks = {
		createContext: () => ({ Provider: "WorkspaceContext" }),
		useContext: () => {
			throw new Error("The provider test should not render context consumers")
		},
		useState(initial) {
			const index = cursor++
			if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial
			return [
				slots[index],
				value => {
					const next = typeof value === "function" ? value(slots[index]) : value
					if (!Object.is(next, slots[index])) {
						slots[index] = next
						dirty = true
					}
				},
			]
		},
		useRef(initial) {
			const index = cursor++
			if (!(index in slots)) slots[index] = { current: initial }
			return slots[index]
		},
		useCallback: callback => callback,
		useEffect,
		useLayoutEffect: useEffect,
	}
	const component = load(
		"apps/web/features/client-workspaces/components/client-workspaces-provider.tsx",
		{
			"react": hooks,
			"react/jsx-runtime": jsx,
			"next/link": { __esModule: true, default: "Link" },
			"@hugeicons/core-free-icons": ui(["ArrowRight01Icon", "Building03Icon", "UnfoldMoreIcon"]),
			"@hugeicons/react": { HugeiconsIcon: "Icon" },
			"@tanstack/react-query": {
				useQuery: () => ({
					data: { workspaces: [] },
					isPending: false,
					isError: false,
					refetch: async () => {},
				}),
			},
			"@/core/components/ui/button": ui(["Button"]),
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
				"DialogDescription",
				"DialogFooter",
				"DialogHeader",
				"DialogTitle",
				"DialogTrigger",
			]),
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
			"../api/client-workspaces": {
				loadClientWorkspaces: async () => ({ workspaces: [] }),
				clientWorkspaceRequest: async (path, options) => {
					actions.push(["request", path, options.body.companyId])
					return new Promise((resolve, reject) =>
						requests.push({ companyId: options.body.companyId, resolve, reject })
					)
				},
			},
			"../lib/client-workspace-selector": {},
			"../lib/workspace-session": {
				switchClientWorkspace,
				installWorkspaceSessionGuard: (_window, bound, onStale) => {
					assert.deepEqual({ ...bound }, identity)
					stale = onStale
					return {
						stop: () => actions.push("stop"),
						broadcast: companyId => actions.push(["broadcast", companyId]),
						pause: () => {
							actions.push("pause")
							onStale()
						},
					}
				},
			},
		},
		{ window, navigator: { onLine: true } }
	)
	const app = {
		actions,
		requests,
		offline,
		setOffline(runtime) {
			window.qacctgOffline = runtime
		},
		render() {
			assert.equal(disposed, false)
			for (let pass = 0; pass < 10; pass++) {
				dirty = false
				cursor = 0
				tree = component.ClientWorkspacesProvider({
					identity,
					children: jsx.jsx("DirectoryContent", {}),
				})
				while (effects.length) effects.shift()()
				if (!dirty) return tree
			}
			throw new Error("Provider render did not settle")
		},
		find(type) {
			return nodes(tree, node => node.type === type)
		},
		get context() {
			return app.find("WorkspaceContext")[0].props.value
		},
		get tree() {
			return tree
		},
		stale() {
			stale()
		},
		confirm() {
			const button = app.find("AlertDialogAction")[0]
			assert.ok(button, "App confirmation must expose an explicit action")
			button.props.onClick({ preventDefault() {} })
		},
		cancel() {
			app.find("AlertDialogCancel")[0]?.props.onClick?.({ preventDefault() {} })
			app.find("AlertDialog")[0].props.onOpenChange(false)
		},
		unmount() {
			disposed = true
			for (const slot of slots) slot?.cleanup?.()
		},
	}
	app.render()
	return app
}

test("workspace switch asks in the app, waits without suspending drafts, and cancels without changing context", async () => {
	const app = provider()
	const pending = app.context.switchTo(workspace("company-b"))
	app.render()
	assert.equal(app.context.isSwitching, true)
	assert.equal(app.find("AlertDialog")[0].props.open, true)
	assert.match(text(app.find("AlertDialogDescription")[0]), /unsaved|save changes/i)
	assert.match(text(app.tree), /Client company-b/)
	assert.deepEqual(app.actions, [])
	assert.equal(
		visibleNodes(app.tree, node => node.props["data-slot"] === "workspace-switch-spinner").length,
		0
	)
	app.cancel()
	await pending
	app.render()
	assert.equal(app.context.isSwitching, false)
	assert.equal(app.context.identity.companyId, "company-a")
	assert.equal(app.context.error, null)
	assert.deepEqual(app.actions, [])
	app.unmount()
})

test("only explicit confirmation starts one switch and shows a spinner until full navigation", async () => {
	const app = provider()
	const start = app.context.switchTo
	const pending = start(workspace("company-b"))
	const duplicate = start(workspace("company-c"))
	app.render()
	assert.equal(app.find("AlertDialog").filter(node => node.props.open).length, 1)
	assert.equal(app.requests.length, 0)
	app.confirm()
	app.confirm() // A second click before React renders must not settle or start another switch.
	await flush()
	app.render()
	assert.equal(app.requests.length, 1)
	assert.equal(app.requests[0].companyId, "company-b")
	assert.equal(app.context.isSwitching, true)
	assert.equal(
		app.find("AlertDialog").some(node => node.props.open),
		false
	)
	assert.ok(
		visibleNodes(app.tree, node => node.props["data-slot"] === "workspace-switch-spinner").length
	)
	assert.ok(
		visibleNodes(
			app.tree,
			node => node.props.role === "status" && node.props["aria-live"] === "polite"
		).length
	)
	assert.equal(
		app.find("Button").some(button => /reload/i.test(text(button))),
		false
	)
	await app.context.switchTo(workspace("company-c"))
	assert.equal(app.requests.length, 1)
	app.requests[0].resolve({ companyId: "company-b", redirectTo: "/accounting/company-profile" })
	await Promise.all([pending, duplicate])
	app.render() // Simulated navigation does not unload the provider, so loading must remain active.
	assert.equal(app.context.isSwitching, true)
	assert.equal(app.context.isStale, false)
	assert.ok(
		visibleNodes(app.tree, node => node.props["data-slot"] === "workspace-switch-spinner").length
	)
	assert.equal(
		visibleNodes(
			app.tree,
			node => node.type === "Button" && /Reload client workspaces/.test(text(node))
		).length,
		0
	)
	assert.deepEqual(app.actions, [
		"suspend",
		["request", "/switch", "company-b"],
		["broadcast", "company-b"],
		"pause",
		["navigate", "/accounting/company-profile"],
	])
	app.unmount()
})

test("an offline runtime that starts syncing during confirmation blocks the provider switch", async () => {
	const app = provider()
	app.setOffline(undefined)
	const pending = app.context.switchTo(workspace("company-b"))
	app.render()
	const forbidden = async () => {
		throw new Error("Syncing drafts must not be suspended or reactivated")
	}
	app.setOffline({
		getState: async () => ({ syncing: true }),
		suspend: forbidden,
		activate: forbidden,
	})
	app.confirm()
	await pending
	app.render()
	assert.equal(app.requests.length, 0)
	assert.deepEqual(app.actions, [])
	assert.equal(app.context.isSwitching, false)
	assert.match(app.context.error, /finish syncing/)
	app.unmount()
})

test(
	"dismissal and stale-session recovery settle pending confirmation without posting",
	{ timeout: 2000 },
	async () => {
		for (const reason of ["escape", "stale", "unmount"]) {
			const app = provider()
			const pending = app.context.switchTo(workspace("company-b"))
			app.render()
			if (reason === "escape") app.find("AlertDialog")[0].props.onOpenChange(false)
			else if (reason === "stale") {
				app.stale()
				app.render()
			} else app.unmount()
			await pending
			assert.equal(app.requests.length, 0)
			assert.equal(app.actions.includes("suspend"), false)
			if (reason !== "unmount") {
				app.render()
				if (reason === "stale") {
					assert.equal(app.context.isStale, true)
					assert.equal(
						app.find("AlertDialog").some(node => node.props.open),
						false
					)
					assert.ok(
						app.find("Button").some(button => /Reload client workspaces/.test(text(button)))
					)
					await app.context.switchTo(workspace("company-c"))
					app.render()
					assert.equal(
						app.find("AlertDialog").some(node => node.props.open),
						false
					)
				} else assert.equal(app.context.isSwitching, false)
				app.unmount()
			}
		}
	}
)

test("a failed confirmed request restores the original offline context and exposes feedback", async () => {
	const app = provider()
	const pending = app.context.switchTo(workspace("company-b"))
	app.render()
	app.confirm()
	await flush()
	assert.equal(app.requests.length, 1)
	app.requests[0].reject(new Error("Client membership was revoked"))
	await pending
	app.render()
	assert.equal(app.context.isSwitching, false)
	assert.equal(app.context.identity.companyId, "company-a")
	assert.match(app.context.error, /membership was revoked/)
	assert.deepEqual(app.actions, [
		"suspend",
		["request", "/switch", "company-b"],
		["activate", "company-a"],
	])
	assert.equal(
		visibleNodes(app.tree, node => node.props["data-slot"] === "workspace-switch-spinner").length,
		0
	)
	app.unmount()
})
