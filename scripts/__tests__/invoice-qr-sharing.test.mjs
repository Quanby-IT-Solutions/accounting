import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, name) => name })
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve()
}
const deferred = () => {
	let resolve
	const promise = new Promise(done => {
		resolve = done
	})
	return { promise, resolve }
}

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			URL,
			Error,
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name.startsWith("@/core/components/ui/")) return names
				throw new Error(`Unexpected QR import: ${name}`)
			},
		}
	)
	return module.exports
}
const links = load("apps/web/features/sales-invoice-official-receipt/lib/invoice-qr-link.ts")
const apiErrors = load("apps/web/core/lib/api-error.ts")
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (!value || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

function fixture({
	response,
	clipboardFails = false,
	component = "InvoiceQrEnlargeDialog",
	scannerValue,
	detect,
	...initial
} = {}) {
	let now = Date.parse("2026-12-02T03:00:00.000Z")
	let index = 0,
		effectIndex = 0,
		effects = [],
		tree
	const states = [],
		dependencies = [],
		cleanups = [],
		timers = new Map()
	const calls = [],
		clipboard = [],
		scans = []
	const result = id => ({
		buyerUrl: `http://localhost:3001/buyer-invoice/PublicBuyerInvoiceToken_${id}_${calls.length}`,
		expiresAt: new Date(now + 7 * 86_400_000).toISOString(),
		invoiceNo: `BR-${id}`,
	})
	const video = { play: async () => {}, srcObject: null }
	const hooks = {
		useState(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot))
				states[slot] = typeof initial === "function" ? initial() : initial
			return [
				states[slot],
				value => {
					states[slot] = typeof value === "function" ? value(states[slot]) : value
				},
			]
		},
		useRef(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot))
				states[slot] = {
					current: component === "InvoiceQrScanDialog" && slot === 0 ? video : initial,
				}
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
	const module = load(
		"apps/web/features/sales-invoice-official-receipt/components/invoice-qr.tsx",
		{
			"react": hooks,
			"qrcode.react": { QRCodeSVG: "QRCodeSVG" },
			"@hugeicons/core-free-icons": { QrCodeIcon: "QrCodeIcon" },
			"@hugeicons/react": { HugeiconsIcon: "HugeiconsIcon" },
			"@/env": { env: { NEXT_PUBLIC_APP_URL: "https://public.example" } },
			"@/core/lib/api-error": apiErrors,
			"../lib/invoice-qr-link": links,
		},
		{
			Date: class extends Date {
				constructor(...args) {
					super(...(args.length ? args : [now]))
				}
				static now() {
					return now
				}
			},
			DOMException,
			navigator: {
				clipboard: {
					async writeText(value) {
						if (clipboardFails) throw new Error("Denied")
						clipboard.push(value)
					},
				},
				mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
			},
			window: {
				location: { origin: "https://public.example" },
				setTimeout(callback, delay) {
					const id = timers.size + 1
					timers.set(id, { callback, time: now + delay })
					return id
				},
				clearTimeout(id) {
					timers.delete(id)
				},
				requestAnimationFrame() {
					return 1
				},
				cancelAnimationFrame() {},
				BarcodeDetector: class {
					async detect() {
						return detect ? detect() : [{ rawValue: scannerValue }]
					}
				},
			},
		}
	)
	let props = {
		invoiceId: 42,
		label: "invoice BR-42",
		open: false,
		canShare: true,
		copyOnReady: false,
		onOpenChange() {},
		onEnlarge() {},
		onScan: id => scans.push(id),
		onScanBuyerUrl: path => scans.push(path),
		onCreateBuyerLink: async id => {
			calls.push(id)
			return response ? response(id, result) : result(id)
		},
		...initial,
	}
	function render(next = {}) {
		props = { ...props, ...next }
		index = effectIndex = 0
		tree = module[component](props)
		for (const effect of effects.splice(0)) effect()
	}
	render()
	return {
		calls,
		clipboard,
		scans,
		result,
		render,
		nodes: () => nodes(tree),
		text: () => text(tree),
		qr: () => nodes(tree).find(node => node.type === "QRCodeSVG"),
		url: () => nodes(tree).find(node => node.type === "textarea")?.props.value,
		async flush() {
			for (let i = 0; i < 5; i++) {
				await settle()
				render()
			}
		},
		click(label) {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(button, label)
			button.props.onClick()
			render()
		},
		advance(milliseconds) {
			now += milliseconds
			for (const [id, timer] of [...timers])
				if (timer.time <= now) {
					timers.delete(id)
					timer.callback()
				}
			render()
		},
	}
}

test("invoice rows and a closed share panel never generate tokens or embed staff QR links", async () => {
	const row = fixture({ component: "InvoiceQrCode" })
	await row.flush()
	assert.equal(row.qr(), undefined)
	assert.equal(row.calls.length, 0)
	const panel = fixture()
	await panel.flush()
	assert.equal(panel.calls.length, 0)
})

