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
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "@repo/contracts/product-identity")
					return load("packages/contracts/src/product-identity.ts")
				throw new Error(`Unexpected offline reference import: ${name}`)
			},
		}
	)
	return module.exports
}
const helper = load("packages/contracts/src/offline-invoice.ts")
const runtimePath = "apps/web/features/offline/lib/offline-runtime.ts"
const ids = ["e4f156d2-657c-4b01-80a9-b49a8d0a1320", "a4f156d2-657c-4b01-80a9-b49a8d0a1320"]
const capturedAt = "2026-11-28T07:30:45.123Z"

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

function fixture({ database = memoryIndexedDb(), uuids = [...ids], embedded = false } = {}) {
	const clock = { value: capturedAt }
	class DeviceDate extends Date {
		constructor(...args) {
			super(...(args.length ? args : [clock.value]))
		}
		static now() {
			return Date.parse(clock.value)
		}
	}
	const context = {
		userId: "offline-user",
		companyId: "offline-company",
		name: "Offline test company",
		allowedRoutes: ["/accounting/sales-invoice", "/accounting/schedules"],
		expiresAt: "2030-01-01T00:00:00.000Z",
	}
	const navigator = { onLine: false }
	const requests = []
	let respond = body =>
		Response.json({
			mutationId: body.mutationId,
			kind: body.kind,
			recordId: "42",
			referenceNo: "SI-000042",
			syncedAt: capturedAt,
			...(body.offlineReference
				? { offlineReference: body.offlineReference, offlineCreatedAt: body.createdAt }
				: {}),
		})
	const window = {
		indexedDB: database,
		addEventListener() {},
		async fetch(path, init) {
			if (path === "/api/v1/offline/context") return Response.json(context)
			assert.equal(path, "/api/v1/offline/sync")
			requests.push(init.body)
			return respond(JSON.parse(init.body))
		},
	}
	const globals = {
		window,
		indexedDB: database,
		navigator,
		location: new URL("https://offline.example.test/offline"),
		URL,
		Request,
		Response,
		Headers,
		AbortSignal,
		BroadcastChannel: undefined,
		Date: DeviceDate,
		crypto: { randomUUID: () => uuids.shift() },
		structuredClone,
		setInterval() {},
	}
	const runtimeModule = load(runtimePath, { "@repo/contracts/offline-invoice": helper }, globals)
	if (embedded) vm.runInNewContext(runtimeModule.offlineRuntimeSource(), globals)
	return {
		runtime: embedded ? window.qacctgOffline : runtimeModule.offlineRuntimeFactory(),
		context,
		navigator,
		requests,
		database,
		clock,
		respond: callback => {
			respond = callback
		},
	}
}
async function save(f, kind = "sales-draft") {
	await f.runtime.activate(f.context)
	return f.runtime.enqueue({
		kind,
		title: "Test draft",
		payload: { customerId: 1, testAmount: "112.00" },
	})
}

test("a new sales draft stores its original capture time and provisional reference before acknowledgement", async () => {
	const f = fixture()
	const saved = await save(f)
	assert.equal(saved.createdAt, capturedAt)
	assert.equal(saved.offlineReference, "OFF-20261128-153045123-E4F156D2657C4B0180A9B49A8D0A1320")
	assert.equal(
		f.database.stores.get("mutations").get(saved.id).offlineReference,
		saved.offlineReference
	)
	assert.equal(saved.status, "pending")
	assert.equal(saved.result, undefined)
	assert.equal(f.requests.length, 0)
	await assert.rejects(
		save(fixture({ database: f.database, uuids: [saved.id] })),
		/could not be stored/
	)
	assert.equal(
		f.database.stores.get("mutations").size,
		1,
		"a repeated UUID cannot overwrite its draft"
	)
})

test("the same offline draft is not queued twice", async () => {
	const f = fixture()
	await f.runtime.activate(f.context)
	const input = {
		kind: "schedule",
		title: "Monthly close",
		payload: { status: "Draft", name: "Close" },
	}
	const first = await f.runtime.enqueue({ ...input, dedupe: true })
	const second = await f.runtime.enqueue({ ...input, dedupe: true })
	assert.equal(second.id, first.id)
	assert.equal(f.database.stores.get("mutations").size, 1)
	assert.equal((await f.runtime.getState()).pending, 1)
})

test("reconnecting after the saved offline lease expires renews access before replaying the draft", async () => {
	const original = fixture()
	original.context.expiresAt = "2026-11-29T07:30:45.123Z"
	const saved = await save(original)
	const reopened = fixture({ database: original.database })
	reopened.clock.value = "2026-11-30T10:00:00.000Z"
	assert.equal((await reopened.runtime.getState()).context, null)
	assert.equal((await reopened.runtime.getState()).pending, 1)
	assert.equal((await reopened.runtime.listMutations()).length, 0)

	reopened.navigator.onLine = true
	await reopened.runtime.sync()
	assert.equal(reopened.requests.length, 1)
	const [confirmed] = await reopened.runtime.listMutations()
	assert.equal(confirmed.status, "synced")
	assert.equal(confirmed.id, saved.id)
	assert.equal(confirmed.result.offlineReference, saved.offlineReference)
	assert.equal(confirmed.result.offlineCreatedAt, saved.createdAt)
})

