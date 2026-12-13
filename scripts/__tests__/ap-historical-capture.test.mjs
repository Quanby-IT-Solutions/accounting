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
				if (name === "next/link") return { __esModule: true, default: "Link" }
				if (name === "@repo/contracts/withholding-amount")
					return load("packages/contracts/src/withholding-amount.ts", {
						"./expanding-withholding-tax.js": { findWithholdingAtc: () => null },
					})
				if (name.endsWith("/purchase-vat"))
					return load("apps/web/features/accounts-payable/lib/purchase-vat.ts")
				if (name.endsWith("/use-bir-compliance"))
					return {
						useBirFormsQuery: () => ({ data: [], isLoading: false, isError: false }),
					}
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
const nodes = value =>
	Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object" && !(value.type === "Dialog" && !value.props.open)
			? [
					value,
					...nodes(value.props?.children),
					...nodes(value.type === "PsmsModulePage" ? value.props?.headerChildren : null),
				]
			: []
const text = value =>
	Array.isArray(value)
		? value.map(text).join("")
		: value && typeof value === "object" && !(value.type === "Dialog" && !value.props.open)
			? text(value.props?.children)
			: value == null || typeof value === "boolean"
				? ""
				: String(value)

const apiErrors = load("apps/web/core/lib/api-error.ts")

