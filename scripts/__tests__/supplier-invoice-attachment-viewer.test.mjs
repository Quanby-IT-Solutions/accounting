import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const source = ts.transpileModule(
	readFileSync(
		resolve(
			root,
			"apps/web/features/looseleaf-books/components/supplier-invoice-attachment-viewer.tsx"
		),
		"utf8"
	),
	{
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
			esModuleInterop: true,
		},
	}
).outputText
const deferred = () => {
	let resolve
	const promise = new Promise(yes => {
		resolve = yes
	})
	return { promise, resolve }
}
const json = attachment => ({ ok: true, json: async () => ({ attachment }) })
const metadata = (contentType = "application/pdf", extra = {}) => ({
	fileName: "supplier-invoice.pdf",
	contentType,
	size: 8,
	...extra,
})
const content = (contentType = "application/pdf", bytes = "original") => ({
	ok: true,
	headers: new Headers({ "content-type": contentType }),
	blob: async () => new Blob([bytes], { type: contentType }),
})
const nodes = tree =>
	Array.isArray(tree)
		? tree.flatMap(nodes)
		: tree && typeof tree === "object"
			? [tree, ...nodes(tree.props?.children)]
			: []
const text = tree =>
	Array.isArray(tree)
		? tree.map(text).join("")
		: tree && typeof tree === "object"
			? text(tree.props?.children)
			: tree == null || typeof tree === "boolean"
				? ""
				: String(tree)

async function mount({ attachment = metadata(), request } = {}) {
	const states = [],
		dependencies = [],
		cleanups = [],
		effects = [],
		requests = [],
		blobs = [],
		revoked = [],
		downloads = []
	let input = { bookSourceId: 42 },
		cursor = 0,
		effectCursor = 0,
		dirty = false,
		tree,
		mounted = true,
		updatesAfterUnmount = 0
	const hooks = {
		useState(initial) {
			const slot = cursor++
			if (!(slot in states)) states[slot] = initial
			return [
				states[slot],
				update => {
					if (!mounted) {
						updatesAfterUnmount++
						return
					}
					states[slot] = typeof update === "function" ? update(states[slot]) : update
					dirty = true
				},
			]
		},
		useRef(initial) {
			const slot = cursor++
			if (!(slot in states)) states[slot] = { current: initial }
			return states[slot]
		},
		useEffect(callback, next) {
			const slot = effectCursor++
			if (
				!dependencies[slot] ||
				next.some((value, index) => !Object.is(value, dependencies[slot][index]))
			) {
				dependencies[slot] = next
				effects.push(() => {
					cleanups[slot]?.()
					cleanups[slot] = callback()
				})
			}
		},
	}
	const module = { exports: {} }
	const jsx = (type, props) => ({ type, props })
	vm.runInNewContext(source, {
		module,
		exports: module.exports,
		AbortController,
		Error,
		URL: {
			createObjectURL(blob) {
				const url = `blob:supplier-${blobs.length}`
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
					click() {
						downloads.push({ href: link.href, filename: link.download })
					},
				}
				return link
			},
		},
		fetch: async (url, options) => {
			requests.push({ url, ...options })
			const response = request?.(url, options)
			if (response !== undefined) return response
			return url.endsWith("/content") ? content(attachment?.contentType) : json(attachment)
		},
		require(name) {
			if (name === "react") return hooks
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name === "next/image") return { __esModule: true, default: "Image" }
			if (name === "@/core/components/ui/button") return { Button: "Button" }
			if (name === "@/core/lib/utils") return { getApiUrl: () => "/api/v1" }
			throw new Error(`Unexpected attachment viewer import: ${name}`)
		},
	})
	function render() {
		if (!mounted) return
		cursor = effectCursor = 0
		dirty = false
		tree = module.exports.SupplierInvoiceAttachmentViewer(input)
		for (const effect of effects.splice(0)) effect()
	}
	async function flush() {
		for (let index = 0; index < 12; index++) {
			for (let tick = 0; tick < 12; tick++) await Promise.resolve()
			if (dirty) render()
		}
	}
	const page = {
		requests,
		blobs,
		revoked,
		downloads,
		flush,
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
			assert.ok(button)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			await flush()
		},
		node(type) {
			return nodes(tree).find(node => node.type === type)
		},
		text() {
			return text(tree)
		},
		unmount() {
			mounted = false
			for (const cleanup of cleanups) cleanup?.()
		},
		get updatesAfterUnmount() {
			return updatesAfterUnmount
		},
	}
	render()
	await flush()
	return page
}

test("purchase attachment uses source-scoped GETs and downloads the exact uploaded PDF", async t => {
	const page = await mount({
		attachment: metadata("application/pdf", { url: "https://untrusted.example/invoice.pdf" }),
	})
	t.after(() => page.unmount())
	const base = "/api/v1/looseleaf-books/purchases/source-documents/42/supplier-invoice"
	assert.deepEqual(
		page.requests.map(item => item.url),
		[base, `${base}/content`]
	)
	assert.ok(
		page.requests.every(
			item =>
				item.method === "GET" &&
				item.credentials === "include" &&
				item.cache === "no-store" &&
				item.redirect === "error"
		)
	)
	assert.equal(page.node("iframe").props.src, `${page.blobs[0].url}#view=FitH&zoom=page-width`)
	assert.equal(page.node("Image"), undefined)
	await page.click("Download supplier invoice")
	assert.equal(page.downloads[0].href, page.blobs[0].url)
	assert.equal(page.downloads[0].filename, "supplier-invoice.pdf")
	assert.equal(await page.blobs[0].blob.text(), "original")
})

