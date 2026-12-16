import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const workspace = "apps/web/app/(site)/(workspace)"
const invoice = "/accounting/sales-invoice"
const legacyInvoice = "/accounting/sales-invoice-official-receipt"
const asJSON = value => JSON.parse(JSON.stringify(value))
const jsx = (type, props) => ({ type, props })

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			...globals,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				assert.ok(Object.hasOwn(imports, name), `Unexpected scope-test import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}

const routes = load("packages/contracts/src/app-routes.ts")
const progress = load("apps/web/core/lib/setup-progress.ts")
const removedRoutes = [
	"/accounting/chart-of-accounts",
	"/accounting/opening-trial-balance",
	"/accounting/accounts-payable",
	"/accounting/purchase-orders",
	"/accounting/payments",
	"/accounting/receipts",
	"/accounting/discounts",
	"/accounting/void-transactions",
	"/accounting/refund-transactions",
	"/accounting/sales-return",
	"/accounting/general-ledger",
	"/accounting/trial-balance",
	"/accounting/bir-forms",
	"/accounting/bir-forms/2550q",
	"/accounting/payroll",
	"/accounting/bi-analytics",
	"/shared/suppliers-directory",
	"/reports/iar",
	"/supply/inventory-item",
	"/superadmin/audit-trails",
]

function redirect(destination) {
	const error = new Error("NEXT_REDIRECT")
	error.destination = destination
	throw error
}

function redirectTo(destination) {
	return error => error.message === "NEXT_REDIRECT" && error.destination === destination
}

function routeAccess(grants) {
	return load(
		"apps/web/core/lib/user-route-access.ts",
		{
			"react": { cache: fn => fn },
			"@repo/contracts": routes,
			"./cookie-utils": { getCookieHeader: async () => "test-cookie" },
			"./utils": { getApiUrl: () => "https://backend.invalid/api/v1" },
		},
		{
			fetch: async () =>
				new Response(JSON.stringify({ userId: "invoice-user", allowedRoutes: grants })),
			console: { error() {} },
		}
	)
}

function dashboard(
	grants,
	session = { user: { id: "invoice-user", companyId: "same-company" } },
	onAccess
) {
	const access = routeAccess(grants)
	return load(`${workspace}/dashboard/page.tsx`, {
		"next/navigation": { redirect },
		"@repo/contracts": routes,
		"@/core/lib/user-route-access": {
			getUserRouteAccess: (...args) => {
				onAccess?.(...args)
				return access.getUserRouteAccess(...args)
			},
		},
		"@/features/dashboard/components/invoice-dashboard": { InvoiceDashboard: "InvoiceDashboard" },
		"@/services/better-auth/auth-server": { getSession: async () => session },
	}).default
}

function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	return text(value.props?.children)
}

test("stored grants for removed modules cannot reactivate their routes or children", () => {
	const oldDatabaseGrants = ["/accounting", invoice, ...removedRoutes]
	const normalized = routes.normalizeAllowedRoutes(oldDatabaseGrants)
	for (const pathname of removedRoutes) {
		assert.equal(routes.isAppRoutePath(pathname), false, pathname)
		assert.equal(normalized.includes(pathname), false, pathname)
		assert.equal(routes.isRouteAllowedByUser(pathname, oldDatabaseGrants), false, pathname)
		assert.equal(routes.isRouteAllowedByUser(`${pathname}/details`, oldDatabaseGrants), false)
	}
	assert.equal(normalized.includes(invoice), true)
})

test("invoice and valid scan bookmarks accept either existing invoice grant", () => {
	for (const grant of [invoice, legacyInvoice]) {
		for (const pathname of [invoice, legacyInvoice, `${invoice}/scan/42`]) {
			assert.equal(routes.isRouteAllowedByUser(pathname, [grant]), true)
			assert.equal(routes.isRouteAllowedByUser(pathname, ["/dashboard"]), false)
		}
		for (const pathname of [
			`${invoice}/scan/0`,
			`${invoice}/scan/other`,
			`${invoice}/scan/42/edit`,
		])
			assert.equal(routes.isRouteAllowedByUser(pathname, [grant]), false)
	}
})

test("offline invoice work and branch setup remain available to existing invoice users", () => {
	const offlineRoutes = [
		"/accounting/manual-invoices",
		"/accounting/offline-official-numbers",
		"/accounting/offline-reconciliation",
		"/accounting/reports/invoices-issued-during-downtime",
	]
	for (const pathname of offlineRoutes) {
		assert.equal(routes.isAppRoutePath(pathname), true)
		assert.equal(routes.isRouteAllowedByUser(pathname, [invoice]), true)
		assert.equal(routes.isRouteAllowedByUser(pathname, [legacyInvoice]), true)
		assert.equal(routes.isRouteAllowedByUser(pathname, [pathname]), true)
		assert.equal(routes.isRouteAllowedByUser(pathname, ["/accounting"]), false)
	}
	assert.equal(routes.isRouteAllowedByUser("/settings/branches", [legacyInvoice]), true)
	assert.equal(
		routes.isRouteAllowedByUser("/settings/branches", ["/accounting/company-profile"]),
		true
	)
	assert.equal(routes.isRouteAllowedByUser("/accounting/client-workspaces", []), true)
})

test("invoice onboarding asks for company, tax, and template without accounting setup", () => {
	assert.deepEqual(asJSON(progress.SETUP_FLOW_STEPS.map(step => step.key)), [
		"company",
		"tax",
		"template",
	])
	assert.deepEqual(asJSON(progress.pendingSetupRoutes(progress.EMPTY_SETUP_PROGRESS)), [
		"/accounting/company-profile",
		"/accounting/tax-configuration",
		"/accounting/receipt-template",
	])
	const ready = progress.normalizeSetupProgress({
		companyId: "same-company",
		setupSteps: { company: true, tax: true, template: true, accounts: false, opening: false },
	})
	assert.deepEqual(asJSON(progress.pendingSetupRoutes(ready)), [])
})

test("legacy company progress keeps saved history and completed onboarding", () => {
	const legacy = progress.normalizeSetupProgress({
		companyId: "same-company",
		isComplete: true,
		onboardingFinished: false,
		setupSteps: { company: true, tax: false, template: true, accounts: true, opening: true },
		skippedSteps: ["accounts", "opening", "tax", "unknown"],
	})
	assert.equal(legacy.companyId, "same-company")
	assert.equal(legacy.onboardingFinished, true)
	assert.equal(legacy.setupSteps.accounts, true)
	assert.equal(legacy.setupSteps.opening, true)
	assert.deepEqual(asJSON(legacy.skippedSteps), ["tax"])
	assert.deepEqual(asJSON(progress.pendingSetupRoutes(legacy)), ["/accounting/tax-configuration"])
})

test("home opens the public site and accounting opens invoices directly", () => {
	const home = load("apps/web/app/(site)/(public)/(marketing)/(public-pages)/page.tsx", {
		"@/features/landing/components/marketing-home": { MarketingHome: "MarketingHome" },
		"@/features/landing/lib/marketing-metadata": { marketingMetadata: () => ({}) },
	}).default
	assert.equal(home().type, "MarketingHome")
	const page = load(`${workspace}/accounting/page.tsx`, {
		"next/navigation": { redirect },
	}).default
	assert.throws(() => page(), redirectTo(invoice))
})

test("dashboard renders scoped reports for existing canonical and legacy invoice grants", async () => {
	for (const grant of [invoice, legacyInvoice]) {
		const page = await dashboard([grant])()
		assert.equal(page.type, "InvoiceDashboard")
		assert.deepEqual(asJSON(page.props), { companyId: "same-company", userId: "invoice-user" })
	}
})

test("dashboard fails closed before tenant reads when a company assignment is missing", async () => {
	for (const companyId of [undefined, null, "", "   "]) {
		let reads = 0
		const page = await dashboard(
			[invoice],
			{ user: { id: "invoice-user", companyId } },
			() => reads++
		)()
		assert.match(text(page), /Company workspace required/)
		assert.equal(reads, 0)
		assert.notEqual(page.type, "InvoiceDashboard")
	}
})

test("top-level navigation keeps the three invoicing pages while setup children and search retain supporting pages", () => {
	const {
		INVOICE_NAVIGATION: items,
		INVOICE_SETUP_NAVIGATION: setup,
		INVOICE_PAGE_DIRECTORY: directory,
	} = load("apps/web/core/components/sidebar/invoice-navigation.ts")
	assert.deepEqual(asJSON(items[0]), {
		title: "Dashboard",
		href: "/dashboard",
		description: "Review invoice totals, statuses, and reports.",
		section: "invoice",
	})
	assert.equal(items[1].href, invoice)
	assert.deepEqual(asJSON(items.map(item => [item.title, item.href])), [
		["Dashboard", "/dashboard"],
		["Invoice", invoice],
		["Credit Memo", "/accounting/credit-memo"],
		["Audit Trail", "/accounting/audit-trail"], // audit-trail restore
	])
	assert.equal(
		setup.some(item => item.href === "/accounting/invoice-setup"),
		true
	)
	for (const href of [
		"/accounting/company-profile",
		"/settings/branches",
		"/accounting/manual-invoices",
		"/accounting/user-management",
	]) {
		assert.equal(
			items.some(item => item.href === href),
			false
		)
		assert.equal(
			directory.some(item => item.href === href),
			true
		)
	}
})

test("the rendered sidebar has the requested module links without an extra create-invoice group", () => {
	const navigation = load("apps/web/core/components/sidebar/invoice-navigation.ts")
	const permitted = load("apps/web/core/lib/route-access.ts", {
		"@repo/contracts": { ...routes, roleHasAnyCapability: () => true },
	})
	const names = new Proxy({}, { get: (_, key) => key })
	const sidebar = load("apps/web/core/components/sidebar/app-sidebar.tsx", {
		"next/link": { default: "Link" },
		"@hugeicons/core-free-icons": names,
		"@repo/contracts": routes,
		"@repo/contracts/product-identity": { PRODUCT_IDENTITY: "Quanby E-Invoicing — Version 1" },
		"@/core/components/brand/qaccounting-brand": { QAccountingBrand: "Brand" },
		"@/core/components/ui/sidebar": names,
		"@/core/lib/app-access": { extractAppRoleOrDefault: () => "accountant" },
		"@/core/lib/route-access": permitted,
		"@/features/branch-workspaces/components/branch-workspaces-provider": {
			BranchWorkspacesProvider: "BranchWorkspacesProvider",
			BranchWorkspaceSwitcher: "BranchWorkspaceSwitcher",
		},
		"@/features/client-workspaces/components/client-workspaces-provider": {
			ClientWorkspaceSwitcher: "WorkspaceSwitcher",
		},
		"./invoice-navigation": navigation,
		"./nav-main": { NavMain: "NavMain" },
		"./nav-user": { NavUser: "NavUser" },
		"./workspace-sidebar.module.css": { default: names },
	}).AppSidebar
	function find(value, type) {
		if (Array.isArray(value)) return value.flatMap(child => find(child, type))
		if (!value || typeof value !== "object") return []
		return [...(value.type === type ? [value] : []), ...find(value.props?.children, type)]
	}
	for (const grant of [invoice, legacyInvoice]) {
		const tree = sidebar({
			session: { user: { id: "invoice-user" } },
			allowedRoutes: ["/dashboard", grant, "/accounting/company-profile"],
		})
		const groups = find(tree, "NavMain")
		assert.equal(groups.length, 1)
		assert.deepEqual(asJSON(groups[0].props.items.map(item => item.title)), [
			"Dashboard",
			"Invoice",
			"Credit Memo",
			"Setup",
		])
		assert.deepEqual(asJSON(groups[0].props.items[3].items.map(item => item.title)), [
			"Company Profile",
			"Invoice Setup",
			"Branch & Numbering",
		])
		assert.doesNotMatch(text(tree), /Create invoice|Invoice setup|Settings/)
	}
	const restricted = sidebar({
		session: { user: { id: "invoice-user" } },
		allowedRoutes: ["/dashboard", "/accounting/credit-memo"],
	})
	assert.deepEqual(asJSON(find(restricted, "NavMain")[0].props.items.map(item => item.title)), [
		"Dashboard",
	])

	for (const user of [
		{ id: "platform-admin", isPlatformAdmin: true },
		{ id: "company-admin", isAdmin: true, isPlatformAdmin: false },
		{ id: "firm-admin", isFirmAdmin: true, isPlatformAdmin: false },
		{ id: "accountant" },
	]) {
		const tree = sidebar({
			session: { user },
			allowedRoutes: ["/dashboard", routes.RELEASE_LOG_ROUTE],
		})
		const setup = find(tree, "NavMain")[0].props.items.find(item => item.title === "Setup")
		assert.equal(
			Boolean(setup?.items.some(item => item.url === routes.RELEASE_LOG_ROUTE)),
			user.isPlatformAdmin === true,
			user.id
		)
	}
})

test("a user without invoice access reaches an access notice without a redirect loop", async () => {
	for (const grants of [[], ["/dashboard"], removedRoutes]) {
		const access = await routeAccess(grants).getUserRouteAccess("invoice-user")
		assert.deepEqual(asJSON(access.allowedRoutes), ["/dashboard"])
		assert.equal(routes.isRouteAllowedByUser(invoice, access.allowedRoutes), false)
		assert.equal(
			routes.isRouteAllowedByUser(access.restrictedRedirectPath, access.allowedRoutes),
			true
		)
		const page = await dashboard(grants)()
		assert.match(text(page), /Invoice access required/)
		assert.match(text(page), /company administrator/)
	}
})

test("dashboard still requires authentication", async () => {
	await assert.rejects(dashboard([invoice], null)(), redirectTo("/login"))
})