async function mount(invoices = [], initialSearch = "", options = {}) {
	const states = [],
		deps = [],
		effects = [],
		creates = [],
		invoiceInputs = [],
		orderInputs = [],
		approvals = [],
		posts = [],
		uploads = [],
		proofUploads = [],
		poCreates = [],
		navigations = []
	const orders = options.orders ?? []
	let cursor = 0,
		effectCursor = 0,
		dirty = false,
		tree
	const react = {
		useState(initial) {
			const i = cursor++
			if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial
			return [
				states[i],
				value => {
					states[i] = typeof value === "function" ? value(states[i]) : value
					dirty = true
				},
			]
		},
		useRef(initial) {
			const i = cursor++
			if (!(i in states)) states[i] = { current: initial }
			return states[i]
		},
		useMemo: fn => fn(),
		useEffect(fn, next) {
			const i = effectCursor++
			if (!deps[i] || next.some((value, j) => !Object.is(value, deps[i][j]))) {
				deps[i] = next
				effects.push(fn)
			}
		},
	}
	const postingAccounts = {
		accounts: [
			{ id: 11, accountCode: "1310", accountName: "Input VAT", accountType: "asset" },
			{ id: 33, accountCode: "5000", accountName: "Purchases", accountType: "expense" },
			{
				id: 22,
				accountCode: "2220",
				accountName: "Withholding Tax Payable",
				accountType: "liability",
			},
		],
		inputVatAccountId: 11,
		expenseAccountId: null,
		apControlAccountId: null,
		withholdingPayableAccountId: null,
		...(options.postingAccounts ?? {}),
	}
	const q = data => ({ data, isLoading: false, isError: false, refetch: async () => ({ data }) })
	const mutation = fn => ({
		isPending: false,
		mutateAsync:
			fn ??
			(async () => {
				throw new Error("Unexpected financial mutation")
			}),
	})
	const api = {
		useApPurchaseOrdersQuery: (input, enabled) => {
			orderInputs.push({ input, enabled })
			return q(orders)
		},
		useApPurchaseOrderQuery: id => ({
			...q(orders.find(order => order.id === id)),
			isFetching: false,
		}),
		useApSupplierInvoicesQuery: input => {
			invoiceInputs.push(input)
			return q(invoices)
		},
		useApVouchersQuery: () => q([]),
		useApPostingAccountsQuery: () => ({
			...q(postingAccounts),
			refetch: async () => {
				const saved = creates.at(-1) ?? poCreates.at(-1)
				if (saved?.saveWithholdingAccount && saved.withholdingPayableAccountId)
					postingAccounts.withholdingPayableAccountId = saved.withholdingPayableAccountId
				if (saved?.saveInputVatAccount && saved.inputVatAccountId)
					postingAccounts.inputVatAccountId = saved.inputVatAccountId
				return { data: postingAccounts }
			},
		}),
		useCreateApPurchaseOrderMutation: () =>
			mutation(async input => {
				poCreates.push(input)
				return { id: 7, ...input, paymentStatus: "for_payment" }
			}),
		useCreateApVoucherMutation: () => mutation(),
		useApproveApVoucherMutation: () => mutation(),
		useReverseApVoucherMutation: () => mutation(),
		useCreateApSupplierInvoiceMutation: () =>
			mutation(async input => {
				creates.push(input)
				if (options.saveInvoice) await options.saveInvoice(input)
				const saved = {
					id: 9,
					...input,
					postingStatus: input.historicalRecord ? "unposted" : "posted",
					approvalStatus: input.historicalRecord ? "pending" : "approved",
					historicalFactsConfirmed: false,
					historicalPayableConfirmed: false,
					historicalBuyerVatRegistrationType: input.historicalBuyerVatRegistrationType ?? null,
					paymentStatus: input.cashDisbursement ? "paid" : "for_payment",
					totalAmount: "1000.00",
					balanceDue: input.cashDisbursement ? "0.00" : "1000.00",
					supplierName: "Source supplier",
					attachmentKey: null,
					lines: input.lines ?? [],
				}
				invoices.push(saved)
				return saved
			}),
		useApproveApSupplierInvoiceMutation: () =>
			mutation(async input => {
				approvals.push(input)
				return {
					...invoices[0],
					...input,
					attachmentKey: input.attachmentKey,
					approvalStatus: "approved",
				}
			}),
		usePostApSupplierInvoiceMutation: () =>
			mutation(async input => {
				posts.push(input)
				return { ...invoices[0], postingStatus: "posted" }
			}),
	}
	const Page = load(
		"apps/web/features/accounts-payable/components/purchase-documents-workspace.tsx",
		{
			react,
			"next/navigation": {
				useRouter: () => ({ replace() {}, push: url => navigations.push(url) }),
				useSearchParams: () =>
					new URLSearchParams(
						options.view
							? { view: String(options.view) }
							: initialSearch
								? { search: initialSearch }
								: {}
					),
			},
			"@/core/lib/api-error": apiErrors,
			"@/core/lib/utils": { getApiUrl: () => "/api" },
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({
						isPending: false,
						data: {
							user: options.viewer
								? {
										role: "super_administrator",
										workspaceRole: "viewer",
										isReadOnlyWorkspace: true,
									}
								: { role: "accountant" },
						},
					}),
				},
			},
			"@/features/accounts-payable/api/use-accounts-payable-ap": api,
			"@/features/gam/suppliers/api/use-suppliers": {
				useSuppliersQuery: () =>
					q(options.suppliers ?? [{ id: 1, name: "Source supplier", status: "Active" }]),
			},
			"@/features/accounts-payable/lib/purchase-invoice-ocr": {},
			"@/features/source-document-ocr/lib/invoice-ocr-mapping": {
				invoiceOcrAmountMismatch: () => false,
			},
			"@/features/accounts-payable/lib/supplier-invoice-attachment": {
				validateSupplierInvoiceFile: () => null,
				createSupplierInvoiceAttachmentUploader: () => async file => {
					uploads.push(file)
					if (options.upload) await options.upload(file)
					return {
						key: "companies/company-a/supplier-invoices/source.pdf",
						fileName: file.name,
						mimeType: file.type,
						size: file.size,
					}
				},
			},
			"@/features/accounts-payable/lib/payment-proof-attachment": {
				validatePaymentProofFile: () => null,
				createPaymentProofAttachmentUploader: () => async file => {
					proofUploads.push(file)
					return {
						key: "companies/company-a/payment-proofs/proof.pdf",
						fileName: file.name,
						mimeType: file.type,
						size: file.size,
					}
				},
			},
			"@/app/(site)/(workspace)/accounting/components/record-pagination": {
				RecordPagination: "RecordPagination",
				useRecordPagination: rows => ({ pageItems: rows }),
			},
		},
		{
			URLSearchParams,
			Date: class UTCBrowserDate extends Date {
				toLocaleDateString(locale, options = {}) {
					return super.toLocaleDateString(locale, { timeZone: "UTC", ...options })
				}
			},
			crypto: { randomUUID: () => "line-new" },
			fetch: async () => ({ ok: true, json: async () => ({ url: "/safe-original" }) }),
		}
	).default
	function render() {
		cursor = effectCursor = 0
		dirty = false
		tree = Page({ documentKind: options.documentKind })
		for (const fn of effects.splice(0)) fn()
	}
	async function flush() {
		for (let i = 0; i < 12; i++) {
			await Promise.resolve()
			if (dirty) render()
		}
	}
	const page = {
		creates,
		poCreates,
		proofUploads,
		navigations,
		invoiceInputs,
		orderInputs,
		approvals,
		posts,
		uploads,
		flush,
		text: () => text(tree),
		all: () => nodes(tree),
		node(id) {
			const found = nodes(tree).find(node => node.props?.id === id)
			assert.ok(found, `Missing ${id}`)
			return found
		},
		button(label) {
			const found = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(found, `Missing button ${label}`)
			return found
		},
		async click(label) {
			const button = this.button(label)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			await flush()
		},
		async change(id, value) {
			this.node(id).props.onChange({ target: { value } })
			await flush()
		},
		async file(id, file) {
			this.node(id).props.onChange({ target: { files: [file] } })
			await flush()
		},
		async select(id, value) {
			const trigger = this.node(id)
			const select = nodes(tree).find(
				node => node.type === "Select" && nodes(node.props.children).includes(trigger)
			)
			assert.ok(select)
			select.props.onValueChange(value)
			await flush()
		},
	}
	render()
	await flush()
	return page
}

