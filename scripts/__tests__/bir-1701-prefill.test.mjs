import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const webRequire = createRequire(resolve(root, "apps/web/package.json"))
const forms = "apps/web/app/(site)/(workspace)/accounting/bir-forms"
const jsx = (type, props) => (typeof type === "function" ? type(props) : { type, props })
const names = new Proxy({}, { get: (_, name) => name })

function load(path, imports = {}, cache = new Map()) {
	const filename = resolve(root, path)
	if (cache.has(filename)) return cache.get(filename).exports
	const module = { exports: {} }
	cache.set(filename, module)
	vm.runInNewContext(
		ts.transpileModule(readFileSync(filename, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
				esModuleInterop: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			structuredClone,
			console,
			Date,
			Blob,
			Uint8Array,
			Error,
			fetch() {
				throw new Error("No live application requests in this fixture.")
			},
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name === "pdf-lib") return webRequire("pdf-lib")
				if (name.startsWith("@/core/components/") || name.endsWith("/bir-validation-summary"))
					return names
				let target = name.startsWith("@/")
					? resolve(root, "apps/web", name.slice(2))
					: resolve(dirname(filename), name)
				for (const extension of [".ts", ".tsx"])
					if (existsSync(target + extension)) return load(target + extension, imports, cache)
				throw new Error(`Unexpected 1701 import: ${name}`)
			},
		}
	)
	return module.exports
}
const model = load(`${forms}/1701-model.ts`)
const { hasInvalidDraftFields } = load("apps/web/features/bir-compliance/lib/form-draft.ts")
const blank = year => ({ ...model.createBlankBir1701Form(), year: String(year) })
const clone = value => structuredClone(value)
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}

function result(year, status = "available", amount = "5000") {
	return {
		supported: true,
		reason: null,
		reportRun: null,
		formData: {
			year: String(year),
			taxpayerTin: "000000042",
			taxpayerName: "SOURCE REGISTERED NAME",
			taxpayerRdoCode: "042",
			registeredAddress: "Synthetic registered address",
			zipCode: "1000",
			emailAddress: "source@example.test",
			taxpayerContactNumber: "09170000042",
			...(status === "available" ? { taxpayerReconciliation: { netIncomePerBooks: amount } } : {}),
			taxpayerTaxRate: "eight-percent",
			taxpayerGraduated: { sales: "999999" },
		},
		sourceReview: {
			kind: "posted_annual_ledger",
			companyId: "fixture-company",
			filingYear: Number(year),
			periodStart: `${year}-01-01`,
			periodEnd: `${year}-12-31`,
			generatedAt: "2026-11-06T01:00:00.000Z",
			status,
			entryCount: status === "empty" ? 0 : 2,
			lineCount: status === "empty" ? 0 : 4,
			sourceHash: `fixture-${year}-${status}`,
			accountTotals: [
				{
					accountCode: "4000",
					accountName: "Synthetic revenue",
					accountType: "income",
					debit: "0.00",
					credit: "5000.25",
				},
			],
			bookRevenue: "5000.25",
			bookContraRevenue: "0.00",
			bookExpenses: "0.25",
			bookNetIncome: amount,
			unresolvedFields: [
				{
					field: "taxpayerGraduated.sales",
					reason: "Sales and filing treatment require confirmation.",
				},
			],
			warnings: ["Recorded books do not establish complete taxable income."],
		},
	}
}

function harness(loadRequest) {
	const state = [],
		requests = []
	let cursor = 0,
		form = blank(2026),
		api
	const react = {
		useRef(initial) {
			const slot = cursor++
			if (!Object.hasOwn(state, slot)) state[slot] = { current: initial }
			return state[slot]
		},
		useState(initial) {
			const slot = cursor++
			if (!Object.hasOwn(state, slot)) state[slot] = initial
			return [
				state[slot],
				value => {
					state[slot] = typeof value === "function" ? value(state[slot]) : value
				},
			]
		},
	}
	const { useBir1701Prefill } = load(`${forms}/1701-prefill.ts`, { react })
	function render() {
		cursor = 0
		api = useBir1701Prefill(
			form,
			next => {
				form = typeof next === "function" ? next(form) : next
			},
			input => {
				requests.push(clone(input))
				return loadRequest(input, requests.length)
			}
		)
		return api
	}
	render()
	return {
		render,
		requests,
		get api() {
			return api
		},
		get form() {
			return form
		},
	}
}

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

