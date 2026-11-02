import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const repoRoot = resolve(import.meta.dirname, "../..")
const rootRequire = createRequire(resolve(repoRoot, "package.json"))
const webRequire = createRequire(resolve(repoRoot, "apps/web/package.json"))
const ts = rootRequire("typescript")
const { NextRequest, NextResponse } = webRequire("next/server")
const frontend = "https://accounting.quanbyit.com"
const internalApi = "http://backend:3000/api/v1"

/** Run the real route's emitted code, with no network, framework server or database. */
function loadSource(relativePath, modules, globals = {}) {
	const path = resolve(repoRoot, relativePath)
	const source = readFileSync(path, "utf8")
	const compiled = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(
		compiled,
		{
			module,
			exports: module.exports,
			require(name) {
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected import in isolated proxy test: ${name}`)
			},
			URL,
			Headers,
			Request,
			Response,
			Buffer,
			AbortController,
			AbortSignal,
			TextEncoder,
			TextDecoder,
			console: { error() {}, warn() {}, log() {} },
			process: { env: { NODE_ENV: "test" } },
			...globals,
		},
		{ filename: path }
	)
	return module.exports
}

const objectKey = "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png"
function fixture(responses) {
	const calls = []
	const route = loadSource(
		"apps/web/app/upload/file/route.ts",
		{
			"next/server": { NextRequest, NextResponse },
			"@/core/lib/cookie-utils": { getCookieHeader: async () => "session=synthetic" },
			"@/core/lib/utils": { getApiUrl: () => internalApi },
		},
		{
			fetch: async (...args) => {
				calls.push(args)
				const response = responses.shift()
				if (!response) throw new Error("Unexpected request")
				return response
			},
		}
	)
	return {
		calls,
		get: () =>
			route.GET(new NextRequest(`${frontend}/upload/file?key=${encodeURIComponent(objectKey)}`)),
	}
}
test("cloud downloads preserve signed redirects without fetching the object", async () => {
	const signed = "https://bucket.example.invalid/approved-object?signature=synthetic"
	const f = fixture([Response.json({ url: signed })])
	const result = await f.get()
	assert.equal(result.status, 302)
	assert.equal(result.headers.get("location"), signed)
	assert.equal(result.headers.get("cache-control"), "private, no-store")
	assert.equal(f.calls.length, 1)
})
test("local downloads stream authorized bytes once, without a self-redirect", async () => {
	const f = fixture([
		Response.json({ url: `/upload/file?key=${encodeURIComponent(objectKey)}` }),
		new Response("synthetic-bytes", {
			headers: {
				"content-type": "image/png",
				"content-length": "15",
				"set-cookie": "do-not-forward",
				"content-disposition": "inline",
			},
		}),
	])
	const result = await f.get()
	assert.equal(result.status, 200)
	assert.equal(await result.text(), "synthetic-bytes")
	assert.equal(result.headers.get("location"), null)
	assert.equal(result.headers.get("set-cookie"), null)
	assert.equal(result.headers.get("content-type"), "image/png")
	assert.equal(result.headers.get("cache-control"), "private, no-store")
	assert.equal(f.calls.length, 2)
	assert.equal(
		String(f.calls[1][0]),
		`${internalApi}/upload/content?key=${encodeURIComponent(objectKey)}`
	)
	assert.equal(f.calls[1][1].headers.cookie, "session=synthetic")
	assert.equal(f.calls[1][1].redirect, "error")
})
test("denied local downloads do not disclose bytes or follow another location", async () => {
	for (const deniedAt of ["signer", "content"]) {
		const denied = new Response("private", { status: 403 })
		const responses =
			deniedAt === "signer"
				? [denied]
				: [Response.json({ url: `/upload/file?key=${encodeURIComponent(objectKey)}` }), denied]
		const f = fixture(responses)
		const result = await f.get()
		assert.equal(result.status, 403)
		assert.equal(await result.text(), "")
		assert.equal(f.calls.length, deniedAt === "signer" ? 1 : 2)
	}
})
test("unexpected relative destinations and mismatched keys are rejected", async () => {
	for (const url of [
		"//outside.example.invalid/file",
		"/upload/file?key=foreign",
		"/admin",
		"/upload/file/../other",
	]) {
		const f = fixture([Response.json({ url })])
		assert.equal((await f.get()).status, 502)
		assert.equal(f.calls.length, 1)
	}
})
