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
const directory = "app/(site)/(workspace)/accounting/bir-forms"
const template = readFileSync(resolve(web, "public/bir-forms/1604-F-Jan-2018-Final-2.pdf"))

function fixture(fetcher = async () => Response.json({ base64: template.toString("base64") })) {
	const cache = new Map()
	function load(path) {
		const filename = resolve(path)
		if (cache.has(filename)) return cache.get(filename)
		const module = { exports: {} }
		cache.set(filename, module.exports)
		const source = ts.transpileModule(readFileSync(filename, "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText
		new Function("module", "exports", "require", "fetch", source)(
			module,
			module.exports,
			name => {
				if (name.startsWith("@/")) return load(resolve(web, `${name.slice(2)}.ts`))
				if (name.startsWith("@repo/contracts/"))
					return load(
						resolve(root, `packages/contracts/src/${name.slice("@repo/contracts/".length)}.ts`)
					)
				if (name.startsWith("."))
					return load(resolve(dirname(filename), `${name.replace(/\.js$/, "")}.ts`))
				return require(name)
			},
			fetcher
		)
		return module.exports
	}
	return {
		...load(resolve(web, `${directory}/1604-f-model.ts`)),
		...load(resolve(web, `${directory}/1604-f-pdf.ts`)),
		...load(resolve(root, "packages/contracts/src/bir-1604f.ts")),
	}
}

test("1604-F loads the full unchanged official template through uncached cancellable JSON", async () => {
	let call
	const api = fixture(async (...args) => {
		call = args
		return Response.json({ base64: template.toString("base64") })
	})
	const controller = new AbortController()
	const bytes = await api.loadBir1604FTemplate(controller.signal)
	assert.equal(call[0], "/api/bir-forms/1604-f/template")
	assert.equal(call[1].cache, "no-store")
	assert.equal(call[1].headers.Accept, "application/json")
	assert.equal(call[1].signal, controller.signal)
	assert.equal(Buffer.from(bytes).compare(template), 0)
	const document = await pdfLib.PDFDocument.load(bytes)
	assert.deepEqual(
		document.getPages().map(page => page.getSize()),
		[
			{ width: 612, height: 936 },
			{ width: 612, height: 936 },
		]
	)
})

test("HTML, malformed data and damaged PDFs cannot expose raw PDF parser errors", async () => {
	for (const response of [
		new Response("<html>Sign in</html>", { headers: { "Content-Type": "text/html" } }),
		new Response("<html>Bad</html>", { headers: { "Content-Type": "application/json" } }),
		...[
			{},
			{ base64: "" },
			{ base64: "a" },
			{ base64: "!bad" },
			{ base64: 123 },
			{ base64: Buffer.from("<html>Oops</html>").toString("base64") },
			{ base64: Buffer.from("%PDF-1.5\ninvalid").toString("base64") },
		].map(payload => Response.json(payload)),
		new Response("Unavailable", { status: 503 }),
	])
		await assert.rejects(fixture(async () => response).loadBir1604FTemplate(), /Reload the preview/)
})

test("aborted template loading rejects without yielding partial data", async () => {
	const controller = new AbortController()
	controller.abort()
	const api = fixture(async (_url, init) => {
		assert.equal(init.signal, controller.signal)
		throw new DOMException("Aborted", "AbortError")
	})
	await assert.rejects(api.loadBir1604FTemplate(controller.signal), { name: "AbortError" })
})

test("wrong page counts or page sizes cannot replace the fixed form", async () => {
	for (const sizes of [
		[[612, 936]],
		[
			[612, 792],
			[612, 792],
		],
	]) {
		const document = await pdfLib.PDFDocument.create()
		sizes.forEach(size => document.addPage(size))
		const bytes = await document.save()
		await assert.rejects(
			fixture(async () =>
				Response.json({ base64: Buffer.from(bytes).toString("base64") })
			).loadBir1604FTemplate(),
			/two official-size pages/
		)
	}
})

test("repeated concurrent manual previews preserve cached bytes and both original pages", async () => {
	const api = fixture()
	const source = Uint8Array.from(template)
	const form = {
		...api.createBlankBir1604FForm(),
		year: "2026",
		tin: "12345678900000",
		withholdingAgentName: "SAMPLE COMPANY INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY",
	}
	const outputs = await Promise.all([1, 2, 3].map(() => api.buildFilledBir1604F(form, source)))
	assert.equal(Buffer.from(source).compare(template), 0)
	for (const bytes of outputs)
		assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 2)
	await assert.rejects(
		api.buildFilledBir1604F(form, Buffer.from("<html>Oops</html>")),
		/template response is not a PDF.*Reload/
	)
})

test("annual attachments retain actual event tax rather than recomputing a rate", async () => {
	const api = fixture()
	const form = {
		...api.createBlankBir1604FForm(),
		afVersion: 1,
		year: "2026",
		tin: "12345678900000",
		withholdingAgentName: "SAMPLE COMPANY INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY",
		schedule4: [
			{
				sequenceNumber: "1",
				tin: "98765432100000",
				name: "SAMPLE PAYEE",
				address: "456 EXAMPLE STREET",
				status: "G",
				atc: "WF010",
				natureOfIncome: "Supported final income",
				amountOfIncomePayment: "1000.00",
				taxRate: "15",
				actualTaxWithheld: "149.99",
			},
		],
		schedule5: [],
		schedule6: [],
		afPayments: [],
	}
	form.sheetsAttached = String(api.afAttachmentSheets(form))
	assert.equal(api.calculateSchedule4Total(form), 149.99)
	const bytes = await api.buildFilledBir1604F(form, Uint8Array.from(template))
	assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 3)
	await assert.rejects(
		api.buildFilledBir1604F({ ...form, sheetsAttached: "0" }, Uint8Array.from(template)),
		/reconcile its attachment count/
	)
})

