import assert from "node:assert/strict"
import { createHash } from "node:crypto"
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
const template = readFileSync(resolve(web, "public/bir-forms/2307-Jan-2018-ENCS-v3.pdf"))

function sharedContract() {
	const cache = new Map()
	function load(filename) {
		if (cache.has(filename)) return cache.get(filename)
		const module = { exports: {} }
		cache.set(filename, module.exports)
		const source = ts.transpileModule(readFileSync(filename, "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText
		new Function("module", "exports", "require", source)(module, module.exports, name =>
			name.startsWith(".")
				? load(resolve(dirname(filename), `${name.replace(/\.js$/, "")}.ts`))
				: require(name)
		)
		return module.exports
	}
	return load(resolve(root, "packages/contracts/src/bir-2307.ts"))
}

export function pdf2307Fixture(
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
		new Function("module", "exports", "require", "fetch", source)(
			module,
			module.exports,
			name => {
				if (name === "pdf-lib") return pdfLib
				if (name.startsWith(".")) return load(`${resolve(dirname(filename), name)}.ts`)
				throw new Error(`Unexpected PDF dependency ${name}`)
			},
			fetcher
		)
		return module.exports
	}
	return { ...load(`${directory}/2307-model.ts`), ...load(`${directory}/2307-pdf.ts`) }
}

export function completed2307Fixture(api, direction = "sales") {
	const company = {
		tin: "12345678900000",
		name: "SAMPLE COMPANY INC.",
		address: "123 TEST STREET, MAKATI CITY",
		zipCode: "1200",
	}
	const counterparty = {
		tin: "987654321123",
		name: "EXAMPLE TRADING CORPORATION",
		address: "456 EXAMPLE AVENUE, QUEZON CITY",
		zipCode: "1100",
	}
	const form = api.createDefaultBir2307FormData(direction)
	for (const [party, identity] of [
		["payee", direction === "sales" ? company : counterparty],
		["payor", direction === "sales" ? counterparty : company],
	]) {
		for (const [key, value] of Object.entries(identity))
			form[`${party}${key[0].toUpperCase()}${key.slice(1)}`] = value
	}
	return {
		...form,
		periodFrom: "2026-07-01",
		periodTo: "2026-09-30",
		incomeRows: [
			{
				incomePayment: "Professional fees - consulting services",
				atc: "WI010",
				firstMonth: "10000.10",
				secondMonth: "20000.20",
				thirdMonth: "30000.30",
				taxWithheld: "3000.03",
			},
		],
		payorSignatoryName: "ALEX EXAMPLE",
		payorSignatoryTitle: "AUTHORIZED REPRESENTATIVE",
		payorSignatoryTin: "98765432100000",
		payeeSignatoryName: "JAMIE SAMPLE",
		payeeSignatoryTitle: "FINANCE MANAGER",
		payeeSignatoryTin: "12345678900000",
		payorAccreditationNo: "TEST-ACCREDITATION-001",
		payorAccreditationIssuedAt: "2025-01-15",
		payorAccreditationExpiresAt: "2028-01-15",
		payeeAccreditationNo: "TEST-ACCREDITATION-002",
		payeeAccreditationIssuedAt: "2025-02-20",
		payeeAccreditationExpiresAt: "2028-02-20",
		ewtConfirmed: true,
		evidenceReference: "Synthetic certificate QA fixture",
	}
}

test("official template loads as exact original bytes through uncached cancellable JSON", async () => {
	assert.equal(template.length, 335459)
	assert.equal(
		createHash("sha256").update(template).digest("hex"),
		"eca9476c5f6346939b973e693d35d635f6dd82519b87092c717c21965b0b90f9"
	)
	let call
	const api = pdf2307Fixture(async (...args) => {
		call = args
		return Response.json({ base64: template.toString("base64") })
	})
	const controller = new AbortController()
	const bytes = await api.loadBir2307Template(controller.signal)
	assert.equal(call[0], "/api/bir-forms/2307/template")
	assert.equal(call[1].cache, "no-store")
	assert.equal(call[1].headers.Accept, "application/json")
	assert.equal(call[1].signal, controller.signal)
	assert.equal(Buffer.from(bytes).compare(template), 0)
	assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 2)
})

test("HTML, malformed JSON/base64 and invalid PDF bytes have readable recovery errors", async () => {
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
	]) {
		const api = pdf2307Fixture(async () => response)
		await assert.rejects(api.loadBir2307Template(), /Reload the preview/)
	}
})

