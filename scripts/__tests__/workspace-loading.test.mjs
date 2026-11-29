import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join, relative, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const workspace = resolve(root, "apps/web/app/(site)/(workspace)")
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

function pages(directory) {
	return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const path = join(directory, entry.name)
		return entry.isDirectory() ? pages(path) : entry.name === "page.tsx" ? [path] : []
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
	"/accounting/chart-of-accounts",
	"/accounting/tax-configuration",
	"/accounting/receipt-template",
	"/accounting/opening-trial-balance",
])

test("every workspace page has explicit catalog coverage and a destination-specific loading boundary", () => {
	const routes = pages(workspace).map(
		page =>
			"/" +
			relative(workspace, page)
				.replaceAll("\\", "/")
				.replace(/\/page\.tsx$/, "")
	)
	assert.deepEqual(Object.keys(WORKSPACE_LOADING_ROUTES).sort(), routes.sort())
	for (const route of routes) {
		const path = join(workspace, route.slice(1), "loading.tsx")
		assert.ok(existsSync(path), `Missing boundary for ${route}`)
		if (setupRoutes.has(route)) continue
		if (route === "/accounting/bir-forms/[formSlug]") {
			const boundary = load(path, {
				"@/core/components/loading/bir-form-route-skeleton": {
					BirFormRouteSkeleton: "BirFormRouteSkeleton",
				},
			}).default()
			assert.equal(boundary.type, "BirFormRouteSkeleton")
			continue
		}
		const boundary = load(path, {
			"@/core/components/loading/workspace-page-skeleton": {
				WorkspacePageSkeleton: "WorkspacePageSkeleton",
			},
		}).default()
		assert.equal(boundary.type, "WorkspacePageSkeleton", route)
		assert.equal(
			boundary.props.pathname,
			route,
			`Boundary must select the destination before usePathname changes: ${route}`
		)
	}
})

test("resolver handles direct navigation, search parameters, BIR slugs and redirect aliases", () => {
	assert.equal(
		getWorkspaceLoadingSpec("/accounting/sales-invoice/?create=1#details"),
		WORKSPACE_LOADING_ROUTES["/accounting/sales-invoice"]
	)
	assert.equal(getWorkspaceLoadingSpec("/accounting/bir-forms/0605").family, "bir-returns")
	assert.equal(getWorkspaceLoadingSpec("/accounting/branch-setup").setupVariant, "profile")
	assert.equal(
		getWorkspaceLoadingSpec("/accounting/users-roles").redirectTo,
		"/accounting/user-management"
	)
	assert.equal(getWorkspaceLoadingSpec("/future-workspace-route").family, "information")
})

test("default document registers stay registers while inline entry and financial workspaces reserve their own containers", () => {
	const layouts = pathname =>
		expand(WorkspacePageSkeleton({ pathname }))
			.map(node => node.props["data-loading-layout"])
			.filter(Boolean)
	const invoice = layouts("/accounting/sales-invoice")
	assert.ok(invoice.includes("records"))
	assert.ok(!invoice.includes("form"), "Invoice creation is a dialog, not the initial page")
	const receivables = layouts("/accounting/accounts-receivable")
	assert.equal(receivables.filter(layout => layout === "form").length, 3)
	assert.ok(receivables.includes("receivables-entry-forms"))
	const dashboard = layouts("/dashboard")
	assert.ok(dashboard.includes("chart") && dashboard.includes("calendar"))
	assert.ok(!dashboard.includes("records"))
	assert.equal(layouts("/settings").filter(layout => layout === "settings-form-register").length, 2)
	assert.ok(layouts("/account").includes("signature-pad"))
	assert.ok(layouts("/accounting/financial-statements").includes("statement-runs"))
	assert.ok(layouts("/accounting/source-documents").includes("source-links"))
	assert.ok(layouts("/accounting/bir-forms/2550q").includes("saved-tax-returns"))
	assert.ok(layouts("/superadmin/approval-sequence").includes("approval-workflow"))
	assert.ok(layouts("/reports/compile-reports").includes("report-compilation"))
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

test("register column counts distinguish payments, receipts, supplier and inventory tables", () => {
	for (const [pathname, columns] of [
		["/accounting/payments", 8],
		["/accounting/receipts", 10],
		["/shared/suppliers-directory", 6],
		["/accounting/inventory-listing", 8],
		["/supply/depreciation", 10],
	]) {
		const tables = expand(WorkspacePageSkeleton({ pathname })).filter(
			node => node.type === "DataTableSkeleton"
		)
		assert.equal(tables.length, 1, pathname)
		assert.equal(tables[0].props.columnCount, columns, pathname)
	}
})

test("five setup routes delegate their full page to the context-aware setup family", () => {
	for (const pathname of setupRoutes) {
		const node = WorkspacePageSkeleton({ pathname })
		assert.equal(node.type, "SetupLoadingSkeleton")
		assert.equal(node.props.variant, WORKSPACE_LOADING_ROUTES[pathname].setupVariant)
	}
})

test("BIR return loading respects the selected form's table columns and summary containers", () => {
	for (const [slug, columns, metrics] of [
		["0605", 7, 0],
		["1702-ex", 7, 0],
		["1702-mx", 7, 0],
		["1702-rt", 7, 0],
		["2550q", 9, 4],
		["2551q", 8, 0],
		["2000-dst", 8, 0],
		["1701q", 7, 0],
	]) {
		const { BirFormRouteSkeleton } = load(
			"apps/web/core/components/loading/bir-form-route-skeleton.tsx",
			{
				"next/navigation": { useParams: () => ({ formSlug: slug }) },
				"./workspace-page-skeleton": { WorkspacePageSkeleton },
			}
		)
		const nodes = expand(BirFormRouteSkeleton())
		const spec = getWorkspaceLoadingSpec(`/accounting/bir-forms/${slug}`)
		assert.equal(spec.filters, 2, slug)
		assert.equal(spec.metrics, metrics, slug)
		assert.equal(
			nodes.find(node => node.type === "DataTableSkeleton").props.columnCount,
			columns,
			slug
		)
		assert.equal(
			nodes.filter(node => node.props["data-loading-layout"] === "metrics").length,
			metrics ? 1 : 0,
			slug
		)
	}
})
