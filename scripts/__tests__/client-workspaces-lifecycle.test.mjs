import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const webRequire = createRequire(resolve(root, "apps/web/package.json"))
const ts = webRequire("typescript")
const { unstable_rethrow } = webRequire("next/navigation")
const { DynamicServerError } = webRequire("next/dist/client/components/hooks-server-context")
function load(path, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			URL,
			Headers,
			Request,
			Response,
			AbortSignal,
			Error,
			require: name => {
				if (name === "@repo/contracts/offline-invoice") return webRequire(name)
				if (name === "@/core/lib/return-path") return load("apps/web/core/lib/return-path.ts")
				throw new Error(`Unexpected workspace lifecycle import: ${name}`)
			},
			...globals,
		}
	)
	return module.exports
}
class Channel {
	static instances = new Set()
	constructor(name) {
		this.name = name
		Channel.instances.add(this)
	}
	postMessage(data) {
		for (const other of Channel.instances)
			if (other !== this && other.name === this.name) other.onmessage?.({ data })
	}
	close() {
		Channel.instances.delete(this)
	}
}
const session = load("apps/web/features/client-workspaces/lib/workspace-session.ts", {
	BroadcastChannel: Channel,
})
const identity = { userId: "user-a", sessionId: "session-a", companyId: "company-a" }
function host(response = () => Response.json({ ok: true })) {
	const calls = []
	const events = new Map()
	const saved = new Map()
	const window = {
		location: new URL("https://accounting.example/dashboard"),
		fetch: async (input, options) => {
			calls.push({ input, options })
			return response(input, options)
		},
		addEventListener: (name, callback) => events.set(name, callback),
		removeEventListener: name => events.delete(name),
		localStorage: { setItem: (key, value) => saved.set(key, value) },
	}
	return { window, calls, events, saved }
}

test("all workspace fetch paths bind the rendered user/company while preserving request data", async () => {
	const h = host()
	const guard = session.installWorkspaceSessionGuard(h.window, identity, () => {})
	const controller = new AbortController()
	for (const path of [
		"/api/v1/invoices",
		"/api/setup/save-step",
		"/api/accounting/financial-statements/runs/1",
		"/api/ocr/source-document",
		"/api/proxy/v1/reports",
		"/accounting/sales-invoice?_rsc=render",
	]) {
		await h.window.fetch(path, {
			method: "POST",
			headers: { "Content-Type": "application/json", "x-workspace-company-id": "spoofed" },
			body: "draft",
			signal: controller.signal,
		})
		const { options } = h.calls.at(-1)
		assert.equal(options.headers.get("x-workspace-user-id"), "user-a")
		assert.equal(options.headers.get("x-workspace-company-id"), "company-a")
		assert.equal(options.headers.get("Content-Type"), "application/json")
		assert.equal(options.body, "draft")
		assert.equal(options.signal, controller.signal)
	}
	guard.stop()
})

test("Request input headers survive binding and external/auth/public assets remain untouched", async () => {
	const h = host()
	const guard = session.installWorkspaceSessionGuard(h.window, identity, () => {})
	const request = new Request("https://accounting.example/api/v1/customers", {
		headers: { Accept: "application/json" },
	})
	await h.window.fetch(request)
	assert.equal(h.calls[0].options.headers.get("Accept"), "application/json")
	for (const path of [
		"https://elsewhere.example/api/v1/read",
		"/api/v1/auth/get-session",
		"/api/bir-forms/2551q/template",
		"/QAS.jpeg",
	]) {
		await h.window.fetch(path)
		assert.equal(h.calls.at(-1).options, undefined)
	}
	guard.stop()
})

test("unavailable-company recovery omits partial binding headers and can reach the chooser", async () => {
	const h = host()
	const guard = session.installWorkspaceSessionGuard(
		h.window,
		{ ...identity, companyId: null },
		() => {}
	)
	await h.window.fetch("/api/v1/client-workspaces")
	assert.equal(h.calls[0].options.headers.has("x-workspace-company-id"), false)
	assert.equal(h.calls[0].options.headers.has("x-workspace-user-id"), false)
	guard.stop()
})