test("new 1701 returns have no fabricated identity, money, personal choices or elections", () => {
	const form = blank(2026)
	for (const field of [
		"taxpayerName",
		"taxpayerTin",
		"taxpayerAtc",
		"taxpayerType",
		"taxpayerTaxRate",
		"taxpayerDeductionMethod",
		"civilStatus",
		"filingStatus",
		"overpaymentChoice",
		"spouseType",
		"spouseTaxRate",
		"spouseHasIncome",
	])
		assert.equal(form[field], "", field)
	assert.equal(form.taxpayerGraduated.sales, "")
	assert.equal(form.taxpayerReconciliation.netIncomePerBooks, "")
	assert.equal(model.calculateEightPercentBusiness(form, "taxpayer").reduction, 0)
	assert.equal(hasInvalidDraftFields(form, model.validateBir1701Form(form)), false)
	assert.ok(model.validateBir1701Form(form, true).taxpayerTaxRate)
})

test("new forms request their exact year and use only approved identity and book income fields", async () => {
	const page = harness(async () => result(2026))
	page.api.start(blank(2026))
	await settle()
	page.render()
	assert.deepEqual(page.requests, [
		{ formType: "1701", periodStart: "2026-01-01", periodEnd: "2026-12-31" },
	])
	assert.equal(page.form.taxpayerName, "SOURCE REGISTERED NAME")
	assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "5000")
	assert.equal(page.form.taxpayerTaxRate, "")
	assert.equal(page.form.taxpayerGraduated.sales, "")
	assert.deepEqual(page.form.systemPrefill, result(2026).sourceReview)
	assert.equal(hasInvalidDraftFields(page.form, model.validateBir1701Form(page.form)), false)
})

test("late responses preserve nested user edits and never replace a field deliberately cleared again", async () => {
	let complete
	const page = harness(
		() =>
			new Promise(resolve => {
				complete = resolve
			})
	)
	page.api.start(blank(2026))
	let edited = clone(page.form)
	edited.taxpayerName = "Manually reviewed name"
	edited.taxpayerReconciliation.nonDeductible[0].description = "Supported personal adjustment"
	edited.taxpayerReconciliation.netIncomePerBooks = "1200"
	page.api.change(edited)
	edited = clone(page.form)
	edited.taxpayerName = ""
	page.api.change(edited)
	complete(result(2026))
	await settle()
	page.render()
	assert.equal(page.form.taxpayerName, "")
	assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "1200")
	assert.equal(
		page.form.taxpayerReconciliation.nonDeductible[0].description,
		"Supported personal adjustment"
	)
	assert.equal(page.form.registeredAddress, "Synthetic registered address")
})

test("changing year rejects the old request and retains manual schedule figures for review", async () => {
	const pending = []
	const page = harness(() => new Promise(resolve => pending.push(resolve)))
	page.api.start(blank(2026))
	const edited = clone(page.form)
	edited.year = "2025"
	edited.taxpayerGraduated.sales = "2500"
	page.api.change(edited)
	pending[1](result(2025, "available", "2000"))
	await settle()
	page.render()
	pending[0](result(2026))
	await settle()
	page.render()
	assert.equal(page.form.year, "2025")
	assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "2000")
	assert.equal(page.form.taxpayerGraduated.sales, "2500")
	assert.equal(page.form.systemPrefill.filingYear, 2025)
	assert.equal(page.api.periodChanged, true)
})

for (const status of ["empty", "blocked"])
	test(`same-year ${status} source clears only prior untouched automatic book income`, async () => {
		let next = result(2026)
		const page = harness(async () => next)
		page.api.start(blank(2026))
		await settle()
		page.render()
		next = result(2026, status)
		await page.api.refresh()
		page.render()
		assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "")
		assert.equal(page.form.systemPrefill.status, status)
		const edited = clone(page.form)
		edited.taxpayerReconciliation.netIncomePerBooks = "750"
		page.api.change(edited)
		await page.api.refresh()
		page.render()
		assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "750")
	})

test("failed refresh retains the previous snapshot with a visible error and retries the read only", async () => {
	let failure = false
	const page = harness(async () => {
		if (failure) throw new Error("Source service unavailable.")
		return result(2026)
	})
	page.api.start(blank(2026))
	await settle()
	page.render()
	const snapshot = clone(page.form.systemPrefill)
	failure = true
	await page.api.refresh()
	page.render()
	assert.match(page.api.error, /Source service unavailable/)
	assert.deepEqual(page.form.systemPrefill, snapshot)
	assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "5000")
	failure = false
	await page.api.refresh()
	page.render()
	assert.equal(page.api.error, null)
	assert.equal(page.requests.length, 3)
})

