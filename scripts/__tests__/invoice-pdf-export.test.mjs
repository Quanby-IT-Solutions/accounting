import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const backendRequire = createRequire(resolve(root, "apps/backend/package.json"))
const nest = backendRequire("@nestjs/common")
const { ORPCError } = await import(
	pathToFileURL(resolve(root, "apps/backend/node_modules/@orpc/server/dist/index.mjs")).href
)
const { toORPCError } = await import(
	pathToFileURL(resolve(root, "apps/web/node_modules/@orpc/client/dist/index.mjs")).href
)
const compile = path =>
	ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
			experimentalDecorators: true,
		},
	}).outputText
const previewSource = compile(
	"apps/web/features/sales-invoice-official-receipt/components/invoice-pdf-preview.tsx"
)
const controllerSource = compile(
	"apps/backend/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.controller.ts"
)
const apiErrors = { exports: {} }
vm.runInNewContext(compile("apps/web/core/lib/api-error.ts"), {
	module: apiErrors,
	exports: apiErrors.exports,
})
const jsx = (type, props) => ({ type, props })
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve()
}
const nodes = tree =>
	!tree || typeof tree !== "object"
		? []
		: Array.isArray(tree)
			? tree.flatMap(nodes)
			: [tree, ...nodes(tree.props?.children)]
const text = tree =>
	typeof tree === "string" || typeof tree === "number"
		? String(tree)
		: !tree || typeof tree !== "object"
			? ""
			: Array.isArray(tree)
				? tree.map(text).join("")
				: text(tree.props?.children)

function controllerFixture(recordPrint) {
	const module = { exports: {} }
	const decorator = () => () => undefined
	vm.runInNewContext(controllerSource, {
		module,
		exports: module.exports,
		require(name) {
			if (name === "@nestjs/common") return nest
			if (name === "@orpc/nest") return { Implement: decorator }
			if (name === "@orpc/server")
				return { ORPCError, implement: () => ({ handler: callback => callback }) }
			if (name === "@thallesp/nestjs-better-auth") return { Session: decorator }
			if (name === "@/common/qlegal/qlegal-access")
				return { QlegalAccess: decorator, QlegalActor: decorator }
			if (name === "@/common/security/require-any-page") return { RequireAnyPage: decorator }
			if (name === "@/config/api-versions.config")
				return { v1: { salesInvoices: new Proxy({}, { get: (_, key) => key }) } }
			if (name.startsWith("./")) return new Proxy({}, { get: () => class {} })
			throw new Error(`Unexpected controller import: ${name}`)
		},
	})
	return new module.exports.SalesInvoiceOfficialReceiptController({ recordPrint }, {})
}

test("draft physical-print and missing-invoice errors retain their HTTP reason through oRPC", async () => {
	for (const [error, code, status] of [
		[
			new nest.BadRequestException("Post the sales invoice before printing or exporting it."),
			"BAD_REQUEST",
			400,
		],
		[new nest.NotFoundException("Sales invoice not found."), "NOT_FOUND", 404],
	]) {
		const controller = controllerFixture(async () => {
			throw error
		})
		const handler = await controller.recordPrint({ user: { id: "actor-a" } })
		await assert.rejects(handler({ input: { id: 3, mode: "download" } }), failure => {
			const serialized = toORPCError(failure)
			assert.equal(serialized.code, code)
			assert.equal(serialized.status, status)
			assert.equal(serialized.message, error.message)
			return true
		})
	}
})

test("a successful draft PDF event returns the authorized invoice result", async () => {
	const calls = []
	const expected = { id: 3, status: "draft", printedAt: null }
	const controller = controllerFixture(async (...args) => {
		calls.push(args)
		return expected
	})
	const handler = await controller.recordPrint({ user: { id: "actor-a" } })
	assert.equal(await handler({ input: { id: 3, mode: "pdf" } }), expected)
	assert.deepEqual(calls, [[{ id: 3, mode: "pdf" }, "actor-a"]])
})

