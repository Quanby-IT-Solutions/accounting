import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => (typeof type === "function" ? type(props) : { type, props })
const names = new Proxy({}, { get: (_, name) => name })
const clone = value => JSON.parse(JSON.stringify(value))

function load(path, imports) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
				esModuleInterop: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			console,
			fetch() {
				throw new Error("The receivable workspace cannot send direct writes.")
			},
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name === "next/link") return { __esModule: true, default: "Link" }
				if (name === "next/navigation") return { useSearchParams: () => new URLSearchParams() }
				if (name.startsWith("@/core/components/") || name.endsWith("/module-loading-skeleton"))
					return names
				throw new Error(`Unexpected receivables import: ${name}`)
			},
		}
	)
	return module.exports
}

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object" || (value.type === "Dialog" && !value.props.open))
		return []
	return [
		value,
		...nodes(value.props?.children),
		...nodes(value.props?.headerChildren),
		...nodes(value.props?.render),
	]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

function invoice(overrides = {}) {
	return {
		id: 503,
		companyId: "company-a",
		customerId: null,
		customerName: "Source customer",
		customerTin: null,
		customerAddress: null,
		invoiceNo: "OLD-000042",
		primaryDocumentNo: "OLD-000042",
		transactionNo: "TXN-canonical/503",
		transactionDate: "2025-01-02",
		dueDate: null,
		netAmount: "100.00",
		adjustmentAmount: "40.00",
		effectiveAmount: "60.00",
		amountPaid: "60.00",
		balanceDue: "0.00",
		customerCreditAmount: "0.00",
		status: "paid",
		paymentStatus: "paid",
		receivableStatus: "Paid",
		daysOverdue: 0,
		agingBucket: "Current",
		recordOrigin: "system_issued",
		notes: null,
		lineItems: [{ id: 1042, description: "Canonical service", netAmount: "100.00" }],
		payments: [],
		...overrides,
	}
}

function mount({
	invoices = [invoice()],
	listState = {},
	agingState = {},
	detailState = {},
	companyId = "company-a",
	view,
	invoiceId,
} = {}) {
	const states = [],
		requests = [],
		exports = []
	let index = 0,
		tree,
		refresh
	const result = (kind, state, initial) => ({
		data: initial,
		isLoading: false,
		isError: false,
		isFetching: false,
		refetch: async () => {
			requests.push({ kind: `retry-${kind}` })
			return state
		},
		...state,
	})
	const list = result("list", listState, invoices)
	const aging = result("aging", agingState, [
		{ bucket: "Current", count: 0, totalOutstanding: "0.00" },
	])
	const detail = result("detail", detailState, undefined)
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
		useMemo: callback => callback(),
		useEffect() {},
	}
	const { default: Page } = load(
		"apps/web/app/(site)/(workspace)/accounting/accounts-receivable/page.tsx",
		{
			"react": hooks,
			"next/navigation": {
				useSearchParams: () =>
					new URLSearchParams({ ...(view ? { view } : {}), ...(invoiceId ? { invoiceId } : {}) }),
			},
			"sonner": { toast: { error() {} } },
			"@/features/accounting-fmis/lib/accounting-report-download": {
				downloadAccountingCsv: (fileName, columns, rows) =>
					exports.push(clone({ fileName, columns, rows })),
				downloadAccountingPdf: async report => exports.push(clone(report)),
			},
			"@/features/accounting-fmis/components/finance-summary-strip": {
				FinanceSummaryStrip: ({ items }) =>
					jsx("section", { children: items.flatMap(item => [item.label, item.value]) }),
			},
			"@/features/accounting-fmis/components/source-document-toolbar": {
				SourceDocumentToolbar: ({ id, search, onSearchChange, children }) =>
					jsx("div", {
						children: [
							jsx("Input", {
								id,
								value: search,
								onChange: event => onSearchChange(event.target.value),
							}),
							children,
						],
					}),
			},
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({ data: { user: { id: "actor", companyId } }, isPending: false }),
				},
			},
			"@/services/realtime/use-realtime-refresh": {
				useRealtimeRefresh: callback => {
					refresh = callback
				},
			},
			"@/features/accounts-receivable/api/use-accounts-receivable": {
				useArInvoicesQuery(input, enabled) {
					requests.push({ kind: "list", input: clone(input), enabled })
					return list
				},
				useArAgingSummaryQuery(input, enabled) {
					requests.push({ kind: "aging", input: clone(input), enabled })
					return aging
				},
				useArInvoiceQuery(salesInvoiceId, enabled) {
					requests.push({ kind: "detail", salesInvoiceId, enabled })
					return detail
				},
			},
			"../components/record-pagination": {
				RecordPagination: "RecordPagination",
				useRecordPagination: records => ({ pageItems: records, totalItems: records.length }),
			},
			"../components/table-skeleton-rows": { TableSkeletonRows: "TableSkeletonRows" },
		}
	)
	function render() {
		index = 0
		tree = Page()
	}
	render()
	return {
		requests,
		exports,
		list,
		aging,
		detail,
		render,
		text: () => text(tree),
		nodes: () => nodes(tree),
		refresh: () => refresh(),
		change(id, value) {
			const control = nodes(tree).find(node => node.props.id === id)
			assert.ok(control, id)
			control.props.onChange({ target: { value } })
			render()
		},
		async click(label, within) {
			const button = nodes(within ?? tree).find(
				node => node.type === "Button" && text(node) === label
			)
			assert.ok(button, label)
			await button.props.onClick()
			render()
		},
		row(id) {
			return nodes(tree).find(node => node.props["data-testid"] === `receivable-${id}`)
		},
		dialog: () => nodes(tree).find(node => node.type === "Dialog" && node.props.open),
	}
}

