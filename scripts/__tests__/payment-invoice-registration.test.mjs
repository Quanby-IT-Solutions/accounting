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
	return [value, ...nodes(value.props?.children)]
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
	const records = invoices.map((item, index) => payment(index + 1, item.id))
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
		mutations = []
	const mutation = () => ({
		mutateAsync: async input => {
			mutations.push(input)
			throw new Error("Unexpected financial mutation")
		},
	})
	const Page = load(
		"apps/web/features/payments/components/payments-page.tsx",
		{
			react,
			"next/navigation": {
				useRouter: () => ({ replace() {}, push() {} }),
				useSearchParams: () => new URLSearchParams(),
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
				usePaymentsQuery: () => q(records),
				usePaymentQuery: id => q(state.detailData ?? records.find(item => item.id === id)),
				useCreatePaymentMutation: mutation,
				useReversePaymentMutation: mutation,
				useUpdateReconciliationMutation: mutation,
			},
			"@/features/accounts-payable/api/use-accounts-payable-ap": {},
			"@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt": {
				useSalesInvoicesQuery: () => q(invoices),
				useSalesInvoiceQuery: id => q(state.invoiceData ?? invoices.find(item => item.id === id)),
				useSalesInvoicePreviewQuery: id => {
					requests.push({ preview: id })
					return q(state.previewData)
				},
				useReceiptTemplateQuery: (id, enabled) => {
					requests.push({ template: id, enabled })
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
			fetch: async () => ({ ok: true, json: async () => ({ records: [] }) }),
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
		render,
		flush,
		async select(index) {
			const action = nodes(tree).filter(node => node.type === "DataTableRowActions")[index]
			action.props.onView(action.props.row)
			render()
			await flush()
		},
		async file(index) {
			const action = nodes(tree).filter(node => node.type === "DataTableRowActions")[index]
			action.props.customActions
				.find(item => item.label === "Receipt file")
				.onClick(action.props.row)
			render()
			await flush()
		},
		preview: () => nodes(tree).find(node => node.type === "ReceiptDocument"),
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

// Issued receipts are immutable stored documents; current company templates must not rebuild them.
for (const registration of ["non_vat", "vat", "unconfigured"]) {
	test(`saved payment receipts use their payment identity for ${registration} companies`, async () => {
		const page = await mount({ registration })
		await page.select(0)
		const stored = page.archives().at(-1)
		assert.ok(stored)
		assert.equal(stored.props.paymentId, 1)
		assert.equal(stored.props.invoiceId, undefined)
		assert.equal(page.preview(), undefined)
		assert.equal(page.downloads.length, 0)
		assert.equal(page.mutations.length, 0)
	})
}

test("changing the current VAT template cannot rebuild an issued payment receipt", async () => {
	const page = await mount({
		templateData: settings("company-a", "vat"),
		previewData: preview(1, "non_vat"),
	})
	await page.select(0)
	page.state.templateData = settings("company-a", "non_vat")
	page.render()
	await page.flush()
	assert.equal(page.archives().at(-1).props.paymentId, 1)
	assert.equal(page.preview(), undefined)
	assert.equal(page.mutations.length, 0)
})

test("an issued receipt remains available while the mutable invoice preview loads", async () => {
	const page = await mount({ previewData: null })
	await page.select(0)
	assert.equal(page.archives().at(-1).props.paymentId, 1)
	assert.equal(page.preview(), undefined)
})

test("late payment and invoice details cannot change the selected receipt identity", async () => {
	const page = await mount({ invoices: [invoice(1), invoice(2)] })
	await page.select(0)
	page.state.detailData = payment(1, 1)
	page.state.invoiceData = invoice(1)
	page.state.previewData = preview(1, "vat")
	await page.select(1)
	assert.equal(page.archives().at(-1).props.paymentId, 2)
	assert.equal(page.preview(), undefined)
	assert.equal(page.mutations.length, 0)
})

test("a stale company template cannot supply receipt branding or document bytes", async () => {
	const page = await mount({
		companyId: "company-b",
		invoices: [invoice(2, "company-b")],
		templateData: settings("company-a", "vat"),
		previewData: null,
	})
	await page.select(0)
	assert.equal(page.archives().at(-1).props.paymentId, 1)
	assert.equal(page.preview(), undefined)
	assert.equal(page.downloads.length, 0)
})

test("the File action opens the exact payment receipt rather than the older invoice", async () => {
	const page = await mount({ invoices: [invoice(1), invoice(2)] })
	await page.select(0)
	await page.file(1)
	assert.equal(page.archives().at(-1).props.paymentId, 2)
	assert.equal(page.archives().at(-1).props.invoiceId, undefined)
	assert.equal(page.mutations.length, 0)
})

test("foreign cached invoice data cannot be rendered as a current receipt", async () => {
	const page = await mount({
		companyId: "company-b",
		invoices: [invoice(1, "company-a")],
		templateData: settings("company-a", "vat"),
		previewData: preview(1, "vat"),
	})
	await page.select(0)
	assert.equal(page.preview(), undefined)
	assert.ok(page.requests.every(item => item.template !== "company-a"))
	assert.equal(page.downloads.length, 0)
})
