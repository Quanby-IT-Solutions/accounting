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

function fixture({ serialAcknowledgment, failRequest } = {}) {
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
			calls.push({
				url,
				body,
				key: init?.headers?.["Idempotency-Key"] ?? null,
				signal: init?.signal,
			})
			if (failRequest?.(url)) throw new TypeError("Response lost after sending")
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
				return Response.json(
					serialAcknowledgment?.(body) ?? {
						id: 42,
						mutationId: body.idempotencyKey,
						recordId: "42",
						referenceNo: "BR-000042",
						invoiceNo: "BR-000042",
						finalNumber: "BR-000042",
						renumbered: false,
						offlineReference: body.offlineReference ?? null,
						offlineCreatedAt: body.createdAt,
					}
				)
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
	return { runtime, context, navigator, calls, window, database }
}

for (const [path, message] of [
	["/sales-invoice-official-receipt/invoices", /invoice creation outcome could not be confirmed/],
	["/payments", /request outcome could not be confirmed/],
]) {
	test(`a lost response from an attempted online ${path} write never creates a second offline operation`, async () => {
		const { runtime, context, navigator, calls, window } = fixture({
			failRequest: url => url.includes(path),
		})
		await runtime.activate(context)
		navigator.onLine = true
		await assert.rejects(
			window.fetch(`${origin}/api/v1${path}`, {
				method: "POST",
				body: JSON.stringify({ companyId: context.companyId, amount: "100.00" }),
			}),
			message
		)
		assert.equal((await runtime.listMutations()).length, 0)
		await runtime.sync(true)
		assert.equal(calls.filter(call => call.url.includes(path)).length, 1)
		assert.equal(
			calls.some(call => call.url.includes("offline-serial-sync")),
			false
		)
	})
}

for (const endpoint of ["send", "send-receipt"]) {
	test(`offline ${endpoint} email is rejected without queueing or reconnect replay`, async () => {
		const { runtime, context, navigator, calls, window } = fixture()
		await runtime.activate(context)
		const url = `${origin}/api/v1/einvoice/${endpoint}/?source=invoice`
		await assert.rejects(
			window.fetch(url, { method: "POST", body: JSON.stringify({ id: 42 }) }),
			/Direct email requests are not queued offline/
		)
		await assert.rejects(
			runtime.enqueueRequest({ method: "POST", url, body: { id: 42 }, title: "Email" }),
			/Direct email requests are not queued offline/
		)
		assert.equal((await runtime.listMutations()).length, 0)
		navigator.onLine = true
		await runtime.sync(true)
		assert.equal(calls.filter(call => !call.url.endsWith("/offline/context")).length, 0)
	})

	test(`a lost online ${endpoint} response never becomes an automatically replayed email`, async () => {
		const { runtime, context, navigator, calls, window } = fixture({
			failRequest: url => url.includes(`/einvoice/${endpoint}`),
		})
		await runtime.activate(context)
		navigator.onLine = true
		await assert.rejects(
			window.fetch(`${origin}/api/v1/einvoice/${endpoint}?source=invoice`, {
				method: "POST",
				body: JSON.stringify({ id: 42 }),
			}),
			/Response lost after sending/
		)
		assert.equal((await runtime.listMutations()).length, 0)
		await runtime.sync(true)
		assert.equal(calls.filter(call => call.url.includes(`/einvoice/${endpoint}`)).length, 1)
	})

	test(`old queued ${endpoint} email is retained for review without any replay, including retry failed`, async () => {
		const { runtime, context, navigator, calls, database } = fixture()
		await runtime.activate(context)
		const mutation = await runtime.enqueueRequest({
			method: "POST",
			url: "/api/v1/payments",
			body: { id: 42 },
			title: "Previously queued email",
		})
		const saved = database.stores.get("mutations").get(mutation.id)
		saved.payload.url = `${origin}/api/v1/einvoice/${endpoint}?source=old-app`
		saved.payload.body = { id: 42, invoiceNo: "Old literal", nested: { preserve: true } }
		// Older runtimes could misclassify an email endpoint as an invoice creation.
		saved.provisionalNumber = 12
		const originalPayload = JSON.stringify(saved.payload)
		const originalCreatedAt = saved.createdAt
		database.stores.get("mutations").set(saved.key, saved)
		navigator.onLine = true
		await runtime.sync()
		await runtime.sync(true)
		const [retained] = await runtime.listMutations()
		assert.equal(retained.status, "failed")
		assert.match(retained.error, /Email delivery must be retried online.*Review delivery history/)
		assert.equal(JSON.stringify(retained.payload), originalPayload)
		assert.equal(retained.createdAt, originalCreatedAt)
		assert.equal(retained.provisionalNumber, 12)
		assert.equal(calls.filter(call => !call.url.endsWith("/offline/context")).length, 0)
		assert.equal(
			[...database.stores.get("meta").keys()].some(key => key.startsWith("ids:")),
			false
		)
	})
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
	assert.match(invoice.offlineReference, /^OFF-\d{8}-\d{9}-[0-9A-F]{32}$/)
	assert.equal(invoice.invoiceNo, invoice.offlineReference)
	assert.equal(invoice.primaryDocumentNo, invoice.offlineReference)
	assert.equal(invoice.record.invoiceNo, invoice.offlineReference)
	assert.equal(invoice.status, "draft")
	assert.equal(invoice.postingStatus, "not_posted")
	assert.match(invoice.id, /^tmp_/)
	const originalPayload = JSON.stringify((await runtime.listMutations())[0].payload)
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
	assert.equal(rows[0].invoiceNo, invoice.offlineReference)
	assert.equal(rows[0].status, "draft")
	assert.equal(rows[0].postingStatus, "not_posted")
	assert.equal(JSON.stringify((await runtime.listMutations())[0].payload), originalPayload)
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
	assert.equal(remaining[0].result.referenceNo, "BR-000042")
	assert.equal(JSON.stringify(remaining[0].payload), originalPayload)
})

