import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join, relative, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const app = resolve(root, "apps/web/app")
const workspace = resolve(app, "(site)/(workspace)")
const ts = createRequire(resolve(root, "package.json"))("typescript")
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
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected loading component import: ${name}`)
			},
		}
	)
	return module.exports
}

function routeFiles(directory, name) {
	return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const path = join(directory, entry.name)
		return entry.isDirectory() ? routeFiles(path, name) : entry.name === name ? [path] : []
	})
}

function expand(value) {
	if (Array.isArray(value)) return value.flatMap(expand)
	if (!value || typeof value !== "object") return []
	if (typeof value.type === "function") return expand(value.type(value.props))
	return [value, ...expand(value.props?.children)]
}

const catalog = load("apps/web/core/components/loading/workspace-loading-catalog.ts")
const { WORKSPACE_LOADING_ROUTES, getWorkspaceLoadingSpec } = catalog
const { WorkspacePageSkeleton } = load(
	"apps/web/core/components/loading/workspace-page-skeleton.tsx",
	{
		"./workspace-loading-catalog": catalog,
		"@/core/components/ui/skeleton": {
			Skeleton: props => jsx("div", { ...props, "data-slot": "skeleton", "aria-hidden": "true" }),
		},
		"@/core/components/data-table/data-table-skeleton": { DataTableSkeleton: "DataTableSkeleton" },
		"@/app/(site)/(workspace)/accounting/components/setup-loading-skeleton": {
			SetupLoadingSkeleton: "SetupLoadingSkeleton",
		},
	}
)
const setupRoutes = new Set([
	"/accounting/company-profile",
	"/accounting/tax-configuration",
	"/accounting/receipt-template",
	"/accounting/invoice-setup",
])

test("workspace pages retain loading boundaries and inline skeleton presets", () => {
	const routes = routeFiles(workspace, "page.tsx").map(
		page =>
			"/" +
			relative(workspace, page)
				.replaceAll("\\", "/")
				.replace(/\/page\.tsx$/, "")
	)
	for (const path of Object.keys(WORKSPACE_LOADING_ROUTES)) assert.ok(routes.includes(path), path)
	for (const route of routes) {
		const path = join(workspace, route.slice(1), "loading.tsx")
		assert.ok(WORKSPACE_LOADING_ROUTES[route], route)
		assert.ok(existsSync(path), route)
	}
})

test("every page navigation fallback renders only the accessible invoices.ph loader", () => {
	const { InvoiceLogoLoader } = load("apps/web/core/components/loading/invoice-logo-loader.tsx", {
		"@repo/contracts/product-identity": { BRAND_NAME: "invoices.ph" },
	})
	for (const path of routeFiles(app, "loading.tsx")) {
		const boundary = load(path, {
			"@/core/components/loading/invoice-logo-loader": { InvoiceLogoLoader },
		}).default
		assert.equal(boundary, InvoiceLogoLoader, relative(app, path))
	}
	const [status, logo, message] = expand(InvoiceLogoLoader())
	assert.equal(status.props.role, "status")
	assert.equal(status.props.className, "invoice-loading-screen")
	assert.equal(logo.props["aria-hidden"], "true")
	assert.equal(logo.props.className, "invoice-logo-artwork")
	assert.equal(message.props.className, "sr-only")
	assert.equal(message.props.children.join(""), "Loading invoices.ph…")
	assert.equal(status.props.children.length, 2)
})

test("resolver handles direct navigation, search parameters and redirect aliases", () => {
	assert.equal(
		getWorkspaceLoadingSpec("/accounting/sales-invoice/?create=1#details"),
		WORKSPACE_LOADING_ROUTES["/accounting/sales-invoice"]
	)
	assert.equal(getWorkspaceLoadingSpec("/accounting/branch-setup").setupVariant, "profile")
	assert.equal(
		getWorkspaceLoadingSpec("/accounting/users-roles").redirectTo,
		"/accounting/user-management"
	)
	assert.equal(getWorkspaceLoadingSpec("/future-workspace-route").family, "information")
	assert.equal(
		getWorkspaceLoadingSpec("/accounting/sales-invoice/scan/123?view=pdf"),
		WORKSPACE_LOADING_ROUTES["/accounting/sales-invoice/scan/[id]"]
	)
})

test("register, report, account and export loaders reserve their own containers", () => {
	const layouts = pathname =>
		expand(WorkspacePageSkeleton({ pathname }))
			.map(node => node.props["data-loading-layout"])
			.filter(Boolean)
	const invoice = layouts("/accounting/sales-invoice")
	assert.ok(invoice.includes("records"))
	assert.ok(!invoice.includes("form"), "Invoice creation is a dialog, not the initial page")
	const dashboard = layouts("/dashboard")
	assert.ok(dashboard.includes("metrics") && dashboard.includes("filters"))
	assert.ok(dashboard.includes("records"))
	assert.ok(layouts("/settings/branches").includes("records"))
	assert.ok(layouts("/accounting/credit-memo").includes("records"))
	assert.ok(layouts("/accounting/taxpayer-export").includes("export-options"))
	assert.ok(layouts("/account").includes("signature-pad"))
})

test("all nonsetup families announce once, have no interactive placeholders and do not repeat chrome inline", () => {
	for (const [pathname, spec] of Object.entries(WORKSPACE_LOADING_ROUTES)) {
		if (spec.family === "setup") continue
		for (const contentOnly of [true, false]) {
			const nodes = expand(WorkspacePageSkeleton({ pathname, contentOnly }))
			assert.equal(nodes.filter(node => node.props.role === "status").length, 1, pathname)
			assert.equal(nodes[0].props["aria-busy"], "true", pathname)
			assert.equal(
				nodes.filter(node => ["button", "input", "select", "a"].includes(node.type)).length,
				0,
				pathname
			)
			assert.equal(
				nodes.some(node => node.props.className?.includes("psms-page-header")),
				!contentOnly,
				pathname
			)
			for (const table of nodes.filter(node => node.type === "DataTableSkeleton"))
				assert.equal(table.props.announce, false, pathname)
		}
	}
})

test("setup routes delegate their full page to the context-aware setup family", () => {
	for (const pathname of setupRoutes) {
		const node = WorkspacePageSkeleton({ pathname })
		assert.equal(node.type, "SetupLoadingSkeleton")
		assert.equal(node.props.variant, WORKSPACE_LOADING_ROUTES[pathname].setupVariant)
	}
})
