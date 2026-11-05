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

async function mount({ upload, save, invoices } = {}) {
	const states = [],
		dependencies = [],
		effects = [],
		cleanups = []
	const uploads = [],
		payments = [],
		refreshed = [],
		events = []
	let cursor = 0,
		effectCursor = 0,
		dirty = false,
		tree,
		uuid = 0
	const router = { replace() {} },
		searchParams = new URLSearchParams()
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
			useApSupplierInvoicesQuery: () => query(invoiceData, "invoices"),
			useApVouchersQuery: () => query([], "vouchers"),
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
			fetch: async () => {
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
		uploads,
		payments,
		refreshed,
		events,
		flush,
		text: () => text(tree),
		node: type => nodes(tree).find(node => node.type === type),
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
	await page.click("Record Purchase Payment")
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
	assert.deepEqual(page.refreshed.sort(), ["invoices", "vouchers"])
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
