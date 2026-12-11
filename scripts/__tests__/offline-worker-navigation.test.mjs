import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const origin = "https://accounting.example.test"
const shellUrl = `${origin}/offline`
const currentCache = "qacctg-public-offline-electronic-invoicing-v2"
const routeModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "apps/web/app/offline-worker.js/route.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{
		module: routeModule,
		exports: routeModule.exports,
		Response,
		require(name) {
			if (String(name).includes("app-routes") || String(name).includes("@repo/contracts"))
				return {
					APP_ROUTE_PATHS: ["/accounting", "/accounting/offline-reconciliation"],
					DASHBOARD_ROUTE: "/dashboard",
				}
			throw new Error(`Unexpected worker import: ${name}`)
		},
	}
)
const workerSource = await routeModule.exports.GET().text()

const publicShell = () =>
	new Response("<!doctype html><h1>Saved workspace</h1>", {
		headers: { "Content-Type": "text/html", "X-QAcctg-Offline-Shell": "1" },
	})
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
function deferred() {
	let resolvePromise, rejectPromise
	const promise = new Promise((resolve, reject) => {
		resolvePromise = resolve
		rejectPromise = reject
	})
	return { promise, resolve: resolvePromise, reject: rejectPromise }
}
function timers() {
	let now = 0,
		nextId = 1
	const scheduled = new Map()
	return {
		setTimeout(callback, delay) {
			const id = nextId++
			scheduled.set(id, { at: now + delay, callback })
			return id
		},
		clearTimeout(id) {
			scheduled.delete(id)
		},
		async advance(ms) {
			now += ms
			for (const [id, timer] of [...scheduled]) {
				if (timer.at > now) continue
				scheduled.delete(id)
				timer.callback()
			}
			await settle()
		},
	}
}
function workspaceWorker({ fetch = async () => publicShell(), cached = true } = {}) {
	const listeners = new Map()
	const stores = new Map()
	const deleted = []
	const clock = timers()
	let claimed = 0,
		activated = 0,
		storageAccesses = 0
	if (cached) stores.set(currentCache, new Map([[shellUrl, publicShell()]]))
	const cacheStorage = {
		async keys() {
			return [...stores.keys()]
		},
		async delete(name) {
			deleted.push(name)
			return stores.delete(name)
		},
		async open(name) {
			if (!stores.has(name)) stores.set(name, new Map())
			const entries = stores.get(name)
			return {
				async match(url) {
					return entries.get(String(url))?.clone()
				},
				async put(url, response) {
					entries.set(String(url), response.clone())
				},
			}
		},
	}
	vm.runInNewContext(workerSource, {
		self: {
			location: new URL("/offline-worker.js", origin),
			clients: {
				async claim() {
					claimed++
				},
			},
			async skipWaiting() {
				activated++
			},
			addEventListener(name, callback) {
				listeners.set(name, callback)
			},
		},
		fetch,
		caches: cacheStorage,
		URL,
		Response,
		AbortController,
		...clock,
		get indexedDB() {
			storageAccesses++
			throw new Error("Navigation fallback must not access saved records or drafts.")
		},
	})
	return {
		clock,
		stores,
		deleted,
		get claimed() {
			return claimed
		},
		get activated() {
			return activated
		},
		get storageAccesses() {
			return storageAccesses
		},
		navigate(path = "/dashboard", overrides = {}) {
			let response
			listeners.get("fetch")({
				request: {
					url: new URL(path, origin).href,
					method: "GET",
					mode: "navigate",
					headers: new Headers(),
					...overrides,
				},
				respondWith(value) {
					response = value
				},
			})
			return response
		},
		async lifecycle(name) {
			let completion
			listeners.get(name)({
				waitUntil(value) {
					completion = value
				},
			})
			await completion
		},
		prepare(paths) {
			const acknowledgement = deferred()
			const tasks = []
			listeners.get("message")({
				data: { type: "QACCTG_CACHE_OFFLINE_SHELL", paths },
				ports: [
					{
						postMessage(value) {
							acknowledgement.resolve(value)
						},
					},
				],
				waitUntil(value) {
					tasks.push(value)
				},
			})
			return { result: acknowledgement.promise, tasks }
		},
	}
}