function previewFixture(onExport = async () => {}, fetchImpl) {
	const states = [],
		dependencies = [],
		cleanups = [],
		effects = [],
		timers = new Map(),
		downloads = [],
		requests = [],
		revoked = []
	let index = 0,
		effectIndex = 0,
		timerId = 0,
		urlId = 0,
		tree
	let props = { invoiceId: 3, onExport }
	const hooks = {
		useState(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot)) states[slot] = initial
			return [
				states[slot],
				value => {
					states[slot] = typeof value === "function" ? value(states[slot]) : value
				},
			]
		},
		useRef(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot)) states[slot] = { current: initial }
			return states[slot]
		},
		useEffect(callback, next) {
			const slot = effectIndex++
			if (!dependencies[slot] || next.some((value, i) => value !== dependencies[slot][i])) {
				dependencies[slot] = next
				effects.push(() => {
					cleanups[slot]?.()
					cleanups[slot] = callback()
				})
			}
		},
	}
	const module = { exports: {} }
	vm.runInNewContext(previewSource, {
		module,
		exports: module.exports,
		AbortController,
		Error,
		setTimeout(callback, milliseconds) {
			const id = ++timerId
			timers.set(id, { callback, milliseconds })
			return id
		},
		clearTimeout(id) {
			timers.delete(id)
		},
		URL: {
			createObjectURL: () => `blob:invoice-${++urlId}`,
			revokeObjectURL: url => revoked.push(url),
		},
		document: {
			createElement: () => {
				const link = {
					click() {
						downloads.push({ href: link.href, filename: link.download })
					},
				}
				return link
			},
		},
		fetch: async (url, options) => {
			requests.push({ url, ...options })
			if (fetchImpl) return fetchImpl(url, options)
			return {
				ok: true,
				headers: { get: () => "application/pdf" },
				blob: async () => ({ type: "application/pdf" }),
			}
		},
		require(name) {
			if (name === "react") return hooks
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name === "@/core/components/ui/button") return { Button: "Button" }
			if (name === "@/features/transaction-documents/components/stored-document-viewer")
				return { StoredDocumentViewer: "StoredDocumentViewer" }
			if (name === "@/core/lib/api-error") return apiErrors.exports
			if (name === "@/core/lib/utils") return { getApiUrl: () => "/api/v1" }
			if (name === "./receipt-document") return { ReceiptDocument: "ReceiptDocument" }
			if (name === "../lib/receipt-template")
				return { DEFAULT_RECEIPT_TEMPLATE: { logoUrl: "", templateType: "vat_invoice" } }
			throw new Error(`Unexpected PDF import: ${name}`)
		},
	})
	function render(next = {}) {
		props = { ...props, ...next }
		index = effectIndex = 0
		tree = module.exports.CurrentInvoicePdfPreview(props)
		for (const effect of effects.splice(0)) effect()
		return tree
	}
	const f = {
		wrapper: next => module.exports.InvoicePdfPreview({ ...props, ...next }),
		requests,
		downloads,
		revoked,
		render,
		get tree() {
			return tree
		},
		text: () => text(tree),
		async fireTimer(milliseconds) {
			for (const [id, timer] of timers)
				if (timer.milliseconds === milliseconds) {
					timers.delete(id)
					await timer.callback()
				}
			await settle()
			render()
		},
		download() {
			const button = nodes(tree).find(
				node => node.type === "Button" && !text(node).startsWith("Retry")
			)
			const result = button.props.onClick()
			render()
			return result
		},
		retryExport() {
			const button = nodes(tree).find(
				node => node.type === "Button" && text(node) === "Retry export"
			)
			assert.ok(button)
			const result = button.props.onClick()
			render()
			return result
		},
		retryPreview() {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === "Retry")
			assert.ok(button)
			button.props.onClick()
			render()
			render()
		},
		unmount() {
			for (const cleanup of cleanups) cleanup?.()
		},
	}
	render()
	return f
}

