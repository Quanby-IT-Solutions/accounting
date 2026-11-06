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
const { createBlankBir2551QForm, validateBir2551QForm } = load(
	"apps/web/app/(site)/(workspace)/accounting/bir-forms/2551q-model.ts",
	{ "@/features/bir-compliance/lib/tax-arithmetic": arithmetic }
)
const { hasInvalidDraftFields } = load(`${library}/form-draft.ts`)

for (const month of ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"])
	test(`calendar 2551Q rejects year-end month ${month} before save or download`, () => {
		const form = { ...createBlankBir2551QForm(), yearEndedMonth: month }
		const errors = validateBir2551QForm(form)
		assert.equal(errors.yearEndedMonth, "Calendar-year returns must end in December (12).")
		assert.equal(hasInvalidDraftFields(form, errors), true)
	})

test("calendar 2551Q accepts December without blocking an otherwise incomplete draft", () => {
	const form = createBlankBir2551QForm()
	assert.equal(form.periodType, "calendar")
	assert.equal(form.yearEndedMonth, "12")
	const errors = validateBir2551QForm(form)
	assert.equal(errors.yearEndedMonth, undefined)
	assert.equal(hasInvalidDraftFields(form, errors), false)
})

test("a fiscal 2551Q can retain a June year-end", () => {
	const form = { ...createBlankBir2551QForm(), periodType: "fiscal", yearEndedMonth: "06" }
	const errors = validateBir2551QForm(form)
	assert.equal(errors.yearEndedMonth, undefined)
	assert.equal(hasInvalidDraftFields(form, errors), false)
})

for (const month of ["", "0", "00", "13", "June"])
	test(`2551Q retains the invalid-month error for ${JSON.stringify(month)}`, () => {
		const errors = validateBir2551QForm({ ...createBlankBir2551QForm(), yearEndedMonth: month })
		assert.equal(errors.yearEndedMonth, "Enter a two-digit month.")
	})
