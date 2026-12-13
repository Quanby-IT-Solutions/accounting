import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, name) => name })
function load(path, imports = {}, appended = "") {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8") + appended, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			URLSearchParams,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected navigation import: ${name}`)
			},
		}
	)
	return module.exports
}
const roles = load("packages/contracts/src/app-roles.ts")
const routes = load("packages/contracts/src/app-routes.ts")
const access = load("apps/web/core/lib/route-access.ts", {
	"@repo/contracts": { ...roles, ...routes },
})
const modules = load("apps/web/features/accounting-fmis/accounting-modules.ts")
const navigations = []
const sidebar = load(
	"apps/web/core/components/sidebar/app-sidebar.tsx",
	{
		"react": { useState: initial => [initial, () => {}] },
		"react-dom": { flushSync: fn => fn() },
		"next/link": { default: "Link" },
		"next/navigation": { useRouter: () => ({ push: path => navigations.push(path) }) },
		"@hugeicons/core-free-icons": names,
		"@hugeicons/react": names,
		"@/core/components/brand/qaccounting-brand": names,
		"@/core/components/ui/button": names,
		"@/core/components/ui/dialog": names,
		"@/core/components/ui/sidebar": {
			...names,
			useSidebar: () => ({ isMobile: false, state: "expanded", setOpenMobile() {} }),
		},
		"@/core/lib/app-access": { canAccessAnyCapability: roles.roleHasAnyCapability },
		"@/core/lib/route-access": access,
		"@/core/lib/setup-progress": {},
		"@/features/accounting-fmis/accounting-modules": modules,
		"@/features/accounting-fmis/bir-form-catalog": { getCompanyBirFormGroups: () => [] },
		"@/features/client-workspaces/components/client-workspaces-provider": names,
		"@/features/notifications/api/use-notifications": names,
		"@/features/statutory-sales-books/statutory-books": { STATUTORY_SALES_BOOKS: [] },
		"@/app/(site)/(workspace)/accounting/components/setup-onboarding-context": {},
		"./nav-main": names,
		"./nav-user": names,
		"./workspace-sidebar.module.css": { default: names },
	},
	"\nexport { getQuanbySections, QuickSourceDocumentAction }\n"
)
const { activeNavigationItem } = load("apps/web/core/components/sidebar/nav-main.tsx", {
	"react": {},
	"next/link": names,
	"next/navigation": names,
	"@hugeicons/core-free-icons": names,
	"@hugeicons/react": names,
	"@/core/components/ui/sidebar": names,
	"./workspace-sidebar.module.css": { default: names },
})
const nodes = value =>
	Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children), ...nodes(value.props?.render)]
			: []

test("legacy AP navigation retains both purchase pages while an Orders-only grant stays narrow", () => {
	const sourceItems = grants =>
		sidebar
			.getQuanbySections("accountant", "Invoice", grants, [])
			.flatMap(section => section.items)
			.find(group => group.title === "Source Documents").items
	assert.deepEqual(
		Array.from(sourceItems(["/accounting/accounts-payable"]), item => item.url),
		["/accounting/accounts-payable", "/accounting/purchase-orders"]
	)
	assert.deepEqual(
		Array.from(sourceItems(["/accounting/purchase-orders"]), item => item.url),
		["/accounting/purchase-orders"]
	)
	assert.equal(
		access.canAccessRouteForUser(null, "/accounting/purchase-orders", [
			"/accounting/purchase-orders",
		]),
		false
	)
})

test("quick entry offers only authorized source destinations without requiring the hub grant", () => {
	const quickLinks = grants => {
		navigations.length = 0
		for (const node of nodes(
			sidebar.QuickSourceDocumentAction({ role: "accountant", allowedRoutes: grants })
		)) {
			if (node.props?.["aria-label"]?.startsWith("Manual entry for ")) node.props.onClick()
		}
		return [...navigations]
	}
	assert.deepEqual(quickLinks(["/accounting/purchase-orders"]), [
		"/accounting/purchase-orders?create=1",
	])
	assert.deepEqual(quickLinks(["/accounting/accounts-payable"]), [
		"/accounting/accounts-payable?tab=invoices&create=1",
		"/accounting/purchase-orders?create=1",
	])
	assert.equal(
		sidebar.QuickSourceDocumentAction({ role: "accountant", allowedRoutes: ["/dashboard"] }),
		null
	)
})

test("sidebar adds focused CAS views only when the underlying module is granted", () => {
	const leaves = grants =>
		sidebar
			.getQuanbySections("accountant", "Invoice", grants, [])[0]
			.items.flatMap(item => item.items ?? [item])
	const tax = "/accounting/tax-management"
	const treasury = "/accounting/treasury"
	const ledger = "/accounting/general-ledger"
	const invoice = "/accounting/sales-invoice"
	const payables = "/accounting/accounts-payable"
	const expenseTracking = `${payables}?view=expenses`
	const links = new Set(leaves([tax, treasury, ledger, invoice, payables]).map(item => item.url))
	assert(links.has(`${ledger}?view=subsidiary-ledger`))
	assert(links.has(`${invoice}?view=electronic-sales-report`))
	assert(links.has(`${tax}?tab=source-lines`))
	assert(links.has(expenseTracking))
	assert(!leaves([invoice]).some(item => item.url === expenseTracking))
	assert(!links.has(tax))
	assert(!links.has(`${treasury}?tab=bank-accounts`))
	assert(!links.has("/accounting/payroll?tab=employees"))
	const operatorLinks = new Set(
		leaves([tax, treasury, "/superadmin/audit-trails"]).map(item => item.url)
	)
	assert(operatorLinks.has(tax))
	assert(operatorLinks.has(`${treasury}?tab=bank-accounts`))
})

test("sidebar highlights the most specific link for shared pages and ignores unrelated filters", () => {
	const items = [
		{ url: "/accounting/payments" },
		{ url: "/accounting/payments?instrument=check" },
		{ url: "/accounting/payments?instrument=ada" },
		{ url: "/accounting/payments/details" },
	]
	const active = (path, query) => activeNavigationItem(items, path, new URLSearchParams(query))
	assert.equal(active("/accounting/payments", "instrument=check&search=demo"), items[1])
	assert.equal(active("/accounting/payments", "instrument=ada"), items[2])
	assert.equal(active("/accounting/payments", "instrument=unknown"), items[0])
	assert.equal(active("/accounting/payments/details", "instrument=check"), items[3])
	assert.equal(active("/accounting/payments-export", "instrument=ada"), undefined)
})

test("accounting directory and help distinguish paid purchase capture from unpaid orders", () => {
	const invoice = modules.ACCOUNTING_MODULES.find(module => module.slug === "accounts-payable")
	const order = modules.ACCOUNTING_MODULES.find(module => module.slug === "purchase-orders")
	assert.equal(invoice.accessCapability, "module.accounting.accounts-payable")
	assert.equal(order.accessCapability, invoice.accessCapability)
	assert.match(invoice.description, /paid/)
	assert.match(order.description, /unpaid/)
	const tours = load("apps/web/features/page-tour/lib/accounting-tours.ts", {
		"@/features/accounting-fmis/bir-form-catalog": { BIR_FORM_CATALOG: [] },
	}).ACCOUNTING_TOURS
	assert.match(
		tours["/accounting/purchase-orders"].steps.map(step => step.content).join(" "),
		/creates no cash disbursement or payment record/
	)
	assert.match(
		tours["/accounting/accounts-payable"].steps.map(step => step.content).join(" "),
		/purchase and its payment together/
	)
})