test("same-session switches freeze other tabs, while other sessions/users continue independently", async () => {
	const tabs = [host(), host(), host(), host()]
	const stale = [0, 0, 0, 0]
	const identities = [
		identity,
		identity,
		{ ...identity, sessionId: "other-session" },
		{ ...identity, userId: "other-user" },
	]
	const guards = tabs.map((h, index) =>
		session.installWorkspaceSessionGuard(h.window, identities[index], () => stale[index]++)
	)
	guards[0].broadcast("company-b")
	assert.deepEqual(stale, [0, 1, 0, 0])
	await assert.rejects(
		tabs[1].window.fetch("/api/v1/invoices", { method: "POST" }),
		/Reload before continuing/
	)
	assert.equal(tabs[1].calls.length, 0)
	await tabs[2].window.fetch("/api/v1/invoices")
	await tabs[1].window.fetch("/api/v1/auth/sign-out", { method: "POST" })
	assert.equal(tabs[1].calls.length, 1, "sign out remains available on a frozen tab")
	guards.forEach(guard => guard.stop())
})

test("storage fallback ignores malformed or other-session events and freezes matching sessions", async () => {
	const h = host()
	let stale = 0
	const guard = session.installWorkspaceSessionGuard(h.window, identity, () => stale++)
	const receive = h.events.get("storage")
	for (const value of [
		"not-json",
		JSON.stringify({ ...identity, type: "client-workspace-switched" }),
		JSON.stringify({
			...identity,
			companyId: "company-b",
			sessionId: "different",
			type: "client-workspace-switched",
		}),
	])
		receive({ key: "qacctg:client-workspace-switch", newValue: value })
	assert.equal(stale, 0)
	receive({
		key: "qacctg:client-workspace-switch",
		newValue: JSON.stringify({
			...identity,
			companyId: "company-b",
			type: "client-workspace-switched",
		}),
	})
	assert.equal(stale, 1)
	guard.stop()
	assert.equal(h.events.size, 0)
})

test("server-detected stale context freezes once without treating normal authorization failures as a switch", async () => {
	for (const [message, expected] of [
		["Workspace changed. Reload before continuing.", 1],
		["You cannot manage this client.", 0],
	]) {
		const h = host(() => Response.json({ message }, { status: 403 }))
		let stale = 0
		const guard = session.installWorkspaceSessionGuard(h.window, identity, () => stale++)
		const response = await h.window.fetch("/api/v1/client-workspaces")
		assert.equal((await response.json()).message, message, "the caller can still read the response")
		assert.equal(stale, expected)
		guard.stop()
	}
})

test("unmount disables a guard retained beneath another fetch wrapper", async () => {
	const h = host()
	const original = h.window.fetch
	const guard = session.installWorkspaceSessionGuard(h.window, identity, () => {})
	const bound = h.window.fetch
	h.window.fetch = (input, init) => bound(input, init)
	guard.stop()
	await h.window.fetch("/api/v1/invoices")
	assert.equal(h.calls[0].options, undefined)
	const clean = host()
	const cleanOriginal = clean.window.fetch
	const next = session.installWorkspaceSessionGuard(clean.window, identity, () => {})
	next.stop()
	assert.equal(clean.window.fetch, cleanOriginal)
	assert.notEqual(h.window.fetch, original)
})

function switching(overrides = {}) {
	const actions = []
	const context = { userId: "user-a", companyId: "company-a" }
	const dependencies = {
		currentCompanyId: "company-a",
		online: () => true,
		confirm: () => {
			actions.push("confirm")
			return true
		},
		offline: {
			getState: async () => ({ syncing: false, context }),
			suspend: async () => actions.push("suspend"),
			activate: async value => actions.push(["activate", value.companyId]),
		},
		request: async companyId => {
			actions.push(["request", companyId])
			return { companyId, redirectTo: "/accounting/company-profile" }
		},
		broadcast: companyId => actions.push(["broadcast", companyId]),
		pause: () => actions.push("pause"),
		navigate: path => actions.push(["navigate", path]),
		...overrides,
	}
	return {
		actions,
		dependencies,
		run: (companyId = "company-b") =>
			session.switchClientWorkspace(companyId, "Client B", dependencies),
	}
}

