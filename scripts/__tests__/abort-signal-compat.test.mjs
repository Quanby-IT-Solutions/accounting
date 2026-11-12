import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const compiled = ts.transpileModule(
	readFileSync(resolve(root, "apps/web/core/lib/abort-signal-compat.ts"), "utf8"),
	{
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
		},
	}
).outputText

// Use real signals so the fallback must remain compatible with native fetch.
// A fresh constructor facade isolates missing static APIs from the test runner.
function fixture({ any, timeout } = {}) {
	function LocalAbortSignal() {
		throw new TypeError("Illegal constructor")
	}
	LocalAbortSignal.prototype = AbortSignal.prototype
	Object.assign(LocalAbortSignal, { any, timeout })
	const timers = new Map()
	let nextId = 0
	let now = 0
	const module = { exports: {} }
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		AbortSignal: LocalAbortSignal,
		AbortController,
		DOMException,
		setTimeout(callback, delay) {
			const id = ++nextId
			timers.set(id, { callback, delay, due: now + delay })
			return id
		},
		clearTimeout(id) {
			timers.delete(id)
		},
	})
	return {
		signal: LocalAbortSignal,
		install: module.exports.installAbortSignalCompatibility,
		timers,
		tick(milliseconds) {
			const target = now + milliseconds
			for (;;) {
				const next = [...timers]
					.filter(([, timer]) => timer.due <= target)
					.sort((left, right) => left[1].due - right[1].due)[0]
				if (!next) break
				now = next[1].due
				timers.delete(next[0])
				next[1].callback()
			}
			now = target
		},
	}
}

function trackedSignal() {
	const controller = new AbortController()
	const signal = controller.signal
	const add = signal.addEventListener.bind(signal)
	const remove = signal.removeEventListener.bind(signal)
	const listeners = new Map()
	let additions = 0
	signal.addEventListener = (type, listener, options) => {
		if (type !== "abort") return add(type, listener, options)
		additions++
		const wrapped = event => {
			if (options?.once) listeners.delete(listener)
			listener.call(signal, event)
		}
		listeners.set(listener, wrapped)
		add(type, wrapped, options)
	}
	signal.removeEventListener = (type, listener, options) => {
		const wrapped = listeners.get(listener) ?? listener
		listeners.delete(listener)
		remove(type, wrapped, options)
	}
	return { controller, signal, listeners, additions: () => additions }
}

test("installs only absent static APIs and leaves existing implementations untouched", () => {
	for (const nativeAny of [undefined, AbortSignal.any]) {
		for (const nativeTimeout of [undefined, AbortSignal.timeout]) {
			const context = fixture({ any: nativeAny, timeout: nativeTimeout })
			context.install()
			assert.equal(typeof context.signal.any, "function")
			assert.equal(typeof context.signal.timeout, "function")
			if (nativeAny) assert.equal(context.signal.any, nativeAny)
			if (nativeTimeout) assert.equal(context.signal.timeout, nativeTimeout)
			const installedAny = context.signal.any
			const installedTimeout = context.signal.timeout
			context.install()
			assert.equal(context.signal.any, installedAny)
			assert.equal(context.signal.timeout, installedTimeout)
		}
	}
})

test("the client startup entry installs compatibility synchronously before it returns", () => {
	const context = fixture()
	const module = { exports: {} }
	const imports = []
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, "apps/web/instrumentation-client.ts"), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				imports.push(name)
				assert.equal(name, "./core/lib/abort-signal-compat")
				return { installAbortSignalCompatibility: context.install }
			},
		}
	)
	assert.equal(imports.length, 1)
	assert.equal(typeof context.signal.any, "function")
	assert.equal(typeof context.signal.timeout, "function")
})

test("any uses the first already-aborted signal in iterable order and keeps its reason", () => {
	const context = fixture()
	context.install()
	const first = new AbortController()
	const second = new AbortController()
	const reason = { detail: "workspace changed" }
	second.abort("aborted earlier in time")
	first.abort(reason)
	const signal = context.signal.any(new Set([first.signal, second.signal]))
	assert.equal(signal.aborted, true)
	assert.equal(signal.reason, reason)
})

test("any accepts a generator and propagates only the first later abort", () => {
	const context = fixture()
	context.install()
	const first = new AbortController()
	const second = new AbortController()
	function* signals() {
		yield first.signal
		yield second.signal
	}
	const combined = context.signal.any(signals())
	let events = 0
	combined.addEventListener("abort", () => events++)
	assert.equal(combined.aborted, false)
	second.abort("second won")
	first.abort("too late")
	assert.equal(combined.aborted, true)
	assert.equal(combined.reason, "second won")
	assert.equal(events, 1)
})

test("any preserves the normal AbortError when the caller aborts without a reason", () => {
	const context = fixture()
	context.install()
	const controller = new AbortController()
	const combined = context.signal.any([controller.signal])
	controller.abort()
	assert.equal(combined.reason, controller.signal.reason)
	assert.equal(combined.reason.name, "AbortError")
})

test("any with no inputs remains un-aborted and creates no timeout", () => {
	const context = fixture()
	context.install()
	const signal = context.signal.any([])
	assert.equal(signal.aborted, false)
	assert.equal(signal.reason, undefined)
	assert.equal(context.timers.size, 0)
})

