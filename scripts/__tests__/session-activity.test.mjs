import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const source = readFileSync(
	resolve(root, "apps/web/features/auth/components/session-activity.tsx"),
	"utf8"
)
const compiled = ts.transpileModule(source, {
	compilerOptions: {
		module: ts.ModuleKind.CommonJS,
		target: ts.ScriptTarget.ES2022,
		jsx: ts.JsxEmit.ReactJSX,
	},
}).outputText
const interval = 2 * 60 * 1000
const retryDelay = 10 * 1000
const requestTimeout = 15 * 1000
const settle = async () => {
	for (let i = 0; i < 30; i++) await Promise.resolve()
}

function fixture(refetch = async () => {}) {
	let time = 0
	let cleanup
	let nextTimer = 0
	const listeners = new Map()
	const documentListeners = new Map()
	const timers = new Map()
	const calls = []
	const document = {
		visibilityState: "visible",
		addEventListener: (name, handler) => documentListeners.set(name, handler),
		removeEventListener: (name, handler) => {
			if (documentListeners.get(name) === handler) documentListeners.delete(name)
		},
	}
	const navigator = { onLine: true }
	const module = { exports: {} }
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		document,
		navigator,
		AbortController,
		Date: { now: () => time },
		window: {
			setTimeout(callback, delay) {
				const id = ++nextTimer
				timers.set(id, { callback, at: time + delay })
				return id
			},
			clearTimeout: id => timers.delete(id),
			addEventListener(name, handler) {
				listeners.set(name, handler)
			},
			removeEventListener(name, handler) {
				if (listeners.get(name) === handler) listeners.delete(name)
			},
		},
		require(name) {
			if (name === "react")
				return {
					useEffect: effect => {
						cleanup = effect()
					},
				}
			if (name === "@/services/better-auth/auth-client")
				return {
					authClient: {
						$fetch: (path, options) => {
							calls.push({ path, ...options })
							return refetch(options)
						},
					},
				}
			throw new Error(`Unexpected session activity import: ${name}`)
		},
	})
	assert.equal(module.exports.SessionActivity(), null)
	return {
		calls,
		document,
		navigator,
		listeners,
		documentListeners,
		timers,
		advance(ms) {
			time += ms
			for (const [id, timer] of timers) {
				if (timer.at <= time) {
					timers.delete(id)
					timer.callback()
				}
			}
		},
		fire(name = "input", isTrusted = true) {
			;(listeners.get(name) ?? documentListeners.get(name))?.({ type: name, isTrusted })
		},
		remount() {
			cleanup()
			assert.equal(module.exports.SessionActivity(), null)
		},
		unmount() {
			cleanup()
		},
	}
}

test("the first trusted input renews immediately through the browser without a company ID", async () => {
	const s = fixture()
	assert.equal(s.calls.length, 0)
	s.fire("input")
	await settle()
	assert.equal(s.calls.length, 1)
	assert.equal(s.calls[0].path, "/get-session")
	assert.equal(s.calls[0].method, "POST")
	assert.equal(s.calls[0].query.disableCookieCache, true)
	assert.notEqual(s.calls[0].query.disableRefresh, true)
	assert.equal(s.calls[0].signal.aborted, false)
	assert.equal(s.timers.size, 0)
	s.advance(interval)
	s.fire("keydown")
	await settle()
	assert.equal(s.calls.length, 2)
})

test("frequent full-navigation remounts never postpone every renewal", async () => {
	const s = fixture()
	for (let i = 0; i < 6; i++) {
		s.fire("pointerdown")
		await settle()
		assert.equal(s.calls.length, i + 1)
		s.advance(interval / 2)
		s.remount()
	}
	s.unmount()
})

test("idle tabs and recovery events without recent input never generate a keepalive", async () => {
	const s = fixture()
	s.advance(60 * 60 * 1000)
	for (const event of ["focus", "online", "visibilitychange"]) s.fire(event)
	await settle()
	assert.equal(s.calls.length, 0)
	assert.equal(s.timers.size, 0)
	s.fire()
	await settle()
	s.advance(interval + 1)
	for (const event of ["focus", "online", "visibilitychange"]) s.fire(event)
	await settle()
	assert.equal(s.calls.length, 1)
})