test("invoice replay has a timeout and retains its original operation after an interrupted request", async () => {
	let interrupted = true
	const { runtime, context, navigator, calls } = fixture({
		failRequest: url => interrupted && url.endsWith("/offline-serial-sync"),
	})
	await runtime.activate(context)
	const saved = await runtime.enqueueRequest({
		method: "POST",
		url: "/api/v1/sales-invoice-official-receipt/invoices",
		body: { customerId: 1 },
		title: "Invoice draft",
	})
	navigator.onLine = true
	await runtime.sync()
	assert.equal((await runtime.listMutations())[0].status, "pending")
	assert.equal((await runtime.getState()).syncing, false)
	const replays = calls.filter(call => call.url.endsWith("/offline-serial-sync"))
	assert.equal(replays.length, 1)
	assert.ok(replays[0].signal instanceof AbortSignal)

	interrupted = false
	await runtime.sync()
	const retry = calls.filter(call => call.url.endsWith("/offline-serial-sync")).at(-1)
	assert.deepEqual(retry.body, replays[0].body)
	assert.equal(retry.key, saved.id)
	assert.equal((await runtime.listMutations())[0].status, "synced")
})

test("older queued numeric references display as drafts without rewriting their replay payload", async () => {
	const { runtime, context, navigator, calls, window, database } = fixture()
	await runtime.activate(context)
	await window.fetch(`${origin}/api/v1/sales-invoices`, {
		method: "POST",
		body: JSON.stringify({ customerId: 1 }),
	})
	const [stored] = database.stores.get("mutations").values()
	delete stored.offlineReference
	stored.payload.body = {
		customerId: 1,
		invoiceNo: "000017",
		referenceNo: "000017",
		status: "posted",
		postingStatus: "posted",
	}
	const originalPayload = JSON.stringify(stored.payload)
	const originalNumber = stored.provisionalNumber
	const [invoice] = await (await window.fetch(`${origin}/api/v1/sales-invoices`)).json()
	assert.equal(invoice.invoiceNo, "Offline draft")
	assert.equal(invoice.primaryDocumentNo, "Offline draft")
	assert.equal(invoice.status, "draft")
	assert.equal(invoice.postingStatus, "not_posted")
	assert.equal(invoice.offlineReference, null)
	assert.equal(JSON.stringify((await runtime.listMutations())[0].payload), originalPayload)

	navigator.onLine = true
	await runtime.sync()
	const sent = calls.find(call => call.url.endsWith("/einvoice/offline-serial-sync"))
	assert.equal(sent.body.provisionalNumber, originalNumber)
	assert.deepEqual(sent.body.payload, stored.payload.body)
	assert.equal(Object.hasOwn(sent.body, "offlineReference"), false)
	assert.equal(JSON.stringify((await runtime.listMutations())[0].payload), originalPayload)
})

