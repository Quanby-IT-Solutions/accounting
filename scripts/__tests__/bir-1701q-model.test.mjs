import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const library = "apps/web/features/bir-compliance/lib"
function load(file, dependencies = {}) {
	const module = { exports: {} }
	const code = ts.transpileModule(readFileSync(resolve(root, file), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	vm.runInNewContext(code, {
		module,
		exports: module.exports,
		require: name => {
			assert.ok(name in dependencies, `Unexpected dependency ${name}`)
			return dependencies[name]
		},
	})
	return module.exports
}
const arithmetic = load(`${library}/tax-arithmetic.ts`, {
	"./contact-number": load(`${library}/contact-number.ts`),
})
const { createBlankBir1701QForm, validateBir1701QForm } = load(
	"apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-model.ts",
	{ "@/features/bir-compliance/lib/tax-arithmetic": arithmetic }
)
const { hasInvalidDraftFields } = load(`${library}/form-draft.ts`)

for (const year of ["2018", "2026", "9999"])
	for (const quarter of ["first", "second", "third"])
		test(`1701Q accepts ${year} ${quarter} with incomplete taxpayer fields`, () => {
			const form = { ...createBlankBir1701QForm(), year, quarter }
			const errors = validateBir1701QForm(form)
			assert.equal(errors.year, undefined)
			assert.equal(errors.quarter, undefined)
			assert.ok(errors.taxpayerTin)
			assert.equal(hasInvalidDraftFields(form, errors), false)
		})

for (const year of ["2017", "0000", "10000", "26", "2e3", "2026.0"])
	test(`1701Q blocks populated invalid year ${year}`, () => {
		const form = { ...createBlankBir1701QForm(), year }
		const errors = validateBir1701QForm(form)
		assert.ok(errors.year)
		assert.equal(hasInvalidDraftFields(form, errors), true)
	})

for (const quarter of ["fourth", "4", "4th", "1", "invalid"])
	test(`1701Q blocks unsupported runtime quarter ${quarter}`, () => {
		const form = { ...createBlankBir1701QForm(), quarter }
		const errors = validateBir1701QForm(form)
		assert.match(errors.quarter, /first, second, or third/)
		assert.equal(hasInvalidDraftFields(form, errors), true)
	})

test("1701Q exposes missing period errors without making empty drafts financially complete", () => {
	const errors = validateBir1701QForm({ ...createBlankBir1701QForm(), year: "", quarter: "" })
	assert.ok(errors.year)
	assert.ok(errors.quarter)
	assert.ok(errors.taxpayerTin)
	assert.ok(errors.signatoryName)
})
