import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, key) => key })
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
			Error,
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name.startsWith("@/core/components/ui/")) return names
				throw new Error(`Unexpected credit panel import: ${name}`)
			},
		}
	)
	return module.exports
}
const apiError = load("apps/web/core/lib/api-error.ts")
const invoice = {
	id: 42,
	companyId: "company-a",
	recordOrigin: "system_issued",
	status: "paid",
	postingStatus: "posted",
	paymentStatus: "paid",
	invoiceNo: "BR-000042",
	netAmount: "224.00",
	outputVatAmount: "24.00",
	amountPaid: "224.00",
	lineItems: [
		{
			id: 9,
			lineNo: 1,
			description: "Original saved goods",
			quantity: "2",
			netAmount: "224.00",
			vatAmount: "24.00",
			vatInclusive: true,
			unitPrice: "112.00",
			productServiceId: 4,
		},
	],
}
const memo = changes => ({
	id: 7,
	returnNo: "CM-000007",
	salesInvoiceId: 42,
	salesInvoiceLineId: 9,
	memoKind: "quantity_return",
	quantityReturned: "1",
	returnAmount: "112.00",
	outputVatAmount: "12.00",
	itemName: "Original saved goods",
	returnReason: "Returned item",
	approvalStatus: "pending",
	postingStatus: "unposted",
	restock: false,
	...changes,
})
const refund = changes => ({
	id: 8,
	refundNo: "RF-000008",
	salesInvoiceId: 42,
	linkedReturnRef: "CM-000007",
	refundAmount: "100.00",
	refundReason: "Customer refund",
	refundMethod: "cash",
	approvalStatus: "pending",
	postingStatus: "unposted",
	...changes,
})
function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
}
function text(value) {
	return Array.isArray(value)
		? value.map(text).join("")
		: !value || typeof value === "boolean"
			? ""
			: typeof value === "object"
				? text(value.props?.children)
				: String(value)
}
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve()
}

