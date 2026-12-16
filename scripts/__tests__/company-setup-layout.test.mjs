import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/app/(site)/(workspace)/accounting/company-profile/page.tsx"),
			"utf8"
		),
		{
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}
	).outputText,
	{
		module,
		exports: module.exports,
		require(name) {
			if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }) }
			return {}
		},
	}
)
const { fields, formSections, onboardingLayout: layout } = module.exports.default().props
const shown = [
	...layout.needed.fields,
	...layout.onFile.fields,
	...layout.sections.flatMap(section => [...section.fields]),
]

test("first-time company setup never hides a required or live-invoicing field", () => {
	for (const field of fields.filter(field => field.required || field.requiredForLive))
		assert.ok(shown.includes(field.key), field.key)
})

test("first-time company setup shows every seller fact a BIR invoice prints", () => {
	for (const key of [
		"legalName",
		"tradeName",
		"businessAddress",
		"businessTaxRegime",
		"tin",
		"branchCode",
		"eInvoicePermitNo",
		"eInvoicePermitIssuedAt",
		"eInvoicePermitValidUntil",
	])
		assert.ok(shown.includes(key), key)
})

test("the shorter setup places known fields once and the full profile keeps them all", () => {
	const all = formSections.flatMap(section => [...section.fields])
	assert.equal(shown.length, new Set(shown).size)
	for (const key of shown) assert.ok(all.includes(key), key)
	assert.equal(all.length, fields.length)
})

test("setup leaves registered taxes to the full profile and hides no other field", () => {
	assert.deepEqual([...layout.profileOnly], ["registeredTaxTypes"])
	const field = fields.find(field => field.key === "registeredTaxTypes")
	assert.ok(field, "the full Company Profile keeps registered taxes")
	assert.notEqual(field.required, true)
	assert.ok(!shown.includes("registeredTaxTypes"))
})