for (const [status, message] of [
	[503, "Invoice PDF rendering is temporarily unavailable. Please retry."],
	[400, "Configure your company's invoice template before generating its PDF."],
	[504, "Invoice PDF generation took too long. Please retry."],
]) {
	test(`PDF generation shows the wrapped ${status} reason and retry returns a ready PDF`, async () => {
		let calls = 0
		const f = previewFixture(undefined, async () =>
			++calls === 1
				? Response.json(
						{
							success: false,
							error: {
								message,
								details: { executablePath: "/private/synthetic/chromium", stack: "private stack" },
							},
							request: { url: "https://private.invalid/internal-preview" },
						},
						{ status }
					)
				: new Response("%PDF-synthetic", { headers: { "content-type": "application/pdf" } })
		)
		await f.fireTimer(600)
		assert.ok(f.text().includes(message))
		assert.doesNotMatch(f.text(), /private|executablePath|stack|internal-preview/)
		assert.equal(
			nodes(f.tree).some(node => node.type === "iframe"),
			false
		)
		const download = nodes(f.tree).find(
			node => node.type === "Button" && text(node).includes("Download")
		)
		assert.equal(download.props.disabled, true)
		f.retryPreview()
		assert.equal(f.requests[0].signal.aborted, true)
		await f.fireTimer(600)
		assert.equal(f.requests.length, 2)
		assert.doesNotMatch(f.text(), /temporarily unavailable|Configure your company|took too long/)
		assert.ok(nodes(f.tree).some(node => node.type === "iframe"))
		await f.download()
		assert.equal(f.downloads.length, 1)
		f.unmount()
	})
}

test("PDF generation uses a useful fallback for malformed errors and generic server failures", async () => {
	for (const response of [
		Response.json(
			{ message: "Internal server error", path: "/private/synthetic/chromium" },
			{ status: 500 }
		),
		new Response("<html>private upstream failure</html>", { status: 502 }),
		Response.json({ error: { details: { path: "/private/synthetic/chromium" } } }, { status: 503 }),
	]) {
		const f = previewFixture(undefined, async () => response)
		await f.fireTimer(600)
		assert.match(f.text(), /Unable to generate the invoice PDF\. Please retry\./)
		assert.doesNotMatch(f.text(), /Internal server error|private|<html>/)
		assert.ok(nodes(f.tree).some(node => node.type === "Button" && text(node) === "Retry"))
		f.unmount()
	}
})

test("PDF export records the event before downloading the exact preview bytes", async () => {
	let recorded = false
	const f = previewFixture(async () => {
		assert.equal(f.downloads.length, 0)
		recorded = true
	})
	await f.fireTimer(600)
	const iframe = nodes(f.tree).find(node => node.type === "iframe")
	await f.download()
	f.render()
	assert.equal(recorded, true)
	assert.equal(f.requests.length, 1)
	assert.equal(f.downloads.length, 1)
	assert.equal(f.downloads[0].href, iframe.props.src.split("#")[0])
	assert.equal(f.downloads[0].filename, "invoice-3.pdf")
	assert.equal(f.requests[0].url, "/api/accounting/invoice-pdf")
	assert.equal(f.requests[0].method, "POST")
	assert.equal(f.requests[0].body, JSON.stringify({ id: 3 }))
})

test("journal current preview uses the scoped read-only GET and downloads without recording an export event", async () => {
	let exportCalls = 0
	const f = previewFixture(async () => {
		exportCalls++
	})
	f.render({ bookSourceId: 42, documentNumber: "INV/042" })
	await f.fireTimer(600)
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].url, "/api/v1/looseleaf-books/source-documents/42/invoice-pdf")
	assert.equal(f.requests[0].method, "GET")
	assert.equal(f.requests[0].credentials, "include")
	assert.equal(f.requests[0].cache, "no-store")
	assert.equal(f.requests[0].body, undefined)
	assert.match(f.text(), /Current invoice preview/)
	await f.download()
	assert.equal(exportCalls, 0)
	assert.equal(f.downloads[0].filename, "invoice-INV-042.pdf")
	f.render({ bookSourceId: 43 })
	assert.equal(f.requests[0].signal.aborted, true)
	assert.deepEqual(f.revoked, ["blob:invoice-1"])
	assert.ok(!nodes(f.tree).some(node => node.type === "iframe"))
	f.unmount()
})