test("create purchase invoice has no record type and always saves a new paid invoice", async () => {
	const page = await mount()
	await page.click("Add Purchase Invoice")
	assert.equal(
		page.all().some(node => node.props?.id === "purchase-capture-mode"),
		false
	)
	assert.doesNotMatch(page.text(), /Record type|Historical record|Save Historical Draft/)
	assert.match(page.text(), /Create Purchase Invoice/)
	assert.equal(page.node("purchase-invoice-date").props.value.length > 0, true)
	assert.ok(page.all().some(node => node.props?.id === "purchase-disbursement-method"))
	await fillPurchase(page, "PI-NEW-42")
	await page.click("Create Paid Purchase Invoice")
	assert.equal(page.creates.length, 1)
	assert.equal(page.uploads.length, 0)
	assert.equal(page.posts.length, 0)
	assert.equal(page.approvals.length, 0)
	assert.equal(page.creates[0].invoiceNo, "PI-NEW-42")
	assert.equal(page.creates[0].invoiceDate, "2026-11-11")
	assert.equal(page.creates[0].cashDisbursement.paymentMethod, "cash")
	assert.equal("historicalRecord" in page.creates[0], false)
	assert.equal("hasReceipt" in page.creates[0], false)
	assert.match(page.text(), /Paid/)
})

