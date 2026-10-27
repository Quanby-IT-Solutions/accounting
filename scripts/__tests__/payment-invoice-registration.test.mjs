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
					name.endsWith("/module-loading-skeleton") ||
					name.endsWith("/source-document-ocr-dialog") ||
					name.endsWith("/table-skeleton-rows")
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
	if (!value || typeof value !== "object") return []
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
			action.props.customActions.find(item => item.label === "File").onClick(action.props.row)
			render()
			await flush()
		},
		preview: () => nodes(tree).find(node => node.type === "ReceiptDocument"),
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

for (const registration of ["non_vat", "vat", "unconfigured"]) {
	test(`payment detail and PDF export use the company's ${registration} registration with zero VAT totals`, async () => {
		const page = await mount({ registration })
		await page.select(0)
		const paper = page.preview()
		assert.equal(paper.props.receipt.sellerVatRegistrationType, registration)
		assert.equal(paper.props.receipt.companyId, "company-a")
		assert.equal(paper.props.receipt.documentNo, "000001")
		assert.equal(paper.props.receipt.documentLabel, "Sales Invoice")
		assert.equal(paper.props.template.templateType, "vat_invoice")
		assert.equal(paper.props.receipt.outputVat, 0)
		await page.export()
		assert.deepEqual(page.downloads, ["000001.pdf"])
		for (const html of [page.html(), page.hosts.at(-1).innerHTML]) {
			if (registration === "non_vat") assert.match(html, /NON-VAT REGISTERED TIN 123-456-789-00000/)
			else if (registration === "vat") {
				assert.match(html, /VAT REGISTERED TIN/)
				assert.doesNotMatch(html, /NON-VAT REGISTERED TIN/)
			} else assert.doesNotMatch(html, /(?:NON-VAT|VAT) REGISTERED TIN/)
		}
		assert.equal(page.mutations.length, 0)
		assert.ok(page.requests.every(item => item.template !== "quanby-company-demo"))
	})
}

test("an authoritative invoice preview overrides an older VAT template for the same client", async () => {
	const page = await mount({
		templateData: settings("company-a", "vat"),
		previewData: preview(1, "non_vat"),
	})
	await page.select(0)
	assert.match(page.html(), /NON-VAT REGISTERED TIN/)
	await page.export()
	assert.match(page.hosts.at(-1).innerHTML, /NON-VAT REGISTERED TIN/)
})

test("while the API preview loads, the invoice fallback uses the client's saved Non-VAT template identity", async () => {
	const page = await mount({ previewData: null })
	await page.select(0)
	assert.match(page.html(), /NON-VAT REGISTERED TIN 123-456-789-00000/)
	assert.equal(page.preview().props.receipt.sellerRegisteredName, "Saved Client")
	await page.export()
	assert.match(page.hosts.at(-1).innerHTML, /NON-VAT REGISTERED TIN/)
})

test("late details and preview responses cannot replace the newly selected payment's invoice", async () => {
	const page = await mount({ invoices: [invoice(1), invoice(2)] })
	await page.select(0)
	page.state.detailData = payment(1, 1)
	page.state.invoiceData = invoice(1)
	page.state.previewData = preview(1, "vat")
	await page.select(1)
	assert.equal(page.preview().props.receipt.documentNo, "000002")
	assert.match(page.html(), /NON-VAT REGISTERED TIN/)
	await page.export()
	assert.deepEqual(page.downloads, ["000002.pdf"])
})

test("a late template for another company cannot leak branding or VAT registration", async () => {
	const page = await mount({
		companyId: "company-b",
		invoices: [invoice(2, "company-b")],
		templateData: settings("company-a", "vat"),
		previewData: null,
	})
	await page.select(0)
	assert.equal(page.preview().props.receipt.companyId, "company-b")
	assert.equal(page.preview().props.receipt.sellerVatRegistrationType, "unconfigured")
	assert.doesNotMatch(page.html(), /Saved Client|Client Brand|VAT REGISTERED TIN/)
	page.state.templateData = settings("company-b", "non_vat")
	page.render()
	await page.flush()
	assert.match(page.html(), /NON-VAT REGISTERED TIN/)
	assert.ok(page.requests.some(item => item.template === "company-b"))
})

test("opening a different invoice file does not reuse the payment detail's older invoice", async () => {
	const page = await mount({ invoices: [invoice(1), invoice(2)] })
	await page.select(0)
	page.state.previewData = preview(2, "non_vat")
	await page.file(1)
	assert.equal(page.preview().props.receipt.documentNo, "000002")
	assert.match(page.html(), /NON-VAT REGISTERED TIN/)
	await page.export()
	assert.deepEqual(page.downloads, ["000002.pdf"])
})

test("cached invoice and preview data from a previous company are never shown for the current company", async () => {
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