for (const [name, change] of [
	["missing identity", { mutationId: undefined }],
	["wrong mutation", { mutationId: "another-mutation" }],
	["mismatched record", { recordId: "43" }],
	["nonpositive record", { id: 0, recordId: "0" }],
	["missing official number", { invoiceNo: "", finalNumber: "", referenceNo: "" }],
	["different final number", { finalNumber: "BR-000043" }],
	["different reference", { referenceNo: "BR-000043" }],
	["renumbered invoice", { renumbered: true }],
	["different capture reference", { offlineReference: "another-reference" }],
	["different capture time", { offlineCreatedAt: "2026-01-01T00:00:00.000Z" }],
]) {
	test(`a ${name} acknowledgment keeps the draft queued and blocks dependent posting`, async () => {
		const { runtime, context, navigator, calls, window, database } = fixture({
			serialAcknowledgment: body => ({
				id: 42,
				mutationId: body.idempotencyKey,
				recordId: "42",
				invoiceNo: "BR-000042",
				finalNumber: "BR-000042",
				referenceNo: "BR-000042",
				renumbered: false,
				offlineReference: body.offlineReference,
				offlineCreatedAt: body.createdAt,
				...change,
			}),
		})
		await runtime.activate(context)
		const invoice = await (
			await window.fetch(`${origin}/api/v1/sales-invoices`, {
				method: "POST",
				body: JSON.stringify({ customerId: 1 }),
			})
		).json()
		await window.fetch(`${origin}/api/v1/sales-invoices/${invoice.id}/post`, {
			method: "POST",
			body: JSON.stringify({ id: invoice.id }),
		})
		const originalPayload = JSON.stringify((await runtime.listMutations())[0].payload)
		navigator.onLine = true
		await runtime.sync()
		const sent = calls.filter(call => !call.url.endsWith("/api/v1/offline/context"))
		assert.deepEqual(
			sent.map(call => call.url),
			["/api/v1/einvoice/offline-serial-sync"]
		)
		const [draft, post] = await runtime.listMutations()
		assert.equal(draft.status, "pending")
		assert.match(draft.error, /did not confirm.*identity and official number/)
		assert.equal(draft.result, undefined)
		assert.equal(post.status, "pending")
		assert.equal(JSON.stringify(draft.payload), originalPayload)
		assert.equal(
			[...database.stores.get("meta").keys()].some(key => key.startsWith("ids:")),
			false
		)
	})
}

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