test("an expired offline queue stays private when a different signed-in workspace reconnects", async () => {
	const original = fixture()
	original.context.expiresAt = "2026-11-29T07:30:45.123Z"
	const saved = await save(original)
	const reopened = fixture({ database: original.database })
	reopened.context.companyId = "different-company"
	reopened.clock.value = "2026-11-30T10:00:00.000Z"
	reopened.navigator.onLine = true
	await reopened.runtime.sync()
	assert.equal(reopened.requests.length, 0)
	assert.equal((await reopened.runtime.listMutations()).length, 0)
	assert.equal(original.database.stores.get("mutations").get(saved.id).status, "pending")
})

test("reload and interrupted retry retain the exact reference, capture time and request envelope", async () => {
	const original = fixture()
	const saved = await save(original)
	const f = fixture({ database: original.database })
	f.clock.value = "2026-11-29T10:00:00.000Z"
	await f.runtime.activate(f.context)
	f.navigator.onLine = true
	f.respond(() => {
		throw new Error("response lost")
	})
	await f.runtime.sync()
	assert.equal((await f.runtime.listMutations())[0].status, "pending")
	f.respond(body =>
		Response.json({
			mutationId: body.mutationId,
			kind: body.kind,
			recordId: "42",
			referenceNo: "SI-000042",
			syncedAt: capturedAt,
			offlineReference: body.offlineReference,
			offlineCreatedAt: body.createdAt,
		})
	)
	await f.runtime.sync()
	assert.equal(f.requests[0], f.requests[1])
	assert.equal(JSON.parse(f.requests[1]).createdAt, capturedAt)
	const accepted = (await f.runtime.listMutations())[0]
	assert.equal(accepted.status, "synced")
	assert.equal(accepted.offlineReference, saved.offlineReference)
	assert.equal(accepted.result.referenceNo, "SI-000042")
	assert.equal(accepted.result.offlineCreatedAt, capturedAt)
})

test("a new draft stays pending until the server acknowledges the same provisional reference and timestamp", async () => {
	const f = fixture()
	const saved = await save(f)
	f.navigator.onLine = true
	for (const pair of [
		{},
		{ offlineReference: saved.offlineReference, offlineCreatedAt: "2026-11-28T00:00:00.000Z" },
	]) {
		f.respond(body =>
			Response.json({
				mutationId: body.mutationId,
				recordId: "42",
				referenceNo: "SI-000042",
				...pair,
			})
		)
		await f.runtime.sync()
		assert.equal((await f.runtime.listMutations())[0].status, "pending")
		assert.match((await f.runtime.getState()).error, /could not be confirmed/)
	}
	assert.equal(f.requests[0], f.requests[1])
})

test("legacy queued drafts retry without adding provenance to the existing request identity", async () => {
	const f = fixture()
	await f.runtime.activate(f.context)
	const legacy = {
		key: ids[0],
		id: ids[0],
		scope: "offline-user:offline-company",
		kind: "sales-draft",
		title: "Older draft",
		payload: { customerId: 1 },
		createdAt: capturedAt,
		status: "failed",
	}
	f.database.stores.get("mutations").set(legacy.id, legacy)
	f.navigator.onLine = true
	await f.runtime.sync()
	assert.equal(f.requests.length, 0, "automatic sync does not retry validation failures")
	await f.runtime.sync(true)
	assert.deepEqual(JSON.parse(f.requests[0]), {
		companyId: f.context.companyId,
		mutationId: legacy.id,
		kind: legacy.kind,
		payload: legacy.payload,
	})
	const result = (await f.runtime.listMutations())[0]
	assert.equal(result.status, "synced")
	assert.equal(result.offlineReference, undefined)
	assert.equal(result.createdAt, capturedAt)
})

for (const [label, altered] of [
	["empty server ID", { recordId: "" }],
	["nonpositive server ID", { recordId: "0" }],
	["unsafe server ID", { recordId: "9007199254740993" }],
	["empty official reference", { referenceNo: " " }],
	["wrong result kind", { kind: "schedule" }],
	["missing server timestamp", { syncedAt: undefined }],
	["invalid calendar timestamp", { syncedAt: "2026-02-30T00:00:00.000Z" }],
]) {
	test(`a ${label} ACK retains the durable sales draft for safe retry`, async () => {
		const f = fixture()
		const saved = await save(f)
		const original = JSON.stringify(saved.payload)
		f.navigator.onLine = true
		f.respond(body =>
			Response.json({
				mutationId: body.mutationId,
				kind: body.kind,
				recordId: "42",
				referenceNo: "SI-000042",
				syncedAt: capturedAt,
				offlineReference: body.offlineReference,
				offlineCreatedAt: body.createdAt,
				...altered,
			})
		)
		await f.runtime.sync(true)
		const retained = (await f.runtime.listMutations())[0]
		assert.equal(retained.status, "pending")
		assert.equal(retained.result, undefined)
		assert.equal(retained.id, saved.id)
		assert.equal(retained.offlineReference, saved.offlineReference)
		assert.equal(JSON.stringify(retained.payload), original)
		assert.match((await f.runtime.getState()).error, /could not be confirmed/)
	})
}

