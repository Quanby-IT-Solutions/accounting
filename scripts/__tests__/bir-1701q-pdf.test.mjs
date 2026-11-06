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
const template = readFileSync(resolve(web, "public/bir-forms/1701Q-Jan-2018-final-rev2-copy.pdf"))
const arrayBuffer = bytes => Uint8Array.from(bytes).buffer

export function pdf1701QFixture(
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
		...load(`${formDirectory}/1701q-pdf.ts`),
		...load(`${formDirectory}/1701q-model.ts`),
	}
}

test("template loading bypasses stale cache and retains PDF bytes and cancellation", async () => {
	const calls = []
	const api = pdf1701QFixture(async (...args) => {
		calls.push(args)
		return Response.json({ base64: template.toString("base64") })
	})
	const controller = new AbortController()
	const bytes = await api.loadBir1701QTemplate(controller.signal)
	assert.equal(calls[0][0], api.BIR_1701Q_TEMPLATE_DATA_URL)
	assert.equal(new URL(calls[0][0], "http://localhost").pathname.endsWith(".pdf"), false)
	assert.equal(calls[0][1].cache, "no-store")
	assert.equal(calls[0][1].headers.Accept, "application/json")
	assert.equal(calls[0][1].signal, controller.signal)
	assert.equal(Buffer.from(bytes).compare(template), 0)
})

test("an HTML success response is rejected with a recovery message before PDF parsing", async () => {
	const api = pdf1701QFixture(
		async () =>
			new Response("<!doctype html><title>Sign in</title>", {
				headers: { "Content-Type": "text/html" },
			})
	)
	await assert.rejects(
		api.loadBir1701QTemplate(),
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
		const api = pdf1701QFixture(async () => Response.json(payload))
		await assert.rejects(
			api.loadBir1701QTemplate(),
			/preview data is incomplete.*Reload the template/
		)
	}
})

test("a mislabeled JSON response cannot expose parser errors", async () => {
	const api = pdf1701QFixture(
		async () =>
			new Response("<html>Unavailable</html>", { headers: { "Content-Type": "application/json" } })
	)
	await assert.rejects(
		api.loadBir1701QTemplate(),
		/preview data is incomplete.*Reload the template/
	)
})

test("JSON encoding does not bypass validation of the decoded PDF header", async () => {
	const api = pdf1701QFixture(async () =>
		Response.json({ base64: Buffer.from("<html>Oops</html>").toString("base64") })
	)
	await assert.rejects(
		api.loadBir1701QTemplate(),
		/template response is not a PDF.*Reload the template/
	)
})

test("a failed template request has an actionable error", async () => {
	const api = pdf1701QFixture(async () => new Response("Not found", { status: 404 }))
	await assert.rejects(api.loadBir1701QTemplate(), /template could not be loaded.*Try again/)
})

test("a damaged PDF with a plausible header has a readable reload error", async () => {
	const api = pdf1701QFixture(async () =>
		Response.json({ base64: Buffer.from("%PDF-1.5\ninvalid").toString("base64") })
	)
	await assert.rejects(
		api.loadBir1701QTemplate(),
		/PDF template could not be read.*Reload the template/
	)
})

test("valid JSON preview data is accepted even without an explicit content type", async () => {
	const api = pdf1701QFixture(
		async () => new Response(Buffer.from(JSON.stringify({ base64: template.toString("base64") })))
	)
	const result = await api.loadBir1701QTemplate()
	assert.equal(Buffer.from(result).subarray(0, 8).toString(), "%PDF-1.5")
})

test("cancellation rejects loading rather than yielding a partial PDF", async () => {
	const controller = new AbortController()
	const api = pdf1701QFixture(async (_url, init) => {
		assert.equal(init.signal, controller.signal)
		throw new DOMException("The request was aborted", "AbortError")
	})
	controller.abort()
	await assert.rejects(api.loadBir1701QTemplate(controller.signal), { name: "AbortError" })
})

function templateRoute(readFile) {
	const module = { exports: {} }
	const source = ts.transpileModule(
		readFileSync(resolve(web, "app/api/bir-forms/1701q/template/route.ts"), "utf8"),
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
	assert.equal(assetPath, resolve(web, "public/bir-forms/1701Q-Jan-2018-final-rev2-copy.pdf"))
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
	const api = pdf1701QFixture()
	await assert.rejects(
		api.buildFilledBir1701Q(
			api.createBlankBir1701QForm(),
			arrayBuffer(Buffer.from("<html>Oops</html>"))
		),
		/template response is not a PDF/
	)
})