test("purchase invoice details separate net payable, amount paid, and the recorded balance", async () => {
	const invoices = [
		{ id: 9, invoiceNo: "PI-PAID", paymentStatus: "paid", amountPaid: "900", balanceDue: "0" },
		{
			id: 10,
			invoiceNo: "PI-PARTIAL",
			paymentStatus: "for_payment",
			amountPaid: "300",
			balanceDue: "600",
		},
	].map(invoice => ({
		...invoice,
		invoiceDate: "2026-11-11T00:00:00Z",
		postingStatus: "posted",
		supplierName: "Source supplier",
		totalAmount: "1000",
		withholdingAmount: "100",
		lines: [],
	}))
	const page = await mount(invoices)
	for (const invoice of invoices) {
		const view = page
			.all()
			.find(node => node.props?.["aria-label"] === `View invoice ${invoice.invoiceNo}`)
		assert.ok(view)
		view.props.onClick()
		await page.flush()
		const dialog = page.all().find(node => node.type === "Dialog" && node.props.open)
		assert.ok(dialog)
		const fields = [
			["Invoice total", "PHP 1,000.00"],
			["Withholding tax", "PHP 100.00"],
			["Net payable before payments", "PHP 900.00"],
			["Amount paid", `PHP ${invoice.amountPaid}.00`],
			["Balance due", `PHP ${invoice.balanceDue}.00`],
		]
		for (const [label, amount] of fields) assert.ok(text(dialog).includes(label + amount))
		assert.doesNotMatch(text(dialog), /Amount due/)
	}
})

test("historical review requires separate full-payable confirmation and a source before confirmation; posting remains separate", async () => {
	const draft = {
		id: 9,
		invoiceNo: "000-OLD",
		invoiceDate: "2024-04-27T16:00:00Z",
		dueDate: "2024-05-02T16:00:00Z",
		historicalRecord: true,
		historicalFactsConfirmed: false,
		historicalPayableConfirmed: false,
		historicalBuyerVatRegistrationType: null,
		paymentStatus: "for_payment",
		postingStatus: "unposted",
		approvalStatus: "pending",
		supplierName: "Source supplier",
		totalAmount: "1000",
		balanceDue: "1000",
		lines: [],
		attachmentKey: null,
	}
	const page = await mount([draft])
	const view = page.all().find(node => node.props?.["aria-label"] === "View invoice 000-OLD")
	view.props.onClick()
	await page.flush()
	assert.match(page.text(), /4\/28\/2024/)
	assert.match(page.text(), /5\/3\/2024/)
	await page.select("history-buyer-registration", "non_vat")
	const checks = page.all().filter(node => node.type === "input" && node.props.type === "checkbox")
	assert.equal(checks.length, 2)
	checks[0].props.onChange({ target: { checked: true } })
	await page.flush()
	assert.equal(page.button("Confirm source facts").props.disabled, true)
	checks[1].props.onChange({ target: { checked: true } })
	await page.flush()
	await page.click("Confirm source facts")
	assert.equal(page.approvals.length, 0)
	page.node("history-source-document").props.onChange({
		target: { files: [new File(["original"], "original.pdf", { type: "application/pdf" })] },
	})
	await page.flush()
	await page.click("Confirm source facts")
	assert.equal(page.approvals.length, 1)
	assert.equal(page.approvals[0].historicalFactsConfirmed, true)
	assert.equal(page.approvals[0].historicalPayableConfirmed, true)
	assert.equal(page.posts.length, 0)
	await page.click("Post confirmed purchase invoice")
	assert.equal(page.posts.length, 1)
})

test("tax source links filter purchase invoices without creating or posting a purchase", async () => {
	const page = await mount([], "SOURCE-000042")
	assert.equal(page.node("ap-search").props.search, "SOURCE-000042")
	assert.equal(page.invoiceInputs.at(-1).search, "SOURCE-000042")
	assert.equal(page.creates.length, 0)
	assert.equal(page.posts.length, 0)
	assert.ok(!page.all().some(node => node.type === "Dialog" && node.props.open))
})

function selectFor(page, id) {
	const trigger = page.node(id)
	const select = page
		.all()
		.find(node => node.type === "Select" && nodes(node.props.children).includes(trigger))
	assert.ok(select, id)
	return select
}

