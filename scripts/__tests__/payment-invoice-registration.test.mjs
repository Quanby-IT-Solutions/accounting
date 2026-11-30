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
function load(path, imports, globals = {}) {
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
			...globals,
			require(name) {
				if (name in imports) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (
					name.startsWith("@/core/components/") ||
					name.startsWith("@hugeicons/") ||
					name.endsWith("/receipt-document") ||
					name.endsWith("/invoice-pdf-preview") ||
					name.endsWith("/finance-summary-strip") ||
					name.endsWith("/source-document-toolbar") ||
					name.endsWith("/module-loading-skeleton") ||
					name.endsWith("/source-document-ocr-dialog") ||
					name.endsWith("/table-skeleton-rows") ||
					name.endsWith("/stored-document-viewer")
				)
					return names
				throw new Error(`Unexpected payment page import: ${name}`)
			},
		}
	)
	return module.exports
}
const template = load("packages/contracts/src/receipt-template.ts", {})
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object" || (value.type === "Dialog" && !value.props.open))
		return []
	return [value, ...nodes(value.props?.children), ...nodes(value.props?.headerChildren)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value == null || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}
const invoice = (id, companyId = "company-a") => ({
	id,
	companyId,
	documentType: "sales_invoice",
	documentLabel: "Sales Invoice",
	primaryDocumentNo: String(id).padStart(6, "0"),
	invoiceNo: String(id).padStart(6, "0"),
	receiptNo: String(id).padStart(6, "0"),
	transactionNo: `TX-${id}`,
	status: "posted",
	paymentStatus: "unpaid",
	balanceDue: "100.00",
	netAmount: "100.00",
	grossAmount: "100.00",
	amountPaid: "0.00",
	outputVatAmount: "0.00",
	discountAmount: "0.00",
	salesType: "credit",
	payments: [],
	lineItems: [{ description: "Recorded service", quantity: "1", unitPrice: "100.00" }],
	transactionDate: "2026-10-27",
	branchId: null,
	terminalId: null,
})
const payment = (id, salesInvoiceId) => ({
	id,
	salesInvoiceId,
	status: "posted",
	tenderType: "cash",
	amountTendered: "100.00",
	amountApplied: "100.00",
	changeAmount: "0.00",
	createdAt: "2026-10-27",
	reconciliationStatus: "pending",
})
const settings = (companyId = "company-a", sellerVatRegistrationType = "non_vat") => ({
	...template.DEFAULT_RECEIPT_TEMPLATE,
	companyId,
	sellerVatRegistrationType,
	brandName: "Client Brand",
	sellerRegisteredName: "Saved Client",
	sellerTin: "123-456-789-00000",
	sellerAddress: "Saved address",
})
const preview = (id, sellerVatRegistrationType = "non_vat") => ({
	invoiceId: id,
	sellerVatRegistrationType,
	taxpayerName: "Saved Client",
	tradeName: "Client Brand",
	tin: "123-456-789-00000",
	registeredAddress: "Saved address",
	receiptNo: String(id).padStart(6, "0"),
	documentLabel: "Sales Invoice",
	payments: [],
	lineItems: [{ description: "Recorded service", quantity: "1", unitPrice: "100.00" }],
	transactionDate: "2026-10-27",
	summary: {
		balanceDue: "100.00",
		grandTotal: "100.00",
		subtotal: "100.00",
		discountTotal: "0.00",
		vatableSales: "100.00",
		outputVat: "0.00",
	},
})