test("closing and reopening a saved draft cancels late new-form results and preserves its snapshot", async () => {
	let complete
	const page = harness(
		() =>
			new Promise(resolve => {
				complete = resolve
			})
	)
	page.api.start(blank(2026))
	page.api.close()
	const saved = {
		...blank(2025),
		taxpayerName: "Saved reviewed name",
		systemPrefill: result(2025).sourceReview,
	}
	page.api.start(saved, true)
	complete(result(2026))
	await settle()
	page.render()
	assert.deepEqual(page.form, saved)
	await page.api.refresh()
	assert.equal(page.requests.length, 1)
	const edited = clone(saved)
	edited.year = "2024"
	page.api.change(edited)
	assert.deepEqual(page.form.systemPrefill, saved.systemPrefill)
	assert.equal(page.requests.length, 1)
})

test("short-period changes invalidate annual requests and never use full-year book amounts", async () => {
	const pending = []
	const page = harness(() => new Promise(resolve => pending.push(resolve)))
	page.api.start(blank(2026))
	const edited = clone(page.form)
	edited.shortPeriodReturn = "yes"
	page.api.change(edited)
	pending[0](result(2026))
	await settle()
	pending[1](result(2026))
	await settle()
	page.render()
	assert.equal(page.form.taxpayerName, "SOURCE REGISTERED NAME")
	assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "")
	assert.equal(page.form.systemPrefill, undefined)
	assert.ok(model.validateBir1701Form(page.form, true).shortPeriodReturn)
})

function completeForm() {
	const form = blank(2026)
	Object.assign(form, {
		taxpayerTin: "000000042",
		taxpayerName: "SOURCE TAXPAYER",
		taxpayerLastName: "TAXPAYER",
		taxpayerRdoCode: "042",
		registeredAddress: "Synthetic address",
		zipCode: "1000",
		taxpayerType: "single-proprietor",
		taxpayerAtc: "II012",
		taxpayerTaxRate: "graduated",
		taxpayerDeductionMethod: "osd",
		civilStatus: "single",
		dateOfBirth: "1990-01-01",
		taxpayerCitizenship: "FILIPINO",
		taxpayerClaimsForeignTaxCredits: "no",
		taxpayerExemptIncome: "no",
		taxpayerSpecialRateIncome: "no",
		amendedReturn: "no",
		shortPeriodReturn: "no",
		signatoryName: "SOURCE TAXPAYER",
	})
	form.taxpayerGraduated.sales = "1000"
	form.taxpayerGraduated.returns = "0"
	return form
}

test("filled export requires confirmed schedules and applicable joint spouse and mixed-income facts", () => {
	const form = completeForm()
	assert.deepEqual(Object.keys(model.validateBir1701Form(form, true)), [])
	form.taxpayerGraduated.sales = ""
	assert.ok(model.validateBir1701Form(form, true)["taxpayerGraduated.sales"])
	assert.equal(hasInvalidDraftFields(form, model.validateBir1701Form(form)), false)
	Object.assign(form, { civilStatus: "married", spouseHasIncome: "yes", filingStatus: "joint" })
	assert.ok(model.validateBir1701Form(form, true).spouseTaxRate)
	Object.assign(form, { taxpayerAtc: "II016", taxpayerTaxRate: "eight-percent" })
	assert.equal(model.calculateEightPercentBusiness(form, "taxpayer").reduction, 0)
	assert.ok(model.validateBir1701Form(form, true).employers)
	form.employers[0] = {
		owner: "taxpayer",
		name: "SYNTHETIC EMPLOYER",
		tin: "000000043",
		compensationIncome: "0",
		taxWithheld: "0",
	}
	form.taxpayerNonTaxableCompensation = "0"
	assert.equal(model.validateBir1701Form(form, true).employers, undefined)
})