async function fixture({
	source = structuredClone(invoice),
	memos = [],
	refunds = [],
	online = true,
	readOnly = false,
	userId = "user-a",
	storage = new Map(),
	onMutation,
	queryState = {},
} = {}) {
	const states = [],
		deps = [],
		writes = [],
		options = [],
		reads = [],
		invalidations = [],
		downloads = []
	let stateIndex = 0,
		effectIndex = 0,
		effects = [],
		tree
	const navigator = { onLine: online }
	const hooks = {
		useState(initial) {
			const i = stateIndex++
			if (!Object.hasOwn(states, i)) states[i] = typeof initial === "function" ? initial() : initial
			return [
				states[i],
				value => {
					states[i] = typeof value === "function" ? value(states[i]) : value
				},
			]
		},
		useRef(initial) {
			const i = stateIndex++
			if (!Object.hasOwn(states, i)) states[i] = { current: initial }
			return states[i]
		},
		useEffect(callback, next) {
			const i = effectIndex++
			if (!deps[i] || next.some((value, index) => value !== deps[i][index])) {
				deps[i] = next
				effects.push(callback)
			}
		},
	}
	const endpoints = [
		"listCreditMemos",
		"listRefunds",
		"requestCreditMemo",
		"requestRefund",
		"approveCreditMemo",
		"rejectCreditMemo",
		"postCreditMemo",
		"approveRefund",
		"rejectRefund",
		"postRefund",
		"creditMemoPdf",
	]
	const orpc = {
		invoiceCredits: Object.fromEntries(
			endpoints.map(action => [
				action,
				{
					queryOptions: ({ input }) => ({ action, input, queryKey: [action, input] }),
					mutationOptions: () => ({ action }),
				},
			])
		),
		salesInvoices: { list: { key: () => ["invoiceList"] }, get: { key: () => ["invoiceGet"] } },
	}
	const queryClient = {
		async invalidateQueries({ queryKey }) {
			invalidations.push(queryKey)
		},
		async fetchQuery(value) {
			reads.push(value)
			return {
				fileName: "CM-000007.pdf",
				mimeType: "application/pdf",
				base64: Buffer.from("mock-pdf").toString("base64"),
			}
		},
	}
	const Component = load(
		"apps/web/features/sales-invoice-official-receipt/components/invoice-credit-panel.tsx",
		{
			"react": hooks,
			"@/core/lib/api-error": apiError,
			"@/services/orpc/client": { orpc },
			"@tanstack/react-query": {
				useQueryClient: () => queryClient,
				useQuery(value) {
					return {
						data: value.action === "listCreditMemos" ? memos : refunds,
						isLoading: false,
						isError: false,
						...queryState[value.action],
						async refetch() {
							reads.push(value)
							await queryState[value.action]?.refetch?.()
						},
					}
				},
				useMutation(value) {
					options.push(value)
					return {
						isPending: false,
						async mutateAsync(body) {
							writes.push({ action: value.action, body: structuredClone(body) })
							if (onMutation) return onMutation(value.action, body)
							if (value.action === "requestCreditMemo") {
								const row = memo({ ...body, id: 7 })
								memos.push(row)
								return row
							}
							if (value.action === "requestRefund") {
								const row = refund(body)
								refunds.push(row)
								return row
							}
							const row = value.action.endsWith("CreditMemo")
								? memos.find(row => row.id === body.id)
								: refunds.find(row => row.id === body.id)
							if (value.action.startsWith("approve")) row.approvalStatus = "approved"
							if (value.action.startsWith("reject")) row.approvalStatus = "rejected"
							if (value.action.startsWith("post")) {
								row.approvalStatus = "posted"
								row.postingStatus = "posted"
							}
							return row
						},
					}
				},
			},
		},
		{
			navigator,
			crypto,
			Uint8Array,
			Blob,
			atob,
			fetch: async (url, init) => {
				reads.push({ action: "creditMemoJson", url, init })
				return {
					ok: true,
					headers: new Headers({ "content-type": "application/json; charset=utf-8" }),
					blob: async () => new Blob(["{}"], { type: "application/json" }),
				}
			},
			URL: { createObjectURL: () => "blob:credit-memo", revokeObjectURL() {} },
			document: {
				createElement() {
					return {
						click() {
							downloads.push({ href: this.href, name: this.download })
						},
					}
				},
			},
			window: {
				sessionStorage: {
					getItem: key => storage.get(key) ?? null,
					setItem: (key, value) => storage.set(key, value),
					removeItem: key => storage.delete(key),
				},
			},
		}
	).InvoiceCreditPanel
	function render() {
		stateIndex = effectIndex = 0
		tree = Component({ invoice: source, userId, online, readOnly })
		for (const callback of effects.splice(0)) callback()
		return tree
	}
	async function flush() {
		for (let i = 0; i < 5; i++) {
			await settle()
			render()
		}
	}
	render()
	await flush()
	return {
		writes,
		reads,
		options,
		storage,
		invalidations,
		downloads,
		navigator,
		source,
		memos,
		refunds,
		render,
		flush,
		nodes: () => nodes(tree),
		text: () => text(tree),
		input(id, value) {
			const node = nodes(tree).find(node => node.props.id === id)
			assert.ok(node, `${id} exists`)
			node.props.onChange({ target: { value, checked: value } })
			render()
		},
		button(label, within) {
			const node = nodes(within ?? tree).find(
				node => node.type === "Button" && text(node) === label
			)
			assert.ok(node, `${label} exists`)
			return node
		},
		async click(label, within) {
			const button = this.button(label, within)
			assert.equal(button.props.disabled, false)
			button.props.onClick()
			await flush()
		},
		async submit(kind = "credit") {
			const form = nodes(tree).find(node => node.props["data-testid"] === `${kind}-request-form`)
			assert.ok(form)
			form.props.onSubmit({ preventDefault() {} })
			await flush()
		},
		form(kind = "credit") {
			return nodes(tree).find(node => node.props["data-testid"] === `${kind}-request-form`)
		},
		row(id) {
			return nodes(tree).find(node => node.props["data-testid"] === id)
		},
	}
}

test("a quantity credit uses saved line gross and VAT estimates without mutating invoice financial facts", async () => {
	const page = await fixture()
	const saved = JSON.stringify(page.source)
	await page.click("Request credit memo")
	page.input("credit-reason", "One item returned")
	assert.equal(page.nodes().find(node => node.props.id === "credit-amount").props.value, "112.00")
	assert.match(text(page.form()), /Estimated saved VAT allocation:.*12\.00/)
	await page.submit()
	const [request] = page.writes
	assert.equal(request.action, "requestCreditMemo")
	assert.equal(request.body.salesInvoiceId, 42)
	assert.equal(request.body.salesInvoiceLineId, 9)
	assert.equal(request.body.memoKind, "quantity_return")
	assert.equal(request.body.quantityReturned, 1)
	assert.equal(request.body.returnAmount, 112)
	assert.equal(request.body.restock, false)
	assert.equal(
		Object.hasOwn(request.body, "outputVatAmount"),
		false,
		"server derives the authoritative saved VAT"
	)
	assert.match(request.body.requestId, /^[0-9a-f-]{36}$/)
	assert.equal(JSON.stringify(page.source), saved)
	assert.equal(page.storage.size, 0)
	assert.ok(page.invalidations.some(key => key[0] === "invoiceList"))
	assert.ok(page.options.every(option => option.retry === false && option.networkMode === "always"))
})

