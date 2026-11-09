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

test("two unreadable captures pause with manual guidance instead of polling the same invoice forever", async () => {
	const f = fixture({ onResult: () => false })
	await f.timers.advance(3000)
	assert.deepEqual(f.captures, [0, 1])
	assert.equal(f.requests.length, 2)
	assert.equal(f.statuses.at(-1).phase, "paused")
	assert.match(f.statuses.at(-1).message, /two automatic reads.*manually/)
	assert.equal(f.timers.pending.size, 0)
	f.setFrame(frame(1))
	await f.timers.advance(5000)
	assert.equal(f.requests.length, 2)
})

test("changed invoice views can retry before pausing but unreadable automatic results remain bounded", async () => {
	const f = fixture({ onResult: () => false })
	await f.timers.advance(1300)
	assert.equal(f.requests.length, 2)
	f.setFrame(frame(1))
	await f.timers.advance(5000)
	assert.equal(f.requests.length, 4)
	assert.equal(f.statuses.at(-1).phase, "paused")
	assert.match(f.statuses.at(-1).message, /Capture a sharp photo manually/)
	assert.equal(f.timers.pending.size, 0)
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
	assert.ok(
		f.statuses.some(
			status =>
				status.phase === "retrying" && /Temporarily unavailable.*manually/.test(status.message)
		)
	)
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

test("recognition timeout aborts and pauses instead of immediately repeating the full timeout", async () => {
	const f = fixture({
		requestTimeoutMs: 500,
		recognize: async (_file, signal) =>
			new Promise((_resolve, reject) =>
				signal.addEventListener("abort", () => reject(new Error("aborted")))
			),
	})
	await f.timers.advance(680)
	assert.match(f.errors[0][0].message, /took too long/)
	assert.equal(f.errors[0][1], false)
	f.scanner.stop()
})

test("JPEG capture starts at the worker useful resolution, preserves aspect ratio and never upscales", async () => {
	assert.deepEqual(JSON.parse(JSON.stringify(helpers.cameraCaptureSize(4000, 3000))), {
		width: 2500,
		height: 1875,
	})
	assert.deepEqual(JSON.parse(JSON.stringify(helpers.cameraCaptureSize(3000, 4000, 1))), {
		width: 1875,
		height: 2500,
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
						assert.equal(quality, 0.95)
						callback(new Blob(["jpeg"], { type: mime }))
					},
				}),
		},
	})
	const image = await h.captureCameraFrame({ readyState: 2, videoWidth: 4000, videoHeight: 3000 })
	assert.equal(canvas.width, 2500)
	assert.equal(canvas.height, 1875)
	assert.equal(image.type, "image/jpeg")
	assert.ok(image.size)
})

function sparsePaperFrame(horizontal = false) {
	const width = 240,
		height = 320
	const data = new Uint8ClampedArray(width * height * 4)
	data.fill(255)
	for (let at = 40; at < 190; at++) {
		const index = horizontal ? 100 * width + at : at * width + 60
		data.set([70, 70, 70, 255], index * 4)
	}
	return { data, width, height }
}

test("sparse dark strokes on near-white portrait paper are not rejected as glare or an empty page", async () => {
	for (const horizontal of [false, true])
		assert.equal(helpers.assessCameraFrame(sparsePaperFrame(horizontal)).usable, true)
	const f = fixture()
	f.setFrame(sparsePaperFrame())
	await f.timers.advance(180)
	assert.equal(f.requests.length, 1)
	assert.equal(f.results.length, 1)
})

test("a missing preview or unsuitable frame pauses automatic scanning after a bounded wait", async () => {
	for (const sampled of [null, frame(130)]) {
		const f = fixture()
		f.setFrame(sampled)
		await f.timers.advance(21_000)
		assert.equal(f.requests.length, 0)
		assert.equal(f.statuses.at(-1).phase, "paused")
		assert.match(f.statuses.at(-1).message, /Capture a photo manually/)
		assert.equal(f.timers.pending.size, 0)
	}
})

test("a recognition implementation ignoring abort still times out and a late result is discarded", async () => {
	const late = deferred()
	let signal
	const f = fixture({
		requestTimeoutMs: 500,
		recognize: (_file, current) => {
			signal = current
			return late.promise
		},
	})
	await f.timers.advance(680)
	assert.equal(signal.aborted, true)
	assert.equal(f.errors.length, 1)
	assert.match(f.errors[0][0].message, /took too long/)
	assert.match(f.statuses.at(-1).message, /took too long.*capture manually/)
	late.resolve({ readable: true })
	await settle()
	assert.equal(f.results.length, 0)
	f.scanner.stop()
	assert.equal(f.timers.pending.size, 0)
})

