import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
function load(globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/features/source-document-ocr/lib/live-camera.ts"),
				"utf8"
			),
			{
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}
		).outputText,
		{
			module,
			exports: module.exports,
			AbortController,
			File,
			Blob,
			performance,
			setTimeout,
			clearTimeout,
			...globals,
		}
	)
	return module.exports
}
const helpers = load()
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
const deferred = () => {
	let resolve
	let reject
	const promise = new Promise((yes, no) => {
		resolve = yes
		reject = no
	})
	return { promise, resolve, reject }
}
function clock() {
	let time = 0
	let next = 0
	const pending = new Map()
	return {
		now: () => time,
		pending,
		schedule(callback, delay) {
			const id = ++next
			pending.set(id, { callback, at: time + delay })
			return id
		},
		cancel(id) {
			pending.delete(id)
		},
		async advance(duration) {
			const end = time + duration
			for (let count = 0; count < 1000; count++) {
				const entry = [...pending]
					.filter(([, item]) => item.at <= end)
					.sort((a, b) => a[1].at - b[1].at)[0]
				if (!entry) break
				time = entry[1].at
				pending.delete(entry[0])
				entry[1].callback()
				await settle()
			}
			time = end
			await settle()
		},
	}
}
function frame(pattern = 0) {
	const width = 80
	const height = 100
	const data = new Uint8ClampedArray(width * height * 4)
	for (let index = 0; index < width * height; index++) {
		const value =
			typeof pattern === "number" && pattern > 1
				? pattern
				: Math.floor(index / width) % 7 < 2 && (index + pattern * 7) % 11 < 6
					? 40
					: 225
		data.set([value, value, value, 255], index * 4)
	}
	return { data, width, height }
}
function fixture(overrides = {}) {
	const timers = clock()
	const captures = []
	const requests = []
	const results = []
	const statuses = []
	const errors = []
	let sampled = frame()
	const scanner = helpers.startLiveCameraScanner({
		...timers,
		sample: () => sampled,
		capture: async attempt => {
			captures.push(attempt)
			return new File(["image"], "invoice.jpg", { type: "image/jpeg" })
		},
		recognize: async (file, signal) => {
			requests.push({ file, signal })
			return { readable: true }
		},
		onResult: (...args) => {
			results.push(args)
			return true
		},
		onStatus: status => statuses.push(status),
		onError: (...args) => errors.push(args),
		...overrides,
	})
	return {
		timers,
		scanner,
		captures,
		requests,
		results,
		statuses,
		errors,
		setFrame(value) {
			sampled = value
		},
	}
}

test("local frame checks reject darkness, glare and flat images before sending anything", async () => {
	for (const value of [5, 250, 130])
		assert.equal(helpers.assessCameraFrame(frame(value)).usable, false)
	assert.equal(helpers.assessCameraFrame(frame()).usable, true)
	const f = fixture()
	f.setFrame(frame(130))
	await f.timers.advance(1000)
	assert.equal(f.requests.length, 0)
	assert.equal(f.captures.length, 0)
	f.scanner.stop()
})

test("stable detailed video frames trigger capture and recognition without a shutter action", async () => {
	const f = fixture()
	await f.timers.advance(179)
	assert.equal(f.requests.length, 0)
	await f.timers.advance(1)
	assert.equal(f.captures.length, 1)
	assert.equal(f.requests.length, 1)
	assert.equal(f.results.length, 1)
	assert.ok(f.statuses.some(status => status.phase === "steady"))
	assert.ok(f.statuses.some(status => status.phase === "reading"))
	await f.timers.advance(5000)
	assert.equal(
		f.requests.length,
		1,
		"a completed scan never automatically applies the same image again"
	)
	assert.equal(f.timers.pending.size, 0)
})

test("moving frames must become stable before automatic capture", async () => {
	const f = fixture()
	await f.timers.advance(0)
	f.setFrame(frame(1))
	await f.timers.advance(180)
	assert.equal(f.requests.length, 0)
	await f.timers.advance(180)
	assert.equal(f.requests.length, 1)
})

test("a pending OCR call never overlaps another request", async () => {
	const response = deferred()
	let calls = 0
	const f = fixture({
		recognize: async () => {
			calls++
			return response.promise
		},
	})
	await f.timers.advance(180)
	await f.timers.advance(15_000)
	assert.equal(calls, 1)
	f.scanner.stop()
	response.resolve({ readable: true })
	await settle()
	assert.equal(f.results.length, 0)
})