test("a slow dashboard response remains pending past seven seconds and then renders normally", async () => {
	const request = deferred()
	const worker = workspaceWorker({
		fetch: (_input, options) => {
			options?.signal?.addEventListener("abort", () => request.reject(new Error("Aborted")))
			return request.promise
		},
	})
	let settled = false
	const navigation = worker.navigate().then(response => {
		settled = true
		return response
	})
	await worker.clock.advance(8_000)
	assert.equal(settled, false, "a slow server must not be mistaken for an offline device")
	const dashboard = new Response("<h1>Dashboard</h1>", { headers: { "Content-Type": "text/html" } })
	request.resolve(dashboard)
	assert.equal(await navigation, dashboard)
})

test("received HTTP errors stay visible instead of being replaced by saved workspace HTML", async () => {
	for (const status of [401, 403, 404, 500, 503]) {
		const serverResponse = new Response(`Server response ${status}`, { status })
		const worker = workspaceWorker({ fetch: async () => serverResponse })
		assert.equal(await worker.navigate(), serverResponse)
	}
})

test("a failed accounting navigation replays the last opened page instead of leaving the app", async () => {
	let online = true
	const page = new Response('<h1 data-qacctg-workspace="">Offline Reconciliation</h1>', {
		headers: { "Content-Type": "text/html" },
	})
	const worker = workspaceWorker({
		cached: false,
		fetch: async () => {
			if (!online) throw new TypeError("Failed to fetch")
			return page
		},
	})
	assert.equal(await worker.navigate("/accounting/offline-reconciliation"), page)
	online = false
	const replay = await worker.navigate("/accounting/offline-reconciliation")
	assert.equal(replay.status, 200)
	assert.match(await replay.text(), /Offline Reconciliation/)
	assert.equal(replay.headers.get("Location"), null)
	const unseen = await worker.navigate("/accounting/sales-invoice?status=draft")
	assert.equal(unseen.status, 503)
	assert.equal(unseen.headers.get("Location"), null)
	assert.equal(worker.storageAccesses, 0)
})

test("the public capture shell survives an outage and preserves its response policy", async () => {
	const policy = "default-src 'none'"
	const calls = []
	let online = true
	let status
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			if (!online) throw new TypeError("Offline")
			const href = String(url?.url ?? url)
			calls.push({ href, options })
			if (status) return new Response("Sign in again", { status })
			if (href === shellUrl) {
				const shell = publicShell()
				shell.headers.set("Content-Security-Policy", policy)
				return shell
			}
			if (options?.headers?.RSC === "1") return new Response("no router data")
			return new Response('<html data-qacctg-workspace="">Invoice</html>', {
				headers: { "Content-Type": "text/html" },
			})
		},
	})
	assert.equal((await worker.prepare(["/accounting/sales-invoice"]).result).ok, true)
	assert.equal(calls.find(call => call.href === shellUrl)?.options?.credentials, "omit")
	const directLink = "/offline?returnTo=%2Faccounting%2Fsales-invoice&reason=connection"
	status = 403
	assert.equal((await worker.navigate(directLink)).status, 403)
	assert.equal((await worker.navigate("/accounting/sales-invoice")).status, 403)
	online = false
	const direct = await worker.navigate(directLink)
	assert.match(await direct.text(), /Saved workspace/)
	assert.equal(direct.headers.get("Content-Security-Policy"), policy)
	worker.stores.get(currentCache).delete(`${origin}/accounting/sales-invoice`)
	const fallback = await worker.navigate("/accounting/sales-invoice?status=draft")
	assert.match(await fallback.text(), /Saved workspace/)
	assert.equal((await worker.navigate("/accounting/sales-invoice?invoice=42")).status, 503)
	assert.equal(worker.storageAccesses, 0)
})

test("an unmarked public shell cannot be prepared or replayed from the cache", async () => {
	let online = true
	const worker = workspaceWorker({
		cached: false,
		fetch: async (_input, options) => {
			if (!online) throw new TypeError("Offline")
			if (options?.headers?.RSC === "1") return new Response("no router data")
			return new Response('<html data-qacctg-workspace="">Sign in</html>', {
				headers: { "Content-Type": "text/html" },
			})
		},
	})
	assert.equal((await worker.prepare(["/accounting/sales-invoice"]).result).ok, false)
	online = false
	assert.equal((await worker.navigate("/offline")).status, 503)
})