test("switch preserves offline data, broadcasts after confirmation and fully navigates only after success", async () => {
	const f = switching()
	assert.equal(await f.run(), true)
	assert.deepEqual(f.actions, [
		"confirm",
		"suspend",
		["request", "company-b"],
		["broadcast", "company-b"],
		"pause",
		["navigate", "/accounting/company-profile"],
	])
	assert.equal(
		f.actions.some(action => action === "clear"),
		false
	)
})

test("cancelled, redundant and offline switches never change server context", async () => {
	const cancelled = switching({ confirm: () => false })
	assert.equal(await cancelled.run(), false)
	assert.deepEqual(cancelled.actions, [])
	const redundant = switching()
	assert.equal(await redundant.run("company-a"), false)
	assert.deepEqual(redundant.actions, [])
	const offline = switching({ online: () => false })
	await assert.rejects(offline.run(), /Connect to the internet/)
	assert.deepEqual(offline.actions, [])
})

test("asynchronous app confirmation performs no offline or server work before an explicit decision", async () => {
	for (const approved of [false, true]) {
		let decide
		const confirmation = new Promise(resolve => {
			decide = resolve
		})
		const f = switching({ confirm: () => confirmation })
		const result = f.run()
		await Promise.resolve()
		assert.deepEqual(
			f.actions,
			[],
			"confirmation must finish before suspending drafts or posting a switch"
		)
		decide(approved)
		assert.equal(await result, approved)
		assert.deepEqual(
			f.actions,
			approved
				? [
						"suspend",
						["request", "company-b"],
						["broadcast", "company-b"],
						"pause",
						["navigate", "/accounting/company-profile"],
					]
				: []
		)
	}
})

test("an asynchronous confirmation failure propagates without touching saved drafts or company context", async () => {
	const failure = new Error("Confirmation is unavailable")
	const f = switching({
		confirm: async () => {
			throw failure
		},
	})
	await assert.rejects(f.run(), error => error === failure)
	assert.deepEqual(f.actions, [])
})

test("offline runtime is resolved after approval so a newly started sync cannot be bypassed", async () => {
	let runtime,
		decide,
		reads = 0
	const confirmation = new Promise(resolve => {
		decide = resolve
	})
	const f = switching({
		confirm: () => confirmation,
		offline: () => {
			reads++
			return runtime
		},
	})
	const pending = f.run()
	await Promise.resolve()
	assert.equal(reads, 0)
	runtime = {
		getState: async () => ({ syncing: true }),
		suspend: async () => {
			throw new Error("Must not suspend syncing runtime")
		},
	}
	decide(true)
	await assert.rejects(pending, /finish syncing/)
	assert.equal(reads, 1)
	assert.deepEqual(f.actions, [])
})

test("going offline while app confirmation is open prevents suspension and posting", async () => {
	let online = true,
		decide
	const confirmation = new Promise(resolve => {
		decide = resolve
	})
	const f = switching({
		confirm: () => confirmation,
		online: () => online,
		offline: () => {
			throw new Error("Offline runtime must not be touched without connectivity")
		},
	})
	const pending = f.run()
	await Promise.resolve()
	online = false
	decide(true)
	await assert.rejects(pending, /Connect to the internet/)
	assert.deepEqual(f.actions, [])
})