test("automatic annual preview renders all native rows while unreviewed payee status remains blank", async () => {
	const api = fixture()
	const form = {
		...api.createBlankBir1604FForm(),
		afVersion: 1,
		autoFillPreview: true,
		year: "2026",
		tin: "12345678900000",
		withholdingAgentName: "SAMPLE COMPANY",
		schedule4: Array.from({ length: 5 }, (_, i) => ({
			sequenceNumber: String(i + 1),
			tin: "987654321",
			name: `PAYEE ${i + 1}`,
			address: "Test address",
			status: "",
			atc: "WC250",
			natureOfIncome: "Reviewed income",
			amountOfIncomePayment: "1000.00",
			taxRate: "10",
			actualTaxWithheld: "100.00",
		})),
		schedule5: [],
		schedule6: [],
		afPayments: [],
	}
	form.sheetsAttached = String(api.afAttachmentSheets(form))
	const bytes = await api.buildFilledBir1604F(form, Uint8Array.from(template))
	assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 5)
	assert.equal(api.calculateSchedule4Total(form), 500)
	assert.ok(form.schedule4.every(row => row.status === ""))
})

function route(readFile) {
	const module = { exports: {} }
	const source = ts.transpileModule(
		readFileSync(resolve(web, "app/api/bir-forms/1604-f/template/route.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText
	new Function("module", "exports", "require", "process", source)(
		module,
		module.exports,
		name => (name === "node:fs/promises" ? { readFile } : require(name)),
		{ cwd: () => web }
	)
	return module.exports
}

test("wide unbroken annual references wrap by measured width without losing characters", async () => {
	const api = fixture()
	const wide = "W".repeat(160)
	const form = {
		...api.createBlankBir1604FForm(),
		afVersion: 1,
		year: "2026",
		tin: "12345678900000",
		withholdingAgentName: "SAMPLE COMPANY INC.",
		schedule4: [
			{
				sequenceNumber: "1",
				tin: "98765432100000",
				name: "SAMPLE PAYEE",
				address: wide,
				status: "G",
				atc: "WF010",
				natureOfIncome: wide,
				amountOfIncomePayment: "1000.00",
				taxRate: "15",
				actualTaxWithheld: "149.99",
			},
		],
		schedule5: [],
		schedule6: [],
		afPayments: [],
	}
	form.sheetsAttached = String(api.afAttachmentSheets(form))
	const drawn = []
	const original = pdfLib.PDFPage.prototype.drawText
	pdfLib.PDFPage.prototype.drawText = function (text, options) {
		if (this.doc.getPages().indexOf(this) >= 2) drawn.push({ text, ...options })
		return original.call(this, text, options)
	}
	try {
		await api.buildFilledBir1604F(form, Uint8Array.from(template))
	} finally {
		pdfLib.PDFPage.prototype.drawText = original
	}
	assert.equal(
		drawn
			.filter(item => /^W+$/.test(item.text))
			.map(item => item.text)
			.join("").length,
		320
	)
	for (const item of drawn)
		assert.ok(
			item.x + item.font.widthOfTextAtSize(item.text, item.size) <= 574.01,
			`Attachment text exceeds its right edge: ${item.text}`
		)
})

test("template endpoint serves only exact public bytes as JSON with no download headers", async () => {
	let path
	const response = await route(async value => {
		path = value
		return template
	}).GET()
	assert.equal(path, resolve(web, "public/bir-forms/1604-F-Jan-2018-Final-2.pdf"))
	assert.equal(response.status, 200)
	assert.match(response.headers.get("Content-Type"), /^application\/json/)
	assert.match(response.headers.get("Cache-Control"), /no-store/)
	assert.equal(response.headers.get("Content-Disposition"), null)
	assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff")
	assert.equal(Buffer.from((await response.json()).base64, "base64").compare(template), 0)
})

test("missing and invalid assets return recovery JSON without filesystem details", async () => {
	for (const read of [
		async () => Buffer.from("<html>Oops</html>"),
		async () => {
			throw new Error("private-path")
		},
	]) {
		const response = await route(read).GET()
		assert.equal(response.status, 503)
		const payload = await response.json()
		assert.equal(payload.base64, undefined)
		assert.match(payload.message, /Reload the preview/)
		assert.doesNotMatch(payload.message, /private-path/)
	}
})