test("a gateway outage opens the saved form only on the bare invoice entry", async () => {
	let status
	const worker = workspaceWorker({
		fetch: async () => new Response("Live error", { status }),
	})
	for (const gatewayStatus of [502, 503, 504]) {
		status = gatewayStatus
		for (const path of [
			"/accounting/sales-invoice",
			"/accounting/sales-invoice-official-receipt",
		]) {
			const capture = await worker.navigate(path)
			assert.match(await capture.text(), /Saved workspace/, path)
		}
		for (const path of [
			"/dashboard",
			"/accounting/sales-invoice?invoice=42",
			"/accounting/sales-invoice/scan/42",
		])
			assert.equal((await worker.navigate(path)).status, status, path)
	}
	for (const liveStatus of [401, 403, 404, 500]) {
		status = liveStatus
		assert.equal((await worker.navigate("/accounting/sales-invoice")).status, status)
	}
	const unprepared = workspaceWorker({
		cached: false,
		fetch: async () => new Response("Unavailable", { status: 503 }),
	})
	assert.equal((await unprepared.navigate("/accounting/sales-invoice")).status, 503)
})

test("an offline visit to a page that was not opened still stays in the cached workspace", async () => {
	const worker = workspaceWorker({
		fetch: async () => {
			throw new TypeError("Failed to fetch")
		},
	})
	worker.stores
		.get(currentCache)
		.set(
			`${origin}/dashboard`,
			new Response("<h1>Dashboard</h1>", { headers: { "Content-Type": "text/html" } })
		)
	const response = await worker.navigate("/accounting/manual-invoices")
	assert.equal(response.status, 200)
	assert.match(await response.text(), /Dashboard/)
	assert.equal(response.headers.get("Location"), null)
	for (const path of [
		"/accounting/sales-invoice?invoice=42",
		"/accounting/sales-invoice/scan/42",
	]) {
		const invoice = await worker.navigate(path)
		assert.equal(invoice.status, 503, path)
		assert.doesNotMatch(await invoice.text(), /Dashboard/)
	}
})

test("a network failure without a prepared public shell returns an actionable unavailable response", async () => {
	const worker = workspaceWorker({
		cached: false,
		fetch: async () => {
			throw new TypeError("Failed to fetch")
		},
	})
	const response = await worker.navigate()
	assert.equal(response.status, 503)
	assert.match(await response.text(), /not saved on this device/i)
	assert.equal(response.headers.get("Location"), null)
})

test("API, POST, cross-origin and unrelated navigations are left untouched", () => {
	const worker = workspaceWorker({
		fetch: () => {
			throw new Error("Unexpected interception")
		},
	})
	for (const [path, overrides] of [
		["/dashboard", { method: "POST" }],
		["/api/v1/offline/context", {}],
		["/dashboard", { mode: "cors" }],
		["https://another.example.test/dashboard", {}],
		["/login", {}],
	])
		assert.equal(worker.navigate(path, overrides), undefined, path)
})

test("removed accounting routes cannot be prepared, cached, or replayed as pages or router data", async () => {
	const worker = workspaceWorker({
		cached: false,
		fetch: () => {
			throw new Error("Removed modules must never enter the invoice cache")
		},
	})
	const paths = [
		"/accounting/schedules",
		"/accounting/audit-trail",
		"/accounting/bir-forms/2550q",
		"/accounting/payments",
		"/shared/suppliers-directory",
		"/accounting/sales-invoice/scan/42/extra",
		"/help",
		"/privacy",
	]
	for (const path of paths) {
		assert.equal(worker.navigate(path), undefined, path)
		assert.equal(
			worker.navigate(path, { mode: "cors", headers: new Headers({ RSC: "1" }) }),
			undefined,
			`${path} with an RSC header`
		)
		assert.equal(
			worker.navigate(`${path}?_rsc=old-router-request`, { mode: "cors" }),
			undefined,
			`${path} with an RSC query`
		)
	}
	assert.equal((await worker.prepare(paths).result).ok, false)
	assert.equal(worker.stores.size, 0)
	assert.equal(worker.storageAccesses, 0)
})