for (const [type, extension] of [
	["image/png", "png"],
	["image/jpeg", "jpg"],
	["image/webp", "webp"],
]) {
	test(`${type} supplier upload uses an image preview and the original download`, async t => {
		const page = await mount({ attachment: metadata(type, { fileName: `scan.${extension}` }) })
		t.after(() => page.unmount())
		assert.equal(page.node("Image").props.src, page.blobs[0].url)
		assert.equal(page.node("iframe"), undefined)
		await page.click("Download supplier invoice")
		assert.equal(page.downloads[0].filename, `scan.${extension}`)
		page.node("Image").props.onError()
		await page.flush()
		assert.match(page.text(), /could not be previewed/)
		assert.equal(page.button("Download supplier invoice").props.disabled, false)
	})
}

test("TIFF preserves the uploaded file with a clear browser-preview fallback", async t => {
	const page = await mount({ attachment: metadata("image/tiff", { fileName: "scan.tiff" }) })
	t.after(() => page.unmount())
	assert.match(page.text(), /may not support TIFF previews/)
	assert.equal(page.node("Image"), undefined)
	assert.equal(page.node("iframe"), undefined)
	await page.click("Download supplier invoice")
	assert.equal(page.downloads[0].filename, "scan.tiff")
	assert.equal(await page.blobs[0].blob.text(), "original")
})

test("a missing supplier upload shows a clear empty state without fetching binary content", async t => {
	const page = await mount({ attachment: null })
	t.after(() => page.unmount())
	assert.match(page.text(), /No supplier invoice file was uploaded/)
	assert.equal(page.requests.length, 1)
	assert.equal(page.blobs.length, 0)
	assert.equal(page.button("Download supplier invoice").props.disabled, true)
})

test("only backend-vetted sample SVGs render as images with a sample notice and labeled download", async t => {
	const page = await mount({
		attachment: metadata("image/svg+xml", { isSample: true, fileName: "seed-sample.svg" }),
	})
	t.after(() => page.unmount())
	assert.ok(page.node("Image"))
	assert.equal(page.node("Image").props.unoptimized, true)
	assert.equal(page.node("Image").props.src, page.blobs[0].url)
	assert.equal(page.node("iframe"), undefined)
	assert.equal(page.node("a"), undefined)
	assert.match(page.text(), /not an original supplier upload/)
	await page.click("Download sample invoice")
	assert.equal(page.downloads[0].filename, "seed-sample.svg")
})

for (const type of ["image/svg+xml", "text/html", "application/javascript", "__proto__"]) {
	test(`${type} is rejected as an ordinary supplier upload`, async t => {
		const page = await mount({ attachment: metadata(type) })
		t.after(() => page.unmount())
		assert.match(page.text(), /not supported/)
		assert.equal(page.requests.length, 1)
		assert.equal(page.blobs.length, 0)
	})
}

test("a binary MIME mismatch or incomplete file never receives a preview or download URL", async t => {
	for (const response of [content("text/html"), content("application/pdf", "short")]) {
		const page = await mount({ request: url => (url.endsWith("/content") ? response : undefined) })
		t.after(() => page.unmount())
		assert.equal(page.blobs.length, 0)
		assert.equal(page.button("Download supplier invoice").props.disabled, true)
		assert.match(page.text(), /could not be verified|incomplete/)
	}
})

test("switching source aborts a late metadata response before it can request stale content", async t => {
	const old = deferred()
	const page = await mount({
		request: url => (url.endsWith("/42/supplier-invoice") ? old.promise : undefined),
	})
	t.after(() => page.unmount())
	await page.props({ bookSourceId: 43 })
	assert.equal(page.requests[0].signal.aborted, true)
	old.resolve(json(metadata()))
	await page.flush()
	assert.ok(!page.requests.some(item => item.url.endsWith("/42/supplier-invoice/content")))
	assert.equal(page.blobs.length, 1)
})

test("late binary content cannot replace a new source and disposed URLs are revoked", async t => {
	const old = deferred()
	const page = await mount({
		request: url => (url.endsWith("/42/supplier-invoice/content") ? old.promise : undefined),
	})
	t.after(() => page.unmount())
	const oldRequest = page.requests.at(-1)
	await page.props({ bookSourceId: 43 })
	assert.equal(oldRequest.signal.aborted, true)
	old.resolve(content("application/pdf", "old file"))
	await page.flush()
	assert.equal(page.blobs.length, 1)
	const staleDownload = page.button("Download supplier invoice").props.onClick
	await page.props({ bookSourceId: 44 })
	staleDownload()
	assert.equal(page.downloads.length, 0)
	assert.ok(page.revoked.includes(page.blobs[0].url))
	const currentDownload = page.button("Download supplier invoice").props.onClick
	page.unmount()
	currentDownload()
	assert.equal(page.downloads.length, 0)
	assert.deepEqual(
		page.revoked,
		page.blobs.map(item => item.url)
	)
	assert.equal(page.updatesAfterUnmount, 0)
})

test("Refresh retries GETs without uploads, invoice generation or financial writes", async t => {
	let unavailable = true
	const page = await mount({ request: () => (unavailable ? { ok: false } : undefined) })
	t.after(() => page.unmount())
	assert.match(page.text(), /Unable to load/)
	unavailable = false
	await page.click("Refresh")
	assert.ok(page.node("iframe"))
	assert.ok(page.requests.every(item => item.method === "GET" && !item.body))
})
