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
	fileName: "payment-proof.pdf",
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
	let input = { bookSourceId: 42, documentKind: "payment-proof" },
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
				const url = `blob:payment-proof-${blobs.length}`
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

test("payment proof uses Cash Disbursements source-scoped GETs and downloads the exact uploaded PDF", async t => {
	const bytes = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0, 0xff, 0x0a])
	const page = await mount({
		attachment: metadata("application/pdf", { url: "https://untrusted.example/invoice.pdf" }),
		request: url => (url.endsWith("/content") ? content("application/pdf", bytes) : undefined),
	})
	t.after(() => page.unmount())
	const base = "/api/v1/looseleaf-books/cash-disbursements/source-documents/42/payment-proof"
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
	await page.click("Download payment proof")
	assert.equal(page.downloads[0].href, page.blobs[0].url)
	assert.equal(page.downloads[0].filename, "payment-proof.pdf")
	assert.deepEqual(new Uint8Array(await page.blobs[0].blob.arrayBuffer()), bytes)
})

for (const [type, extension] of [
	["image/png", "png"],
	["image/jpeg", "jpg"],
	["image/webp", "webp"],
]) {
	test(`${type} payment proof uses an image preview and the original download`, async t => {
		const page = await mount({ attachment: metadata(type, { fileName: `scan.${extension}` }) })
		t.after(() => page.unmount())
		assert.equal(page.node("Image").props.src, page.blobs[0].url)
		assert.equal(page.node("iframe"), undefined)
		await page.click("Download payment proof")
		assert.equal(page.downloads[0].filename, `scan.${extension}`)
		page.node("Image").props.onError()
		await page.flush()
		assert.match(page.text(), /could not be previewed/)
		assert.equal(page.button("Download payment proof").props.disabled, false)
	})
}

test("TIFF preserves the uploaded file with a clear browser-preview fallback", async t => {
	const page = await mount({ attachment: metadata("image/tiff", { fileName: "scan.tiff" }) })
	t.after(() => page.unmount())
	assert.match(page.text(), /may not support TIFF previews/)
	assert.equal(page.node("Image"), undefined)
	assert.equal(page.node("iframe"), undefined)
	await page.click("Download payment proof")
	assert.equal(page.downloads[0].filename, "scan.tiff")
	assert.equal(await page.blobs[0].blob.text(), "original")
})

test("a missing payment proof shows a clear empty state without fetching binary content", async t => {
	const page = await mount({ attachment: null })
	t.after(() => page.unmount())
	assert.match(page.text(), /No proof of payment was uploaded/)
	assert.equal(page.requests.length, 1)
	assert.equal(page.blobs.length, 0)
	assert.equal(page.button("Download payment proof").props.disabled, true)
})

test("payment proof rejects even a sample-flagged SVG instead of rendering a seeded illustration", async t => {
	const page = await mount({
		attachment: metadata("image/svg+xml", { isSample: true, fileName: "seed-sample.svg" }),
	})
	t.after(() => page.unmount())
	assert.match(page.text(), /not supported/)
	assert.equal(page.node("Image"), undefined)
	assert.equal(page.node("iframe"), undefined)
	assert.equal(page.blobs.length, 0)
	assert.equal(page.requests.length, 1)
	assert.equal(page.button("Download payment proof").props.disabled, true)
})

for (const type of ["image/svg+xml", "text/html", "application/javascript", "__proto__"]) {
	test(`${type} is rejected as an ordinary payment proof`, async t => {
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
		assert.equal(page.button("Download payment proof").props.disabled, true)
		assert.match(page.text(), /could not be verified|incomplete/)
	}
})

test("switching source aborts a late metadata response before it can request stale content", async t => {
	const old = deferred()
	const page = await mount({
		request: url => (url.endsWith("/42/payment-proof") ? old.promise : undefined),
	})
	t.after(() => page.unmount())
	await page.props({ bookSourceId: 43 })
	assert.equal(page.requests[0].signal.aborted, true)
	old.resolve(json(metadata()))
	await page.flush()
	assert.ok(!page.requests.some(item => item.url.endsWith("/42/payment-proof/content")))
	assert.equal(page.blobs.length, 1)
})

test("late binary content cannot replace a new source and disposed URLs are revoked", async t => {
	const old = deferred()
	const page = await mount({
		request: url => (url.endsWith("/42/payment-proof/content") ? old.promise : undefined),
	})
	t.after(() => page.unmount())
	const oldRequest = page.requests.at(-1)
	await page.props({ bookSourceId: 43 })
	assert.equal(oldRequest.signal.aborted, true)
	old.resolve(content("application/pdf", "old file"))
	await page.flush()
	assert.equal(page.blobs.length, 1)
	const staleDownload = page.button("Download payment proof").props.onClick
	await page.props({ bookSourceId: 44 })
	staleDownload()
	assert.equal(page.downloads.length, 0)
	assert.ok(page.revoked.includes(page.blobs[0].url))
	const currentDownload = page.button("Download payment proof").props.onClick
	page.unmount()
	currentDownload()
	assert.equal(page.downloads.length, 0)
	assert.deepEqual(
		page.revoked,
		page.blobs.map(item => item.url)
	)
	assert.equal(page.updatesAfterUnmount, 0)
})

