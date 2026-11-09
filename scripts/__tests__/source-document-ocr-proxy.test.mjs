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

function route(fetch, session = { user: { id: "test-user" } }) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, "apps/web/app/api/ocr/source-document/route.ts"), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module, exports: module.exports, fetch, File, FormData, Response, TransformStream,
			AbortController, setTimeout, clearTimeout,
			require(name) {
				if (name === "next/server") return { NextResponse }
				if (name === "@/core/lib/utils") return { getApiUrl: () => "http://backend/api/v1" }
				if (name === "@/services/better-auth/auth-server") return { getSession: async () => session }
				throw new Error(`Unexpected import: ${name}`)
			},
		}
	)
	return module.exports.POST
}

function request(signal) {
	const body = new FormData()
	body.set("file", new File(["%PDF-1.7\nsynthetic test"], "invoice.pdf", { type: "application/pdf" }))
	return new NextRequest("http://localhost:3001/api/ocr/source-document?type=invoices", {
		method: "POST", body, signal, headers: { cookie: "session=test" },
	})
}

test("closing a scan aborts the pending backend request and reports cancellation", async () => {
	const abort = new AbortController()
	let upstreamSignal
	const post = route(async (_url, options) => {
		upstreamSignal = options.signal
		abort.abort()
		assert.equal(options.signal.aborted, true)
		throw new DOMException("Cancelled", "AbortError")
	})
	const response = await post(request(abort.signal))
	assert.equal(upstreamSignal.aborted, true)
	assert.equal(response.status, 499)
	assert.match((await response.json()).error, /cancelled/)
})

test("normal OCR responses retain the backend result and multipart file", async () => {
	const post = route(async (url, options) => {
		assert.equal(url, "http://backend/api/v1/ocr/source-document?type=invoices")
		assert.equal(options.headers.cookie, "session=test")
		assert.equal(options.body.get("file").name, "invoice.pdf")
		assert.equal(options.signal.aborted, false)
		return Response.json({ fields: {}, warnings: [] })
	})
	const response = await post(request())
	assert.equal(response.status, 200)
	assert.deepEqual(await response.json(), { fields: {}, warnings: [] })
})

test("OCR still requires authentication before accepting the file", async () => {
	const post = route(() => assert.fail("Must not contact the worker"), null)
	assert.equal((await post(request())).status, 401)
})