test("installation activates without crawling workspace pages or waiting on network requests", async () => {
	const calls = []
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			calls.push({ url: String(url), options })
			return new Promise(() => {})
		},
	})
	await worker.lifecycle("install")
	assert.equal(calls.length, 0)
	assert.equal(worker.activated, 1)
	assert.equal(worker.storageAccesses, 0)
})

test("preparation saves the requested page without waiting for router data or brand fonts", async () => {
	const calls = []
	let online = true
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			if (!online) throw new TypeError("Offline")
			calls.push(String(url))
			if (url === shellUrl) return publicShell()
			if (options?.headers?.RSC === "1") return new Promise(() => {})
			if (String(url).includes("/brand/fonts/")) return new Promise(() => {})
			if (String(url).includes("/_next/static/"))
				return new Response("window.invoiceReady = true", {
					headers: { "Content-Type": "text/javascript" },
				})
			return new Response(
				'<html data-qacctg-workspace=""><h1>Sales Invoice</h1><script src="/_next/static/app.js"></script></html>',
				{
					headers: { "Content-Type": "text/html" },
				}
			)
		},
	})
	const prepared = worker.prepare(["/accounting/sales-invoice"])
	assert.equal((await prepared.result).ok, true)
	assert.equal(
		calls.filter(url => !url.includes("/_next/static/") && !url.includes("/brand/fonts/")).length,
		3
	)
	assert.equal(calls.filter(url => url.includes("/brand/fonts/")).length, 2)
	assert.ok(
		calls.every(
			url => !url.endsWith("/dashboard") && !url.endsWith("/accounting/offline-reconciliation")
		)
	)
	online = false
	assert.match(await (await worker.navigate("/accounting/sales-invoice")).text(), /Sales Invoice/)
	assert.match(
		await (await worker.navigate("/_next/static/app.js", { mode: "cors" })).text(),
		/invoiceReady/
	)
	await worker.clock.advance(12_000)
	await Promise.all(prepared.tasks)
})

test("refresh replaces cached asset content even when the development chunk URL stays the same", async () => {
	let online = true
	let revision = 1
	let assetRequests = 0
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			if (!online) throw new TypeError("Offline")
			if (url === shellUrl) return publicShell()
			if (String(url).includes("/_next/static/")) {
				assetRequests++
				assert.equal(options.cache, "reload")
				return new Response(`window.offlineRevision = ${revision}`, {
					headers: { "Content-Type": "text/javascript" },
				})
			}
			if (options?.headers?.RSC === "1") return new Response("{}")
			return new Response(
				'<html data-qacctg-workspace=""><script src="/_next/static/app.js"></script></html>',
				{ headers: { "Content-Type": "text/html" } }
			)
		},
	})
	assert.equal((await worker.prepare(["/accounting/sales-invoice"]).result).ok, true)
	online = false
	assert.match(
		await (await worker.navigate("/_next/static/app.js", { mode: "cors" })).text(),
		/offlineRevision = 1/
	)
	online = true
	revision = 2
	assert.equal((await worker.prepare(["/accounting/sales-invoice"]).result).ok, true)
	online = false
	assert.match(
		await (await worker.navigate("/_next/static/app.js", { mode: "cors" })).text(),
		/offlineRevision = 2/
	)
	assert.equal(assetRequests, 2)
})

test("a stalled required asset returns a bounded failure and preparation can be retried", async () => {
	let assetAvailable = false
	const assetStarted = deferred()
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			if (url === shellUrl) return publicShell()
			if (String(url).includes("/_next/static/")) {
				assetStarted.resolve()
				if (!assetAvailable)
					return new Promise((_, reject) => {
						options.signal.addEventListener("abort", () => reject(new Error("Aborted")))
					})
				return new Response("ready", { headers: { "Content-Type": "text/javascript" } })
			}
			if (options?.headers?.RSC === "1") return new Response("{}")
			return new Response(
				'<html data-qacctg-workspace=""><script src="/_next/static/app.js"></script></html>',
				{
					headers: { "Content-Type": "text/html" },
				}
			)
		},
	})
	const first = worker.prepare(["/accounting/sales-invoice"])
	await assetStarted.promise
	await worker.clock.advance(12_000)
	assert.equal((await first.result).ok, false)
	assert.equal(worker.stores.get(currentCache).has(`${origin}/accounting/sales-invoice`), false)
	assetAvailable = true
	assert.equal((await worker.prepare(["/accounting/sales-invoice"]).result).ok, true)
})