test("the inline staff QR follows the selected saved invoice without creating a buyer link", async () => {
	const staffQr = fixture({ component: "InvoiceStaffQr", invoiceId: 42 })
	await staffQr.flush()
	assert.equal(staffQr.qr().props.value, "https://public.example/accounting/sales-invoice/scan/42")
	staffQr.render({ invoiceId: 79 })
	assert.equal(staffQr.qr().props.value, "https://public.example/accounting/sales-invoice/scan/79")
	staffQr.render({ invoiceId: -1 })
	assert.equal(staffQr.qr(), undefined)
	assert.deepEqual(staffQr.calls, [])
})

test("the buyer QR uses its own URL while copy and open use the text link", async () => {
	const qrPath = "/buyer-invoice/InvoiceSpecificQrToken12345"
	const panel = fixture({
		open: true,
		response: (id, result) => ({
			...result(id),
			buyerQrUrl: `http://localhost:3001${qrPath}`,
		}),
	})
	await panel.flush()
	assert.deepEqual(panel.calls, [42])
	const url = panel.url()
	assert.match(url, /^https:\/\/public\.example\/buyer-invoice\//)
	assert.equal(panel.qr().props.value, `https://public.example${qrPath}`)
	assert.equal(panel.nodes().find(node => node.type === "a")?.props.href, url)
	assert.equal(panel.qr().props.bgColor, "#fff")
	assert.equal(panel.qr().props.fgColor, "#000")
	assert.equal(panel.qr().props.marginSize, 4)
	assert.match(panel.text(), /without seller sign-in.*expire after 7 days/)
	assert.match(panel.text(), /Expires .*Philippine time/)
	await panel.flush()
	panel.render({ open: false })
	await panel.flush()
	panel.render({ open: true, copyOnReady: true })
	await panel.flush()
	assert.deepEqual(panel.calls, [42])
	assert.deepEqual(panel.clipboard, [url])
	assert.equal(panel.url(), url)
	assert.equal(panel.qr().props.value, `https://public.example${qrPath}`)
})

test("older buyer share responses omit the separate QR URL", async () => {
	const panel = fixture({ open: true })
	await panel.flush()
	assert.equal(panel.qr().props.value, panel.url())
})

test("the buyer QR dialog recovers the newest available share before trying to create one", async () => {
	const expiresAt = new Date(
		Math.max(Date.now(), Date.parse("2026-12-02")) + 86_400_000
	).toISOString()
	const recovered = {
		buyerUrl: "https://public.example/buyer-invoice/PreviouslyIssuedLinkToken12345",
		buyerQrUrl: "https://public.example/buyer-invoice/PreviouslyIssuedQrToken12345",
		expiresAt,
		invoiceNo: "BR-42",
	}
	const candidate = { channel: "qr", status: "created", canReveal: true, expiresAt }
	const reads = []
	const panel = fixture({
		open: true,
		copyOnReady: true,
		onReadBuyerLink: async id => {
			assert.equal(id, 42)
			return links.findActiveBuyerQrShare(
				[
					{ ...candidate, id: 94, channel: "link" },
					{ ...candidate, id: 93, expiresAt: "2000-01-01T00:00:00Z" },
					{ ...candidate, id: 92 },
					{ ...candidate, id: 91 },
				],
				async shareId => {
					reads.push(shareId)
					return shareId === 91 ? recovered : null
				}
			)
		},
	})
	await panel.flush()
	assert.deepEqual(reads, [92, 91])
	assert.deepEqual(panel.calls, [])
	assert.equal(panel.qr().props.value, recovered.buyerQrUrl)
	assert.deepEqual(panel.clipboard, [recovered.buyerUrl])
})

test("buyer QR creation follows an empty read and never follows a read failure", async () => {
	const empty = fixture({ open: true, onReadBuyerLink: async () => null })
	await empty.flush()
	assert.deepEqual(empty.calls, [42])
	assert.ok(empty.qr())

	const rejected = fixture({
		open: true,
		onReadBuyerLink: async () => {
			throw new Error("Delivery history is unavailable.")
		},
	})
	await rejected.flush()
	assert.deepEqual(rejected.calls, [])
	assert.equal(rejected.qr(), undefined)
	assert.match(rejected.text(), /Delivery history is unavailable/)
})

test("an empty history response after the dialog closes cannot create a share", async () => {
	const history = deferred()
	const panel = fixture({ open: true, onReadBuyerLink: () => history.promise })
	await panel.flush()
	panel.render({ open: false })
	history.resolve(null)
	await panel.flush()
	assert.deepEqual(panel.calls, [])
	assert.equal(panel.qr(), undefined)
})

test("a link error can be retried explicitly without minting on rerender", async () => {
	let attempts = 0
	const panel = fixture({
		open: true,
		response: (id, result) => {
			if (++attempts === 1) throw new Error("Reconnect and try again.")
			return result(id)
		},
	})
	await panel.flush()
	assert.equal(panel.qr(), undefined)
	assert.match(panel.text(), /Reconnect and try again/)
	await panel.flush()
	assert.deepEqual(panel.calls, [42])
	panel.click("Retry buyer link")
	await panel.flush()
	assert.deepEqual(panel.calls, [42, 42])
	assert.ok(panel.qr())
})

test("clipboard denial keeps the same selectable buyer URL and provides a manual copy fallback", async () => {
	const panel = fixture({ open: true, copyOnReady: true, clipboardFails: true })
	await panel.flush()
	assert.match(panel.text(), /Select and copy the buyer link below/)
	const input = panel.nodes().find(node => node.type === "textarea")
	assert.equal(input.props.readOnly, true)
	let selected = false
	input.props.onFocus({
		currentTarget: {
			select() {
				selected = true
			},
		},
	})
	assert.equal(selected, true)
	panel.click("Copy buyer link")
	await panel.flush()
	assert.equal(panel.calls.length, 1)
	assert.equal(panel.qr().props.value, input.props.value)
})

test("late invoice A results never populate or copy invoice B's sharing panel", async () => {
	const a = deferred(),
		b = deferred()
	const panel = fixture({
		open: true,
		copyOnReady: true,
		response: id => (id === 42 ? a.promise : b.promise),
	})
	await panel.flush()
	panel.render({ invoiceId: 43, label: "invoice BR-43" })
	await panel.flush()
	a.resolve(panel.result(42))
	await panel.flush()
	assert.equal(panel.qr(), undefined)
	assert.equal(panel.clipboard.length, 0)
	b.resolve(panel.result(43))
	await panel.flush()
	assert.equal(panel.qr().props.value, panel.url())
	assert.match(panel.url(), /Token_43_/)
	assert.deepEqual(panel.clipboard, [panel.url()])
	assert.deepEqual(panel.calls, [42, 43])
})

test("closing a pending copy request prevents a late response from copying its buyer URL", async () => {
	const waiting = deferred()
	const panel = fixture({ open: true, copyOnReady: true, response: () => waiting.promise })
	await panel.flush()
	panel.render({ open: false })
	waiting.resolve(panel.result(42))
	await panel.flush()
	assert.equal(panel.clipboard.length, 0)
	panel.render({ open: true, copyOnReady: false })
	await panel.flush()
	assert.equal(panel.calls.length, 1)
	assert.ok(panel.qr())
	assert.equal(panel.clipboard.length, 0)
})

test("expired links stop rendering and require an explicit refresh before reuse", async () => {
	const panel = fixture({ open: true })
	await panel.flush()
	const original = panel.url()
	panel.advance(8 * 86_400_000)
	await panel.flush()
	assert.equal(panel.qr(), undefined)
	assert.match(panel.text(), /buyer link has expired/)
	assert.equal(panel.calls.length, 1)
	panel.click("Create a new buyer link")
	await panel.flush()
	assert.equal(panel.calls.length, 2)
	assert.notEqual(panel.url(), original)
})

test("unconfirmed invoices never request a buyer link even if the panel is opened", async () => {
	const panel = fixture({ open: true, canShare: false })
	await panel.flush()
	assert.equal(panel.calls.length, 0)
	assert.equal(panel.qr(), undefined)
})

for (const [name, change] of [
	["staff URL", { buyerUrl: "https://public.example/accounting/sales-invoice/scan/42" }],
	["staff QR URL", { buyerQrUrl: "https://public.example/accounting/sales-invoice/scan/42" }],
	["expired acknowledgment", { expiresAt: "2026-01-01T00:00:00.000Z" }],
	["unidentified invoice", { invoiceNo: "" }],
])
	test(`invalid ${name} is not displayed or copied as a buyer link`, async () => {
		const panel = fixture({
			open: true,
			copyOnReady: true,
			response: (id, result) => ({ ...result(id), ...change }),
		})
		await panel.flush()
		assert.equal(panel.qr(), undefined)
		assert.equal(panel.clipboard.length, 0)
		assert.match(panel.text(), /could not be verified/)
	})

for (const [value, expected] of [
	[
		"https://public.example/buyer-invoice/PublicBuyerInvoiceToken12345",
		"/buyer-invoice/PublicBuyerInvoiceToken12345",
	],
	["https://public.example/accounting/sales-invoice/scan/42", 42],
])
	test(`camera scanning accepts ${typeof expected === "number" ? "legacy staff" : "public buyer"} invoice QR links`, async () => {
		const scanner = fixture({ component: "InvoiceQrScanDialog", open: true, scannerValue: value })
		await scanner.flush()
		assert.deepEqual(scanner.scans, [expected])
	})

test("closing the scanner prevents a pending detection from navigating to an invoice", async () => {
	const waiting = deferred()
	const scanner = fixture({
		component: "InvoiceQrScanDialog",
		open: true,
		detect: () => waiting.promise,
	})
	await scanner.flush()
	scanner.render({ open: false })
	waiting.resolve([
		{ rawValue: "https://public.example/buyer-invoice/PublicBuyerInvoiceToken12345" },
	])
	await scanner.flush()
	assert.deepEqual(scanner.scans, [])
})
