import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const setup = "/accounting/invoice-setup"
const jsx = (type, props) => ({ type, props })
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
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				assert.ok(Object.hasOwn(imports, name), `Unexpected Invoice Setup import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}
const routes = load("packages/contracts/src/app-routes.ts")
const roles = load("packages/contracts/src/app-roles.ts")
const access = load("apps/web/core/lib/route-access.ts", {
	"@repo/contracts": { ...routes, ...roles },
})
const json = value => JSON.parse(JSON.stringify(value))

test("existing invoice and relevant setup grants can view Invoice Setup without a permission reset", () => {
	assert.equal(routes.isAppRoutePath(setup), true)
	for (const grant of [
		setup,
		"/accounting/sales-invoice",
		"/accounting/sales-invoice-official-receipt",
		"/accounting/receipt-template",
		"/accounting/company-profile",
		"/accounting/branch-setup",
		"/accounting/tax-configuration",
	]) {
		assert.equal(routes.isRouteAllowedByUser(setup, [grant]), true, grant)
		assert.equal(access.canAccessRouteForUser("accountant", setup, [grant]), true, grant)
	}
	assert.equal(routes.COMPANY_ADMIN_APP_ROUTE_PATHS.includes(setup), true)
	assert.equal(routes.ACCOUNTANT_APP_ROUTE_PATHS.includes(setup), true)
	assert.deepEqual(json(routes.normalizeAllowedRoutes([setup])), ["/dashboard", setup])
})

test("Invoice Setup is a view grant and cannot reopen editing pages or unrelated modules", () => {
	for (const grant of [
		"/dashboard",
		"/accounting",
		"/account",
		"/accounting/client-workspaces",
		"/accounting/customers",
		"/accounting/products-services",
		"/accounting/purchase-orders",
	])
		assert.equal(routes.isRouteAllowedByUser(setup, [grant]), false, grant)
	for (const path of [
		"/accounting/company-profile",
		"/accounting/receipt-template",
		"/settings/branches",
		"/accounting/sales-invoice",
		"/accounting/purchase-orders",
	])
		assert.equal(routes.isRouteAllowedByUser(path, [setup]), false, path)
	assert.equal(access.canAccessRouteForUser(null, setup, [setup]), false)
})

test("Invoice Setup is grouped with setup pages while remaining a searchable canonical destination", () => {
	const { INVOICE_NAVIGATION, INVOICE_SETUP_NAVIGATION, INVOICE_PAGE_DIRECTORY } = load(
		"apps/web/core/components/sidebar/invoice-navigation.ts"
	)
	assert.deepEqual(json(INVOICE_NAVIGATION.map(item => [item.title, item.href])), [
		["Dashboard", "/dashboard"],
		["Invoice", "/accounting/sales-invoice"],
		["Credit Memo", "/accounting/credit-memo"],
	])
	assert.equal(
		INVOICE_SETUP_NAVIGATION.some(item => item.href === setup),
		true
	)
	assert.equal(INVOICE_PAGE_DIRECTORY.filter(item => item.href === setup).length, 1)
	for (const old of [
		"/accounting/receipt-template",
		"/accounting/company-profile",
		"/settings/branches",
	])
		assert.equal(
			INVOICE_PAGE_DIRECTORY.some(item => item.href === old),
			true,
			old
		)
})

const nodes = value =>
	!value || typeof value !== "object"
		? []
		: Array.isArray(value)
			? value.flatMap(nodes)
			: [value, ...nodes(value.props?.children)]
const text = value =>
	typeof value === "string"
		? value
		: !value || typeof value !== "object"
			? ""
			: Array.isArray(value)
				? value.map(text).join("")
				: text(value.props?.children)

test("the account-menu Invoice Setup action opens the canonical view for existing invoice users", () => {
	const pushed = []
	const names = new Proxy({}, { get: (_, key) => key })
	const { NavUser } = load("apps/web/core/components/sidebar/nav-user.tsx", {
		"next/navigation": { useRouter: () => ({ push: path => pushed.push(path) }) },
		"next-themes": { useTheme: () => ({ theme: "light", setTheme() {} }) },
		"@hugeicons/core-free-icons": names,
		"@hugeicons/react": { HugeiconsIcon: "HugeiconsIcon" },
		"@/core/components/ui/avatar": names,
		"@/core/components/ui/dropdown-menu": names,
		"@/core/components/ui/sidebar": new Proxy(
			{},
			{ get: (_, key) => (key === "useSidebar" ? () => ({ isMobile: false }) : key) }
		),
		"@/core/lib/app-access": { extractAppRoleOrDefault: () => "accountant" },
		"@/core/lib/route-access": access,
		"@/core/lib/utils": { getInitials: () => "QA" },
		"@/features/auth/api/session.hooks": {
			useSignOutMutation: () => ({ mutate() {}, isPending: false }),
		},
		"./workspace-sidebar.module.css": { default: names },
	})
	const render = allowedRoutes =>
		NavUser({ session: { user: { name: "Staff", email: "staff@example.test" } }, allowedRoutes })
	const link = nodes(render(["/accounting/sales-invoice"])).find(
		node => node.type === "DropdownMenuItem" && text(node) === "Invoice Setup"
	)
	assert.ok(link)
	link.props.onClick()
	assert.deepEqual(pushed, [setup])
	assert.equal(
		nodes(render(["/dashboard"])).some(node => text(node) === "Invoice Setup"),
		false
	)
})

test("the new page reuses the compatible template view without changing old destinations", () => {
	const existing = () => "existing-template-view"
	const page = load("apps/web/app/(site)/(workspace)/accounting/invoice-setup/page.tsx", {
		"../receipt-template/page": { default: existing },
	})
	assert.equal(page.default, existing)
})

test("Invoice Setup has a destination loading boundary and is recognized as setup navigation", () => {
	const catalog = load("apps/web/core/components/loading/workspace-loading-catalog.ts")
	assert.equal(catalog.getWorkspaceLoadingSpec(setup).title, "Invoice Setup")
	assert.equal(catalog.getWorkspaceLoadingSpec(setup).setupVariant, "template")
	const boundary = load("apps/web/app/(site)/(workspace)/accounting/invoice-setup/loading.tsx", {
		"@/core/components/loading/workspace-page-skeleton": {
			WorkspacePageSkeleton: "WorkspacePageSkeleton",
		},
		"../components/setup-loading-skeleton": { SetupLoadingSkeleton: "SetupLoadingSkeleton" },
	}).default()
	assert.equal(boundary.type, "SetupLoadingSkeleton")
	assert.equal(boundary.props.mode, "workspace")
	assert.equal(boundary.props.title, "Invoice Setup")
	const completion = load("apps/web/core/lib/setup-completion.ts", {
		"react": { cache: fn => fn },
		"next/navigation": { unstable_rethrow() {} },
		"@/core/lib/cookie-utils": { getCookieHeader() {} },
		"@/core/lib/setup-progress": {
			EMPTY_SETUP_PROGRESS: {},
			normalizeSetupProgress: value => value,
		},
		"@/core/lib/utils": { getApiUrl() {} },
	})
	assert.equal(completion.isSetupRoute(setup), true)
	assert.equal(completion.isSetupRoute(`${setup}/details`), true)
	assert.equal(completion.isSetupRoute(`${setup}-other`), false)
	assert.equal(completion.SETUP_START_PATH, "/accounting/company-profile")
})