test("a price reduction has explicit zero quantity, never restores stock and uses the original line", async () => {
	const page = await fixture()
	page.input("credit-restock", true)
	page.input("credit-kind", "price_reduction")
	page.input("credit-amount", "28")
	page.input("credit-reason", "Agreed price reduction")
	assert.equal(
		page.nodes().find(node => node.props.id === "credit-restock"),
		undefined
	)
	assert.match(text(page.form()), /Returned quantity is zero/)
	await page.submit()
	assert.equal(page.writes[0].body.memoKind, "price_reduction")
	assert.equal(page.writes[0].body.quantityReturned, 0)
	assert.equal(page.writes[0].body.restock, false)
	assert.equal(page.writes[0].body.returnAmount, 28)
})

test("remaining quantity and value include pending credits while price reductions consume only value", async () => {
	const page = await fixture({
		memos: [
			memo({
				memoKind: "price_reduction",
				quantityReturned: "0",
				returnAmount: "56.00",
				outputVatAmount: "6.00",
			}),
		],
	})
	assert.equal(page.nodes().find(node => node.props.id === "credit-quantity").props.max, 2)
	assert.equal(page.nodes().find(node => node.props.id === "credit-amount").props.value, "84.00")
	assert.match(text(page.form()), /Estimated saved VAT allocation:.*9\.00/)
	page.input("credit-quantity", "3")
	page.input("credit-reason", "Too many goods")
	await page.submit()
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /positive returned quantity within.*remaining quantity/)
	page.input("credit-quantity", "1")
	page.input("credit-amount", "90")
	await page.submit()
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /within this line's remaining value/)
})

test("VAT-exclusive saved lines add recorded VAT when calculating gross credit", async () => {
	const source = structuredClone(invoice)
	source.lineItems[0] = {
		...source.lineItems[0],
		netAmount: "200",
		vatAmount: "24",
		vatInclusive: false,
	}
	const page = await fixture({ source })
	assert.equal(page.nodes().find(node => node.props.id === "credit-amount").props.value, "112.00")
})

test("rapid repeated submission remains one submitted intent until its response settles", async () => {
	let complete
	const response = new Promise(resolve => {
		complete = resolve
	})
	const page = await fixture({ onMutation: () => response })
	page.input("credit-reason", "One deliberate request")
	const form = page.form()
	form.props.onSubmit({ preventDefault() {} })
	form.props.onSubmit({ preventDefault() {} })
	await page.flush()
	assert.equal(page.writes.length, 1)
	assert.equal(page.storage.size, 1)
	assert.equal(page.button("Submitting…", page.form()).props.disabled, true)
	complete(memo())
	await page.flush()
	assert.equal(page.storage.size, 0)
	assert.equal(page.writes.length, 1)
})

for (const kind of ["credit", "refund"]) {
	test(`an unknown ${kind} request outcome survives reload and retries the identical UUID and payload`, async () => {
		const storage = new Map()
		const posted = [memo({ approvalStatus: "posted", postingStatus: "posted" })]
		const page = await fixture({
			storage,
			memos: posted,
			onMutation: async () => {
				throw new Error("Connection lost; review history before retrying")
			},
		})
		if (kind === "credit") {
			page.input("credit-reason", "Keep exact credit intent")
		} else {
			page.input("refund-memo", "CM-000007")
			page.input("refund-amount", "50")
			page.input("refund-reason", "Keep exact refund intent")
		}
		await page.submit(kind)
		assert.equal(page.writes.length, 1)
		assert.equal(storage.size, 1)
		const original = JSON.stringify(page.writes[0].body)
		const restored = await fixture({
			storage,
			memos: posted,
			onMutation: async () => {
				throw new Error("Still uncertain")
			},
		})
		assert.equal(restored.writes.length, 0, "restoring a request never sends it")
		assert.match(text(restored.form(kind)), /preserved on this browser/)
		assert.equal(
			nodes(restored.form(kind)).find(node => node.type === "fieldset").props.disabled,
			true
		)
		await restored.click("Refresh credit history")
		assert.equal(restored.writes.length, 0, "refresh does not resubmit")
		await restored.submit(kind)
		assert.equal(restored.writes.length, 1)
		assert.equal(JSON.stringify(restored.writes[0].body), original)
	})
}