test("blank PDF preview stays renderable with no chosen checkboxes or invented 8% reduction, and carries draft marks on all pages", async () => {
	const pdfLib = webRequire("pdf-lib")
	const template = await pdfLib.PDFDocument.create()
	for (let index = 0; index < 4; index++) template.addPage([624, 936])
	const bytes = await template.save()
	const pdf = load(`${forms}/1701-pdf.ts`)
	const drawn = []
	const original = pdfLib.PDFPage.prototype.drawText
	pdfLib.PDFPage.prototype.drawText = function (value, options) {
		drawn.push(value)
		return original.call(this, value, options)
	}
	try {
		const output = await pdf.buildFilledBir1701(
			blank(2026),
			bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
		)
		assert.equal((await pdfLib.PDFDocument.load(output)).getPageCount(), 4)
		assert.equal(drawn.filter(value => value === "X").length, 0)
		assert.equal(drawn.filter(value => value === "UNCONFIRMED DRAFT").length, 4)
		assert.ok(!drawn.join("").includes("250000"))
		drawn.length = 0
		await pdf.buildFilledBir1701(
			completeForm(),
			bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
		)
		assert.equal(drawn.filter(value => value === "UNCONFIRMED DRAFT").length, 0)
	} finally {
		pdfLib.PDFPage.prototype.drawText = original
	}
})

test("real four-page PDF preserves full long registered contact fields and keeps TIN positions unchanged", async () => {
	const pdfLib = webRequire("pdf-lib")
	const template = readFileSync(
		resolve(root, "apps/web/public/bir-forms/1701-Jan-2018-final-with-rates.pdf")
	)
	const templateBytes = template.buffer.slice(
		template.byteOffset,
		template.byteOffset + template.byteLength
	)
	const pdf = load(`${forms}/1701-pdf.ts`)
	const form = {
		...blank(2026),
		taxpayerTin: "00000004200000",
		taxpayerName: "SYNTHETIC TAXPAYER",
		registeredAddress:
			"Unit 12 Business Center Condominium, 98 Main Avenue, Central Village 1230 Example City, National Capital Region",
		emailAddress: "registered.filer@independentaccountingservices.test",
	}
	assert.ok(form.registeredAddress.length > 100)
	assert.ok(form.emailAddress.length > 43)
	const drawn = []
	const original = pdfLib.PDFPage.prototype.drawText
	pdfLib.PDFPage.prototype.drawText = function (value, options) {
		drawn.push({ value, page: this.doc.getPages().indexOf(this), ...options })
		return original.call(this, value, options)
	}
	try {
		await pdf.buildFilledBir1701(
			{ ...form, registeredAddress: "SHORT ADDRESS", emailAddress: "short@example.test" },
			templateBytes
		)
		const tinDraws = () =>
			drawn
				.filter(row => row.page === 0 && row.y > 780 && row.y < 800)
				.map(({ value, x, y, size }) => ({ value, x, y, size }))
		const originalTin = tinDraws()
		assert.ok(originalTin.length > 10)
		drawn.length = 0
		const output = await pdf.buildFilledBir1701(form, templateBytes)
		assert.deepEqual(tinDraws(), originalTin)
		const document = await pdfLib.PDFDocument.load(output)
		assert.equal(document.getPageCount(), 4)
		const reviewNotices = drawn.filter(
			row => row.value === "UNCONFIRMED DRAFT - NOT REVIEWED FOR FILING"
		)
		assert.equal(reviewNotices.length, 4)
		assert.ok(
			reviewNotices.every(row => row.y === document.getPage(row.page).getHeight() - 12),
			"review notices stay in the clear top margin, above the official form rows"
		)
		const email = drawn.find(row => row.value === form.emailAddress.toUpperCase())
		assert.ok(email, "the whole email is drawn as a continuous value")
		assert.ok(email.size >= 4.5)
		assert.ok(email.x + email.font.widthOfTextAtSize(email.value, email.size) <= 598.5)
		const address = drawn.filter(
			row => row.page === 0 && row.y > 660 && row.y < 690 && row.value.length > 10
		)
		assert.equal(address.map(row => row.value).join(" "), form.registeredAddress.toUpperCase())
		for (const row of address) {
			assert.ok(row.size >= 4.5)
			assert.ok(
				row.x + row.font.widthOfTextAtSize(row.value, row.size) <=
					(row.y > 675 ? 598.2 : 447.79) - 1
			)
		}
		const drawnText = []
		const contents = document.getPage(0).node.Contents()
		for (let index = 0; index < contents.size(); index++) {
			const stream = document.context.lookup(contents.get(index), pdfLib.PDFRawStream)
			const operators = Buffer.from(pdfLib.decodePDFRawStream(stream).decode()).toString("latin1")
			for (const match of operators.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g))
				drawnText.push(Buffer.from(match[1], "hex").toString("latin1"))
		}
		assert.ok(
			drawnText.includes(form.emailAddress.toUpperCase()),
			"serialized PDF contains every email character"
		)
		assert.ok(
			drawnText.join(" ").includes(form.registeredAddress.toUpperCase()),
			"serialized PDF contains every address character"
		)
		assert.equal(
			form.emailAddress,
			"registered.filer@independentaccountingservices.test",
			"form values remain verbatim"
		)
		if (process.env.BIR_1701_PDF_QA_DIR) {
			mkdirSync(process.env.BIR_1701_PDF_QA_DIR, { recursive: true })
			writeFileSync(resolve(process.env.BIR_1701_PDF_QA_DIR, "long-profile.pdf"), output)
		}
		drawn.length = 0
		const longerAddress = `${form.registeredAddress}, Additional Business Center Building and District, Second Main Avenue, Example Metropolitan Region`
		await pdf.buildFilledBir1701({ ...form, registeredAddress: longerAddress }, templateBytes)
		const wrapped = drawn.filter(
			row => row.page === 0 && row.y > 660 && row.y < 690 && row.value.length > 10
		)
		assert.equal(wrapped.length, 2, "a longer address uses both printed rows")
		assert.equal(wrapped.map(row => row.value).join(" "), longerAddress.toUpperCase())
		for (const row of wrapped)
			assert.ok(
				row.x + row.font.widthOfTextAtSize(row.value, row.size) <=
					(row.y > 675 ? 598.2 : 447.79) - 1
			)
		await assert.rejects(
			pdf.buildFilledBir1701({ ...form, emailAddress: "W".repeat(1000) }, templateBytes),
			/Registered email cannot fit.*without losing text/
		)
	} finally {
		pdfLib.PDFPage.prototype.drawText = original
	}
})

