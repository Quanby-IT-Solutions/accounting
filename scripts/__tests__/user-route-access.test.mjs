import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected import: ${name}`)
			},
			...globals,
		}
	)
	return module.exports
}
const routes = load("packages/contracts/src/app-routes.ts")
const asJSON = value => JSON.parse(JSON.stringify(value))
const response = (body, status = 200) => new Response(JSON.stringify(body), { status })

test("moving unpaid purchases to Purchase Orders preserves the legacy AP grant one way", () => {
	const orders = "/accounting/purchase-orders"
	const invoices = "/accounting/accounts-payable"
	assert.equal(routes.isAppRoutePath(orders), true)
	assert.equal(routes.ACCOUNTANT_APP_ROUTE_PATHS.includes(orders), true)
	assert.equal(routes.COMPANY_ADMIN_APP_ROUTE_PATHS.includes(orders), true)
	assert.equal(routes.isRouteAllowedByUser(orders, [invoices]), true)
	assert.equal(routes.isRouteAllowedByUser(orders, [orders]), true)
	assert.equal(routes.isRouteAllowedByUser(invoices, [orders]), false)
	for (const grants of [[], ["/dashboard"], ["/accounting"], ["/accounting/payments"]]) {
		assert.equal(routes.isRouteAllowedByUser(orders, grants), false)
	}
})

function fixture(fetchImplementation) {
	const requests = [],
		errors = []
	const api = load(
		"apps/web/core/lib/user-route-access.ts",
		{
			"react": { cache: fn => fn },
			"@repo/contracts": routes,
			"./cookie-utils": { getCookieHeader: async () => "synthetic-session-cookie" },
			"./utils": { getApiUrl: () => "https://backend.example.test/api/v1" },
		},
		{
			console: { error: (...args) => errors.push(args) },
			fetch: async (...args) => {
				requests.push(args)
				return fetchImplementation(...args)
			},
		}
	)
	return { ...api, requests, errors }
}

test("verified route grants stay authoritative even for an administrator", async () => {
	const f = fixture(() =>
		response({
			userId: "user-a",
			allowedRoutes: ["/accounting/sales-invoice", "/invented-page"],
			restrictedRedirectPath: "/invented-page",
		})
	)
	const access = await f.getUserRouteAccess("user-a", true)
	assert.deepEqual(asJSON(access), {
		allowedRoutes: ["/dashboard", "/accounting/sales-invoice"],
		restrictedRedirectPath: "/dashboard",
	})
	assert.equal(f.requests[0][0], "https://backend.example.test/api/v1/workspace-data/route-access")
	assert.equal(f.requests[0][1].cache, "no-store")
	assert.equal(f.requests[0][1].headers.cookie, "synthetic-session-cookie")
	assert.equal(f.errors.length, 0)
})

test("a legacy-only invoice grant remains valid after redirecting to the active invoice editor", async () => {
	const oldPath = "/accounting/sales-invoice-official-receipt"
	const newPath = "/accounting/sales-invoice"
	const f = fixture(() => response({ userId: "user-a", allowedRoutes: [oldPath] }))
	const access = await f.loadUserRouteAccess("user-a", false)
	assert.equal(routes.isRouteAllowedByUser(oldPath, access.allowedRoutes), true)
	let destination
	const legacy = load(
		"apps/web/app/(site)/(workspace)/accounting/sales-invoice-official-receipt/page.tsx",
		{
			"next/navigation": {
				redirect(path) {
					destination = path
					throw new Error("NEXT_REDIRECT")
				},
			},
		}
	)
	assert.throws(() => legacy.default(), /NEXT_REDIRECT/)
	assert.equal(destination, newPath)
	assert.equal(routes.isRouteAllowedByUser(destination, access.allowedRoutes), true)
	assert.equal(
		routes.isRouteAllowedByUser("/accounting/company-profile", access.allowedRoutes),
		false
	)
})

test("invoice aliases accept only an invoice grant and preserve canonical-only bookmarks", () => {
	for (const pathname of [
		"/accounting/sales-invoice",
		"/accounting/sales-invoice-official-receipt",
	]) {
		assert.equal(routes.isRouteAllowedByUser(pathname, ["/accounting/sales-invoice"]), true)
		assert.equal(
			routes.isRouteAllowedByUser("/accounting/sales-invoice/scan/42", [
				"/accounting/sales-invoice-official-receipt",
			]),
			true
		)
		for (const grants of [
			[],
			["/dashboard"],
			["/accounting"],
			["/accounting/payments"],
			["/accounting/sales-invoice/other"],
		])
			assert.equal(routes.isRouteAllowedByUser(pathname, grants), false)
	}
	assert.equal(
		routes.isRouteAllowedByUser("/accounting/sales-invoice/scan/42", ["/dashboard"]),
		false
	)
})

test("a failed route lookup never turns a legacy role label or truthy value into authority", async () => {
	for (const flag of [undefined, false, "super_administrator", "system_admin", "true", 1, null]) {
		const f = fixture(() => response({ message: "Unavailable" }, 503))
		const access = await f.loadUserRouteAccess("user-a", flag)
		assert.deepEqual(asJSON(access), {
			allowedRoutes: ["/dashboard"],
			restrictedRedirectPath: "/dashboard",
		})
		assert.equal(f.errors.length, 1)
	}
})

test("only an explicit verified administrator flag preserves company onboarding fallback", async () => {
	const f = fixture(() => {
		throw new TypeError("Network unavailable")
	})
	const access = await f.loadUserRouteAccess("user-a", true)
	assert.deepEqual(asJSON(access.allowedRoutes), asJSON(routes.COMPANY_ADMIN_APP_ROUTE_PATHS))
	assert.equal(access.allowedRoutes.includes("/accounting/company-profile"), true)
	assert.equal(access.allowedRoutes.includes("/accounting/user-management"), true)
	assert.equal(
		access.allowedRoutes.some(path => path.startsWith("/superadmin/")),
		false
	)
	assert.equal(access.restrictedRedirectPath, "/dashboard")
})

test("another user's response cannot supply page grants", async () => {
	const f = fixture(() =>
		response({ userId: "other-user", allowedRoutes: routes.COMPANY_ADMIN_APP_ROUTE_PATHS })
	)
	const access = await f.loadUserRouteAccess("user-a", false)
	assert.deepEqual(asJSON(access.allowedRoutes), ["/dashboard"])
	assert.equal(f.errors.length, 1)
})

test("network and malformed response failures keep non-administrator access closed", async () => {
	for (const implementation of [
		() => {
			throw new TypeError("Network unavailable")
		},
		() => new Response("invalid JSON", { status: 200 }),
		() => response({ userId: "user-a", allowedRoutes: {} }),
	]) {
		const f = fixture(implementation)
		const access = await f.loadUserRouteAccess("user-a", false)
		assert.deepEqual(asJSON(access.allowedRoutes), ["/dashboard"])
		assert.equal(f.errors.length, 1)
	}
})