async function mount({
	registration = "non_vat",
	companyId = "company-a",
	invoices = [invoice(1)],
	templateData = settings(companyId, registration),
	previewData = preview(1, registration),
	createSucceeds = false,
	now,
	paymentRows,
	customers = [],
	initialSearch = "",
	invoiceQuery = { isLoading: false, isError: false },
} = {}) {
	let cursor = 0,
		effectCursor = 0,
		dirty = false,
		tree
	const states = [],
		deps = [],
		cleanups = [],
		effects = []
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
		useMemo: callback => callback(),
		useEffect(callback, next) {
			const i = effectCursor++
			if (!deps[i] || next.some((value, index) => value !== deps[i][index])) {
				deps[i] = next
				effects.push(() => {
					cleanups[i]?.()
					cleanups[i] = callback()
				})
			}
		},
	}
	const q = data => ({ data, isLoading: false })
	const records = paymentRows ?? invoices.map((item, index) => payment(index + 101, item.id))
	const state = {
		templateData,
		previewData,
		detailData: undefined,
		invoiceData: undefined,
		companyId,
	}
	const requests = [],
		hosts = [],
		downloads = [],
		mutations = [],
		formattedDates = []
	const mutation = () => ({
		mutateAsync: async input => {
			mutations.push(input)
			if (createSucceeds) return { id: 99, ...input }
			throw new Error("Unexpected financial mutation")
		},
	})
	const Page = load(
		"apps/web/features/payments/components/payments-page.tsx",
		{
			react,
			"next/navigation": {
				useRouter: () => ({ replace() {}, push() {} }),
				useSearchParams: () => new URLSearchParams(initialSearch ? { search: initialSearch } : {}),
			},
			"@/core/lib/app-access": {
				canAccessAnyCapability: () => true,
				extractAppRoleOrDefault: () => "admin",
			},
			"@/core/lib/utils": { getApiUrl: () => "/api" },
			"@/features/accounts-payable/lib/payment-proof-attachment": {
				createPaymentProofAttachmentUploader: () => async () => {
					throw new Error("Unexpected purchase payment proof upload")
				},
				validatePaymentProofFile: () => null,
			},
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({
						isPending: false,
						data: { user: { id: "actor", companyId: state.companyId } },
					}),
				},
			},
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
			"@/features/accounting-fmis/accounting-modules": {
				ACCOUNTING_MODULES: [
					{
						slug: "payments",
						title: "Payments",
						shortTitle: "Payments",
						category: "Sales",
						accessCapability: "payments",
					},
				],
				getAccountingCategorySlug: () => "sales",
			},
			"@/features/payments/api/use-payments": {
				usePaymentsQuery: input => {
					requests.push({ paymentList: input })
					return q(records)
				},
				usePaymentQuery: id => q(state.detailData ?? records.find(item => item.id === id)),
				useCreatePaymentMutation: mutation,
				useCreateAcknowledgementMutation: mutation,
				useReversePaymentMutation: mutation,
				useUpdateReconciliationMutation: mutation,
			},
			"@/features/accounts-payable/api/use-accounts-payable-ap": {},
			"@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt": {
				useSalesInvoicesQuery: () => ({
					data: invoiceQuery.isError ? undefined : invoices,
					isLoading: invoiceQuery.isLoading,
					isError: invoiceQuery.isError,
				}),
				useSalesInvoiceQuery: id => q(state.invoiceData ?? invoices.find(item => item.id === id)),
				useSalesInvoicePreviewQuery: (id, enabled) => {
					requests.push({ preview: id, enabled })
					return q(state.previewData)
				},
				useReceiptTemplateQuery: (id, enabled, templateType) => {
					requests.push({ template: id, enabled, templateType })
					return q(state.templateData)
				},
			},
			"@/features/sales-invoice-official-receipt/lib/receipt-template": template,
			"@/app/(site)/(workspace)/accounting/components/record-pagination": {
				RecordPagination: "RecordPagination",
				useRecordPagination: rows => ({ pageItems: rows, pageSize: 10 }),
			},
			"html2canvas": {
				__esModule: true,
				default: async () => ({
					width: 620,
					height: 880,
					toDataURL: () => "data:image/png;base64,test",
				}),
			},
			"jspdf": {
				jsPDF: class {
					addImage() {}
					save(name) {
						downloads.push(name)
					}
				},
			},
		},
		{
			URLSearchParams,
			crypto: { randomUUID: () => "test-receipt" },
			...(now
				? {
						Date: class extends Date {
							constructor(...args) {
								super(...(args.length ? args : [now]))
							}
							static now() {
								return new Date(now).getTime()
							}
							toLocaleString(locale, options) {
								formattedDates.push({ value: this.toISOString(), options })
								return super.toLocaleString(locale, options)
							}
						},
					}
				: {}),
			fetch: async () => ({ ok: true, json: async () => ({ records: customers }) }),
			document: {
				createElement: () => ({ style: {}, innerHTML: "", querySelector: () => ({}), remove() {} }),
				body: { appendChild: host => hosts.push(host) },
			},
		}
	).ReceiptsPage
	function render() {
		dirty = false
		cursor = effectCursor = 0
		tree = Page()
		for (const effect of effects.splice(0)) effect()
	}
	async function flush() {
		for (let i = 0; i < 5; i++) {
			await settle()
			if (dirty) render()
		}
	}
	render()
	await flush()
	return {
		state,
		requests,
		hosts,
		downloads,
		mutations,
		formattedDates,
		render,
		flush,
		control: id => nodes(tree).find(node => node.props?.id === id),
		text: () => text(tree),
		async click(label) {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(button, `Missing button ${label}`)
			await button.props.onClick()
			render()
			await flush()
		},
		async change(id, value) {
			const control = this.control(id)
			assert.ok(control, `Missing control ${id}`)
			control.props.onChange({ target: { value } })
			render()
			await flush()
		},
		async selectValue(id, value) {
			const control = nodes(tree).find(
				node =>
					node.type === "Select" && nodes(node.props.children).some(child => child.props?.id === id)
			)
			assert.ok(control, `Missing select ${id}`)
			control.props.onValueChange(value)
			render()
			await flush()
		},
		async scan(fields) {
			const scanner = nodes(tree).find(node => node.type === "SourceDocumentOcrDialog")
			assert.ok(scanner)
			scanner.props.onApply({
				fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])),
			})
			render()
			await flush()
		},
		async select(index) {
			const action = nodes(tree).filter(node => node.type === "DataTableRowActions")[index]
			action.props.onView(action.props.row)
			render()
			await flush()
		},
		async file(index) {
			const action = nodes(tree).filter(node => node.type === "DataTableRowActions")[index]
			action.props.customActions
				.find(item => item.label === "Sales invoice")
				.onClick(action.props.row)
			render()
			await flush()
		},
		preview: () => nodes(tree).find(node => node.type === "InvoicePdfPreview"),
		receiptType: () =>
			nodes(tree).find(
				node =>
					node.type === "Select" &&
					nodes(node).some(child => child.props?.id === "payment-receipt-type")
			)?.props.value,
		archives: () => nodes(tree).filter(node => node.type === "StoredDocumentViewer"),
		html() {
			const paper = this.preview()
			assert.ok(paper)
			return template.buildReceiptDocumentMarkup(paper.props.receipt, paper.props.template)
		},
		async export() {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === "Export PDF")
			assert.ok(button)
			button.props.onClick()
			await flush()
		},
	}
}

