import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function contract(path) {
	const module = { exports: {} }
	const source = ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	vm.runInNewContext(source, { module, exports: module.exports })
	return module.exports
}
const roles = contract("packages/contracts/src/app-roles.ts")
const routes = contract("packages/contracts/src/app-routes.ts")

test("Accountant retains accounting work capabilities without receiving user administration", () => {
	for (const capability of [
		"sales.invoice_receipt",
		"accounting.general_journal",
		"accounting.general_ledger",
		"setup.chart_of_accounts",
		"setup.tax_configuration",
		"reports.bir",
	])
		assert.equal(roles.roleHasCapability("accountant", capability), true, capability)
	for (const capability of [
		"admin.user_management",
		"admin.approval_sequence",
		"setup.users_roles",
		"setup.company_profile",
		"module.accounting.user-access-and-management",
	])
		assert.equal(roles.roleHasCapability("accountant", capability), false, capability)
	assert.equal(roles.isSuperAdministrator("accountant"), false)
	assert.equal(roles.toAppRole("accountant"), "accountant")
	assert.equal(roles.APP_ROLE_LABELS.accountant, "Accountant (Cashier)")
})

test("the shown role follows the account's authority, not only its stored role", () => {
	const label = roles.accountRoleLabel
	assert.equal(label({ role: "accountant", isOnboardingAdmin: true }), "Superadmin")
	assert.equal(label({ role: "super_administrator", isAdmin: true }), "Admin")
	assert.equal(label({ role: "accountant", isAdmin: true }), "Admin")
	assert.equal(label({ role: "accountant", isAdmin: false }), "Accountant (Cashier)")
})

test("company Admin and Accountant grants contain their company pages and exclude platform pages", () => {
	assert.equal(routes.COMPANY_ADMIN_APP_ROUTE_PATHS.includes(routes.USER_MANAGEMENT_ROUTE), true)
	assert.equal(routes.ACCOUNTANT_APP_ROUTE_PATHS.includes(routes.USER_MANAGEMENT_ROUTE), false)
	assert.equal(routes.ACCOUNTANT_APP_ROUTE_PATHS.includes("/accounting/users-roles"), false)
	assert.equal(routes.ACCOUNTANT_APP_ROUTE_PATHS.includes("/accounting/company-profile"), false)
	assert.equal(routes.ACCOUNTANT_APP_ROUTE_PATHS.includes("/accounting/branch-setup"), false)
	assert.equal(routes.COMPANY_ADMIN_APP_ROUTE_PATHS.includes("/accounting/company-profile"), true)
	for (const roleRoutes of [
		routes.COMPANY_ADMIN_APP_ROUTE_PATHS,
		routes.ACCOUNTANT_APP_ROUTE_PATHS,
	]) {
		assert.equal(roleRoutes.includes("/accounting/sales-invoice"), true)
		assert.equal(roleRoutes.includes("/accounting/receipt-template"), true)
		assert.equal(roleRoutes.includes("/account"), true)
		assert.equal(
			roleRoutes.some(path => path.startsWith("/superadmin/")),
			false
		)
	}
})

test("legacy administrator values keep their previous meaning while the owner label becomes Admin", () => {
	assert.equal(roles.toAppRole("super_administrator"), "super_administrator")
	assert.equal(roles.toAppRole("system_admin"), "super_administrator")
	assert.equal(roles.toAppRole("accounting_officer"), "super_administrator")
	assert.equal(roles.toLegacyAccessRole("accountant"), "accounting")
	assert.equal(roles.APP_ROLE_LABELS.super_administrator, "Admin")
	assert.equal(roles.roleHasCapability("super_administrator", "setup.users_roles"), true)
})
