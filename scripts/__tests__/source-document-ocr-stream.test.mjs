import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const protocol = {
	OCR_UPLOAD_CHUNK_BYTES: 3072,
	OCR_UPLOAD_CONCURRENCY: 4,
	OCR_UPLOAD_SOCKET_NAMESPACE: "/ocr",
	OCR_UPLOAD_SOCKET_PART_EVENT: "ocr:part",
	OCR_UPLOAD_SOCKET_PARTS_PER_FRAME: 4,
	OCR_UPLOAD_SOCKET_READY_EVENT: "ocr.ready",
}
const settle = async () => {
	for (let count = 0; count < 20; count++) await Promise.resolve()
}
const ticket = { uploadId: "00000000-0000-4000-8000-000000000001" }

function fixture({ ready = true, window = true } = {}) {
	const frames = [],
		progress = [],
		timers = new Map()
	let ioOptions,
		ioUrl,
		nextTimer = 0
	class Connection extends EventEmitter {
		connected = false
		disconnects = 0
		connect() {
			this.connected = true
			this.server("connect")
			if (ready) this.server("ocr.ready")
			return this
		}
		emit(event, packet, ack) {
			assert.equal(event, "ocr:part")
			frames.push({ packet, ack })
			return this
		}
		server(event, payload) {
			return super.emit(event, payload)
		}
		disconnect() {
			this.disconnects++
			this.connected = false
			this.server("disconnect", "io client disconnect")
			return this
		}
	}
	const socket = new Connection(),
		module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/features/source-document-ocr/lib/ocr-stream.ts"),
				"utf8"
			),
			{
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}
		).outputText,
		{
			module,
			exports: module.exports,
			Uint8Array,
			AbortController,
			DOMException,
			...(window ? { window: { location: { origin: "https://accounting.example.test" } } } : {}),
			setTimeout(callback) {
				const id = ++nextTimer
				timers.set(id, callback)
				return id
			},
			clearTimeout(id) {
				timers.delete(id)
			},
			require(name) {
				if (name === "@repo/contracts") return protocol
				if (name === "socket.io-client")
					return {
						io(url, options) {
							ioUrl = url
							ioOptions = options
							return socket
						},
					}
				throw new Error(`Unexpected import ${name}`)
			},
		}
	)
	return {
		frames,
		progress,
		socket,
		timers,
		get options() {
			return ioOptions
		},
		get url() {
			return ioUrl
		},
		expire() {
			for (const callback of [...timers.values()]) callback()
		},
		stream(bytes, signal = new AbortController().signal) {
			return module.exports.streamOcrUpload(ticket, bytes, signal, value => progress.push(value))
		},
	}
}

test("one WebSocket connection transports exact original bytes in bounded binary frames with four acknowledgements in flight", async () => {
	const f = fixture(),
		bytes = Uint8Array.from({ length: 200_009 }, (_, index) => index % 251)
	const pending = f.stream(bytes)
	await settle()
	assert.equal(f.url, "https://accounting.example.test/ocr")
	assert.deepEqual(Array.from(f.options.transports), ["websocket"])
	assert.equal(f.options.forceNew, true)
	assert.equal(f.options.reconnection, false)
	assert.equal(f.options.withCredentials, true)
	assert.equal(f.options.autoConnect, false)
	assert.equal(f.frames.length, 4)
	let acknowledged = 0,
		rounds = 0
	while (acknowledged < Math.ceil(bytes.length / 12288)) {
		const batch = f.frames.slice(acknowledged)
		assert.ok(batch.length <= 4)
		for (const frame of [...batch].reverse()) frame.ack({ ok: true })
		acknowledged += batch.length
		rounds++
		await settle()
	}
	assert.equal(await pending, true)
	assert.equal(f.frames.length, Math.ceil(bytes.length / 12288))
	assert.equal(rounds, Math.ceil(Math.ceil(bytes.length / 12288) / 4))
	assert.ok(
		rounds < Math.ceil(Math.ceil(bytes.length / 3072) / 4),
		"high-RTT transfers require fewer acknowledgement rounds"
	)
	const restored = new Uint8Array(bytes.length)
	for (const { packet } of f.frames) {
		assert.equal(packet.uploadId, ticket.uploadId)
		assert.ok(packet.data instanceof ArrayBuffer)
		assert.ok(packet.data.byteLength <= 12288)
		restored.set(new Uint8Array(packet.data), packet.index * 3072)
	}
	assert.deepEqual(restored, bytes)
	assert.equal(f.progress.at(-1), bytes.length)
	assert.ok(f.progress.every((value, index) => index === 0 || value > f.progress[index - 1]))
	assert.equal(f.socket.disconnects, 1)
	assert.equal(f.socket.eventNames().length, 0)
	assert.equal(f.timers.size, 0)
})

