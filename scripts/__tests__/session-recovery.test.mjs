import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const identityModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "packages/contracts/src/product-identity.ts"), "utf8"),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module: identityModule, exports: identityModule.exports }
)
const source = readFileSync(
	resolve(root, "apps/web/features/auth/components/session-recovery.tsx"),
	"utf8"
)
const compiled = ts.transpileModule(source, {
	compilerOptions: {
		module: ts.ModuleKind.CommonJS,
		target: ts.ScriptTarget.ES2022,
		jsx: ts.JsxEmit.ReactJSX,
	},
}).outputText
const jsx = (type, props) => ({ type, props })
const validSession = { user: { id: "synthetic-user" }, session: { id: "synthetic-session" } }
const response = (body, status = 200, headers = {}) =>
	new Response(JSON.stringify(body), { status, headers })
async function settle() {
	for (let i = 0; i < 30; i++) await Promise.resolve()
}
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

function fixture(fetchImpl = async () => response(validSession), props = {}) {
	let now = 0,
		timerId = 0,
		hookIndex = 0,
		cleanup,
		previousDeps,
		pendingEffect,
		mounted = true
	const timers = new Map(),
		listeners = new Map(),
		documentListeners = new Map(),
		values = [],
		calls = [],
		navigation = []
	const document = {
		visibilityState: "visible",
		addEventListener: (name, callback) => documentListeners.set(name, callback),
		removeEventListener: name => documentListeners.delete(name),
	}
	const navigator = { onLine: true }
	const router = {
		refresh: () => navigation.push(["refresh"]),
		replace: href => navigation.push(["replace", href]),
	}
	const module = { exports: {} }
	const hook = initial => {
		const key = hookIndex++
		if (!(key in values)) values[key] = typeof initial === "function" ? initial() : initial
		return [
			values[key],
			value => {
				values[key] = typeof value === "function" ? value(values[key]) : value
			},
		]
	}
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		document,
		navigator,
		AbortController,
		Date: class extends Date {
			static now() {
				return now
			}
		},
		window: {
			setTimeout(callback, delay) {
				const id = ++timerId
				timers.set(id, { callback, at: now + delay })
				return id
			},
			clearTimeout: id => timers.delete(id),
			addEventListener: (name, callback) => listeners.set(name, callback),
			removeEventListener: name => listeners.delete(name),
		},
		fetch: async (url, options) => {
			calls.push({ url, options, at: now })
			return fetchImpl(url, options, calls.length)
		},
		require(name) {
			if (name === "@repo/contracts/product-identity") return identityModule.exports
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name === "react")
				return {
					useState: hook,
					useRef: initial => hook({ current: initial })[0],
					useEffect(effect, deps) {
						if (!previousDeps || deps.some((value, i) => value !== previousDeps[i])) {
							pendingEffect = effect
							previousDeps = deps
						}
					},
				}
			if (name === "next/navigation") return { useRouter: () => router }
			if (name === "@/core/components/ui/button") return { Button: "Button" }
			throw new Error(`Unexpected recovery import: ${name}`)
		},
	})
	function render() {
		hookIndex = 0
		const tree = module.exports.SessionRecovery(props)
		if (pendingEffect) {
			cleanup?.()
			const effect = pendingEffect
			pendingEffect = undefined
			cleanup = effect()
		}
		return tree
	}
	render()
	return {
		calls,
		navigation,
		timers,
		document,
		navigator,
		render,
		async advance(ms) {
			const end = now + ms
			for (let count = 0; count < 100; count++) {
				const next = [...timers.entries()]
					.filter(([, t]) => t.at <= end)
					.sort((a, b) => a[1].at - b[1].at)[0]
				if (!next) break
				timers.delete(next[0])
				now = next[1].at
				next[1].callback()
				await settle()
			}
			now = end
			await settle()
			if (mounted) render()
		},
		fire(name) {
			;(name === "visibilitychange" ? documentListeners : listeners).get(name)?.()
			render()
		},
		retry() {
			nodes(render())
				.find(node => node.type === "Button")
				.props.onClick()
			render()
		},
		unmount() {
			mounted = false
			cleanup?.()
		},
	}
}

test("browser recovery verifies a fresh session then asks the server to authorize the workspace once", async () => {
	const s = fixture()
	await s.advance(0)
	assert.equal(s.calls.length, 1)
	assert.equal(s.calls[0].url, "/api/v1/auth/get-session?disableRefresh=true")
	assert.equal(s.calls[0].options.method, "GET")
	assert.equal(s.calls[0].options.credentials, "include")
	assert.equal(s.calls[0].options.cache, "no-store")
	assert.equal(s.calls[0].options.redirect, "error")
	assert.deepEqual(s.navigation, [["refresh"]])
	await s.advance(120_000)
	s.fire("online")
	await s.advance(0)
	assert.equal(s.calls.length, 1, "verified recovery must not create a polling loop")
	assert.doesNotMatch(text(s.render()), /synthetic-user|synthetic-session/)
})

test("only confirmed missing or unauthorized sessions navigate to login", async () => {
	for (const result of [response(null), response({}, 401), response({}, 403)]) {
		const s = fixture(async () => result)
		await s.advance(0)
		assert.deepEqual(s.navigation, [["replace", "/login"]])
		await s.advance(60_000)
		assert.equal(s.calls.length, 1)
	}
})

