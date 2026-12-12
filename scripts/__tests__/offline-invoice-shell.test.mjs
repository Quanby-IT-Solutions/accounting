import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const identityModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "packages/contracts/src/product-identity.ts"), "utf8"),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module: identityModule, exports: identityModule.exports }
)
const source = ts.transpileModule(
	readFileSync(resolve(root, "apps/web/features/offline/lib/offline-shell.ts"), "utf8"),
	{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText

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
	querySelector(selector) {
		return this.descendants().find(child =>
			selector === "select"
				? child.tag === "select"
				: child.name === selector.match(/name="([^"]+)"/)?.[1]
		)
	}
	descendants() {
		return this.children.flatMap(child => [child, ...child.descendants()])
	}
	reportValidity() {
		return true
	}
	reset() {}
}

function fixture({
	path = "/offline",
	snapshots = [],
	allowedRoutes,
	runtime = true,
	now,
	branchId,
	online = false,
	mutations = [],
} = {}) {
	const nodes = new Map()
	const node = id => {
		if (!nodes.has(id)) nodes.set(id, new Node("div"))
		return nodes.get(id)
	}
	const enqueued = []
	const location = new URL(path, "https://invoice.example.test")
	const module = { exports: {} }
	vm.runInNewContext(source, {
		module,
		exports: module.exports,
		require(name) {
			if (name === "@repo/contracts/product-identity") return identityModule.exports
			assert.equal(name, "./offline-runtime")
			return { offlineRuntimeSource: () => "" }
		},
		window: {
			location,
			history: { replaceState() {} },
			qacctgOffline: runtime
				? {
						getState: async () => ({
							context: {
								companyId: "company-1",
								...(branchId === undefined ? {} : { branchId }),
								name: "Invoice company",
								allowedRoutes: allowedRoutes ?? ["/accounting/sales-invoice"],
							},
							online,
							ready: true,
							pending: 0,
							failed: 0,
						}),
						listSnapshots: async () => snapshots,
						listMutations: async () => mutations,
						onChange() {},
						async sync() {},
						enqueue: async input => {
							enqueued.push(input)
							return { ...input, offlineReference: "OFF-001" }
						},
					}
				: undefined,
		},
		navigator: { onLine: online },
		document: {
			getElementById: node,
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
		FormData: class {
			get(key) {
				return {
					customerId: "5",
					transactionDate: "2026-12-02",
					documentType: "sales_invoice",
					salesType: "credit",
				}[key]
			}
		},
		URL,
		Blob,
		...(now
			? {
					Date: class extends Date {
						constructor(...args) {
							super(...(args.length ? args : [now]))
						}
						static now() {
							return Date.parse(now)
						}
					},
				}
			: {}),
		setTimeout() {},
	})
	return { ...module.exports, node, enqueued }
}

test("saved invoice workspace accepts only supported return paths and defaults to invoices", async () => {
	for (const [returnTo, expected] of [
		[undefined, "/accounting/sales-invoice"],
		[
			"/accounting/sales-invoice?search=SI-4#details",
			"/accounting/sales-invoice?search=SI-4#details",
		],
		["/settings/branches", "/settings/branches"],
		["/account", "/account"],
		["/accounting/sales-invoice/scan/14", "/accounting/sales-invoice/scan/14"],
		["/accounting/sales-invoice/scan/14/anything", "/accounting/sales-invoice"],
		["/accounting/schedules", "/accounting/sales-invoice"],
		["/accounting/bir-forms/2550q", "/accounting/sales-invoice"],
		["/accounting/payments", "/accounting/sales-invoice"],
		["https://other.example.test/accounting/sales-invoice", "/accounting/sales-invoice"],
	]) {
		const path = returnTo ? `/offline?returnTo=${encodeURIComponent(returnTo)}` : "/offline"
		const f = fixture({ path, runtime: false })
		await f.offlineShellBrowser()
		assert.equal(f.node("back-to-app").href, expected, returnTo)
	}
})

test("old broad saved grants expose only invoice datasets and sales invoice draft choices", async () => {
	const urls = [
		"/api/v1/sales-invoice-official-receipt/invoices",
		"/api/v1/customers",
		"/api/v1/products-services",
		"/api/v1/einvoice/offline-reconciliation",
		"/api/setup/module-records?module=company-profile",
		"/api/setup/module-records?module=schedules",
		"/api/v1/accounting-records/schedules",
		"/api/v1/accounting-records/backup-disaster-recovery",
		"/api/v1/products-services/inventory-listing",
		"/api/v1/ap/supplier-invoices",
		"/api/v1/payments",
		"/api/v1/bir-forms",
		"/api/v1/general-ledger/journal-entries",
		"https://other.example.test/api/v1/customers",
	]
	const snapshots = urls.map(url => ({
		url,
		label: url,
		savedAt: "2026-12-02T00:00:00Z",
		data: [],
	}))
	const f = fixture({
		snapshots,
		allowedRoutes: [
			"/accounting/sales-invoice",
			"/accounting/schedules",
			"/accounting/backup-disaster-recovery",
		],
	})
	await f.offlineShellBrowser()
	assert.deepEqual(
		f.node("dataset").children.map(option => option.value),
		["", ...urls.slice(0, 5)]
	)
	assert.deepEqual(
		f.node("draft-kind").children.map(option => option.value),
		["", "sales-draft"]
	)
	assert.equal(snapshots.length, urls.length, "the shell must preserve stored copies")
})

test("removed planning grants alone do not enable draft creation", async () => {
	const f = fixture({
		allowedRoutes: ["/accounting/schedules", "/accounting/backup-disaster-recovery"],
	})
	await f.offlineShellBrowser()
	assert.equal(f.node("new-draft-section").hidden, true)
	assert.deepEqual(
		f.node("draft-kind").children.map(option => option.value),
		[""]
	)
})

test("sales invoice draft creation still uses saved customers and catalog items", async () => {
	const f = fixture({
		snapshots: [
			{ url: "/api/v1/customers", data: [{ id: 5, name: "Buyer", status: "Active" }] },
			{
				url: "/api/v1/products-services",
				data: { records: [{ id: 11, name: "Service", unitPrice: "100", status: "Active" }] },
			},
		].map(snapshot => ({ ...snapshot, label: snapshot.url, savedAt: "2026-12-02T00:00:00Z" })),
	})
	await f.offlineShellBrowser()
	const row = f.node("sale-lines").children[0]
	row.querySelector("select").value = "11"
	row.querySelector('[name="line-price"]').value = "100"
	f.node("draft-form").listeners.get("submit")({ preventDefault() {} })
	await new Promise(setImmediate)
	assert.equal(f.enqueued.length, 1)
	assert.equal(f.enqueued[0].kind, "sales-draft")
	assert.equal(f.enqueued[0].payload.customerId, 5)
	assert.equal(f.enqueued[0].payload.lineItems[0].productServiceId, 11)
	assert.ok(f.node("draft-notice").textContent.includes("OFF-001"))
})

test("offline markup offers invoice forms and contains no removed planning help", () => {
	const html = fixture().offlineShellHtml()
	assert.ok(html.includes('id="sales-draft-fields"'))
	assert.ok(
		html.includes('id="back-to-app" class="button primary" href="/accounting/sales-invoice"')
	)
	assert.doesNotMatch(
		html,
		/schedule-fields|backup-plan-fields|Accounting schedule|Backup plan|installOfflineTour/
	)
})

test("the saved workspace opens draft entry and the queue from touch navigation", async () => {
	const f = fixture()
	const html = f.offlineShellHtml()
	assert.match(html, /<a id="new-draft-link" [^>]*href="#new-draft-section"/)
	assert.match(html, /<a [^>]*href="#draft-queue"/)
	assert.match(html, /<section id="draft-queue"/)
	await f.offlineShellBrowser()
	assert.equal(f.node("new-draft-link").hidden, false)
	const unavailable = fixture({ allowedRoutes: ["/dashboard"] })
	await unavailable.offlineShellBrowser()
	assert.equal(unavailable.node("new-draft-link").hidden, true)
})

test("an acknowledged draft can be found in the live register for review while connected", async () => {
	const mutation = {
		id: "queued-draft",
		kind: "sales-draft",
		title: "Saved offline draft",
		createdAt: "2026-12-02T00:00:00Z",
		status: "synced",
		payload: {},
		result: { recordId: "51", referenceNo: "BR/A 000051" },
	}
	for (const online of [false, true]) {
		const f = fixture({ online, mutations: [mutation] })
		await f.offlineShellBrowser()
		const links = f
			.node("queue-content")
			.descendants()
			.filter(node => node.tag === "a")
		assert.deepEqual(
			links.map(node => node.href),
			online ? ["/accounting/sales-invoice?search=BR%2FA%20000051"] : []
		)
	}
})

for (const [now, expected] of [
	["2026-12-01T15:59:59.000Z", "2026-12-01"],
	["2026-12-01T16:00:00.000Z", "2026-12-02"],
]) {
	test(`offline electronic draft previews Philippine day ${expected} without an editable date`, async () => {
		const f = fixture({ now })
		await f.offlineShellBrowser()
		assert.equal(f.node("sale-date").value, expected)
		const html = f.offlineShellHtml()
		assert.match(html, /<input id="sale-date"[^>]*aria-describedby="sale-date-help"[^>]*readonly/)
		assert.match(html, /server sets the final invoice date on issuance after synchronization/)
		assert.match(html, /original device capture time remains in the draft queue/)
		assert.equal(f.enqueued.length, 0)
	})
}

test("offline shell keeps its captured issuing branch and refuses All branches capture", async () => {
	const snapshots = [
		{ url: "/api/v1/customers", data: [{ id: 5, name: "Buyer", status: "Active" }] },
		{
			url: "/api/v1/products-services",
			data: { records: [{ id: 11, name: "Service", unitPrice: "100", status: "Active" }] },
		},
	].map(row => ({ ...row, label: row.url, savedAt: "2026-12-02T00:00:00Z" }))
	for (const branchId of [2, null]) {
		const f = fixture({ snapshots, branchId })
		await f.offlineShellBrowser()
		const row = f.node("sale-lines").children[0]
		row.querySelector("select").value = "11"
		row.querySelector('[name="line-price"]').value = "100"
		f.node("draft-form").listeners.get("submit")({ preventDefault() {} })
		await new Promise(setImmediate)
		if (branchId) {
			assert.equal(f.enqueued.length, 1)
			assert.equal(f.enqueued[0].payload.branchId, 2)
		} else {
			assert.equal(f.enqueued.length, 0)
			assert.match(f.node("draft-notice").textContent, /Choose an issuing branch workspace/)
		}
	}
})