test("Refresh retries GETs without uploads, payment creation or financial writes", async t => {
	let unavailable = true
	const page = await mount({ request: () => (unavailable ? { ok: false } : undefined) })
	t.after(() => page.unmount())
	assert.match(page.text(), /Unable to load/)
	unavailable = false
	await page.click("Refresh")
	assert.ok(page.node("iframe"))
	assert.ok(page.requests.every(item => item.method === "GET" && !item.body))
})

test("Cash Disbursements wrapper explicitly selects the payment-proof document kind", () => {
	const module = { exports: {} }
	const jsx = (type, props) => ({ type, props })
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(
					root,
					"apps/web/features/looseleaf-books/components/payment-proof-attachment-viewer.tsx"
				),
				"utf8"
			),
			{
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}
		).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "./supplier-invoice-attachment-viewer")
					return { SupplierInvoiceAttachmentViewer: "AttachmentViewer" }
				throw new Error(`Unexpected payment proof wrapper import: ${name}`)
			},
		}
	)
	const result = module.exports.PaymentProofAttachmentViewer({ bookSourceId: 77 })
	assert.equal(result.type, "AttachmentViewer")
	assert.equal(result.props.bookSourceId, 77)
	assert.equal(result.props.documentKind, "payment-proof")
})

test("switching document kind aborts pending proof metadata before it can load stale content", async t => {
	const old = deferred()
	const page = await mount({
		request: url => (url.endsWith("/42/payment-proof") ? old.promise : undefined),
	})
	t.after(() => page.unmount())
	await page.props({ documentKind: "supplier-invoice" })
	assert.equal(page.requests[0].signal.aborted, true)
	old.resolve(json(metadata()))
	await page.flush()
	assert.equal(
		page.requests.some(item => item.url.endsWith("/42/payment-proof/content")),
		false
	)
	assert.ok(
		page.requests.some(
			item =>
				item.url ===
				"/api/v1/looseleaf-books/purchases/source-documents/42/supplier-invoice/content"
		)
	)
	assert.equal(page.blobs.length, 1)
	assert.equal(page.button("Download supplier invoice").props.disabled, false)
})

test("switching document kind revokes the prior URL and invalidates its download handler", async t => {
	const page = await mount()
	t.after(() => page.unmount())
	const oldDownload = page.button("Download payment proof").props.onClick
	const oldUrl = page.blobs[0].url
	await page.props({ documentKind: "supplier-invoice" })
	oldDownload()
	assert.equal(page.downloads.length, 0)
	assert.ok(page.revoked.includes(oldUrl))
	await page.click("Download supplier invoice")
	assert.equal(page.downloads[0].href, page.blobs[1].url)
})

test("unmounting aborts in-flight proof content without allocating URLs or updating state", async () => {
	const pending = deferred()
	const page = await mount({
		request: url => (url.endsWith("/content") ? pending.promise : undefined),
	})
	const request = page.requests.at(-1)
	page.unmount()
	assert.equal(request.signal.aborted, true)
	pending.resolve(content())
	await page.flush()
	assert.equal(page.blobs.length, 0)
	assert.equal(page.updatesAfterUnmount, 0)
})

const helperModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/features/accounts-payable/lib/payment-proof-attachment.ts"),
			"utf8"
		),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module: helperModule, exports: helperModule.exports, File, FormData, fetch, WeakMap, Error }
)
const {
	MAX_PAYMENT_PROOF_BYTES,
	validatePaymentProofFile,
	paymentProofMimeType,
	createPaymentProofAttachmentUploader,
} = helperModule.exports
const proofKey = "companies/company-a/payment-proofs/11111111-1111-4111-8111-111111111111.tif"
const acknowledgment = (size, key = proofKey) => ({
	key,
	url: `/upload/file?key=${encodeURIComponent(key)}`,
	size,
})
const response = payload => new Response(JSON.stringify(payload))

