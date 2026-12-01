import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const nodeRequire = createRequire(resolve(root, "package.json"))
const ts = nodeRequire("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "packages/contracts/src/buyer-access-token.ts"), "utf8"),
		{
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				esModuleInterop: true,
			},
		}
	).outputText,
	{
		module,
		exports: module.exports,
		require: name =>
			name === "node:crypto" || name === "crypto" ? nodeRequire("node:crypto") : undefined,
	}
)
const { customerInvoiceUrl, newBuyerAccessToken, hashBuyerAccessToken } = module.exports

test("a customer invoice link is an unguessable public path", () => {
	const token = newBuyerAccessToken()
	assert.equal(token.length >= 32, true)
	assert.equal(
		customerInvoiceUrl("https://app.example/books/", token),
		`https://app.example/books/i/${token}`
	)
	assert.equal(hashBuyerAccessToken(token).includes(token), false)
	assert.notEqual(
		customerInvoiceUrl("https://app.example", token).includes("/accounting/sales-invoice/scan/"),
		true
	)
})