test("service outages and malformed responses stop after three attempts and offer manual retry", async () => {
	for (const failure of [
		() => response({}, 503),
		() => response({ error: "not a session" }),
		() => new Response("malformed json"),
		() => {
			throw new Error("network unavailable")
		},
	]) {
		let recover = false
		const s = fixture(async () => (recover ? response(validSession) : failure()))
		await s.advance(60_000)
		assert.equal(s.calls.length, 3)
		assert.deepEqual(s.navigation, [])
		assert.match(text(s.render()), /Try again/)
		await s.advance(60_000)
		assert.equal(s.calls.length, 3)
		recover = true
		s.retry()
		await s.advance(0)
		assert.equal(s.calls.length, 4)
		assert.deepEqual(s.navigation, [["refresh"]])
	}
})

test("Retry-After, X-Retry-After and initial server delay prevent premature retries", async () => {
	for (const header of ["Retry-After", "X-Retry-After"]) {
		const s = fixture(async (_url, _options, attempt) =>
			attempt === 1 ? response({}, 429, { [header]: "5" }) : response(validSession)
		)
		await s.advance(0)
		await s.advance(4_999)
		assert.equal(s.calls.length, 1)
		await s.advance(1)
		assert.equal(s.calls.length, 2)
		assert.deepEqual(s.navigation, [["refresh"]])
	}
	const s = fixture(undefined, { retryAfterMs: 2_000 })
	await s.advance(1_999)
	assert.equal(s.calls.length, 0)
	await s.advance(1)
	assert.equal(s.calls.length, 1)
})

test("hidden and offline recovery pauses without consuming attempts, then resumes online", async () => {
	const s = fixture()
	s.document.visibilityState = "hidden"
	await s.advance(30_000)
	assert.equal(s.calls.length, 0)
	s.document.visibilityState = "visible"
	s.navigator.onLine = false
	s.fire("visibilitychange")
	await s.advance(30_000)
	assert.equal(s.calls.length, 0)
	assert.match(text(s.render()), /offline/)
	s.navigator.onLine = true
	s.fire("online")
	await s.advance(0)
	assert.equal(s.calls.length, 1)
	assert.deepEqual(s.navigation, [["refresh"]])
})

test("online events permit a new bounded recovery after an outage", async () => {
	let recover = false
	const s = fixture(async () => (recover ? response(validSession) : response({}, 502)))
	await s.advance(60_000)
	assert.equal(s.calls.length, 3)
	recover = true
	s.fire("online")
	await s.advance(0)
	assert.equal(s.calls.length, 4)
	assert.deepEqual(s.navigation, [["refresh"]])
})

test("hiding or going offline aborts an in-flight read and rejects its late session response", async () => {
	for (const environment of ["hidden", "offline"]) {
		let finish
		const s = fixture((_url, _options, attempt) =>
			attempt === 1
				? new Promise(resolve => {
						finish = resolve
					})
				: response(validSession)
		)
		await s.advance(0)
		if (environment === "hidden") s.document.visibilityState = "hidden"
		else s.navigator.onLine = false
		s.fire(environment === "hidden" ? "visibilitychange" : "offline")
		assert.equal(s.calls[0].options.signal.aborted, true)
		finish(response(validSession))
		await settle()
		await s.advance(10_000)
		assert.deepEqual(s.navigation, [])
		assert.equal(s.calls.length, 1)
		s.document.visibilityState = "visible"
		s.navigator.onLine = true
		s.fire(environment === "hidden" ? "visibilitychange" : "online")
		await s.advance(0)
		assert.equal(s.calls.length, 2)
		assert.deepEqual(s.navigation, [["refresh"]])
	}
})

test("pausing while the session JSON is being decoded also suppresses late navigation", async () => {
	let finishJson
	const s = fixture(() => ({
		ok: true,
		status: 200,
		headers: new Headers(),
		json: () =>
			new Promise(resolve => {
				finishJson = resolve
			}),
	}))
	await s.advance(0)
	s.document.visibilityState = "hidden"
	s.fire("visibilitychange")
	finishJson(validSession)
	await settle()
	assert.deepEqual(s.navigation, [])
	s.unmount()
})

test("a stalled recovery is deadline-bounded and never overlaps another attempt", async () => {
	let inFlight = 0,
		maximum = 0
	const s = fixture(
		(_url, { signal }) =>
			new Promise((_resolve, reject) => {
				maximum = Math.max(maximum, ++inFlight)
				signal.addEventListener(
					"abort",
					() => {
						inFlight--
						reject(new Error("timeout"))
					},
					{ once: true }
				)
			})
	)
	await s.advance(0)
	s.fire("visibilitychange")
	s.fire("online")
	await s.advance(14_999)
	assert.equal(s.calls.length, 1)
	await s.advance(1)
	assert.equal(s.calls[0].options.signal.aborted, true)
	await s.advance(1_000)
	assert.equal(s.calls.length, 2)
	assert.equal(maximum, 1)
	s.unmount()
	await settle()
	assert.equal(inFlight, 0)
})

test("unmount cancels scheduled and in-flight recovery without navigation", async () => {
	const scheduled = fixture(undefined, { retryAfterMs: 5_000 })
	scheduled.unmount()
	await scheduled.advance(60_000)
	assert.equal(scheduled.calls.length, 0)
	let finish
	const s = fixture(
		() =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	await s.advance(0)
	s.unmount()
	assert.equal(s.calls[0].options.signal.aborted, true)
	finish(response(validSession))
	await settle()
	await s.advance(60_000)
	assert.deepEqual(s.navigation, [])
	assert.equal(s.timers.size, 0)
})