test("proof validation accepts PDF, PNG, JPG, WebP and TIFF through the shared 5 MiB boundary", () => {
	assert.equal(MAX_PAYMENT_PROOF_BYTES, 5 * 1024 * 1024)
	for (const type of ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/tiff"])
		assert.equal(
			validatePaymentProofFile({ name: "bank-proof", type, size: MAX_PAYMENT_PROOF_BYTES }),
			null
		)
	for (const [name, type, expected] of [
		["proof.PDF", "", "application/pdf"],
		["proof.PNG", "application/octet-stream", "image/png"],
		["proof.jpg", "image/jpg", "image/jpeg"],
		["proof.JPEG", "", "image/jpeg"],
		["proof.WEBP", "", "image/webp"],
		["proof.tiff", "image/x-tiff", "image/tiff"],
		["proof.TIF", "application/octet-stream", "image/tiff"],
	]) {
		assert.equal(paymentProofMimeType({ name, type }), expected)
		assert.equal(validatePaymentProofFile({ name, type, size: 8 }), null)
	}
	assert.match(
		validatePaymentProofFile({ name: "proof.pdf", type: "application/pdf", size: 0 }),
		/empty/
	)
	assert.match(
		validatePaymentProofFile({
			name: "proof.pdf",
			type: "application/pdf",
			size: MAX_PAYMENT_PROOF_BYTES + 1,
		}),
		/5 MB/
	)
	for (const type of [
		"image/svg+xml",
		"text/html",
		"application/javascript",
		"image/heic",
		"__proto__",
		"",
	])
		assert.match(validatePaymentProofFile({ name: "proof.exe", type, size: 8 }), /PDF, JPG, PNG/)
})

test("proof upload preserves original bytes and normalizes TIFF MIME while reusing acknowledged uploads", async () => {
	const bytes = Uint8Array.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0])
	const file = new File([bytes], "bank-slip.tiff", { type: "image/x-tiff", lastModified: 123 })
	const requests = []
	const upload = createPaymentProofAttachmentUploader(async (url, options) => {
		requests.push({ url, options })
		const sent = options.body.get("file")
		assert.equal(sent.name, file.name)
		assert.equal(sent.type, "image/tiff")
		assert.equal(sent.lastModified, file.lastModified)
		assert.deepEqual(new Uint8Array(await sent.arrayBuffer()), bytes)
		return response(acknowledgment(file.size))
	})
	const [first, concurrent] = await Promise.all([upload(file), upload(file)])
	assert.equal(first, concurrent)
	assert.equal(await upload(file), first)
	assert.equal(requests.length, 1)
	assert.equal(requests[0].url, "/upload/single?folder=payment-proofs")
	assert.equal(requests[0].options.method, "POST")
	assert.equal(first.key, proofKey)
	assert.equal(first.fileName, file.name)
	assert.equal(first.mimeType, "image/tiff")
	assert.equal(first.size, bytes.length)
})

test("invalid proof is rejected before making any network request", async () => {
	let requests = 0
	const upload = createPaymentProofAttachmentUploader(async () => {
		requests++
		throw new Error("Unexpected upload")
	})
	for (const file of [
		new File(["<svg />"], "proof.svg", { type: "image/svg+xml" }),
		new File([], "empty.pdf", { type: "application/pdf" }),
	])
		await assert.rejects(upload(file), /Upload payment proof|empty/)
	assert.equal(requests, 0)
})

test("a failed or unacknowledged upload can retry the same selected File", async () => {
	const file = new File(["original"], "proof.tiff", { type: "image/tiff" })
	for (const failure of [
		() =>
			new Response(JSON.stringify({ error: { message: "Storage unavailable" } }), { status: 503 }),
		() => response({ ...acknowledgment(file.size), size: file.size - 1 }),
		() => new Response("not json"),
	]) {
		let requests = 0
		const upload = createPaymentProofAttachmentUploader(async () =>
			++requests === 1 ? failure() : response(acknowledgment(file.size))
		)
		await assert.rejects(upload(file), /Storage unavailable|could not be confirmed/)
		assert.equal((await upload(file)).key, proofKey)
		assert.equal(requests, 2)
	}
})

test("different File objects never reuse another selected proof's upload acknowledgment", async () => {
	let requests = 0
	const upload = createPaymentProofAttachmentUploader(async (_url, options) => {
		requests++
		return response(acknowledgment(options.body.get("file").size))
	})
	await upload(new File(["original"], "proof.tiff", { type: "image/tiff" }))
	await upload(new File(["original"], "proof.tiff", { type: "image/tiff" }))
	assert.equal(requests, 2)
})

test("only a company payment-proofs UUID-v4 key, canonical URL and exact size are acknowledged", async () => {
	const file = new File(["original"], "proof.tiff", { type: "image/tiff" })
	const invalidKeys = [
		proofKey.replace("company-a", ""),
		proofKey.replace("company-a", "company.a"),
		proofKey.replace("payment-proofs", "supplier-invoices"),
		proofKey.replace(
			"11111111-1111-4111-8111-111111111111",
			"111111111111411181111111111111111111"
		),
		proofKey.replace("-4111-", "-1111-"),
		proofKey.replace("-8111-", "-1111-"),
		proofKey.replace(".tif", ".svg"),
		`../${proofKey}`,
	]
	const invalid = [
		...invalidKeys.map(key => acknowledgment(file.size, key)),
		{ ...acknowledgment(file.size), url: "https://untrusted.example/proof" },
		{ ...acknowledgment(file.size), url: `${acknowledgment(file.size).url}&extra=1` },
		{ ...acknowledgment(file.size), size: String(file.size) },
		{ ...acknowledgment(file.size), size: file.size - 1 },
		null,
		{},
	]
	for (const payload of invalid) {
		const upload = createPaymentProofAttachmentUploader(async () => response(payload))
		await assert.rejects(upload(file), /could not be confirmed/, JSON.stringify(payload))
	}
})
