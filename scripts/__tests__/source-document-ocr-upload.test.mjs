import assert from "node:assert/strict"
import { createHash, webcrypto } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const deferred = () => {
	let resolve
	const promise = new Promise(yes => {
		resolve = yes
	})
	return { promise, resolve }
}
const settle = async () => {
	for (let n = 0; n < 20; n++) await Promise.resolve()
	await new Promise(setImmediate)
}
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const base = "/api/v1/ocr/uploads"
const chunkBytes = 3072

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			Uint8Array,
			TextEncoder,
			DOMException,
			AbortController,
			File,
			Date,
			btoa,
			crypto: webcrypto,
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected OCR upload import ${name}`)
			},
		}
	)
	return module.exports
}
const protocol = load("packages/contracts/src/ocr-upload.ts")
const mapping = load("apps/web/features/source-document-ocr/lib/invoice-ocr-mapping.ts")
const ocrClient = load("apps/web/features/source-document-ocr/lib/ocr-client.ts", {
	"./invoice-ocr-mapping": mapping,
})

function fixture({ handle, stream, crypto = webcrypto, ticket: changeTicket } = {}) {
	const requests = [],
		progress = [],
		uploads = new Map()
	let nextUpload = 0
	const fetch = async (url, options) => {
		const body = options.body === undefined ? undefined : JSON.parse(options.body)
		assert.ok(
			new TextEncoder().encode(options.body ?? "").byteLength <= 4266,
			"every request body stays below the proven body-size gate"
		)
		const request = { url, options, body }
		requests.push(request)
		if (handle) {
			const custom = await handle(request, requests)
			if (custom !== undefined) return custom
		}
		if (options.method === "DELETE") return Response.json({ cancelled: true })
		if (url === base) {
			const uploadId = uuid(++nextUpload)
			uploads.set(uploadId, { metadata: body, parts: new Map() })
			const ticket = {
				uploadId,
				chunkBytes,
				totalParts: Math.ceil(body.size / chunkBytes),
				expiresAt: "2001-01-01T00:05:00.000Z",
			}
			return Response.json(changeTicket ? changeTicket(ticket) : ticket)
		}
		const match = url.match(/^\/api\/v1\/ocr\/uploads\/([^/]+)\/(?:parts\/(\d+)|(process))$/)
		assert.ok(match, `only the agreed OCR routes are used: ${url}`)
		const upload = uploads.get(match[1])
		assert.ok(upload)
		if (match[2] !== undefined) {
			const index = Number(match[2]),
				bytes = Buffer.from(body.data, "base64")
			assert.equal(bytes.toString("base64"), body.data)
			assert.ok(bytes.length <= chunkBytes)
			if (upload.parts.has(index)) assert.deepEqual(upload.parts.get(index), bytes)
			upload.parts.set(index, bytes)
			return Response.json({ received: true })
		}
		assert.deepEqual(body, {})
		assert.equal(upload.parts.size, Math.ceil(upload.metadata.size / chunkBytes))
		upload.bytes = Buffer.concat(
			Array.from({ length: upload.parts.size }, (_, index) => upload.parts.get(index))
		)
		assert.equal(upload.bytes.length, upload.metadata.size)
		assert.equal(createHash("sha256").update(upload.bytes).digest("hex"), upload.metadata.sha256)
		return Response.json({
			documentType: upload.metadata.documentType,
			fields: { invoice_number: { value: "SYNTHETIC-1" } },
		})
	}
	const transport = load(
		"apps/web/features/source-document-ocr/lib/ocr-upload.ts",
		{
			"@repo/contracts": protocol,
			"./ocr-client": ocrClient,
			"./ocr-stream": {
				streamOcrUpload: async (ticket, bytes, signal, onProgress) =>
					stream ? stream({ ticket, bytes, signal, onProgress, uploads }) : false,
			},
		},
		{ fetch, crypto }
	)
	return {
		requests,
		progress,
		uploads,
		upload(file, signal = new AbortController().signal) {
			return transport.uploadOcrDocument("invoices", file, signal, value => progress.push(value))
		},
	}
}
function file(size = chunkBytes * 7 + 17, options = {}) {
	const bytes = Uint8Array.from({ length: size }, (_, index) => index % 251)
	return new File([bytes], "original-invoice.png", { type: "image/png", ...options })
}
function parts(f) {
	return f.requests.filter(request => request.url.includes("/parts/"))
}
function processes(f) {
	return f.requests.filter(request => request.url.endsWith("/process"))
}
function deletes(f) {
	return f.requests.filter(request => request.options.method === "DELETE")
}

// Synthetic bytes only: no recognition service or accounting API is contacted.
test("four bounded workers preserve original bytes, SHA256 and deterministic part order despite out-of-order acknowledgements", async () => {
	const gates = Array.from({ length: 4 }, deferred),
		completed = []
	let active = 0,
		maximum = 0
	const f = fixture({
		handle: async request => {
			if (!request.url.includes("/parts/")) return
			const index = Number(request.url.split("/").at(-1))
			active++
			maximum = Math.max(maximum, active)
			if (index < 4) await gates[index].promise
			completed.push(index)
			active--
		},
	})
	const original = file()
	const pending = f.upload(original)
	while (parts(f).length < 4) await settle()
	for (const index of [3, 2, 1, 0]) gates[index].resolve()
	const result = await pending
	await settle()
	assert.equal(maximum, 4)
	assert.deepEqual(completed.slice(0, 4), [3, 2, 1, 0])
	assert.equal(result.documentType, "invoices")
	const source = f.uploads.get(uuid(1))
	assert.deepEqual(source.bytes, Buffer.from(await original.arrayBuffer()))
	assert.equal(source.metadata.filename, original.name)
	assert.equal(source.metadata.contentType, original.type)
	assert.equal(
		source.metadata.sha256,
		createHash("sha256")
			.update(Buffer.from(await original.arrayBuffer()))
			.digest("hex")
	)
	assert.deepEqual(
		parts(f).map(request => Number(request.url.split("/").at(-1))),
		[0, 1, 2, 3, 4, 5, 6, 7]
	)
	assert.equal(processes(f).length, 1)
	assert.equal(deletes(f).length, 0, "successful process already releases the server buffer")
	assert.equal(f.progress[0].phase, "uploading")
	assert.equal(f.progress[0].percent, 0)
	assert.equal(f.progress.at(-2).percent, 100)
	assert.equal(f.progress.at(-1).phase, "reading")
	assert.ok(
		f.progress.every(
			(entry, index) => index === 0 || entry.percent >= f.progress[index - 1].percent
		)
	)
	for (const request of f.requests) {
		assert.equal(request.options.credentials, "same-origin")
		assert.equal(request.options.headers["Content-Type"], "application/json")
		assert.equal(request.options.cache, "no-store")
		assert.ok(!(request.options.body instanceof FormData))
	}
})

test("a maximum 5 MiB source stays byte-identical and every JSON body stays under 4266 bytes", async () => {
	const f = fixture(),
		original = file(protocol.OCR_UPLOAD_MAX_FILE_BYTES)
	await f.upload(original)
	assert.equal(parts(f).length, Math.ceil(original.size / chunkBytes))
	assert.equal(f.uploads.get(uuid(1)).bytes.compare(Buffer.from(await original.arrayBuffer())), 0)
	assert.equal(processes(f).length, 1)
})

test("a successful binary stream uses only metadata and one process HTTP request, preserving original bytes", async () => {
	const f = fixture({
		stream: async ({ ticket, bytes, onProgress, uploads }) => {
			const upload = uploads.get(ticket.uploadId)
			for (let index = 0; index < ticket.totalParts; index++)
				upload.parts.set(
					index,
					Buffer.from(bytes.subarray(index * chunkBytes, (index + 1) * chunkBytes))
				)
			onProgress(bytes.length)
			return true
		},
	})
	const original = file(300_007)
	await f.upload(original)
	assert.equal(parts(f).length, 0, "the fast path does not make per-part HTTP calls")
	assert.equal(f.requests.length, 2)
	assert.equal(processes(f).length, 1)
	assert.deepEqual(f.uploads.get(uuid(1)).bytes, Buffer.from(await original.arrayBuffer()))
})

test("an interrupted stream resumes through idempotent HTTP parts on the same ticket without regressing progress", async () => {
	let streamCalls = 0
	const f = fixture({
		stream: async ({ ticket, bytes, onProgress, uploads }) => {
			streamCalls++
			const upload = uploads.get(ticket.uploadId)
			for (let index = 0; index < 4; index++)
				upload.parts.set(
					index,
					Buffer.from(bytes.subarray(index * chunkBytes, (index + 1) * chunkBytes))
				)
			onProgress(chunkBytes * 4)
			return false
		},
	})
	const original = file()
	await f.upload(original)
	assert.equal(streamCalls, 1)
	assert.equal(f.requests.filter(request => request.url === base).length, 1)
	assert.equal(parts(f).length, 8)
	assert.equal(processes(f).length, 1)
	assert.equal(deletes(f).length, 0)
	assert.deepEqual(f.uploads.get(uuid(1)).bytes, Buffer.from(await original.arrayBuffer()))
	assert.ok(
		f.progress.every(
			(value, index) => index === 0 || value.percent >= f.progress[index - 1].percent
		)
	)
})

test("cancelling during the stream does not fall back or process a late successful transfer", async () => {
	const reply = deferred(),
		controller = new AbortController()
	let started = false
	const f = fixture({
		stream: async () => {
			started = true
			return reply.promise
		},
	})
	const pending = f.upload(file(), controller.signal)
	while (!started) await settle()
	controller.abort()
	await assert.rejects(pending, { name: "AbortError" })
	reply.resolve(true)
	await settle()
	assert.equal(parts(f).length, 0)
	assert.equal(processes(f).length, 0)
	assert.equal(deletes(f).length, 1)
})

test("metadata normalization changes only missing transport MIME, never file bytes", async () => {
	const f = fixture()
	const original = new File([new Uint8Array([0, 255, 10, 0])], "ORIGINAL.PDF", {
		type: "application/octet-stream",
	})
	await f.upload(original)
	assert.equal(f.requests[0].body.contentType, "application/pdf")
	assert.equal(f.requests[0].body.filename, "ORIGINAL.PDF")
	assert.deepEqual(f.uploads.get(uuid(1)).bytes, Buffer.from([0, 255, 10, 0]))
})

test("invalid or overlong files fail before any HTTP call", async () => {
	for (const original of [
		file(0),
		file(protocol.OCR_UPLOAD_MAX_FILE_BYTES + 1),
		file(1, { type: "image/heic" }),
		new File(["x"], "x".repeat(5000) + ".png", { type: "image/png" }),
	]) {
		const f = fixture()
		await assert.rejects(f.upload(original), /empty|5 MB|JPEG|metadata is too long/)
		assert.equal(f.requests.length, 0)
	}
	const f = fixture({ crypto: {} })
	await assert.rejects(f.upload(file(1)), /HTTPS or localhost/)
	assert.equal(f.requests.length, 0)
})

test("all ticket fields are checked before chunks and valid IDs are cleaned on malformed tickets", async () => {
	for (const change of [
		ticket => ({ ...ticket, uploadId: "../other" }),
		ticket => ({ ...ticket, chunkBytes: 999999 }),
		ticket => ({ ...ticket, totalParts: 0 }),
		ticket => ({ ...ticket, expiresAt: "not-a-date" }),
	]) {
		const f = fixture({ ticket: change })
		await assert.rejects(f.upload(file(1)), /session was invalid/)
		await settle()
		assert.equal(parts(f).length, 0)
		assert.equal(processes(f).length, 0)
		assert.equal(deletes(f).length, change({ uploadId: uuid(1) }).uploadId === "../other" ? 0 : 1)
	}
})

test("a phone clock does not reject the server's otherwise valid ISO expiry", async () => {
	const f = fixture()
	await f.upload(file(1))
	assert.equal(processes(f).length, 1)
})

test("already cancelled and hashing-stage cancellation do not initialize an upload", async () => {
	const aborted = new AbortController()
	aborted.abort()
	const immediate = fixture()
	await assert.rejects(immediate.upload(file(1), aborted.signal), { name: "AbortError" })
	assert.equal(immediate.requests.length, 0)
	const digest = deferred(),
		controller = new AbortController()
	const f = fixture({ crypto: { subtle: { digest: () => digest.promise } } })
	const pending = f.upload(file(1), controller.signal)
	await settle()
	controller.abort()
	await assert.rejects(pending, { name: "AbortError" })
	digest.resolve(new Uint8Array(32).buffer)
	await settle()
	assert.equal(f.requests.length, 0)
})

test("a late init ticket after cancellation is cleaned without reusing the aborted signal", async () => {
	const init = deferred(),
		controller = new AbortController()
	const f = fixture({ handle: request => (request.url === base ? init.promise : undefined) })
	const pending = f.upload(file(1), controller.signal)
	while (!f.requests.length) await settle()
	controller.abort()
	await assert.rejects(pending, { name: "AbortError" })
	init.resolve(
		Response.json({
			uploadId: uuid(90),
			chunkBytes,
			totalParts: 1,
			expiresAt: "2026-11-09T00:05:00.000Z",
		})
	)
	await settle()
	assert.equal(parts(f).length, 0)
	assert.equal(processes(f).length, 0)
	assert.equal(deletes(f).length, 1)
	assert.equal(deletes(f)[0].url, `${base}/${uuid(90)}`)
	assert.equal(deletes(f)[0].options.signal, undefined)
	assert.equal(deletes(f)[0].options.keepalive, true)
})

test("one failed chunk aborts peer workers, preserves the original error and never processes incomplete data", async () => {
	const gate = deferred()
	const f = fixture({
		handle: async request => {
			if (!request.url.includes("/parts/")) return
			if (request.url.endsWith("/0")) {
				await gate.promise
				return Response.json({ message: "Source rejected." }, { status: 413 })
			}
			return new Promise(() => {}) // Deliberately ignores abort; client must still settle.
		},
	})
	const pending = f.upload(file())
	while (parts(f).length < 4) await settle()
	gate.resolve()
	await assert.rejects(
		pending,
		error => error.status === 413 && /Source rejected/.test(error.message)
	)
	await settle()
	assert.equal(parts(f).length, 4)
	assert.ok(parts(f).every(request => request.options.signal.aborted))
	assert.equal(processes(f).length, 0)
	assert.equal(deletes(f).length, 1)
	assert.equal(deletes(f)[0].options.signal, undefined)
})

test("external cancellation aborts all chunk workers and discards their late acknowledgements", async () => {
	const gates = [],
		controller = new AbortController()
	const f = fixture({
		handle: request => {
			if (!request.url.includes("/parts/")) return
			const gate = deferred()
			gates.push(gate)
			return gate.promise
		},
	})
	const pending = f.upload(file(), controller.signal)
	while (gates.length < 4) await settle()
	controller.abort()
	await assert.rejects(pending, { name: "AbortError" })
	const reported = f.progress.length
	for (const gate of gates) gate.resolve(Response.json({ received: true }))
	await settle()
	assert.equal(f.progress.length, reported)
	assert.equal(processes(f).length, 0)
	assert.equal(parts(f).length, 4)
	assert.equal(deletes(f).length, 1)
})

test("processing cancellation cannot return a late recognition result", async () => {
	const process = deferred(),
		controller = new AbortController()
	const f = fixture({
		handle: request => (request.url.endsWith("/process") ? process.promise : undefined),
	})
	const pending = f.upload(file(1), controller.signal)
	while (!processes(f).length) await settle()
	controller.abort()
	await assert.rejects(pending, { name: "AbortError" })
	process.resolve(Response.json({ fields: { private: "late result" } }))
	await settle()
	assert.equal(processes(f).length, 1)
	assert.equal(deletes(f).length, 1)
})

test("init authentication failures stop without chunks, and retry uses a fresh deterministic session", async () => {
	const denied = fixture({
		handle: request =>
			request.url === base ? Response.json({ message: "Sign in." }, { status: 401 }) : undefined,
	})
	await assert.rejects(denied.upload(file(1)), error => error.status === 401)
	assert.equal(parts(denied).length, 0)
	assert.equal(deletes(denied).length, 0)
	let fail = true
	const f = fixture({
		handle: request => {
			if (fail && request.url.includes("/parts/"))
				return Response.json({ message: "Temporary part failure." }, { status: 503 })
		},
	})
	await assert.rejects(f.upload(file(1)), error => error.status === 503)
	fail = false
	await f.upload(file(1))
	await settle()
	assert.deepEqual(
		parts(f).map(request => request.url),
		[`${base}/${uuid(1)}/parts/0`, `${base}/${uuid(2)}/parts/0`]
	)
	assert.deepEqual(
		processes(f).map(request => request.url),
		[`${base}/${uuid(2)}/process`]
	)
	assert.equal(deletes(f).length, 1)
})