test("refund recording requires a posted linked memo and does not invent tender or another VAT reversal", async () => {
	const page = await fixture({
		memos: [memo({ approvalStatus: "posted", postingStatus: "posted" })],
	})
	await page.click("Record refund")
	page.input("refund-amount", "50")
	page.input("refund-reason", "Partial cash refund record")
	await page.submit("refund")
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /Choose a posted credit memo/)
	page.input("refund-memo", "CM-000007")
	page.input("refund-method", "bank_transfer")
	await page.submit("refund")
	const body = page.writes[0].body
	assert.equal(body.linkedReturnRef, "CM-000007")
	assert.equal(body.refundAmount, 50)
	assert.equal(body.refundMethod, "bank_transfer")
	assert.equal(Object.hasOwn(body, "outputVatAmount"), false)
	assert.equal(Object.hasOwn(body, "tenderReversalAmount"), false)
	assert.match(page.text(), /No money was transferred/)
	assert.equal(page.source.paymentStatus, "paid")
})

test("printed credit memo numbers are displayed while refunds retain the original internal memo link", async () => {
	const page = await fixture({
		memos: [
			memo({
				returnNo: "RET-000007",
				adjustmentDocumentNo: "CM-000099",
				approvalStatus: "posted",
				postingStatus: "posted",
			}),
		],
	})
	assert.match(text(page.row("credit-memo-7")), /CM-000099/)
	const option = page
		.nodes()
		.find(node => node.type === "option" && node.props.value === "RET-000007")
	assert.match(text(option), /CM-000099/)
	page.input("refund-memo", "RET-000007")
	page.input("refund-amount", "50")
	page.input("refund-reason", "Linked refund record")
	await page.submit("refund")
	assert.equal(page.writes[0].body.linkedReturnRef, "RET-000007")
	assert.match(text(page.row("refund-8")), /Credit memo: CM-000099/)
})

test("existing active refund and over-credit amount cannot create another refund request", async () => {
	const page = await fixture({
		memos: [memo({ postingStatus: "posted", approvalStatus: "posted" })],
		refunds: [refund()],
	})
	page.input("refund-memo", "CM-000007")
	page.input("refund-amount", "50")
	page.input("refund-reason", "Already reserved")
	await page.submit("refund")
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /without an existing active refund request/)
	const another = await fixture({
		memos: [memo({ postingStatus: "posted", approvalStatus: "posted" })],
	})
	another.input("refund-memo", "CM-000007")
	another.input("refund-amount", "113")
	another.input("refund-reason", "Too high")
	await another.submit("refund")
	assert.equal(another.writes.length, 0)
	assert.match(another.text(), /no greater than the posted credit memo/)
})

test("approve and post remain separate actions and do not change the paid invoice status", async () => {
	const page = await fixture({ memos: [memo()], refunds: [refund()] })
	await page.click("Approve", page.row("credit-memo-7"))
	assert.deepEqual(
		page.writes.map(row => row.action),
		["approveCreditMemo"]
	)
	assert.equal(page.button("Post credit memo", page.row("credit-memo-7")).props.disabled, false)
	await page.click("Post credit memo", page.row("credit-memo-7"))
	assert.equal(page.memos[0].postingStatus, "posted")
	assert.match(text(page.row("credit-memo-7")), /Posted credit/)
	await page.click("Approve", page.row("refund-8"))
	await page.click("Post refund record", page.row("refund-8"))
	assert.match(text(page.row("refund-8")), /Posted refund record/)
	assert.equal(page.source.status, "paid")
	assert.equal(page.source.paymentStatus, "paid")
})

test("rejection requires a reason and keeps the rejected request in history", async () => {
	const page = await fixture({ memos: [memo()] })
	await page.click("Reject", page.row("credit-memo-7"))
	assert.equal(page.button("Confirm rejection").props.disabled, true)
	page.input("credit-reject-reason", "Duplicate customer request")
	await page.click("Confirm rejection")
	assert.equal(page.writes[0].body.reason, "Duplicate customer request")
	assert.match(text(page.row("credit-memo-7")), /rejected/)
})

