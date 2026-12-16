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
const facts = {
	salesInvoiceId: 42,
	originalDocumentNo: "BR-000042",
	transactionNo: "TX-1",
	transactionDate: "2026-12-03",
	seller: { registeredName: "North Trading Inc", tradeName: null, tin: "1", address: "Manila" },
	customer: { name: "Buyer One", tin: "2", address: "Cebu" },
	netAfterCredits: "224.00",
	amountPaid: "100.00",
}
const refused = status => Object.assign(new Error("The invoice period is closed."), { status })
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve()
}

async function fixture({
	source = structuredClone(invoice),
	memos = [],
	online = true,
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
		created = [],
		printed = []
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
	const endpoints = ["listCreditMemos", "creditMemoSource", "issueCreditMemo"]
	const orpc = {
		invoiceCredits: {
			key: () => ["invoiceCredits"],
			...Object.fromEntries(
				endpoints.map(action => [
					action,
					{
						queryOptions: ({ input }) => ({ action, input, queryKey: [action, input] }),
						mutationOptions: () => ({ action }),
					},
				])
			),
		},
		salesInvoices: { list: { key: () => ["invoiceList"] }, get: { key: () => ["invoiceGet"] } },
	}
	const queryClient = {
		async invalidateQueries({ queryKey }) {
			invalidations.push(queryKey)
		},
	}
	const shared = {
		"react": hooks,
		"@/core/lib/api-error": apiError,
		"@/services/orpc/client": { orpc },
		"@tanstack/react-query": {
			useQueryClient: () => queryClient,
			useQuery(value) {
				return {
					data: value.action === "listCreditMemos" ? memos : facts,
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
						{
							const row = memo({
								...body,
								id: 7,
								adjustmentDocumentNo: "CM-000007",
								approvalStatus: "posted",
								postingStatus: "posted",
							})
							memos.push(row)
							return row
						}
					},
				}
			},
		},
	}
	const globals = {
		navigator,
		crypto,
		window: {
			sessionStorage: {
				getItem: key => storage.get(key) ?? null,
				setItem: (key, value) => storage.set(key, value),
				removeItem: key => storage.delete(key),
			},
		},
	}
	const folder = "apps/web/features/sales-invoice-official-receipt/components/"
	const Component = load(
		`${folder}credit-memo-editor.tsx`,
		{
			...shared,
			"@repo/contracts/receipt-template": { registeredSellerTin: tin => tin },
			"../api/use-sales-invoice-official-receipt": {
				useReceiptTemplateQuery: () => ({
					data: { companyId: "company-a", brandName: "North Trading", logoUrl: "" },
				}),
			},
			"../lib/credit-memo-document": {
				creditMemoBalance: load(
					"apps/web/features/sales-invoice-official-receipt/lib/credit-memo-document.ts",
					{ "@repo/contracts/product-identity": {}, "./receipt-template": {} }
				).creditMemoBalance,
				buildCreditMemoMarkup(input) {
					printed.push(input)
					return "<article></article>"
				},
			},
			"./invoice-credit-panel": load(`${folder}invoice-credit-panel.tsx`, shared),
			"./invoice-preview-skeleton": names,
			"./receipt-document": names,
		},
		globals
	).CreditMemoEditor
	function render() {
		stateIndex = effectIndex = 0
		tree = Component({
			invoice: source,
			companyId: "company-a",
			userId,
			online,
			onCreated: memo => created.push(memo),
			onCancel() {},
			children: "picker",
		})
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
		created,
		printed: () => printed.at(-1),
		navigator,
		source,
		memos,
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
		submitButton() {
			return nodes(tree).find(
				node =>
					node.type === "Button" &&
					["Create & Post Credit Memo", "Posting…", "Try again"].includes(text(node))
			)
		},
		async submit() {
			this.submitButton().props.onClick()
			await flush()
		},
		form() {
			return nodes(tree).find(node => node.props["data-testid"] === "credit-memo-fields")
		},
	}
}