test("1701 source summary separates recorded books from missing tax facts and keeps details collapsed", () => {
	const { Bir1701FormModal } = load(`${forms}/1701-form-modal.tsx`, {
		react: {
			useState: initial => [initial, () => {}],
			useRef: initial => ({ current: initial }),
			useEffect() {},
			useCallback: callback => callback,
		},
	})
	const form = {
		...blank(2026),
		taxpayerName: "SOURCE REGISTERED NAME",
		systemPrefill: result(2026).sourceReview,
	}
	const tree = Bir1701FormModal({
		open: true,
		editing: false,
		form,
		onFormChange() {},
		onOpenChange() {},
		onSave() {},
		onDownload() {},
		isGenerating: false,
		previewSource: "about:blank",
		previewError: null,
		sourceError: "Source service unavailable.",
		sourcePeriodChanged: true,
		onReloadSources() {},
	})
	assert.match(text(tree), /previous source snapshot.*not been reverified/)
	assert.match(text(tree), /Blank schedules do not mean zero taxable income/)
	assert.match(text(tree), /Manually entered figures are retained/)
	assert.match(text(tree), /Loaded registered name; review the form/)
	assert.equal(nodes(tree).find(node => node.type === "details").props.open, undefined)
	assert.equal(
		nodes(tree).find(node => node.props?.id === "bir-1701-taxpayer-name").props.value,
		"SOURCE REGISTERED NAME"
	)
	assert.equal(
		nodes(tree).filter(
			node => node.type === "Checkbox" && node.props.checked && !node.props.id.includes("employer")
		).length,
		0
	)
})

test("switching a loaded annual draft to short period clears automatic income but preserves manual overrides", async () => {
	for (const manual of [false, true]) {
		const page = harness(async () => result(2026))
		page.api.start(blank(2026))
		await settle()
		page.render()
		if (manual) {
			const value = clone(page.form)
			value.taxpayerReconciliation.netIncomePerBooks = "750"
			page.api.change(value)
		}
		const next = clone(page.form)
		next.shortPeriodReturn = "yes"
		page.api.change(next)
		assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, manual ? "750" : "")
		assert.equal(page.form.systemPrefill, undefined)
		await settle()
		page.render()
		assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, manual ? "750" : "")
		assert.equal(page.form.systemPrefill, undefined)
	}
})

test("a response for the wrong filing year is rejected without applying identity or financial facts", async () => {
	const page = harness(async () => result(2025))
	page.api.start(blank(2026))
	await settle()
	page.render()
	assert.match(page.api.error, /does not match this filing year/)
	assert.equal(page.form.taxpayerName, "")
	assert.equal(page.form.taxpayerReconciliation.netIncomePerBooks, "")
	assert.equal(page.form.systemPrefill, undefined)
})
