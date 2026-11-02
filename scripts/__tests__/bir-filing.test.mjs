import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { test } from "node:test"
import vm from "node:vm"

const root = process.cwd()
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(readFileSync(resolve(root, "packages/contracts/src/bir-filing.ts"), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText,
	{ module, exports: module.exports }
)
const { calculateBirDeadline: calculate, BIR_FORM_CODES, registeredBirFormCodes } = module.exports
const registrations = BIR_FORM_CODES.map(formType => ({ formType, filingStartDate: "2024-01-01" }))
const run = (formType, periodStart, periodEnd, extra = {}, rows = registrations) =>
	calculate({ formType, periodStart, periodEnd, filingChannel: "non_efps", ...extra }, rows)
for (const [form, start, end, due] of [
	["0619-E", "2026-01-01", "2026-01-31", "2026-02-10"],
	["0619-F", "2026-02-01", "2026-02-28", "2026-03-10"],
	["1601-C", "2026-12-01", "2026-12-31", "2027-01-15"],
	["1601-EQ", "2026-01-01", "2026-03-31", "2026-04-30"],
	["1601-FQ", "2026-10-01", "2026-12-31", "2027-01-31"],
	["1604-C", "2026-01-01", "2026-12-31", "2027-01-31"],
	["1604-F", "2026-01-01", "2026-12-31", "2027-01-31"],
	["1604-E", "2026-01-01", "2026-12-31", "2027-03-01"],
	...["1700", "1701", "1701A", "1701-MS", "1702-EX", "1702-RT", "1702-MX"].map(f => [
		f,
		"2026-01-01",
		"2026-12-31",
		"2027-04-15",
	]),
	["1701Q", "2026-01-01", "2026-03-31", "2026-05-15"],
	["1701Q", "2026-04-01", "2026-06-30", "2026-08-15"],
	["1701Q", "2026-07-01", "2026-09-30", "2026-11-15"],
	["1702Q", "2026-01-01", "2026-03-31", "2026-05-30"],
	["2000-DST", "2024-02-01", "2024-02-29", "2024-03-05"],
	["2550Q", "2026-10-01", "2026-12-31", "2027-01-25"],
	["2551Q", "2026-01-01", "2026-03-31", "2026-04-25"],
])
	test(`${form} ${end} calculates statutory base ${due}`, () => {
		const result = run(form, start, end)
		assert.equal(result.baseDueDate, due)
		assert.equal(result.status, "base_calculated")
		assert.equal(result.finalDueDate, null)
		assert.ok(result.source.startsWith("https://"))
		assert.ok(result.ruleVersion)
	})
test("fiscal quarters and annual dates cross calendar years correctly", () => {
	assert.equal(
		run("1702Q", "2025-10-01", "2025-12-31", { fiscalYearEndMonth: 9 }).baseDueDate,
		"2026-03-01"
	)
	assert.equal(
		run("1702Q", "2027-10-01", "2027-12-31", { fiscalYearEndMonth: 9 }).baseDueDate,
		"2028-02-29"
	)
	assert.equal(
		run("1702-RT", "2025-07-01", "2026-06-30", { fiscalYearEndMonth: 6 }).baseDueDate,
		"2026-10-15"
	)
})
test("rejects invalid dates, incomplete periods and fourth income-tax quarters", () => {
	for (const [f, s, e, x] of [
		["1601-C", "2026-02-01", "2026-02-29"],
		["2550Q", "2026-01-02", "2026-03-31"],
		["1701Q", "2026-10-01", "2026-12-31"],
		["1702Q", "2026-10-01", "2026-12-31"],
		["0619-E", "2026-03-01", "2026-03-31"],
		["1700", "2025-07-01", "2026-06-30", { fiscalYearEndMonth: 6 }],
		["2550Q", "2026-04-01", "2026-03-31"],
	])
		assert.throws(() => run(f, s, e, x))
})
test("registration is exact and malformed/unregistered data fails closed", () => {
	for (const rows of [null, {}, [], [null, 4, { formType: "VAT" }], [{ formType: "2551Q" }]])
		assert.throws(() => run("2550Q", "2026-01-01", "2026-03-31", {}, rows), /not registered/)
	assert.equal(registeredBirFormCodes([{ formType: " 1601 c " }, { formType: "1601-C" }]).length, 1)
})
test("missing, conflicting and mid-period registration dates require review", () => {
	for (const rows of [
		[{ formType: "2550Q" }],
		[{ formType: "2550Q", filingStartDate: "2026-02-01" }],
		[
			{ formType: "2550Q", filingStartDate: "2024-01-01" },
			{ formType: "2550Q", filingStartDate: "2025-01-01" },
		],
	])
		assert.equal(run("2550Q", "2026-01-01", "2026-03-31", {}, rows).status, "needs_review")
	assert.equal(
		run("2550Q", "2026-01-01", "2026-03-31", {}, [
			{ formType: "2550Q", filingStartDate: "2026-04-01" },
		]).status,
		"not_applicable"
	)
})
test("unverified channel schedules and event-based obligations never invent dates", () => {
	for (const [f, x] of [
		["0605", {}],
		["1601-C", { filingChannel: "efps" }],
		["0619-F", { filingChannel: "efps" }],
		["2550Q", { filingChannel: "unknown" }],
	]) {
		const r = run(f, "2026-01-01", "2026-01-31", x)
		assert.equal(r.status, "needs_review")
		assert.equal(r.baseDueDate, null)
	}
})
test("direct form URLs deny missing/other registrations before rendering a workspace", async () => {
	const compile = file =>
		ts.transpileModule(readFileSync(resolve(root, file), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText
	const catalog = { exports: {} }
	vm.runInNewContext(compile("apps/web/features/accounting-fmis/bir-form-catalog.ts"), {
		module: catalog,
		exports: catalog.exports,
	})
	let codes = []
	const page = { exports: {} }
	vm.runInNewContext(
		compile("apps/web/app/(site)/(workspace)/accounting/bir-forms/[formSlug]/page.tsx"),
		{
			module: page,
			exports: page.exports,
			require(name) {
				if (name === "react/jsx-runtime")
					return {
						jsx: (type, props) => ({ type, props }),
						jsxs: (type, props) => ({ type, props }),
						Fragment: "fragment",
					}
				if (name === "react") return { Suspense: "suspense" }
				if (name === "next/navigation")
					return {
						notFound: () => {
							throw Error("NOT_FOUND")
						},
					}
				if (name.endsWith("/setup-completion"))
					return { getSetupCompletionState: async () => ({ registeredBirForms: codes }) }
				if (name.endsWith("/bir-form-catalog")) return catalog.exports
				return new Proxy({}, { get: (_, key) => key })
			},
		}
	)
	for (const registered of [[], ["2551Q"], ["VAT"]]) {
		codes = registered
		await assert.rejects(
			page.exports.default({ params: Promise.resolve({ formSlug: "2550q" }) }),
			/NOT_FOUND/
		)
	}
	codes = ["2550Q"]
	assert.ok(await page.exports.default({ params: Promise.resolve({ formSlug: "2550q" }) }))
	await assert.rejects(
		page.exports.default({ params: Promise.resolve({ formSlug: "unknown" }) }),
		/NOT_FOUND/
	)
})