test("any validates the entire iterable even after an already-aborted input", () => {
	const context = fixture()
	context.install()
	const controller = new AbortController()
	controller.abort("first input")
	assert.throws(() => context.signal.any([controller.signal, null]), { name: "TypeError" })
	assert.throws(() => context.signal.any([{}]), { name: "TypeError" })
})

test("any removes listeners from all pending inputs after either input aborts", () => {
	for (const winningIndex of [0, 1]) {
		const context = fixture()
		context.install()
		const inputs = [trackedSignal(), trackedSignal()]
		context.signal.any(inputs.map(input => input.signal))
		assert.equal(inputs[0].listeners.size, 1)
		assert.equal(inputs[1].listeners.size, 1)
		inputs[winningIndex].controller.abort("complete")
		assert.equal(inputs[0].listeners.size, 0)
		assert.equal(inputs[1].listeners.size, 0)
	}
})

test("an already-aborted input leaves no listeners on earlier live inputs", () => {
	const context = fixture()
	context.install()
	const live = trackedSignal()
	const aborted = new AbortController()
	aborted.abort("already cancelled")
	const combined = context.signal.any([live.signal, aborted.signal])
	assert.equal(combined.reason, "already cancelled")
	assert.equal(live.listeners.size, 0)
})

test("duplicate input signals do not retain listeners after abort", () => {
	const context = fixture()
	context.install()
	const input = trackedSignal()
	const combined = context.signal.any([input.signal, input.signal])
	input.controller.abort("duplicate")
	assert.equal(combined.reason, "duplicate")
	assert.equal(input.listeners.size, 0)
})

test("timeout aborts asynchronously with a TimeoutError and releases its timer", () => {
	const context = fixture()
	context.install()
	const signal = context.signal.timeout(15_000)
	let events = 0
	signal.addEventListener("abort", () => events++)
	context.tick(14_999)
	assert.equal(signal.aborted, false)
	context.tick(1)
	assert.equal(signal.aborted, true)
	assert.equal(signal.reason.name, "TimeoutError")
	assert.equal(events, 1)
	assert.equal(context.timers.size, 0)
})

test("zero timeout remains live until the next timer turn", () => {
	const context = fixture()
	context.install()
	const signal = context.signal.timeout(0)
	assert.equal(signal.aborted, false)
	context.tick(0)
	assert.equal(signal.aborted, true)
	assert.equal(signal.reason.name, "TimeoutError")
})

test("long timeout is split into safe timer delays rather than wrapping to an immediate abort", () => {
	const context = fixture()
	context.install()
	const maximumTimerDelay = 2_147_483_647
	const signal = context.signal.timeout(maximumTimerDelay + 10)
	assert.equal([...context.timers.values()][0].delay, maximumTimerDelay)
	context.tick(maximumTimerDelay)
	assert.equal(signal.aborted, false)
	assert.equal(context.timers.size, 1)
	assert.equal([...context.timers.values()][0].delay, 10)
	context.tick(9)
	assert.equal(signal.aborted, false)
	context.tick(1)
	assert.equal(signal.aborted, true)
	assert.equal(signal.reason.name, "TimeoutError")
	assert.equal(context.timers.size, 0)
})

test("timeout rejects invalid numeric delays instead of silently aborting immediately", () => {
	const context = fixture()
	context.install()
	for (const delay of [-1, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
		assert.throws(() => context.signal.timeout(delay))
	}
	assert.equal(context.timers.size, 0)
})

test("combined caller cancellation keeps its reason when the timeout fires later", () => {
	const context = fixture()
	context.install()
	const controller = new AbortController()
	const deadline = context.signal.timeout(30_000)
	const combined = context.signal.any([controller.signal, deadline])
	const reason = new DOMException("Workspace changed", "AbortError")
	controller.abort(reason)
	context.tick(30_000)
	assert.equal(combined.reason, reason)
})

test("combined timeout keeps TimeoutError even if the caller cancels later", () => {
	const context = fixture()
	context.install()
	const controller = new AbortController()
	const deadline = context.signal.timeout(15_000)
	const combined = context.signal.any([controller.signal, deadline])
	context.tick(15_000)
	controller.abort()
	assert.equal(combined.reason, deadline.reason)
	assert.equal(combined.reason.name, "TimeoutError")
})

test("the installed fallback signal is accepted by native fetch and preserves cancellation", async () => {
	const context = fixture()
	context.install()
	const controller = new AbortController()
	const signal = context.signal.any([controller.signal])
	const request = fetch("data:text/plain,synthetic", { signal })
	const reason = new DOMException("Cancelled in test", "AbortError")
	controller.abort(reason)
	await assert.rejects(request, error => error === reason)
})

test("native fetch observes a fallback timeout without making an external request", async () => {
	const context = fixture()
	context.install()
	const signal = context.signal.any([context.signal.timeout(1)])
	const request = fetch("data:text/plain,synthetic", { signal })
	context.tick(1)
	await assert.rejects(request, error => error === signal.reason && error.name === "TimeoutError")
})