test("sending waits for authenticated ocr.ready rather than the raw socket connect event", async () => {
	const f = fixture({ ready: false }),
		pending = f.stream(new Uint8Array(100))
	await settle()
	assert.equal(f.frames.length, 0)
	f.socket.server("ocr.ready")
	await settle()
	assert.equal(f.frames.length, 1)
	f.frames[0].ack({ ok: true })
	assert.equal(await pending, true)
})

test("unavailable and expired connections return to the HTTP fallback without sending data", async () => {
	for (const reason of ["connect_error", "disconnect", "timeout"]) {
		const f = fixture({ ready: false }),
			pending = f.stream(new Uint8Array(100))
		await settle()
		if (reason === "timeout") f.expire()
		else f.socket.server(reason)
		assert.equal(await pending, false)
		assert.equal(f.frames.length, 0)
		assert.equal(f.timers.size, 0)
		assert.equal(f.socket.eventNames().length, 0)
	}
})

test("a failed, malformed, disconnected or timed-out frame stops peers and falls back once", async () => {
	for (const reason of ["rejected", "malformed", "disconnect", "timeout"]) {
		const f = fixture(),
			pending = f.stream(new Uint8Array(100_000))
		await settle()
		assert.equal(f.frames.length, 4)
		if (reason === "rejected") f.frames[0].ack({ ok: false, status: 403 })
		else if (reason === "malformed") f.frames[0].ack({ received: true })
		else if (reason === "disconnect") f.socket.server("disconnect")
		else f.expire()
		assert.equal(await pending, false)
		for (const frame of f.frames) frame.ack({ ok: true })
		await settle()
		assert.equal(f.frames.length, 4)
		assert.equal(f.progress.length, 0)
		assert.equal(f.timers.size, 0)
		assert.equal(f.socket.eventNames().length, 0)
	}
})

test("cancellation before ready or during a frame disconnects immediately and rejects late acknowledgements", async () => {
	for (const ready of [false, true]) {
		const f = fixture({ ready }),
			controller = new AbortController(),
			pending = f.stream(new Uint8Array(100_000), controller.signal)
		await settle()
		controller.abort()
		await assert.rejects(pending, { name: "AbortError" })
		const frameCount = f.frames.length
		for (const frame of f.frames) frame.ack({ ok: true })
		f.socket.server("ocr.ready")
		await settle()
		assert.equal(f.frames.length, frameCount)
		assert.equal(f.progress.length, 0)
		assert.equal(f.timers.size, 0)
		assert.equal(f.socket.eventNames().length, 0)
	}
})

test("an already cancelled scan and server rendering never open a socket", async () => {
	const f = fixture(),
		controller = new AbortController()
	controller.abort()
	await assert.rejects(f.stream(new Uint8Array(1), controller.signal), { name: "AbortError" })
	assert.equal(f.options, undefined)
	const server = fixture({ window: false })
	assert.equal(await server.stream(new Uint8Array(1)), false)
	assert.equal(server.options, undefined)
})