// The Sales invoice action opens the immutable linked invoice. The receipt itself is separate.
function assertStoredInvoice(page, invoiceId) {
	const stored = page.archives().at(-1)
	assert.ok(stored)
	assert.equal(stored.props.invoiceId, invoiceId)
	assert.equal(stored.props.paymentId, undefined)
	assert.equal(stored.props.legacyInvoicePreview, undefined)
}
function assertPaymentReceipt(page, invoiceNumber) {
	const paper = page.preview()
	assert.ok(paper, "the receipt dialog shows a payment receipt")
	assert.equal(paper.props.template.templateType, "payment_receipt")
	assert.equal(paper.props.template.logoUrl, "")
	const html = template.buildReceiptDocumentMarkup(paper.props.receipt, paper.props.template)
	assert.match(html, /OFFICIAL RECEIPT/)
	assert.match(html, new RegExp(invoiceNumber))
	assert.match(html, /RECEIVED FROM:/)
	assert.doesNotMatch(html, /<img\b|qb-receipt-logo"/)
	assert.doesNotMatch(html, /class="qb-receipt-title-main">INVOICE/)
	return html
}
for (const registration of ["non_vat", "vat", "unconfigured"]) {
	test(`receipt details show the payment receipt for ${registration} companies`, async () => {
		const page = await mount({ registration })
		await page.select(0)
		assertPaymentReceipt(page, "000001")
		assert.equal(page.archives().length, 0)
		assert.equal(page.downloads.length, 0)
		assert.equal(page.mutations.length, 0)
		assert.ok(page.requests.some(item => item.templateType === "payment_receipt"))
	})
}

test("a charge sale defaults to a collection receipt and a cash sale to an official receipt", async () => {
	const credit = await mount()
	await credit.click("Record Payment")
	assert.equal(credit.receiptType(), "collection_receipt")
	const cash = await mount({
		invoices: [{ ...invoice(1), salesType: "cash" }],
		templateData: { ...settings(), documentTitle: "Invoice" },
	})
	await cash.click("Record Payment")
	assert.equal(cash.receiptType(), "official_receipt")
	const saved = await mount({
		templateData: {
			...settings(),
			documentTitle: "Collection Receipt",
			templateType: "payment_receipt",
		},
		invoices: [{ ...invoice(1), salesType: "cash" }],
	})
	await saved.click("Record Payment")
	assert.equal(saved.receiptType(), "collection_receipt")
})

test("a refund receipt prints REFUND RECEIPT with the saved collection title suppressed", async () => {
	const page = await mount({
		paymentRows: [{ ...payment(101, 1), status: "refund", amountApplied: "-100.00" }],
		templateData: {
			...settings("company-a", "non_vat"),
			templateType: "payment_receipt",
			documentTitle: "Acknowledgement Receipt",
		},
	})
	await page.select(0)
	const html = page.html()
	assert.match(html, /REFUND RECEIPT/)
	assert.match(html, /REFUNDED TO:/)
	assert.doesNotMatch(html, /ACKNOWLEDGEMENT RECEIPT/)
	assert.equal(page.preview().props.template.documentTitle, "Acknowledgement Receipt")
})

test("changing the saved payment template updates the receipt and leaves the invoice archive alone", async () => {
	const page = await mount({
		templateData: {
			...settings("company-a", "vat"),
			templateType: "payment_receipt",
			documentTitle: "Collection Receipt",
		},
	})
	await page.select(0)
	assert.match(page.html(), /COLLECTION RECEIPT/)
	await page.file(0)
	assertStoredInvoice(page, 1)
	assert.equal(page.mutations.length, 0)
})

test("a saved receipt still renders when the old invoice preview is unavailable", async () => {
	const page = await mount({ previewData: null })
	await page.select(0)
	assertPaymentReceipt(page, "000001")
	assert.equal(page.archives().length, 0)
})

test("late payment and invoice details cannot replace the selected payment's linked invoice", async () => {
	const page = await mount({ invoices: [invoice(11), invoice(22)] })
	await page.select(0)
	assertPaymentReceipt(page, "000011")
	page.state.detailData = payment(101, 11)
	page.state.invoiceData = invoice(11)
	page.state.previewData = preview(11, "vat")
	await page.select(1)
	assertPaymentReceipt(page, "000022")
	assert.equal(page.mutations.length, 0)
})

test("a stale company template cannot supply linked invoice branding or document bytes", async () => {
	const page = await mount({
		companyId: "company-b",
		invoices: [invoice(2, "company-b")],
		templateData: settings("company-a", "vat"),
		previewData: null,
	})
	await page.select(0)
	const paper = page.preview()
	assert.ok(paper)
	assert.equal(paper.props.template.brandName, "")
	assert.equal(paper.props.template.sellerRegisteredName, "")
	assert.equal(page.archives().length, 0)
	assert.equal(page.downloads.length, 0)
})

test("the Sales invoice action opens its row's linked invoice independently of stale selected payment details", async () => {
	const page = await mount({ invoices: [invoice(11), invoice(22)] })
	await page.select(0)
	await page.file(1)
	assertStoredInvoice(page, 22)
	page.state.detailData = payment(101, 11)
	page.state.invoiceData = invoice(11)
	page.state.previewData = preview(11, "vat")
	page.render()
	await page.flush()
	assertStoredInvoice(page, 22)
	assert.match(page.html(), /000011/)
	assert.equal(page.mutations.length, 0)
})

test("foreign cached invoice data cannot replace the payment's canonical invoice document", async () => {
	const page = await mount({
		companyId: "company-b",
		invoices: [invoice(1, "company-a")],
		templateData: settings("company-a", "vat"),
		previewData: preview(1, "vat"),
	})
	await page.select(0)
	assert.equal(page.preview().props.template.brandName, "")
	assert.ok(page.requests.every(item => item.template !== "company-a"))
	assert.equal(page.downloads.length, 0)
})

test("receipt defaults use the Philippine calendar and submit a selected historical received date", async () => {
	const page = await mount({
		createSucceeds: true,
		now: "2026-11-04T16:30:00.000Z",
		invoices: [{ ...invoice(1), transactionDate: "2025-01-01" }],
	})
	await page.click("Record Payment")
	assert.equal(page.control("payment-received-date").props.value, "2026-11-05")
	assert.equal(page.control("payment-received-date").props.max, "2026-11-05")
	await page.change("payment-received-date", "2025-01-06")
	assert.equal(page.control("payment-reference").props.value, "")
	await page.change("payment-reference", "SOURCE-RECEIPT-2361")
	await page.click("Create Payment")
	assert.equal(page.mutations.length, 1)
	assert.equal(page.mutations[0].receivedDate, "2025-01-06")
	assert.equal(page.mutations[0].salesInvoiceId, 1)
	assert.equal(page.mutations[0].amountApplied, "100.00")
	assert.equal(page.mutations[0].referenceNo, "SOURCE-RECEIPT-2361")
})

test("future and invalid receipt dates never reach the mutation", async () => {
	const page = await mount({ createSucceeds: true, now: "2026-11-04T16:30:00.000Z" })
	await page.click("Record Payment")
	await page.change("payment-received-date", "2026-11-06")
	await page.click("Create Payment")
	assert.match(page.text(), /Date received cannot be in the future/)
	await page.change("payment-received-date", "2026-02-30")
	await page.click("Create Payment")
	assert.match(page.text(), /Enter the actual date/)
	assert.equal(page.mutations.length, 0)
})

test("OCR preserves the source receipt date in the submitted payment", async () => {
	const page = await mount({
		createSucceeds: true,
		now: "2026-11-04T16:30:00.000Z",
		invoices: [{ ...invoice(1), transactionDate: "2025-01-01" }],
	})
	await page.scan({ receipt_number: "000001", amount: "100.00", document_date: "2025-01-06" })
	assert.equal(page.control("payment-received-date").props.value, "2025-01-06")
	await page.click("Create Payment")
	assert.equal(page.mutations[0].receivedDate, "2025-01-06")
})

test("OCR with a missing or impossible date requires correction instead of using today", async () => {
	const page = await mount({ createSucceeds: true, now: "2026-11-04T16:30:00.000Z" })
	await page.click("Record Payment")
	for (const date of ["", "2025-02-30"]) {
		await page.scan({ receipt_number: "000001", amount: "100.00", document_date: date })
		assert.equal(page.control("payment-received-date").props.value, "")
		await page.click("Create Payment")
	}
	assert.equal(page.mutations.length, 0)
})

test("collections on confirmed historical invoices show their source instead of rebuilding a tax invoice", async () => {
	const historical = {
		...invoice(1),
		recordOrigin: "historical",
		originalInvoiceNo: "OLD-1",
		sourceReference: "Original invoice archive/OLD-1.pdf",
		sourceCustomerName: "Original customer",
		evidenceType: "original_invoice",
		historicalFactsConfirmed: true,
		historicalReceivableConfirmed: true,
		customerId: 9,
	}
	const page = await mount({
		invoices: [historical],
		createSucceeds: true,
		customers: [{ id: "9", name: "Edited directory customer", tin: "", address: "" }],
	})
	await page.click("Record Payment")
	assert.match(page.text(), /original tax document is not reissued/)
	assert.match(page.text(), /Original invoice archive\/OLD-1.pdf/)
	assert.match(page.text(), /Original customer/)
	assert.doesNotMatch(page.text(), /Edited directory customer/)
	assert.equal(page.control("payment-reference").props.value, "")
	assert.match(page.html(), /COLLECTION RECEIPT/)
	assert.match(page.html(), /OLD-1/)
	assert.doesNotMatch(page.html(), /class="qb-receipt-title-main">INVOICE/)
	assert.ok(page.requests.filter(item => item.preview === 1).every(item => item.enabled === false))
	await page.click("Cancel")
	await page.select(0)
	assert.match(page.html(), /COLLECTION RECEIPT|OFFICIAL RECEIPT/)
	await page.file(0)
	assertStoredInvoice(page, 1)
	assert.ok(page.requests.filter(item => item.preview === 1).every(item => item.enabled === false))
	assert.equal(page.mutations.length, 0)
	assert.equal(page.downloads.length, 0)
})

test("unconfirmed historical invoice facts cannot become a customer receipt", async () => {
	const page = await mount({
		createSucceeds: true,
		invoices: [
			{
				...invoice(1),
				recordOrigin: "historical",
				evidenceType: "client_ledger_extract",
				historicalFactsConfirmed: false,
				historicalReceivableConfirmed: false,
			},
		],
	})
	await page.click("Record Payment")
	assert.match(page.text(), /No unpaid sales invoices are available/)
	await page.click("Create Payment")
	assert.match(page.text(), /Select an issued sales invoice/)
	assert.equal(page.mutations.length, 0)
})

test("a historical invoice requires an actual receipt date instead of defaulting to today", async () => {
	const historical = {
		...invoice(1),
		transactionDate: "2025-01-01",
		recordOrigin: "historical",
		originalInvoiceNo: "OLD-1",
		evidenceType: "original_invoice",
		historicalFactsConfirmed: true,
		historicalReceivableConfirmed: true,
	}
	const page = await mount({
		createSucceeds: true,
		now: "2026-11-04T16:30:00.000Z",
		invoices: [historical],
	})
	await page.click("Record Payment")
	assert.equal(page.control("payment-received-date").props.value, "")
	await page.change("payment-reference", "ORIGINAL-RECEIPT")
	await page.click("Create Payment")
	assert.match(page.text(), /Enter the actual date/)
	assert.equal(page.mutations.length, 0)
	await page.change("payment-received-date", "2025-01-06")
	await page.click("Create Payment")
	assert.equal(page.mutations[0].receivedDate, "2025-01-06")
})

test("selecting historical invoices clears only an unverified default receipt date", async () => {
	const historical = {
		...invoice(2),
		transactionDate: "2025-01-01",
		recordOrigin: "historical",
		originalInvoiceNo: "OLD-2",
		evidenceType: "original_invoice",
		historicalFactsConfirmed: true,
		historicalReceivableConfirmed: true,
	}
	const page = await mount({
		now: "2026-11-04T16:30:00.000Z",
		invoices: [{ ...invoice(1), transactionDate: "2025-01-01" }, historical],
	})
	await page.click("Record Payment")
	assert.equal(page.control("payment-received-date").props.value, "2026-11-05")
	await page.selectValue("payment-sales-invoice", "2")
	assert.equal(page.control("payment-received-date").props.value, "")
	await page.change("payment-received-date", "2025-01-06")
	await page.selectValue("payment-sales-invoice", "1")
	await page.selectValue("payment-sales-invoice", "2")
	assert.equal(page.control("payment-received-date").props.value, "2025-01-06")
	await page.scan({ receipt_number: "000002", document_date: "2025-01-07" })
	await page.selectValue("payment-sales-invoice", "1")
	await page.selectValue("payment-sales-invoice", "2")
	assert.equal(page.control("payment-received-date").props.value, "2025-01-07")
})

test("backdating requires a real source reference rather than a generated request reference", async () => {
	const page = await mount({
		createSucceeds: true,
		now: "2026-11-04T16:30:00.000Z",
		invoices: [{ ...invoice(1), transactionDate: "2025-01-01" }],
	})
	await page.click("Record Payment")
	assert.match(page.control("payment-reference").props.value, /^CASH-/)
	await page.change("payment-received-date", "2025-01-02")
	await page.click("Create Payment")
	assert.match(page.text(), /Enter the original receipt or source reference/)
	assert.equal(page.mutations.length, 0)
})

test("invoice settlements cannot be dated before the original invoice", async () => {
	const page = await mount({ createSucceeds: true, now: "2026-11-04T16:30:00.000Z" })
	await page.click("Record Payment")
	await page.change("payment-received-date", "2025-01-02")
	await page.change("payment-reference", "SOURCE-RECEIPT")
	await page.click("Create Payment")
	assert.match(page.text(), /cannot precede the linked invoice date/)
	assert.equal(page.mutations.length, 0)
})

test("a generated reference cannot retain source confirmation after date and tender changes", async () => {
	const page = await mount({
		createSucceeds: true,
		now: "2026-11-04T16:30:00.000Z",
		invoices: [{ ...invoice(1), transactionDate: "2025-01-01" }],
	})
	await page.click("Record Payment")
	await page.change("payment-received-date", "2025-01-06")
	await page.change("payment-reference", "REAL-SOURCE-REF")
	await page.change("payment-received-date", "2026-11-05")
	await page.selectValue("payment-tender-type", "card")
	assert.match(page.control("payment-reference").props.value, /^CARD-/)
	await page.change("payment-received-date", "2025-01-06")
	assert.equal(page.control("payment-reference").props.value, "")
	await page.click("Create Payment")
	assert.match(page.text(), /Enter the original receipt or source reference/)
	assert.equal(page.mutations.length, 0)
})

test("source receipt dates render in Philippine time even when stored at the prior UTC day", async () => {
	const page = await mount({
		now: "2026-11-04T16:30:00.000Z",
		paymentRows: [{ ...payment(1, 1), createdAt: "2025-01-05T16:00:00.000Z" }],
	})
	assert.ok(
		page.formattedDates.some(
			item => item.value === "2025-01-05T16:00:00.000Z" && item.options.timeZone === "Asia/Manila"
		)
	)
})

test("historical bank collections cannot keep a generated provider label as source data", async () => {
	const page = await mount({
		createSucceeds: true,
		now: "2026-11-04T16:30:00.000Z",
		invoices: [{ ...invoice(1), transactionDate: "2025-01-01" }],
	})
	await page.click("Record Payment")
	await page.selectValue("payment-tender-type", "bank_transfer")
	await page.change("payment-reference", "ACTUAL-BANK-REFERENCE")
	await page.change("payment-received-date", "2025-01-06")
	assert.equal(page.control("payment-bank").props.value, "")
	await page.click("Create Payment")
	assert.match(page.text(), /A bank or payment provider is required/)
	assert.equal(page.mutations.length, 0)
	await page.change("payment-bank", "Source Bank")
	await page.click("Create Payment")
	assert.equal(page.mutations[0].bankName, "Source Bank")
	assert.equal(page.mutations[0].receivedDate, "2025-01-06")
})

test("canonical receivable links filter existing receipts without opening or creating a collection", async () => {
	const page = await mount({ initialSearch: "TXN-canonical/503" })
	assert.equal(page.control("payments-search").props.search, "TXN-canonical/503")
	assert.equal(
		page.requests.filter(request => request.paymentList).at(-1).paymentList.search,
		"TXN-canonical/503"
	)
	assert.equal(page.control("payment-received-date"), undefined)
	assert.equal(page.mutations.length, 0)
})

test("Withholding (2307) shows loading, empty, and error states and submits a valid amount", async () => {
	const loading = await mount({ invoiceQuery: { isLoading: true, isError: false }, invoices: [] })
	await loading.click("Record Payment")
	assert.equal(
		loading.control("payment-withholding-applied").props["aria-describedby"],
		"payment-withholding-help"
	)
	assert.match(loading.text(), /Loading invoice withholding/)
	const failed = await mount({ invoiceQuery: { isLoading: false, isError: true } })
	await failed.click("Record Payment")
	assert.match(failed.text(), /Invoice withholding could not be loaded/)
	const empty = await mount({ now: "2026-11-04T16:30:00.000Z" })
	await empty.click("Record Payment")
	assert.match(empty.text(), /This invoice has no withholding tax/)
	const page = await mount({
		createSucceeds: true,
		now: "2026-11-04T16:30:00.000Z",
		invoices: [
			{
				...invoice(1),
				transactionDate: "2025-01-01",
				netAmount: "112.00",
				balanceDue: "112.00",
				withholdingTax: "2.00",
			},
		],
	})
	await page.click("Record Payment")
	assert.equal(page.control("payment-withholding-applied").props.id, "payment-withholding-applied")
	assert.match(page.text(), /Withholding \(2307\)/)
	assert.match(page.text(), /Invoice withholding is PHP 2\.00/)
	assert.equal(page.control("payment-amount-applied").props.value, "110.00")
	assert.equal(page.control("payment-withholding-applied").props.value, "2.00")
	await page.change("payment-withholding-applied", "2.001")
	assert.equal(page.control("payment-withholding-applied").props["aria-invalid"], true)
	assert.match(page.text(), /at most two decimal places/)
	await page.change("payment-withholding-applied", "2.01")
	assert.match(page.text(), /cannot exceed the invoice withholding tax/)
	await page.click("Create Payment")
	assert.equal(page.mutations.length, 0)
	await page.change("payment-withholding-applied", "2.00")
	await page.change("payment-received-date", "2025-01-06")
	await page.change("payment-reference", "2307-1")
	await page.click("Create Payment")
	assert.equal(page.mutations.length, 1)
	assert.equal(page.mutations[0].withholdingApplied, "2.00")
	assert.equal(page.mutations[0].amountApplied, "110.00")
	assert.equal(page.mutations[0].amountTendered, "110.00")
})