test("aborted template requests do not produce partial bytes", async () => {
	const controller = new AbortController()
	controller.abort()
	const api = pdf2307Fixture(async (_url, init) => {
		assert.equal(init.signal, controller.signal)
		throw new DOMException("Aborted", "AbortError")
	})
	await assert.rejects(api.loadBir2307Template(controller.signal), { name: "AbortError" })
})

test("an otherwise valid PDF cannot replace the official two-page page size", async () => {
	for (const sizes of [
		[[612, 936]],
		[
			[612, 792],
			[612, 792],
		],
	]) {
		const document = await pdfLib.PDFDocument.create()
		sizes.forEach(size => document.addPage(size))
		const wrong = await document.save()
		const api = pdf2307Fixture(async () =>
			Response.json({ base64: Buffer.from(wrong).toString("base64") })
		)
		await assert.rejects(api.loadBir2307Template(), /two-page January 2018 official form/)
	}
})

test("model retains draft fields and exact cents without inferring rates or confirmation", () => {
	const api = pdf2307Fixture()
	const blank = api.createDefaultBir2307FormData()
	assert.equal(blank.ewtConfirmed, false)
	assert.equal(blank.evidenceReference, "")
	assert.equal(blank.incomeRows.length, 1)
	assert.deepEqual(
		api.calculateBir2307Totals([
			{
				...api.createEmptyBir2307Row(),
				firstMonth: "0.10",
				secondMonth: "0.20",
				taxWithheld: "0.03",
			},
		]),
		{ firstMonth: 0.1, secondMonth: 0.2, thirdMonth: 0, total: 0.3, taxWithheld: 0.03 }
	)
	assert.equal(
		api.normalizeBir2307FormData({
			...blank,
			incomeRows: Array.from({ length: 11 }, api.createEmptyBir2307Row),
		}).incomeRows.length,
		11
	)
	for (const bad of ["-1", "1.234", "1,000", "NaN", "1e3", "1.2x"])
		assert.throws(() => api.bir2307AmountCents(bad), /nonnegative amount/)
})

test("strict certificate validates supported explicit values while preview allows incomplete draft", async () => {
	const api = pdf2307Fixture()
	const form = completed2307Fixture(api)
	assert.deepEqual(api.validateBir2307FormData(form), {})
	for (const [key, value] of [
		["ewtConfirmed", false],
		["evidenceReference", ""],
		["payeeTin", "000000000"],
		["payorAddress", ""],
		["periodTo", "2026-10-01"],
		["payorAccreditationExpiresAt", "2024-01-01"],
	]) {
		const invalid = { ...form, [key]: value }
		assert.ok(Object.keys(api.validateBir2307FormData(invalid)).length)
		await assert.rejects(api.generateBir2307Pdf(invalid, { templateBytes: template }))
	}
	for (const row of [
		{ ...form.incomeRows[0], firstMonth: "" },
		{ ...form.incomeRows[0], taxWithheld: "0" },
		{ ...form.incomeRows[0], atc: "FINAL" },
	])
		assert.ok(Object.keys(api.validateBir2307FormData({ ...form, incomeRows: [row] })).length)
	const preview = await api.generateBir2307Pdf(api.createDefaultBir2307FormData(), {
		templateBytes: template,
		preview: true,
	})
	assert.equal((await pdfLib.PDFDocument.load(preview)).getPageCount(), 2)
})

test("both sections match the shared exact-cent row-total limit at its inclusive boundary", async () => {
	const api = pdf2307Fixture()
	const contract = sharedContract()
	assert.equal(api.bir2307AmountCents("9999999999.99"), api.BIR_2307_MAX_AMOUNT_CENTS)
	assert.throws(() => api.bir2307AmountCents("10000000000.00"), /amount exceeds/)
	for (const section of ["incomeRows", "businessRows"]) {
		const form = completed2307Fixture(api)
		const row = {
			...form.incomeRows[0],
			firstMonth: "3333333333.33",
			secondMonth: "3333333333.33",
			thirdMonth: "3333333333.33",
			taxWithheld: "1000.00",
		}
		form.incomeRows = []
		form.businessRows = []
		form[section] = [row]
		assert.deepEqual(api.validateBir2307FormData(form), {})
		assert.doesNotThrow(() => contract.assertCwtReady(contract.CwtFormDataSchema.parse(form)))
		assert.equal(
			(
				await pdfLib.PDFDocument.load(
					await api.generateBir2307Pdf(form, { templateBytes: template })
				)
			).getPageCount(),
			2
		)
		const exceeded = { ...form, [section]: [{ ...row, thirdMonth: "3333333333.34" }] }
		for (const preview of [false, true]) {
			assert.match(
				api.validateBir2307FormData(exceeded, { preview })[`${section}.0.total`],
				/row 1: total income payment.*9,999,999,999\.99/
			)
			await assert.rejects(
				api.generateBir2307Pdf(exceeded, { templateBytes: template, preview }),
				/row 1: total income payment.*limit/
			)
		}
		assert.throws(
			() => contract.assertCwtReady(contract.CwtFormDataSchema.parse(exceeded)),
			/capacity/
		)
	}
})

