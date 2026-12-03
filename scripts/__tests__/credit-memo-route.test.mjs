import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const invoice = "/accounting/sales-invoice"
const legacyInvoice = "/accounting/sales-invoice-official-receipt"
const creditMemo = "/accounting/credit-memo"
const plain = value => JSON.parse(JSON.stringify(value))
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
				assert.ok(Object.hasOwn(imports, name), `Unexpected route-test import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}

const routes = load("packages/contracts/src/app-routes.ts")
const roles = load("packages/contracts/src/app-roles.ts")
const routeAccess = load("apps/web/core/lib/route-access.ts", {
	"@repo/contracts": { ...routes, ...roles },
})

function fixture({
	grants = [invoice],
	user = { id: "credit-user", companyId: "company-a" },
	responseUserId = user?.id,
	status = 200,
	fail = false,
} = {}) {
	const requests = []
	const access = load(
		"apps/web/core/lib/user-route-access.ts",
		{
			"react": { cache: fn => fn },
			"@repo/contracts": routes,
			"./cookie-utils": { getCookieHeader: async () => "verified-session-cookie" },
			"./utils": { getApiUrl: () => "https://backend.invalid/api/v1" },
		},
		{
			console: { error() {} },
			fetch: async (...args) => {
				requests.push(args)
				if (fail) throw new TypeError("Synthetic network failure")
				return new Response(JSON.stringify({ userId: responseUserId, allowedRoutes: grants }), {
					status,
				})
			},
		}
	)
	const page = load("apps/web/app/(site)/(workspace)/accounting/credit-memo/page.tsx", {
		"next/navigation": {
			redirect(destination) {
				throw Object.assign(new Error("NEXT_REDIRECT"), { destination })
			},
		},
		"@repo/contracts": routes,
		"@/core/lib/user-route-access": access,
		"@/services/better-auth/auth-server": {
			getSession: async () => (user === null ? null : { user }),
		},
		"@/features/sales-invoice-official-receipt/components/credit-memo-workspace": {
			CreditMemoWorkspace: "CreditMemoWorkspace",
		},
	}).default
	return { page, requests }
}

function text(node) {
	if (Array.isArray(node)) return node.map(text).join("")
	if (node === null || node === undefined || typeof node === "boolean") return ""
	if (typeof node !== "object") return String(node)
	return text(node.props?.children)
}

test("Credit Memo is an active route with its own navigation label", () => {
	assert.equal(routes.isAppRoutePath(creditMemo), true)
	assert.equal(
		routes.VISITABLE_APP_ROUTES.find(route => route.path === creditMemo)?.label,
		"Credit Memo"
	)
})

for (const grant of [invoice, legacyInvoice]) {
	test(`Credit Memo accepts the existing ${grant} grant without rewriting it`, async () => {
		const normalized = routes.normalizeAllowedRoutes([grant])
		assert.deepEqual(plain(normalized), ["/dashboard", grant])
		assert.equal(routes.isRouteAllowedByUser(creditMemo, normalized), true)
		assert.equal(routeAccess.canAccessRouteForUser("accountant", creditMemo, normalized), true)
		const { page, requests } = fixture({ grants: [grant] })
		const result = await page()
		assert.equal(result.type, "CreditMemoWorkspace")
		assert.deepEqual(plain(result.props), { companyId: "company-a", userId: "credit-user" })
		assert.equal(requests[0][1].cache, "no-store")
		assert.deepEqual(plain(requests[0][1].headers), {
			"cookie": "verified-session-cookie",
			"x-workspace-company-id": "company-a",
			"x-workspace-user-id": "credit-user",
		})
	})
}

for (const grant of [
	creditMemo,
	"/dashboard",
	"/accounting",
	"/accounting/sales-return",
	"/accounting/refund-transactions",
]) {
	test(`${grant} alone cannot expose Credit Memo or invoice data`, async () => {
		const normalized = routes.normalizeAllowedRoutes([grant])
		assert.equal(routes.isRouteAllowedByUser(creditMemo, normalized), false)
		assert.equal(routes.isRouteAllowedByUser(invoice, normalized), false)
		assert.equal(routeAccess.canAccessRouteForUser("accountant", creditMemo, normalized), false)
		const { page } = fixture({ grants: [grant] })
		const result = await page()
		assert.match(text(result), /Invoice access required/)
		assert.notEqual(result.type, "CreditMemoWorkspace")
	})
}

test("Credit Memo still requires an invoice-capable role and rejects invented child routes", () => {
	assert.equal(routeAccess.canAccessRouteForUser(null, creditMemo, [invoice]), false)
	assert.equal(routeAccess.canAccessRouteForUser("unrecognized-role", creditMemo, [invoice]), false)
	assert.equal(routes.isRouteAllowedByUser(`${creditMemo}/42`, [invoice]), false)
})

test("unauthenticated Credit Memo requests redirect before any tenant read", async () => {
	const { page, requests } = fixture({ user: null })
	await assert.rejects(
		page(),
		error => error.message === "NEXT_REDIRECT" && error.destination === "/login"
	)
	assert.equal(requests.length, 0)
})

test("missing company assignments fail closed before loading tenant grants", async () => {
	for (const companyId of [undefined, null, "", "   "]) {
		const { page, requests } = fixture({ user: { id: "credit-user", companyId } })
		const result = await page()
		assert.match(text(result), /Company workspace required/)
		assert.notEqual(result.type, "CreditMemoWorkspace")
		assert.equal(requests.length, 0)
	}
})

test("successful fresh grants remain authoritative even for a verified administrator", async () => {
	const { page } = fixture({
		grants: [creditMemo],
		user: { id: "credit-user", companyId: "company-a", isAdmin: true },
	})
	assert.match(text(await page()), /Invoice access required/)
})

test("unverified administrator labels cannot bypass failed or mismatched grant reads", async () => {
	for (const options of [{ fail: true }, { status: 403 }, { responseUserId: "other-user" }]) {
		const { page } = fixture({
			...options,
			user: { id: "credit-user", companyId: "company-a", role: "super_administrator" },
		})
		const result = await page()
		assert.match(text(result), /Invoice access required/)
		assert.notEqual(result.type, "CreditMemoWorkspace")
	}
})