for (const path of [
	"/invoice-credits",
	"/invoice-credits/17/post",
	"/invoice-credits/refunds",
	"/invoice-credits/refunds/18/approve",
]) {
	test(`credit action ${path} stays online and never queues`, async () => {
		const { runtime, context, navigator, calls, window } = fixture({
			failRequest: url => url.includes("/invoice-credits"),
		})
		await runtime.activate(context)
		const url = `${origin}/api/v1${path}`
		await assert.rejects(
			window.fetch(url, { method: "POST", body: JSON.stringify({ id: 17 }) }),
			/not queued offline/
		)
		await assert.rejects(
			runtime.enqueueRequest({ method: "POST", url, body: { id: 17 }, title: "Credit" }),
			/not queued offline/
		)
		assert.equal((await runtime.listMutations()).length, 0)
		navigator.onLine = true
		await assert.rejects(
			window.fetch(url, { method: "POST", body: JSON.stringify({ id: 17 }) }),
			/response was lost|outcome|Review|Verify|Refresh|already|before retrying/i
		)
		assert.equal((await runtime.listMutations()).length, 0)
		await runtime.sync(true)
		assert.equal(calls.filter(call => call.url.includes(path)).length, 1)
	})
}

for (const [path, body] of [
	[
		"/einvoice/downtime-paper-invoices",
		{ bookletSerial: "P-1", issuedDate: "2025-01-02", exempt: "100.00" },
	],
	["/einvoice/offline-blocks", { deviceId: "device", size: 10 }],
	["/sales-invoice-official-receipt/invoices", { manualSerial: "P-1", amount: "100.00" }],
	["/sales-invoice-official-receipt/invoices", { reservedOfficialNumber: 123, amount: "100.00" }],
]) {
	test(`paper/recovery intent ${path} is never queued or replayed`, async () => {
		const { runtime, context, navigator, window, database, calls } = fixture()
		await runtime.activate(context)
		await assert.rejects(
			window.fetch(`${origin}/api/v1${path}`, { method: "POST", body: JSON.stringify(body) }),
			/not queued|not queued or replayed/
		)
		await assert.rejects(
			runtime.enqueueRequest({ method: "POST", url: `/api/v1${path}`, body, title: "Paper" }),
			/not queued|not queued or replayed/
		)
		assert.equal((await runtime.listMutations()).length, 0)
		const mutation = await runtime.enqueueRequest({
			method: "POST",
			url: "/api/v1/payments",
			body: { id: 42 },
			title: "Legacy retained paper intent",
		})
		const saved = database.stores.get("mutations").get(mutation.id)
		saved.payload.url = `/api/v1${path}`
		saved.payload.body = structuredClone(body)
		const original = JSON.stringify(saved.payload)
		navigator.onLine = true
		await runtime.sync(true)
		await runtime.sync(true)
		const retained = database.stores.get("mutations").get(mutation.id)
		assert.equal(retained.status, "failed")
		assert.equal(JSON.stringify(retained.payload), original)
		assert.equal(
			calls.some(call => call.url.includes(path)),
			false
		)
	})
}
test("paper serials cannot enter the dedicated offline sales-draft queue", async () => {
	const { runtime, context } = fixture()
	await runtime.activate(context)
	await assert.rejects(
		runtime.enqueue({ kind: "sales-draft", title: "Paper", payload: { manualSerial: "P-1" } }),
		/remain gated/
	)
	assert.equal((await runtime.listMutations()).length, 0)
})

test("a lost online paper-register response never becomes an electronic invoice replay", async () => {
	const { runtime, context, navigator, window, calls } = fixture({
		failRequest: url => url.includes("/einvoice/downtime-paper-invoices"),
	})
	await runtime.activate(context)
	navigator.onLine = true
	await assert.rejects(
		window.fetch(`${origin}/api/v1/einvoice/downtime-paper-invoices`, {
			method: "POST",
			body: JSON.stringify({ bookletSerial: "P-1", issuedDate: "2025-01-02", exempt: "100.00" }),
		}),
		/outcome could not be confirmed/
	)
	assert.equal((await runtime.listMutations()).length, 0)
	await runtime.sync(true)
	assert.equal(
		calls.filter(call => call.url.includes("/einvoice/downtime-paper-invoices")).length,
		1
	)
	assert.equal(
		calls.some(call => call.url.includes("offline-serial-sync")),
		false
	)
})

