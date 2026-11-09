import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const React = require("react")
const ts = require("typescript")
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
function deferred() {
	let resolve
	const promise = new Promise(yes => {
		resolve = yes
	})
	return { promise, resolve }
}
function hooks() {
	const slots = []
	let index = 0
	let pending = []
	const same = (left, right) =>
		left &&
		right &&
		left.length === right.length &&
		left.every((value, at) => Object.is(value, right[at]))
	return {
		begin() {
			index = 0
		},
		useState(initial) {
			const at = index++
			if (!slots[at]) slots[at] = { value: typeof initial === "function" ? initial() : initial }
			return [
				slots[at].value,
				value => {
					slots[at].value = typeof value === "function" ? value(slots[at].value) : value
				},
			]
		},
		useRef(initial) {
			const at = index++
			if (!slots[at]) slots[at] = { current: initial }
			return slots[at]
		},
		useMemo(factory, deps) {
			const at = index++
			if (!slots[at] || !same(slots[at].deps, deps)) slots[at] = { deps, value: factory() }
			return slots[at].value
		},
		useCallback(callback, deps) {
			return this.useMemo(() => callback, deps)
		},
		useEffect(callback, deps) {
			const at = index++
			if (slots[at] && same(slots[at].deps, deps)) return
			const previous = slots[at]
			slots[at] = { deps }
			pending.push(() => {
				previous?.cleanup?.()
				slots[at].cleanup = callback()
			})
		},
		flush() {
			const current = pending
			pending = []
			current.forEach(run => run())
		},
		unmount() {
			slots.forEach(slot => slot.cleanup?.())
		},
	}
}
function elements(tree, predicate) {
	const found = []
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk)
		if (!React.isValidElement(node)) return
		if (predicate(node)) found.push(node)
		walk(node.props.children)
	}
	walk(tree)
	return found
}
function text(node) {
	if (Array.isArray(node)) return node.map(text).join("")
	if (React.isValidElement(node)) return text(node.props.children)
	return typeof node === "string" || typeof node === "number" ? String(node) : ""
}
function result(overrides = {}) {
	return {
		documentType: "invoices",
		sourceFile: { name: "invoice.jpg", contentType: "image/jpeg", size: 5, key: "ocr/test.jpg" },
		fields: {
			invoice_number: { value: "INV-101", confidence: 98, source: "text" },
			document_date: { value: "2026-11-09", confidence: 98, source: "text" },
			total_amount_due: { value: "100", confidence: 98, source: "text" },
		},
		tables: [],
		extractedText: "INV-101",
		overallConfidence: 98,
		warnings: [],
		...overrides,
	}
}
function fixture({ ready = true, permission, response, capture, lineWarnings = [] } = {}) {
	const runtime = hooks()
	const requests = []
	const permissions = []
	const scans = []
	const captures = []
	const applied = []
	const changes = []
	const revoked = []
	const timers = new Map()
	let stopped = 0
	let previousRefs = []
	const stream = { getTracks: () => [{ stop: () => stopped++ }] }
	const video = {
		readyState: 2,
		videoWidth: 1440,
		videoHeight: 1080,
		srcObject: null,
		play: async () => {},
	}
	const image = new File(["image"], "invoice-camera.jpg", { type: "image/jpeg" })
	const container = ({ children }) => React.createElement("div", null, children)
	const Button = ({ children }) => React.createElement("button", null, children)
	const modules = {
		"react": Object.fromEntries(
			["useState", "useRef", "useMemo", "useCallback", "useEffect"].map(name => [
				name,
				runtime[name].bind(runtime),
			])
		),
		"react/jsx-runtime": require("react/jsx-runtime"),
		"@hugeicons/core-free-icons": {},
		"@hugeicons/react": { HugeiconsIcon: container },
		"@/core/components/ui/button": { Button },
		"@/core/components/ui/badge": { Badge: container },
		"@/core/components/ui/dialog": Object.fromEntries(
			[
				"Dialog",
				"DialogContent",
				"DialogDescription",
				"DialogFooter",
				"DialogHeader",
				"DialogTitle",
			].map(name => [name, container])
		),
		"@/core/components/ui/input": { Input: container },
		"@/core/components/ui/label": { Label: container },
		"@/core/components/ui/textarea": { Textarea: container },
		"../lib/ocr-client": {
			invoiceOcrReviewFields: value => Object.entries(value.fields),
			isInvoiceOcrReadyForAutoApply: () => ready,
			isOcrResult: value => Boolean(value && typeof value === "object" && value.fields),
			ocrErrorMessage: value => value?.message ?? "Could not read invoice.",
			validateOcrFile: file => (file.size ? null : "This file is empty."),
		},
		"../lib/ocr-upload": {
			async uploadOcrDocument(type, file, signal, onProgress) {
				const options = { file, signal, onProgress }
				requests.push({ type, options })
				onProgress?.({ phase: "uploading", percent: 0 })
				onProgress?.({ phase: "reading", percent: 100 })
				const reply = response
					? await response(type, options)
					: { ok: true, json: async () => result() }
				const payload = await reply.json()
				if (!reply.ok)
					throw Object.assign(new Error(payload.message || "Could not read invoice."), {
						status: reply.status,
					})
				return payload
			},
		},
		"../lib/invoice-ocr-mapping": {
			invoiceOcrLineReviewMessages: () => lineWarnings,
		},
		"../lib/live-camera": {
			captureCameraFrame: async (...args) => {
				captures.push(args)
				return capture ? capture.promise : image
			},
			createCameraFrameSampler: () => () => null,
			startLiveCameraScanner(options) {
				const scan = {
					options,
					stops: 0,
					stop() {
						scan.stops++
					},
				}
				scans.push(scan)
				return scan
			},
		},
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(
					root,
					"apps/web/features/source-document-ocr/components/source-document-ocr-dialog.tsx"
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
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected OCR dialog dependency: ${name}`)
			},
			navigator: {
				mediaDevices: {
					getUserMedia: async constraints => {
						permissions.push(constraints)
						return permission ? permission.promise : stream
					},
				},
			},
			window: {
				setTimeout: callback => {
					const id = Symbol()
					timers.set(id, callback)
					return id
				},
				clearTimeout: id => timers.delete(id),
			},
			URL: {
				createObjectURL: () => "blob:invoice-test",
				revokeObjectURL: value => revoked.push(value),
			},
			FormData,
			File,
			AbortController,
			DOMException,
			Error,
			TypeError,
			performance,
			fetch: () =>
				assert.fail(
					"The dialog must delegate to the small-part transport, not send multipart files."
				),
		}
	)
	const props = {
		type: "invoices",
		open: true,
		autoApply: true,
		onApply: (...args) => applied.push(args),
		onOpenChange: value => {
			changes.push(value)
			props.open = value
		},
	}
	let tree
	const render = (next = {}) => {
		Object.assign(props, next)
		runtime.begin()
		tree = module.exports.SourceDocumentOcrDialog(props)
		const attached = elements(tree, node => node.props.ref).map(node => ({
			ref: node.props.ref,
			value: node.type === "video" ? video : { click() {} },
		}))
		for (const ref of previousRefs) if (!attached.some(item => item.ref === ref)) ref.current = null
		for (const item of attached) item.ref.current = item.value
		previousRefs = attached.map(item => item.ref)
		runtime.flush()
		return tree
	}
	const button = name => elements(tree, node => node.type === Button && text(node) === name)[0]
	const press = name => {
		const found = button(name)
		assert.ok(found, `Missing button ${name}`)
		found.props.onClick()
	}
	return {
		applied,
		changes,
		requests,
		permissions,
		scans,
		captures,
		stream,
		image,
		timers,
		revoked,
		video,
		render,
		press,
		button,
		get tree() {
			return tree
		},
		get stopped() {
			return stopped
		},
		async camera() {
			render()
			press("Start camera")
			render()
			await settle()
			elements(tree, node => node.type === "video")[0].props.onLoadedData()
			render()
		},
		upload(file = image) {
			elements(tree, node => node.type === "input" && node.props.type === "file")[0].props.onChange(
				{ target: { files: [file], value: "invoice.jpg" } }
			)
		},
		unmount: () => runtime.unmount(),
	}
}

test("camera permission is requested only after Start camera, then scanning needs no capture click", async () => {
	const f = fixture()
	f.render()
	assert.equal(f.permissions.length, 0)
	await f.camera()
	assert.equal(f.permissions.length, 1)
	assert.equal(f.permissions[0].audio, false)
	assert.equal(f.permissions[0].video.facingMode.ideal, "environment")
	assert.equal(f.video.srcObject, f.stream)
	assert.equal(f.scans.length, 1)
	assert.ok(f.button("Capture invoice"))
	f.unmount()
})

test("a confident automatic result fills once, closes and releases the camera", async () => {
	const f = fixture()
	await f.camera()
	const scan = f.scans[0]
	assert.equal(scan.options.onResult(result(), f.image, 385), true)
	assert.equal(f.applied.length, 1)
	assert.equal(f.applied[0][1], f.image)
	assert.equal(f.changes.at(-1), false)
	assert.ok(f.stopped)
	assert.equal(f.video.srcObject, null)
	scan.options.onResult(result(), f.image, 400)
	assert.equal(f.applied.length, 1)
	f.render()
	f.unmount()
})

test("uncertain and existing-form scans stop for explicit review rather than auto-filling", async () => {
	for (const [ready, autoApply] of [
		[false, true],
		[true, false],
	]) {
		const f = fixture({ ready })
		f.render({ autoApply })
		await f.camera()
		f.scans[0].options.onResult(result(), f.image, 1500)
		f.render()
		assert.equal(f.applied.length, 0)
		assert.ok(f.stopped)
		assert.equal(f.button("Use extracted data").props.disabled, false)
		assert.match(text(f.tree), /Last recognition: 1.5 s/)
		const apply = f.button("Use extracted data").props.onClick
		apply()
		apply()
		assert.equal(f.applied.length, 1)
		f.unmount()
	}
})

test("blank automatic results keep scanning without applying or stopping the stream", async () => {
	const f = fixture()
	await f.camera()
	assert.equal(f.scans[0].options.onResult(result({ fields: {}, tables: [] }), f.image, 100), false)
	assert.equal(f.applied.length, 0)
	assert.equal(f.stopped, 0)
	f.unmount()
})

test("closing while camera permission is pending stops a late stream and never starts OCR", async () => {
	const permission = deferred()
	const f = fixture({ permission })
	f.render()
	f.press("Start camera")
	f.render()
	f.press("Close camera")
	permission.resolve(f.stream)
	await settle()
	assert.ok(f.stopped)
	assert.equal(f.scans.length, 0)
	assert.equal(f.applied.length, 0)
	f.render()
	f.unmount()
})

test("close, document-type change and unmount suppress an in-flight camera result", async () => {
	for (const action of ["close", "type", "unmount"]) {
		const f = fixture()
		await f.camera()
		const scan = f.scans[0]
		if (action === "close") {
			f.press("Close camera")
			f.render()
		}
		if (action === "type") {
			f.render({ type: "purchase-invoices" })
			f.render()
		}
		if (action === "unmount") f.unmount()
		scan.options.onResult(result(), f.image, 500)
		assert.equal(f.applied.length, 0, action)
		assert.ok(scan.stops, action)
		assert.ok(f.stopped, action)
		assert.equal(f.permissions.length, 1, "type changes do not reopen the camera")
		if (action !== "unmount") f.unmount()
	}
})

test("camera permission denial preserves an accessible upload fallback", async () => {
	const permission = { promise: Promise.reject(new DOMException("Denied", "NotAllowedError")) }
	const f = fixture({ permission })
	f.render()
	f.press("Start camera")
	f.render()
	await settle()
	f.render()
	assert.match(text(f.tree), /Camera permission was denied/)
	assert.ok(f.button("Upload invoice"))
	assert.equal(f.scans.length, 0)
	f.unmount()
})

test("a successful upload fills a new empty draft once and preserves review when autoApply is false", async () => {
	for (const autoApply of [true, false]) {
		const f = fixture()
		f.render({ autoApply })
		f.upload()
		await settle()
		f.render()
		assert.equal(f.requests.length, 1)
		assert.equal(f.requests[0].type, "invoices")
		assert.equal(f.requests[0].options.file.name, f.image.name)
		assert.equal(f.applied.length, autoApply ? 1 : 0)
		if (!autoApply) assert.equal(f.button("Use extracted data").props.disabled, false)
		assert.equal(f.timers.size, 0)
		f.unmount()
	}
})

test("uploading while the camera is active cancels automatic scanning and releases its tracks", async () => {
	const f = fixture()
	await f.camera()
	const scan = f.scans[0]
	f.upload()
	await settle()
	f.render()
	assert.ok(scan.stops)
	assert.ok(f.stopped)
	assert.equal(f.applied.length, 1)
	scan.options.onResult(result(), f.image, 200)
	assert.equal(f.applied.length, 1)
	f.unmount()
})

test("manual capture remains available and uses the same safe auto-fill policy", async () => {
	const f = fixture()
	await f.camera()
	f.press("Capture invoice")
	await settle()
	f.render()
	assert.equal(f.requests.length, 1)
	assert.equal(f.applied.length, 1)
	assert.ok(f.stopped)
	f.unmount()
})

test("late uploaded results are aborted and discarded after dialog close", async () => {
	const response = deferred()
	const f = fixture({ response: () => response.promise })
	f.render()
	f.upload()
	f.press("Cancel")
	f.render()
	assert.equal(f.requests[0].options.signal.aborted, true)
	response.resolve({ ok: true, json: async () => result() })
	await settle()
	f.render()
	assert.equal(f.applied.length, 0)
	assert.equal(f.timers.size, 0)
	f.unmount()
})

test("review shows the measured duration and response-provided recognition method", async () => {
	for (const [extractionMethod, label] of [
		["pdf-text", "PDF text"],
		["paddleocr", "Image recognition"],
	]) {
		const f = fixture({
			ready: false,
			response: async () => ({ ok: true, json: async () => result({ extractionMethod }) }),
		})
		f.render()
		f.upload()
		await settle()
		f.render()
		assert.match(text(f.tree), /Last recognition: [\d.]+ s/)
		assert.ok(text(f.tree).includes(label))
		assert.match(text(f.tree), /Processing time depends on the image and connection/)
		f.unmount()
	}
})

test("camera opens a dedicated full viewport layout with an inline uncropped video", async () => {
	const f = fixture()
	await f.camera()
	const popup = elements(f.tree, node => node.props["data-invoice-camera"] === "true")[0]
	assert.ok(popup)
	assert.equal(popup.props.showCloseButton, false)
	const video = elements(f.tree, node => node.type === "video")[0]
	assert.equal(video.props.playsInline, true)
	assert.match(video.props.className, /object-contain/)
	assert.ok(video.props.onLoadedMetadata && video.props.onCanPlay && video.props.onPlaying)
	assert.equal(f.button("Capture invoice").props.disabled, false)
	assert.ok(!f.button("Start camera"), "the scrolling editor is replaced while scanning")
	f.unmount()
})

test("ready video starts scanning after play without waiting for a loadeddata event", async () => {
	const f = fixture()
	f.render()
	f.press("Start camera")
	f.render()
	await settle()
	f.render()
	assert.equal(f.scans.length, 1)
	f.unmount()
})

test("one weak automatic field stays in the camera and can be explicitly reviewed", async () => {
	const f = fixture({ ready: false })
	await f.camera()
	const partial = result({
		fields: { invoice_number: { value: "123", confidence: 40, source: "text" } },
	})
	assert.equal(f.scans[0].options.onResult(partial, f.image, 100), false)
	f.render()
	assert.equal(f.applied.length, 0)
	assert.equal(f.stopped, 0)
	f.press("Review captured details")
	f.render()
	assert.ok(f.stopped)
	assert.equal(f.button("Use extracted data").props.disabled, false)
	f.unmount()
})

test("manual capture can replace an automatic read, guards rapid taps and shows processing", async () => {
	const capture = deferred()
	const response = deferred()
	const f = fixture({ capture, response: () => response.promise })
	await f.camera()
	const scan = f.scans[0]
	scan.options.onStatus({ phase: "reading", message: "Reading invoice…" })
	f.render()
	assert.equal(f.button("Capture invoice").props.disabled, false)
	f.press("Capture invoice")
	f.press("Capture invoice")
	assert.equal(f.captures.length, 1)
	assert.ok(scan.stops)
	capture.resolve(f.image)
	await settle()
	f.render()
	assert.equal(f.requests.length, 1)
	assert.ok(f.stopped)
	assert.match(text(f.tree), /Reading names, line items, and totals/)
	assert.ok(f.button("Retake photo"))
	assert.ok(elements(f.tree, node => node.props["data-invoice-camera"] === "true").length)
	scan.options.onResult(result(), f.image, 200)
	assert.equal(f.applied.length, 0, "cancelled automatic result stays discarded")
	response.resolve({ ok: true, json: async () => result() })
	await settle()
	f.render()
	assert.equal(f.applied.length, 1)
	f.unmount()
})

test("a captured image read failure stays visible full screen and retries the same image", async () => {
	let attempts = 0
	const f = fixture({
		ready: false,
		response: async () =>
			++attempts === 1
				? {
						ok: false,
						status: 422,
						json: async () => ({ message: "No readable text found. Retake in better light." }),
					}
				: { ok: true, json: async () => result() },
	})
	await f.camera()
	f.press("Capture invoice")
	await settle()
	f.render()
	assert.match(text(f.tree), /No readable text found/)
	assert.ok(f.button("Retake photo"))
	assert.ok(f.button("Upload invoice"))
	f.press("Retry reading")
	await settle()
	f.render()
	assert.equal(f.requests.length, 2)
	assert.equal(f.requests[0].options.file.name, f.requests[1].options.file.name)
	assert.ok(f.button("Use extracted data"))
	assert.equal(f.applied.length, 0)
	f.unmount()
})

test("retake aborts the current photo read and discards its late result", async () => {
	const response = deferred()
	const f = fixture({ response: () => response.promise })
	await f.camera()
	f.press("Capture invoice")
	await settle()
	f.render()
	f.press("Retake photo")
	f.render()
	await settle()
	f.render()
	assert.equal(f.requests[0].options.signal.aborted, true)
	assert.equal(f.permissions.length, 2)
	response.resolve({ ok: true, json: async () => result() })
	await settle()
	f.render()
	assert.equal(f.applied.length, 0)
	assert.ok(f.button("Capture invoice"))
	f.unmount()
})

test("failed explicit capture clears a cancelled automatic reading indicator", async () => {
	const f = fixture({
		capture: { promise: Promise.reject(new Error("Photo encoding failed. Try again.")) },
	})
	await f.camera()
	f.scans[0].options.onStatus({ phase: "reading", message: "Reading invoice…" })
	f.render()
	f.press("Capture invoice")
	await settle()
	f.render()
	assert.match(text(f.tree), /Photo encoding failed/)
	assert.ok(!text(f.tree).includes("Scanning invoice"), "old automatic loading overlay must end")
	assert.equal(f.button("Capture invoice").props.disabled, false)
	assert.equal(f.requests.length, 0)
	f.unmount()
})

test("upload after camera denial clears stale camera errors while the file is processed", async () => {
	const response = deferred()
	const f = fixture({
		permission: { promise: Promise.reject(new DOMException("Denied", "NotAllowedError")) },
		response: () => response.promise,
	})
	f.render()
	f.press("Start camera")
	f.render()
	await settle()
	f.render()
	assert.match(text(f.tree), /Camera permission was denied/)
	f.upload()
	f.render()
	assert.ok(!text(f.tree).includes("Camera permission was denied"))
	assert.match(text(f.tree), /Reading names, line items, and totals/)
	response.resolve({ ok: true, json: async () => result() })
	await settle()
	f.unmount()
})

test("one scan state covers transfer and recognition without a separate upload step or fake completion percentage", async () => {
	const reply = deferred()
	const f = fixture({ response: () => reply.promise })
	f.render()
	f.upload()
	const request = f.requests[0]
	f.render()
	assert.match(text(f.tree), /Scanning invoice/)
	assert.match(text(f.tree), /Reading names, line items, and totals/)
	assert.doesNotMatch(text(f.tree), /Uploading invoice|Sending the scan|\d+%/)
	f.press("Cancel")
	f.render()
	assert.equal(request.options.signal.aborted, true)
	assert.doesNotMatch(text(f.tree), /Scanning invoice/)
	reply.resolve({ ok: true, json: async () => result() })
	await settle()
	f.render()
	assert.equal(f.applied.length, 0)
	f.unmount()
})

test("uncertain line-item warnings remain visible and travel with an explicitly reviewed result", async () => {
	const warning = "Review the source line discount before saving."
	const f = fixture({
		ready: false,
		lineWarnings: [warning, warning],
		response: async () => ({ ok: true, json: async () => result({ warnings: [warning] }) }),
	})
	f.render()
	f.upload()
	await settle()
	f.render()
	assert.match(text(f.tree), /Review the source line discount before saving/)
	assert.equal(f.applied.length, 0)
	f.press("Use extracted data")
	assert.deepEqual(Array.from(f.applied[0][0].warnings), [warning])
	f.unmount()
})

test("responsive review keeps one editable value per field and preserves missing amounts until reviewed", async () => {
	const original = result({
		fields: {
			customer_name: { value: "CABANOAN", confidence: 75, source: "text" },
			total_amount_due: { value: "2214", confidence: 95, source: "text" },
		},
		tables: [
			{
				headers: ["Description", "Quantity", "Unit Price", "Amount"],
				rows: [["Meat", "", "177", "531"]],
			},
		],
	})
	const f = fixture({
		ready: false,
		response: async () => ({ ok: true, json: async () => original }),
	})
	f.render()
	f.upload()
	await settle()
	f.render()
	assert.equal(
		elements(f.tree, node => node.props["data-ocr-review-group"] === "Customer").length,
		1
	)
	assert.equal(
		elements(f.tree, node => node.props["data-ocr-review-group"] === "Printed amounts").length,
		1
	)
	assert.equal(elements(f.tree, node => node.props["data-ocr-line-card"] === "").length, 1)
	const quantityInputs = elements(
		f.tree,
		node => node.props["aria-label"] === "Table 1, row 1, Quantity"
	)
	assert.equal(quantityInputs.length, 1, "mobile cards and desktop rows share one editable control")
	assert.equal(quantityInputs[0].props.value, "", "unread quantity is never presented as zero")
	quantityInputs[0].props.onChange({ target: { value: "3" } })
	f.render()
	const customer = elements(f.tree, node => node.props.id === "ocr-field-customer_name")
	assert.equal(customer.length, 1)
	customer[0].props.onChange({ target: { value: "CABANOAN LEONARD" } })
	f.render()
	f.press("Use extracted data")
	assert.equal(f.applied[0][0].tables[0].rows[0][1], "3")
	assert.equal(f.applied[0][0].fields.customer_name.value, "CABANOAN LEONARD")
	assert.equal(
		original.tables[0].rows[0][1],
		"",
		"review edits do not mutate the recognized source"
	)
	f.unmount()
})
