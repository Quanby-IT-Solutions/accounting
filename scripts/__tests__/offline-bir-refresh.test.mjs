import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const webRequire = createRequire(resolve(root, "apps/web/package.json"))
const source = ts.transpileModule(
	readFileSync(resolve(root, "apps/web/features/offline/lib/offline-runtime.ts"), "utf8"),
	{
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}
).outputText

function memoryIndexedDb() {
	const stores = new Map(["meta", "snapshots", "mutations"].map(name => [name, new Map()]))
	const database = {
		transaction(name) {
			const transaction = {
				objectStore: () =>
					Object.fromEntries(
						Object.entries({
							get: key => stores.get(name).get(key),
							getAll: () => [...stores.get(name).values()],
							put: value => {
								stores.get(name).set(value.key, structuredClone(value))
								return value.key
							},
							delete: key => stores.get(name).delete(key),
						}).map(([method, action]) => [
							method,
							(...args) => {
								const request = { result: action(...args) }
								queueMicrotask(() => {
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
		open() {
			const request = { result: database }
			queueMicrotask(() => request.onsuccess())
			return request
		},
	}
}

function fixture(allowedRoutes, respond) {
	const context = {
		userId: "user-a",
		companyId: "company-a",
		name: "Company user",
		allowedRoutes,
		expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
	}
	const calls = []
	let denyRegistry = false
	const indexedDB = memoryIndexedDb()
	const window = {
		indexedDB,
		addEventListener() {},
		async fetch(path) {
			calls.push(String(path))
			if (path === "/api/v1/offline/context") return Response.json(context)
			if (denyRegistry) return new Response(null, { status: 403 })
			if (respond) return respond(String(path))
			return Response.json([{ id: 1, formType: "2551Q" }])
		},
	}
	const module = { exports: {} }
	vm.runInNewContext(source, {
		module,
		exports: module.exports,
		window,
		indexedDB,
		navigator: { onLine: true },
		location: new URL("https://accounting.example.test/dashboard"),
		URL,
		Request,
		Response,
		Headers,
		AbortSignal,
		BroadcastChannel: undefined,
		setInterval() {},
		require: name => {
			if (name === "@repo/contracts/offline-invoice") return webRequire(name)
			throw new Error(`Unexpected offline runtime import: ${name}`)
		},
	})
	return {
		context,
		calls,
		window,
		runtime: module.exports.offlineRuntimeFactory(),
		deny: () => {
			denyRegistry = true
		},
	}
}

test("Purchase Orders-only offline access cannot refresh or save paid Purchase Invoices", async () => {
	const f = fixture(["/accounting/purchase-orders"], () => Response.json([{ id: 7 }]))
	await f.runtime.activate(f.context)
	await f.runtime.refresh()
	assert.deepEqual(f.calls, ["/api/v1/offline/context", "/api/v1/ap/purchase-orders"])
	await f.window.fetch("/api/v1/ap/supplier-invoices")
	await new Promise(resolve => setImmediate(resolve))
	const snapshots = await f.runtime.listSnapshots()
	assert.equal(snapshots.length, 1)
	assert.equal(snapshots[0].label, "Purchase Orders")
	assert.equal(snapshots[0].url, "/api/v1/ap/purchase-orders")
})

test("legacy AP grants retain the moved Purchase Orders offline read", async () => {
	const f = fixture(["/accounting/accounts-payable"], () => Response.json([{ id: 7 }]))
	await f.runtime.activate(f.context)
	await f.runtime.refresh()
	assert.deepEqual(f.calls, [
		"/api/v1/offline/context",
		"/api/v1/ap/supplier-invoices",
		"/api/v1/ap/purchase-orders",
	])
	assert.deepEqual((await f.runtime.listSnapshots()).map(row => row.label).sort(), [
		"Purchase Invoices",
		"Purchase Orders",
	])
})

test("background refresh uses one tenant-filtered BIR registry list without guessing form registrations", async () => {
	const f = fixture([
		"/accounting/bir-forms",
		"/accounting/bir-forms/2550q",
		"/accounting/bir-forms/1702-rt",
	])
	await f.runtime.activate(f.context)
	await f.window.fetch("/api/v1/bir-forms?formType=2551Q")
	await new Promise(resolve => setImmediate(resolve))
	f.calls.length = 0
	await f.runtime.refresh()
	assert.deepEqual(f.calls, ["/api/v1/offline/context", "/api/v1/bir-forms"])
	const snapshots = await f.runtime.listSnapshots()
	assert.equal(snapshots.length, 1)
	assert.equal(snapshots[0].label, "BIR Forms")
	assert.equal(snapshots[0].data[0].formType, "2551Q")
	f.deny()
	await f.runtime.refresh()
	assert.equal((await f.runtime.listSnapshots()).length, 0)
})

test("specific page permissions refresh only their granted form and retain a successful replacement", async () => {
	const f = fixture(["/accounting/bir-forms/2551q"])
	await f.runtime.activate(f.context)
	await f.runtime.refresh()
	assert.deepEqual(f.calls, ["/api/v1/offline/context", "/api/v1/bir-forms?formType=2551Q"])
	const snapshots = await f.runtime.listSnapshots()
	assert.equal(snapshots.length, 1)
	assert.equal(snapshots[0].label, "BIR 2551Q")
	await f.runtime.refresh()
	assert.equal((await f.runtime.listSnapshots()).length, 1)
	f.deny()
	await f.runtime.refresh()
	assert.equal((await f.runtime.listSnapshots()).length, 0)
})

test("consolidating the current company's forms preserves another company's saved forms", async () => {
	const f = fixture(["/accounting/bir-forms"])
	const other = { ...f.context, userId: "user-b", companyId: "company-b" }
	await f.runtime.activate(other)
	await f.window.fetch("/api/v1/bir-forms?formType=2551Q")
	await new Promise(resolve => setImmediate(resolve))
	await f.runtime.activate(f.context)
	await f.window.fetch("/api/v1/bir-forms?formType=2551Q")
	await new Promise(resolve => setImmediate(resolve))
	await f.runtime.refresh()
	assert.equal((await f.runtime.listSnapshots())[0].label, "BIR Forms")
	await f.runtime.activate(other)
	const snapshots = await f.runtime.listSnapshots()
	assert.equal(snapshots.length, 1)
	assert.equal(snapshots[0].label, "BIR 2551Q")
})

test("offline warm-up requests the manual journal scope without refreshing legacy general or all-source entries", async () => {
	const f = fixture(["/accounting/general-journal"])
	await f.runtime.activate(f.context)
	await f.runtime.refresh()
	assert.deepEqual(f.calls, [
		"/api/v1/offline/context",
		"/api/v1/general-ledger/journal-entries?journalScope=manual",
	])
	const snapshots = await f.runtime.listSnapshots()
	assert.equal(snapshots.length, 1)
	assert.equal(snapshots[0].url, "/api/v1/general-ledger/journal-entries?journalScope=manual")
	assert.equal(snapshots[0].label, "General Journal")
})

test("manual, legacy general and all-source journal snapshots retain distinct URLs and their proper workspace labels", async () => {
	const endpoint = "/api/v1/general-ledger/journal-entries"
	const f = fixture(["/accounting/general-journal", "/accounting/general-ledger"], path =>
		Response.json([
			{
				reference:
					new URL(path, "https://accounting.example.test").searchParams.get("journalScope") ??
					"all",
			},
		])
	)
	await f.runtime.activate(f.context)
	for (const path of [
		endpoint,
		`${endpoint}?journalScope=general`,
		`${endpoint}?journalScope=manual`,
	])
		await f.window.fetch(path)
	await new Promise(resolve => setImmediate(resolve))
	const snapshots = await f.runtime.listSnapshots()
	assert.equal(snapshots.length, 3)
	for (const [suffix, label, reference] of [
		["", "Ledger Journal Entries", "all"],
		["?journalScope=general", "General Journal", "general"],
		["?journalScope=manual", "General Journal", "manual"],
	]) {
		const snapshot = snapshots.find(row => row.url === endpoint + suffix)
		assert.ok(snapshot)
		assert.equal(snapshot.label, label)
		assert.equal(snapshot.data[0].reference, reference)
	}
})