for (const path of [
	"/api/v1/invoice-credits",
	"/api/v1/invoice-credits/?invoiceId=42",
	"/api/v1/invoice-credits/17",
	"/api/v1/invoice-credits/refunds?invoiceId=42",
]) {
	test(`credit history ${path} stays live instead of substituting saved data or an empty list`, async () => {
		let fail = false
		const { runtime, context, navigator, window, database } = fixture({
			failRequest: url => fail && url.includes("/invoice-credits"),
		})
		await runtime.activate(context)
		const url = `${origin}${path}`
		await assert.rejects(window.fetch(url), /Failed to fetch/)
		navigator.onLine = true
		await window.fetch(url)
		await new Promise(resolve => setImmediate(resolve))
		assert.equal(
			[...database.stores.get("snapshots").values()].some(row => row.url === path),
			false
		)
		database.stores.get("snapshots").set(path, {
			key: path,
			scope: `${context.userId}:${context.companyId}`,
			url: path,
			data: [{ id: 17, status: "pending", returnAmount: "100.00" }],
			savedAt: "2026-11-30T00:00:00.000Z",
			label: "Old credit history",
		})
		fail = true
		await assert.rejects(window.fetch(url), /Response lost/)
		navigator.onLine = false
		await assert.rejects(window.fetch(url), /Failed to fetch/)
		assert.equal(
			(await runtime.listSnapshots()).some(row => row.url === path),
			false
		)
		assert.equal((await runtime.listMutations()).length, 0)
	})
}

for (const path of [
	"/api/v1/einvoice/offline-reconciliation",
	"/api/v1/bir-eis/reconciliation?limit=25",
	"/api/v1/einvoice/offline-reconciliation/?scope=current",
	"/api/v1/einvoice/offline-sync-notices/17/pdf",
]) {
	test(`reconciliation evidence ${path} never substitutes an old success or empty offline list`, async () => {
		let fail = false
		const { runtime, context, navigator, window, database } = fixture({
			failRequest: url =>
				fail && (url.includes("/einvoice/offline-") || url.includes("/bir-eis/reconciliation")),
		})
		await runtime.activate(context)
		const url = `${origin}${path}`
		await assert.rejects(window.fetch(url), /Failed to fetch/)
		navigator.onLine = true
		await window.fetch(url)
		await new Promise(resolve => setImmediate(resolve))
		assert.equal(
			[...database.stores.get("snapshots").values()].some(row => row.url === path),
			false
		)
		database.stores.get("snapshots").set(path, {
			key: path,
			scope: `${context.userId}:${context.companyId}`,
			url: path,
			data: { invoices: [{ id: 17, invoiceNo: "OLD-001" }], notices: [] },
			savedAt: "2026-11-30T00:00:00.000Z",
			label: "Old reconciliation",
		})
		fail = true
		await assert.rejects(window.fetch(url), /Response lost/)
		navigator.onLine = false
		await assert.rejects(window.fetch(url), /Failed to fetch/)
		assert.equal(
			(await runtime.listSnapshots()).some(row => row.url === path),
			false
		)
		assert.equal((await runtime.listMutations()).length, 0)
	})
}

for (const path of [
	"/api/v1/einvoice/branches",
	"/api/v1/einvoice/branches/?scope=current",
	"/api/v1/einvoice/branches/42",
]) {
	test(`dashboard branch directory ${path} requires a live read despite an old snapshot`, async () => {
		let fail = false
		const { runtime, context, navigator, window, database } = fixture({
			failRequest: url => fail && url.includes("/einvoice/branches"),
		})
		await runtime.activate(context)
		navigator.onLine = true
		const url = `${origin}${path}`
		await window.fetch(url)
		await new Promise(resolve => setImmediate(resolve))
		assert.equal(
			[...database.stores.get("snapshots").values()].some(row => row.url === path),
			false
		)
		database.stores.get("snapshots").set(path, {
			key: path,
			scope: `${context.userId}:${context.companyId}`,
			url: path,
			data: [{ id: 42, name: "Old branch label" }],
			savedAt: "2026-11-30T00:00:00.000Z",
			label: "Old branch directory",
		})
		fail = true
		await assert.rejects(window.fetch(url), /Response lost/)
		navigator.onLine = false
		await assert.rejects(window.fetch(url), /Failed to fetch/)
		assert.equal(
			(await runtime.listSnapshots()).some(row => row.url === path),
			false
		)
	})
}

