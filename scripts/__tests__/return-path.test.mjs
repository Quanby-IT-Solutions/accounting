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
	ts.transpileModule(readFileSync(resolve(root, "apps/web/core/lib/return-path.ts"), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText,
	{ module, exports: module.exports }
)
const { loginRedirectPath, redirectQueryValue, safeReturnPath, withReturnQuery } = module.exports

test("login keeps the invoice path and query", () => {
	const invoice = "/accounting/sales-invoice?invoice=42"
	assert.equal(safeReturnPath(invoice), invoice)
	assert.equal(loginRedirectPath(invoice), `/login?redirect=${encodeURIComponent(invoice)}`)
	assert.equal(redirectQueryValue(`?redirect=${encodeURIComponent(invoice)}`), invoice)
	assert.equal(
		withReturnQuery("/accounting/client-workspaces", invoice),
		`/accounting/client-workspaces?redirect=${encodeURIComponent(invoice)}`
	)
})

test("an external or auth return address cannot replace the dashboard", () => {
	assert.equal(safeReturnPath("https://evil.example/phish"), "/dashboard")
	assert.equal(safeReturnPath("//evil.example"), "/dashboard")
	assert.equal(safeReturnPath("/login?redirect=/accounting/sales-invoice?invoice=1"), "/dashboard")
	assert.equal(safeReturnPath("/\\evil"), "/dashboard")
	assert.equal(
		withReturnQuery("/accounting/client-workspaces", "/dashboard"),
		"/accounting/client-workspaces"
	)
})
