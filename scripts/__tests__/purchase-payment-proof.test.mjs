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
function load(path, imports = {}, globals = {}, appended = "") {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8") + appended, {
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
			File,
			FormData,
			WeakMap,
			Error,
			AbortController,
			fetch,
			...globals,
			require(name) {
				if (name in imports) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (
					name.startsWith("@/core/components/") ||
					name.startsWith("@hugeicons/") ||
					name.endsWith("/receipt-document") ||
					name.endsWith("/finance-summary-strip") ||
					name.endsWith("/source-document-toolbar") ||
					name.endsWith("/module-loading-skeleton") ||
					name.endsWith("/source-document-ocr-dialog") ||
					name.endsWith("/stored-document-viewer") ||
					name.endsWith("/table-skeleton-rows")
				)
					return names
				throw new Error(`Unexpected purchase payment import: ${name}`)
			},
		}
	)
	return module.exports
}
const proof = load("apps/web/features/accounts-payable/lib/payment-proof-attachment.ts")
const key = "companies/company-a/payment-proofs/11111111-1111-4111-8111-111111111111.pdf"
const acknowledged = file =>
	new Response(
		JSON.stringify({ key, url: `/upload/file?key=${encodeURIComponent(key)}`, size: file.size })
	)
const deferred = () => {
	let resolve, reject
	const promise = new Promise((yes, no) => {
		resolve = yes
		reject = no
	})
	return { promise, resolve, reject }
}
const nodes = value =>
	Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [
					value,
					...nodes(value.props?.children),
					...nodes(value.type === "PsmsModulePage" ? value.props?.headerChildren : null),
				]
			: []
const text = value =>
	Array.isArray(value)
		? value.map(text).join("")
		: value && typeof value === "object"
			? text(value.props?.children)
			: value == null || typeof value === "boolean"
				? ""
				: String(value)