test("restock posting failure preserves the actionable evidence error and invoice history", async () => {
	const page = await fixture({
		memos: [memo({ approvalStatus: "approved", restock: true })],
		onMutation: async () => {
			throw new Error(
				"Original inventory cost evidence is unavailable. Post a financial credit without stock restoration."
			)
		},
	})
	await page.click("Post credit memo", page.row("credit-memo-7"))
	assert.match(page.text(), /Original inventory cost evidence is unavailable/)
	assert.equal(page.reads.length, 2, "both histories refresh after a failure")
	assert.equal(page.memos[0].postingStatus, "unposted")
	assert.equal(
		page.button("Reject", page.row("credit-memo-7")).props.disabled,
		false,
		"an unposted approved request can be rejected before a replacement financial-only request"
	)
	await page.flush()
	assert.equal(page.writes.length, 1, "posting is not retried automatically")
})

for (const restriction of [{ online: false }, { readOnly: true }]) {
	test(`${JSON.stringify(restriction)} prevents request and approval mutations even if a handler is invoked`, async () => {
		const page = await fixture({ ...restriction, memos: [memo()] })
		await page.submit()
		await page.submit("refund")
		assert.equal(page.writes.length, 0)
		if (restriction.readOnly)
			assert.equal(
				page.nodes().some(node => node.type === "Button" && text(node) === "Approve"),
				false
			)
		else {
			page.button("Approve", page.row("credit-memo-7")).props.onClick()
			await page.flush()
			assert.equal(page.writes.length, 0)
		}
	})
}

test("history failure blocks new requests until a read refresh succeeds", async () => {
	const state = {
		isError: true,
		refetch() {
			state.isError = false
		},
	}
	const page = await fixture({ queryState: { listCreditMemos: state } })
	assert.equal(page.button("Request credit memo").props.disabled, true)
	await page.submit()
	assert.equal(page.writes.length, 0)
	await page.click("Refresh credit history")
	assert.equal(page.button("Request credit memo").props.disabled, false)
})

for (const history of ["listCreditMemos", "listRefunds"]) {
	test(`${history} refreshing freezes credit and refund writes, including invoked handlers`, async () => {
		const page = await fixture({
			memos: [
				memo({ approvalStatus: "approved" }),
				memo({ id: 10, returnNo: "CM-000010", approvalStatus: "posted", postingStatus: "posted" }),
			],
			refunds: [refund()],
			queryState: { [history]: { isFetching: true } },
		})
		assert.equal(page.button("Request credit memo").props.disabled, true)
		assert.equal(page.button("Record refund").props.disabled, true)
		const post = page.button("Post credit memo", page.row("credit-memo-7"))
		const approve = page.button("Approve", page.row("refund-8"))
		assert.equal(post.props.disabled, true)
		assert.equal(approve.props.disabled, true)
		await post.props.onClick()
		await approve.props.onClick()
		await page.submit()
		await page.submit("refund")
		await page.flush()
		assert.equal(page.writes.length, 0)
		assert.match(page.text(), /history to finish refreshing/)
	})
}

test("posted memo PDF downloads the issued memo without a financial mutation", async () => {
	const page = await fixture({
		memos: [memo({ approvalStatus: "posted", postingStatus: "posted" })],
	})
	await page.click("Download credit memo PDF")
	assert.deepEqual(page.downloads, [{ href: "blob:credit-memo", name: "CM-000007.pdf" }])
	assert.equal(page.reads[0].action, "creditMemoPdf")
	assert.equal(page.reads[0].input.id, 7)
	assert.equal(page.writes.length, 0)
})

test("only posted memos offer JSON and download the scoped document without a financial mutation", async () => {
	const page = await fixture({
		memos: [
			memo({
				approvalStatus: "posted",
				postingStatus: "posted",
				adjustmentDocumentNo: "CM-000007",
			}),
			memo({ id: 8 }),
		],
	})
	const pending = page.row("credit-memo-8")
	assert.doesNotMatch(text(pending), /Download credit memo JSON/)
	await page.click("Download credit memo JSON", page.row("credit-memo-7"))
	assert.deepEqual(page.downloads, [
		{ href: "blob:credit-memo", name: "credit-memo-CM-000007.json" },
	])
	assert.equal(page.reads[0].url, "/api/v1/invoice-credits/7/json")
	assert.equal(page.reads[0].init.cache, "no-store")
	assert.equal(page.writes.length, 0)
})