test("both sections match shared income and withholding total limits across multiple rows", async () => {
	const api = pdf2307Fixture()
	const contract = sharedContract()
	for (const section of ["incomeRows", "businessRows"]) {
		const form = completed2307Fixture(api)
		const row = {
			...form.incomeRows[0],
			firstMonth: "5000000000.00",
			secondMonth: "0.00",
			thirdMonth: "0.00",
			taxWithheld: "5000000000.00",
		}
		form.incomeRows = []
		form.businessRows = []
		form[section] = [row, { ...row, firstMonth: "4999999999.99", taxWithheld: "4999999999.99" }]
		assert.deepEqual(api.validateBir2307FormData(form), {})
		assert.doesNotThrow(() => contract.assertCwtReady(contract.CwtFormDataSchema.parse(form)))
		assert.equal(
			(
				await pdfLib.PDFDocument.load(
					await api.generateBir2307Pdf(form, { templateBytes: template })
				)
			).getPageCount(),
			2
		)
		const exceeded = { ...form, [section]: [row, { ...row }] }
		for (const preview of [false, true]) {
			const errors = api.validateBir2307FormData(exceeded, { preview })
			assert.match(errors[`${section}.total`], /total income payments.*limit/)
			assert.match(errors[`${section}.taxWithheld`], /total tax withheld.*limit/)
			assert.equal(errors[`${section}.0.total`], undefined, "each individual row still fits")
			await assert.rejects(
				api.generateBir2307Pdf(exceeded, { templateBytes: template, preview }),
				/total income payments.*limit/
			)
		}
		assert.throws(
			() => contract.assertCwtReady(contract.CwtFormDataSchema.parse(exceeded)),
			/totals.*capacity/
		)
	}
})

test("supporting evidence matches the shared 500-character trimmed limit before saving or output", async () => {
	const api = pdf2307Fixture()
	const contract = sharedContract()
	const form = { ...completed2307Fixture(api), evidenceReference: ` ${"x".repeat(500)} ` }
	assert.equal(api.BIR_2307_MAX_EVIDENCE_REFERENCE_LENGTH, 500)
	assert.deepEqual(api.validateBir2307FormData(form), {})
	assert.doesNotThrow(() => contract.assertCwtReady(contract.CwtFormDataSchema.parse(form)))
	const exceeded = { ...form, evidenceReference: "x".repeat(501) }
	for (const preview of [false, true]) {
		assert.match(
			api.validateBir2307FormData(exceeded, { preview }).evidenceReference,
			/review note within 500 characters/
		)
		await assert.rejects(
			api.generateBir2307Pdf(exceeded, { templateBytes: template, preview }),
			/review note within 500 characters/
		)
	}
	assert.throws(() => contract.CwtFormDataSchema.parse(exceeded), /500/)
})

async function overlay(api, form, options = {}) {
	const drawn = []
	const original = pdfLib.PDFPage.prototype.drawText
	pdfLib.PDFPage.prototype.drawText = function (text, options) {
		drawn.push({ page: this.doc.getPages().indexOf(this), text, ...options })
		return original.call(this, text, options)
	}
	try {
		return {
			bytes: await api.generateBir2307Pdf(form, { templateBytes: template, ...options }),
			drawn,
		}
	} finally {
		pdfLib.PDFPage.prototype.drawText = original
	}
}

