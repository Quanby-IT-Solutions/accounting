import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const { NextRequest, NextResponse } = require("next/server")
const crypto = require("node:crypto")
const deferred = () => {
	let resolve, reject
	const promise = new Promise((accept, fail) => {
		resolve = accept
		reject = fail
	})
	return { promise, resolve, reject }
}
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
	await new Promise(setImmediate)
}

function route(fetch, session = { user: { id: "test-user" } }, getSession) {
	const module = { exports: {} }
	const timers = new Map(),
		logs = []
	let now = 0,
		nextTimer = 0,
		sessionCalls = 0
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(resolve(root, "apps/web/app/api/ocr/source-document/route.ts"), "utf8"),
			{
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}
		).outputText,
		{
			module,
			exports: module.exports,
			fetch,
			File,
			FormData,
			Response,
			TransformStream,
			AbortController,
			performance: { now: () => now },
			console: { info: value => logs.push(JSON.parse(value)) },
			setTimeout(callback, delay) {
				const id = ++nextTimer
				timers.set(id, { callback, at: now + delay })
				return id
			},
			clearTimeout: id => timers.delete(id),
			require(name) {
				if (name === "node:crypto") return crypto
				if (name === "next/server") return { NextResponse }
				if (name === "@/core/lib/utils") return { getApiUrl: () => "http://backend/api/v1" }
				if (name === "@/services/better-auth/auth-server")
					return {
						getSession: async () => {
							sessionCalls++
							return getSession ? getSession() : session
						},
					}
				throw new Error(`Unexpected import: ${name}`)
			},
		}
	)
	return {
		post: module.exports.POST,
		timers,
		logs,
		get sessionCalls() {
			return sessionCalls
		},
		async advance(ms) {
			now += ms
			for (const [id, timer] of timers)
				if (timer.at <= now) {
					timers.delete(id)
					timer.callback()
				}
			await settle()
		},
	}
}

function form(
	file = new File(["%PDF-1.7\nprivate invoice content"], "private-invoice.pdf", {
		type: "application/pdf",
	})
) {
	const body = new FormData()
	body.set("file", file)
	return body
}
function request(signal, options = {}) {
	return new NextRequest("http://localhost:3001/api/ocr/source-document?type=invoices", {
		method: "POST",
		body: form(),
		signal,
		headers: { cookie: "session=private-cookie" },
		...options,
	})
}
async function streamingRequest(signal) {
	const encoded = new Response(form())
	const bytes = new Uint8Array(await encoded.arrayBuffer())
	let streamController,
		cancellations = 0
	const body = new ReadableStream({
		start(controller) {
			streamController = controller
		},
		cancel() {
			cancellations++
		},
	})
	return {
		request: request(signal, {
			body,
			duplex: "half",
			headers: { "content-type": encoded.headers.get("content-type") },
		}),
		complete() {
			streamController.enqueue(bytes)
			streamController.close()
		},
		get cancellations() {
			return cancellations
		},
	}
}
function assertComplete(fixture, response, expectedStatus) {
	assert.equal(response.status, expectedStatus)
	assert.match(response.headers.get("x-ocr-request-id"), /^[0-9a-f-]{36}$/)
	assert.equal(fixture.timers.size, 0)
	const complete = fixture.logs.at(-1)
	assert.equal(complete.stage, "complete")
	assert.equal(complete.status, expectedStatus)
	assert.equal(complete.id, response.headers.get("x-ocr-request-id"))
}

test("closing a scan aborts the pending backend request and reports cancellation", async () => {
	const abort = new AbortController()
	let upstreamSignal
	const fixture = route(async (_url, options) => {
		upstreamSignal = options.signal
		abort.abort()
		assert.equal(options.signal.aborted, true)
		throw new DOMException("Cancelled", "AbortError")
	})
	const response = await fixture.post(request(abort.signal))
	assert.equal(upstreamSignal.aborted, true)
	assertComplete(fixture, response, 499)
	assert.match((await response.json()).error, /cancelled/)
})