test("prepared invoice branches retain saved-data fallback after a failed online read", async () => {
	const { runtime, context, navigator, window, database } = fixture({
		failRequest: url => url.endsWith("/api/v1/branches"),
	})
	await runtime.activate(context)
	const path = "/api/v1/branches",
		branches = [{ id: 21, name: "Prepared invoice branch" }]
	database.stores.get("snapshots").set(path, {
		key: path,
		scope: `${context.userId}:${context.companyId}`,
		url: path,
		data: branches,
		savedAt: "2026-11-30T00:00:00.000Z",
		label: "Branches",
	})
	for (const online of [true, false]) {
		navigator.onLine = online
		const response = await window.fetch(`${origin}${path}`)
		assert.equal(response.status, 200)
		assert.equal(response.headers.get("X-QAcctg-Offline-Data"), "1")
		assert.deepEqual(await response.json(), branches)
	}
	assert.equal((await runtime.listMutations()).length, 0)
})

for (const path of ["/invoice-reports", "/invoice-reports/csv"]) {
	test(`invoice report ${path} is never snapshotted or substituted after a read failure`, async () => {
		let fail = false
		const { runtime, context, navigator, window, database } = fixture({
			failRequest: url => fail && url.includes(path),
		})
		await runtime.activate(context)
		navigator.onLine = true
		const url = `${origin}/api/v1${path}?from=2026-11-01&to=2026-11-30`
		await window.fetch(url)
		await new Promise(resolve => setImmediate(resolve))
		assert.equal(
			[...database.stores.get("snapshots").values()].some(row => row.url?.includes(path)),
			false
		)
		// Old runtimes may have retained a successful report; it is not a live result.
		database.stores.get("snapshots").set(`old-${path}`, {
			key: `old-${path}`,
			scope: `${context.userId}:${context.companyId}`,
			url: `/api/v1${path}?from=2026-11-01&to=2026-11-30`,
			data: { netInvoiced: "999.00" },
			savedAt: "2026-11-30T00:00:00.000Z",
			label: "Old report",
			route: "/accounting/sales-invoice",
		})
		fail = true
		await assert.rejects(window.fetch(url), /Response lost/)
		navigator.onLine = false
		await assert.rejects(window.fetch(url), /Failed to fetch/)
		assert.equal(
			(await runtime.listSnapshots()).some(row => row.url?.includes(path)),
			false
		)
	})
}

test("authenticated paper copies require a live read and never fall back to a fake PDF or []", async () => {
	let fail = false
	const { runtime, context, navigator, window, database } = fixture({
		failRequest: url => fail && url.includes("/downtime-paper-invoices/42/copy"),
	})
	await runtime.activate(context)
	navigator.onLine = true
	const path = "/api/v1/einvoice/downtime-paper-invoices/42/copy",
		url = `${origin}${path}`
	await window.fetch(url)
	await new Promise(resolve => setImmediate(resolve))
	assert.equal(
		[...database.stores.get("snapshots").values()].some(row => row.url === path),
		false
	)
	database.stores.get("snapshots").set("old-paper-copy", {
		key: "old-paper-copy",
		scope: `${context.userId}:${context.companyId}`,
		url: path,
		data: { private: "old-copy" },
		savedAt: "2026-11-30T00:00:00Z",
		route: "/accounting/sales-invoice",
	})
	fail = true
	await assert.rejects(window.fetch(url), /Response lost/)
	navigator.onLine = false
	await assert.rejects(window.fetch(url), /Failed to fetch/)
	await assert.rejects(
		runtime.enqueueRequest({ method: "POST", url: path, body: { id: 42 }, title: "Copy" }),
		/not queued or replayed/
	)
	assert.equal((await runtime.listMutations()).length, 0)
})