test("selecting a withholding payable account displays it and saves it on the purchase", async () => {
	const page = await mount()
	await page.click("Add Purchase Invoice")
	assert.match(text(page.node("purchase-withholding-account")), /Choose an account/)
	assert.doesNotMatch(page.text(), /Selected account/)
	const withholdingValues = nodes(selectFor(page, "purchase-withholding-account"))
		.filter(node => node.type === "SelectItem")
		.map(node => node.props.value)
	assert.deepEqual(withholdingValues, ["unset", "22", "11", "33"])
	await page.select("purchase-withholding-account", "22")
	assert.match(text(page.node("purchase-withholding-account")), /2220 - Withholding Tax Payable/)
	await page.click("Change")
	assert.match(text(page.node("purchase-input-vat-account")), /1310 - Input VAT/)
	const vatValues = nodes(selectFor(page, "purchase-input-vat-account"))
		.filter(node => node.type === "SelectItem")
		.map(node => node.props.value)
	assert.deepEqual(vatValues, ["unset", "11", "22", "33"])
	await fillPurchase(page)
	await page.change("purchase-withholding-line-1", "50")
	await page.click("Create Paid Purchase Invoice")
	assert.equal(page.creates[0].withholdingPayableAccountId, 22)
	assert.equal(page.creates[0].saveWithholdingAccount, true)
	assert.equal(page.creates[0].lines[0].withholdingAmount, 50)
	await page.click("Add Purchase Invoice")
	assert.match(page.text(), /Company default\s+2220/)
	assert.equal(
		page.all().some(node => node.props?.id === "purchase-withholding-account"),
		false
	)

	const order = await mount([], "", { documentKind: "purchase_order" })
	await order.click("Add Purchase Order")
	await order.select("purchase-withholding-account", "22")
	assert.match(text(order.node("purchase-withholding-account")), /2220 - Withholding Tax Payable/)
	await fillPurchase(order, "PO-WHT")
	await order.change("purchase-withholding-line-1", "25")
	await order.click("Create Purchase Order")
	assert.equal(order.poCreates[0].withholdingPayableAccountId, 22)
	assert.equal(order.poCreates[0].saveWithholdingAccount, true)
	assert.equal(order.poCreates[0].lines[0].withholdingAmount, 25)
	assert.equal("cashDisbursement" in order.poCreates[0], false)
})

async function fillPurchase(page, number = "PI-042") {
	await page.select("purchase-supplier-id", "1")
	await page.change("purchase-invoice-no", number)
	await page.change("purchase-invoice-date", "2026-11-11")
	await page.change("purchase-description-line-1", "Source service")
	await page.change("purchase-unit-cost-line-1", "1000")
	await page.change("purchase-tax-line-1", "0")
}

test("current purchase invoices submit their full cash disbursement and acknowledged proof in one request", async () => {
	const page = await mount()
	await page.click("Add Purchase Invoice")
	await fillPurchase(page)
	await page.file(
		"purchase-invoice-file",
		new File(["source"], "source.pdf", { type: "application/pdf" })
	)
	await page.select("purchase-disbursement-method", "bank_transfer")
	await page.change("purchase-disbursement-reference", "BANK-42")
	await page.change("purchase-disbursement-date", "2026-11-10")
	await page.file(
		"purchase-disbursement-proof",
		new File(["proof"], "bank-proof.pdf", { type: "application/pdf" })
	)
	await page.click("Create Paid Purchase Invoice")
	assert.equal(page.creates.length, 1)
	assert.equal(page.poCreates.length, 0)
	assert.equal(page.proofUploads.length, 1)
	assert.deepEqual(JSON.parse(JSON.stringify(page.creates[0].cashDisbursement)), {
		paymentMethod: "bank_transfer",
		paymentReference: "BANK-42",
		paidAt: "2026-11-10",
		proofAttachmentKey: "companies/company-a/payment-proofs/proof.pdf",
		proofAttachmentFileName: "bank-proof.pdf",
		proofAttachmentMimeType: "application/pdf",
		proofAttachmentSize: 5,
	})
	assert.equal(
		"amount" in page.creates[0].cashDisbursement,
		false,
		"server applies the exact invoice total"
	)
	assert.equal(page.approvals.length, 0)
	assert.equal(page.posts.length, 0)
	assert.match(page.text(), /Paid/)
})

