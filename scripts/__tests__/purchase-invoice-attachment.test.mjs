import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/features/accounts-payable/lib/supplier-invoice-attachment.ts"),
			"utf8"
		),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module, exports: module.exports, File, FormData, fetch, WeakMap, Error }
)
const { validateSupplierInvoiceFile, createSupplierInvoiceAttachmentUploader } = module.exports
const key = "companies/company-a/supplier-invoices/11111111-1111-4111-8111-111111111111.tif"
const success = size =>
	new Response(JSON.stringify({ key, url: `/upload/file?key=${encodeURIComponent(key)}`, size }), {
		status: 200,
	})

test("purchase originals share the backend's 5 MiB limit and accepted file types", () => {
	for (const type of ["image/png", "image/jpeg", "image/webp", "image/tiff", "application/pdf"])
		assert.equal(
			validateSupplierInvoiceFile({ name: "invoice", type, size: 5 * 1024 * 1024 }),
			null
		)
	assert.equal(validateSupplierInvoiceFile({ name: "scan.TIFF", type: "", size: 8 }), null)
	assert.match(
		validateSupplierInvoiceFile({
			name: "invoice.pdf",
			type: "application/pdf",
			size: 5 * 1024 * 1024 + 1,
		}),
		/5 MB/
	)
	assert.match(
		validateSupplierInvoiceFile({ name: "invoice.pdf", type: "application/pdf", size: 0 }),
		/empty/
	)
	for (const type of ["image/svg+xml", "image/heic", "text/html"])
		assert.match(
			validateSupplierInvoiceFile({ name: "invoice.png", type, size: 8 }),
			/PDF, JPG, PNG/
		)
})

test("acknowledged original uploads are reused across concurrent and later record-save retries", async () => {
	const bytes = Uint8Array.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0])
	const original = new File([bytes], "scan.tiff", { type: "image/x-tiff" })
	const calls = []
	const upload = createSupplierInvoiceAttachmentUploader(async (url, options) => {
		calls.push({ url, options })
		const sent = options.body.get("file")
		assert.equal(sent.type, "image/tiff")
		assert.equal(sent.name, original.name)
		assert.deepEqual(new Uint8Array(await sent.arrayBuffer()), bytes)
		return success(bytes.length)
	})
	const [first, duplicate] = await Promise.all([upload(original), upload(original)])
	assert.equal(first, duplicate)
	assert.equal(await upload(original), first)
	assert.equal(calls.length, 1)
	assert.equal(calls[0].url, "/upload/single?folder=supplier-invoices")
	assert.equal(first.fileName, "scan.tiff")
	assert.equal(first.mimeType, "image/tiff")
	assert.equal(first.key, key)
})

test("an unsuccessful upload can be retried without a poisoned cached promise", async () => {
	const file = new File(["original"], "invoice.pdf", { type: "application/pdf" })
	let calls = 0
	const upload = createSupplierInvoiceAttachmentUploader(async () =>
		++calls === 1
			? new Response(JSON.stringify({ message: "Storage unavailable" }), { status: 503 })
			: success(file.size)
	)
	await assert.rejects(upload(file), /Storage unavailable/)
	assert.equal((await upload(file)).key, key)
	assert.equal(calls, 2)
})

test("a different selected original never reuses another file's acknowledged upload", async () => {
	let calls = 0
	const upload = createSupplierInvoiceAttachmentUploader(async (_url, options) => {
		calls++
		return success(options.body.get("file").size)
	})
	await upload(new File(["one"], "invoice.pdf", { type: "application/pdf" }))
	await upload(new File(["two"], "invoice.pdf", { type: "application/pdf" }))
	assert.equal(calls, 2)
})

test("unconfirmed size, purpose or URL is never linked as a saved supplier original", async () => {
	const file = new File(["original"], "invoice.pdf", { type: "application/pdf" })
	for (const invalid of [
		{ key, url: `/upload/file?key=${encodeURIComponent(key)}`, size: file.size - 1 },
		{ key: key.replace("supplier-invoices", "profile"), url: "anything", size: file.size },
		{ key, url: "https://untrusted.test/file", size: file.size },
	]) {
		const upload = createSupplierInvoiceAttachmentUploader(
			async () => new Response(JSON.stringify(invalid))
		)
		await assert.rejects(upload(file), /could not be confirmed/)
	}
})