test("repeated and overlapping previews preserve cached bytes and create valid two-page PDFs", async () => {
	const api = pdf1701QFixture()
	const source = arrayBuffer(template)
	const blank = api.createBlankBir1701QForm()
	const data = {
		...blank,
		taxpayer: {
			...blank.taxpayer,
			tin: "12345678900000",
			name: "SAMPLE TAXPAYER",
			registeredAddress: "123 TEST STREET, MAKATI CITY",
			emailAddress: "taxpayer@example.com",
			rdoCode: "045",
			zipCode: "1200",
		},
		taxpayerGraduated: { ...blank.taxpayerGraduated, sales: "1000000", costOfSales: "100000" },
	}
	const outputs = await Promise.all([
		api.buildFilledBir1701Q(data, source),
		api.buildFilledBir1701Q(data, source),
	])
	outputs.push(await api.buildFilledBir1701Q(data, source))
	assert.equal(Buffer.from(source).compare(template), 0)
	for (const bytes of outputs) {
		assert.match(Buffer.from(bytes).subarray(0, 8).toString(), /^%PDF-/)
		const pdf = await pdfLib.PDFDocument.load(bytes)
		assert.equal(pdf.getPageCount(), 2)
		assert.equal(pdf.getTitle(), "BIR Form No. 1701Q - Quarterly Income Tax Return")
		assert.equal(api.pdf1701QBlobFromBytes(bytes).type, "application/pdf")
	}
})

test("whole-peso validation blocks fractional financial amounts before generation", async () => {
	const api = pdf1701QFixture()
	const blank = api.createBlankBir1701QForm()
	const data = { ...blank, taxpayerGraduated: { ...blank.taxpayerGraduated, sales: "1000.25" } }
	await assert.rejects(api.buildFilledBir1701Q(data, arrayBuffer(template)), /whole pesos/i)
})

test("overlong taxpayer fields remain blocked instead of being silently shortened", async () => {
	const api = pdf1701QFixture()
	for (const key of ["name", "registeredAddress"]) {
		const blank = api.createBlankBir1701QForm()
		const form = { ...blank, taxpayer: { ...blank.taxpayer, [key]: "A".repeat(200) } }
		await assert.rejects(
			api.buildFilledBir1701Q(form, Uint8Array.from(template)),
			/character.*capacity/i
		)
	}
})

test("an otherwise valid PDF with the wrong page count is rejected", async () => {
	const document = await pdfLib.PDFDocument.create()
	document.addPage([612, 936])
	const bytes = await document.save()
	const api = pdf1701QFixture(async () =>
		Response.json({ base64: Buffer.from(bytes).toString("base64") })
	)
	await assert.rejects(api.loadBir1701QTemplate(), /must contain two pages/)
})

test("blank previews retain two pages and leave original template bytes unchanged", async () => {
	const api = pdf1701QFixture()
	const source = Uint8Array.from(template)
	const first = await api.buildBlankBir1701Q(source)
	const second = await api.buildBlankBir1701Q(source.buffer)
	assert.equal(Buffer.from(source).compare(template), 0)
	for (const bytes of [first, second]) {
		assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 2)
		assert.ok(bytes.length > 0)
	}
})

async function renderWithOverlayText(api, form) {
	const drawn = []
	const original = pdfLib.PDFPage.prototype.drawText
	pdfLib.PDFPage.prototype.drawText = function (text, options) {
		drawn.push({ page: this.doc.getPages().indexOf(this), text, x: options.x, y: options.y })
		return original.call(this, text, options)
	}
	try {
		const bytes = await api.buildFilledBir1701Q(form, Uint8Array.from(template))
		assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 2)
		return drawn
	} finally {
		pdfLib.PDFPage.prototype.drawText = original
	}
}

const spouseBackground = drawn =>
	drawn.filter(item => item.page === 0 && item.y > 380 && item.y < 555)
const spouseSummary = drawn =>
	drawn.filter(item => item.page === 0 && item.x >= 479.5 && item.y > 265 && item.y < 345)