test("archive, invoice JSON, and operational report filings require live reads", async () => {
	let failedUrl = null
	const { runtime, context, navigator, window, database } = fixture({
		failRequest: url => url === failedUrl,
	})
	await runtime.activate(context)
	navigator.onLine = true
	for (const path of [
		"/api/v1/accounting/documents?invoiceId=42",
		"/api/v1/accounting/documents/5c348a32-b639-4e50-897a-ec515185dcf4/content",
		"/api/v1/invoice-json/42",
		"/api/v1/invoice-json/42/sales-data",
		"/api/v1/invoice-json/42/eis-preview",
		"/api/v1/invoice-json/42/eis-preview/files",
		"/api/v1/invoice-json/schemas/sales-data-v1",
		"/api/v1/operations-report/filings?companyId=company-a",
		"/api/v1/operations-report/filings/5c348a32-b639-4e50-897a-ec515185dcf4/package",
		"/api/v1/bir-monitoring/operational-filings?companyId=company-a&year=2026&page=1",
		"/api/v1/bir-monitoring/operational-filing?companyId=company-a&id=5c348a32-b639-4e50-897a-ec515185dcf4",
	]) {
		const url = `${origin}${path}`
		await window.fetch(url)
		await new Promise(resolve => setImmediate(resolve))
		assert.equal(
			[...database.stores.get("snapshots").values()].some(row => row.url === path),
			false
		)
		database.stores.get("snapshots").set(path, {
			key: path,
			scope: `${context.userId}:${context.companyId}`,
			url: path,
			data: { documents: [{ id: "old-foreign" }] },
			savedAt: "2026-11-30T00:00:00Z",
			route: "/accounting/sales-invoice",
		})
		failedUrl = url
		await assert.rejects(window.fetch(url), /Response lost/)
		navigator.onLine = false
		await assert.rejects(window.fetch(url), /Failed to fetch/)
		assert.equal(
			(await runtime.listSnapshots()).some(row => row.url === path),
			false
		)
		navigator.onLine = true
		failedUrl = null
	}
})

test("preparing, sharing and acknowledging operational report packages require a live connection", async () => {
	const { runtime, context, navigator, window, database, calls } = fixture()
	await runtime.activate(context)
	const paths = [
		"/api/v1/operations-report/filings",
		"/api/v1/operations-report/filings/5c348a32-b639-4e50-897a-ec515185dcf4/receipt",
		"/api/v1/operations-report/filings/5c348a32-b639-4e50-897a-ec515185dcf4/publish",
		"/api/v1/bir-monitoring/operational-filing-acknowledgment",
	]
	for (const path of paths) {
		await assert.rejects(
			window.fetch(`${origin}${path}`, { method: "POST", body: "{}" }),
			/Operational report filings require a live connection/
		)
		await assert.rejects(
			runtime.enqueueRequest({ method: "POST", url: path, body: {}, title: "Filing" }),
			/not queued or replayed/
		)
	}
	assert.equal((await runtime.listMutations()).length, 0)
	const mutation = await runtime.enqueueRequest({
		method: "POST",
		url: "/api/v1/payments",
		body: { id: 42 },
		title: "Old request",
	})
	database.stores.get("mutations").get(mutation.id).payload.url = paths.at(-1)
	navigator.onLine = true
	await runtime.sync(true)
	assert.equal(database.stores.get("mutations").get(mutation.id).status, "failed")
	assert.equal(
		calls.some(call => paths.includes(new URL(call.url, origin).pathname)),
		false
	)
})

