import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const compiled = ts.transpileModule(
	readFileSync(
		resolve(root, "apps/web/features/transaction-documents/components/stored-document-viewer.tsx"),
		"utf8"
	),
	{
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}
).outputText
const ids = [
	"11111111-1111-4111-8111-111111111111",
	"22222222-2222-4222-8222-222222222222",
	"33333333-3333-4333-8333-333333333333",
]
const saved = (id = ids[0], overrides = {}) => ({
	id,
	kind: "payment-receipt",
	event: "payment_recorded",
	status: "ready",
	documentNumber: "RCPT-001",
	createdAt: "2026-11-03T00:00:00Z",
	...overrides,
})
const json = documents => ({ ok: true, json: async () => ({ documents }) })
const pdf = id => ({
	ok: true,
	headers: new Headers({ "content-type": "application/pdf" }),
	blob: async () => ({ documentId: id }),
})
const deferred = () => {
	let resolve, reject
	const promise = new Promise((yes, no) => {
		resolve = yes
		reject = no
	})
	return { promise, resolve, reject }
}
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value == null || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}
async function settle() {
	for (let i = 0; i < 12; i++) await Promise.resolve()
}

async function mount({
	props = { paymentId: 7 },
	documents = [saved()],
	request,
	online = true,
} = {}) {
	let input = { ...props },
		cursor = 0,
		effectCursor = 0,
		dirty = false,
		tree,
		mounted = true
	const states = [],
		deps = [],
		cleanups = [],
		effects = [],
		requests = [],
		blobs = [],
		revoked = [],
		downloads = []
	const timers = new Map()
	let timerId = 0,
		updatesAfterUnmount = 0
	const react = {
		useState(initial) {
			const index = cursor++
			if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial
			return [
				states[index],
				update => {
					if (!mounted) {
						updatesAfterUnmount++
						return
					}
					states[index] = typeof update === "function" ? update(states[index]) : update
					dirty = true
				},
			]
		},
		useRef(initial) {
			const index = cursor++
			if (!(index in states)) states[index] = { current: initial }
			return states[index]
		},
		useEffect(callback, next) {
			const index = effectCursor++
			if (!deps[index] || next.some((item, i) => !Object.is(item, deps[index][i]))) {
				deps[index] = next
				effects.push(() => {
					cleanups[index]?.()
					cleanups[index] = callback()
				})
			}
		},
	}
	const module = { exports: {} }
	const jsx = (type, props) => ({ type, props })
	const navigator = { onLine: online }
	const listeners = new Map()
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		console,
		Error,
		AbortController,
		AbortSignal,
		navigator,
		window: {
			addEventListener(name, callback) {
				listeners.set(name, callback)
			},
			removeEventListener(name, callback) {
				if (listeners.get(name) === callback) listeners.delete(name)
			},
		},
		setTimeout(callback, delay) {
			const id = ++timerId
			timers.set(id, { callback, delay })
			return id
		},
		clearTimeout(id) {
			timers.delete(id)
		},
		URL: {
			createObjectURL(blob) {
				const url = `blob:saved-${blob.documentId}-${blobs.length}`
				blobs.push({ url, blob })
				return url
			},
			revokeObjectURL(url) {
				revoked.push(url)
			},
		},
		document: {
			createElement(tag) {
				assert.equal(tag, "a")
				const link = {
					href: "",
					download: "",
					click() {
						downloads.push({ href: link.href, filename: link.download })
					},
				}
				return link
			},
		},
		fetch: async (url, options = {}) => {
			requests.push({ url, ...options })
			if (request) {
				const custom = request(url, options)
				if (custom !== undefined) return custom
			}
			if (url.includes("/documents?") || url.endsWith("/invoice-documents")) return json(documents)
			if (url.endsWith("/content")) return pdf(url.split("/").at(-2))
			throw new Error(`Unexpected stored document request: ${url}`)
		},
		require(name) {
			if (name === "react") return react
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name === "@/core/components/ui/button") return { Button: "Button" }
			if (name === "@/core/lib/utils") return { getApiUrl: () => "/api/v1" }
			throw new Error(`Unexpected viewer dependency: ${name}`)
		},
	})
	function render() {
		if (!mounted) return
		dirty = false
		cursor = effectCursor = 0
		tree = module.exports.StoredDocumentViewer(input)
		for (const effect of effects.splice(0)) effect()
	}
	async function flush() {
		for (let i = 0; i < 12; i++) {
			await settle()
			if (dirty) render()
		}
	}
	const fixture = {
		requests,
		blobs,
		revoked,
		downloads,
		flush,
		async setOnline(value) {
			navigator.onLine = value
			listeners.get(value ? "online" : "offline")?.()
			await flush()
		},
		async props(next) {
			input = { ...input, ...next }
			render()
			await flush()
		},
		button(label) {
			return nodes(tree).find(node => node.type === "Button" && text(node) === label)
		},
		async click(label) {
			const button = this.button(label)
			assert.ok(button, `Missing ${label}`)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			await flush()
		},
		async select(id) {
			const select = nodes(tree).find(node => node.type === "select")
			assert.ok(select)
			select.props.onChange({ target: { value: id } })
			await flush()
		},
		async fireTimer(delay) {
			for (const [id, timer] of [...timers]) {
				if (timer.delay !== delay) continue
				timers.delete(id)
				await timer.callback()
			}
			await flush()
		},
		preview() {
			return nodes(tree).find(node => node.type === "iframe")
		},
		text() {
			return text(tree)
		},
		nodes() {
			return nodes(tree)
		},
		unmount() {
			if (mounted) {
				mounted = false
				for (const cleanup of cleanups) cleanup?.()
			}
		},
		get updatesAfterUnmount() {
			return updatesAfterUnmount
		},
	}
	render()
	await flush()
	return fixture
}

