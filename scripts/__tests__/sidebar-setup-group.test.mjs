import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, key) => key })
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
				assert.ok(Object.hasOwn(imports, name), `Unexpected Setup navigation import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}
const routes = load("packages/contracts/src/app-routes.ts")
const roles = load("packages/contracts/src/app-roles.ts")
const productIdentity = load("packages/contracts/src/product-identity.ts")
const navigation = load("apps/web/core/components/sidebar/invoice-navigation.ts")
const access = load("apps/web/core/lib/route-access.ts", {
	"@repo/contracts": { ...routes, ...roles },
})
const json = value => JSON.parse(JSON.stringify(value))
const nodes = value =>
	!value || typeof value !== "object"
		? []
		: Array.isArray(value)
			? value.flatMap(nodes)
			: [value, ...nodes(value.props?.children)]

function sidebarItems(role, allowedRoutes) {
	const { AppSidebar } = load("apps/web/core/components/sidebar/app-sidebar.tsx", {
		"next/link": { default: "Link" },
		"@hugeicons/core-free-icons": names,
		"@repo/contracts": routes,
		"@repo/contracts/product-identity": productIdentity,
		"@/core/components/brand/qaccounting-brand": { QAccountingBrand: "Brand" },
		"@/core/components/ui/sidebar": names,
		"@/core/lib/app-access": { extractAppRoleOrDefault: () => role },
		"@/core/lib/route-access": access,
		"@/features/branch-workspaces/components/branch-workspaces-provider": {
			BranchWorkspaceSwitcher: "BranchWorkspaceSwitcher",
		},
		"./invoice-navigation": navigation,
		"./nav-main": { NavMain: "NavMain" },
		"./nav-user": { NavUser: "NavUser" },
		"./workspace-sidebar.module.css": { default: names },
	})
	return nodes(AppSidebar({ session: { user: { id: "actor" } }, allowedRoutes })).find(
		node => node.type === "NavMain"
	).props.items
}

test("administrator sidebar groups the seven canonical setup pages under a route-free Setup parent", () => {
	const items = sidebarItems("super_administrator", routes.COMPANY_ADMIN_APP_ROUTE_PATHS)
	assert.deepEqual(json(items.map(item => item.title)), [
		"Dashboard",
		"Invoice",
		"Credit Memo",
		"Audit Trail",
		"Setup",
	])
	const setup = items[4]
	assert.equal(setup.url, undefined)
	assert.equal(setup.icon, "Settings01Icon")
	assert.deepEqual(json(setup.items.map(item => [item.title, item.url])), [
		["Company Profile", "/accounting/company-profile"],
		["Invoice Setup", "/accounting/invoice-setup"],
		["Tax Settings", "/accounting/tax-configuration"],
		["Branch & Numbering", "/settings/branches"],
		["Customers", "/accounting/customers"],
		["Products and Services", "/accounting/products-services"],
		["User Management", "/accounting/user-management"],
	])
	// Terminals left the sidebar by owner request; its page stays searchable.
	assert.equal(
		navigation.INVOICE_PAGE_DIRECTORY.some(item => item.href === "/accounting/pos-terminals"),
		true
	)
	assert.equal(
		setup.items.some(item => item.url === "/accounting/receipt-template"),
		false
	)
	assert.equal(
		navigation.INVOICE_PAGE_DIRECTORY.some(item => item.href === "/accounting/receipt-template"),
		true
	)
})

test("every Setup child keeps its capability and page grant and empty groups disappear", () => {
	const staff = sidebarItems("accountant", [
		"/dashboard",
		"/accounting/sales-invoice",
		"/accounting/company-profile",
		"/accounting/user-management",
	])
	assert.deepEqual(json(staff[3].items.map(item => item.title)), [
		"Invoice Setup",
		"Branch & Numbering",
	])
	const taxOnly = sidebarItems("accountant", ["/dashboard", "/accounting/tax-configuration"])
	assert.deepEqual(json(taxOnly.map(item => item.title)), ["Dashboard", "Setup"])
	assert.deepEqual(json(taxOnly[1].items.map(item => item.title)), [
		"Invoice Setup",
		"Tax Settings",
	])
	assert.deepEqual(json(sidebarItems("accountant", ["/dashboard"]).map(item => item.title)), [
		"Dashboard",
	])
})

function mainFixture({
	pathname = "/accounting/sales-invoice",
	collapsed = false,
	mobile = false,
} = {}) {
	let state = {},
		currentPath = pathname
	const calls = [],
		view = { state: collapsed ? "collapsed" : "expanded" }
	const sidebar = new Proxy(
		{},
		{
			get: (_, key) =>
				key === "useSidebar"
					? () => ({
							state: view.state,
							isMobile: mobile,
							setOpen(value) {
								calls.push(["setOpen", value])
								view.state = value ? "expanded" : "collapsed"
							},
							setOpenMobile(value) {
								calls.push(["setOpenMobile", value])
							},
						})
					: key,
		}
	)
	const { NavMain } = load("apps/web/core/components/sidebar/nav-main.tsx", {
		"react": {
			useId: () => "navigation",
			useState: () => [
				state,
				next => {
					state = typeof next === "function" ? next(state) : next
				},
			],
		},
		"next/link": { default: "Link" },
		"next/navigation": {
			usePathname: () => currentPath,
			useSearchParams: () => new URLSearchParams(),
		},
		"@hugeicons/core-free-icons": names,
		"@hugeicons/react": { HugeiconsIcon: "HugeiconsIcon" },
		"@/core/components/ui/sidebar": sidebar,
		"./workspace-sidebar.module.css": { default: names },
	})
	const items = sidebarItems("super_administrator", routes.COMPANY_ADMIN_APP_ROUTE_PATHS)
	return {
		calls,
		render: () => NavMain({ items, label: "Electronic invoicing" }),
		navigate: path => {
			currentPath = path
		},
		setupButton: tree =>
			nodes(tree).find(
				node =>
					node.type === "SidebarMenuButton" &&
					/^(?:Expand|Collapse) Setup$/.test(node.props["aria-label"] ?? "")
			),
	}
}

test("Setup uses existing collapse controls and automatically opens and marks its active child", () => {
	const f = mainFixture()
	let tree = f.render(),
		button = f.setupButton(tree)
	assert.ok(button)
	assert.equal(button.props.render, undefined)
	assert.equal(button.props["aria-expanded"], false)
	button.props.onClick()
	tree = f.render()
	button = f.setupButton(tree)
	assert.equal(button.props["aria-expanded"], true)
	button.props.onClick()
	assert.equal(f.setupButton(f.render()).props["aria-expanded"], false)
	f.navigate("/accounting/tax-configuration")
	tree = f.render()
	assert.equal(f.setupButton(tree).props["aria-expanded"], true)
	const active = nodes(tree).filter(
		node => node.type === "SidebarMenuSubButton" && node.props["aria-current"] === "page"
	)
	assert.equal(active.length, 1)
	assert.equal(active[0].props.render.props.href, "/accounting/tax-configuration")
})

test("collapsed desktop expands Setup and mobile child navigation closes the mobile sidebar", () => {
	const desktop = mainFixture({ collapsed: true })
	desktop.setupButton(desktop.render()).props.onClick()
	assert.deepEqual(desktop.calls, [["setOpen", true]])
	assert.equal(desktop.setupButton(desktop.render()).props["aria-expanded"], true)
	const mobile = mainFixture({ mobile: true })
	mobile.setupButton(mobile.render()).props.onClick()
	const child = nodes(mobile.render()).find(
		node =>
			node.type === "SidebarMenuSubButton" &&
			node.props.render.props.href === "/accounting/invoice-setup"
	)
	child.props.onClick()
	assert.deepEqual(mobile.calls, [["setOpenMobile", false]])
})