test("aging uses the same current-date snapshot for open rows, bucket totals and report downloads", async () => {
	const overdue = invoice({
		id: 702,
		invoiceNo: "OPEN-702",
		transactionNo: "AR-702",
		invoiceDate: "2026-10-01",
		dueDate: "2026-11-01",
		balanceDue: "60.00",
		amountPaid: "0.00",
		status: "posted",
		paymentStatus: "unpaid",
		receivableStatus: "Overdue",
		agingBucket: "31-60 Days",
		daysOverdue: 42,
	})
	const page = mount({
		view: "aging",
		invoices: [invoice(), overdue],
		agingState: {
			dataUpdatedAt: Date.parse("2026-12-12T16:01:00Z"),
			data: [
				{ bucket: "Current", count: 0, totalOutstanding: "0.00", invoices: [] },
				{ bucket: "31-60 Days", count: 1, totalOutstanding: "60.00", invoices: [overdue] },
			],
		},
	})
	assert.ok(page.row(702))
	assert.equal(page.row(503), undefined)
	assert.match(page.text(), /Open Invoices1Open Balance₱60\.00/)
	assert.match(page.text(), /Outstanding Sales Invoices/)
	assert.ok(
		page.nodes().some(node => node.props.description?.includes("Dec 13, 2026 (Asia/Manila)"))
	)
	assert.ok(
		page.nodes().some(node => node.props.href === "/accounting/sales-invoice?search=AR-702")
	)
	assert.equal(page.requests.find(request => request.kind === "list")?.enabled, false)
	await page.refresh()
	assert.ok(page.requests.some(request => request.kind === "retry-aging"))
	assert.ok(!page.requests.some(request => request.kind === "retry-list"))
	await page.click("Export CSV")
	await page.click("Export PDF")
	const [csv, pdf] = page.exports
	assert.equal(csv.fileName, "receivables-aging-2026-12-13")
	assert.deepEqual(csv.rows, [
		["2026-12-13", "Current", 0, "0.00"],
		["2026-12-13", "31-60 Days", 1, "60.00"],
	])
	assert.deepEqual(pdf.rows, csv.rows)
	assert.deepEqual(pdf.columns, csv.columns)
	assert.match(pdf.subtitle, /as of Dec 13, 2026/)
})

test("receivables display canonical credited settlement and only link to source workflows", async () => {
	const page = mount()
	assert.match(page.text(), /OLD-000042/)
	assert.match(page.text(), /₱40\.00/)
	assert.ok(page.row(503))
	assert.equal(
		page.nodes().some(node => node.type === "form"),
		false
	)
	const actions = page
		.nodes()
		.filter(node => node.type === "Button")
		.map(text)
	for (const action of [
		"Create Invoice",
		"Update Invoice",
		"Record Collection",
		"Apply Credit Memo",
		"Send",
	])
		assert.ok(!actions.includes(action), `${action} must use its canonical source workflow`)
	const links = page
		.nodes()
		.filter(node => node.type === "Link")
		.map(node => node.props.href)
	assert.ok(links.includes("/accounting/sales-invoice?search=TXN-canonical%2F503"))
	assert.ok(links.includes("/accounting/receipts?search=TXN-canonical%2F503"))
	assert.ok(links.includes("/accounting/sales-return?invoiceId=503"))
	assert.ok(!links.some(href => href.includes("create=1")))
	await page.click("Details", page.row(503))
	assert.equal(
		page.requests.filter(request => request.kind === "detail").at(-1).salesInvoiceId,
		503
	)
	assert.match(text(page.dialog()), /Effective invoice amountPHP 60\.00/)
	assert.match(text(page.dialog()), /Outstanding balancePHP 0\.00/)
	assert.match(text(page.dialog()), /Customer TINNot supplied/)
	assert.match(text(page.dialog()), /Due dateNot supplied/)
})