test("document-only mode shows the selected saved QR copy without archive controls or reconstruction", async () => {
	const page = await mount({
		props: {
			invoiceId: 7,
			documentOnly: true,
			legacyInvoicePreview: "CURRENT FACTS MUST NOT APPEAR",
		},
		documents: [
			saved(ids[0], { kind: "invoice", event: "invoice_posted" }),
			saved(ids[1], { kind: "invoice", event: "invoice_qr_updated" }),
		],
	})
	const frame = page.preview()
	assert.ok(frame)
	assert.match(frame.props.src, new RegExp(ids[1]))
	assert.match(frame.props.src, /#toolbar=0&navpanes=0&scrollbar=0&view=Fit&zoom=page-fit$/)
	assert.match(frame.props.className, /h-full/)
	assert.equal(page.nodes().filter(node => ["Button", "select", "a"].includes(node.type)).length, 0)
	assert.equal(page.text(), "")
	assert.equal(
		page.requests.every(request => !request.method || request.method === "GET"),
		true
	)
	assert.equal(page.downloads.length, 0)
})

test("document-only metadata denial remains an error until an explicit read retry succeeds", async () => {
	let denied = true
	const page = await mount({
		props: {
			invoiceId: 7,
			documentOnly: true,
			readOnly: false,
			legacyInvoicePreview: "CURRENT FACTS MUST NOT APPEAR",
		},
		documents: [saved(ids[0], { kind: "invoice", event: "invoice_posted" })],
		request(url) {
			if (url.includes("/documents?") && denied) return { ok: false, status: 403 }
		},
	})
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /access|permission|company|branch/i)
	assert.doesNotMatch(page.text(), /CURRENT FACTS|retention|Saved version|Download/)
	denied = false
	await page.click("Retry invoice PDF")
	assert.ok(page.preview())
	assert.equal(
		page.requests.every(request => !request.method || request.method === "GET"),
		true
	)
})

test("document-only empty or pending archives never rebuild current invoice facts or trigger preparation", async () => {
	for (const documents of [[], [saved(ids[0], { kind: "invoice", status: "pending" })]]) {
		const page = await mount({
			props: {
				invoiceId: 7,
				documentOnly: true,
				readOnly: false,
				legacyInvoicePreview: "CURRENT FACTS MUST NOT APPEAR",
			},
			documents,
		})
		assert.equal(page.preview(), undefined)
		assert.match(page.text(), documents.length ? /being prepared/ : /No saved invoice PDF/)
		assert.doesNotMatch(page.text(), /CURRENT FACTS|Retry PDF preparation/)
		await page.click("Retry invoice PDF")
		assert.equal(
			page.requests.every(request => !request.method || request.method === "GET"),
			true
		)
	}
})

test("document-only access clears the old PDF when offline or the workspace changes", async () => {
	const page = await mount({
		props: { invoiceId: 7, documentOnly: true, workspaceCompanyId: "company-a" },
		documents: [saved(ids[0], { kind: "invoice", event: "invoice_posted" })],
	})
	const original = page.preview().props.src
	await page.setOnline(false)
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /Connect to the internet/)
	assert.equal(page.button("Retry invoice PDF"), undefined)
	await page.props({ workspaceCompanyId: "company-b" })
	await page.setOnline(true)
	assert.ok(page.preview())
	assert.notEqual(page.preview().props.src, original)
	assert.ok(page.revoked.some(url => original.startsWith(url)))
})

test("payment scope previews and downloads the same stored receipt bytes without rebuilding the invoice", async t => {
	const page = await mount({
		props: { invoiceId: 99, paymentId: 7 },
		documents: [saved(ids[1], { kind: "invoice" }), saved(ids[0])],
	})
	t.after(() => page.unmount())
	assert.equal(page.requests[0].url, "/api/v1/accounting/documents?paymentId=7")
	assert.equal(page.requests[1].url, `/api/v1/accounting/documents/${ids[0]}/content`)
	assert.ok(page.preview().props.src.startsWith(page.blobs[0].url))
	await page.click("Download receipt")
	assert.equal(page.downloads[0].href, page.blobs[0].url)
	assert.match(page.downloads[0].filename, /^receipt-RCPT-001-11111111\.pdf$/)
	assert.equal(page.requests.length, 2)
})

