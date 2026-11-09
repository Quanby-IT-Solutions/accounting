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
		fields: { invoice_number: { value: "INV-101", confidence: 98, source: "text" } },
		tables: [],
		extractedText: "INV-101",
		overallConfidence: 98,
		warnings: [],
		...overrides,
	}
}
function fixture({ ready = true, permission, response } = {}) {
	const runtime = hooks()
	const requests = []
	const permissions = []
	const scans = []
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
		"../lib/live-camera": {
			captureCameraFrame: async () => image,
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
			fetch: async (url, options) => {
				requests.push({ url, options })
				return response ? response(url, options) : { ok: true, json: async () => result() }
			},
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
	assert.ok(f.button("Capture photo manually"))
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
	f.press("Cancel")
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
		assert.equal(f.requests[0].url, "/api/ocr/source-document?type=invoices")
		assert.equal(f.requests[0].options.body.get("file").name, f.image.name)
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
	f.press("Capture photo manually")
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