test("preparation rejects signed-out HTML and unrelated paths instead of reporting false readiness", async () => {
	const calls = []
	const worker = workspaceWorker({
		cached: false,
		fetch: async url => {
			calls.push(String(url))
			return new Response("<html><h1>Sign in</h1></html>", {
				headers: { "Content-Type": "text/html" },
			})
		},
	})
	assert.equal(
		(
			await worker.prepare([
				"https://another.example.test/accounting/sales-invoice",
				"/login",
				"/api/v1/offline/context",
			]).result
		).ok,
		false
	)
	assert.equal(calls.length, 0)
	assert.equal((await worker.prepare(["/accounting/sales-invoice"]).result).ok, false)
	assert.equal(worker.stores.get(currentCache).size, 0)
})

test("offline router requests replay router data instead of a cached HTML document", async () => {
	let online = true
	const worker = workspaceWorker({
		fetch: async (url, options) => {
			if (!online) throw new TypeError("Offline")
			if (url === shellUrl) return publicShell()
			if (options?.headers?.RSC === "1")
				return new Response("invoice-router-data", {
					headers: { "Content-Type": "text/x-component" },
				})
			return new Response('<html data-qacctg-workspace="">Invoice</html>', {
				headers: { "Content-Type": "text/html" },
			})
		},
	})
	const prepared = worker.prepare(["/accounting/sales-invoice"])
	await prepared.result
	await Promise.all(prepared.tasks)
	online = false
	const response = await worker.navigate("/accounting/sales-invoice?_rsc=next-request", {
		mode: "cors",
		headers: new Headers({ RSC: "1" }),
	})
	assert.equal(response.headers.get("Content-Type"), "text/x-component")
	assert.equal(await response.text(), "invoice-router-data")
})

test("activation removes only obsolete public shell caches and preserves other storage", async () => {
	const worker = workspaceWorker()
	for (const name of [
		"qacctg-public-offline-v1",
		"qacctg-public-offline-v4",
		"other-application-cache",
		"qacctg-saved-records",
	])
		worker.stores.set(name, new Map())
	await worker.lifecycle("activate")
	assert.deepEqual(worker.deleted, ["qacctg-public-offline-v1", "qacctg-public-offline-v4"])
	assert.deepEqual(
		[...worker.stores.keys()],
		[currentCache, "other-application-cache", "qacctg-saved-records"]
	)
	assert.equal(worker.claimed, 1)
	assert.equal(worker.storageAccesses, 0)
})

test("invoice preparation saves the new logos and icons for disconnected branding", async () => {
	let online = true
	const assets = [
		"/brand/invoices-ph-horizontal-full.svg",
		"/brand/invoices-ph-horizontal-reversed.svg",
		"/invoices-ph-icons/favicon.svg",
	]
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			if (!online) throw new TypeError("Offline")
			if (url === shellUrl)
				return new Response(
					`<!doctype html>${assets
						.slice(0, 2)
						.map(path => `<img src="${path}">`)
						.join("")}`,
					{ headers: { "Content-Type": "text/html", "X-QAcctg-Offline-Shell": "1" } }
				)
			if (assets.some(path => String(url) === `${origin}${path}`))
				return new Response("<svg><title>invoices.ph</title></svg>", {
					headers: { "Content-Type": "image/svg+xml" },
				})
			if (options?.headers?.RSC === "1") return new Response("{}")
			return new Response(
				`<html data-qacctg-workspace=""><link rel="icon" href="${assets[2]}"></html>`,
				{
					headers: { "Content-Type": "text/html" },
				}
			)
		},
	})
	assert.equal((await worker.prepare(["/accounting/sales-invoice"]).result).ok, true)
	online = false
	for (const path of assets) {
		const mark = await worker.navigate(path, { mode: "cors" })
		assert.equal(mark.headers.get("content-type"), "image/svg+xml")
		assert.match(await mark.text(), /invoices\.ph/)
	}
	assert.equal(worker.storageAccesses, 0)
})