test("invoice default chooses the original issued copy and allows explicit later revision selection", async t => {
	const page = await mount({
		props: { invoiceId: 10 },
		documents: [
			saved(ids[2], { kind: "invoice", event: "payment_recorded" }),
			saved(ids[1], { kind: "invoice", event: "discount_updated" }),
			saved(ids[0], { kind: "invoice", event: "posted" }),
		],
	})
	t.after(() => page.unmount())
	assert.equal(
		page.requests.find(item => item.url.endsWith("/content")).url,
		`/api/v1/accounting/documents/${ids[0]}/content`
	)
	await page.select(ids[1])
	assert.ok(page.preview().props.src.includes(ids[1]))
})

test("the updated QR copy is the default and the original issued PDF remains selectable", async t => {
	const page = await mount({
		props: { invoiceId: 10 },
		documents: [
			saved(ids[1], { kind: "invoice", event: "invoice_qr_updated" }),
			saved(ids[0], { kind: "invoice", event: "invoice_posted" }),
		],
	})
	t.after(() => page.unmount())
	assert.ok(page.preview().props.src.includes(ids[1]))
	assert.match(page.text(), /Updated copy with QR/)
	await page.select(ids[0])
	assert.ok(page.preview().props.src.includes(ids[0]))
})

test("journal source scope uses only its authorized invoice endpoints for versions and downloads", async t => {
	let exportCalls = 0
	const page = await mount({
		props: {
			bookSourceId: 42,
			invoiceId: 99,
			paymentId: 7,
			onExport: async () => {
				exportCalls++
			},
		},
		documents: [
			saved(ids[2]),
			saved(ids[1], { kind: "invoice", event: "updated", documentNumber: "INV-042" }),
			saved(ids[0], { kind: "invoice", event: "posted", documentNumber: "INV-042" }),
		],
	})
	t.after(() => page.unmount())
	const base = "/api/v1/looseleaf-books/source-documents/42/invoice-documents"
	assert.equal(page.requests[0].url, base)
	assert.equal(page.requests[1].url, `${base}/${ids[0]}/content`)
	await page.select(ids[1])
	assert.equal(page.requests.at(-1).url, `${base}/${ids[1]}/content`)
	await page.select(ids[0])
	assert.equal(page.requests.at(-1).url, `${base}/${ids[0]}/content`)
	await page.click("Download invoice")
	assert.equal(page.downloads[0].href, page.blobs.at(-1).url)
	assert.equal(page.downloads[0].filename, "invoice-INV-042-11111111.pdf")
	assert.equal(exportCalls, 0)
	for (const request of page.requests) {
		assert.equal(request.credentials, "include")
		assert.equal(request.cache, "no-store")
		assert.notEqual(request.method, "POST")
		assert.ok(!request.url.includes("?"))
	}
})

test("cash receipts journal uses only cash-scoped invoice archive GETs and read-only downloads", async t => {
	let exportCalls = 0
	const page = await mount({
		props: {
			bookSourceId: 42,
			bookKind: "cash-receipts-journal",
			onExport: async () => {
				exportCalls++
			},
		},
		documents: [saved(ids[1], { kind: "invoice" }), saved(ids[0], { kind: "invoice" })],
	})
	t.after(() => page.unmount())
	const base = "/api/v1/looseleaf-books/cash-receipts/source-documents/42/invoice-documents"
	assert.equal(page.requests[0].url, base)
	assert.equal(page.requests[1].url, `${base}/${ids[1]}/content`)
	await page.select(ids[0])
	assert.equal(page.requests.at(-1).url, `${base}/${ids[0]}/content`)
	await page.click("Download invoice")
	assert.equal(page.downloads[0].href, page.blobs.at(-1).url)
	assert.equal(exportCalls, 0)
	assert.ok(
		page.requests.every(
			item => item.method !== "POST" && item.credentials === "include" && item.cache === "no-store"
		)
	)
})

test("switching journal kind with the same source ID cancels stale archive content", async t => {
	const oldContent = deferred()
	const page = await mount({
		props: { bookSourceId: 42 },
		documents: [saved(ids[0], { kind: "invoice", event: "posted" })],
		request: url => {
			if (url.endsWith("/content"))
				return url.includes("/cash-receipts/") ? pdf("cash-source-42") : oldContent.promise
		},
	})
	t.after(() => page.unmount())
	const oldList = page.requests[0]
	const oldRequest = page.requests.find(item => item.url.endsWith("/content"))
	await page.props({ bookKind: "cash-receipts-journal" })
	assert.equal(oldList.signal.aborted, true)
	assert.equal(oldRequest.signal.aborted, true)
	oldContent.resolve(pdf("sales-source-42"))
	await page.flush()
	assert.equal(page.blobs.length, 1)
	assert.equal(page.blobs[0].blob.documentId, "cash-source-42")
	await page.click("Download invoice")
	assert.equal(page.downloads[0].href, page.blobs[0].url)
})