async function mount({
	upload,
	save,
	invoices,
	purchaseOrders = [],
	advanceAccounts = [],
	vouchers = [],
	invoiceQueryState = {},
	onInvoiceRefetch,
	documentFetch,
	autoOpen = true,
	initialSearch = "",
} = {}) {
	const states = [],
		dependencies = [],
		effects = [],
		cleanups = []
	const uploads = [],
		payments = [],
		refreshed = [],
		events = [],
		invoiceRequests = [],
		orderRequests = [],
		documentRequests = []
	const invoiceDetailState = { ...invoiceQueryState }
	let cursor = 0,
		effectCursor = 0,
		dirty = false,
		tree,
		uuid = 0
	const navigations = []
	const router = { replace() {}, push: path => navigations.push(path) },
		searchParams = new URLSearchParams(initialSearch)
	const react = {
		useState(initial) {
			const slot = cursor++
			if (!(slot in states)) states[slot] = typeof initial === "function" ? initial() : initial
			return [
				states[slot],
				value => {
					states[slot] = typeof value === "function" ? value(states[slot]) : value
					dirty = true
				},
			]
		},
		useRef(initial) {
			const slot = cursor++
			if (!(slot in states)) states[slot] = { current: initial }
			return states[slot]
		},
		useMemo: callback => callback(),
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
	const invoiceData = invoices ?? [
		{
			id: 17,
			invoiceNo: "PI-17",
			supplierName: "Recorded Supplier",
			paymentStatus: "for_payment",
			postingStatus: "posted",
			historicalRecord: false,
			balanceDue: "1500.00",
			netAmount: "1500.00",
			grossAmount: "1500.00",
		},
	]
	const query = (data, name) => ({
		data,
		isLoading: false,
		refetch: async () => refreshed.push(name),
	})
	const imports = {
		react,
		"next/navigation": { useRouter: () => router, useSearchParams: () => searchParams },
		"@/core/lib/app-access": {},
		"@/core/lib/utils": { getApiUrl: () => "/api" },
		"@/services/better-auth/auth-client": {},
		"@/services/realtime/use-realtime-refresh": {},
		"@/features/accounting-fmis/accounting-modules": {
			ACCOUNTING_MODULES: [],
			getAccountingCategorySlug() {},
		},
		"@/features/accounts-payable/api/use-accounts-payable-ap": {
			useApPurchaseOrdersQuery: () => query(purchaseOrders, "purchaseOrders"),
			useApPurchaseOrderQuery: id => {
				orderRequests.push(id)
				return {
					...query(
						purchaseOrders.find(order => order.id === id),
						"order"
					),
					isFetching: false,
					isError: false,
				}
			},
			useApSupplierInvoicesQuery: () => query(invoiceData, "invoices"),
			useApSupplierInvoiceQuery: (id, enabled = true) => {
				invoiceRequests.push({ id, enabled })
				return {
					data: invoiceData.find(invoice => invoice.id === id),
					isLoading: false,
					isFetching: false,
					isError: false,
					...invoiceDetailState,
					refetch: async () => {
						refreshed.push("invoice")
						Object.assign(invoiceDetailState, await onInvoiceRefetch?.(id))
						dirty = true
					},
				}
			},
			useApVouchersQuery: () => query(vouchers, "vouchers"),
			useCreateApVoucherMutation: () => ({
				mutateAsync: async input => {
					payments.push(input)
					events.push("payment")
					return save?.(input) ?? { id: 33 }
				},
			}),
		},
		"@/features/accounts-payable/lib/payment-proof-attachment": {
			...proof,
			createPaymentProofAttachmentUploader: () =>
				proof.createPaymentProofAttachmentUploader(async (url, options) => {
					const file = options.body.get("file")
					uploads.push({ url, options, file })
					events.push("upload")
					return upload?.(file) ?? acknowledged(file)
				}),
		},
		"@/features/payments/api/use-payments": {},
		"@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt": {},
		"@/features/sales-invoice-official-receipt/lib/receipt-template": {},
		"@/app/(site)/(workspace)/accounting/components/record-pagination": {
			RecordPagination: "RecordPagination",
			useRecordPagination: rows => ({ pageItems: rows, pageSize: 10 }),
		},
	}
	const Page = load(
		"apps/web/features/payments/components/payments-page.tsx",
		imports,
		{
			URLSearchParams,
			crypto: { randomUUID: () => `request-${++uuid}` },
			fetch: async (url, options) => {
				if (url === "/api/setup/module-records?module=chart-of-accounts")
					return Response.json({ records: advanceAccounts })
				documentRequests.push({ url, options })
				if (documentFetch) return documentFetch(url, options)
				throw new Error("Unexpected document fetch")
			},
		},
		"\nexport { PurchasePaymentView }\n"
	).PurchasePaymentView
	function render() {
		cursor = effectCursor = 0
		dirty = false
		tree = Page({ breadcrumbs: [] })
		for (const effect of effects.splice(0)) effect()
	}
	async function flush() {
		for (let index = 0; index < 15; index++) {
			for (let tick = 0; tick < 20; tick++) await Promise.resolve()
			if (dirty) render()
		}
	}
	const page = {
		navigations,
		uploads,
		payments,
		refreshed,
		events,
		invoiceRequests,
		orderRequests,
		documentRequests,
		invoiceDetailState,
		render,
		flush,
		text: () => text(tree),
		node: type => nodes(tree).find(node => node.type === type),
		invoiceDialog: () =>
			nodes(tree).find(
				node =>
					node.type === "Dialog" &&
					node.props.open &&
					nodes(node).some(
						child => child.type === "DialogTitle" && /purchase invoice/i.test(text(child))
					)
			),
		attachment() {
			const component = nodes(this.invoiceDialog()).find(
				node => typeof node.type === "function" && node.type.name === "PurchaseInvoiceAttachment"
			)
			assert.ok(component, "the invoice dialog renders the linked attachment")
			return component.type(component.props)
		},
		async viewInvoice(index = 0) {
			const action = nodes(tree).filter(node => node.type === "DataTableRowActions")[index]
			assert.ok(action, "a purchase payment row is available")
			const view = action.props.customActions.find(item => item.label === "View purchase invoice")
			assert.ok(view, "the purchase payment exposes its linked invoice")
			view.onClick(action.props.row)
			render()
			await flush()
		},
		input(id) {
			const node = nodes(tree).find(node => node.props?.id === id)
			assert.ok(node, `Missing input ${id}`)
			return node
		},
		button(label) {
			const node = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(node, `Missing button ${label}`)
			return node
		},
		async click(label) {
			const button = this.button(label)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			await flush()
		},
		async change(id, value) {
			this.input(id).props.onChange({ target: { value } })
			await flush()
		},
		async file(file) {
			const target = { files: [file], value: file.name }
			this.input("purchase-payment-proof").props.onChange({ target })
			await flush()
			return target
		},
	}
	render()
	await flush()
	if (autoOpen) await page.click("Record Purchase Payment")
	return page
}

test("optional proof leaves the original purchase payment payload and money values unchanged", async () => {
	const page = await mount()
	assert.match(page.text(), /Proof of payment \(optional\)/)
	await page.change("purchase-payment-tendered", "800.00")
	await page.change("purchase-payment-applied", "750.25")
	await page.change("purchase-payment-reference", "  BANK-001  ")
	await page.change("purchase-payment-notes", "  installment  ")
	await page.click("Record Payment")
	assert.equal(page.uploads.length, 0)
	assert.deepEqual(JSON.parse(JSON.stringify(page.payments)), [
		{
			supplierInvoiceId: 17,
			amount: 750.25,
			paymentMethod: "bank_transfer",
			paymentReference: "BANK-001",
			notes: "installment",
			payImmediately: true,
		},
	])
	assert.equal(page.node("Dialog").props.open, false)
	assert.deepEqual(page.refreshed.sort(), ["invoices", "purchaseOrders", "vouchers"])
})

test("upload completes before payment creation and the submission lock spans both operations", async () => {
	const pendingUpload = deferred(),
		pendingPayment = deferred()
	const page = await mount({
		upload: () => pendingUpload.promise,
		save: () => pendingPayment.promise,
	})
	const file = new File(["original bank receipt"], "bank.pdf", { type: "application/pdf" })
	await page.file(file)
	const submit = page.button("Record Payment").props.onClick
	submit()
	submit()
	await page.flush()
	assert.equal(page.uploads.length, 1)
	assert.equal(page.payments.length, 0)
	assert.equal(page.node("fieldset").props.disabled, true)
	assert.equal(page.button("Saving payment…").props.disabled, true)
	page.node("Dialog").props.onOpenChange(false)
	await page.flush()
	assert.equal(page.node("Dialog").props.open, true)
	pendingUpload.resolve(acknowledged(file))
	await page.flush()
	assert.deepEqual(page.events, ["upload", "payment"])
	submit()
	await page.flush()
	assert.equal(page.payments.length, 1)
	assert.equal(page.payments[0].amount, 1500)
	assert.equal(page.payments[0].proofAttachmentKey, key)
	assert.equal(page.payments[0].proofAttachmentFileName, "bank.pdf")
	assert.equal(page.payments[0].proofAttachmentMimeType, "application/pdf")
	assert.equal(page.payments[0].proofAttachmentSize, file.size)
	pendingPayment.resolve({ id: 33 })
	await page.flush()
	assert.equal(page.node("Dialog").props.open, false)
	assert.doesNotMatch(page.text(), /bank\.pdf/)
	assert.equal(page.node("fieldset").props.disabled, false)
})

test("invalid selected proof is rejected locally without uploading or creating a payment", async () => {
	const page = await mount()
	for (const file of [
		new File(["<svg />"], "bank.svg", { type: "image/svg+xml" }),
		new File([], "bank.pdf", { type: "application/pdf" }),
		{ name: "large.pdf", type: "application/pdf", size: 5 * 1024 * 1024 + 1 },
	]) {
		const target = await page.file(file)
		assert.equal(target.value, file.name)
		assert.ok(nodes(page.node("fieldset")).some(node => node.props?.role === "alert"))
		await page.click("Record Payment")
		assert.equal(page.node("Dialog").props.open, true)
		assert.equal(page.uploads.length, 0)
		assert.equal(page.payments.length, 0)
	}
	await page.click("Remove")
	assert.equal(
		nodes(page.node("fieldset")).some(node => node.props?.role === "alert"),
		false
	)
	await page.click("Record Payment")
	assert.equal(page.uploads.length, 0)
	assert.equal(page.payments.length, 1)
})

test("invalid payment amounts never upload proof or submit money", async () => {
	for (const [tendered, applied] of [
		["0", "0"],
		["100", "-1"],
		["100", "101"],
		["2000", "1600"],
		["Infinity", "10"],
		["100", "NaN"],
	]) {
		const page = await mount()
		await page.file(new File(["original"], "bank.pdf", { type: "application/pdf" }))
		await page.change("purchase-payment-tendered", tendered)
		await page.change("purchase-payment-applied", applied)
		await page.click("Record Payment")
		assert.equal(page.uploads.length, 0, `${tendered}/${applied}`)
		assert.equal(page.payments.length, 0, `${tendered}/${applied}`)
		assert.equal(page.node("Dialog").props.open, true)
		assert.ok(nodes(page.node("fieldset")).some(node => node.props?.role === "alert"))
	}
})

test("upload failure retains the selected proof and entered reference for a successful retry", async () => {
	let failed = false
	const page = await mount({
		upload: file => {
			if (!failed) {
				failed = true
				throw new Error("Storage unavailable")
			}
			return acknowledged(file)
		},
	})
	await page.file(new File(["original"], "bank.pdf", { type: "application/pdf" }))
	await page.change("purchase-payment-reference", "BANK-RETRY")
	await page.click("Record Payment")
	assert.equal(page.payments.length, 0)
	assert.match(page.text(), /Storage unavailable/)
	assert.match(page.text(), /bank\.pdf/)
	assert.equal(page.input("purchase-payment-reference").props.value, "BANK-RETRY")
	assert.equal(page.node("Dialog").props.open, true)
	await page.click("Record Payment")
	assert.equal(page.uploads.length, 2)
	assert.equal(page.payments.length, 1)
	assert.equal(page.payments[0].paymentReference, "BANK-RETRY")
	assert.equal(page.node("Dialog").props.open, false)
})

test("payment-save retry reuses the acknowledged original and stable generated reference", async () => {
	let failed = false
	const page = await mount({
		save: () => {
			if (!failed) {
				failed = true
				throw new Error("Payment response unavailable")
			}
			return { id: 33 }
		},
	})
	await page.file(new File(["original"], "bank.pdf", { type: "application/pdf" }))
	await page.click("Record Payment")
	assert.match(page.text(), /proof upload is retained/)
	assert.match(page.text(), /bank\.pdf/)
	assert.equal(page.node("Dialog").props.open, true)
	await page.click("Record Payment")
	assert.equal(page.uploads.length, 1)
	assert.equal(page.payments.length, 2)
	assert.equal(page.payments[0].paymentReference, page.payments[1].paymentReference)
	assert.match(page.payments[0].paymentReference, /^PAY-/)
	assert.deepEqual(page.payments[0], page.payments[1])
	assert.equal(page.node("Dialog").props.open, false)
	assert.doesNotMatch(page.text(), /bank\.pdf/)
	await page.click("Record Purchase Payment")
	assert.doesNotMatch(page.text(), /bank\.pdf/)
	assert.equal(page.input("purchase-payment-reference").props.value, "")
})

test("removing selected proof records a payment without attachment fields", async () => {
	const page = await mount()
	await page.file(new File(["original"], "bank.pdf", { type: "application/pdf" }))
	await page.click("Remove")
	assert.doesNotMatch(page.text(), /bank\.pdf/)
	await page.click("Record Payment")
	assert.equal(page.uploads.length, 0)
	assert.equal(
		Object.keys(page.payments[0]).some(name => name.startsWith("proofAttachment")),
		false
	)
})

test("historical purchase payments require the actual date and send the verified date unchanged", async () => {
	const page = await mount({
		invoices: [
			{
				id: 17,
				invoiceNo: "HIST-17",
				supplierName: "Recorded Supplier",
				paymentStatus: "for_payment",
				postingStatus: "posted",
				historicalRecord: true,
				balanceDue: "1500.00",
			},
		],
	})
	await page.click("Record Payment")
	assert.equal(page.payments.length, 0)
	assert.match(page.text(), /verified actual payment date/)
	await page.change("purchase-payment-date", "2024-05-03")
	await page.click("Record Payment")
	assert.equal(page.payments.length, 0)
	assert.match(page.text(), /verified original payment reference/)
	await page.change("purchase-payment-reference", "BANK-ORIGINAL-9")
	await page.click("Record Payment")
	assert.equal(page.payments[0].paidAt, "2024-05-03")
})

test("unposted historical drafts cannot be selected or paid", async () => {
	const page = await mount({
		invoices: [
			{
				id: 17,
				invoiceNo: "HIST-DRAFT",
				supplierName: "Recorded Supplier",
				paymentStatus: "for_payment",
				postingStatus: "unposted",
				historicalRecord: true,
				balanceDue: "1500.00",
			},
		],
	})
	assert.equal(page.button("Record Payment").props.disabled, true)
	page.button("Record Payment").props.onClick()
	await page.flush()
	assert.equal(page.payments.length, 0)
	assert.match(page.text(), /Select an unpaid purchase invoice/)
})

test("the invoice detail hook fetches only selected positive IDs and always revalidates a reopened invoice", () => {
	const queries = []
	const hooks = load("apps/web/features/accounts-payable/api/use-accounts-payable-ap.ts", {
		"@tanstack/react-query": {
			useQuery: options => {
				queries.push(options)
				return options
			},
			useMutation() {},
			useQueryClient() {},
		},
		"@/services/orpc/client": {
			orpc: { accountsPayable: { getInvoice: { queryOptions: options => options } } },
		},
		"@/features/accounting-engine/lib/invalidate-accounting-posting-queries": {
			invalidateAccountingPostingQueries() {},
		},
	})
	for (const id of [null, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
		assert.equal(hooks.useApSupplierInvoiceQuery(id).enabled, false)
	assert.equal(queries[0].input.id, 0)
	assert.equal(hooks.useApSupplierInvoiceQuery(17, false).enabled, false)
	for (let open = 0; open < 2; open++) {
		const options = hooks.useApSupplierInvoiceQuery(17)
		assert.equal(options.input.id, 17)
		assert.equal(options.enabled, true)
		assert.equal(options.staleTime, 0)
	}
})

const paidInvoice = {
	id: 17,
	invoiceNo: "PURCHASE-000017",
	supplierId: 7,
	supplierName: "Verified Paid Supplier",
	supplierTin: "123-456-789-000",
	invoiceDate: "2026-10-27T00:00:00+08:00",
	dueDate: null,
	paymentStatus: "paid",
	postingStatus: "posted",
	approvalStatus: "approved",
	discrepancyStatus: "none",
	historicalRecord: false,
	balanceDue: "0.00",
	amountPaid: "1500.00",
	grossAmount: "1500.00",
	taxAmount: "0.00",
	totalAmount: "1500.00",
	attachmentKey: null,
	attachmentFileName: null,
	attachmentMimeType: null,
	attachmentSize: null,
	lines: [
		{
			id: 1,
			lineNo: 1,
			description: "Verified purchased service",
			quantity: "1",
			unitCost: "1500.00",
			taxAmount: "0.00",
			lineTotal: "1500.00",
		},
	],
}
const paidVoucher = {
	id: 501,
	voucherNo: "PV-000501",
	supplierInvoiceId: paidInvoice.id,
	supplierInvoiceNo: paidInvoice.invoiceNo,
	supplierName: paidInvoice.supplierName,
	amount: "1500.00",
	paymentMethod: "cash",
	paymentReference: "SOURCE-501",
	status: "paid",
	createdAt: "2026-10-27T00:00:00+08:00",
}
function assertReadOnlyInvoice(page, invoice = paidInvoice) {
	const dialog = page.invoiceDialog()
	assert.ok(dialog, "the invoice action opens a visible dialog")
	assert.ok(text(dialog).includes(invoice.invoiceNo))
	assert.ok(text(dialog).includes(invoice.supplierName))
	assert.ok(text(dialog).includes(invoice.lines[0].description))
	assert.equal(page.payments.length, 0)
	assert.equal(page.uploads.length, 0)
}

test("View purchase invoice opens the actual linked fully paid invoice without starting another payment", async () => {
	const page = await mount({ invoices: [paidInvoice], vouchers: [paidVoucher], autoOpen: false })
	assert.equal(page.invoiceDialog(), undefined)
	await page.viewInvoice()
	assertReadOnlyInvoice(page)
	assert.equal(page.invoiceRequests.at(-1).id, 17)
	assert.equal(page.documentRequests.length, 0)
})

test("a purchase payment opens its invoice while the invoice list is missing and waits for scoped detail", async () => {
	const page = await mount({
		invoices: [],
		vouchers: [paidVoucher],
		autoOpen: false,
		invoiceQueryState: { data: undefined, isLoading: true },
	})
	await page.viewInvoice()
	assert.ok(page.invoiceDialog())
	assert.match(text(page.invoiceDialog()), /Loading purchase invoice/i)
	assert.equal(page.invoiceRequests.at(-1).id, 17)
	Object.assign(page.invoiceDetailState, { data: paidInvoice, isLoading: false })
	page.render()
	await page.flush()
	assertReadOnlyInvoice(page)
})

test("a failed purchase invoice read hides cached details and retries without submitting a payment", async () => {
	const page = await mount({
		invoices: [paidInvoice],
		vouchers: [paidVoucher],
		autoOpen: false,
		invoiceQueryState: {
			data: paidInvoice,
			isError: true,
			error: new Error("SELECT private_table failed"),
		},
		onInvoiceRefetch: id => {
			assert.equal(id, 17)
			return { data: paidInvoice, isError: false }
		},
	})
	await page.viewInvoice()
	assert.ok(page.invoiceDialog())
	assert.doesNotMatch(
		text(page.invoiceDialog()),
		/PURCHASE-000017|Verified purchased service|private_table/
	)
	await page.click("Retry purchase invoice")
	assertReadOnlyInvoice(page)
	assert.deepEqual(page.refreshed, ["invoice"])
})

test("cached purchase invoice details stay hidden until the fresh ownership check finishes", async () => {
	const page = await mount({
		invoices: [paidInvoice],
		vouchers: [paidVoucher],
		autoOpen: false,
		invoiceQueryState: { data: paidInvoice, isFetching: true },
	})
	await page.viewInvoice()
	assert.ok(page.invoiceDialog())
	assert.match(text(page.invoiceDialog()), /Loading purchase invoice/i)
	assert.doesNotMatch(text(page.invoiceDialog()), /PURCHASE-000017|Verified purchased service/)
	Object.assign(page.invoiceDetailState, { isFetching: false })
	page.render()
	await page.flush()
	assertReadOnlyInvoice(page)
})

test("wrong and late purchase invoice IDs cannot replace the selected payment's linked invoice", async () => {
	const second = {
		...paidInvoice,
		id: 28,
		invoiceNo: "PURCHASE-000028",
		supplierName: "Second supplier",
		lines: [{ ...paidInvoice.lines[0], description: "Second invoice service" }],
	}
	const page = await mount({
		invoices: [paidInvoice, second],
		vouchers: [
			paidVoucher,
			{ ...paidVoucher, id: 502, supplierInvoiceId: 28, supplierInvoiceNo: second.invoiceNo },
		],
		autoOpen: false,
		invoiceQueryState: { data: paidInvoice },
	})
	await page.viewInvoice(0)
	assertReadOnlyInvoice(page)
	await page.viewInvoice(1)
	assert.equal(page.invoiceRequests.at(-1).id, 28)
	assert.doesNotMatch(text(page.invoiceDialog()), /PURCHASE-000017|Verified purchased service/)
	Object.assign(page.invoiceDetailState, { data: second })
	page.render()
	await page.flush()
	assertReadOnlyInvoice(page, second)
	Object.assign(page.invoiceDetailState, {
		data: { ...paidInvoice, attachmentKey: "companies/foreign/supplier-invoices/stale.pdf" },
	})
	page.render()
	await page.flush()
	assert.doesNotMatch(
		text(page.invoiceDialog()),
		/PURCHASE-000017|Verified purchased service|Second invoice service/
	)
	assert.equal(page.documentRequests.length, 0)
	assert.equal(page.payments.length, 0)
	assert.equal(page.uploads.length, 0)
})

test("attachment failures expose retry and a late old signed URL cannot replace the newly selected invoice file", async () => {
	const oldKey = "companies/company-a/supplier-invoices/old.pdf"
	const newKey = "companies/company-a/supplier-invoices/new.pdf"
	const first = {
		...paidInvoice,
		attachmentKey: oldKey,
		attachmentFileName: "old.pdf",
		attachmentMimeType: "application/pdf",
	}
	const second = {
		...first,
		id: 28,
		invoiceNo: "PURCHASE-000028",
		attachmentKey: newKey,
		attachmentFileName: "new.pdf",
	}
	const oldResponse = deferred()
	let oldAttempts = 0
	const newUrl = "https://storage.invalid/new-invoice.pdf"
	const oldUrl = "https://storage.invalid/old-invoice.pdf"
	const page = await mount({
		invoices: [first, second],
		vouchers: [paidVoucher, { ...paidVoucher, id: 502, supplierInvoiceId: 28 }],
		autoOpen: false,
		documentFetch: url => {
			const key = new URL(url, "https://frontend.invalid").searchParams.get("key")
			if (key === oldKey) {
				oldAttempts++
				if (oldAttempts === 1) return new Response("", { status: 503 })
				if (oldAttempts === 2) return Response.json({ url: "javascript:unsafe()" })
				return oldResponse.promise
			}
			assert.equal(key, newKey)
			return Response.json({ url: newUrl })
		},
	})
	await page.viewInvoice(0)
	const failed = page.attachment()
	assert.match(text(failed), /Unable to load the purchase invoice attachment/)
	assert.doesNotMatch(text(failed), /Loading attached purchase invoice/)
	assert.ok(nodes(failed).some(node => node.props?.role === "alert"))
	const retry = nodes(failed).find(
		node => node.type === "Button" && text(node) === "Retry attachment"
	)
	assert.ok(retry)
	retry.props.onClick()
	await page.flush()
	assert.equal(oldAttempts, 2)
	assert.match(text(page.attachment()), /purchase invoice attachment is unavailable/)
	assert.doesNotMatch(text(page.attachment()), /Loading attached purchase invoice/)
	const retryInvalid = nodes(page.attachment()).find(
		node => node.type === "Button" && text(node) === "Retry attachment"
	)
	assert.ok(retryInvalid)
	retryInvalid.props.onClick()
	await page.flush()
	assert.equal(oldAttempts, 3)
	assert.match(text(page.attachment()), /Loading attached purchase invoice/)
	const pendingOldRequest = page.documentRequests.at(-1)
	await page.viewInvoice(1)
	assert.equal(pendingOldRequest.options.signal.aborted, true)
	assert.equal(nodes(page.attachment()).find(node => node.type === "iframe").props.src, newUrl)
	oldResponse.resolve(Response.json({ url: oldUrl }))
	await page.flush()
	const current = page.attachment()
	assert.equal(nodes(current).find(node => node.type === "iframe").props.src, newUrl)
	assert.equal(nodes(current).find(node => node.type === "a").props.href, newUrl)
	assert.equal(JSON.stringify(current).includes(oldUrl), false)
	assert.equal(page.documentRequests.length, 4)
	assert.equal(page.payments.length, 0)
	assert.equal(page.uploads.length, 0)
})

const unpaidOrder = {
	id: 17,
	poNo: "PO-000017",
	supplierName: "Order Supplier",
	poDate: "2026-11-10T00:00:00.000Z",
	status: "draft",
	paymentStatus: "for_payment",
	amountPaid: "0.00",
	balanceDue: "500.00",
	totalAmount: "500.00",
	attachmentKey: null,
	attachmentFileName: null,
	attachmentMimeType: null,
	lines: [],
}

test("purchase orders remain unpaid on page load and manual payment uses the order ID even when an invoice has the same ID", async () => {
	const page = await mount({
		purchaseOrders: [unpaidOrder],
		autoOpen: false,
		advanceAccounts: [
			{
				id: "64",
				accountCode: "1220",
				accountName: "Advances to Suppliers",
				accountType: "Asset",
				normalBalance: "Debit",
				status: "Active",
				isPostingAccount: "Yes",
			},
		],
	})
	assert.equal(page.payments.length, 0)
	await page.click("Record Purchase Payment")
	const selector = nodes(page.node("PsmsModulePage")).find(
		node =>
			node.type === "Select" &&
			nodes(node).some(child => child.props?.id === "purchase-payment-invoice")
	)
	selector.props.onValueChange("purchase_order:17")
	await page.flush()
	assert.match(page.text(), /PO-000017/)
	assert.match(page.text(), /supplier advance/)
	const accountSelector = nodes(page.node("PsmsModulePage")).find(
		node =>
			node.type === "Select" &&
			nodes(node).some(child => child.props?.id === "purchase-payment-advance-account")
	)
	accountSelector.props.onValueChange("64")
	await page.flush()
	assert.match(text(page.input("purchase-payment-advance-account")), /1220 · Advances to Suppliers/)
	await page.change("purchase-payment-applied", "200.25")
	await page.change("purchase-payment-reference", "ORDER-PAY-1")
	await page.click("Record Payment")
	assert.deepEqual(JSON.parse(JSON.stringify(page.payments)), [
		{
			purchaseOrderId: 17,
			supplierAdvanceAccountId: 64,
			amount: 200.25,
			paymentMethod: "bank_transfer",
			paymentReference: "ORDER-PAY-1",
			payImmediately: true,
		},
	])
	assert.deepEqual(page.refreshed.sort(), ["invoices", "purchaseOrders", "vouchers"])
})

test("paid, cancelled and closed orders cannot be selected for another payment", async () => {
	const page = await mount({
		invoices: [],
		purchaseOrders: [
			{ ...unpaidOrder, id: 21, poNo: "PAID-ORDER", paymentStatus: "paid", balanceDue: "0.00" },
			{ ...unpaidOrder, id: 22, poNo: "CANCELLED-ORDER", status: "cancelled" },
			{ ...unpaidOrder, id: 23, poNo: "CLOSED-ORDER", status: "closed" },
		],
	})
	assert.doesNotMatch(page.text(), /PAID-ORDER|CANCELLED-ORDER|CLOSED-ORDER/)
	assert.equal(page.button("Record Payment").props.disabled, true)
	assert.equal(page.payments.length, 0)
})

test("a failed purchase-order payment retains a stable request reference for retry", async () => {
	let attempts = 0
	const page = await mount({
		invoices: [],
		purchaseOrders: [unpaidOrder],
		save: async () => {
			if (++attempts === 1) throw new Error("Temporary payment failure")
			return { id: 91 }
		},
	})
	await page.click("Record Payment")
	assert.match(page.text(), /Temporary payment failure/)
	await page.click("Record Payment")
	assert.equal(page.payments.length, 2)
	assert.equal(page.payments[0].purchaseOrderId, 17)
	assert.equal(page.payments[0].paymentReference, page.payments[1].paymentReference)
	assert.equal(page.payments[0].amount, 500)
})

test("purchase-order payment details open read-only within Payments without loading an invoice with a colliding ID", async () => {
	const page = await mount({
		purchaseOrders: [unpaidOrder],
		autoOpen: false,
		vouchers: [
			{
				id: 91,
				sourceType: "purchase_order",
				sourceNo: unpaidOrder.poNo,
				purchaseOrderId: 17,
				supplierInvoiceId: null,
				supplierInvoiceNo: null,
				voucherNo: "DV-000091",
				amount: "500.00",
				status: "paid",
				paidAt: "2026-11-11",
				supplierName: unpaidOrder.supplierName,
			},
		],
	})
	const action = nodes(page.node("PsmsModulePage")).find(
		node => node.type === "DataTableRowActions"
	)
	const view = action.props.customActions.find(item => item.label === "View purchase order")
	assert.ok(view)
	view.onClick(action.props.row)
	page.render()
	await page.flush()
	assert.deepEqual(page.navigations, [])
	assert.equal(page.orderRequests.at(-1), 17)
	assert.match(page.text(), /Purchase Order PO-000017/)
	assert.equal(
		page.invoiceRequests.some(request => request.id === 17),
		false
	)
	assert.equal(page.payments.length, 0)
})

test("the order payment link preselects its unpaid order without recording money automatically", async () => {
	const page = await mount({
		purchaseOrders: [unpaidOrder],
		autoOpen: false,
		initialSearch: "create=1&purchaseOrderId=17",
	})
	assert.equal(page.node("Dialog").props.open, true)
	assert.equal(page.input("purchase-payment-applied").props.value, "500.00")
	assert.match(page.text(), /Order Supplier · PO-000017/)
	assert.equal(page.payments.length, 0)
	await page.click("Record Payment")
	assert.equal(page.payments[0].purchaseOrderId, 17)
	assert.equal(page.payments[0].supplierInvoiceId, undefined)
})

test("supplier advances do not offer settlement, inventory, receivable or input-tax control accounts", async () => {
	const asset = {
		accountType: "Asset",
		normalBalance: "Debit",
		status: "Active",
		isPostingAccount: "Yes",
	}
	const page = await mount({
		invoices: [],
		purchaseOrders: [unpaidOrder],
		advanceAccounts: [
			{ ...asset, id: "1", accountCode: "1010", accountName: "CONTROL-CASH" },
			{ ...asset, id: "2", accountCode: "1310", accountName: "CONTROL-TAX" },
			{ ...asset, id: "3", accountCode: "9901", accountName: "Input VAT Custom" },
			{ ...asset, id: "4", accountCode: "9902", accountName: "Cash Clearing Custom" },
			{ ...asset, id: "5", accountCode: "9903", accountName: "Inventory Custom" },
			{ ...asset, id: "6", accountCode: "9904", accountName: "Accounts Receivable Custom" },
			{ ...asset, id: "7", accountCode: "9905", accountName: "Prepayments to Suppliers" },
		],
	})
	const selector = nodes(page.node("PsmsModulePage")).find(
		node =>
			node.type === "Select" &&
			nodes(node).some(child => child.props?.id === "purchase-payment-advance-account")
	)
	assert.match(text(selector), /9905 · Prepayments to Suppliers/)
	assert.doesNotMatch(
		text(selector),
		/CONTROL-CASH|CONTROL-TAX|Input VAT Custom|Cash Clearing Custom|Inventory Custom|Accounts Receivable Custom/
	)
	assert.equal(page.payments.length, 0)
})

test("orders linked to an existing supplier invoice cannot also be selected as unpaid advances", async () => {
	const page = await mount({
		invoices: [{ ...paidInvoice, purchaseOrderId: 17, approvalStatus: "approved" }],
		purchaseOrders: [unpaidOrder],
	})
	assert.equal(page.button("Record Payment").props.disabled, true)
	assert.doesNotMatch(page.text(), /Order: PO-000017/)
	assert.equal(page.payments.length, 0)
})
