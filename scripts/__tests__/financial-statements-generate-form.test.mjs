import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const require = createRequire(resolve(root, "packages/contracts/package.json"))

function load(path) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				throw new Error(`Unexpected import: ${name}`)
			},
		}
	)
	return module.exports
}

const { toGenerateStatementPayload, validateGenerateStatementForm } = load(
	"apps/web/features/financial-statements/lib/generate-statement-form.ts"
)

const { GenerateFinancialStatementRunSchema } = require(
	resolve(
		root,
		"packages/contracts/dist/modules/v1/financial-statements/financial-statements.schema.js"
	)
)

test("requires statement type and reporting period", () => {
	assert.equal(
		validateGenerateStatementForm({
			statementType: "",
			periodId: null,
			comparativePeriodId: null,
		}),
		"Select a statement type."
	)
	assert.equal(
		validateGenerateStatementForm({
			statementType: "income_statement",
			periodId: null,
			comparativePeriodId: null,
		}),
		"Select a reporting period."
	)
})

test("rejects the same period for comparison", () => {
	assert.equal(
		validateGenerateStatementForm({
			statementType: "balance_sheet",
			periodId: 12,
			comparativePeriodId: 12,
		}),
		"Comparative period must be different from the reporting period."
	)
})

test("allows no comparison and builds payload without comparativePeriodId", () => {
	const values = {
		statementType: "cash_flow",
		periodId: 8,
		comparativePeriodId: null,
	}
	assert.equal(validateGenerateStatementForm(values), null)
	assert.deepEqual(JSON.parse(JSON.stringify(toGenerateStatementPayload(values))), {
		statementType: "cash_flow",
		periodId: 8,
	})
})

test("includes comparative period when it differs", () => {
	const values = {
		statementType: "retained_earnings",
		periodId: 8,
		comparativePeriodId: 3,
	}
	assert.equal(validateGenerateStatementForm(values), null)
	assert.deepEqual(JSON.parse(JSON.stringify(toGenerateStatementPayload(values))), {
		statementType: "retained_earnings",
		periodId: 8,
		comparativePeriodId: 3,
	})
})

test("contract schema rejects same-period comparative selection", () => {
	const parsed = GenerateFinancialStatementRunSchema.safeParse({
		statementType: "income_statement",
		periodId: 10,
		comparativePeriodId: 10,
	})
	assert.equal(parsed.success, false)
	assert.match(
		parsed.error.issues.map(issue => issue.message).join(" "),
		/Comparative period must be different/
	)
})

test("contract schema accepts distinct comparative period", () => {
	const parsed = GenerateFinancialStatementRunSchema.safeParse({
		statementType: "income_statement",
		periodId: 10,
		comparativePeriodId: 9,
	})
	assert.equal(parsed.success, true)
})