test("changing journal rows cancels old content even when both rows resolve to the same saved document", async t => {
	const oldContent = deferred()
	const page = await mount({
		props: { bookSourceId: 42 },
		documents: [saved(ids[0], { kind: "invoice", event: "posted" })],
		request: url => {
			if (url.includes("/source-documents/42/") && url.endsWith("/content"))
				return oldContent.promise
			if (url.includes("/source-documents/43/") && url.endsWith("/content")) return pdf("source-43")
		},
	})
	t.after(() => page.unmount())
	const firstRequest = page.requests.find(item => item.url.endsWith("/content"))
	await page.props({ bookSourceId: 43 })
	assert.equal(firstRequest.signal.aborted, true)
	oldContent.resolve(pdf("source-42"))
	await page.flush()
	assert.equal(page.blobs.length, 1)
	assert.equal(page.blobs[0].blob.documentId, "source-43")
	await page.click("Download invoice")
	assert.equal(page.downloads[0].href, page.blobs[0].url)
})

test("pending cash journal PDFs are read-only and can be refreshed or polled without preparation writes", async t => {
	let ready = false
	const page = await mount({
		props: { bookSourceId: 42, bookKind: "cash-receipts-journal" },
		request: url =>
			url.endsWith("/invoice-documents")
				? json([saved(ids[0], { kind: "invoice", status: ready ? "ready" : "pending" })])
				: undefined,
	})
	t.after(() => page.unmount())
	assert.equal(page.button("Retry PDF preparation"), undefined)
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /Use Refresh to check/)
	await page.click("Refresh")
	ready = true
	await page.fireTimer(5000)
	assert.ok(page.preview())
	assert.ok(page.requests.filter(item => item.url.endsWith("/invoice-documents")).length >= 3)
	assert.ok(page.requests.every(item => item.method !== "POST"))
})

test("journal records without archives clearly show the supplied current invoice preview", async t => {
	const page = await mount({
		props: { bookSourceId: 42, legacyInvoicePreview: "Current preview content" },
		documents: [],
	})
	t.after(() => page.unmount())
	assert.match(page.text(), /Showing a current invoice preview below/)
	assert.match(page.text(), /Current preview content/)
	assert.equal(page.requests.length, 1)
})

test("a late document list cannot replace the newly selected payment scope", async t => {
	const old = deferred()
	const page = await mount({
		request: url => (url.endsWith("?paymentId=7") ? old.promise : undefined),
	})
	t.after(() => page.unmount())
	await page.props({ paymentId: 8 })
	assert.equal(page.requests[0].signal.aborted, true)
	old.resolve(json([saved(ids[1])]))
	await page.flush()
	assert.ok(page.preview().props.src.includes(ids[0]))
	assert.ok(!page.requests.some(item => item.url.includes(ids[1])))
})

test("a late stored-PDF response is aborted on scope change and blob URLs are cleaned up", async t => {
	const old = deferred()
	const page = await mount({
		request: url => {
			if (url.endsWith("?paymentId=8")) return json([saved(ids[1])])
			if (url.endsWith(`/${ids[0]}/content`)) return old.promise
		},
	})
	t.after(() => page.unmount())
	const oldContent = page.requests.find(item => item.url.endsWith(`/${ids[0]}/content`))
	await page.props({ paymentId: 8 })
	assert.equal(oldContent.signal.aborted, true)
	old.resolve(pdf(ids[0]))
	await page.flush()
	assert.equal(page.blobs.length, 1)
	assert.equal(page.blobs[0].blob.documentId, ids[1])
	page.unmount()
	assert.deepEqual(page.revoked, [page.blobs[0].url])
})

test("export completion after unmount cannot click a revoked file or update the disposed viewer", async () => {
	const exported = deferred()
	const page = await mount({
		props: { paymentId: 7, readOnly: false, onExport: () => exported.promise },
	})
	await page.click("Download receipt")
	page.unmount()
	exported.resolve()
	await page.flush()
	assert.equal(page.downloads.length, 0)
	assert.equal(page.updatesAfterUnmount, 0)
	assert.deepEqual(page.revoked, [page.blobs[0].url])
})

test("selecting another saved version cancels the previous export continuation", async t => {
	const exported = deferred()
	const page = await mount({
		props: { paymentId: 7, readOnly: false, onExport: () => exported.promise },
		documents: [saved(ids[0]), saved(ids[1])],
	})
	t.after(() => page.unmount())
	await page.click("Download receipt")
	await page.select(ids[1])
	exported.resolve()
	await page.flush()
	assert.equal(page.downloads.length, 0)
	assert.ok(page.preview().props.src.includes(ids[1]))
	assert.ok(page.revoked.includes(page.blobs[0].url))
})

test("a failed export callback keeps the saved preview but does not download the file", async t => {
	const page = await mount({
		props: {
			paymentId: 7,
			readOnly: false,
			onExport: async () => {
				throw new Error("Export audit unavailable")
			},
		},
	})
	t.after(() => page.unmount())
	await page.click("Download receipt")
	assert.equal(page.downloads.length, 0)
	assert.ok(page.preview())
	assert.match(page.text(), /Export audit unavailable/)
	assert.equal(page.button("Retry saved PDF"), undefined)
})