test("cash journal current preview uses its own GET and resets when the same source changes book kind", async () => {
	let exportCalls = 0
	const f = previewFixture(async () => {
		exportCalls++
	})
	f.render({ bookSourceId: 42, bookKind: "cash-receipts-journal" })
	await f.fireTimer(600)
	assert.equal(
		f.requests[0].url,
		"/api/v1/looseleaf-books/cash-receipts/source-documents/42/invoice-pdf"
	)
	assert.equal(f.requests[0].method, "GET")
	assert.equal(f.requests[0].credentials, "include")
	assert.equal(f.requests[0].cache, "no-store")
	assert.equal(f.requests[0].body, undefined)
	await f.download()
	assert.equal(exportCalls, 0)
	f.render({ bookKind: "sales-book-journal" })
	assert.equal(f.requests[0].signal.aborted, true)
	assert.deepEqual(f.revoked, ["blob:invoice-1"])
	assert.ok(!nodes(f.tree).some(node => node.type === "iframe"))
	await f.fireTimer(600)
	assert.equal(f.requests[1].url, "/api/v1/looseleaf-books/source-documents/42/invoice-pdf")
	f.unmount()
})

test("failed audit tracking blocks export, and retry uses the ready PDF without regenerating it", async () => {
	let calls = 0
	const f = previewFixture(async () => {
		if (++calls === 1) throw new Error("Internal server error")
	})
	await f.fireTimer(600)
	await f.download()
	f.render()
	assert.equal(f.downloads.length, 0)
	assert.equal(f.requests.length, 1)
	assert.match(f.text(), /Unable to record this invoice export/)
	assert.doesNotMatch(f.text(), /Internal server error/)
	assert.ok(nodes(f.tree).find(node => node.type === "iframe"))
	await f.retryExport()
	f.render()
	assert.equal(calls, 2)
	assert.equal(f.downloads.length, 1)
	assert.equal(f.requests.length, 1)
	assert.doesNotMatch(f.text(), /Unable to record this invoice export/)
})

test("double clicks create one event and no stale invoice download occurs after navigation", async () => {
	let finish,
		calls = 0
	const f = previewFixture(() => {
		calls++
		return new Promise(resolve => {
			finish = resolve
		})
	})
	await f.fireTimer(600)
	const first = f.download()
	await f.download()
	assert.equal(calls, 1)
	f.render({ invoiceId: 4 })
	finish()
	await first
	f.render()
	assert.equal(f.downloads.length, 0)
	assert.deepEqual(f.revoked, ["blob:invoice-1"])
})

test("an export tracking timeout keeps the PDF ready and permits another attempt", async () => {
	let calls = 0
	const f = previewFixture(() => (++calls === 1 ? new Promise(() => {}) : Promise.resolve()))
	await f.fireTimer(600)
	const pending = f.download()
	await f.fireTimer(30_000)
	await pending
	f.render()
	assert.match(f.text(), /could not be recorded in time/)
	assert.equal(f.downloads.length, 0)
	await f.retryExport()
	f.render()
	assert.equal(f.downloads.length, 1)
	assert.equal(f.requests.length, 1)
})

test("saved invoice preview uses stored history while unsaved drafts keep their current preview", () => {
	const f = previewFixture()
	const saved = f.wrapper({ invoiceId: 12 })
	assert.equal(saved.type, "StoredDocumentViewer")
	assert.equal(saved.props.invoiceId, 12)
	assert.equal(saved.props.readOnly, true)
	const scoped = f.wrapper({
		invoiceId: 12,
		readOnly: false,
		workspaceUserId: "staff-1",
		workspaceCompanyId: "company-1",
	})
	assert.equal(scoped.props.readOnly, false)
	assert.equal(scoped.props.workspaceUserId, "staff-1")
	assert.equal(scoped.props.workspaceCompanyId, "company-1")
	const documentOnly = f.wrapper({ invoiceId: 12, documentOnly: true })
	assert.equal(documentOnly.type, "StoredDocumentViewer")
	assert.equal(documentOnly.props.invoiceId, 12)
	assert.equal(documentOnly.props.documentOnly, true)
	assert.equal(documentOnly.props.legacyInvoicePreview, undefined)
	assert.ok(saved.props.legacyInvoicePreview)
	assert.equal(saved.props.legacyInvoicePreview.props.onExport, undefined)
	const book = f.wrapper({
		invoiceId: undefined,
		bookSourceId: 42,
		bookKind: "cash-receipts-journal",
		documentNumber: "INV-042",
	})
	assert.equal(book.type, "StoredDocumentViewer")
	assert.equal(book.props.bookSourceId, 42)
	assert.equal(book.props.bookKind, "cash-receipts-journal")
	assert.equal(book.props.legacyInvoicePreview.props.bookSourceId, 42)
	assert.equal(book.props.legacyInvoicePreview.props.bookKind, "cash-receipts-journal")
	assert.equal(book.props.legacyInvoicePreview.props.documentNumber, "INV-042")
	assert.equal(typeof book.props.legacyInvoicePreview.type, "function")
	const unsaved = f.wrapper({ invoiceId: undefined, receipt: { documentNo: "Draft" } })
	assert.equal(typeof unsaved.type, "function")
	assert.equal(unsaved.props.receipt.documentNo, "Draft")
	f.unmount()
})

