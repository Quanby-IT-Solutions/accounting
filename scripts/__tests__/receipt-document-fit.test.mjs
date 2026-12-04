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
		resolve(
			root,
			"apps/web/features/sales-invoice-official-receipt/components/receipt-document.tsx"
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
).outputText
function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
}
function fixture({
	width = 500,
	height = 400,
	contentWidth = 536,
	contentHeight = 880,
	fitToContainer = true,
} = {}) {
	const viewport = { clientWidth: width, clientHeight: height }
	const imageListeners = new Map(),
		fontListeners = new Map(),
		observers = [],
		states = [],
		deps = [],
		cleanups = []
	const content = {
		scrollWidth: contentWidth,
		offsetWidth: contentWidth,
		scrollHeight: contentHeight,
		offsetHeight: contentHeight,
		addEventListener: (name, callback, capture) => imageListeners.set(name, { callback, capture }),
		removeEventListener: name => imageListeners.delete(name),
	}
	let resolveFonts
	const fontReady = new Promise(resolve => (resolveFonts = resolve))
	const fonts = {
		ready: fontReady,
		addEventListener: (name, callback) => fontListeners.set(name, callback),
		removeEventListener: name => fontListeners.delete(name),
	}
	let cursor = 0,
		effectCursor = 0,
		effects = [],
		dirty = false,
		tree,
		mounted = true,
		lateUpdates = 0
	let props = { receipt: { marker: "whole-document-footer" }, template: {}, fitToContainer }
	const hooks = {
		useRef(initial) {
			const index = cursor++
			if (!(index in states)) states[index] = { current: initial }
			return states[index]
		},
		useState(initial) {
			const index = cursor++
			if (!(index in states)) states[index] = initial
			return [
				states[index],
				next => {
					if (!mounted) {
						lateUpdates++
						return
					}
					const value = typeof next === "function" ? next(states[index]) : next
					if (!Object.is(value, states[index])) {
						states[index] = value
						dirty = true
					}
				},
			]
		},
		useEffect(callback, next) {
			const index = effectCursor++
			if (!deps[index] || next.some((value, i) => !Object.is(value, deps[index][i]))) {
				deps[index] = next
				effects.push(() => {
					cleanups[index]?.()
					cleanups[index] = callback()
				})
			}
		},
	}
	const module = { exports: {} }
	const jsx = (type, props) => {
		if (props.ref) props.ref.current = props["data-slot"] ? viewport : content
		return { type, props }
	}
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		document: { fonts },
		ResizeObserver: class {
			constructor(callback) {
				this.callback = callback
				this.targets = []
				this.disconnected = false
				observers.push(this)
			}
			observe(target) {
				this.targets.push(target)
			}
			disconnect() {
				this.disconnected = true
			}
		},
		require(name) {
			if (name === "react") return hooks
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name === "../lib/receipt-template")
				return {
					RECEIPT_DOCUMENT_CSS: "",
					buildReceiptDocumentMarkup: receipt => `<article>${receipt.marker}</article>`,
				}
			throw new Error(`Unexpected fit import ${name}`)
		},
	})
	function render(next = {}) {
		props = { ...props, ...next }
		for (let pass = 0; pass < 8; pass++) {
			dirty = false
			cursor = effectCursor = 0
			tree = module.exports.ReceiptDocument(props)
			for (const effect of effects.splice(0)) effect()
			if (!dirty) break
		}
		return tree
	}
	const f = {
		viewport,
		content,
		observers,
		fontListeners,
		imageListeners,
		render,
		tree: () => tree,
		canvas: () =>
			nodes(tree).find(node => node.props.className?.includes("qb-receipt-responsive-canvas")),
		markup: () => nodes(tree).find(node => node.props.dangerouslySetInnerHTML),
		stage: () =>
			nodes(tree).find(node => node.props.className?.includes("qb-receipt-responsive-stage")),
		resize(target) {
			for (const observer of observers)
				if (!observer.disconnected && observer.targets.includes(target)) observer.callback()
			render()
		},
		async fontsReady() {
			resolveFonts()
			await Promise.resolve()
			render()
		},
		unmount() {
			mounted = false
			for (const cleanup of cleanups) cleanup?.()
		},
		lateUpdates: () => lateUpdates,
	}
	render()
	return f
}
function contained(f) {
	const stage = f.stage()
	assert.ok(stage.props.style.width <= f.viewport.clientWidth + 0.001)
	assert.ok(stage.props.style.height <= f.viewport.clientHeight + 0.001)
	const scale = Number(/^scale\((.*)\)$/.exec(f.canvas().props.style.transform)[1])
	assert.ok(f.content.scrollWidth * scale <= stage.props.style.width)
	assert.ok(f.content.scrollHeight * scale <= stage.props.style.height)
	assert.ok(Number.isFinite(scale) && scale >= 0)
	return scale
}

for (const bounds of [
	{ width: 800, height: 300 },
	{ width: 250, height: 800 },
	{ width: 1200, height: 2000 },
])
	test(`fit uses both viewport dimensions without clipping ${JSON.stringify(bounds)}`, () => {
		const f = fixture(bounds)
		const scale = contained(f)
		assert.equal(scale, Math.min(bounds.width / 538, bounds.height / 882))
		assert.match(f.markup().props.dangerouslySetInnerHTML.__html, /whole-document-footer/)
		assert.match(f.tree().props.className, /h-full.*min-h-0/)
		f.unmount()
	})

test("the entire long document fits rather than clipping to its first page", () => {
	const f = fixture({ height: 550, contentHeight: 2900 })
	assert.equal(contained(f), 550 / 2902)
	assert.match(f.markup().props.dangerouslySetInnerHTML.__html, /whole-document-footer/)
	assert.equal(f.canvas().props.style.height, undefined)
	f.unmount()
})