test("archive retries cannot queue or replay an old request", async () => {
	const { runtime, context, navigator, window, database, calls } = fixture()
	await runtime.activate(context)
	const path = "/api/v1/accounting/documents/5c348a32-b639-4e50-897a-ec515185dcf4/retry"
	await assert.rejects(
		window.fetch(`${origin}${path}`, { method: "POST" }),
		/Archive requests are not queued or replayed/
	)
	await assert.rejects(
		runtime.enqueueRequest({ method: "POST", url: path, body: {}, title: "Archive retry" }),
		/not queued or replayed/
	)
	const mutation = await runtime.enqueueRequest({
		method: "POST",
		url: "/api/v1/payments",
		body: { id: 42 },
		title: "Old retry",
	})
	const stored = database.stores.get("mutations").get(mutation.id)
	stored.payload.url = path
	const original = JSON.stringify(stored.payload)
	navigator.onLine = true
	await runtime.sync(true)
	await runtime.sync(true)
	const held = database.stores.get("mutations").get(mutation.id)
	assert.equal(held.status, "failed")
	assert.equal(JSON.stringify(held.payload), original)
	assert.equal(
		calls.some(call => call.url.includes("/accounting/documents")),
		false
	)
})

test("branch workspace changes isolate saved snapshots and query caches while keeping queued wire data", async () => {
	const f = fixture()
	f.context.branchId = 1
	await f.runtime.activate(f.context)
	const firstScope = `${f.context.userId}:${f.context.companyId}:branch:1`
	f.database.stores.get("snapshots").set(`${firstScope}:/api/v1/customers`, {
		key: `${firstScope}:/api/v1/customers`,
		scope: firstScope,
		url: "/api/v1/customers",
		label: "Customers",
		data: [{ id: 1, name: "Branch one buyer" }],
		savedAt: new Date().toISOString(),
	})
	await f.runtime.writeQueryCache(`query:${firstScope}`, { branch: 1 })
	const draft = await f.runtime.enqueue({
		kind: "sales-draft",
		title: "Branch one original",
		payload: { branchId: 1, customerId: 1, transactionDate: "2026-12-03", lineItems: [] },
	})
	const original = JSON.stringify(f.database.stores.get("mutations").get(draft.id))
	assert.equal((await f.runtime.listSnapshots()).length, 1)
	await f.runtime.activate({ ...f.context, branchId: 2 })
	assert.equal((await f.runtime.listSnapshots()).length, 0)
	assert.equal((await f.runtime.listMutations()).length, 0)
	assert.equal(await f.runtime.readQueryCache(`query:${firstScope}`), null)
	await assert.rejects(
		f.runtime.enqueue({ kind: "sales-draft", title: "Wrong branch", payload: { branchId: 1 } }),
		/active branch workspace/
	)
	await f.runtime.activate({ ...f.context, branchId: 1 })
	assert.equal((await f.runtime.listMutations())[0].id, draft.id)
	assert.equal(JSON.stringify(f.database.stores.get("mutations").get(draft.id)), original)
	assert.equal((await f.runtime.readQueryCache(`query:${firstScope}`)).branch, 1)
})

test("All branches cannot silently create an offline invoice without a concrete original branch", async () => {
	const f = fixture()
	f.context.branchId = null
	await f.runtime.activate(f.context)
	await assert.rejects(
		f.runtime.enqueue({ kind: "sales-draft", title: "Unassigned", payload: { customerId: 1 } }),
		/concrete issuing branch/
	)
	assert.equal((await f.runtime.listMutations()).length, 0)
	const draft = await f.runtime.enqueue({
		kind: "sales-draft",
		title: "Explicit branch",
		payload: { branchId: 2, customerId: 1 },
	})
	assert.equal(draft.payload.branchId, 2)
})