test("normal OCR preserves multipart bytes, backend status, workspace scope and server correlation ID", async () => {
	let upstreamId
	const fixture = route(async (url, options) => {
		assert.equal(url, "http://backend/api/v1/ocr/source-document?type=invoices")
		assert.equal(options.headers.cookie, "session=private-cookie")
		assert.equal(options.headers["x-workspace-company-id"], "company-private")
		assert.equal(options.headers["x-workspace-user-id"], "user-private")
		assert.equal(options.headers["x-workspace-branch-id"], "2")
		assert.equal(options.body.get("file").name, "private-invoice.pdf")
		assert.equal(await options.body.get("file").text(), "%PDF-1.7\nprivate invoice content")
		assert.equal(options.signal.aborted, false)
		upstreamId = options.headers["x-ocr-request-id"]
		assert.notEqual(upstreamId, "untrusted-caller-id")
		return Response.json({ fields: {}, warnings: [] })
	})
	const response = await fixture.post(
		request(undefined, {
			headers: {
				"cookie": "session=private-cookie",
				"x-workspace-company-id": "company-private",
				"x-workspace-user-id": "user-private",
				"x-workspace-branch-id": "2",
				"x-ocr-request-id": "untrusted-caller-id",
			},
		})
	)
	assertComplete(fixture, response, 200)
	assert.equal(response.headers.get("x-ocr-request-id"), upstreamId)
	assert.deepEqual(await response.json(), { fields: {}, warnings: [] })
	assert.deepEqual(
		fixture.logs.map(entry => entry.stage),
		["start", "session", "upload", "backend", "complete"]
	)
	for (const entry of fixture.logs) {
		assert.deepEqual(Object.keys(entry).sort(), ["durationMs", "id", "stage", "status"])
		assert.equal(entry.id, upstreamId)
		assert.ok(Number.isInteger(entry.durationMs) && entry.durationMs >= 0)
	}
	assert.doesNotMatch(JSON.stringify(fixture.logs), /private|untrusted|cookie|invoice\.pdf|fields/)
})

test("OCR still requires authentication before accepting the file", async () => {
	const fixture = route(() => assert.fail("Must not contact the worker"), null)
	assertComplete(fixture, await fixture.post(request()), 401)
})

test("already cancelled scans never look up the session or forward the upload", async () => {
	const abort = new AbortController()
	abort.abort()
	const fixture = route(() => assert.fail("Must not contact backend"))
	const response = await fixture.post(request(abort.signal))
	assertComplete(fixture, response, 499)
	assert.equal(fixture.sessionCalls, 0)
})

test("session lookup is covered by the full request deadline even when it ignores cancellation", async () => {
	const session = deferred()
	const fixture = route(
		() => assert.fail("A timed-out session must never reach backend"),
		undefined,
		() => session.promise
	)
	const pending = fixture.post(request())
	assert.equal(fixture.sessionCalls, 0, "the start log precedes asynchronous session work")
	assert.deepEqual(
		fixture.logs.map(({ stage, status, durationMs }) => ({ stage, status, durationMs })),
		[{ stage: "start", status: 0, durationMs: 0 }]
	)
	await settle()
	assert.equal(fixture.timers.size, 1)
	await fixture.advance(109_999)
	assert.equal(fixture.logs.length, 1)
	await fixture.advance(1)
	const response = await pending
	assertComplete(fixture, response, 504)
	assert.match((await response.json()).error, /verifying your sign-in/)
	assert.equal(fixture.logs[1].stage, "session")
	assert.equal(fixture.logs.at(-1).durationMs, 110_000)
	session.resolve({ user: { id: "late-user" } })
	await settle()
	assert.equal(fixture.logs.length, 3, "a late session cannot restart the request")
})

test("closing during session lookup responds immediately and ignores a late session rejection", async () => {
	const abort = new AbortController(),
		session = deferred()
	const fixture = route(
		() => assert.fail("Cancelled session must not reach backend"),
		undefined,
		() => session.promise
	)
	const pending = fixture.post(request(abort.signal))
	await settle()
	abort.abort()
	const response = await pending
	assertComplete(fixture, response, 499)
	session.reject(new Error("private late session failure"))
	await settle()
	assert.equal(fixture.logs.length, 3)
})

test("a stalled upload reaches the same deadline and cancels the source stream", async () => {
	const upload = await streamingRequest()
	const fixture = route(() => assert.fail("An incomplete upload must not be forwarded"))
	const pending = fixture.post(upload.request)
	await settle()
	await fixture.advance(110_000)
	const response = await pending
	assertComplete(fixture, response, 504)
	assert.match((await response.json()).error, /upload timed out.*connection/)
	assert.equal(fixture.logs.at(-2).stage, "upload")
	assert.equal(upload.cancellations, 1)
})

test("closing during multipart upload cancels parsing without misreporting a malformed file", async () => {
	const abort = new AbortController(),
		upload = await streamingRequest(abort.signal)
	const fixture = route(() => assert.fail("Cancelled upload must not reach backend"))
	const pending = fixture.post(upload.request)
	await settle()
	abort.abort()
	const response = await pending
	await settle()
	assertComplete(fixture, response, 499)
	assert.match((await response.json()).error, /cancelled/)
	assert.equal(upload.cancellations, 1)
})