test(
	"a runtime that appears during confirmation is suspended and restored using that exact instance",
	{ timeout: 2000 },
	async () => {
		let runtime, decide, rejectRequest, markRequestStarted
		const confirmation = new Promise(resolve => {
			decide = resolve
		})
		const request = new Promise((_resolve, reject) => {
			rejectRequest = reject
		})
		const requestStarted = new Promise(resolve => {
			markRequestStarted = resolve
		})
		const context = { userId: "user-a", companyId: "company-a" }
		const calls = []
		const f = switching({
			confirm: () => confirmation,
			offline: () => runtime,
			request: async () => {
				calls.push("request")
				markRequestStarted()
				return request
			},
		})
		const pending = f.run()
		await Promise.resolve()
		const selected = {
			getState: async () => ({ syncing: false, context }),
			suspend: async function () {
				assert.equal(this, selected)
				calls.push("suspend")
			},
			activate: async function (restored) {
				assert.equal(this, selected)
				assert.equal(restored, context)
				calls.push("restore")
			},
		}
		runtime = selected
		decide(true)
		await requestStarted
		assert.deepEqual(calls, ["suspend", "request"])
		// Later runtime replacement must not redirect rollback into a different context.
		runtime = {
			activate: async () => {
				throw new Error("Wrong runtime restored")
			},
		}
		rejectRequest(new Error("Switch request failed"))
		await assert.rejects(pending, /Switch request failed/)
		assert.deepEqual(calls, ["suspend", "request", "restore"])
		assert.deepEqual(f.actions, [])
	}
)

test("in-progress offline sync blocks switching and server failures restore the original offline context", async () => {
	const busy = switching({ offline: { getState: async () => ({ syncing: true }) } })
	await assert.rejects(busy.run(), /finish syncing/)
	assert.deepEqual(busy.actions, ["confirm"])
	const failed = switching({
		request: async () => {
			throw new Error("Membership was revoked")
		},
	})
	await assert.rejects(failed.run(), /Membership was revoked/)
	assert.deepEqual(failed.actions, ["confirm", "suspend", ["activate", "company-a"]])
})

test("server redirect data cannot navigate outside approved workspace destinations", async () => {
	const f = switching({
		request: async companyId => ({ companyId, redirectTo: "https://untrusted.example" }),
	})
	await f.run()
	assert.deepEqual(f.actions.at(-1), ["navigate", "/dashboard"])
	const invoice = switching({
		preferredPath: "?redirect=%2Faccounting%2Fsales-invoice%3Finvoice%3D42",
		request: async companyId => ({ companyId, redirectTo: "/dashboard" }),
	})
	await invoice.run()
	assert.deepEqual(invoice.actions.at(-1), ["navigate", "/accounting/sales-invoice?invoice=42"])
	for (const redirectTo of ["/accounting/company-profile", "/accounting/company-profile?setup=1"]) {
		const setup = switching({ request: async companyId => ({ companyId, redirectTo }) })
		await setup.run()
		assert.deepEqual(setup.actions.at(-1), ["navigate", redirectTo])
	}
})

test("a failed offline suspension restores context and never sends the switch request", async () => {
	const f = switching()
	f.dependencies.offline.suspend = async () => {
		throw new Error("Browser storage is unavailable")
	}
	await assert.rejects(f.run(), /Browser storage is unavailable/)
	assert.deepEqual(f.actions, ["confirm", ["activate", "company-a"]])
})

function memoryDb() {
	const stores = new Map(["meta", "snapshots", "mutations"].map(name => [name, new Map()]))
	const database = {
		transaction(name) {
			const transaction = {
				objectStore: () =>
					Object.fromEntries(
						Object.entries({
							get: key => stores.get(name).get(key),
							getAll: () => [...stores.get(name).values()],
							put: value => {
								stores.get(name).set(value.key, structuredClone(value))
								return value.key
							},
							delete: key => stores.get(name).delete(key),
						}).map(([method, action]) => [
							method,
							(...args) => {
								const request = { result: action(...args) }
								queueMicrotask(() => {
									request.onsuccess?.()
									queueMicrotask(() => transaction.oncomplete?.())
								})
								return request
							},
						])
					),
			}
			return transaction
		},
	}
	return {
		stores,
		open() {
			const request = { result: database }
			queueMicrotask(() => request.onsuccess())
			return request
		},
	}
}