test("a failed saved PDF stops loading and retries the same immutable version without rebuilding it", async t => {
	let failed = false
	const page = await mount({
		props: { invoiceId: 10, legacyInvoicePreview: "Later current invoice preview" },
		request: url => {
			if (url.includes("/documents?"))
				return json(
					(failed ? [ids[1], ids[0]] : [ids[0]]).map(id =>
						saved(id, { kind: "invoice", event: "posted" })
					)
				)
			if (url.endsWith(`/${ids[0]}/content`) && !failed) {
				failed = true
				return { ok: false, status: 503 }
			}
		},
	})
	t.after(() => page.unmount())
	assert.match(page.text(), /temporarily unavailable/)
	assert.doesNotMatch(page.text(), /Loading saved invoice|Later current invoice preview/)
	assert.equal(page.preview(), undefined)
	assert.equal(page.button("Download invoice").props.disabled, true)
	assert.equal(page.button("Retry PDF preparation"), undefined)
	await page.click("Retry saved PDF")
	assert.ok(page.preview().props.src.includes(ids[0]))
	assert.doesNotMatch(page.text(), /temporarily unavailable|Loading saved invoice/)
	assert.ok(page.requests.every(item => item.method !== "POST"))
	assert.equal(page.requests.filter(item => item.url.endsWith(`/${ids[0]}/content`)).length, 2)
	assert.equal(page.requests.filter(item => item.url.endsWith(`/${ids[1]}/content`)).length, 0)
	await page.click("Download invoice")
	assert.equal(page.downloads[0].href, page.blobs[0].url)
})

test("a stalled saved PDF request times out visibly and its late bytes cannot replace a successful retry", async t => {
	const stalled = deferred()
	let attempt = 0
	const page = await mount({
		request: url => (url.endsWith("/content") && ++attempt === 1 ? stalled.promise : undefined),
	})
	t.after(() => page.unmount())
	assert.match(page.text(), /Loading saved receipt/)
	const first = page.requests.find(item => item.url.endsWith("/content"))
	await page.fireTimer(30_000)
	assert.equal(first.signal.aborted, true)
	assert.match(page.text(), /timed out/)
	assert.doesNotMatch(page.text(), /Loading saved receipt…/)
	await page.click("Retry saved PDF")
	assert.ok(page.preview())
	stalled.resolve(pdf("late-stalled-version"))
	await page.flush()
	assert.equal(page.blobs.length, 1)
	assert.equal(page.blobs[0].blob.documentId, ids[0])
	assert.ok(page.requests.every(item => item.method !== "POST"))
})

test("a stalled saved document list stops loading and Refresh recovers without accepting its late result", async t => {
	const stalled = deferred()
	let attempt = 0
	const page = await mount({
		request: url => (url.includes("/documents?") && ++attempt === 1 ? stalled.promise : undefined),
	})
	t.after(() => page.unmount())
	assert.match(page.text(), /Loading saved receipt/)
	await page.fireTimer(30_000)
	assert.equal(page.requests[0].signal.aborted, true)
	assert.match(page.text(), /Loading saved documents timed out/)
	assert.doesNotMatch(page.text(), /Loading saved receipt…/)
	await page.click("Refresh")
	stalled.resolve(json([saved(ids[1])]))
	await page.flush()
	assert.ok(page.preview().props.src.includes(ids[0]))
	assert.ok(page.requests.every(item => !item.url.includes(ids[1])))
})

test("authorization failures explain the saved PDF access problem instead of displaying a loading state", async t => {
	for (const status of [401, 403]) {
		const page = await mount({
			props: { invoiceId: 10, legacyInvoicePreview: "Later current invoice preview" },
			documents: [saved(ids[0], { kind: "invoice", event: "posted" })],
			request: url => (url.endsWith("/content") ? { ok: false, status } : undefined),
		})
		t.after(() => page.unmount())
		assert.match(page.text(), status === 401 ? /Sign in again/ : /do not have access/)
		assert.doesNotMatch(page.text(), /Loading saved invoice|Later current invoice preview/)
		assert.equal(page.preview(), undefined)
		assert.equal(page.button("Download invoice").props.disabled, true)
		assert.ok(page.requests.every(item => item.method !== "POST"))
	}
})