test("session, upload and backend share one cumulative 110-second budget", async () => {
	const session = deferred(),
		backend = deferred(),
		upload = await streamingRequest()
	let signal
	const fixture = route(
		(_url, options) => {
			signal = options.signal
			return backend.promise
		},
		undefined,
		() => session.promise
	)
	const pending = fixture.post(upload.request)
	await settle()
	await fixture.advance(40_000)
	session.resolve({ user: { id: "test-user" } })
	await settle()
	await fixture.advance(40_000)
	upload.complete()
	await settle()
	assert.equal(signal?.aborted, false)
	await fixture.advance(29_999)
	assert.equal(signal.aborted, false)
	await fixture.advance(1)
	const response = await pending
	assertComplete(fixture, response, 504)
	assert.equal(signal.aborted, true)
	assert.match((await response.json()).error, /reading the document/)
	assert.deepEqual(
		fixture.logs.map(({ stage, durationMs }) => [stage, durationMs]),
		[
			["start", 0],
			["session", 40_000],
			["upload", 40_000],
			["backend", 30_000],
			["complete", 110_000],
		]
	)
	backend.resolve(Response.json({ fields: { late: "private result" } }))
	await settle()
	assert.equal(fixture.logs.length, 5)
})

test("a backend response with a stalled body cannot outlive the request budget", async () => {
	const body = deferred()
	let signal
	const fixture = route(async (_url, options) => {
		signal = options.signal
		return {
			status: 200,
			headers: new Headers({ "content-type": "application/json" }),
			text: () => body.promise,
		}
	})
	const pending = fixture.post(request())
	await settle()
	await fixture.advance(110_000)
	const response = await pending
	assertComplete(fixture, response, 504)
	assert.equal(signal.aborted, true)
	body.reject(new Error("private late body error"))
	await settle()
	assert.equal(fixture.logs.at(-1).status, 504)
})

test("session failures are sanitized and backend errors preserve their original status", async () => {
	const unavailable = route(
		() => assert.fail("Do not forward an unauthenticated request"),
		undefined,
		async () => {
			throw new Error("private session/DB diagnostic")
		}
	)
	const sessionResponse = await unavailable.post(request())
	assertComplete(unavailable, sessionResponse, 503)
	assert.match(
		(await sessionResponse.json()).error,
		/Sign-in verification is temporarily unavailable/
	)
	assert.doesNotMatch(JSON.stringify(unavailable.logs), /private|diagnostic/)
	const rejected = route(async () => Response.json({ message: "Use one page." }, { status: 422 }))
	const backendResponse = await rejected.post(request())
	assertComplete(rejected, backendResponse, 422)
	assert.deepEqual(await backendResponse.json(), { message: "Use one page." })
})

test("authentication, multipart, MIME and 5 MB validation still prevent backend requests", async () => {
	const duplicate = form()
	duplicate.append("file", new File(["x"], "second.pdf", { type: "application/pdf" }))
	const extra = form()
	extra.set("unsafe", "extra-field")
	const cases = [
		[{ headers: { "content-type": "application/json" }, body: "{}" }, 415],
		[
			{
				headers: {
					"content-type": "multipart/form-data; boundary=test",
					"content-length": String(5 * 1024 * 1024 + 64 * 1024 + 1),
				},
				body: "",
			},
			413,
		],
		[
			{
				body: form(
					new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.pdf", { type: "application/pdf" })
				),
			},
			413,
		],
		[{ body: form(new File(["x"], "file.txt", { type: "text/plain" })) }, 415],
		[{ body: form(new File([], "empty.pdf", { type: "application/pdf" })) }, 400],
		[{ body: duplicate }, 400],
		[{ body: extra }, 400],
	]
	for (const [options, status] of cases) {
		const fixture = route(() => assert.fail("Invalid uploads must not reach backend"))
		assertComplete(fixture, await fixture.post(request(undefined, options)), status)
	}
})

test("the byte-stream limit is enforced without trusting Content-Length", async () => {
	let cancellations = 0
	const body = new ReadableStream({
		start(controller) {
			controller.enqueue(new Uint8Array(5 * 1024 * 1024 + 64 * 1024 + 1))
		},
		cancel() {
			cancellations++
		},
	})
	const fixture = route(() => assert.fail("Oversized streamed upload must not reach backend"))
	const response = await fixture.post(
		request(undefined, {
			body,
			duplex: "half",
			headers: { "content-type": "multipart/form-data; boundary=test" },
		})
	)
	assertComplete(fixture, response, 413)
	await settle()
	assert.equal(cancellations, 1)
})

test("request IDs are generated independently for each scan, including early validation errors", async () => {
	const fixture = route(() => assert.fail("Unsupported type must not reach backend"))
	const first = request(),
		second = request()
	first.nextUrl.searchParams.set("type", "unsupported")
	second.nextUrl.searchParams.set("type", "unsupported")
	const a = await fixture.post(first),
		b = await fixture.post(second)
	assert.equal(a.status, 400)
	assert.equal(b.status, 400)
	assert.notEqual(a.headers.get("x-ocr-request-id"), b.headers.get("x-ocr-request-id"))
	assert.equal(fixture.sessionCalls, 0)
	assert.equal(fixture.timers.size, 0)
})
