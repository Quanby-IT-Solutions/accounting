import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const repoRoot = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(repoRoot, "package.json"))("typescript")
const clone = value => JSON.parse(JSON.stringify(value))
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
function deferred() {
	let resolvePromise, rejectPromise
	const promise = new Promise((resolve, reject) => {
		resolvePromise = resolve
		rejectPromise = reject
	})
	return { promise, resolve: resolvePromise, reject: rejectPromise }
}
function loadSource(relativePath, modules = {}, globals = {}) {
	const filename = resolve(repoRoot, relativePath)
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
			require(name) {
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected import in isolated realtime test: ${name}`)
			},
			Error,
			URL,
			console: { error() {}, warn() {} },
			...globals,
		},
		{ filename }
	)
	return module.exports
}
function timers() {
	let now = 0,
		nextId = 1
	const scheduled = new Map()
	return {
		setTimeout(callback, delay) {
			const id = nextId++
			scheduled.set(id, { at: now + delay, callback })
			return id
		},
		clearTimeout(id) {
			scheduled.delete(id)
		},
		get size() {
			return scheduled.size
		},
		async advance(ms) {
			now += ms
			for (const [id, timer] of [...scheduled]) {
				if (timer.at > now) continue
				scheduled.delete(id)
				timer.callback()
			}
			await settle()
		},
	}
}
function workspaceFixture() {
	const clock = timers()
	return { clock, events: loadSource("apps/web/services/realtime/workspace-events.ts", {}, clock) }
}

test("workspace scheduler coalesces bursts and preserves commits received during an active refetch", async () => {
	const { clock, events } = workspaceFixture()
	const first = deferred()
	let calls = 0
	const scheduler = events.createRefreshScheduler(() => (++calls === 1 ? first.promise : undefined))
	scheduler.schedule()
	scheduler.schedule()
	scheduler.schedule()
	assert.equal(clock.size, 1)
	await clock.advance(149)
	assert.equal(calls, 0)
	await clock.advance(1)
	assert.equal(calls, 1)
	scheduler.schedule()
	scheduler.schedule()
	await clock.advance(1000)
	assert.equal(calls, 1, "in-flight refetches never overlap")
	first.resolve()
	await settle()
	assert.equal(clock.size, 1, "a later commit schedules one follow-up read")
	await clock.advance(150)
	assert.equal(calls, 2)
	assert.equal(clock.size, 0)
})

test("workspace scheduler recovers from a failed refetch and cancels queued work when stopped", async () => {
	const { clock, events } = workspaceFixture()
	let calls = 0
	const scheduler = events.createRefreshScheduler(async () => {
		calls++
		if (calls === 1) throw new Error("temporary read failure")
	})
	scheduler.schedule()
	await clock.advance(150)
	scheduler.schedule()
	await clock.advance(150)
	assert.equal(calls, 2)
	scheduler.schedule()
	scheduler.stop()
	scheduler.schedule()
	await clock.advance(150)
	assert.equal(calls, 2)
	let notifications = 0
	const unsubscribe = events.subscribeWorkspaceRefresh(() => notifications++)
	events.notifyWorkspaceRefresh()
	unsubscribe()
	events.notifyWorkspaceRefresh()
	assert.equal(notifications, 1)
})

class FakeSocket {
	connected = false
	connectCalls = 0
	disconnectCalls = 0
	listeners = new Map()
	on(event, handler) {
		if (!this.listeners.has(event)) this.listeners.set(event, new Set())
		this.listeners.get(event).add(handler)
		return this
	}
	off(event, handler) {
		this.listeners.get(event)?.delete(handler)
		return this
	}
	serverEmit(event, payload) {
		for (const handler of this.listeners.get(event) ?? []) handler(payload)
	}
	connect() {
		this.connectCalls++
		this.connected = true
		this.serverEmit("connect")
		return this
	}
	disconnect() {
		this.disconnectCalls++
		if (this.connected) {
			this.connected = false
			this.serverEmit("disconnect", "io client disconnect")
		}
		return this
	}
}
function socketFixture() {
	const socket = new FakeSocket()
	const calls = []
	const api = loadSource(
		"apps/web/services/realtime/socket-client.ts",
		{
			"socket.io-client": {
				io: (...args) => {
					calls.push(args)
					return socket
				},
			},
		},
		{ window: { location: { origin: "https://accounting.example.invalid" } } }
	)
	return { api, socket, calls }
}

test("socket uses same-origin cookies and waits for authenticated matching identity before reporting connected", () => {
	const { api, socket, calls } = socketFixture()
	const cleanup = api.connectRealtime({ userId: "user-a", companyId: "company-a" })
	assert.equal(calls.length, 1)
	assert.equal(calls[0][0], "https://accounting.example.invalid/realtime")
	assert.equal(calls[0][1].withCredentials, true)
	assert.equal(calls[0][1].autoConnect, false)
	assert.equal(calls[0][1].reconnection, true)
	assert.equal(calls[0][1].tryAllTransports, true)
	assert.deepEqual(clone(calls[0][1].transports), ["websocket", "polling"])
	assert.equal(api.getRealtimeConnectionState(), "connecting")
	socket.serverEmit("realtime.ready", { userId: "user-a", companyId: "company-b" })
	assert.equal(api.getRealtimeConnectionState(), "connecting")
	socket.serverEmit("realtime.ready", { userId: "user-b", companyId: "company-a" })
	assert.equal(api.getRealtimeConnectionState(), "connecting")
	socket.serverEmit("realtime.ready", { userId: "user-a", companyId: "company-a" })
	assert.equal(api.getRealtimeConnectionState(), "connected")
	cleanup()
	assert.equal(api.getRealtimeConnectionState(), "idle")
})

test("socket reconnect readiness permits catch-up and unsubscribes handlers without duplicating internal listeners", () => {
	const { api, socket } = socketFixture()
	let ready = 0,
		updates = 0,
		notifications = 0,
		statuses = 0
	const stopReady = api.onRealtimeReady(() => ready++)
	const stopUpdate = api.onRealtimeCollectionUpdated(() => updates++)
	const stopNotification = api.onRealtimeNotificationCreated(() => notifications++)
	const stopStatus = api.subscribeRealtimeConnectionState(() => statuses++)
	const identity = { userId: "user-a", companyId: "company-a" }
	const disconnect = api.connectRealtime(identity)
	socket.serverEmit("realtime.ready", identity)
	socket.serverEmit("disconnect", "transport close")
	assert.equal(api.getRealtimeConnectionState(), "reconnecting")
	socket.serverEmit("connect")
	assert.equal(api.getRealtimeConnectionState(), "connecting")
	socket.serverEmit("realtime.ready", identity)
	assert.equal(
		ready,
		2,
		"initial readiness and reconnect readiness both reach catch-up subscribers"
	)
	socket.serverEmit("collection.updated", {})
	socket.serverEmit("notification.created", {})
	assert.equal(updates, 1)
	assert.equal(notifications, 1)
	stopReady()
	stopUpdate()
	stopNotification()
	stopStatus()
	assert.equal(
		socket.listeners.get("realtime.ready").size,
		1,
		"only the singleton's auth listener remains"
	)
	assert.equal(socket.listeners.get("collection.updated").size, 0)
	assert.equal(socket.listeners.get("notification.created").size, 0)
	const before = statuses
	disconnect()
	assert.equal(statuses, before)
})

test("a stale workspace cleanup cannot disconnect the newly authenticated workspace", () => {
	const { api, socket, calls } = socketFixture()
	const stopOld = api.connectRealtime({ userId: "user-a", companyId: "company-a" })
	const identity = { userId: "user-b", companyId: "company-b" }
	const stopNew = api.connectRealtime(identity)
	const count = socket.disconnectCalls
	stopOld()
	assert.equal(socket.disconnectCalls, count)
	socket.serverEmit("realtime.ready", identity)
	assert.equal(api.getRealtimeConnectionState(), "connected")
	socket.serverEmit("disconnect", "io server disconnect")
	assert.equal(api.getRealtimeConnectionState(), "disconnected")
	stopNew()
	assert.equal(api.getRealtimeConnectionState(), "idle")
	assert.equal(calls.length, 1, "identity switches reuse a single transport")
})

test("explicit authenticated reconnect preserves the original cleanup owner and rejects a foreign identity", () => {
	const { api, socket } = socketFixture()
	const identity = { userId: "user-a", companyId: "company-a" }
	const cleanup = api.connectRealtime(identity)
	socket.serverEmit("disconnect", "io server disconnect")
	api.reconnectRealtime({ userId: "user-a", companyId: "company-b" })
	assert.equal(socket.connectCalls, 1)
	api.reconnectRealtime({ ...identity })
	assert.equal(socket.connectCalls, 2)
	socket.serverEmit("realtime.ready", identity)
	assert.equal(api.getRealtimeConnectionState(), "connected")
	cleanup()
	assert.equal(api.getRealtimeConnectionState(), "idle")
	assert.equal(socket.connected, false)
})

function collectionFactory() {
	return loadSource("apps/web/features/gam/components/collection-store.ts").createCollectionStore
}
const conflict = () =>
	Object.assign(new Error("The collection changed; reload to continue."), { status: 409 })

test("collection store loads authoritative records and rebases setters queued during initial hydration", async () => {
	const initial = deferred(),
		written = []
	const store = collectionFactory()(
		["fallback"],
		{
			read: () => initial.promise,
			write: async (value, version) => {
				written.push({ value, version })
				return { version: "v2" }
			},
			remove: async () => {},
		},
		message => assert.fail(message)
	)
	store.setValue(previous => [...previous, "mine"])
	assert.equal(store.getSnapshot().isHydrating, true)
	assert.equal(written.length, 0)
	initial.resolve({ found: true, value: ["server"], version: "v1" })
	await settle()
	assert.deepEqual(written, [{ value: ["server", "mine"], version: "v1" }])
	assert.deepEqual(clone(store.getSnapshot()), {
		value: ["server", "mine"],
		isHydrating: false,
		error: null,
	})
})

test("commits received during initial hydration queue a newer read after the old snapshot settles", async () => {
	const initial = deferred()
	let reads = 0,
		writes = 0
	const store = collectionFactory()(
		[],
		{
			read: async () => {
				reads++
				return reads === 1
					? initial.promise
					: { found: true, value: ["new-peer-commit"], version: "v2" }
			},
			write: async () => {
				writes++
				return { version: "unexpected" }
			},
			remove: async () => {},
		},
		message => assert.fail(message)
	)
	const hydration = store.refresh()
	void store.refresh()
	void store.refresh()
	assert.equal(reads, 1, "refresh bursts cannot start overlapping reads")
	initial.resolve({ found: true, value: ["stale-snapshot"], version: "v1" })
	await hydration
	await settle()
	assert.equal(reads, 2, "a later commit must not reuse only the stale initial GET")
	assert.deepEqual(clone(store.getSnapshot().value), ["new-peer-commit"])
	assert.equal(writes, 0)
})

test("collection store serializes optimistic setters with the preceding committed version", async () => {
	const writes = [],
		pending = []
	const store = collectionFactory()(
		[],
		{
			read: async () => ({ found: true, value: ["start"], version: "v1" }),
			write: (value, version) => {
				writes.push({ value: clone(value), version })
				const task = deferred()
				pending.push(task)
				return task.promise
			},
			remove: async () => {},
		},
		message => assert.fail(message)
	)
	await store.refresh()
	store.setValue(previous => [...previous, "one"])
	store.setValue(previous => [...previous, "two"])
	assert.equal(writes.length, 1)
	assert.deepEqual(clone(store.getSnapshot().value), ["start", "one", "two"])
	pending[0].resolve({ version: "v2" })
	await settle()
	assert.deepEqual(writes[1], { value: ["start", "one", "two"], version: "v2" })
	pending[1].resolve({ version: "v3" })
	await settle()
	assert.equal(store.getSnapshot().error, null)
})

test("functional conflict recovery retains another client's committed rows", async () => {
	let server = ["start"],
		version = "v1",
		reads = 0
	const writes = [],
		errors = []
	const store = collectionFactory()(
		[],
		{
			read: async () => {
				reads++
				return { found: true, value: [...server], version }
			},
			write: async (value, expected) => {
				writes.push({ value: [...value], expected })
				if (writes.length === 1) {
					server.push("other-client")
					version = "v2"
					throw conflict()
				}
				assert.equal(expected, "v2")
				server = value
				version = "v3"
				return { version }
			},
			remove: async () => {},
		},
		message => errors.push(message)
	)
	await store.refresh()
	store.setValue(previous => [...previous, "mine"])
	await settle()
	assert.equal(reads, 2)
	assert.deepEqual(writes[1], { value: ["start", "other-client", "mine"], expected: "v2" })
	assert.deepEqual(server, ["start", "other-client", "mine"])
	assert.deepEqual(errors, [])
})

test("direct replacement conflicts preserve the draft, stop writes, and require explicit reload", async () => {
	let reads = 0,
		writes = 0
	const errors = []
	const store = collectionFactory()(
		[],
		{
			read: async () => {
				reads++
				return { found: true, value: ["other-client"], version: "v2" }
			},
			write: async () => {
				writes++
				throw conflict()
			},
			remove: async () => {},
		},
		message => errors.push(message)
	)
	await store.refresh()
	store.setValue(["my-replacement"])
	await settle()
	assert.equal(writes, 1)
	assert.deepEqual(clone(store.getSnapshot().value), ["my-replacement"])
	assert.match(store.getSnapshot().error, /collection changed/)
	await store.refresh()
	store.setValue(["second-replacement"])
	assert.equal(writes, 1)
	assert.equal(reads, 1, "background refresh cannot silently discard the failed draft")
	assert.equal(errors.length, 2)
	await store.reload()
	assert.deepEqual(clone(store.getSnapshot().value), ["other-client"])
	assert.equal(store.getSnapshot().error, null)
})

test("refresh during a write waits for commit and then applies the newer server snapshot", async () => {
	let server = ["start"],
		version = "v1",
		reads = 0
	const saving = deferred()
	const store = collectionFactory()(
		[],
		{
			read: async () => {
				reads++
				return { found: true, value: [...server], version }
			},
			write: () => saving.promise,
			remove: async () => {},
		},
		message => assert.fail(message)
	)
	await store.refresh()
	store.setValue(previous => [...previous, "mine"])
	await store.refresh()
	await store.refresh()
	assert.equal(reads, 1)
	assert.deepEqual(clone(store.getSnapshot().value), ["start", "mine"])
	server = ["start", "mine", "newer-peer-commit"]
	version = "v3"
	saving.resolve({ version: "v2" })
	await settle()
	assert.equal(reads, 2, "queued refreshes coalesce after the pending write")
	assert.deepEqual(clone(store.getSnapshot().value), server)
})

test("collection stores isolate companies and apply missing-collection and reset versions independently", async () => {
	const createStore = collectionFactory(),
		writtenA = [],
		writtenB = [],
		removed = []
	const first = createStore(
		["fallback-a"],
		{
			read: async () => ({ found: false, value: [], version: null }),
			write: async (value, version) => {
				writtenA.push({ value, version })
				return { version: "a-v1" }
			},
			remove: async version => {
				removed.push(version)
			},
		},
		message => assert.fail(message)
	)
	const second = createStore(
		[],
		{
			read: async () => ({ found: true, value: ["company-b"], version: "b-v7" }),
			write: async (value, version) => {
				writtenB.push({ value, version })
				return { version: "b-v8" }
			},
			remove: async () => {},
		},
		message => assert.fail(message)
	)
	await Promise.all([first.refresh(), second.refresh()])
	first.setValue(previous => [...previous, "new-a"])
	await settle()
	assert.deepEqual(writtenA, [{ value: ["fallback-a", "new-a"], version: null }])
	assert.deepEqual(writtenB, [])
	assert.deepEqual(clone(second.getSnapshot().value), ["company-b"])
	await first.reset()
	assert.deepEqual(removed, ["a-v1"])
	assert.deepEqual(clone(first.getSnapshot().value), ["fallback-a"])
})

test("persistent functional conflicts have a bounded retry limit and retain an actionable error", async () => {
	let writes = 0
	const errors = []
	const store = collectionFactory()(
		[],
		{
			read: async () => ({ found: true, value: [], version: "v1" }),
			write: async () => {
				writes++
				throw conflict()
			},
			remove: async () => {},
		},
		message => errors.push(message)
	)
	await store.refresh()
	store.setValue(previous => [...previous, "mine"])
	await settle()
	assert.equal(writes, 3)
	assert.equal(errors.length, 1)
	assert.match(store.getSnapshot().error, /collection changed/)
})

function gamHookFixture(fetchImpl) {
	const requests = [],
		errors = [],
		stores = []
	let workspace = { userId: "user-a", companyId: "company-a" }
	const actual = loadSource("apps/web/features/gam/components/collection-store.ts")
	const helper = loadSource(
		"apps/web/features/gam/components/use-gam-collection-state.ts",
		{
			"react": {
				useRef: current => ({ current }),
				useMemo: factory => factory(),
				useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
				useEffect: effect => effect(),
			},
			"sonner": { toast: { error: message => errors.push(message) } },
			"@/core/lib/api-error": loadSource("apps/web/core/lib/api-error.ts"),
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
			"@/services/realtime/workspace-context": { useRealtimeWorkspace: () => workspace },
			"./collection-store": {
				createCollectionStore(...args) {
					const store = actual.createCollectionStore(...args)
					stores.push(store)
					return store
				},
			},
		},
		{
			fetch: async (url, options) => {
				requests.push({ url, ...clone(options) })
				return fetchImpl(url, options, workspace)
			},
		}
	)
	return {
		requests,
		errors,
		stores,
		render(moduleKey = "reports-ris", collectionKey = "rows") {
			return helper.useGamCollectionState({ moduleKey, collectionKey, initialValue: [] })
		},
		setWorkspace(identity) {
			workspace = identity
		},
	}
}

test("GAM collection save failures preserve the server's nested account rejection and recoverable draft", async () => {
	const fixture = gamHookFixture(async (_url, options) =>
		options.method === "GET"
			? new Response(JSON.stringify({ found: true, payload: [], updatedAt: "v1" }))
			: new Response(
					JSON.stringify({
						error: { code: "UnauthorizedException", message: "This account is unavailable" },
					}),
					{ status: 401 }
				)
	)
	const hook = fixture.render()
	await settle()
	hook.setValue(previous => [...previous, { id: "draft" }])
	await settle()
	assert.deepEqual(fixture.errors, ["This account is unavailable"])
	assert.deepEqual(clone(fixture.stores[0].getSnapshot().value), [{ id: "draft" }])
	assert.equal(fixture.stores[0].getSnapshot().error, "This account is unavailable")
})

test("GAM collection reads, writes and deletes bind their original user and company headers", async () => {
	const fixture = gamHookFixture(
		async (_url, options) =>
			new Response(
				JSON.stringify(
					options.method === "GET"
						? { found: true, payload: [], updatedAt: "v1" }
						: { ok: true, updatedAt: "v2" }
				)
			)
	)
	const hook = fixture.render()
	await settle()
	hook.setValue(previous => [...previous, { id: "record-a" }])
	await settle()
	await hook.reset()
	assert.deepEqual(
		fixture.requests.map(request => request.method),
		["GET", "PUT", "DELETE"]
	)
	for (const request of fixture.requests) {
		assert.equal(request.headers["x-workspace-company-id"], "company-a")
		assert.equal(request.headers["x-workspace-user-id"], "user-a")
	}
	assert.equal(JSON.parse(fixture.requests[1].body).expectedUpdatedAt, "v1")
	assert.equal(JSON.parse(fixture.requests[2].body).expectedUpdatedAt, "v2")
	assert.deepEqual(fixture.errors, [])
})

test("an old company's conflict retry retains its expected identity and stops on a fresh-actor mismatch", async () => {
	const firstWrite = deferred()
	const fixture = gamHookFixture(async (_url, options, current) => {
		if (
			options.headers["x-workspace-company-id"] !== current.companyId ||
			options.headers["x-workspace-user-id"] !== current.userId
		) {
			return new Response(JSON.stringify({ message: "Workspace identity changed" }), {
				status: 403,
			})
		}
		if (options.method === "PUT") return firstWrite.promise
		return new Response(
			JSON.stringify({ found: true, payload: [{ id: "old-company-record" }], updatedAt: "v1" })
		)
	})
	const old = fixture.render()
	await settle()
	old.setValue(previous => [...previous, { id: "old-company-draft" }])
	fixture.setWorkspace({ userId: "user-b", companyId: "company-b" })
	firstWrite.resolve(new Response(JSON.stringify({ message: "Conflict" }), { status: 409 }))
	await settle()
	await new Promise(resolve => setImmediate(resolve))
	assert.deepEqual(
		fixture.requests.map(request => request.method),
		["GET", "PUT", "GET"]
	)
	assert.ok(
		fixture.requests.every(request => request.headers["x-workspace-company-id"] === "company-a")
	)
	assert.ok(fixture.requests.every(request => request.headers["x-workspace-user-id"] === "user-a"))
	assert.equal(fixture.errors.length, 1)
	assert.match(fixture.errors[0], /identity changed/)
	assert.equal(
		fixture.stores[0].getSnapshot().value.length,
		2,
		"the failed old draft remains recoverable instead of being written into the new company"
	)
})

test("workflow notification reads and append requests use the original workspace binding", async () => {
	const fixture = gamHookFixture(
		async (_url, options) =>
			new Response(JSON.stringify(options.method === "GET" ? [] : { id: "server-notification" }))
	)
	const hook = fixture.render("system-notifications", "items")
	await settle()
	hook.setValue(previous => [
		{ id: "local-notification", title: "Review", message: "A workflow changed", audience: "all" },
		...previous,
	])
	await settle()
	assert.deepEqual(
		fixture.requests.map(({ url, method }) => ({ url, method })),
		[
			{ url: "/api/v1/notifications", method: "GET" },
			{ url: "/api/v1/notifications/workflow", method: "POST" },
		]
	)
	assert.ok(
		fixture.requests.every(
			request =>
				request.headers["x-workspace-company-id"] === "company-a" &&
				request.headers["x-workspace-user-id"] === "user-a"
		)
	)
	assert.deepEqual(fixture.errors, [])
})

class FakeTarget {
	listeners = new Map()
	addEventListener(event, handler) {
		if (!this.listeners.has(event)) this.listeners.set(event, new Set())
		this.listeners.get(event).add(handler)
	}
	removeEventListener(event, handler) {
		this.listeners.get(event)?.delete(handler)
	}
	fire(event) {
		for (const handler of this.listeners.get(event) ?? []) handler({ type: event })
	}
	get size() {
		return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0)
	}
}
function providerFixture() {
	const { clock, events } = workspaceFixture()
	const document = Object.assign(new FakeTarget(), { visibilityState: "visible" })
	const intervals = new Map()
	const window = Object.assign(new FakeTarget(), {
		setInterval(callback, delay) {
			assert.equal(delay, 60_000)
			intervals.set(1, callback)
			return 1
		},
		clearInterval(id) {
			intervals.delete(id)
		},
	})
	const handlers = new Map(),
		cleanups = [],
		calls = {
			refresh: 0,
			sessionRefresh: [],
			sessionChecks: [],
			reconnect: [],
			invalidate: [],
			scopeKeys: [],
			clients: [],
			connect: [],
			disconnect: 0,
			manual: 0,
		}
	let connectionState = "connecting"
	let sessionResult = { data: { user: { id: "user-a", companyId: "company-a" } } }
	const refreshSession = async options => {
		calls.sessionRefresh.push(clone(options))
	}
	events.subscribeWorkspaceRefresh(() => calls.manual++)
	const createQueryClient = () => {
		const client = {
			async invalidateQueries(options) {
				calls.invalidate.push(clone(options))
			},
		}
		calls.clients.push(client)
		return client
	}
	const listen = name => handler => {
		handlers.set(name, handler)
		return () => handlers.delete(name)
	}
	const provider = loadSource(
		"apps/web/services/realtime/realtime-provider.tsx",
		{
			"react": {
				useState(initializer) {
					return [initializer()]
				},
				useEffect(effect) {
					const cleanup = effect()
					if (cleanup) cleanups.push(cleanup)
				},
			},
			"react/jsx-runtime": {
				jsx(type, props, key) {
					if (typeof type === "function") {
						calls.scopeKeys.push(key)
						return type(props)
					}
					return { type, props, key }
				},
			},
			"next/navigation": {
				useRouter: () => ({
					refresh() {
						calls.refresh++
					},
				}),
			},
			"@tanstack/react-query": { QueryClientProvider: "query-provider" },
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({ refetch: refreshSession }),
					async getSession(options) {
						calls.sessionChecks.push(clone(options))
						return sessionResult
					},
				},
			},
			"@/services/tanstack-query/query-client": { createQueryClient },
			"./workspace-context": { RealtimeWorkspaceContext: { Provider: "workspace-context" } },
			"./workspace-events": events,
			"./socket-client": {
				connectRealtime(identity) {
					calls.connect.push(clone(identity))
					return () => calls.disconnect++
				},
				reconnectRealtime(identity) {
					calls.reconnect.push(clone(identity))
					connectionState = "connecting"
				},
				getRealtimeConnectionState: () => connectionState,
				subscribeRealtimeConnectionState: listen("status"),
				onRealtimeCollectionUpdated: listen("collection"),
				onRealtimeNotificationCreated: listen("notification"),
				onRealtimeReady: listen("ready"),
			},
		},
		{ window, document }
	)
	return {
		clock,
		document,
		window,
		intervals,
		calls,
		handlers,
		render: (companyId = "company-a", userId = "user-a") =>
			provider.RealtimeProvider({ userId, companyId, children: null }),
		emit: (event, payload) => handlers.get(event)?.(payload),
		setStatus(state) {
			connectionState = state
			handlers.get("status")?.()
		},
		setSession(result) {
			sessionResult = result
		},
		cleanup() {
			for (const stop of cleanups.splice(0)) stop()
		},
	}
}

test("workspace provider filters foreign tenants and performs one catch-up for authenticated readiness", async () => {
	const fixture = providerFixture()
	fixture.render()
	assert.deepEqual(fixture.calls.connect, [{ userId: "user-a", companyId: "company-a" }])
	fixture.emit("collection", { companyId: "company-b" })
	fixture.emit("notification", { context: { companyId: "company-b" } })
	fixture.emit("ready", { userId: "user-b", companyId: "company-a" })
	fixture.emit("collection", {})
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 0)
	fixture.emit("ready", { userId: "user-a", companyId: "company-a" })
	fixture.emit("collection", { companyId: "company-a" })
	fixture.emit("notification", { context: { companyId: "company-a" } })
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 1)
	assert.equal(fixture.calls.manual, 1)
	assert.deepEqual(fixture.calls.sessionRefresh, [
		{ query: { disableCookieCache: true, disableRefresh: true } },
	])
	assert.deepEqual(fixture.calls.invalidate, [{ refetchType: "active" }])
	assert.equal(fixture.clock.size, 0, "refetch completion cannot create an event/refetch loop")
	fixture.cleanup()
})

test("workspace provider catches up visible/focused/online clients and removes all timers and subscriptions", async () => {
	const fixture = providerFixture()
	fixture.render()
	fixture.document.visibilityState = "hidden"
	fixture.emit("collection", { companyId: "company-a" })
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 0)
	fixture.document.visibilityState = "visible"
	fixture.document.fire("visibilitychange")
	fixture.window.fire("focus")
	fixture.window.fire("online")
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 1)
	fixture.intervals.get(1)()
	await fixture.clock.advance(150)
	assert.equal(
		fixture.calls.refresh,
		2,
		"a rare lost broadcast converges even if the socket stayed connected"
	)
	fixture.emit("collection", { companyId: "company-a" })
	fixture.cleanup()
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 2)
	assert.equal(fixture.handlers.size, 0)
	assert.equal(fixture.document.size, 0)
	assert.equal(fixture.window.size, 0)
	assert.equal(fixture.intervals.size, 0)
	assert.equal(fixture.calls.disconnect, 1)
})

test("server disconnect schedules an authenticated HTTP recheck without reconnect or reload loops", async () => {
	const fixture = providerFixture()
	fixture.render()
	fixture.setStatus("reconnecting")
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 0)
	fixture.setStatus("disconnected")
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 1)
	assert.equal(fixture.calls.connect.length, 1)
	assert.deepEqual(fixture.calls.reconnect, [{ userId: "user-a", companyId: "company-a" }])
	assert.deepEqual(fixture.calls.sessionChecks, [
		{ query: { disableCookieCache: true, disableRefresh: true } },
	])
	assert.equal(fixture.clock.size, 0)
	fixture.cleanup()
})

test("role-change recovery reconnects once and replenishes its automatic retry budget only after authenticated readiness", async () => {
	const fixture = providerFixture()
	fixture.render()
	fixture.setStatus("disconnected")
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.reconnect.length, 1)
	fixture.setStatus("disconnected")
	await fixture.clock.advance(150)
	fixture.intervals.get(1)()
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.sessionChecks.length, 1)
	assert.equal(
		fixture.calls.reconnect.length,
		1,
		"server rejection and timer ticks cannot create a reconnect loop"
	)
	fixture.emit("ready", { userId: "user-a", companyId: "company-a" })
	await fixture.clock.advance(150)
	fixture.setStatus("disconnected")
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.reconnect.length, 2)
	fixture.cleanup()
})

test("revoked, reassigned, suspended and password-restricted sessions do not reconnect on a timer", async () => {
	for (const user of [
		null,
		{ id: "user-b", companyId: "company-a" },
		{ id: "user-a", companyId: "company-b" },
		{ id: "user-a", companyId: "company-a", isSuspended: true },
		{ id: "user-a", companyId: "company-a", lockedAt: "2026-10-23T00:00:00Z" },
		{ id: "user-a", companyId: "company-a", mustChangePassword: true },
	]) {
		const fixture = providerFixture()
		fixture.setSession({ data: user ? { user } : null })
		fixture.render()
		fixture.setStatus("disconnected")
		await fixture.clock.advance(150)
		assert.equal(fixture.calls.sessionChecks.length, 1)
		assert.equal(fixture.calls.reconnect.length, 0)
		fixture.intervals.get(1)()
		await fixture.clock.advance(150)
		assert.equal(fixture.calls.sessionChecks.length, 1)
		fixture.window.fire("focus")
		await fixture.clock.advance(150)
		assert.equal(
			fixture.calls.sessionChecks.length,
			2,
			"explicit user focus may request another bounded check"
		)
		assert.equal(fixture.calls.reconnect.length, 0)
		fixture.cleanup()
	}
})

test("unmount during a session recovery cannot reconnect the abandoned workspace", async () => {
	const fixture = providerFixture(),
		session = deferred()
	fixture.setSession(session.promise)
	fixture.render()
	fixture.setStatus("disconnected")
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.sessionChecks.length, 1)
	fixture.cleanup()
	session.resolve({ data: { user: { id: "user-a", companyId: "company-a" } } })
	await settle()
	assert.equal(fixture.calls.reconnect.length, 0)
	assert.equal(fixture.calls.refresh, 0)
})

test("workspace identity changes get distinct keyed caches before children render; missing-company sessions never connect", async () => {
	const fixture = providerFixture()
	const first = fixture.render()
	assert.equal(first.type, "query-provider")
	assert.equal(first.props.client, fixture.calls.clients[0])
	fixture.emit("ready", { userId: "user-a", companyId: "company-a" })
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.sessionRefresh.length, 1)
	fixture.cleanup()
	const second = fixture.render("company-b", "user-b")
	assert.equal(second.props.client, fixture.calls.clients[1])
	assert.notEqual(first.props.client, second.props.client)
	assert.deepEqual(fixture.calls.scopeKeys, ["user-a:company-a", "user-b:company-b"])
	fixture.emit("ready", { userId: "user-b", companyId: "company-b" })
	await fixture.clock.advance(150)
	assert.equal(
		fixture.calls.sessionRefresh.length,
		2,
		"the new identity gets an uncached Better Auth session"
	)
	fixture.cleanup()
	fixture.render(null, "unassigned-user")
	assert.equal(fixture.calls.connect.length, 2)
	assert.equal(fixture.handlers.size, 0)
	fixture.cleanup()
})

test("identity-related updates refresh the uncached Better Auth session while ordinary business updates avoid redundant auth reads", async () => {
	const fixture = providerFixture()
	fixture.render()
	fixture.emit("ready", { userId: "user-a", companyId: "company-a" })
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.sessionRefresh.length, 1)
	fixture.emit("collection", { companyId: "company-a", moduleKey: "sales-invoices" })
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.refresh, 2)
	assert.equal(fixture.calls.sessionRefresh.length, 1)
	fixture.emit("collection", { companyId: "company-b", moduleKey: "users" })
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.sessionRefresh.length, 1)
	for (const moduleKey of ["users", "setup", "workspace"]) {
		fixture.emit("collection", { companyId: "company-a", moduleKey })
		await fixture.clock.advance(150)
	}
	assert.equal(fixture.calls.sessionRefresh.length, 4)
	fixture.emit("ready", { userId: "user-a", companyId: "company-a" })
	await fixture.clock.advance(150)
	fixture.window.fire("focus")
	await fixture.clock.advance(150)
	assert.equal(fixture.calls.sessionRefresh.length, 6)
	assert.ok(
		fixture.calls.sessionRefresh.every(
			options => options.query.disableCookieCache === true && options.query.disableRefresh === true
		)
	)
	fixture.cleanup()
})

test("Next socket rewrite preserves the Engine.IO slash and supports explicit internal upstreams without freezing API routes", async () => {
	const filename = resolve(repoRoot, "apps/web/next.config.ts")
	const file = ts.createSourceFile(
		filename,
		readFileSync(filename, "utf8"),
		ts.ScriptTarget.Latest,
		true
	)
	const config = file.statements
		.filter(ts.isVariableStatement)
		.flatMap(statement => statement.declarationList.declarations)
		.find(declaration => declaration.name.getText(file) === "config")
	assert.ok(config?.initializer)
	for (const [env, expected] of [
		[{ NODE_ENV: "development" }, "http://localhost:3000/socket.io/"],
		[{ NODE_ENV: "production" }, "http://backend:3000/socket.io/"],
		[
			{
				NODE_ENV: "production",
				SOCKET_IO_UPSTREAM: "https://private-backend.example.invalid:443/api/v1",
			},
			"https://private-backend.example.invalid/socket.io/",
		],
	]) {
		const actual = vm.runInNewContext(`(${config.initializer.getText(file)})`, {
			URL,
			process: { env },
		})
		assert.equal(actual.skipTrailingSlashRedirect, true)
		const rewrites = await actual.rewrites()
		assert.equal(rewrites.length, 1)
		assert.equal(rewrites[0].source, "/socket.io/:path*")
		assert.equal(rewrites[0].destination, expected)
	}
})
