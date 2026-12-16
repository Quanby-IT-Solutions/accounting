import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function load(path, imports = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{ module, exports: module.exports, require: name => imports[name] ?? {} }
	)
	return module.exports
}
const contracts = {
	...load("packages/contracts/src/app-routes.ts"),
	...load("packages/contracts/src/app-roles.ts"),
}
const { dashboardActions } = load("apps/web/features/dashboard/components/invoice-dashboard.tsx")
const { extractAppRole } = load("apps/web/core/lib/app-access.ts", { "@repo/contracts": contracts })
const { canAccessRouteForUser } = load("apps/web/core/lib/route-access.ts", {
	"@repo/contracts": contracts,
})
const titles = (...args) => Array.from(dashboardActions(...args), action => action.title)

test("an Admin sees the company setup shortcuts", () => {
	assert.deepEqual(titles(true), [
		"Create invoice",
		"Credit memo",
		"Invoice template",
		"Branches and numbering",
		"Paper invoices",
	])
})

test("an Accountant (Cashier) sees daily work, and only the pages they were given", () => {
	assert.deepEqual(titles(false, contracts.ACCOUNTANT_APP_ROUTE_PATHS), [
		"Create invoice",
		"Credit memo",
		"Customers",
		"Products and services",
		"Paper invoices",
	])
	assert.deepEqual(titles(false, ["/dashboard", "/accounting/sales-invoice"]), [
		"Create invoice",
		"Credit memo",
		"Paper invoices",
	])
})

test("every dashboard shortcut opens for the role it is shown to", () => {
	for (const [isAdmin, routes] of [
		[true, contracts.COMPANY_ADMIN_APP_ROUTE_PATHS],
		[false, contracts.ACCOUNTANT_APP_ROUTE_PATHS],
		[false, ["/dashboard", "/accounting/sales-invoice"]],
	])
		for (const { href } of dashboardActions(isAdmin, routes))
			assert.equal(contracts.isRouteAllowedByUser(href.split("?")[0], routes), true, href)
})

test("the menu follows the verified administrator flag, not the stored role name", () => {
	const pages = ["/accounting/company-profile", "/accounting/user-management"]
	const opens = (user, routes) =>
		pages.map(page => canAccessRouteForUser(extractAppRole(user), page, routes))
	assert.deepEqual(
		opens({ role: "accountant", isAdmin: true }, contracts.COMPANY_ADMIN_APP_ROUTE_PATHS),
		[true, true]
	)
	assert.deepEqual(
		opens({ role: "accountant", isAdmin: false }, contracts.ACCOUNTANT_APP_ROUTE_PATHS),
		[false, false]
	)
	assert.equal(extractAppRole({ role: "accountant", isAdmin: "true" }), "accountant")
})