test("open invoice actions do not offer a paid-invoice return or create a collection", () => {
	const page = mount({
		invoices: [
			invoice({
				status: "posted",
				receivableStatus: "Open",
				amountPaid: "0.00",
				balanceDue: "60.00",
			}),
		],
	})
	assert.ok(
		!page
			.nodes()
			.filter(node => node.type === "Link")
			.some(node => node.props.href.includes("sales-return"))
	)
	assert.ok(page.requests.every(request => ["list", "aging", "detail"].includes(request.kind)))
})

test("search, status, source dates and aging filters are shared by list and summary", async () => {
	const page = mount()
	page.change("receivable-search", "  source customer  ")
	await page.click("Overdue")
	page.change("receivable-aging", "31-60 Days")
	page.change("receivable-from", "2025-01-01")
	page.change("receivable-to", "2025-12-31")
	const list = page.requests.filter(request => request.kind === "list").at(-1)
	const aging = page.requests.filter(request => request.kind === "aging").at(-1)
	assert.deepEqual(list.input, {
		search: "source customer",
		receivableStatus: "Overdue",
		agingBucket: "31-60 Days",
		dateFrom: "2025-01-01",
		dateTo: "2025-12-31",
	})
	assert.deepEqual(aging.input, list.input)
	page.change("receivable-from", "2026-01-01")
	assert.match(page.text(), /start date must be on or before/)
	assert.equal(page.requests.filter(request => request.kind === "list").at(-1).enabled, false)
	assert.equal(page.requests.filter(request => request.kind === "aging").at(-1).enabled, false)
	assert.equal(
		page.nodes().some(node => node.props["data-testid"] === "receivable-summary"),
		false
	)
})

test("foreign or late detail data cannot replace the selected canonical invoice", async () => {
	const page = mount({
		detailState: {
			data: invoice({
				id: 503,
				companyId: "foreign-company",
				customerName: "Foreign private customer",
			}),
		},
	})
	await page.click("Details", page.row(503))
	assert.match(text(page.dialog()), /Source customer/)
	assert.doesNotMatch(page.text(), /Foreign private customer/)
	page.detail.data = invoice({ id: 999, customerName: "Late unrelated customer" })
	page.render()
	assert.doesNotMatch(page.text(), /Late unrelated customer/)
})

test("load failures expose safe retry states instead of an empty register or invented zero balances", async () => {
	const page = mount({
		listState: { data: undefined, isError: true, error: new Error("SELECT private table failed") },
		agingState: { data: undefined, isError: true },
	})
	assert.match(page.text(), /Receivables could not be loaded/)
	assert.match(page.text(), /Aging could not be loaded/)
	assert.doesNotMatch(page.text(), /private table|No issued sales invoices/)
	assert.equal(
		page.nodes().some(node => node.props["data-testid"] === "receivable-summary"),
		false
	)
	await page.click("Retry receivables")
	await page.click("Retry aging")
	assert.deepEqual(
		page.requests.filter(request => request.kind.startsWith("retry-")),
		[{ kind: "retry-list" }, { kind: "retry-aging" }]
	)
})

test("failed refreshes retain canonical balances and realtime refresh only rereads sources", async () => {
	const page = mount({ listState: { isError: true } })
	assert.match(page.text(), /Showing the last loaded records/)
	assert.ok(page.row(503))
	await page.refresh()
	assert.deepEqual(
		page.requests.filter(request => request.kind.startsWith("retry-")),
		[{ kind: "retry-list" }, { kind: "retry-aging" }]
	)
})

test("AR hooks expose only canonical read queries and name the canonical get identifier explicitly", () => {
	const endpoint = name => ({ queryOptions: options => ({ endpoint: name, ...options }) })
	const hooks = load("apps/web/features/accounts-receivable/api/use-accounts-receivable.ts", {
		"@tanstack/react-query": { useQuery: options => options },
		"@/services/orpc/client": {
			orpc: {
				arInvoices: {
					list: endpoint("list"),
					get: endpoint("get"),
					agingSummary: endpoint("aging"),
				},
			},
		},
	})
	assert.deepEqual(Object.keys(hooks).sort(), [
		"useArAgingSummaryQuery",
		"useArInvoiceQuery",
		"useArInvoicesQuery",
	])
	assert.deepEqual(clone(hooks.useArInvoiceQuery(503).input), { salesInvoiceId: 503 })
	assert.equal(hooks.useArInvoiceQuery(null).enabled, false)
	assert.deepEqual(clone(hooks.useArAgingSummaryQuery({ receivableStatus: "Open" }).input), {
		receivableStatus: "Open",
	})
})

