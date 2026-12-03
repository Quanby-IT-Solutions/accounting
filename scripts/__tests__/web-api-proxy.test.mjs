import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const repoRoot = resolve(import.meta.dirname, "../..")
const rootRequire = createRequire(resolve(repoRoot, "package.json"))
const webRequire = createRequire(resolve(repoRoot, "apps/web/package.json"))
const ts = rootRequire("typescript")
const { NextRequest, NextResponse } = webRequire("next/server")
const frontend = "https://accounting.quanbyit.com"
const internalApi = "http://backend:3000/api/v1"

/** Run the real route's emitted code, with no network, framework server or database. */
function loadSource(relativePath, modules, globals = {}) {
	const path = resolve(repoRoot, relativePath)
	const source = readFileSync(path, "utf8")
	const compiled = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(
		compiled,
		{
			module,
			exports: module.exports,
			require(name) {
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected import in isolated proxy test: ${name}`)
			},
			URL,
			Headers,
			Request,
			Response,
			Buffer,
			AbortController,
			AbortSignal,
			TextEncoder,
			TextDecoder,
			console: { error() {}, warn() {}, log() {} },
			process: { env: { NODE_ENV: "test" } },
			...globals,
		},
		{ filename: path }
	)
	return module.exports
}

function routeFixture({ upstream = internalApi, fetchImpl, resolveBase } = {}) {
	const calls = []
	const timeouts = []
	let resolutions = 0
	const route = loadSource(
		"apps/web/app/api/v1/[...path]/route.ts",
		{
			"next/server": { NextRequest, NextResponse },
			"@/app/api/_lib/backend-url": {
				buildVersionedBackendApiBase() {
					resolutions++
					return resolveBase ? resolveBase() : upstream
				},
			},
		},
		{
			fetch: async (...args) => {
				calls.push(args)
				return fetchImpl ? fetchImpl(...args) : new Response('{"ok":true}')
			},
			AbortSignal: {
				any: signals => AbortSignal.any(signals),
				timeout(ms) {
					timeouts.push(ms)
					return AbortSignal.timeout(ms)
				},
			},
		}
	)
	return { route, calls, timeouts, resolutions: () => resolutions }
}

const parameters = path => ({ params: Promise.resolve({ path }) })

function invoicePdfRouteFixture(fetchImpl) {
	const proxy = loadSource(
		"apps/web/app/api/setup/_lib/proxy.ts",
		{
			"next/server": { NextRequest, NextResponse },
			"@/app/api/_lib/backend-url": { buildVersionedBackendApiBase: () => internalApi },
		},
		{ fetch: fetchImpl }
	)
	return loadSource("apps/web/app/api/accounting/invoice-pdf/route.ts", {
		"../../setup/_lib/proxy": proxy,
	})
}

test(
	"the actual invoice PDF proxy cancels its upstream job when the browser disconnects",
	{ timeout: 1000 },
	async () => {
		let markStarted
		const started = new Promise(resolveStarted => {
			markStarted = resolveStarted
		})
		let upstreamSignal
		const route = invoicePdfRouteFixture(async (url, options) => {
			assert.equal(url, `${internalApi}/accounting/invoice-pdf`)
			assert.equal(
				options.headers.get("cookie"),
				"quanby-accounting.session_token=synthetic-pdf-session"
			)
			upstreamSignal = options.signal
			markStarted()
			return new Promise((_resolve, reject) =>
				options.signal.addEventListener("abort", () => reject(options.signal.reason), {
					once: true,
				})
			)
		})
		const controller = new AbortController()
		const request = new NextRequest(`${frontend}/api/accounting/invoice-pdf`, {
			method: "POST",
			body: JSON.stringify({ receipt: { companyId: "synthetic-company" } }),
			headers: {
				"content-type": "application/json",
				"cookie": "quanby-accounting.session_token=synthetic-pdf-session",
			},
			signal: controller.signal,
		})
		const pending = route.POST(request)
		await started
		assert.equal(upstreamSignal, request.signal)
		controller.abort(new Error("synthetic-PDF-preview-closed"))
		const response = await pending
		assert.equal(upstreamSignal.aborted, true)
		assert.equal(response.status, 502)
	}
)

test("the invoice PDF proxy preserves the backend's retryable timeout response", async () => {
	const message = "Invoice PDF generation took too long. Please retry."
	const route = invoicePdfRouteFixture(async () =>
		Response.json({ statusCode: 504, message }, { status: 504 })
	)
	const response = await route.POST(
		new NextRequest(`${frontend}/api/accounting/invoice-pdf`, { method: "POST", body: "{}" })
	)
	assert.equal(response.status, 504)
	assert.equal((await response.json()).message, message)
})

test("supplier BIR upload preserves the multipart file, boundary and authenticated session", async () => {
	const bytes = Buffer.from("%PDF-1.7\nSynthetic supplier registration document\n%%EOF")
	const form = new FormData()
	form.append("file", new Blob([bytes], { type: "application/pdf" }), "BIR Form 2303.pdf")
	const cookie = "quanby-accounting.session_token=synthetic-supplier-session"
	const fixture = routeFixture({
		fetchImpl: async (url, options) => {
			const forwarded = new Request(url, options)
			const received = (await forwarded.formData()).get("file")
			assert.equal(received.name, "BIR Form 2303.pdf")
			assert.equal(received.type, "application/pdf")
			assert.deepEqual(Buffer.from(await received.arrayBuffer()), bytes)
			assert.equal(forwarded.headers.get("cookie"), cookie)
			return Response.json({ id: 42, bir2303FileName: received.name })
		},
	})
	const request = new NextRequest(`${frontend}/api/v1/suppliers/42/bir2303`, {
		method: "POST",
		body: form,
		headers: { cookie, origin: frontend },
	})
	const response = await fixture.route.POST(request, parameters(["suppliers", "42", "bir2303"]))
	assert.equal(response.status, 200)
	assert.deepEqual(await response.json(), { id: 42, bir2303FileName: "BIR Form 2303.pdf" })
	assert.equal(fixture.calls.length, 1)
	assert.equal(fixture.calls[0][0], `${internalApi}/suppliers/42/bir2303`)
	assert.equal(fixture.calls[0][1].headers.get("content-type"), request.headers.get("content-type"))
	assert.match(request.headers.get("content-type"), /^multipart\/form-data; boundary=/)
})

test("supplier BIR upload returns validation and access failures without a false success", async () => {
	for (const status of [400, 401, 403, 413]) {
		const message = status === 413 ? "File is too large" : "Upload rejected"
		const fixture = routeFixture({
			fetchImpl: async () => Response.json({ message }, { status }),
		})
		const form = new FormData()
		form.append("file", new Blob(["synthetic"], { type: "application/pdf" }), "registration.pdf")
		const response = await fixture.route.POST(
			new NextRequest(`${frontend}/api/v1/suppliers/42/bir2303`, { method: "POST", body: form }),
			parameters(["suppliers", "42", "bir2303"])
		)
		assert.equal(response.status, status)
		assert.deepEqual(await response.json(), { message })
	}
})

test("login proxy forwards its body, query and auth headers once to the runtime backend", async () => {
	const cookies = [
		"__Secure-quanby-accounting.session_token=synthetic-session; Path=/; HttpOnly; Secure; SameSite=Lax",
		"old-session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure",
	]
	const fixture = routeFixture({
		fetchImpl: async () => {
			const headers = new Headers({ "content-type": "application/json" })
			for (const cookie of cookies) headers.append("set-cookie", cookie)
			return new Response('{"user":{"id":"synthetic-user"}}', { status: 201, headers })
		},
	})
	const body = JSON.stringify({
		email: "operator@example.invalid",
		password: "synthetic-test-only",
	})
	const request = new NextRequest(
		`${frontend}/api/v1/auth/sign-in/email?flow=login&returnTo=%2Fdashboard`,
		{
			method: "POST",
			body,
			headers: {
				"content-type": "application/json",
				"cookie": "__Secure-quanby-accounting.session_token=synthetic-existing-session",
				"authorization": "Bearer synthetic-token",
				"origin": frontend,
				"referer": `${frontend}/login`,
				"x-terminal-id": "test-terminal",
				"x-forwarded-for": "untrusted-client-claim",
			},
		}
	)
	const response = await fixture.route.POST(request, parameters(["auth", "sign-in", "email"]))
	assert.equal(fixture.calls.length, 1)
	assert.equal(fixture.resolutions(), 1)
	const [url, options] = fixture.calls[0]
	assert.equal(String(url), `${internalApi}/auth/sign-in/email?flow=login&returnTo=%2Fdashboard`)
	assert.equal(options.method, "POST")
	assert.equal(new TextDecoder().decode(options.body), body)
	for (const name of [
		"cookie",
		"authorization",
		"origin",
		"referer",
		"x-terminal-id",
		"content-type",
	]) {
		assert.equal(options.headers.get(name), request.headers.get(name), name)
	}
	assert.equal(options.headers.get("x-forwarded-for"), null)
	assert.equal(options.headers.get("x-quanby-api-proxy-hop"), "1")
	assert.equal(options.cache, "no-store")
	assert.equal(options.redirect, "manual")
	assert.equal(response.status, 201)
	assert.deepEqual(await response.json(), { user: { id: "synthetic-user" } })
	assert.deepEqual(response.headers.getSetCookie(), cookies)
})

test("session GET has no body and preserves an unauthenticated null response", async () => {
	const fixture = routeFixture({ fetchImpl: async () => new Response("null") })
	const response = await fixture.route.GET(
		new NextRequest(`${frontend}/api/v1/auth/get-session`),
		parameters(["auth", "get-session"])
	)
	assert.equal(response.status, 200)
	assert.equal(await response.json(), null)
	assert.equal(fixture.calls.length, 1)
	assert.equal(fixture.calls[0][1].body, undefined)
	assert.equal(fixture.calls[0][1].method, "GET")
})

test("QLegal saved PDF content forwards its API key and preserves the private PDF artifact", async () => {
	const bytes = Buffer.from("%PDF-1.7\nsaved artifact")
	const path = [
		"sales-invoice-official-receipt",
		"qlegal",
		"service-invoices",
		"10",
		"pdf",
		"content",
	]
	const fixture = routeFixture({
		fetchImpl: async () =>
			new Response(bytes, {
				headers: {
					"content-type": "application/pdf",
					"content-disposition": 'attachment; filename="service-invoice-10.pdf"',
					"cache-control": "private, no-store",
					"x-content-type-options": "nosniff",
				},
			}),
	})
	const response = await fixture.route.GET(
		new NextRequest(`${frontend}/api/v1/${path.join("/")}`, {
			headers: {
				"x-qlegal-api-key": "qlegal-synthetic-test-key-0123456789abcdef",
			},
		}),
		parameters(path)
	)
	assert.equal(fixture.calls.length, 1)
	assert.equal(
		fixture.calls[0][1].headers.get("x-qlegal-api-key"),
		"qlegal-synthetic-test-key-0123456789abcdef"
	)
	assert.equal(fixture.calls[0][1].headers.get("cookie"), null)
	assert.equal(response.status, 200)
	assert.equal(response.headers.get("content-type"), "application/pdf")
	assert.equal(response.headers.get("cache-control"), "private, no-store")
	assert.equal(response.headers.get("x-content-type-options"), "nosniff")
	assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
})

test("session refresh POST delivers renewed session cookies back to the browser unchanged", async () => {
	const browserCookie = "__Secure-quanby-accounting.session_token=synthetic-current-session"
	const renewedCookies = [
		"__Secure-quanby-accounting.session_token=synthetic-renewed-session; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax",
		"__Secure-quanby-accounting.session_data=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax",
	]
	const refreshedSession = {
		user: { id: "synthetic-user" },
		session: { id: "synthetic-session", expiresAt: "2030-01-31T00:00:00.000Z" },
	}
	const fixture = routeFixture({
		fetchImpl: async () => {
			const headers = new Headers({ "content-type": "application/json" })
			for (const cookie of renewedCookies) headers.append("set-cookie", cookie)
			return new Response(JSON.stringify(refreshedSession), { headers })
		},
	})
	const request = new NextRequest(`${frontend}/api/v1/auth/get-session`, {
		method: "POST",
		headers: { cookie: browserCookie, origin: frontend },
	})
	const response = await fixture.route.POST(request, parameters(["auth", "get-session"]))
	assert.equal(fixture.calls.length, 1)
	const [url, options] = fixture.calls[0]
	assert.equal(String(url), `${internalApi}/auth/get-session`)
	assert.equal(options.method, "POST")
	assert.equal(options.headers.get("cookie"), browserCookie)
	assert.equal(options.headers.get("origin"), frontend)
	assert.equal(options.cache, "no-store")
	assert.equal(response.status, 200)
	assert.deepEqual(await response.json(), refreshedSession)
	assert.deepEqual(response.headers.getSetCookie(), renewedCookies)
})

test("a transient renewal failure retains the browser cookie and never fabricates a signed-out session", async () => {
	for (const fetchImpl of [
		async () => new Response('{"message":"Temporarily unavailable"}', { status: 503 }),
		async () => {
			throw new Error("Temporary network timeout")
		},
	]) {
		const fixture = routeFixture({ fetchImpl })
		const request = new NextRequest(`${frontend}/api/v1/auth/get-session`, {
			method: "POST",
			headers: { cookie: "quanby-accounting.session_token=synthetic-session", origin: frontend },
		})
		const response = await fixture.route.POST(request, parameters(["auth", "get-session"]))
		assert.ok(response.status === 502 || response.status === 503)
		assert.equal(
			fixture.calls[0][1].headers.get("cookie"),
			"quanby-accounting.session_token=synthetic-session"
		)
		assert.deepEqual(response.headers.getSetCookie(), [])
		assert.notEqual(await response.json(), null)
	}
})

test("shared collection reads and mutations preserve expected workspace identity through the API proxy", async () => {
	for (const method of ["GET", "PUT"]) {
		const fixture = routeFixture()
		const request = new NextRequest(`${frontend}/api/v1/gam/state/reports-ris/rows`, {
			method,
			headers: { "x-workspace-company-id": "company-a", "x-workspace-user-id": "user-a" },
			...(method === "PUT"
				? { body: JSON.stringify({ payload: [], expectedUpdatedAt: null }) }
				: {}),
		})
		const response = await fixture.route[method](
			request,
			parameters(["gam", "state", "reports-ris", "rows"])
		)
		assert.equal(response.status, 200)
		assert.equal(fixture.calls[0][1].headers.get("x-workspace-company-id"), "company-a")
		assert.equal(fixture.calls[0][1].headers.get("x-workspace-user-id"), "user-a")
	}
})

test("an incoming proxy hop is rejected before a second upstream request", async () => {
	for (const marker of ["", "1", "2", "unexpected-client-value"]) {
		const fixture = routeFixture()
		const request = new NextRequest(`${frontend}/api/v1/auth/get-session`, {
			headers: { "x-quanby-api-proxy-hop": marker },
		})
		const response = await fixture.route.GET(request, parameters(["auth", "get-session"]))
		assert.equal(response.status, 502)
		assert.equal((await response.json()).code, "BACKEND_PROXY_LOOP")
		assert.equal(fixture.calls.length, 0)
	}
})

test("a same-origin backend URL is rejected rather than recursively proxying", async () => {
	const fixture = routeFixture({ upstream: `${frontend}/api/v1` })
	const response = await fixture.route.GET(
		new NextRequest(`${frontend}/api/v1/auth/get-session`),
		parameters(["auth", "get-session"])
	)
	assert.equal(response.status, 502)
	assert.equal((await response.json()).code, "BACKEND_PROXY_LOOP")
	assert.equal(fixture.calls.length, 0)
})

test("upstream exceptions return a stable error without private URLs or credentials", async () => {
	const fixture = routeFixture({
		fetchImpl: async () => {
			throw new Error(
				"connect ECONNREFUSED http://synthetic-user:synthetic-secret@backend:3000/api"
			)
		},
	})
	const response = await fixture.route.GET(
		new NextRequest(`${frontend}/api/v1/auth/get-session`),
		parameters(["auth", "get-session"])
	)
	assert.equal(response.status, 502)
	const error = await response.json()
	assert.equal(error.code, "BACKEND_UNAVAILABLE")
	assert.doesNotMatch(JSON.stringify(error), /ECONNREFUSED|synthetic-secret|backend:3000|http:/)
})

test(
	"the upstream request is deadline-bounded and stops when the browser request aborts",
	{ timeout: 1000 },
	async () => {
		let markStarted
		const started = new Promise(resolveStarted => {
			markStarted = resolveStarted
		})
		const fixture = routeFixture({
			fetchImpl: async (_url, options) => {
				markStarted()
				return new Promise((_resolve, reject) => {
					options.signal.addEventListener("abort", () => reject(options.signal.reason), {
						once: true,
					})
				})
			},
		})
		const controller = new AbortController()
		const request = new NextRequest(`${frontend}/api/v1/auth/get-session`, {
			signal: controller.signal,
		})
		const pending = fixture.route.GET(request, parameters(["auth", "get-session"]))
		await started
		const upstreamSignal = fixture.calls[0][1].signal
		assert.ok(upstreamSignal instanceof AbortSignal)
		assert.notEqual(upstreamSignal, request.signal)
		assert.deepEqual(fixture.timeouts, [120_000])
		controller.abort(new Error("synthetic-browser-disconnect"))
		const response = await pending
		assert.equal(upstreamSignal.aborted, true)
		assert.equal(response.status, 502)
		assert.equal((await response.json()).code, "BACKEND_UNAVAILABLE")
	}
)

test("redirect responses are returned without following an upstream frontend redirect", async () => {
	const fixture = routeFixture({
		fetchImpl: async () =>
			new Response(null, { status: 302, headers: { location: `${frontend}/login` } }),
	})
	const response = await fixture.route.GET(
		new NextRequest(`${frontend}/api/v1/auth/get-session`),
		parameters(["auth", "get-session"])
	)
	assert.equal(fixture.calls.length, 1)
	assert.equal(fixture.calls[0][1].redirect, "manual")
	assert.equal(response.status, 302)
	assert.equal(response.headers.get("location"), `${frontend}/login`)
})

function actualBackendResolver(environment) {
	const globals = { process: { env: environment } }
	const utils = loadSource(
		"apps/web/core/lib/utils.ts",
		{
			"react": { cache: fn => fn },
			"clsx": { clsx: () => "" },
			"tailwind-merge": { twMerge: value => value },
			"@/env": { env: environment },
		},
		globals
	)
	return loadSource(
		"apps/web/app/api/_lib/backend-url.ts",
		{ "@/core/lib/utils": utils, "@/env": { env: environment } },
		globals
	)
}

test("production resolution prefers runtime private backend settings over baked public URLs", () => {
	for (const privateSetting of ["API_BASE_URL", "BACKEND_URL"]) {
		const resolver = actualBackendResolver({
			NODE_ENV: "production",
			[privateSetting]: "http://backend:3000/api",
			API_VERSION: "v1",
			NEXT_PUBLIC_APP_URL: frontend,
			NEXT_PUBLIC_API_BASE_URL: `${frontend}/api`,
			NEXT_PUBLIC_API_VERSION: "v1",
		})
		assert.equal(resolver.buildVersionedBackendApiBase(), internalApi)
		assert.equal(
			resolver.buildInspectionAndAcceptanceReportsUrl(),
			`${internalApi}/inspection-and-acceptance-reports`
		)
	}
})

test("production resolution refuses a public-only or missing backend configuration", () => {
	for (const publicUrl of [
		`${frontend}/api`,
		"https://accounting-be.quanbyit.com/api",
		undefined,
	]) {
		const resolver = actualBackendResolver({
			NODE_ENV: "production",
			NEXT_PUBLIC_APP_URL: frontend,
			NEXT_PUBLIC_API_BASE_URL: publicUrl,
			NEXT_PUBLIC_API_VERSION: "v1",
		})
		assert.throws(() => resolver.buildVersionedBackendApiBase())
	}
})

test("the production guard runs before resolving an unconfigured backend", () => {
	let lookups = 0
	const resolver = loadSource("apps/web/app/api/_lib/backend-url.ts", {
		"@/core/lib/utils": {
			getApiUrl() {
				lookups++
				return `${frontend}/api/v1`
			},
		},
		"@/env": { env: { NODE_ENV: "production", NEXT_PUBLIC_API_BASE_URL: frontend } },
	})
	assert.throws(() => resolver.buildVersionedBackendApiBase())
	assert.throws(() => resolver.buildInspectionAndAcceptanceReportsUrl())
	assert.equal(lookups, 0)
})

test("development retains its public backend fallback and version normalization", () => {
	const resolver = actualBackendResolver({
		NODE_ENV: "development",
		NEXT_PUBLIC_API_BASE_URL: "http://localhost:3000/api/",
		NEXT_PUBLIC_API_VERSION: "v1",
	})
	assert.equal(resolver.buildVersionedBackendApiBase(), "http://localhost:3000/api/v1")
})

test("Next configuration does not replace the runtime API routes with a frozen proxy rewrite", async () => {
	const path = resolve(repoRoot, "apps/web/next.config.ts")
	const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true)
	const configDeclaration = file.statements
		.filter(ts.isVariableStatement)
		.flatMap(statement => statement.declarationList.declarations)
		.find(declaration => declaration.name.getText(file) === "config")
	assert.ok(configDeclaration?.initializer, "Expected the application's Next configuration")
	// Evaluate only the actual config object: do not run dotenv or filesystem setup
	// in this no-credentials regression test.
	const expression = configDeclaration.initializer.getText(file)
	const config = vm.runInNewContext(`(${expression})`, {
		URL,
		process: { env: {} },
		resolveBackendApiV1Base: () => `${frontend}/api/v1`,
	})
	const result = typeof config.rewrites === "function" ? await config.rewrites() : []
	const rewrites = Array.isArray(result)
		? result
		: [...(result.beforeFiles ?? []), ...(result.afterFiles ?? []), ...(result.fallback ?? [])]
	assert.equal(
		rewrites.some(rewrite => rewrite.source.startsWith("/api/v1")),
		false
	)
})

for (const branch of ["2", "all", "invalid-branch"]) {
	test(`the runtime API proxy preserves branch preference ${branch} for authoritative backend validation`, async () => {
		const f = routeFixture()
		const body = '{"branchId":2,"invoiceNo":"OFF-preserved"}'
		const request = new NextRequest(`${frontend}/api/v1/sales-invoice-official-receipt/invoices`, {
			method: "POST",
			headers: {
				"x-workspace-company-id": "company-a",
				"x-workspace-user-id": "user-a",
				"x-workspace-branch-id": branch,
			},
			body,
		})
		await f.route.POST(request, parameters(["sales-invoice-official-receipt", "invoices"]))
		assert.equal(f.calls[0][1].headers.get("x-workspace-branch-id"), branch)
		assert.equal(new TextDecoder().decode(f.calls[0][1].body), body)
	})
}

test("actual setup, branch and invoice PDF route handlers forward the same selected branch", async () => {
	const calls = []
	const proxy = loadSource(
		"apps/web/app/api/setup/_lib/proxy.ts",
		{
			"next/server": { NextRequest, NextResponse },
			"@/app/api/_lib/backend-url": { buildVersionedBackendApiBase: () => internalApi },
		},
		{
			fetch: async (...args) => {
				calls.push(args)
				return new Response("synthetic")
			},
		}
	)
	for (const [path, method] of [
		["apps/web/app/api/setup/module-records/route.ts", "GET"],
		["apps/web/app/api/setup/document-series/resolve/route.ts", "GET"],
		["apps/web/app/api/v1/branches/route.ts", "GET"],
		["apps/web/app/api/accounting/invoice-pdf/route.ts", "POST"],
	]) {
		const route = loadSource(path, {
			"../_lib/proxy": proxy,
			"../../_lib/proxy": proxy,
			"../../setup/_lib/proxy": proxy,
			"@/app/api/setup/_lib/proxy": proxy,
		})
		const request = new NextRequest(`${frontend}/api/synthetic`, {
			method,
			headers: {
				"x-workspace-company-id": "company-a",
				"x-workspace-user-id": "user-a",
				"x-workspace-branch-id": "2",
			},
			...(method === "POST" ? { body: '{"id":42}' } : {}),
		})
		await route[method](request)
		assert.equal(calls.at(-1)[1].headers.get("x-workspace-branch-id"), "2", path)
		assert.equal(calls.at(-1)[1].cache, "no-store")
	}
})

test("server oRPC reads preserve the incoming selected branch with verified company identity", async () => {
	let options
	loadSource("apps/web/services/orpc/orpc-server.ts", {
		"server-only": {},
		"next/headers": {
			headers: async () =>
				new Headers({
					"x-workspace-company-id": "company-a",
					"x-workspace-user-id": "user-a",
					"x-workspace-branch-id": "2",
				}),
		},
		"@orpc/client": {
			createORPCClient: link => {
				options = link
				return {}
			},
		},
		"@/core/lib/cookie-utils": { getCookieHeader: async () => "synthetic" },
		"@/services/better-auth/auth-server": {
			getSession: async () => ({ user: { id: "user-a", companyId: "company-a" } }),
		},
		"./client": { createOrpcLink: value => value },
	})
	const headers = await options.getWorkspaceHeaders()
	assert.equal(headers["x-workspace-company-id"], "company-a")
	assert.equal(headers["x-workspace-branch-id"], "2")
})
