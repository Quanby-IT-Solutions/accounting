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
		readFileSync(resolve(root, "apps/web/features/accounts-payable/lib/purchase-vat.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{ module, exports: module.exports }
)
const { purchaseLineAmounts, suggestedVat, vatFromInclusive } = module.exports

test("VAT on a VAT-inclusive amount is amount divided by 1.12 times 0.12", () => {
	assert.equal(vatFromInclusive(1120), 120)
	assert.equal(vatFromInclusive(100), 10.71)
	assert.equal(suggestedVat(1, 100, "exempt"), 0)
	assert.equal(suggestedVat(1, 100, "zero_rated"), 0)
})

test("an overridden VAT amount stays on the line and net remains gross minus VAT", () => {
	const amounts = purchaseLineAmounts(1, 100, 10, "vatable")
	assert.equal(amounts.tax, 10)
	assert.equal(amounts.net, 90)
	assert.equal(amounts.total, 100)
	assert.equal(purchaseLineAmounts(2, 50, 15, "exempt").tax, 0)
})
