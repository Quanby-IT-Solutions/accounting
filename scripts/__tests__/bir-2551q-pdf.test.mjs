import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const web = resolve(root, "apps/web")
const require = createRequire(resolve(web, "package.json"))
const ts = require("typescript")
const pdfLib = require("pdf-lib")
const formDirectory = "app/(site)/(workspace)/accounting/bir-forms"
const template = readFileSync(resolve(web, "public/bir-forms/2551Q-Jan-2018-ENCS-final-rev-3.pdf"))
const arrayBuffer = bytes => Uint8Array.from(bytes).buffer

export function pdfFixture(
	fetcher = async () => Response.json({ base64: template.toString("base64") })
) {
	const cache = new Map()
	function load(path) {
		const filename = resolve(web, path)
		if (cache.has(filename)) return cache.get(filename)
		const module = { exports: {} }
		cache.set(filename, module.exports)
		const source = ts.transpileModule(readFileSync(filename, "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText
		const dependencies = name => {
			if (name === "pdf-lib") return pdfLib
			if (name.startsWith("@/")) return load(`${name.slice(2)}.ts`)
			if (name.startsWith(".")) return load(`${resolve(dirname(filename), name)}.ts`)
			throw new Error(`Unexpected PDF dependency ${name}`)
		}
		// pdf-lib validates some values with instanceof; execute the app modules in
		// its realm so the tests exercise real drawing, rather than VM array types.
		new Function("module", "exports", "require", "fetch", source)(
			module,
			module.exports,
			dependencies,
			fetcher
		)
		return module.exports
	}
	return {
		...load(`${formDirectory}/2551q-pdf.ts`),
		...load(`${formDirectory}/2551q-model.ts`),
	}
}

test("template loading bypasses stale cache and retains PDF bytes and cancellation", async () => {
	const calls = []
	const api = pdfFixture(async (...args) => {
		calls.push(args)
		return Response.json({ base64: template.toString("base64") })
	})
	const controller = new AbortController()
	const bytes = await api.loadBir2551QTemplate(controller.signal)
	assert.equal(calls[0][0], api.BIR_2551Q_TEMPLATE_DATA_URL)
	assert.equal(new URL(calls[0][0], "http://localhost").pathname.endsWith(".pdf"), false)
	assert.equal(calls[0][1].cache, "no-store")
	assert.equal(calls[0][1].headers.Accept, "application/json")
	assert.equal(calls[0][1].signal, controller.signal)
	assert.equal(Buffer.from(bytes).compare(template), 0)
})

test("an HTML success response is rejected with a recovery message before PDF parsing", async () => {
	const api = pdfFixture(
		async () =>
			new Response("<!doctype html><title>Sign in</title>", {
				headers: { "Content-Type": "text/html" },
			})
	)
	await assert.rejects(
		api.loadBir2551QTemplate(),
		/did not return its preview data.*Reload the template/
	)
})

test("missing, malformed or non-string base64 is rejected before PDF parsing", async () => {
	for (const payload of [
		{},
		{ base64: "" },
		{ base64: null },
		{ base64: 123 },
		{ base64: "invalid*" },
		{ base64: "a" },
	]) {
		const api = pdfFixture(async () => Response.json(payload))
		await assert.rejects(
			api.loadBir2551QTemplate(),
			/preview data is incomplete.*Reload the template/
		)
	}
})

test("a mislabeled JSON response cannot expose parser errors", async () => {
	const api = pdfFixture(
		async () =>
			new Response("<html>Unavailable</html>", { headers: { "Content-Type": "application/json" } })
	)
	await assert.rejects(
		api.loadBir2551QTemplate(),
		/preview data is incomplete.*Reload the template/
	)
})

test("JSON encoding does not bypass validation of the decoded PDF header", async () => {
	const api = pdfFixture(async () =>
		Response.json({ base64: Buffer.from("<html>Oops</html>").toString("base64") })
	)
	await assert.rejects(
		api.loadBir2551QTemplate(),
		/template response is not a PDF.*Reload the template/
	)
})

test("a failed template request has an actionable error", async () => {
	const api = pdfFixture(async () => new Response("Not found", { status: 404 }))
	await assert.rejects(api.loadBir2551QTemplate(), /template could not be loaded.*Try again/)
})

test("a damaged PDF with a plausible header has a readable reload error", async () => {
	const api = pdfFixture(async () =>
		Response.json({ base64: Buffer.from("%PDF-1.5\ninvalid").toString("base64") })
	)
	await assert.rejects(
		api.loadBir2551QTemplate(),
		/PDF template could not be read.*Reload the template/
	)
})

test("valid JSON preview data is accepted even without an explicit content type", async () => {
	const api = pdfFixture(
		async () => new Response(Buffer.from(JSON.stringify({ base64: template.toString("base64") })))
	)
	const result = await api.loadBir2551QTemplate()
	assert.equal(Buffer.from(result).subarray(0, 8).toString(), "%PDF-1.5")
})

test("cancellation rejects loading rather than yielding a partial PDF", async () => {
	const controller = new AbortController()
	const api = pdfFixture(async (_url, init) => {
		assert.equal(init.signal, controller.signal)
		throw new DOMException("The request was aborted", "AbortError")
	})
	controller.abort()
	await assert.rejects(api.loadBir2551QTemplate(controller.signal), { name: "AbortError" })
})

function templateRoute(readFile) {
	const module = { exports: {} }
	const source = ts.transpileModule(
		readFileSync(resolve(web, "app/api/bir-forms/2551q/template/route.ts"), "utf8"),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText
	new Function("module", "exports", "require", "process", source)(
		module,
		module.exports,
		name => {
			if (name === "node:fs/promises") return { readFile }
			if (name === "node:path") return require("node:path")
			throw new Error(`Unexpected template-route dependency ${name}`)
		},
		{ cwd: () => web }
	)
	return module.exports
}

test("the public template endpoint returns exact original bytes as uncached JSON without download headers", async () => {
	let assetPath
	const route = templateRoute(async path => {
		assetPath = path
		return template
	})
	assert.equal(route.runtime, "nodejs")
	const response = await route.GET()
	assert.equal(assetPath, resolve(web, "public/bir-forms/2551Q-Jan-2018-ENCS-final-rev-3.pdf"))
	assert.equal(response.status, 200)
	assert.match(response.headers.get("Content-Type"), /^application\/json/)
	assert.match(response.headers.get("Cache-Control"), /no-store/)
	assert.equal(response.headers.get("Content-Disposition"), null)
	assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff")
	assert.equal(Buffer.from((await response.json()).base64, "base64").compare(template), 0)
})

test("missing or invalid server assets produce a JSON service error without filesystem details", async () => {
	for (const readFile of [
		async () => {
			throw new Error("private-path")
		},
		async () => Buffer.from("<html>Bad asset</html>"),
	]) {
		const response = await templateRoute(readFile).GET()
		assert.equal(response.status, 503)
		assert.match(response.headers.get("Content-Type"), /^application\/json/)
		const result = await response.json()
		assert.match(result.message, /template.*Reload the preview/)
		assert.doesNotMatch(result.message, /private-path/)
		assert.equal(result.base64, undefined)
	}
})

test("cached invalid bytes cannot bypass template validation during generation", async () => {
	const api = pdfFixture()
	await assert.rejects(
		api.buildFilledBir2551Q(
			api.createBlankBir2551QForm(),
			arrayBuffer(Buffer.from("<html>Oops</html>"))
		),
		/template response is not a PDF/
	)
})

test("repeated and overlapping previews preserve cached bytes and create valid two-page PDFs", async () => {
	const api = pdfFixture()
	const source = arrayBuffer(template)
	const data = {
		...api.createBlankBir2551QForm(),
		taxpayerTin: "12345678900000",
		taxpayerName: "SAMPLE NON-VAT BUSINESS",
		registeredAddress: "123 TEST STREET, MAKATI CITY",
		emailAddress: "accounts@example.com",
		rdoCode: "045",
		zipCode: "1200",
		contactNumber: "09171234567",
		scheduleRows: [{ atc: "PT010", taxableAmount: "100000.00", taxRate: "3", taxDue: "3000.00" }],
	}
	const outputs = await Promise.all([
		api.buildFilledBir2551Q(data, source),
		api.buildFilledBir2551Q(data, source),
	])
	outputs.push(await api.buildFilledBir2551Q(data, source))
	assert.equal(Buffer.from(source).compare(template), 0)
	for (const bytes of outputs) {
		assert.match(Buffer.from(bytes).subarray(0, 8).toString(), /^%PDF-/)
		const pdf = await pdfLib.PDFDocument.load(bytes)
		assert.equal(pdf.getPageCount(), 2)
		assert.equal(pdf.getTitle(), "BIR Form No. 2551Q - Quarterly Percentage Tax Return")
		assert.equal(api.pdf2551QBlobFromBytes(bytes).type, "application/pdf")
	}
})

test("the PDF download does not silently truncate an overlong registered address", async () => {
	const api = pdfFixture()
	const data = { ...api.createBlankBir2551QForm(), registeredAddress: "A".repeat(71) }
	await assert.rejects(
		api.buildFilledBir2551Q(data, arrayBuffer(template)),
		/fit|capacity|characters|long/i
	)
})