test("content ResizeObserver updates scale as invoice lines grow and shrink", () => {
	const f = fixture()
	assert.deepEqual(f.observers.at(-1).targets, [f.viewport, f.content])
	const initial = contained(f)
	f.content.scrollHeight = f.content.offsetHeight = 2400
	f.resize(f.content)
	assert.ok(contained(f) < initial)
	f.content.scrollHeight = f.content.offsetHeight = 880
	f.resize(f.content)
	assert.equal(contained(f), initial)
	f.unmount()
})

test("available width and height changes refit the same complete document", () => {
	const f = fixture()
	f.viewport.clientWidth = 220
	f.viewport.clientHeight = 600
	f.resize(f.viewport)
	assert.equal(contained(f), 220 / 538)
	f.viewport.clientWidth = 700
	f.viewport.clientHeight = 180
	f.resize(f.viewport)
	assert.equal(contained(f), 180 / 882)
	f.unmount()
})

test("image and font loading recalculate geometry and stale callbacks are disposed", async () => {
	const f = fixture()
	const observer = f.observers[0]
	f.content.scrollHeight = f.content.offsetHeight = 1500
	assert.equal(f.imageListeners.get("load").capture, true)
	f.imageListeners.get("load").callback()
	f.render()
	assert.equal(contained(f), 400 / 1502)
	f.content.scrollHeight = f.content.offsetHeight = 1900
	f.fontListeners.get("loadingdone")()
	f.render()
	assert.equal(contained(f), 400 / 1902)
	f.content.scrollHeight = f.content.offsetHeight = 2200
	await f.fontsReady()
	assert.equal(contained(f), 400 / 2202)
	f.unmount()
	observer.callback()
	assert.equal(f.lateUpdates(), 0)
	assert.equal(observer.disconnected, true)
	assert.equal(f.imageListeners.size, 0)
	assert.equal(f.fontListeners.size, 0)
})

test("new markup is measured immediately and disconnects the previous observer", () => {
	const f = fixture()
	const previous = f.observers[0]
	f.content.scrollHeight = f.content.offsetHeight = 1750
	f.render({ receipt: { marker: "updated-last-line" } })
	assert.equal(previous.disconnected, true)
	assert.equal(contained(f), 400 / 1752)
	assert.match(f.markup().props.dangerouslySetInnerHTML.__html, /updated-last-line/)
	f.unmount()
})

test("zero-size viewports recover without infinite scale or hidden document remainder", () => {
	const f = fixture({ width: 0, height: 0 })
	assert.equal(contained(f), 0)
	f.viewport.clientWidth = 500
	f.viewport.clientHeight = 400
	f.resize(f.viewport)
	assert.ok(contained(f) > 0)
	f.unmount()
})

test("default legacy previews retain width-only zoom and no bounded stage", () => {
	const f = fixture({ width: 268, height: 50, contentHeight: 4000, fitToContainer: false })
	f.render({ fitToContainer: undefined })
	assert.equal(f.canvas().props.style.zoom, 0.5)
	assert.equal(f.canvas().props.style.transform, undefined)
	assert.equal(f.stage(), undefined)
	assert.deepEqual(f.observers.at(-1).targets, [f.viewport])
	assert.equal(f.fontListeners.size, 0)
	f.unmount()
})

test("enabling fit opts into height observation without changing captured markup", () => {
	const f = fixture({ fitToContainer: false })
	const markup = f.markup().props.dangerouslySetInnerHTML.__html
	f.render({ fitToContainer: true })
	assert.ok(contained(f) < 1)
	assert.equal(f.markup().props.dangerouslySetInnerHTML.__html, markup)
	assert.deepEqual(f.observers.at(-1).targets, [f.viewport, f.content])
	f.unmount()
})

test("a short invoice retains the full printable page instead of collapsing to its content", () => {
	const f = fixture({ width: 650, height: 550, contentHeight: 420 })
	assert.equal(contained(f), 550 / 783.2)
	assert.equal(f.canvas().props.style.width, 536)
	assert.match(f.markup().props.dangerouslySetInnerHTML.__html, /whole-document-footer/)
	assert.equal(f.stage().props.style.height, 550)
	f.unmount()
})

test("wide content and an expanding footer remain wholly inside the fitted viewport", () => {
	const f = fixture({ width: 600, height: 900, contentWidth: 780, contentHeight: 560 })
	assert.equal(contained(f), 600 / 782)
	f.content.scrollHeight = f.content.offsetHeight = 1500
	f.resize(f.content)
	assert.equal(contained(f), 900 / 1502)
	assert.match(f.markup().props.dangerouslySetInnerHTML.__html, /whole-document-footer/)
	f.unmount()
})

test("live draft watermark follows draft status without modifying the invoice markup", () => {
	const f = fixture()
	const markup = f.markup().props.dangerouslySetInnerHTML.__html
	const watermark = () =>
		nodes(f.tree()).find(node => node.props.className === "qb-receipt-live-draft-watermark")
	assert.equal(watermark(), undefined)
	f.render({ receipt: { marker: "whole-document-footer", isDraft: true } })
	assert.equal(watermark().props.children, "DRAFT - NOT ISSUED")
	assert.equal(watermark().props["aria-hidden"], true)
	assert.equal(f.markup().props.dangerouslySetInnerHTML.__html, markup)
	f.render({ receipt: { marker: "whole-document-footer", documentStatus: "draft" } })
	assert.ok(watermark())
	f.render({ receipt: { marker: "whole-document-footer", documentStatus: "posted" } })
	assert.equal(watermark(), undefined)
	f.unmount()
})