test("every field is shown but locked before an invoice is selected, beside a blank memo", async () => {
	const page = await fixture({ source: null })
	assert.equal(page.form().props.disabled, true)
	for (const id of [
		"credit-kind",
		"credit-line",
		"credit-quantity",
		"credit-condition",
		"credit-restock",
		"credit-amount",
		"credit-reason",
	])
		assert.ok(
			page.nodes().find(node => node.props.id === id),
			`${id} is visible`
		)
	assert.equal(page.submitButton().props.disabled, true)
	await page.submit()
	assert.equal(page.writes.length, 0)
	assert.equal(page.printed().line, null)
	assert.equal(page.printed().seller.tradeName, "North Trading")
})

test("the document follows the selected invoice and the typed credit", async () => {
	const page = await fixture()
	assert.equal(page.form().props.disabled, false)
	page.input("credit-kind", "price_reduction")
	page.input("credit-amount", "56")
	page.input("credit-reason", "Agreed discount")
	const memo = page.printed()
	assert.equal(memo.originalDocumentNo, "BR-000042")
	assert.equal(memo.customer.name, "Buyer One")
	assert.equal(memo.seller.registeredName, "North Trading Inc")
	assert.equal(memo.reason, "Agreed discount")
	assert.deepEqual([memo.line.quantity, memo.line.amount, memo.line.vat], ["0", 56, 6])
	assert.equal(memo.resultingBalance, 68, "224 less 56 credited, less 100 paid")
})

test("a quantity credit uses saved line gross and VAT estimates without mutating invoice financial facts", async () => {
	const page = await fixture()
	const saved = JSON.stringify(page.source)
	page.input("credit-reason", "One item returned")
	assert.equal(page.nodes().find(node => node.props.id === "credit-amount").props.value, "112.00")
	assert.match(text(page.form()), /VAT in this credit:.*12\.00/)
	await page.submit()
	const [request] = page.writes
	assert.equal(request.action, "issueCreditMemo")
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
	assert.equal(page.created[0].postingStatus, "posted", "one action creates and posts")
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
	assert.match(text(page.form()), /VAT in this credit:.*9\.00/)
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
	const button = page.submitButton()
	button.props.onClick()
	button.props.onClick()
	await page.flush()
	assert.equal(page.writes.length, 1)
	assert.equal(page.storage.size, 1)
	assert.equal(page.submitButton().props.disabled, true)
	complete(memo())
	await page.flush()
	assert.equal(page.storage.size, 0)
	assert.equal(page.writes.length, 1)
})

test("an unknown outcome survives reload and retries the identical UUID and payload", async () => {
	const storage = new Map()
	const onMutation = async () => {
		throw new Error("Connection lost")
	}
	const page = await fixture({ storage, onMutation })
	page.input("credit-reason", "Keep exact credit intent")
	await page.submit()
	assert.equal(page.writes.length, 1)
	assert.equal(storage.size, 1)
	assert.equal(page.created.length, 0)
	const restored = await fixture({ storage, onMutation })
	assert.equal(restored.writes.length, 0, "restoring a credit memo never sends it")
	assert.match(restored.text(), /not confirmed/)
	assert.equal(restored.form().props.disabled, true)
	await restored.submit()
	assert.deepEqual(restored.writes[0].body, page.writes[0].body)
})

test("a refused credit memo saved nothing, so its details unlock for correction", async () => {
	for (const [status, kept] of [
		[400, 0],
		[403, 0],
		[409, 1],
		[500, 1],
	]) {
		const page = await fixture({
			onMutation: async () => {
				throw refused(status)
			},
		})
		page.input("credit-reason", "Wrong period")
		await page.submit()
		assert.equal(page.storage.size, kept, `status ${status}`)
		assert.equal(page.form().props.disabled, kept === 1)
	}
})

test("a missing reason, lost connection or unread history never sends a credit memo", async () => {
	const page = await fixture()
	await page.submit()
	assert.match(page.text(), /Enter a reason/)
	for (const options of [
		{ online: false },
		{ queryState: { listCreditMemos: { isFetching: true } } },
		{ queryState: { listCreditMemos: { isError: true } } },
	]) {
		const blocked = await fixture(options)
		assert.equal(blocked.submitButton().props.disabled, true)
		await blocked.submit()
		assert.equal(blocked.writes.length, 0)
	}
	assert.equal(page.writes.length, 0)
})

test("a background history refresh keeps the fields open and only holds sending", async () => {
	const page = await fixture({ queryState: { listCreditMemos: { isFetching: true } } })
	assert.equal(page.form().props.disabled, false)
	assert.equal(page.submitButton().props.disabled, true)
})