test("read-only details preserve source collection and refund records with their Philippine dates", async () => {
	const page = mount({
		invoices: [
			invoice({
				payments: [
					{
						id: 701,
						referenceNo: "SOURCE-COLLECTION",
						amount: "100.00",
						receivedAt: "2025-01-01T16:00:00.000Z",
						paymentMethod: "cash",
						status: "posted",
					},
					{
						id: 702,
						referenceNo: "SOURCE-REVERSAL",
						amount: "-40.00",
						receivedAt: "2025-01-02T16:00:00.000Z",
						paymentMethod: "cash",
						status: "refund",
					},
				],
			}),
		],
	})
	await page.click("Details", page.row(503))
	const detail = text(page.dialog())
	assert.match(detail, /SOURCE-COLLECTION/)
	assert.match(detail, /SOURCE-REVERSAL/)
	assert.match(detail, /Refund/)
	assert.match(detail, /PHP -40\.00/)
	assert.match(detail, /Jan 02, 2025|02 Jan 2025/)
	assert.match(detail, /Jan 03, 2025|03 Jan 2025/)
	const links = nodes(page.dialog()).filter(node => node.type === "Link" && text(node) === "View receipt")
	assert.deepEqual(
		clone(links.map(link => link.props.href)),
		[701, 702].map(paymentId => ({
			pathname: "/accounting/receipts",
			query: { search: invoice().transactionNo, paymentId },
		}))
	)
	assert.ok(page.requests.every(request => ["list", "aging", "detail"].includes(request.kind)))
})

test("a linked receipt can open the exact receivable even when it is missing from the current list", () => {
	const page = mount({ invoiceId: "503", invoices: [], detailState: { data: invoice() } })
	assert.ok(page.requests.some(request => request.kind === "detail" && request.salesInvoiceId === 503))
	assert.match(text(page.dialog()), /Canonical service/)
})

for (const [path, hook, ownKey] of [
	[
		"sales-invoice-official-receipt/api/use-sales-invoice-official-receipt.ts",
		"useCreateSalesInvoiceMutation",
		"salesInvoices",
	],
	["payments/api/use-payments.ts", "useCreatePaymentMutation", "payments"],
	[
		"accounts-payable/api/use-accounts-payable-ap.ts",
		"useCreateApSupplierInvoiceMutation",
		"accountsPayable",
	],
	["discounts/api/use-discounts.ts", "useApproveDiscountMutation", "discounts"],
	[
		"refund-transactions/api/use-refund-transactions.ts",
		"usePostRefundTransactionMutation",
		"refundTransactions",
	],
	[
		"void-transactions/api/use-void-transactions.ts",
		"usePostVoidTransactionMutation",
		"voidTransactions",
	],
	["sales-returns/api/use-sales-returns.ts", "usePostSalesReturnMutation", "salesReturns"],
]) {
	test(`${hook} waits for receivable and tax-source cache refresh after its canonical change`, async () => {
		const orpc = new Proxy(
			{},
			{
				get: (_, module) =>
					new Proxy(
						{ key: () => [module] },
						{
							get: (target, property) =>
								property === "key"
									? target.key
									: { mutationOptions: options => options, queryOptions: options => options },
						}
					),
			}
		)
		const sharedPath = "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"
		const shared = load(
			"apps/web/features/accounting-engine/lib/invalidate-accounting-posting-queries.ts",
			{ "@/services/orpc/client": { orpc } }
		)
		const refreshed = []
		let release,
			completed = false
		const pending = new Promise(resolve => {
			release = resolve
		})
		const hooks = load(`apps/web/features/${path}`, {
			"@/services/orpc/client": { orpc },
			[sharedPath]: shared,
			"@tanstack/react-query": {
				useMutation: options => options,
				useQuery: options => options,
				useQueryClient: () => ({
					invalidateQueries: ({ queryKey }) => {
						refreshed.push(queryKey[0])
						return queryKey[0] === "arInvoices" ? pending : Promise.resolve()
					},
				}),
			},
		})
		const refreshing = hooks[hook]()
			.onSuccess()
			.then(() => {
				completed = true
			})
		for (let count = 0; count < 20; count++) await Promise.resolve()
		assert.ok(refreshed.includes(ownKey))
		assert.ok(refreshed.includes("arInvoices"))
		assert.ok(refreshed.includes("taxManagement"))
		assert.equal(
			completed,
			false,
			"mutation success must wait until its canonical balances refresh"
		)
		release()
		await refreshing
		assert.equal(completed, true)
	})
}