test("known saved PDF failure codes explain safe next actions and keep retries bound to the original file", async t => {
	for (const [code, explanation] of [
		["DOCUMENT_PDF_PENDING", /still being prepared/],
		["DOCUMENT_PDF_UNAVAILABLE", /administrator to check its original storage copies/],
		["DOCUMENT_PDF_INTEGRITY_FAILED", /original file must be recovered/],
	]) {
		for (const wrapped of [true, false]) {
			let failed = false
			const page = await mount({
				props: {
					invoiceId: 10,
					legacyInvoicePreview: "Changed invoice must not replace the saved file",
				},
				documents: [saved(ids[0], { kind: "invoice", event: "posted" })],
				request: url => {
					if (!url.endsWith("/content") || failed) return undefined
					failed = true
					return {
						ok: false,
						status: 503,
						json: async () =>
							wrapped
								? {
										error: {
											code: "ServiceUnavailableException",
											message: "postgres://private-secret@example/database",
											details: { code },
										},
									}
								: { code, message: "s3://private-bucket/customer/document.pdf" },
					}
				},
			})
			t.after(() => page.unmount())
			assert.match(page.text(), explanation)
			assert.doesNotMatch(
				page.text(),
				/Loading saved invoice|private-secret|private-bucket|Changed invoice/
			)
			assert.equal(page.button("Retry PDF preparation"), undefined)
			await page.click("Retry saved PDF")
			assert.ok(page.preview().props.src.includes(ids[0]))
			assert.ok(page.requests.every(item => item.method !== "POST"))
			assert.equal(page.requests.filter(item => item.url.endsWith(`/${ids[0]}/content`)).length, 2)
		}
	}
})

test("unknown PDF error codes and malformed bodies use generic text without exposing private server details", async t => {
	for (const payload of [
		{ code: "PRIVATE_DATABASE_ERROR", message: "SELECT password FROM private_company" },
		{
			error: {
				code: "ServiceUnavailableException",
				message: "postgres://private-secret@example/database",
				details: { code: "UNKNOWN_STORAGE_ERROR" },
			},
		},
		null,
	]) {
		const page = await mount({
			props: { invoiceId: 10 },
			documents: [saved(ids[0], { kind: "invoice", event: "posted" })],
			request: url =>
				url.endsWith("/content")
					? { ok: false, status: 503, json: async () => payload }
					: undefined,
		})
		t.after(() => page.unmount())
		assert.match(page.text(), /temporarily unavailable/)
		assert.doesNotMatch(
			page.text(),
			/SELECT|password|private_company|postgres:|private-secret|UNKNOWN_STORAGE_ERROR|Loading saved invoice/
		)
		assert.equal(page.button("Download invoice").props.disabled, true)
		assert.ok(page.requests.every(item => item.method !== "POST"))
	}
	const malformed = await mount({
		request: url =>
			url.endsWith("/content")
				? {
						ok: false,
						status: 503,
						json: async () => {
							throw new Error("private parser input")
						},
					}
				: undefined,
	})
	t.after(() => malformed.unmount())
	assert.match(malformed.text(), /temporarily unavailable/)
	assert.doesNotMatch(malformed.text(), /private parser input/)
})

test("journal saved-file retries remain GET-only within the selected book scope", async t => {
	let attempt = 0
	const page = await mount({
		props: { bookSourceId: 42, bookKind: "cash-receipts-journal" },
		documents: [saved(ids[0], { kind: "invoice", event: "posted" })],
		request: url =>
			url.endsWith("/content") && ++attempt === 1 ? { ok: false, status: 503 } : undefined,
	})
	t.after(() => page.unmount())
	assert.doesNotMatch(page.text(), /Loading saved invoice/)
	await page.click("Retry saved PDF")
	assert.ok(page.preview())
	assert.ok(
		page.requests.every(
			item =>
				item.method !== "POST" &&
				item.url.startsWith(
					"/api/v1/looseleaf-books/cash-receipts/source-documents/42/invoice-documents"
				)
		)
	)
})

test("pending PDF retries only document preparation and never submits another financial transaction", async t => {
	let complete = false
	const page = await mount({
		props: { paymentId: 7, readOnly: false },
		request: (url, options) => {
			if (url.includes("/documents?"))
				return json([saved(ids[0], { status: complete ? "ready" : "pending" })])
			if (url.endsWith("/retry")) {
				assert.equal(options.method, "POST")
				complete = true
				return { ok: true }
			}
		},
	})
	t.after(() => page.unmount())
	assert.equal(page.preview(), undefined)
	assert.equal(page.button("Download receipt").props.disabled, true)
	assert.match(page.text(), /transaction is saved/)
	await page.click("Retry PDF preparation")
	assert.ok(page.preview())
	assert.deepEqual(
		page.requests.filter(item => item.method === "POST").map(item => item.url),
		[`/api/v1/accounting/documents/${ids[0]}/retry`]
	)
})

test("switching payment scope aborts a pending retry and ignores its late completion", async t => {
	const retried = deferred()
	const page = await mount({
		props: { paymentId: 7, readOnly: false },
		request: url => {
			if (url.endsWith("?paymentId=7")) return json([saved(ids[0], { status: "pending" })])
			if (url.endsWith("?paymentId=8")) return json([saved(ids[1])])
			if (url.endsWith("/retry")) return retried.promise
		},
	})
	t.after(() => page.unmount())
	await page.click("Retry PDF preparation")
	const retry = page.requests.find(item => item.url.endsWith("/retry"))
	await page.props({ paymentId: 8 })
	assert.equal(retry.signal.aborted, true)
	retried.resolve({ ok: true })
	await page.flush()
	assert.ok(page.preview().props.src.includes(ids[1]))
	assert.equal(page.requests.filter(item => item.url.endsWith("?paymentId=7")).length, 1)
})