const spouseSchedules = drawn =>
	drawn.filter(item => item.page === 1 && item.x >= 476.5 && item.y > 160 && item.y < 780)
const aggregateDigits = drawn =>
	drawn
		.filter(item => item.page === 0 && item.y > 250 && item.y < 265)
		.sort((left, right) => left.x - right.x)
		.map(item => item.text)
		.join("")
const taxpayerSummary = drawn =>
	drawn.filter(item => item.page === 0 && item.x < 479.5 && item.y > 265 && item.y < 345)

test("retained spouse defaults do not fill a single taxpayer's spouse boxes or columns", async () => {
	const api = pdf1701QFixture()
	const blank = api.createBlankBir1701QForm()
	const form = {
		...blank,
		year: "2026",
		taxpayer: { ...blank.taxpayer, name: "SAMPLE TAXPAYER", tin: "12345678900000" },
		taxpayerGraduated: { ...blank.taxpayerGraduated, sales: "1000000" },
	}
	assert.equal(form.spouse.type, "professional")
	assert.equal(form.spouse.taxRate, "eight-percent")
	assert.equal(form.spouse.citizenship, "FILIPINO")
	const drawn = await renderWithOverlayText(api, form)
	assert.deepEqual(spouseBackground(drawn), [])
	assert.deepEqual(spouseSummary(drawn), [])
	assert.deepEqual(spouseSchedules(drawn), [])
	assert.equal(
		drawn.some(item => item.text.includes(" / ")),
		false
	)
	assert.equal(aggregateDigits(drawn), "62500")
	assert.ok(taxpayerSummary(drawn).length > 0)
})

test("spouse identity or nonzero financial inputs retain spouse data and the correct aggregate", async () => {
	const api = pdf1701QFixture()
	const blank = api.createBlankBir1701QForm()
	const form = {
		...blank,
		year: "2026",
		taxpayer: { ...blank.taxpayer, name: "SAMPLE TAXPAYER", tin: "12345678900000" },
		taxpayerGraduated: { ...blank.taxpayerGraduated, sales: "1000000" },
	}
	const absent = await renderWithOverlayText(api, form)
	for (const [change, expectedAggregate] of [
		[{ spouse: { ...form.spouse, name: "SPOUSE NAME" } }, "62500"],
		[{ spouse: { ...form.spouse, tin: "98765432100000" } }, "62500"],
		[{ spouse: { ...form.spouse, rdoCode: "045" } }, "62500"],
		[{ spouse: { ...form.spouse, foreignTaxNumber: "FOREIGN-123" } }, "62500"],
		[{ spouseCredits: { ...form.spouseCredits, otherDescription: "SPOUSE CREDIT" } }, "62500"],
		[{ spouseEightPercent: { ...form.spouseEightPercent, sales: "10000" } }, "63300"],
		[{ spouseGraduated: { ...form.spouseGraduated, sales: "10000" } }, "62500"],
		[{ spouseCredits: { ...form.spouseCredits, otherAmount: "100" } }, "62400"],
		[{ spousePenalties: { ...form.spousePenalties, surcharge: "100" } }, "62600"],
	]) {
		const drawn = await renderWithOverlayText(api, { ...form, ...change })
		assert.ok(spouseBackground(drawn).length > 0)
		assert.ok(spouseSummary(drawn).length > 0)
		assert.ok(spouseSchedules(drawn).length > 0)
		assert.equal(aggregateDigits(drawn), expectedAggregate)
		assert.deepEqual(taxpayerSummary(drawn), taxpayerSummary(absent))
	}
})

test("partial meaningful spouse details require spouse identity instead of being silently omitted", () => {
	const api = pdf1701QFixture()
	const blank = api.createBlankBir1701QForm()
	assert.equal(api.hasBir1701QSpouse(blank), false)
	for (const spouse of [
		{ ...blank.spouse, foreignTaxNumber: "FOREIGN-123" },
		{ ...blank.spouse, rdoCode: "045" },
	]) {
		const partial = { ...blank, spouse }
		assert.equal(api.hasBir1701QSpouse(partial), true)
		const errors = api.validateBir1701QForm(partial)
		assert.match(errors.spouseTin, /valid spouse TIN/)
		assert.match(errors.spouseName, /Spouse name is required/)
	}
})
