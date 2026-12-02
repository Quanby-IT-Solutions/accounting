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
				throw new Error(`Unexpected import: ${name}`)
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

function fixture() {
	const helper = load("packages/contracts/src/offline-invoice.ts")
	const database = memoryIndexedDb()
	const context = {
		userId: "offline-user",
		companyId: "offline-company",
		name: "Offline test company",
		allowedRoutes: ["/accounting/sales-invoice", "/accounting/payments"],
		expiresAt: "2030-01-01T00:00:00.000Z",
	}
	const calls = []
	const localValues = new Map()
	const navigator = { onLine: false }
	const window = {
		indexedDB: database,
		addEventListener() {},
		async fetch(input, init) {
			if (!navigator.onLine) throw new TypeError("Failed to fetch")
			const url = String(input instanceof Request ? input.url : input)
			const body = typeof init?.body === "string" ? JSON.parse(init.body) : null
			calls.push({ url, body, key: init?.headers?.["Idempotency-Key"] ?? null })
			if (url.endsWith("/api/v1/offline/context")) return Response.json(context)
			if (url.includes("/payments"))
				return Response.json({ id: "pay-1", invoiceId: body?.invoiceId })
			if (url.includes("/post")) return Response.json({ id: "42", status: "posted" })
			if (body?.reject || body?.payload?.reject) {
				return new Response(JSON.stringify({ message: "Invoice is missing a customer." }), {
					status: 422,
					headers: { "Content-Type": "application/json" },
				})
			}
			if (url.endsWith("/einvoice/offline-serial-sync"))
				return Response.json({ id: "42", referenceNo: "SI-000042", invoiceNo: "000042" })
			return Response.json({ id: "42", referenceNo: "SI-000042" })
		},
	}
	const globals = {
		window,
		indexedDB: database,
		navigator,
		location: new URL(`${origin}/accounting/sales-invoice`),
		URL,
		Request,
		Response,
		Headers,
		AbortSignal,
		BroadcastChannel: undefined,
		crypto,
		localStorage: {
			getItem: key => localValues.get(key) ?? null,
			setItem: (key, value) => localValues.set(key, value),
		},
		structuredClone,
		setInterval() {},
	}
	const runtime = load(
		"apps/web/features/offline/lib/offline-runtime.ts",
		{ "@repo/contracts/offline-invoice": helper },
		globals
	).offlineRuntimeFactory()
	return { runtime, context, navigator, calls, window }
}

test("an offline invoice, post, and payment replay in order with server ids", async () => {
	const { runtime, context, navigator, calls, window } = fixture()
	await runtime.activate(context)
	const created = await window.fetch(`${origin}/api/v1/sales-invoices`, {
		method: "POST",
		body: JSON.stringify({ customerId: 1 }),
	})
	const invoice = await created.json()
	assert.equal(invoice.pendingSync, true)
	assert.equal(invoice.invoiceNo, "000001")
	assert.match(invoice.offlineReference, /^OFF-\d{8}-\d{9}-[0-9A-F]{32}$/)
	assert.match(invoice.id, /^tmp_/)
	const posted = await window.fetch(`${origin}/api/v1/sales-invoices/${invoice.id}/post`, {
		method: "POST",
		body: JSON.stringify({ id: invoice.id }),
	})
	assert.equal((await posted.json()).pendingSync, true)
	await window.fetch(`${origin}/api/v1/payments`, {
		method: "POST",
		body: JSON.stringify({ invoiceId: invoice.id, amount: "50.00" }),
	})
	const list = await window.fetch(`${origin}/api/v1/sales-invoices`)
	const rows = await list.json()
	assert.equal(rows[0].id, invoice.id)
	assert.equal(rows[0].pendingSync, true)
	assert.equal(list.headers.get("X-QAcctg-Offline-Data"), "1")
	assert.equal(calls.length, 0)
	navigator.onLine = true
	await runtime.sync()
	const sent = calls.filter(call => !call.url.endsWith("/api/v1/offline/context"))
	assert.deepEqual(
		sent.map(call => call.url),
		["/api/v1/einvoice/offline-serial-sync", "/api/v1/sales-invoices/42/post", "/api/v1/payments"]
	)
	assert.equal(sent[0].body.payload.customerId, 1)
	assert.equal(sent[0].body.provisionalNumber, 1)
	assert.equal(sent[0].body.offlineReference, invoice.offlineReference)
	assert.equal(sent[1].body.id, "42")
	assert.equal(sent[2].body.invoiceId, "42")
	assert.match(sent[0].key, /^[0-9a-f-]{36}$/i)
	const remaining = await runtime.listMutations()
	assert.equal(remaining.filter(row => row.status !== "synced").length, 0)
})

test("discard removes the invoice and the payment that still points at it", async () => {
	const { runtime, context, window } = fixture()
	await runtime.activate(context)
	const created = await (
		await window.fetch(`${origin}/api/v1/sales-invoices`, {
			method: "POST",
			body: JSON.stringify({ customerId: 1 }),
		})
	).json()
	await window.fetch(`${origin}/api/v1/payments`, {
		method: "POST",
		body: JSON.stringify({ invoiceId: created.id, amount: "50.00" }),
	})
	const [invoice] = await runtime.listMutations()
	await runtime.discard(invoice.id)
	assert.equal((await runtime.listMutations()).length, 0)
	const list = await window.fetch(`${origin}/api/v1/sales-invoices`)
	assert.deepEqual(await list.json(), [])
})

test("a rejected replay stays queued with the server reason", async () => {
	const { runtime, context, navigator, window } = fixture()
	await runtime.activate(context)
	await window.fetch(`${origin}/api/v1/sales-invoices`, {
		method: "POST",
		body: JSON.stringify({ customerId: 1, reject: true }),
	})
	navigator.onLine = true
	await runtime.sync()
	const [failed] = await runtime.listMutations()
	assert.equal(failed.status, "failed")
	assert.match(failed.error, /missing a customer/)
})