test("received and issued certificates use the same template with explicit opposite parties and exact money", async () => {
	const api = pdf2307Fixture()
	for (const direction of ["sales", "purchases"]) {
		const form = completed2307Fixture(api, direction)
		const { bytes, drawn } = await overlay(api, form)
		assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 2)
		assert.ok(drawn.some(item => item.text === form.payeeName && item.y > 750))
		assert.ok(drawn.some(item => item.text === form.payorName && item.y < 660 && item.y > 635))
		assert.ok(drawn.some(item => item.text === "60,000.60"))
		assert.ok(drawn.some(item => item.text === "3,000.03"))
		assert.equal(
			drawn.some(item => item.page !== 0),
			false,
			"ATC reference page remains unchanged"
		)
		assert.equal(
			drawn.some(item => item.text.includes("Synthetic certificate")),
			false,
			"evidence metadata is not printed in invented fields"
		)
		const payorBranch = drawn
			.filter(item => item.y > 665 && item.y < 684 && item.x > 360 && item.x < 437)
			.sort((a, b) => a.x - b.x)
			.map(item => item.text)
			.join("")
		assert.equal(payorBranch, direction === "sales" ? "00123" : "00000")
		assert.equal(api.pdf2307BlobFromBytes(bytes).type, "application/pdf")
	}
})

test("all twenty official rows fit while excess rows and long values are never silently lost", async () => {
	const api = pdf2307Fixture()
	const form = completed2307Fixture(api)
	form.incomeRows = Array.from({ length: 10 }, (_, index) => ({
		...form.incomeRows[0],
		incomePayment: `Consulting services reference ${index + 1}`,
	}))
	form.businessRows = Array.from({ length: 10 }, (_, index) => ({
		...form.incomeRows[0],
		atc: "WB080",
		incomePayment: `Business tax payment reference ${index + 1}`,
	}))
	const { drawn } = await overlay(api, form)
	assert.equal(drawn.filter(item => item.text === "WB080").length, 10)
	assert.equal(drawn.filter(item => item.text === "WI010").length, 10)
	for (const mutation of [
		{ incomeRows: [...form.incomeRows, form.incomeRows[0]] },
		{ payeeName: "A".repeat(1000) },
		{ payorAddress: "A".repeat(1000) },
		{ payorSignatoryName: "A".repeat(1000) },
		{ incomeRows: [{ ...form.incomeRows[0], incomePayment: "A".repeat(1000) }] },
		{ incomeRows: [{ ...form.incomeRows[0], firstMonth: "99999999999999999999" }] },
	])
		await assert.rejects(
			api.generateBir2307Pdf({ ...form, ...mutation }, { templateBytes: template, preview: true }),
			/ten rows|too long|amount/i
		)
})

test("an incomplete preview leaves unentered monthly amounts blank instead of inventing zeros", async () => {
	const api = pdf2307Fixture()
	const form = api.createDefaultBir2307FormData()
	form.incomeRows[0].incomePayment = "Consulting income awaiting supporting details"
	const { drawn } = await overlay(api, form, { preview: true })
	assert.equal(
		drawn.some(item => item.text === "0.00"),
		false
	)
	form.incomeRows[0].firstMonth = "0"
	const enteredZero = await overlay(api, form, { preview: true })
	assert.equal(
		enteredZero.drawn.filter(item => item.text === "0.00").length,
		2,
		"only explicit month and its total cell display zero"
	)
})

test("printed overflow identifies the section and row that needs correction", async () => {
	const api = pdf2307Fixture()
	const form = completed2307Fixture(api)
	form.businessRows = [{ ...form.incomeRows[0], incomePayment: "A".repeat(1000) }]
	await assert.rejects(
		api.generateBir2307Pdf(form, { templateBytes: template, preview: true }),
		/Business-tax withholding, row 1: income payment description is too long.*Shorten/
	)
})

test("repeated concurrent preview generation preserves cached source bytes", async () => {
	const api = pdf2307Fixture()
	const form = completed2307Fixture(api)
	const source = Uint8Array.from(template)
	const outputs = await Promise.all(
		[1, 2, 3].map(() => api.generateBir2307Pdf(form, { templateBytes: source, preview: true }))
	)
	assert.equal(Buffer.from(source).compare(template), 0)
	for (const bytes of outputs)
		assert.equal((await pdfLib.PDFDocument.load(bytes)).getPageCount(), 2)
	await assert.rejects(
		api.generateBir2307Pdf(form, {
			templateBytes: Buffer.from("<html>Oops</html>"),
			preview: true,
		}),
		/template response is not a PDF/
	)
})
