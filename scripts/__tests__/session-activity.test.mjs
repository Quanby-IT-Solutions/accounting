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
const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve()
}

function fixture(refetch = async () => {}) {
	let time = 0
	let cleanup
	const listeners = new Map()
	const calls = []
	const document = { visibilityState: "visible" }
	const navigator = { onLine: true }
	const module = { exports: {} }
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		document,
		navigator,
		Date: { now: () => time },
		window: {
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
		advance(ms) {
			time += ms
		},
		fire(name = "input", isTrusted = true) {
			listeners.get(name)?.({ isTrusted })
		},
		unmount() {
			cleanup()
		},
	}
}

test("active onboarding input renews through the browser without a company ID", async () => {
	const s = fixture()
	s.advance(interval)
	s.fire("input")
	await settle()
	assert.equal(s.calls.length, 1)
	assert.equal(s.calls[0].path, "/get-session")
	assert.equal(s.calls[0].method, "POST")
	assert.equal(s.calls[0].query.disableCookieCache, true)
	assert.notEqual(s.calls[0].query.disableRefresh, true)
	s.advance(interval)
	s.fire("keydown")
	await settle()
	assert.equal(s.calls.length, 2)
})

test("no activity never generates a keepalive or extends an idle session", async () => {
	const s = fixture()
	s.advance(60 * 60 * 1000)
	await settle()
	assert.equal(s.calls.length, 0)
})

test("frequent input and in-flight renewals are throttled", async () => {
	let finish
	const s = fixture(
		() =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	s.advance(interval)
	s.fire("pointerdown")
	s.fire("input")
	s.fire("pointermove")
	assert.equal(s.calls.length, 1)
	s.advance(interval)
	s.fire("keydown")
	assert.equal(s.calls.length, 1)
	finish()
	await settle()
	s.fire("keydown")
	assert.equal(s.calls.length, 2)
	finish()
	await settle()
})

test("synthetic events, hidden tabs, and offline activity do not renew sessions", async () => {
	const s = fixture()
	s.advance(interval)
	s.fire("input", false)
	s.document.visibilityState = "hidden"
	s.fire("keydown")
	s.document.visibilityState = "visible"
	s.navigator.onLine = false
	s.fire("pointerdown")
	await settle()
	assert.equal(s.calls.length, 0)
	s.navigator.onLine = true
	s.fire("wheel")
	await settle()
	assert.equal(s.calls.length, 1)
})

test("temporary renewal errors permit retry on later activity without signing out", async () => {
	const s = fixture(async () => {
		throw new Error("Temporary service failure")
	})
	s.advance(interval)
	s.fire()
	await settle()
	s.advance(interval)
	s.fire()
	await settle()
	assert.equal(s.calls.length, 2)
})

test("unmounting removes activity handlers", async () => {
	const s = fixture()
	s.advance(interval)
	s.unmount()
	assert.equal(s.listeners.size, 0)
	s.fire()
	await settle()
	assert.equal(s.calls.length, 0)
})