test("real offline suspend preserves both clients' snapshots and drafts and permits reactivation", async () => {
	const indexedDB = memoryDb()
	const window = { indexedDB, fetch: async () => Response.json([]), addEventListener() {} }
	const { offlineRuntimeFactory } = load("apps/web/features/offline/lib/offline-runtime.ts", {
		window,
		indexedDB,
		navigator: { onLine: true },
		location: new URL("https://accounting.example/dashboard"),
		BroadcastChannel: undefined,
		setInterval() {},
	})
	const runtime = offlineRuntimeFactory()
	const context = {
		...identity,
		name: "Home",
		allowedRoutes: ["/accounting/bir-forms"],
		expiresAt: new Date(Date.now() + 3600000).toISOString(),
	}
	await runtime.activate(context)
	indexedDB.stores.get("mutations").set("draft-a", {
		key: "draft-a",
		id: "draft-a",
		scope: "user-a:company-a",
		status: "pending",
		createdAt: new Date().toISOString(),
	})
	indexedDB.stores.get("snapshots").set("snapshot-a", {
		key: "snapshot-a",
		scope: "user-a:company-a",
		url: "/api/v1/bir-forms",
		data: [{ id: "return-a" }],
		savedAt: new Date().toISOString(),
		label: "BIR Forms",
	})
	await runtime.suspend()
	assert.equal((await runtime.getState()).context, null)
	assert.equal(indexedDB.stores.get("mutations").size, 1)
	assert.equal(indexedDB.stores.get("snapshots").size, 1)
	await runtime.activate({ ...context, companyId: "company-b" })
	assert.equal((await runtime.listMutations()).length, 0)
	await runtime.activate(context)
	assert.equal((await runtime.listMutations())[0].id, "draft-a")
	assert.equal((await runtime.listSnapshots())[0].data[0].id, "return-a")
})

test("offline refresh and public-shell fetches bind their own identity and never cache a switched client's data", async () => {
	const indexedDB = memoryDb()
	const context = {
		userId: "user-a",
		companyId: "company-a",
		name: "Client A",
		allowedRoutes: ["/accounting/bir-forms"],
		expiresAt: new Date(Date.now() + 3600000).toISOString(),
	}
	const requests = []
	const window = {
		indexedDB,
		addEventListener() {},
		async fetch(path, options) {
			const headers = new Headers(options?.headers)
			requests.push({ path: String(path), headers })
			if (String(path) === "/api/v1/offline/context") return Response.json(context)
			// Another tab switches the session to B after A's context verification.
			return headers.get("x-workspace-company-id") === "company-a"
				? Response.json(
						{ message: "Workspace changed. Reload before continuing." },
						{ status: 403 }
					)
				: Response.json([{ id: "private-client-b-return" }])
		},
	}
	const { offlineRuntimeFactory } = load("apps/web/features/offline/lib/offline-runtime.ts", {
		window,
		indexedDB,
		navigator: { onLine: true },
		location: new URL("https://accounting.example/dashboard"),
		BroadcastChannel: undefined,
		setInterval() {},
	})
	const runtime = offlineRuntimeFactory()
	await runtime.activate(context)
	await runtime.refresh()
	assert.deepEqual(
		requests.map(request => request.path),
		["/api/v1/offline/context", "/api/v1/bir-forms"]
	)
	for (const request of requests) {
		assert.equal(request.headers.get("x-workspace-company-id"), "company-a")
		assert.equal(request.headers.get("x-workspace-user-id"), "user-a")
	}
	assert.equal((await runtime.listSnapshots()).length, 0)
	const denied = await window.fetch("/api/v1/bir-forms")
	assert.equal(denied.status, 403)
	await new Promise(resolve => setImmediate(resolve))
	assert.equal((await runtime.listSnapshots()).length, 0)
})