test("same-time sales drafts have distinct references and deterministic UUID order during sync", async () => {
	const f = fixture()
	const first = await save(f)
	const second = await save(f)
	assert.notEqual(first.offlineReference, second.offlineReference)
	assert.deepEqual(
		Array.from(await f.runtime.listMutations(), row => row.id),
		[ids[1], ids[0]]
	)
	f.navigator.onLine = true
	await f.runtime.sync()
	assert.deepEqual(
		f.requests.map(body => JSON.parse(body).mutationId),
		[ids[1], ids[0]]
	)
})

test("planning records retain the legacy envelope and the embedded offline shell needs no imported app chunks", async () => {
	const f = fixture({ embedded: true })
	const saved = await save(f, "schedule")
	assert.equal(saved.offlineReference, undefined)
	f.navigator.onLine = true
	await f.runtime.sync()
	assert.equal(JSON.parse(f.requests[0]).createdAt, undefined)
	assert.equal(JSON.parse(f.requests[0]).offlineReference, undefined)
	const sales = fixture({ embedded: true })
	assert.equal(
		(await save(sales)).offlineReference,
		helper.formatOfflineInvoiceReference(capturedAt, ids[0])
	)
})

test("the saved workspace displays both references and exports the unchanged local capture metadata", async () => {
	class Node {
		children = []
		listeners = new Map()
		value = ""
		constructor(tag, text = "") {
			this.tag = tag
			this.ownText = text
		}
		set textContent(value) {
			this.ownText = value
			this.children = []
		}
		get textContent() {
			return [this.ownText, ...this.children.map(child => child.textContent)].join(" ")
		}
		append(...children) {
			this.children.push(...children)
		}
		replaceChildren(...children) {
			this.children = children
		}
		setAttribute() {}
		addEventListener(name, callback) {
			this.listeners.set(name, callback)
		}
		click() {
			this.listeners.get("click")?.()
		}
		querySelector(selector) {
			const all = this.children.flatMap(child => [child, ...child.descendants()])
			return all.find(child =>
				selector === "select"
					? child.tag === "select"
					: child.name === selector.match(/name="([^"]+)"/)?.[1]
			)
		}
		descendants() {
			return this.children.flatMap(child => [child, ...child.descendants()])
		}
	}
	const nodes = new Map()
	const byId = id => {
		if (!nodes.has(id)) nodes.set(id, new Node("div"))
		return nodes.get(id)
	}
	const localReference = helper.formatOfflineInvoiceReference(capturedAt, ids[0])
	const pending = {
		id: ids[0],
		scope: "offline-user:offline-company",
		kind: "sales-draft",
		payload: { customerId: 1 },
		title: "Offline sale",
		createdAt: capturedAt,
		offlineReference: localReference,
		status: "pending",
	}
	const mutations = [
		pending,
		{
			...pending,
			id: ids[1],
			status: "synced",
			result: { recordId: "42", referenceNo: "SI-000042" },
		},
		{ ...pending, id: "older", offlineReference: undefined, title: "Older sale" },
	]
	let exported
	class DownloadUrl extends URL {
		static createObjectURL(blob) {
			exported = blob
			return "blob:offline-export"
		}
		static revokeObjectURL() {}
	}
	const { offlineShellBrowser } = load(
		"apps/web/features/offline/lib/offline-shell.ts",
		{
			"./offline-runtime": { offlineRuntimeSource: () => "" },
			"./offline-tour": {},
		},
		{
			window: {
				location: new URL("https://offline.example.test/offline"),
				qacctgOffline: {
					getState: async () => ({
						context: { name: "Test company", allowedRoutes: [] },
						online: false,
						pending: 2,
						failed: 0,
						ready: true,
					}),
					listSnapshots: async () => [],
					listMutations: async () => mutations,
					onChange() {},
				},
			},
			navigator: { onLine: false },
			document: {
				getElementById: byId,
				createElement: tag => new Node(tag),
				documentElement: { dataset: {} },
			},
			localStorage: { getItem: () => null },
			Option: class extends Node {
				constructor(text, value) {
					super("option", text)
					this.value = value
				}
			},
			URL: DownloadUrl,
			Blob,
			setTimeout() {},
		}
	)
	await offlineShellBrowser()
	const queue = byId("queue-content").textContent
	assert.ok(queue.includes(`Local reference (provisional): ${localReference}`))
	assert.ok(
		queue.includes("Captured on this device (PHT):") && queue.includes(`UTC: ${capturedAt}`)
	)
	assert.ok(queue.includes("Server invoice number: SI-000042"))
	assert.ok(queue.includes("Not recorded for this older draft"))
	byId("export-drafts").click()
	const backup = JSON.parse(await exported.text())
	assert.equal(backup.drafts.length, 2)
	assert.equal(backup.drafts[0].offlineReference, localReference)
	assert.equal(backup.drafts[0].createdAt, capturedAt)
	assert.equal(backup.drafts[1].offlineReference, undefined)
})