test("rapid export clicks invoke the export callback once and download one stored file", async t => {
	const exported = deferred()
	let calls = 0
	const page = await mount({
		props: {
			paymentId: 7,
			readOnly: false,
			onExport: () => {
				calls++
				return exported.promise
			},
		},
	})
	t.after(() => {
		exported.resolve()
		page.unmount()
	})
	const button = page.button("Download receipt")
	button.props.onClick()
	button.props.onClick()
	await page.flush()
	assert.equal(calls, 1)
	exported.resolve()
	await page.flush()
	assert.equal(page.downloads.length, 1)
	assert.equal(page.downloads[0].href, page.blobs[0].url)
})

const retention = {
	policy: "minimum-5-years-from-capture",
	minimumYears: 5,
	capturedAt: "2024-02-29T13:45:00.000Z",
	minimumUntil: "2029-02-28T13:45:00.000Z",
	automaticPurge: false,
	publicLinkExpiryIndependent: true,
	offboardingAccess: "pending_business_policy",
}

test("selected saved copy shows its server retention target independently from public link expiry", async t => {
	const page = await mount({ documents: [saved(ids[0], { retention }), saved(ids[1])] })
	t.after(() => page.unmount())
	assert.match(page.text(), /Selected saved copy captured: Feb 29, 2024, 1:45:00 PM UTC/)
	assert.match(
		page.text(),
		/Retention target: at least five years from capture, through Feb 28, 2029, 1:45:00 PM UTC/
	)
	assert.match(page.text(), /does not guarantee storage availability; automatic purge is disabled/)
	assert.match(page.text(), /public buyer link expires after seven days.*expiry is independent/s)
	assert.match(page.text(), /authorized access to the active workspace/)
	assert.match(page.text(), /offboarding.*policy that has not yet been established/s)
	await page.select(ids[1])
	assert.doesNotMatch(page.text(), /Retention target:|2029/)
})

test("legacy or invalid retention metadata never invents a target from the document creation date", async t => {
	for (const value of [
		undefined,
		{ ...retention, minimumUntil: "bad date" },
		{ ...retention, minimumUntil: "2020-01-01T00:00:00Z" },
		{ ...retention, minimumYears: 7 },
	]) {
		const page = await mount({ documents: [saved(ids[0], { retention: value })] })
		t.after(() => page.unmount())
		assert.doesNotMatch(page.text(), /Retention target:|2031|2033|Selected saved copy captured:/)
	}
})

test("an original issued copy beyond a hundred revisions is preferred while older selection stays explicit", async t => {
	const revisions = Array.from({ length: 101 }, (_, index) =>
		saved(`${String(index + 10).padStart(8, "0")}-1111-4111-8111-111111111111`, {
			kind: "invoice",
			event: "discount_updated",
		})
	)
	const original = saved(ids[0], { kind: "invoice", event: "invoice_posted" })
	const older = saved(ids[1], { kind: "invoice", event: "draft_created" })
	const page = await mount({ props: { invoiceId: 10 }, documents: [...revisions, original, older] })
	t.after(() => page.unmount())
	assert.ok(page.preview().props.src.includes(ids[0]))
	await page.select(ids[1])
	assert.ok(page.preview().props.src.includes(ids[1]))
	await page.click("Refresh")
	assert.ok(page.preview().props.src.includes(ids[1]))
})

test("a metadata access denial never falls back to a current invoice preview", async t => {
	for (const status of [401, 403, 404]) {
		const page = await mount({
			props: { invoiceId: 10, legacyInvoicePreview: "PRIVATE CURRENT PREVIEW" },
			request: () => ({ ok: false, status }),
		})
		t.after(() => page.unmount())
		assert.equal(page.preview(), undefined)
		assert.equal(page.button("Download invoice").props.disabled, true)
		assert.doesNotMatch(page.text(), /PRIVATE CURRENT PREVIEW|Loading saved invoice/)
		assert.match(
			page.text(),
			status === 401
				? /Sign in again/
				: /original saved copy could not be loaded.*company or branch/
		)
		assert.equal(page.requests.length, 1)
	}
})

test("refresh hides the old PDF immediately and a denied metadata refresh revokes it without fallback", async t => {
	let refreshed = false
	const waiting = deferred()
	const page = await mount({
		props: { invoiceId: 10, legacyInvoicePreview: "PRIVATE CURRENT PREVIEW" },
		documents: [saved(ids[0], { kind: "invoice" })],
		request: url => (url.includes("/documents?") && refreshed ? waiting.promise : undefined),
	})
	t.after(() => page.unmount())
	const original = page.blobs[0].url
	refreshed = true
	await page.click("Refresh")
	assert.equal(page.preview(), undefined)
	assert.equal(page.button("Download invoice").props.disabled, true)
	assert.ok(page.revoked.includes(original))
	waiting.resolve({ ok: false, status: 403 })
	await page.flush()
	assert.equal(page.preview(), undefined)
	assert.doesNotMatch(page.text(), /PRIVATE CURRENT PREVIEW/)
	assert.match(page.text(), /original saved copy could not be loaded/)
	assert.equal(page.requests.filter(item => item.url.endsWith("/content")).length, 1)
})