test("stop aborts the pending OCR, cancels timers and discards a late result", async () => {
	const response = deferred()
	let signal
	const f = fixture({
		recognize: async (_file, current) => {
			signal = current
			return response.promise
		},
	})
	await f.timers.advance(180)
	f.scanner.stop()
	assert.equal(signal.aborted, true)
	assert.equal(f.timers.pending.size, 0)
	response.resolve({ readable: true })
	await settle()
	assert.equal(f.results.length, 0)
})

test("stopping during JPEG encoding prevents even the first recognition request", async () => {
	const encoded = deferred()
	const f = fixture({ capture: () => encoded.promise })
	await f.timers.advance(180)
	f.scanner.stop()
	encoded.resolve(new File(["image"], "invoice.jpg"))
	await settle()
	assert.equal(f.requests.length, 0)
	assert.equal(f.timers.pending.size, 0)
})

test("blank results retry once at higher resolution then deduplicate unchanged frames", async () => {
	const f = fixture({ onResult: () => false })
	await f.timers.advance(3000)
	assert.deepEqual(f.captures, [0, 1])
	assert.equal(f.requests.length, 2)
	f.setFrame(frame(1))
	await f.timers.advance(500)
	assert.equal(f.requests.length, 3, "a changed invoice view can be recognized again")
	f.scanner.stop()
})

test("transient errors back off and eventually pause instead of flooding requests", async () => {
	let calls = 0
	const f = fixture({
		recognize: async () => {
			calls++
			throw new Error("Temporarily unavailable")
		},
	})
	await f.timers.advance(180)
	assert.equal(calls, 1)
	await f.timers.advance(999)
	assert.equal(calls, 1)
	await f.timers.advance(1)
	assert.equal(calls, 2)
	await f.timers.advance(2000)
	assert.equal(calls, 3)
	assert.equal(f.errors.at(-1)[1], false)
	assert.equal(f.statuses.at(-1).phase, "paused")
	assert.equal(f.timers.pending.size, 0)
})

test("authentication failures pause immediately and rate limits use a longer retry delay", async () => {
	for (const status of [401, 403]) {
		let calls = 0
		const f = fixture({
			recognize: async () => {
				calls++
				throw Object.assign(new Error("Sign in again"), { status })
			},
		})
		await f.timers.advance(10_000)
		assert.equal(calls, 1)
		assert.equal(f.errors[0][1], false)
	}
	let calls = 0
	const f = fixture({
		recognize: async () => {
			calls++
			throw Object.assign(new Error("Slow down"), { status: 429 })
		},
	})
	await f.timers.advance(3179)
	assert.equal(calls, 1)
	await f.timers.advance(1)
	assert.equal(calls, 2)
	f.scanner.stop()
})

test("recognition timeout aborts and reports a useful retryable error", async () => {
	const f = fixture({
		requestTimeoutMs: 500,
		recognize: async (_file, signal) =>
			new Promise((_resolve, reject) =>
				signal.addEventListener("abort", () => reject(new Error("aborted")))
			),
	})
	await f.timers.advance(680)
	assert.match(f.errors[0][0].message, /took too long/)
	assert.equal(f.errors[0][1], true)
	f.scanner.stop()
})

test("JPEG capture adapts its resolution, preserves aspect ratio and never upscales", async () => {
	assert.deepEqual(JSON.parse(JSON.stringify(helpers.cameraCaptureSize(4000, 3000))), {
		width: 1440,
		height: 1080,
	})
	assert.deepEqual(JSON.parse(JSON.stringify(helpers.cameraCaptureSize(3000, 4000, 1))), {
		width: 1536,
		height: 2048,
	})
	assert.deepEqual(JSON.parse(JSON.stringify(helpers.cameraCaptureSize(640, 480))), {
		width: 640,
		height: 480,
	})
	let canvas
	const h = load({
		document: {
			createElement: () =>
				(canvas = {
					getContext: () => ({ drawImage() {} }),
					toBlob(callback, mime, quality) {
						assert.equal(mime, "image/jpeg")
						assert.equal(quality, 0.88)
						callback(new Blob(["jpeg"], { type: mime }))
					},
				}),
		},
	})
	const image = await h.captureCameraFrame({ readyState: 2, videoWidth: 4000, videoHeight: 3000 })
	assert.equal(canvas.width, 1440)
	assert.equal(canvas.height, 1080)
	assert.equal(image.type, "image/jpeg")
	assert.ok(image.size)
})