test("typing in a draft invoice updates the same preview without generating a PDF", async () => {
	const f = previewFixture()
	f.render({
		invoiceId: undefined,
		receipt: { documentNo: "0001", description: "First item", netAmount: 10 },
		template: { logoUrl: "" },
	})
	assert.equal(f.requests.length, 0)
	assert.equal(
		nodes(f.tree).some(node => node.type === "iframe"),
		false
	)
	assert.doesNotMatch(f.text(), /Generating PDF preview/)
	const preview = nodes(f.tree).find(node => node.props?.["data-testid"] === "live-invoice-preview")
	assert.ok(preview)
	const document = nodes(preview).find(node => node.type === "ReceiptDocument")
	assert.equal(document.props.receipt.description, "First item")
	assert.equal(document.props.template.logoUrl, "")
	f.render({
		receipt: { documentNo: "0001", description: "Updated item", netAmount: 25 },
	})
	assert.equal(f.requests.length, 0)
	assert.doesNotMatch(f.text(), /Generating PDF preview/)
	assert.equal(
		nodes(f.tree).some(node => node.type === "iframe"),
		false
	)
	const updated = nodes(f.tree).find(node => node.type === "ReceiptDocument")
	assert.equal(updated.props.receipt.description, "Updated item")
	assert.equal(updated.props.receipt.netAmount, 25)
	const download = nodes(f.tree).find(
		node => node.type === "Button" && text(node).includes("Download")
	)
	assert.equal(download.props.disabled, false)
	await download.props.onClick()
	f.render()
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].method, "POST")
	assert.match(f.requests[0].body, /Updated item/)
	assert.equal(f.downloads.length, 1)
	assert.equal(
		nodes(f.tree).some(node => node.type === "iframe"),
		false
	)
	f.unmount()
})

test("full-page fit is opt-in for live drafts and does not change export payloads or saved PDF rendering", async () => {
	const f = previewFixture()
	const receipt = { documentNo: "DRAFT-1", description: "Complete invoice", netAmount: 25 }
	const wrapper = f.wrapper({ invoiceId: undefined, receipt, fitToContainer: true })
	assert.equal(wrapper.props.fitToContainer, true)
	f.render({ invoiceId: undefined, receipt, onExport: undefined, fitToContainer: true })
	assert.match(f.tree.props.className, /h-full.*min-h-0.*overflow-hidden/)
	const preview = nodes(f.tree).find(node => node.props?.["data-testid"] === "live-invoice-preview")
	assert.match(preview.props.className, /min-h-0.*flex-1.*overflow-hidden/)
	assert.doesNotMatch(preview.props.className, /overflow-auto|dvh|min-h-64/)
	assert.equal(
		nodes(preview).find(node => node.type === "ReceiptDocument").props.fitToContainer,
		true
	)
	assert.equal(f.requests.length, 0)
	await nodes(f.tree)
		.find(node => node.type === "Button" && text(node).includes("Download"))
		.props.onClick()
	assert.equal(f.requests[0].body, JSON.stringify({ receipt }))
	assert.equal(f.downloads.length, 1)
	f.render({ fitToContainer: false })
	assert.match(
		nodes(f.tree).find(node => node.props?.["data-testid"] === "live-invoice-preview").props
			.className,
		/overflow-auto/
	)
	const saved = f.wrapper({ invoiceId: 12, fitToContainer: true })
	assert.equal(saved.type, "StoredDocumentViewer")
	assert.equal(saved.props.fitToContainer, undefined)
	f.render({ invoiceId: 12, fitToContainer: true })
	assert.doesNotMatch(f.tree.props.className, /h-full/)
	await f.fireTimer(600)
	assert.ok(nodes(f.tree).some(node => node.type === "iframe"))
	f.unmount()
})