for (const withPaymentProof of [false, true]) {
	test(`current purchase invoices can be created without a supplier document${withPaymentProof ? " while attaching separate payment proof" : " or payment proof"}`, async () => {
		const page = await mount()
		await page.click("Add Purchase Invoice")
		await fillPurchase(page)
		const documentLabel = page
			.all()
			.find(node => node.type === "Label" && node.props.htmlFor === "purchase-invoice-file")
		assert.equal(text(documentLabel).trim(), "Supplier Invoice Document (optional)")
		if (withPaymentProof)
			await page.file(
				"purchase-disbursement-proof",
				new File(["proof"], "proof.pdf", { type: "application/pdf" })
			)
		await page.click("Create Paid Purchase Invoice")
		assert.equal(page.creates.length, 1)
		assert.equal(page.uploads.length, 0)
		assert.equal(page.proofUploads.length, Number(withPaymentProof))
		const saved = page.creates[0]
		assert.equal("purchaseOrderId" in saved, false, "direct purchases have no inferred order")
		assert.equal(
			"hasReceipt" in saved,
			false,
			"an omitted file does not assert missing receiving evidence"
		)
		for (const field of [
			"attachmentKey",
			"attachmentUrl",
			"attachmentFileName",
			"attachmentMimeType",
			"attachmentSize",
		])
			assert.equal(field in saved, false)
		assert.equal(saved.cashDisbursement.paymentMethod, "cash")
		assert.equal(Boolean(saved.cashDisbursement.proofAttachmentKey), withPaymentProof)
		assert.match(page.text(), /Paid/)
	})
}

test("purchase orders remain optional for source attachments and have no automatic disbursement", async () => {
	const page = await mount([], "", { documentKind: "purchase_order" })
	await page.click("Add Purchase Order")
	await fillPurchase(page, "ORDER-OPTIONAL")
	await page.click("Create Purchase Order")
	assert.equal(page.poCreates.length, 1)
	assert.equal(page.uploads.length, 0)
	assert.equal(page.creates.length, 0)
	assert.equal("cashDisbursement" in page.poCreates[0], false)
	assert.equal("attachmentKey" in page.poCreates[0], false)
})

test("purchase orders reuse source and item fields and never submit a cash disbursement", async () => {
	const page = await mount([], "", { documentKind: "purchase_order" })
	await page.click("Add Purchase Order")
	assert.ok(!page.all().some(node => node.props?.id === "purchase-disbursement-method"))
	assert.ok(!page.all().some(node => node.props?.id === "purchase-capture-mode"))
	await fillPurchase(page, "SUPPLIER-REF")
	await page.change("purchase-due-date", "2026-12-01")
	await page.select("purchase-atc-line-1", "WC120")
	await page.file(
		"purchase-invoice-file",
		new File(["order"], "order.pdf", { type: "application/pdf" })
	)
	await page.click("Create Purchase Order")
	assert.equal(page.poCreates.length, 1)
	assert.equal(page.creates.length, 0)
	assert.equal(page.proofUploads.length, 0)
	assert.equal(page.poCreates[0].referenceNo, "SUPPLIER-REF")
	assert.equal(page.poCreates[0].poDate, "2026-11-11")
	assert.equal(page.poCreates[0].dueDate, "2026-12-01")
	assert.equal(page.poCreates[0].lines[0].atc, "WC120")
	assert.equal(page.poCreates[0].attachmentFileName, "order.pdf")
	assert.equal("cashDisbursement" in page.poCreates[0], false)
	assert.equal("historicalRecord" in page.poCreates[0], false)
})