test("server setup and page-grant reads forward the verified company and user without caching", async () => {
	const requests = []
	const progress = load("apps/web/core/lib/setup-progress.ts")
	const routes = load("packages/contracts/src/app-routes.ts")
	const modules = {
		"react": { cache: callback => callback },
		"next/navigation": { unstable_rethrow },
		"./cookie-utils": { getCookieHeader: async () => "test-session" },
		"./utils": { getApiUrl: () => "https://backend.example/api/v1" },
		"./setup-progress": progress,
		"@repo/contracts": routes,
	}
	modules["@/core/lib/cookie-utils"] = modules["./cookie-utils"]
	modules["@/core/lib/utils"] = modules["./utils"]
	modules["@/core/lib/setup-progress"] = progress
	const globals = {
		require: name => {
			assert.ok(Object.hasOwn(modules, name), name)
			return modules[name]
		},
		console: { error() {} },
		fetch: async (path, options) => {
			requests.push({ path, options })
			return path.endsWith("setup/state")
				? Response.json({
						...progress.EMPTY_SETUP_PROGRESS,
						companyId: "company-a",
						requirements: {},
						isComplete: false,
					})
				: Response.json({ userId: "user-a", allowedRoutes: ["/dashboard"] })
		},
	}
	const setup = load("apps/web/core/lib/setup-completion.ts", globals)
	const access = load("apps/web/core/lib/user-route-access.ts", globals)
	assert.equal(
		(await setup.loadSetupCompletionState({ userId: "user-a", companyId: "company-a" })).companyId,
		"company-a"
	)
	await access.loadUserRouteAccess("user-a", false, "company-a")
	assert.equal(requests.length, 2)
	for (const request of requests) {
		assert.equal(request.options.headers["x-workspace-company-id"], "company-a")
		assert.equal(request.options.headers["x-workspace-user-id"], "user-a")
		assert.equal(request.options.cache, "no-store")
	}
})

test("setup state preserves Next dynamic rendering bailouts instead of logging incomplete setup", async () => {
	const dynamic = new DynamicServerError("cookies()")
	const progress = load("apps/web/core/lib/setup-progress.ts")
	const logs = []
	let fetched = false
	const modules = {
		"react": { cache: callback => callback },
		"next/navigation": { unstable_rethrow },
		"@/core/lib/cookie-utils": {
			getCookieHeader: async () => {
				throw dynamic
			},
		},
		"@/core/lib/utils": { getApiUrl: () => "https://backend.example/api/v1" },
		"@/core/lib/setup-progress": progress,
	}
	const setup = load("apps/web/core/lib/setup-completion.ts", {
		require: name => {
			assert.ok(Object.hasOwn(modules, name), name)
			return modules[name]
		},
		console: { error: (...args) => logs.push(args) },
		fetch: async () => {
			fetched = true
			throw new Error("Should not fetch without cookies")
		},
	})
	await assert.rejects(setup.loadSetupCompletionState(), error => error === dynamic)
	assert.equal(fetched, false)
	assert.equal(logs.length, 0)
})

test("ordinary setup network failures still log and return incomplete requirements", async () => {
	const failure = new TypeError("Network request failed")
	const progress = load("apps/web/core/lib/setup-progress.ts")
	const logs = []
	const modules = {
		"react": { cache: callback => callback },
		"next/navigation": { unstable_rethrow },
		"@/core/lib/cookie-utils": { getCookieHeader: async () => "test-session" },
		"@/core/lib/utils": { getApiUrl: () => "https://backend.example/api/v1" },
		"@/core/lib/setup-progress": progress,
	}
	const setup = load("apps/web/core/lib/setup-completion.ts", {
		require: name => {
			assert.ok(Object.hasOwn(modules, name), name)
			return modules[name]
		},
		console: { error: (...args) => logs.push(args) },
		fetch: async () => {
			throw failure
		},
	})
	const result = await setup.loadSetupCompletionState()
	assert.equal(result.isComplete, false)
	assert.ok(Object.values(result.requirements).every(value => value === false))
	assert.equal(logs.length, 1)
	assert.equal(logs[0][1], failure)
})