test("default read-only viewers download stored bytes without invoking a print mutation callback", async t => {
	let writes = 0
	const page = await mount({
		props: {
			paymentId: 7,
			onExport: async () => {
				writes++
			},
		},
	})
	t.after(() => page.unmount())
	await page.click("Download receipt")
	assert.equal(writes, 0)
	assert.equal(page.downloads[0].href, page.blobs[0].url)
	assert.ok(page.requests.every(item => item.method !== "POST"))
})

test("default read-only viewers cannot trigger document preparation writes", async t => {
	const page = await mount({ documents: [saved(ids[0], { status: "pending" })] })
	t.after(() => page.unmount())
	assert.equal(page.button("Retry PDF preparation"), undefined)
	assert.match(page.text(), /Use Refresh to check/)
	await page.click("Refresh")
	assert.ok(page.requests.every(item => item.method !== "POST"))
})

test("a read-only permission change cancels an in-flight preparation retry", async t => {
	const waiting = deferred()
	const page = await mount({
		props: { paymentId: 7, readOnly: false },
		documents: [saved(ids[0], { status: "pending" })],
		request: url => (url.endsWith("/retry") ? waiting.promise : undefined),
	})
	t.after(() => page.unmount())
	await page.click("Retry PDF preparation")
	const retry = page.requests.find(item => item.method === "POST")
	await page.props({ readOnly: true })
	assert.equal(retry.signal.aborted, true)
	assert.equal(page.button("Retry PDF preparation"), undefined)
	waiting.resolve({ ok: true })
	await page.flush()
	assert.equal(page.requests.filter(item => item.url.includes("/documents?")).length, 1)
})

test("workspace identity changes invalidate the same invoice ID and cannot expose denied old bytes", async t => {
	let deny = false
	const page = await mount({
		props: {
			invoiceId: 10,
			workspaceUserId: "user-a",
			workspaceCompanyId: "company-a",
			legacyInvoicePreview: "PRIVATE CURRENT PREVIEW",
		},
		documents: [saved(ids[0], { kind: "invoice" })],
		request: url => (deny && url.includes("/documents?") ? { ok: false, status: 403 } : undefined),
	})
	t.after(() => page.unmount())
	const original = page.blobs[0].url
	deny = true
	await page.props({ workspaceCompanyId: "company-b" })
	assert.equal(page.preview(), undefined)
	assert.ok(page.revoked.includes(original))
	assert.equal(page.button("Download invoice").props.disabled, true)
	assert.doesNotMatch(page.text(), /PRIVATE CURRENT PREVIEW/)
	await page.props({ workspaceUserId: "user-b" })
	assert.equal(page.requests.filter(item => item.url.includes("/documents?")).length, 3)
	assert.equal(page.requests.filter(item => item.url.endsWith("/content")).length, 1)
})

test("late PDF bytes from the previous user never create a blob in the new workspace scope", async t => {
	const waiting = deferred()
	let newer = false
	const page = await mount({
		props: { paymentId: 7, workspaceUserId: "user-a", workspaceCompanyId: "company-a" },
		request: url => (url.endsWith("/content") && !newer ? waiting.promise : undefined),
	})
	t.after(() => page.unmount())
	const old = page.requests.find(item => item.url.endsWith("/content"))
	newer = true
	await page.props({ workspaceUserId: "user-b" })
	assert.equal(old.signal.aborted, true)
	assert.equal(page.blobs.length, 1)
	waiting.resolve(pdf(ids[0]))
	await page.flush()
	assert.equal(page.blobs.length, 1)
	assert.equal(page.downloads.length, 0)
})

test("offline archives do not load cached copies and reconnect rechecks access before showing a PDF", async t => {
	let deny = false
	const page = await mount({
		online: false,
		props: { invoiceId: 10, legacyInvoicePreview: "PRIVATE CURRENT PREVIEW" },
		documents: [saved(ids[0], { kind: "invoice" })],
		request: url => (deny && url.includes("/documents?") ? { ok: false, status: 403 } : undefined),
	})
	t.after(() => page.unmount())
	assert.equal(page.requests.length, 0)
	assert.equal(page.preview(), undefined)
	assert.equal(page.button("Refresh").props.disabled, true)
	assert.match(page.text(), /Connect to the internet to verify archive access/)
	assert.doesNotMatch(page.text(), /PRIVATE CURRENT PREVIEW|Loading saved invoice/)
	await page.setOnline(true)
	assert.ok(page.preview())
	const original = page.blobs[0].url
	const staleDownload = page.button("Download invoice")
	await page.setOnline(false)
	staleDownload.props.onClick()
	await page.flush()
	assert.equal(page.downloads.length, 0)
	assert.equal(page.preview(), undefined)
	assert.ok(page.revoked.includes(original))
	deny = true
	await page.setOnline(true)
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /original saved copy could not be loaded/)
	assert.equal(page.requests.filter(item => item.url.endsWith("/content")).length, 1)
	assert.ok(page.requests.every(item => item.method !== "POST"))
})