test("saving locks all draft inputs, ignores duplicate submission and keeps the dialog open until completion", async () => {
	let finish
	const pending = new Promise(resolve => {
		finish = resolve
	})
	const page = await mount([], "", { saveInvoice: () => pending })
	await page.click("Add Purchase Invoice")
	await fillPurchase(page)
	await page.file(
		"purchase-invoice-file",
		new File(["source"], "source.pdf", { type: "application/pdf" })
	)
	const submit = page.button("Create Paid Purchase Invoice")
	submit.props.onClick()
	await page.flush()
	assert.equal(page.creates.length, 1)
	assert.equal(page.all().find(node => node.type === "fieldset").props.disabled, true)
	assert.equal(page.button("Cancel").props.disabled, true)
	submit.props.onClick()
	await page.flush()
	assert.equal(page.creates.length, 1)
	const dialog = page.all().find(node => node.type === "Dialog" && node.props.open)
	dialog.props.onOpenChange(false)
	await page.flush()
	assert.ok(page.all().some(node => node.type === "Dialog" && node.props.open))
	finish()
	await page.flush()
	assert.ok(!page.all().some(node => node.type === "Dialog" && node.props.open))
})

test("order deep links show saved details and open a manual Payments entry without a mutation", async () => {
	const order = {
		id: 7,
		poNo: "PO-007",
		supplierName: "Source supplier",
		poDate: "2026-11-11",
		dueDate: null,
		referenceNo: "ORDER-REF",
		totalAmount: "1000",
		grossAmount: "1000",
		taxAmount: "0",
		amountPaid: "0",
		balanceDue: "1000",
		paymentStatus: "for_payment",
		status: "approved",
		lineCount: 0,
		lines: [],
		attachmentKey: null,
	}
	const page = await mount([], "", { documentKind: "purchase_order", orders: [order], view: 7 })
	assert.match(page.text(), /PO-007/)
	assert.match(page.text(), /For Payment/)
	await page.click("Record payment in Payments")
	assert.deepEqual(page.navigations, ["/accounting/payments?create=1&purchaseOrderId=7"])
	assert.equal(page.creates.length, 0)
	assert.equal(page.poCreates.length, 0)
})

test("viewers can inspect orders while creation is disabled", async () => {
	const page = await mount([], "", { documentKind: "purchase_order", viewer: true })
	assert.equal(page.button("Add Purchase Order").props.disabled, true)
	assert.equal(page.button("Upload or scan source").props.disabled, true)
	assert.equal(page.creates.length, 0)
	assert.equal(page.poCreates.length, 0)
})

const eligibleOrder = {
	id: 20,
	poNo: "PO-020",
	referenceNo: "SUPPLIER-ORDER-020",
	supplierId: 1,
	supplierName: "Source supplier",
	branchId: null,
	poDate: "2026-11-11",
	dueDate: null,
	status: "approved",
	amountPaid: "0.00",
	balanceDue: "1000.00",
	totalAmount: "1000.00",
	grossAmount: "1000.00",
	taxAmount: "0.00",
	paymentStatus: "for_payment",
	hasLinkedInvoice: false,
	lineCount: 0,
	lines: [],
	attachmentKey: null,
}