test("frequent input and in-flight renewals are throttled", async () => {
	let finish
	const s = fixture(
		() =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	s.fire("pointerdown")
	s.fire("input")
	s.fire("pointermove")
	assert.equal(s.calls.length, 1)
	s.advance(requestTimeout - 1)
	s.fire("keydown")
	assert.equal(s.calls.length, 1)
	finish()
	await settle()
	s.fire("keydown")
	assert.equal(s.calls.length, 1)
	s.advance(interval)
	s.fire("keydown")
	assert.equal(s.calls.length, 2)
	finish()
	await settle()
})

test("synthetic and hidden activity are ignored, while online recovery handles recent offline input", async () => {
	const s = fixture()
	s.fire("input", false)
	s.document.visibilityState = "hidden"
	s.fire("keydown")
	s.document.visibilityState = "visible"
	s.navigator.onLine = false
	s.fire("pointerdown")
	await settle()
	assert.equal(s.calls.length, 0)
	s.navigator.onLine = true
	s.fire("online")
	await settle()
	assert.equal(s.calls.length, 1)
})

for (const fail of [
	async () => {
		throw new Error("Temporary service failure")
	},
	async () => ({ error: { status: 503 } }),
]) {
	test("temporary renewal errors retry on later activity after ten seconds without signing out", async () => {
		const s = fixture(fail)
		s.fire()
		await settle()
		s.advance(retryDelay - 1)
		s.fire()
		await settle()
		assert.equal(s.calls.length, 1)
		s.advance(1)
		s.fire()
		await settle()
		assert.equal(s.calls.length, 2)
		assert.equal(s.timers.size, 0)
	})
}

test("a request that ignores abort cannot block retries, and its late completion cannot change the new request", async () => {
	const completions = []
	const s = fixture(() => new Promise(resolve => completions.push(resolve)))
	s.fire()
	s.advance(requestTimeout)
	await settle()
	assert.equal(s.calls[0].signal.aborted, true)
	s.advance(retryDelay)
	s.fire()
	assert.equal(s.calls.length, 2)
	completions[0]({ error: null })
	await settle()
	s.fire()
	assert.equal(s.calls.length, 2)
	assert.equal(s.calls[1].signal.aborted, false)
	s.advance(requestTimeout)
	await settle()
	assert.equal(s.calls[1].signal.aborted, true)
	s.advance(retryDelay)
	s.fire()
	assert.equal(s.calls.length, 3)
	s.unmount()
	await settle()
})

for (const event of ["focus", "online", "visibilitychange"]) {
	test(`${event} recovers a failed request only while recent trusted activity remains`, async () => {
		const s = fixture(async () => ({ error: { status: 503 } }))
		s.fire()
		await settle()
		s.advance(retryDelay)
		s.document.visibilityState = "hidden"
		s.fire(event)
		assert.equal(s.calls.length, 1)
		s.document.visibilityState = "visible"
		s.fire(event)
		await settle()
		assert.equal(s.calls.length, 2)
		s.advance(interval + 1)
		s.fire(event)
		await settle()
		assert.equal(s.calls.length, 2)
	})
}

test("unmounting removes activity handlers", async () => {
	const s = fixture()
	s.unmount()
	assert.equal(s.listeners.size, 0)
	assert.equal(s.documentListeners.size, 0)
	s.fire()
	await settle()
	assert.equal(s.calls.length, 0)
})

test("unmount aborts and cleans an active request; its late completion cannot block a remounted workspace", async () => {
	const completions = []
	const s = fixture(() => new Promise(resolve => completions.push(resolve)))
	s.fire()
	const previous = s.calls[0]
	s.remount()
	assert.equal(previous.signal.aborted, true)
	assert.equal(s.timers.size, 0)
	s.fire()
	assert.equal(s.calls.length, 2)
	completions[0]()
	await settle()
	assert.equal(s.timers.size, 1)
	assert.equal(s.calls[1].signal.aborted, false)
	s.fire()
	assert.equal(s.calls.length, 2)
	s.unmount()
	await settle()
	assert.equal(s.calls[1].signal.aborted, true)
	assert.equal(s.timers.size, 0)
	assert.equal(s.listeners.size, 0)
	assert.equal(s.documentListeners.size, 0)
})