test("a capture implementation that never completes has a bounded failure path without an OCR request", async () => {
	const f = fixture({ capture: () => new Promise(() => {}) })
	await f.timers.advance(10_180)
	assert.equal(f.requests.length, 0)
	assert.equal(f.errors.length, 1)
	assert.match(f.errors[0][0].message, /Capturing the photo took too long/)
	f.scanner.stop()
	assert.equal(f.timers.pending.size, 0)
})

test("the local stability sampler keeps 320 pixels of portrait detail and preserves smaller native frames", () => {
	let canvas
	const h = load({
		document: {
			createElement: () =>
				(canvas = {
					getContext: (_kind, options) => {
						assert.equal(options.willReadFrequently, true)
						return {
							drawImage() {},
							getImageData: () => ({
								width: canvas.width,
								height: canvas.height,
								data: new Uint8ClampedArray(canvas.width * canvas.height * 4),
							}),
						}
					},
				}),
		},
	})
	const video = { readyState: 2, videoWidth: 3000, videoHeight: 4000 }
	const sample = h.createCameraFrameSampler(video)
	assert.equal(sample().width, 240)
	assert.equal(sample().height, 320)
	video.videoWidth = 80
	video.videoHeight = 100
	assert.equal(sample().width, 80)
	assert.equal(sample().height, 100)
})

test("manual frame capture bypasses local readability checks and reports supported browser PNG fallback honestly", async () => {
	assert.equal(helpers.assessCameraFrame(frame(130)).usable, false)
	const h = load({
		document: {
			createElement: () => ({
				getContext: () => ({ drawImage() {} }),
				toBlob: callback => callback(new Blob(["png"], { type: "image/png" })),
			}),
		},
	})
	const image = await h.captureCameraFrame({ readyState: 2, videoWidth: 640, videoHeight: 480 }, 1)
	assert.equal(image.type, "image/png")
	assert.match(image.name, /\.png$/)
	assert.ok(image.size)
})

test("capture preserves dimensions before bounded compression and rejects persistent image-size overflow", async () => {
	const large = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/jpeg" })
	for (const remainsLarge of [false, true]) {
		const encodings = []
		let canvas
		const h = load({
			document: {
				createElement: () =>
					(canvas = {
						getContext: () => ({ drawImage() {} }),
						toBlob(callback, _mime, quality) {
							encodings.push({ width: canvas.width, height: canvas.height, quality })
							callback(
								encodings.length === 1 || remainsLarge
									? large
									: new Blob(["jpeg"], { type: "image/jpeg" })
							)
						},
					}),
			},
		})
		const capture = h.captureCameraFrame({ readyState: 2, videoWidth: 4000, videoHeight: 3000 })
		if (remainsLarge) {
			await assert.rejects(capture, /exceeds 5 MB/)
			assert.deepEqual(
				encodings.map(item => [item.width, item.height]),
				[
					[2500, 1875],
					[2500, 1875],
					[2000, 1500],
					[1600, 1200],
				]
			)
		} else {
			const image = await capture
			assert.ok(image.size <= 5 * 1024 * 1024)
			assert.deepEqual(encodings, [
				{ width: 2500, height: 1875, quality: 0.95 },
				{ width: 2500, height: 1875, quality: 0.9 },
			])
		}
	}
})

test("manual encoding failures and callbacks that never arrive produce a clear finite error", async () => {
	const timers = clock()
	const h = load({
		setTimeout: timers.schedule,
		clearTimeout: timers.cancel,
		document: { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob() {} }) },
	})
	const rejected = assert.rejects(
		h.captureCameraFrame({ readyState: 2, videoWidth: 640, videoHeight: 480 }),
		/Capturing the photo took too long/
	)
	await timers.advance(10_000)
	await rejected
	assert.equal(timers.pending.size, 0)
	for (const value of [null, new Blob()]) {
		const bad = load({
			document: {
				createElement: () => ({
					getContext: () => ({ drawImage() {} }),
					toBlob: callback => callback(value),
				}),
			},
		})
		await assert.rejects(
			bad.captureCameraFrame({ readyState: 2, videoWidth: 640, videoHeight: 480 }),
			/Could not capture/
		)
	}
	for (const [width, height] of [
		[0, 100],
		[NaN, 100],
		[100, Infinity],
	])
		assert.throws(() => helpers.cameraCaptureSize(width, height), /unavailable/)
})

test("permanent HTTP failures and exhausted timeouts do not automatically repeat expensive recognition", async () => {
	for (const status of [400, 408, 413, 415, 422, 500, 504]) {
		let calls = 0
		const f = fixture({
			recognize: async () => {
				calls++
				throw Object.assign(new Error("Choose a clearer supported invoice"), { status })
			},
		})
		await f.timers.advance(30_000)
		assert.equal(calls, 1, String(status))
		assert.equal(f.errors[0][1], false)
		assert.equal(f.statuses.at(-1).phase, "paused")
		assert.equal(f.timers.pending.size, 0)
	}
})