test("purchase invoices offer only eligible orders and preserve entered invoice items when linking", async () => {
	const orders = [
		eligibleOrder,
		{ ...eligibleOrder, id: 21, amountPaid: "10.00" },
		{ ...eligibleOrder, id: 22, hasLinkedInvoice: true },
		{ ...eligibleOrder, id: 23, supplierId: 2 },
		{ ...eligibleOrder, id: 25, status: "closed" },
		{ ...eligibleOrder, id: 26, status: "cancelled" },
		{ ...eligibleOrder, id: 27, paymentStatus: "paid" },
		{ ...eligibleOrder, id: 28, balanceDue: "0.00" },
	]
	const page = await mount([], "", { orders })
	await page.click("Add Purchase Invoice")
	await fillPurchase(page)
	const trigger = page.node("purchase-order-reference")
	const select = page
		.all()
		.find(node => node.type === "Select" && nodes(node.props.children).includes(trigger))
	assert.deepEqual(
		nodes(select)
			.filter(node => node.type === "SelectItem")
			.map(node => node.props.value),
		["direct", "20"]
	)
	await page.select("purchase-order-reference", "20")
	assert.equal(page.node("purchase-description-line-1").props.value, "Source service")
	assert.equal(page.node("purchase-unit-cost-line-1").props.value, "1000")
	assert.match(text(page.node("purchase-order-reference")), /PO-020.*SUPPLIER-ORDER-020/)
	await page.click("Create Paid Purchase Invoice")
	assert.equal(page.creates[0].purchaseOrderId, 20)
	assert.equal(page.creates[0].invoiceNo, "PI-042")
	assert.equal(page.creates[0].lines[0].description, "Source service")
})

test("invoice order choices use server branch scope when the home session omits branchId", async () => {
	// Home-company auth exposes no branchId; forInvoice scopes these records on the server.
	const page = await mount([], "", { orders: [{ ...eligibleOrder, branchId: 5 }] })
	await page.click("Add Purchase Invoice")
	await fillPurchase(page)
	const request = page.orderInputs.at(-1)
	assert.equal(request.enabled, true)
	assert.deepEqual({ ...request.input }, { forInvoice: true, supplierId: 1 })
	await page.select("purchase-order-reference", "20")
	assert.match(text(page.node("purchase-order-reference")), /PO-020.*SUPPLIER-ORDER-020/)
	await page.click("Create Paid Purchase Invoice")
	assert.equal(page.creates[0].purchaseOrderId, 20)
})

test("normal purchase order browsing does not request invoice eligibility scope", async () => {
	const page = await mount([], "PO-020", { documentKind: "purchase_order" })
	const request = page.orderInputs.at(-1)
	assert.equal(request.enabled, true)
	assert.deepEqual({ ...request.input }, { search: "PO-020" })
})

test("changing supplier clears an order link and stale invoiced orders cannot be submitted", async () => {
	const order = { ...eligibleOrder }
	const page = await mount([], "", {
		orders: [order],
		suppliers: [
			{ id: 1, name: "Source supplier", status: "Active" },
			{ id: 2, name: "Other supplier", status: "Active" },
		],
	})
	await page.click("Add Purchase Invoice")
	await fillPurchase(page)
	await page.select("purchase-order-reference", "20")
	await page.select("purchase-supplier-id", "2")
	assert.equal(text(page.node("purchase-order-reference")), "Direct purchase")
	await page.select("purchase-supplier-id", "1")
	await page.select("purchase-order-reference", "20")
	order.hasLinkedInvoice = true
	await page.change("purchase-notes", "Source retained")
	await page.click("Create Paid Purchase Invoice")
	assert.equal(page.creates.length, 0)
	assert.match(page.text(), /selected purchase order is no longer available/)
	assert.equal(page.uploads.length, 0)
})

test("invoiced order details show invoice tracking and never offer another advance payment", async () => {
	const order = { ...eligibleOrder, hasLinkedInvoice: true }
	const page = await mount([], "", { documentKind: "purchase_order", orders: [order], view: 20 })
	assert.match(page.text(), /Invoiced/)
	assert.match(page.text(), /Tracked on linked purchase invoice/)
	assert.match(page.text(), /Supplier advances/)
	assert.ok(
		!page.all().some(node => node.type === "Button" && text(node) === "Record payment in Payments")
	)
	const summary = page.all().find(node => node.type === "FinanceSummaryStrip")
	assert.equal(summary.props.items.find(item => item.label === "For Payment").value, 0)
	assert.match(summary.props.items.find(item => item.label === "Outstanding orders").value, /0\.00/)
})
