import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const origin = "https://offline.example.test"
function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected offline reference import: ${name}`)
			},
		}
	)
	return module.exports
}
function memoryIndexedDb() {
	const stores = new Map(["meta", "snapshots", "mutations"].map(name => [name, new Map()]))
	const database = {
		transaction(name) {
			const rows = stores.get(name)
			const transaction = {
				objectStore: () =>
					Object.fromEntries(
						["get", "getAll", "put", "add", "delete"].map(method => [
							method,
							value => {
								const request = {}
								queueMicrotask(() => {
									if (method === "add" && rows.has(value.key)) {
										transaction.onabort?.()
										return
									}
									if (method === "get") request.result = structuredClone(rows.get(value))
									if (method === "getAll") request.result = structuredClone([...rows.values()])
									if (method === "put" || method === "add") {
										rows.set(value.key, structuredClone(value))
										request.result = value.key
									}
									if (method === "delete") request.result = rows.delete(value)
									request.onsuccess?.()
									queueMicrotask(() => transaction.oncomplete?.())
								})
								return request
							},
						])
					),
			}
			return transaction
		},
	}
	return {
		stores,
		open() {
			const request = { result: database }
			queueMicrotask(() => request.onsuccess())
			return request
		},
	}
}

const reference = load("packages/contracts/src/offline-invoice.ts")
const { preparedOfflineInvoiceContext } = load(
	"apps/web/features/offline/lib/offline-invoice-context.ts"
)
const setupPaths = [
	"/api/setup/issuing-scope",
	"/api/setup/document-series/resolve?documentType=sales_invoice",
	"/api/setup/module-records?module=company-profile",
]
function fixture(database = memoryIndexedDb(), online = true) {
	const context = {
		userId: "offline-user",
		companyId: "offline-company",
		name: "Offline test company",
		allowedRoutes: ["/accounting/sales-invoice"],
		expiresAt: "2030-01-01T00:00:00.000Z",
	}
	const navigator = { onLine: online }
	const calls = []
	let denied = false
	const window = {
		indexedDB: database,
		addEventListener() {},
		async fetch(path, init) {
			calls.push({ path: String(path), init })
			if (!navigator.onLine) throw new TypeError("Failed to fetch")
			if (String(path).endsWith("/api/v1/offline/context")) return Response.json(context)
			if (denied) return Response.json({ message: "Access denied" }, { status: 403 })
			return Response.json({
				companyId: context.companyId,
				issuingScope: "goods_and_services",
				records: [{ id: 1 }],
				series: { nextNo: 42 },
			})
		},
	}
	const runtime = load(
		"apps/web/features/offline/lib/offline-runtime.ts",
		{
			"@repo/contracts/offline-invoice": reference,
		},
		{
			window,
			indexedDB: database,
			navigator,
			location: new URL(`${origin}/accounting/sales-invoice`),
			URL,
			Request,
			Response,
			Headers,
			AbortSignal,
			structuredClone,
			BroadcastChannel: undefined,
			setInterval() {},
		}
	).offlineRuntimeFactory()
	return {
		database,
		context,
		navigator,
		calls,
		window,
		runtime,
		deny: () => {
			denied = true
		},
	}
}
const snapshotsSettled = () => new Promise(resolve => setImmediate(resolve))

test("invoice setup survives a new runtime and offline browser reload", async () => {
	const first = fixture()
	await first.runtime.activate(first.context)
	for (const path of setupPaths) {
		assert.equal((await first.window.fetch(path)).status, 200)
		await snapshotsSettled()
	}
	assert.equal((await first.runtime.listSnapshots()).length, setupPaths.length)
	const reloaded = fixture(first.database, false)
	const saved = await reloaded.runtime.getState()
	assert.equal(saved.context.userId, first.context.userId)
	for (const path of setupPaths) {
		const response = await reloaded.window.fetch(path)
		assert.equal(response.headers.get("X-QAcctg-Offline-Data"), "1")
		assert.equal((await response.json()).companyId, first.context.companyId)
	}
	assert.equal(reloaded.calls.length, 0, "saved setup must not contact the offline server")
})

test("a normal refresh prepares invoice setup, catalogs, and numbering for cold offline use", async () => {
	const f = fixture()
	await f.runtime.activate(f.context)
	await f.runtime.refresh()
	const paths = new Set(f.calls.map(call => call.path))
	for (const path of [
		...setupPaths,
		"/api/v1/customers",
		"/api/v1/products-services",
		"/api/v1/branches",
		"/api/v1/pos-terminals",
		"/api/v1/einvoice/branch-series",
		"/api/v1/sales-invoice-official-receipt/receipt-template/offline-company?templateType=vat_invoice",
	])
		assert.ok(paths.has(path), `missing invoice dependency ${path}`)
	const offline = fixture(f.database, false)
	await offline.runtime.getState()
	for (const path of [
		"/api/v1/customers",
		"/api/v1/products-services",
		"/api/v1/branches",
		"/api/v1/pos-terminals",
		"/api/v1/einvoice/branch-series",
	]) {
		const response = await offline.window.fetch(path)
		assert.equal((await response.json()).records[0].id, 1, `saved invoice dependency ${path}`)
	}
})

test("a live denial stays visible and invoice setup cannot be read after its route grant is removed", async () => {
	const f = fixture()
	await f.runtime.activate(f.context)
	await f.window.fetch(setupPaths[0])
	await snapshotsSettled()
	f.deny()
	assert.equal((await f.window.fetch(setupPaths[0])).status, 403)
	await f.runtime.activate({ ...f.context, allowedRoutes: ["/accounting/customers"] })
	f.navigator.onLine = false
	await assert.rejects(f.window.fetch(setupPaths[0]), /Failed to fetch/)
})

test("setup writes and unlisted setup reads are never queued or replayed from local storage", async () => {
	const f = fixture()
	await f.runtime.activate(f.context)
	const unlisted = [
		"/api/setup/checklist",
		"/api/setup/module-records?module=users",
		"/api/setup/document-series/resolve?documentType=unknown",
	]
	for (const path of unlisted) await f.window.fetch(path)
	await snapshotsSettled()
	assert.equal((await f.runtime.listSnapshots()).length, 0)
	f.navigator.onLine = false
	for (const path of unlisted) await assert.rejects(f.window.fetch(path), /Failed to fetch/)
	await assert.rejects(
		f.window.fetch(setupPaths[0], { method: "POST", body: "{}" }),
		/Failed to fetch/
	)
	assert.equal((await f.runtime.listMutations()).length, 0)
})

test("only prepared unexpired invoice access can replace an unreachable session identity", () => {
	const context = fixture().context
	const state = { ready: true, context }
	assert.equal(preparedOfflineInvoiceContext(state, false), context)
	assert.equal(preparedOfflineInvoiceContext(state, false, context.userId), context)
	assert.equal(preparedOfflineInvoiceContext(state, true), null)
	assert.equal(preparedOfflineInvoiceContext(state, false, "other-user"), null)
	assert.equal(preparedOfflineInvoiceContext({ ...state, ready: false }, false), null)
	assert.equal(
		preparedOfflineInvoiceContext(
			{ ...state, context: { ...context, expiresAt: "2000-01-01" } },
			false
		),
		null
	)
	assert.equal(
		preparedOfflineInvoiceContext(
			{ ...state, context: { ...context, allowedRoutes: ["/accounting/customers"] } },
			false
		),
		null
	)
})
