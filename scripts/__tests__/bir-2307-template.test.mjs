import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const { PDFDocument } = require("pdf-lib")
const asset = resolve(root, "apps/web/public/bir-forms/2307-Jan-2018-ENCS-v3.pdf")

function route(readFile) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(resolve(root, "apps/web/app/api/bir-forms/2307/template/route.ts"), "utf8"),
			{
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}
		).outputText,
		{
			module,
			exports: module.exports,
			Response,
			process: { cwd: () => resolve(root, "apps/web") },
			require(name) {
				if (name === "node:fs/promises") return { readFile }
				if (name === "node:path") return require(name)
				throw new Error(`Unexpected template dependency: ${name}`)
			},
		}
	)
	return module.exports.GET
}

test("2307 preview transports the real two-page official PDF as verified JSON", async () => {
	const bytes = readFileSync(asset)
	const get = route(async path => {
		assert.equal(path, asset)
		return bytes
	})
	const response = await get()
	assert.equal(response.status, 200)
	assert.match(response.headers.get("content-type"), /application\/json/)
	assert.match(response.headers.get("cache-control"), /no-store/)
	const { base64 } = await response.json()
	const restored = Buffer.from(base64, "base64")
	assert.deepEqual(restored, bytes)
	assert.equal((await PDFDocument.load(restored)).getPageCount(), 2)
})

test("2307 template errors never pass an HTML or missing-file response to the PDF parser", async () => {
	for (const read of [
		async () => Buffer.from("<!doctype html><h1>Sign in</h1>"),
		async () => {
			throw new Error("Missing asset")
		},
	]) {
		const response = await route(read)()
		assert.equal(response.status, 503)
		assert.equal((await response.json()).base64, undefined)
	}
})
