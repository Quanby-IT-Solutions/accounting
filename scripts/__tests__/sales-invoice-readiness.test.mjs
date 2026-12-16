import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const pagePath = "apps/web/app/(site)/(workspace)/accounting/sales-invoice/page.tsx"
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, name) => name })
const settle = async () => {
	for (let index = 0; index < 30; index++) await Promise.resolve()
}
const deferred = () => {
	let resolve
	const promise = new Promise(accept => {
		resolve = accept
	})
	return { promise, resolve }
}

function load(path, imports = {}, globals = {}) {
	if (path === "packages/contracts/src/receipt-template.ts")
		return loadContractModule("receipt-template.ts")
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				esModuleInterop: true,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Error,
			AbortSignal,
			AbortController,
			console,
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name.endsWith("/invoice-preview-skeleton"))
					return load(
						"apps/web/features/sales-invoice-official-receipt/components/invoice-preview-skeleton.tsx"
					)
				if (name.endsWith("/incomplete-invoice-draft"))
					return load(
						"apps/web/features/sales-invoice-official-receipt/lib/incomplete-invoice-draft.ts",
						{ "@repo/contracts/invoice-calculation": calculation }
					)
				if (name === "@repo/contracts/product-identity")
					return load("packages/contracts/src/product-identity.ts")
				if (name === "@/core/lib/api-error") return load("apps/web/core/lib/api-error.ts")
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (
					name.startsWith("@/core/components/") ||
					name.startsWith("@hugeicons/") ||
					name.endsWith("/module-loading-skeleton") ||
					name.endsWith("/products-services-manager") ||
					name.endsWith("/finance-summary-strip") ||
					name.endsWith("/source-document-toolbar") ||
					name.endsWith("/invoice-pdf-preview") ||
					name.endsWith("/invoice-review-card") ||
					name.endsWith("/bir-eis-status-panel") ||
					name.endsWith("/receipt-document") ||
					name.endsWith("/source-document-ocr-dialog") ||
					name.endsWith("/invoice-series-setup") ||
					name.endsWith("/invoice-qr") ||
					name.endsWith("/invoice-item-description") ||
					name === "qrcode.react"
				)
					return names
				throw new Error(`Unexpected sales invoice import: ${name}`)
			},
		}
	)
	return module.exports
}

const ocr = load("apps/web/features/source-document-ocr/lib/invoice-ocr-mapping.ts")
const creditEligibility = load(
	"apps/web/features/sales-invoice-official-receipt/components/invoice-credit-panel.tsx",
	{ "react": {}, "@tanstack/react-query": {}, "@/services/orpc/client": {} }
).isCreditEligibleInvoice
const calculation = load("packages/contracts/src/invoice-calculation.ts")
const benefits = load("packages/contracts/src/statutory-benefits.ts")
const benefitForm = load(
	"apps/web/features/sales-invoice-official-receipt/lib/statutory-benefit-form.ts"
)
const benefitVerificationFields = load(
	"apps/web/features/sales-invoice-official-receipt/components/statutory-benefit-verification-fields.tsx"
)
const formModel = load(
	"apps/web/features/sales-invoice-official-receipt/lib/sales-invoice-form-model.ts",
	{
		"../../source-document-ocr/lib/invoice-ocr-mapping": ocr,
		"@repo/contracts/invoice-calculation": calculation,
		"@repo/contracts/statutory-benefits": benefits,
	}
)
const template = load("packages/contracts/src/receipt-template.ts")
const birFunctional = load("packages/contracts/src/bir-functional.ts", {
	"./receipt-template.js": template,
})
const birLabels = load("apps/web/core/lib/bir-document-labels.ts")
const numbering = load(
	"apps/web/features/sales-invoice-official-receipt/lib/invoice-numbering.ts",
	{
		"@repo/contracts/receipt-template": template,
	}
)

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [
		value,
		...(typeof value.type === "function" ? nodes(value.type(value.props)) : []),
		...nodes(value.props?.children),
		...nodes(value.props?.headerChildren),
		...nodes(value.props?.render),
	]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value === "object" && typeof value.type === "function")
		return text(value.type(value.props))
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

function assertDocumentScanRemoved(page) {
	const rendered = page.nodes()
	assert.equal(
		rendered.some(node => node.type === "Button" && text(node) === "Upload or scan invoice"),
		false
	)
	assert.equal(
		rendered.some(node => node.type === "SourceDocumentOcrDialog"),
		false
	)
	assert.doesNotMatch(page.text(), /Replace invoice values\?/)
}
const reply = (data, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	json: async () => data,
})

async function mount({
	taxes = [],
	series = null,
	seriesStatus = series ? 200 : 404,
	isAdmin = true,
	workspaceReadOnly = false,
	invoices = [],
	invoicesQueryState = {},
	invoicePreview,
	branches = [],
	branchSeriesReady,
	terminals = [],
	items = [],
	customers = [],
	templateSettings = {},
	templateQueryState = {},
	templateSettingsByType = {},
	templateQueryStateByType = {},
	issuingScope = "goods_and_services",
	branchWorkspace = null,
	seriesByType = {},
	delay,
	fail,
	onCreate,
	onUpdate,
	onPost,
	onCustomerCreate,
	onBuyerLink,
	onSendBuyer,
	deliveryHistoryById = {},
	deliveryHistoryQueryState = {},
	online = true,
	initialQuery = "",
	initialSearch = "",
	initialStatus,
	now,
} = {}) {
	const states = [],
		dependencies = [],
		cleanups = []
	let stateIndex = 0,
		effectIndex = 0,
		effects = [],
		tree,
		revision
	const hooks = {
		useState(initial) {
			const index = stateIndex++
			if (!Object.hasOwn(states, index))
				states[index] = typeof initial === "function" ? initial() : initial
			return [
				states[index],
				value => {
					states[index] = typeof value === "function" ? value(states[index]) : value
				},
			]
		},
		useRef(initial) {
			const index = stateIndex++
			if (!Object.hasOwn(states, index)) states[index] = { current: initial }
			return states[index]
		},
		useMemo: callback => callback(),
		useEffect(callback, next) {
			const index = effectIndex++
			if (!dependencies[index] || next?.some((value, i) => value !== dependencies[index][i])) {
				dependencies[index] = next
				effects.push(() => {
					cleanups[index]?.()
					cleanups[index] = callback()
				})
			}
		},
	}
	const seriesResponse = { series, status: seriesStatus }
	const seriesResponses = new Map(Object.entries(seriesByType))
	let resolveSeries
	const calls = [],
		writes = []
	let templateRefetches = 0
	let invoiceRefetches = 0
	const deliveryHistoryReads = []
	const invalidations = []
	const loadedHistory = new Set()
	let activeHistoryId = null
	async function fetch(url, options = {}) {
		if (options.method && options.method !== "GET") writes.push({ url, options })
		if (url === "/api/v1/customers" && options.method === "POST" && onCustomerCreate) {
			const created = await onCustomerCreate(JSON.parse(options.body))
			customers = [...customers, created]
			return reply({ ok: true })
		}
		assert.equal(
			options.method ?? "GET",
			"GET",
			"setup readiness cannot create customer or invoice records"
		)
		calls.push(url)
		if (url.startsWith("/api/setup/document-series/resolve?")) {
			const documentType = new URL(url, "http://frontend.invalid").searchParams.get("documentType")
			if (resolveSeries) return resolveSeries(documentType, options)
			const result = seriesResponses.get(documentType) ?? seriesResponse
			if (delay?.url === url) await delay.promise
			if (fail?.url === url)
				return reply({ message: "Invoice settings unavailable." }, fail.status ?? 503)
			const scopedSeries =
				result.series && branchWorkspace?.branchId != null
					? { branchId: branchWorkspace.branchId, ...result.series }
					: result.series
			return reply({ series: scopedSeries }, result.status)
		}
		if (delay?.url === url) await delay.promise
		if (fail?.url === url)
			return reply(fail.body ?? { message: "Invoice settings unavailable." }, fail.status ?? 503)
		if (url === "/api/setup/issuing-scope")
			return reply({
				companyId: "test-company",
				issuingScope,
				documentTitle: birLabels.birDocumentTitleForScope(issuingScope),
			})
		if (url === "/api/setup/module-records?module=company-profile")
			return reply({ records: [{ legalName: "Test Business", tradeName: "Test Brand" }] })
		if (url === "/api/v1/products-services") return reply({ records: items, taxOptions: taxes })
		if (url === "/api/v1/branches") return reply({ records: branches, branchSeriesReady })
		if (url === "/api/v1/pos-terminals") return reply({ records: terminals })
		if (url === "/api/v1/customers") return reply({ records: customers })
		throw new Error(`Unexpected invoice request: ${url}`)
	}
	const mutation = (kind = "other") => ({
		isPending: false,
		mutateAsync: async payload => {
			writes.push({ mutation: true, kind, payload })
			if (kind === "create" && onCreate) return onCreate(payload)
			if (kind === "update" && onUpdate) return onUpdate(payload)
			if (kind === "post" && onPost) return onPost(payload)
			throw new Error("Regression tests must not create invoices.")
		},
	})
	const emptyQuery = () => ({ data: undefined, isLoading: false, isPending: false, isError: false })
	const refetchTemplate = async () => {
		templateRefetches++
		await templateQueryState.refetch?.()
	}
	const invoiceListInputs = []
	const invoiceDocumentReads = []
	const api = {
		useSalesInvoicesQuery: input => {
			invoiceListInputs.push(input)
			return {
				data: invoices,
				isLoading: false,
				isError: false,
				isFetching: false,
				...invoicesQueryState,
				refetch: async () => {
					invoiceRefetches++
					await invoicesQueryState.refetch?.()
				},
			}
		},
		useSalesInvoiceQuery: (...input) => {
			invoiceDocumentReads.push({ kind: "detail", input })
			return emptyQuery()
		},
		useSalesInvoicePreviewQuery: (id, enabled) => {
			invoiceDocumentReads.push({ kind: "preview", id, enabled })
			return { ...emptyQuery(), data: enabled && id ? invoicePreview : undefined }
		},
		useReceiptTemplateQuery: (companyId, _enabled, requestedType = "vat_invoice") => {
			const queryState = templateQueryStateByType[requestedType] ?? templateQueryState
			return {
				data:
					queryState.isLoading || queryState.isError
						? undefined
						: {
								...template.DEFAULT_RECEIPT_TEMPLATE,
								companyId,
								sellerRegisteredName: "Test Business",
								sellerTin: "123-456-789-00000",
								sellerAddress: "Saved business address",
								...templateSettings,
								templateType: requestedType,
								...templateSettingsByType[requestedType],
							},
				isLoading: queryState.isLoading ?? false,
				isPending: queryState.isLoading ?? false,
				isError: queryState.isError ?? false,
				refetch: refetchTemplate,
			}
		},
		useCreateSalesInvoiceMutation: () => mutation("create"),
		useUpdateSalesInvoiceMutation: () => mutation("update"),
		usePostSalesInvoiceMutation: () => mutation("post"),
		useRecordSalesInvoicePrintMutation: mutation,
	}
	const searchParams = new URLSearchParams(initialQuery)
	if (initialSearch) searchParams.set("search", initialSearch)
	if (initialStatus) searchParams.set("status", initialStatus)
	const navigations = []
	const router = {
		replace() {},
		push(path) {
			navigations.push(path)
		},
		refresh() {},
	}
	const queryClient = {
		async invalidateQueries({ queryKey }) {
			invalidations.push(queryKey)
			if (queryKey[0] === "invoiceList") {
				invoiceRefetches++
				await invoicesQueryState.refetch?.()
			}
			if (queryKey[0] === "deliveryHistory") {
				loadedHistory.delete(queryKey[1])
				if (activeHistoryId === queryKey[1]) {
					deliveryHistoryReads.push(queryKey[1])
					loadedHistory.add(queryKey[1])
					await deliveryHistoryQueryState.refetch?.(queryKey[1])
				}
			}
		},
	}
	const Page = load(
		pagePath,
		{
			"react": hooks,
			"@tanstack/react-query": {
				useQuery: options => {
					if (options?.action !== "deliveryHistory") return emptyQuery()
					const id = options.input.id
					activeHistoryId = options.enabled ? id : null
					if (options.enabled && !loadedHistory.has(id)) {
						deliveryHistoryReads.push(id)
						loadedHistory.add(id)
					}
					return {
						...emptyQuery(),
						isFetching: false,
						...deliveryHistoryQueryState,
						data: options.enabled ? (deliveryHistoryById[id] ?? []) : undefined,
						refetch: async () => {
							deliveryHistoryReads.push(id)
							await deliveryHistoryQueryState.refetch?.(id)
						},
					}
				},
				useQueryClient: () => queryClient,
				useMutation: options => ({
					isPending: false,
					mutateAsync: async payload => {
						if (options?.action === "buyerLink") {
							writes.push({ kind: "buyerLink", payload })
							return (
								onBuyerLink?.(payload) ?? {
									buyerUrl: "https://public.example/buyer-invoice/PublicBuyerInvoiceToken12345",
									expiresAt: "2030-01-01T00:00:00.000Z",
									invoiceNo: "BR-000128",
								}
							)
						}
						if (options?.action === "sendBuyer") {
							writes.push({ kind: "email", payload })
							return onSendBuyer?.(payload) ?? { status: "sent" }
						}
						return { status: "sent" }
					},
				}),
			},
			"@repo/contracts/bir-functional": birFunctional,
			"@repo/contracts/invoice-calculation": calculation,
			"next/navigation": { useRouter: () => router, useSearchParams: () => searchParams },
			"@/core/lib/app-access": {
				canAccessAnyCapability: () => true,
				extractAppRoleOrDefault: () => "company_admin",
			},
			"@/core/lib/bir-document-labels": birLabels,
			"@/services/orpc/client": {
				orpc: {
					einvoiceFunctional: {
						branchSeries: { queryOptions: () => ({}) },
						sendToBuyer: { mutationOptions: () => ({ action: "sendBuyer" }) },
						createBuyerLink: { mutationOptions: () => ({ action: "buyerLink" }) },
						buyerDeliveryHistory: {
							queryOptions: ({ input }) => ({
								action: "deliveryHistory",
								input,
								queryKey: ["deliveryHistory", input.id],
							}),
						},
					},
					salesInvoices: {
						list: { key: () => ["invoiceList"] },
						get: { key: () => ["invoiceGet"] },
					},
				},
			},
			"@/features/offline/lib/official-number-store": {
				claimStoredOfficialNumber: () => null,
				officialBlockStatus: () => ({ exhausted: false, message: "" }),
				readOfficialBlock: () => null,
			},
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({
						data: { user: { id: "test-user", isAdmin, isReadOnlyWorkspace: workspaceReadOnly } },
						isPending: false,
					}),
				},
			},
			"@/features/sales-invoice-official-receipt/components/invoice-credit-panel": {
				InvoiceCreditPanel: "InvoiceCreditPanel",
				isCreditEligibleInvoice: creditEligibility,
			},
			"@/services/realtime/use-realtime-refresh": {
				useRealtimeRefresh(callback) {
					revision = callback
				},
			},
			"@/features/accounting-fmis/accounting-modules": {
				ACCOUNTING_MODULES: [
					{
						slug: "sales-invoice",
						category: "Sales",
						description: "Create invoice records.",
						accessCapability: "sales.invoice_receipt",
					},
				],
				getAccountingCategorySlug: () => "sales",
			},
			"@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt": api,
			"@/features/branch-workspaces/components/branch-workspaces-provider": {
				useOptionalBranchWorkspaces: () => branchWorkspace,
			},
			"@/features/offline/components/offline-provider": { useOfflineWorkspace: () => null },
			"@/features/offline/lib/offline-invoice-context": load(
				"apps/web/features/offline/lib/offline-invoice-context.ts"
			),
			"@/features/sales-invoice-official-receipt/lib/receipt-template": template,
			"@/features/sales-invoice-official-receipt/lib/invoice-qr-link": load(
				"apps/web/features/sales-invoice-official-receipt/lib/invoice-qr-link.ts"
			),
			"@/features/sales-invoice-official-receipt/lib/invoice-numbering": numbering,
			"@/features/sales-invoice-official-receipt/lib/sales-invoice-form-model": formModel,
			"@/features/sales-invoice-official-receipt/lib/statutory-benefit-form": benefitForm,
			"@/features/sales-invoice-official-receipt/components/statutory-benefit-verification-fields":
				benefitVerificationFields,
			"@/features/source-document-ocr/lib/invoice-ocr-mapping": ocr,
			"@/features/refund-transactions/api/use-refund-transactions": {
				useRequestRefundTransactionMutation: mutation,
			},
			"@/features/void-transactions/api/use-void-transactions": {
				useRequestVoidTransactionMutation: mutation,
			},
			"../components/record-pagination": {
				RecordPagination: "RecordPagination",
				useRecordPagination: records => ({ pageItems: records, pageSize: 10 }),
			},
		},
		{
			fetch,
			...(now
				? {
						Date: class extends Date {
							constructor(...args) {
								super(...(args.length ? args : [now]))
							}
							static now() {
								return Date.parse(now)
							}
						},
					}
				: {}),
			navigator: { onLine: online },
			window: {
				addEventListener() {},
				removeEventListener() {},
			},
		}
	).default
	function render() {
		stateIndex = effectIndex = 0
		tree = Page()
		for (const callback of effects.splice(0)) callback()
		return tree
	}
	async function flush() {
		for (let i = 0; i < 5; i++) {
			await settle()
			render()
		}
	}
	function saveNumbering(nextSeries, callback) {
		const setup = nodes(tree).find(node => node.type === "InvoiceSeriesSetup")
		assert.ok(callback || setup, "missing numbering has an inline setup form")
		const documentType = nextSeries.documentType ?? setup?.props.documentType ?? "sales_invoice"
		const saved = {
			companyId: "test-company",
			documentType,
			...nextSeries,
		}
		seriesResponses.set(documentType, { series: saved, status: 200 })
		;(callback ?? setup.props.onSaved)(saved)
		render()
	}
	render()
	await flush()
	return {
		calls,
		navigations,
		invoiceListInputs,
		writes,
		deliveryHistoryReads,
		invalidations,
		get templateRefetches() {
			return templateRefetches
		},
		get invoiceRefetches() {
			return invoiceRefetches
		},
		render,
		flush,
		saveNumbering,
		captureNumberingSave() {
			const setup = nodes(tree).find(node => node.type === "InvoiceSeriesSetup")
			assert.ok(setup)
			return setup.props.onSaved
		},
		setSeriesResolver(callback) {
			resolveSeries = callback
		},
		setSeriesResponse(documentType, result) {
			seriesResponses.set(documentType, result)
		},
		async numberingSaved(nextSeries) {
			saveNumbering(nextSeries)
			await flush()
		},
		refresh() {
			revision()
			render()
		},
		async setSourceSearch(value) {
			searchParams.set("search", value)
			render()
			await flush()
		},
		text: () => text(tree),
		invoiceDocumentReads,
		nodes: () => nodes(tree),
		editorOpen: () =>
			nodes(tree).find(
				node =>
					node.type === "Dialog" &&
					nodes(node.props.children).some(child => child.props.id === "invoice-customer-name")
			)?.props.open,
		preview: () => nodes(tree).find(node => node.type === "InvoicePdfPreview"),
		draft: () => states.find(value => value?.lineItems && Object.hasOwn(value, "customerId")),
		async select(id, value) {
			const select = nodes(tree).find(
				node =>
					node.type === "Select" && nodes(node.props.children).some(child => child.props?.id === id)
			)
			assert.ok(select, `${id} select is available`)
			select.props.onValueChange(value)
			render()
			await flush()
		},
		async close() {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === "Cancel")
			assert.ok(button, "invoice editor has a Cancel button")
			button.props.onClick()
			render()
			await flush()
		},
		input(id, value) {
			const input = nodes(tree).find(node => node.props.id === id && node.props.onChange)
			assert.ok(input, `${id} input is available`)
			input.props.onChange({ target: { value } })
			render()
		},
		async retry() {
			const button = nodes(tree).find(
				node => node.type === "Button" && text(node) === "Retry invoice settings"
			)
			assert.ok(button, "failed settings can be retried without leaving the invoice")
			button.props.onClick()
			render()
			await flush()
		},
		async retryInvoices() {
			const button = nodes(tree).find(
				node => node.type === "Button" && text(node) === "Retry invoices"
			)
			assert.ok(button, "failed invoice reads can be retried")
			assert.equal(button.props.disabled, false)
			button.props.onClick()
			await flush()
		},
		async retryNumbering() {
			const button = nodes(tree).find(
				node =>
					node.type === "Button" &&
					/^Retry (?:invoice settings|invoice numbering|numbering)$/.test(text(node))
			)
			assert.ok(button, "failed numbering can be rechecked without discarding the draft")
			button.props.onClick()
			render()
			await flush()
		},
		async submit(label = "Save Historical Draft") {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(button, `${label} action is available`)
			assert.equal(
				button.props.disabled,
				false,
				`${label} is not blocked by current-series settings`
			)
			await button.props.onClick()
			await flush()
		},
		async submitBlocked() {
			const button = nodes(tree).find(
				node => node.type === "Button" && text(node) === "Create & Post Invoice"
			)
			assert.ok(button)
			assert.equal(button.props.disabled, true)
			await button.props.onClick()
			await flush()
			assert.equal(
				writes.length,
				0,
				"submission blocked by setup cannot create customers or invoices"
			)
		},
		async edit() {
			const item = nodes(tree).find(node => node.type === "Button" && text(node).trim() === "Edit")
			assert.ok(item, "existing draft invoices remain editable")
			assert.equal(item.props.disabled, false)
			item.props.onClick()
			render()
			await flush()
		},
		async post() {
			const item = nodes(tree).find(node => node.type === "Button" && text(node).trim() === "Post")
			assert.ok(item, "existing drafts have a Post action")
			assert.equal(item.props.disabled, false)
			await item.props.onClick()
			await flush()
		},
		async create() {
			const button = nodes(tree).find(
				node => node.type === "Button" && /^Create (?:Sales |Service )?Invoice$/.test(text(node))
			)
			assert.ok(button, "Create Invoice button is available")
			button.props.onClick()
			render()
			await flush()
		},
	}
}

test("source links filter the Invoice register by canonical transaction without opening or creating an invoice", async () => {
	const page = await mount({ initialSearch: "TXN-canonical/503" })
	assert.equal(
		page.nodes().find(node => node.props.id === "sales-invoice-search").props.search,
		"TXN-canonical/503"
	)
	assert.equal(page.invoiceListInputs.at(-1).search, "TXN-canonical/503")
	assert.equal(
		page.nodes().some(node => node.type === "Dialog" && node.props.open),
		false
	)
	assert.equal(page.writes.length, 0)
	await page.setSourceSearch("TXN-canonical/504")
	assert.equal(page.invoiceListInputs.at(-1).search, "TXN-canonical/504")
	assert.equal(page.writes.length, 0)
})

test("a new company with no document series stops loading and shows its draft invoice", async () => {
	const page = await mount()
	await page.create()
	assert.ok(page.preview(), "a missing number series must not hide the draft document forever")
	assert.doesNotMatch(page.text(), /Loading company invoice settings/)
	const setup = page.nodes().find(node => node.type === "InvoiceSeriesSetup")
	assert.ok(setup, "a completed missing series presents inline numbering setup")
	assert.equal(setup.props.documentType, "sales_invoice")
	assert.equal(setup.props.canConfigure, true)
	assert.ok(page.nodes().some(node => node.props.role === "status"))
	page.input("invoice-customer-name", "Entered customer")
	await page.submitBlocked()
	assert.equal(
		page.preview().props.receipt.documentNo,
		"Not assigned",
		"missing series must not invent an invoice number"
	)
})

test("a scope without a usable branch series shows setup instead of an endless spinner", async () => {
	const page = await mount({ seriesStatus: 409 })
	await page.create()
	assert.ok(page.preview())
	assert.ok(page.nodes().some(node => node.type === "InvoiceSeriesSetup"))
	assert.ok(page.nodes().some(node => node.props.role === "status"))
	assert.doesNotMatch(page.text(), /Loading company invoice settings/)
	await page.submitBlocked()
})

test("saving missing numbering reloads the series without losing entered invoice data", async () => {
	const page = await mount()
	await page.create()
	page.input("invoice-customer-name", "Entered customer")
	page.input("invoice-line-0-articles", "Entered description")
	await page.numberingSaved({ prefix: "", nextNo: 80, startNo: 1, endNo: 100 })
	assert.ok(page.preview())
	assert.equal(page.preview().props.receipt.documentNo, "000080")
	assert.equal(page.preview().props.receipt.customerName, "Entered customer")
	assert.equal(page.preview().props.receipt.lineItems[0].description, "Entered description")
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
	const button = page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "Create & Post Invoice")
	assert.equal(button.props.disabled, false)
})

test("saving a company-level series displays its client references and PTU date in the draft", async () => {
	const page = await mount()
	await page.create()
	page.input("invoice-customer-name", "Entered customer")
	page.input("invoice-line-0-articles", "Entered service")
	await page.numberingSaved({
		prefix: "",
		nextNo: 80,
		startNo: 1,
		endNo: 100,
		terminalId: null,
		branchId: null,
		atpNo: " CLIENT-ATP ",
		ptuNo: " CLIENT-PTU ",
		dateIssued: "2024-02-29",
	})
	const receipt = page.preview().props.receipt
	assert.equal(receipt.documentNo, "000080")
	assert.equal(receipt.atpNo, "CLIENT-ATP")
	assert.equal(receipt.ptuNo, "CLIENT-PTU")
	assert.equal(receipt.dateIssued, "2024-02-29")
	assert.equal(receipt.terminalId, "")
	assert.equal(receipt.customerName, "Entered customer")
	assert.equal(receipt.lineItems[0].description, "Entered service")
	assert.equal(page.writes.length, 0, "reloading saved references cannot create an invoice")
})

test("electronic draft footer keeps its permit and approved series without rendering stored ATP references", async () => {
	const page = await mount()
	await page.create()
	await page.numberingSaved({
		prefix: "",
		nextNo: 80,
		startNo: 1,
		endNo: 100,
		atpNo: "CLIENT-ATP",
		atpIssuedAt: "2024-02-23",
		looseLeafPermitNo: "CLIENT-LLSM",
		looseLeafPermitIssuedAt: "2024-02-06",
		ptuNo: "POS-ONLY",
		dateIssued: "2025-12-01",
	})
	const receipt = page.preview().props.receipt
	assert.equal(receipt.looseLeafPermitNo, "CLIENT-LLSM")
	assert.equal(receipt.looseLeafPermitIssuedAt, "2024-02-06")
	assert.equal(receipt.atpNo, "CLIENT-ATP")
	assert.equal(receipt.atpIssuedAt, "2024-02-23")
	assert.equal(receipt.dateIssued, "2025-12-01")
	assert.equal(receipt.isElectronicInvoice, true)
	const html = template.buildReceiptDocumentMarkup(receipt, page.preview().props.template)
	assert.doesNotMatch(html, /AUTHORITY TO PRINT|CLIENT-ATP|23 Feb 2024/)
	assert.ok(html.includes("CLIENT-LLSM"))
	assert.ok(html.includes("APPROVED SERIES: 000001 to 000100"))
	assert.equal(page.writes.length, 0)
})

test("legacy POS permit details never populate new loose-leaf or ATP issue dates", async () => {
	const page = await mount({
		series: {
			prefix: "",
			nextNo: 3,
			startNo: 1,
			endNo: 100,
			atpNo: "CLIENT-ATP",
			ptuNo: "POS-ONLY",
			dateIssued: "2025-12-01",
		},
	})
	await page.create()
	const receipt = page.preview().props.receipt
	assert.equal(receipt.looseLeafPermitNo, "")
	assert.equal(receipt.looseLeafPermitIssuedAt, "")
	assert.equal(receipt.atpIssuedAt, "")
	assert.equal(receipt.ptuNo, "POS-ONLY")
})

const seriesLocation = {
	branches: [
		{
			id: "21",
			name: "Saved branch",
			code: "BR-21",
			status: "Active",
			address: "Registered branch address",
			tinBranchSuffix: "00021",
		},
	],
	terminals: [
		{
			id: "31",
			terminalCode: "POS-31",
			branchId: "21",
			status: "Active",
			seriesDocumentType: "sales_invoice",
			seriesPrefix: "",
			seriesStartNo: 1,
			seriesEndNo: 100,
			seriesAtpNo: "TERMINAL-ATP",
			seriesPtuNo: "TERMINAL-PTU",
			permitToUseNo: "INSTALLATION-PTU",
		},
	],
}

test("resolved company references take precedence over a selected terminal's older references", async () => {
	const page = await mount({
		...seriesLocation,
		series: {
			prefix: "",
			nextNo: 3,
			startNo: 1,
			endNo: 100,
			atpNo: "COMPANY-ATP",
			ptuNo: "COMPANY-PTU",
			dateIssued: "2025-01-15",
		},
	})
	await page.create()
	const receipt = page.preview().props.receipt
	assert.equal(receipt.terminalId, "31")
	assert.equal(receipt.atpNo, "COMPANY-ATP")
	assert.equal(receipt.ptuNo, "COMPANY-PTU")
	assert.equal(receipt.dateIssued, "2025-01-15")
})

for (const reference of [null, ""]) {
	test(`explicitly unset company references stay blank instead of copying terminal metadata: ${JSON.stringify(reference)}`, async () => {
		const page = await mount({
			...seriesLocation,
			series: {
				prefix: "",
				nextNo: 3,
				startNo: 1,
				endNo: 100,
				atpNo: reference,
				ptuNo: reference,
				dateIssued: "2025-01-15",
			},
		})
		await page.create()
		const receipt = page.preview().props.receipt
		assert.equal(receipt.atpNo, "")
		assert.equal(receipt.ptuNo, "")
		assert.equal(receipt.dateIssued, "", "an unset PTU cannot borrow any issue date")
	})
}

test("legacy responses may use matching terminal references without borrowing a company PTU date", async () => {
	const page = await mount({
		...seriesLocation,
		series: { prefix: "", nextNo: 3, startNo: 1, endNo: 100, dateIssued: "2025-01-15" },
	})
	await page.create()
	const receipt = page.preview().props.receipt
	assert.equal(receipt.atpNo, "TERMINAL-ATP")
	assert.equal(receipt.ptuNo, "TERMINAL-PTU")
	assert.equal(receipt.dateIssued, "", "a terminal PTU must not use a different series' date")
})

for (const mismatch of [{ seriesDocumentType: "service_invoice" }, { seriesEndNo: 200 }]) {
	test(`legacy metadata does not copy references from another terminal series: ${JSON.stringify(mismatch)}`, async () => {
		const page = await mount({
			branches: seriesLocation.branches,
			terminals: [{ ...seriesLocation.terminals[0], ...mismatch }],
			series: { prefix: "", nextNo: 3, startNo: 1, endNo: 100, dateIssued: "2025-01-15" },
		})
		await page.create()
		const receipt = page.preview().props.receipt
		assert.equal(receipt.atpNo, "")
		assert.equal(receipt.ptuNo, "INSTALLATION-PTU")
		assert.equal(receipt.dateIssued, "")
	})
}

test("a non-administrator gets missing-numbering guidance without setup permission", async () => {
	const page = await mount({ isAdmin: false })
	await page.create()
	const setup = page.nodes().find(node => node.type === "InvoiceSeriesSetup")
	assert.ok(setup)
	assert.equal(setup.props.canConfigure, false)
	await page.submitBlocked()
})

test("an existing company with a configured number series still renders its current number", async () => {
	const page = await mount({ series: { prefix: "SI-", nextNo: 42, startNo: 1, endNo: 100 } })
	await page.create()
	assert.ok(page.preview())
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.doesNotMatch(page.text(), /Loading company invoice settings/)
})

test("new invoice previews pad serials to the company's selected digit count", async () => {
	const page = await mount({
		series: { prefix: "", nextNo: 42, startNo: 1, endNo: 999_999_999_999 },
		templateSettings: { invoiceNumberDigits: 12 },
	})
	await page.create()
	assert.equal(page.preview().props.receipt.documentNo, "000000000042")
	assert.equal(page.preview().props.receipt.approvedInclusiveSeries, "000000000001 to 999999999999")
})

test("a new live invoice preview is explicitly a draft review copy", async () => {
	const page = await mount({ series: { prefix: "", nextNo: 42, startNo: 1, endNo: 100 } })
	await page.create()
	assert.equal(page.preview().props.receipt.isDraft, true)
	assert.equal(page.preview().props.receipt.documentStatus, "draft")
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.equal(page.writes.length, 0)
})

test("opening a new invoice refreshes cached template digits before displaying its number", async () => {
	const refresh = deferred()
	const templateSettings = { invoiceNumberDigits: 6 }
	const page = await mount({
		series: { prefix: "", nextNo: 11, startNo: 1, endNo: 5000 },
		templateSettings,
		templateQueryState: {
			refetch: async () => {
				await refresh.promise
				templateSettings.invoiceNumberDigits = 8
			},
		},
	})
	await page.create()
	assert.equal(page.templateRefetches, 1)
	assert.equal(page.preview(), undefined, "cached six-digit data cannot generate a stale PDF")
	assert.match(page.text(), /Loading invoice template settings/)
	refresh.resolve()
	await page.flush()
	assert.equal(page.preview().props.receipt.documentNo, "00000011")
	assert.equal(page.preview().props.receipt.approvedInclusiveSeries, "00000001 to 00005000")
	assert.equal(
		page.nodes().find(node => node.props.id === "invoice-number").props.value,
		"00000011"
	)
})

test("pending invoice template settings hold preview and creation until the saved width loads", async () => {
	const templateQueryState = { isLoading: true }
	const page = await mount({
		series: { prefix: "", nextNo: 1_000_000, startNo: 1, endNo: 9_999_999 },
		templateSettings: { invoiceNumberDigits: 12 },
		templateQueryState,
	})
	await page.create()
	page.input("invoice-customer-name", "Customer entered while loading")
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /Loading invoice template settings/)
	assert.doesNotMatch(page.text(), /Number exceeds configured digits/)
	await page.submitBlocked()
	templateQueryState.isLoading = false
	await page.flush()
	assert.equal(page.preview().props.receipt.documentNo, "000001000000")
	assert.equal(page.preview().props.receipt.customerName, "Customer entered while loading")
	assert.doesNotMatch(page.text(), /Increase the invoice number digits/)
})

test("failed invoice template settings block creation and retry the template query", async () => {
	const templateQueryState = { isError: true }
	const page = await mount({
		series: { prefix: "", nextNo: 42, startNo: 1, endNo: 100 },
		templateSettings: { invoiceNumberDigits: 12 },
		templateQueryState,
	})
	await page.create()
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /Unable to load invoice template settings for this company/)
	await page.submitBlocked()
	templateQueryState.isError = false
	await page.retry()
	assert.equal(page.templateRefetches, 2)
	assert.equal(page.preview().props.receipt.documentNo, "000000000042")
})

test("a template response for another company cannot supply invoice numbering", async () => {
	const page = await mount({
		series: { prefix: "", nextNo: 42, startNo: 1, endNo: 100 },
		templateSettings: { companyId: "another-company", invoiceNumberDigits: 12 },
	})
	await page.create()
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /Unable to load invoice template settings for this company/)
	await page.submitBlocked()
})

test("a pending NON-VAT template cannot inherit branding from the cached VAT template", async () => {
	const typedState = { isLoading: true }
	const page = await mount({
		series: { prefix: "", nextNo: 42, startNo: 1, endNo: 100 },
		templateSettings: {
			sellerVatRegistrationType: "non_vat",
			brandName: "Unrelated VAT brand",
			sellerRegisteredName: "Unrelated VAT seller",
		},
		templateSettingsByType: {
			non_vat_invoice: { brandName: "Keystar", sellerRegisteredName: "Kishine Padios" },
		},
		templateQueryStateByType: { non_vat_invoice: typedState },
	})
	await page.create()
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /Loading invoice template settings/)
	await page.submitBlocked()
	typedState.isLoading = false
	await page.flush()
	assert.equal(page.preview().props.template.templateType, "non_vat_invoice")
	assert.equal(page.preview().props.template.brandName, "Keystar")
	assert.equal(page.preview().props.receipt.sellerRegisteredName, "Kishine Padios")
	assert.equal(page.preview().props.receipt.documentNo, "000042")
})

for (const [name, settings, state] of [
	["failed", {}, { isError: true }],
	["wrong company", { companyId: "another-company" }, {}],
	["wrong type", { templateType: "vat_invoice" }, {}],
]) {
	test(`a ${name} NON-VAT template blocks preview and creation`, async () => {
		const page = await mount({
			series: { prefix: "", nextNo: 42, startNo: 1, endNo: 100 },
			templateSettings: {
				sellerVatRegistrationType: "non_vat",
				sellerRegisteredName: "Unrelated VAT seller",
			},
			templateSettingsByType: { non_vat_invoice: settings },
			templateQueryStateByType: { non_vat_invoice: state },
		})
		await page.create()
		assert.equal(page.preview(), undefined)
		assert.match(page.text(), /Unable to load invoice template settings for this company/)
		await page.submitBlocked()
	})
}

test("twelve-digit invoice previews preserve the serial exactly", async () => {
	const page = await mount({
		series: {
			prefix: "",
			nextNo: 123_456_789_012,
			startNo: 100_000_000_000,
			endNo: 999_999_999_999,
		},
		templateSettings: { invoiceNumberDigits: 12 },
	})
	await page.create()
	assert.equal(page.preview().props.receipt.documentNo, "123456789012")
})

test("a serial wider than the selected digits explains the problem and blocks invoice creation", async () => {
	const page = await mount({
		series: { prefix: "", nextNo: 1_000_000, startNo: 1, endNo: 9_999_999 },
		templateSettings: { invoiceNumberDigits: 6 },
	})
	await page.create()
	assert.equal(page.preview().props.receipt.documentNo, "Number exceeds configured digits")
	assert.match(page.text(), /Increase the invoice number digits in Invoice Template/)
	assert.equal(page.preview().props.receipt.approvedInclusiveSeries, "000001 to 9999999")
	await page.submitBlocked()
})

test("a completed empty tax list is not an endless settings request", async () => {
	const page = await mount({ taxes: [], series: { prefix: "", nextNo: 1, startNo: 1, endNo: 100 } })
	await page.create()
	assert.ok(page.preview())
	assert.doesNotMatch(page.text(), /Loading company invoice settings/)
})

test("genuine pending scope is announced, then a successful response releases the preview", async () => {
	const delay = { ...deferred(), url: "/api/setup/issuing-scope" }
	const page = await mount({ delay, series: { prefix: "", nextNo: 1, startNo: 1, endNo: 100 } })
	await page.create()
	assert.match(page.text(), /Loading company invoice settings/)
	delay.resolve()
	await page.flush()
	assert.ok(page.preview())
	assert.doesNotMatch(page.text(), /Loading company invoice settings/)
})

test("a failed series request stops showing loading and provides an actionable error", async () => {
	const page = await mount({
		fail: { url: "/api/setup/document-series/resolve?documentType=sales_invoice" },
	})
	await page.create()
	assert.doesNotMatch(page.text(), /Loading company invoice settings/)
	assert.ok(
		page.nodes().some(node => node.props.role === "alert"),
		"a failed request is presented as an error, rather than an empty company"
	)
	assert.ok(
		page.nodes().some(node => node.type === "Button" && /retry|try again/i.test(text(node)))
	)
	page.input("invoice-customer-name", "Entered customer")
	await page.submitBlocked()
})

test("a failed setup request is not silently converted into empty configuration", async () => {
	const page = await mount({
		fail: { url: "/api/v1/products-services" },
		series: { prefix: "", nextNo: 1, startNo: 1, endNo: 100 },
	})
	await page.create()
	assert.doesNotMatch(page.text(), /Loading company invoice settings/)
	assert.ok(page.nodes().some(node => node.props.role === "alert"))
})

test("failed registry setup identifies the source and preserves the backend's actionable message", async () => {
	const page = await mount({
		fail: { url: "/api/v1/branches" },
		series: { prefix: "", nextNo: 1, startNo: 1, endNo: 100 },
	})
	await page.create()
	assert.match(page.text(), /Unable to load branches\. Invoice settings unavailable\./)
	await page.submitBlocked()
})

test("a registry proxy failure shows a retry message instead of transport details", async () => {
	const page = await mount({
		fail: {
			url: "/api/v1/branches",
			status: 502,
			body: { message: "connect ECONNREFUSED 127.0.0.1:3000" },
		},
		series: salesSeries,
	})
	await page.create()
	assert.match(page.text(), /Unable to load branches\. Please retry\./)
	assert.doesNotMatch(page.text(), /ECONNREFUSED/)
	await page.submitBlocked()
})

test("retrying a temporary settings failure keeps the entered invoice and restores its preview", async () => {
	const fail = { url: "/api/v1/products-services" }
	const page = await mount({ fail, series: { prefix: "", nextNo: 1, startNo: 1, endNo: 100 } })
	await page.create()
	page.input("invoice-customer-name", "Customer entered before retry")
	page.input("invoice-line-0-articles", "Description entered before retry")
	fail.url = null
	await page.retry()
	assert.ok(page.preview())
	assert.equal(page.preview().props.receipt.customerName, "Customer entered before retry")
	assert.equal(
		page.preview().props.receipt.lineItems[0].description,
		"Description entered before retry"
	)
	assert.doesNotMatch(
		page.text(),
		/Unable to load invoice setup options|Loading company invoice settings/
	)
})

test("late setup completion fills issuing location without overwriting entered invoice values", async () => {
	const delay = { ...deferred(), url: "/api/v1/products-services" }
	const page = await mount({
		delay,
		series: { prefix: "", nextNo: 1, startNo: 1, endNo: 100 },
		branches: seriesLocation.branches,
		terminals: [{ id: "31", terminalCode: "POS-31", branchId: "21", status: "Active" }],
	})
	await page.create()
	page.input("invoice-customer-name", "Entered customer")
	page.input("invoice-line-0-articles", "Entered line description")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "250")
	delay.resolve()
	await page.flush()
	const receipt = page.preview().props.receipt
	assert.equal(receipt.branchId, "21")
	assert.equal(receipt.terminalId, "31")
	assert.equal(receipt.customerName, "Entered customer")
	assert.equal(receipt.lineItems[0].description, "Entered line description")
	assert.equal(receipt.lineItems[0].unitPrice, 250)
})

test("the invoice register offers manual creation and QR lookup without document scanning", async () => {
	const page = await mount({ series: salesSeries })
	assert.match(page.text(), /Invoice register/)
	assert.ok(page.nodes().some(node => node.type === "Button" && text(node) === "Scan QR"))
	assert.ok(page.nodes().some(node => node.type === "Button" && text(node) === "Create Invoice"))
	assertDocumentScanRemoved(page)
})

test("a new invoice can be edited manually without document scanning", async () => {
	const page = await mount({ series: salesSeries })
	await page.create()
	assert.equal(page.editorOpen(), true)
	assertDocumentScanRemoved(page)
	page.input("invoice-line-0-articles", "Manually entered inspection")
	assert.equal(page.draft().lineItems[0].description, "Manually entered inspection")
	assert.equal(page.writes.length, 0)
})

test("an existing draft opens in the editor without document scanning", async () => {
	const page = await mount({ series: salesSeries, invoices: [numberedInvoice] })
	await page.edit()
	assert.equal(page.editorOpen(), true)
	assert.equal(page.draft().lineItems[0].description, numberedInvoice.lineItems[0].description)
	assertDocumentScanRemoved(page)
	assert.equal(page.writes.length, 0)
})

test("a retired OCR link opens the register and does not block a manual creation link", async () => {
	const register = await mount({ initialQuery: "ocr=1" })
	assert.match(register.text(), /Invoice register/)
	assert.equal(register.editorOpen(), false)
	assertDocumentScanRemoved(register)

	const create = await mount({ initialQuery: "ocr=1&create=1", series: salesSeries })
	assert.equal(create.editorOpen(), true)
	assertDocumentScanRemoved(create)
	assert.equal(create.writes.length, 0)
})

test("a saved Non-VAT zero rate remains zero in the real invoice totals model", () => {
	const line = formModel.createSalesInvoiceEditorLine({
		id: "test-line",
		description: "Entered service",
		quantity: "2",
		unitPrice: "150",
		taxConfigId: "non-vat",
	})
	const totals = formModel.calculateInvoiceEditorTotals(
		[line],
		{ scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" },
		[{ id: "non-vat", taxType: "non_vat", rate: "0" }],
		0.12,
		{ taxConfigId: "non-vat", priceBasis: "inclusive" }
	)
	assert.equal(totals.vatAmount, "0.00")
	assert.equal(totals.totalAmountDue, "300.00")
})

const numberedInvoice = {
	id: 128,
	companyId: "test-company",
	invoiceNo: "000128",
	primaryDocumentNo: "000128",
	documentType: "sales_invoice",
	transactionNo: "TEST-128",
	status: "draft",
	paymentStatus: "unpaid",
	salesType: "credit",
	customerId: 1,
	transactionDate: "2026-10-27",
	netAmount: "100.00",
	balanceDue: "100.00",
	lineItems: [
		{
			id: 1,
			unit: "unit",
			description: "Saved invoice description",
			quantity: "1",
			unitPrice: "100.00",
			discountAmount: "0.00",
			netAmount: "100.00",
			vatAmount: "0.00",
			vatInclusive: true,
			taxConfigId: 1,
		},
	],
}

test("a failed initial invoice read shows a safe retry state instead of zero totals or an empty register", async () => {
	const query = {
		data: undefined,
		isError: true,
		error: new Error("SELECT private_column FROM private_table failed"),
	}
	const page = await mount({ invoicesQueryState: query })
	assert.match(page.text(), /Invoice records could not be loaded/)
	assert.doesNotMatch(page.text(), /private_column|private_table|No invoice records found/)
	assert.equal(
		page.nodes().some(node => node.type === "FinanceSummaryStrip"),
		false
	)
	assert.equal(
		page.nodes().some(node => node.type === "RecordPagination"),
		false
	)
	assert.equal(
		page.nodes().find(node => node.type === "SourceDocumentToolbar").props.countLabel,
		"Records unavailable"
	)
	query.refetch = () => {
		query.data = [numberedInvoice]
		query.isError = false
	}
	await page.retryInvoices()
	assert.equal(page.invoiceRefetches, 1)
	assert.match(page.text(), /000128/)
	assert.doesNotMatch(page.text(), /Invoice records could not be loaded/)
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceReportPanel"),
		false
	)
	assert.equal(page.writes.length, 0, "retrying a read cannot create or replace invoices")
})

test("initial template loading reserves a document-shaped skeleton without exposing an unfinished preview", async () => {
	const page = await mount({ templateQueryState: { isLoading: true } })
	await page.create()
	const loading = page
		.nodes()
		.find(node => node.props["data-testid"] === "invoice-preview-skeleton")
	assert.ok(loading)
	assert.equal(loading.props.role, "status")
	assert.equal(loading.props["aria-busy"], "true")
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /Loading invoice template settings/)
})

const missingInvoiceSetupMessage =
	"The database is missing required application setup. Contact an administrator to check its configuration."
for (const [transport, error] of [
	[
		"decoded API",
		Object.assign(new Error(missingInvoiceSetupMessage), {
			status: 503,
			code: "SERVICE_UNAVAILABLE",
		}),
	],
	[
		"legacy API wrapper",
		{
			status: 503,
			code: "UNKNOWN_ERROR",
			message: "Unknown error",
			data: {
				url: "https://private.example.test/invoices",
				headers: { cookie: "private-session" },
				body: {
					success: false,
					error: { code: "SERVICE_UNAVAILABLE", message: missingInvoiceSetupMessage },
				},
			},
		},
	],
]) {
	test(`missing invoice application setup shows the administrator action through ${transport}`, async () => {
		const query = { data: undefined, isError: true, error }
		const page = await mount({ invoicesQueryState: query })
		assert.match(page.text(), /Invoice service requires a server update/)
		assert.ok(page.text().includes(missingInvoiceSetupMessage))
		assert.match(page.text(), /Ask your administrator to complete the server database update/)
		assert.doesNotMatch(
			page.text(),
			/Check your connection|private-session|private\.example|No invoice records found/
		)
		assert.equal(
			page.nodes().some(node => node.type === "FinanceSummaryStrip"),
			false
		)
		assert.equal(
			page.nodes().find(node => node.type === "SourceDocumentToolbar").props.countLabel,
			"Records unavailable"
		)
		query.refetch = () => {
			query.data = [numberedInvoice]
			query.isError = false
		}
		await page.retryInvoices()
		assert.equal(page.invoiceRefetches, 1)
		assert.match(page.text(), /000128/)
		assert.doesNotMatch(page.text(), /Invoice service requires a server update/)
		assert.equal(page.writes.length, 0)
	})
}

test("a network invoice failure keeps connection retry guidance without claiming a server upgrade", async () => {
	const page = await mount({
		invoicesQueryState: { data: undefined, isError: true, error: new TypeError("Failed to fetch") },
	})
	assert.match(page.text(), /Check your connection and retry loading your records/)
	assert.doesNotMatch(page.text(), /server update|Failed to fetch|No invoice records found/)
	assert.equal(page.writes.length, 0)
})

test("an invoice server-upgrade failure preserves cached records and their stale-data warning", async () => {
	const page = await mount({
		invoices: [numberedInvoice],
		invoicesQueryState: {
			isError: true,
			error: Object.assign(new Error(missingInvoiceSetupMessage), {
				status: 503,
				code: "SERVICE_UNAVAILABLE",
			}),
		},
	})
	assert.match(page.text(), /Invoice service requires a server update/)
	assert.match(page.text(), /Showing the last loaded records/)
	assert.match(page.text(), /000128/)
	assert.doesNotMatch(page.text(), /Check your connection|No invoice records found/)
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceReportPanel"),
		false
	)
	assert.equal(page.writes.length, 0)
})

test("a failed invoice refresh keeps cached register records visible without deriving report totals", async () => {
	const query = { isError: true, isFetching: false }
	const page = await mount({ invoices: [numberedInvoice], invoicesQueryState: query })
	assert.match(page.text(), /Invoice records could not be refreshed/)
	assert.match(page.text(), /Showing the last loaded records/)
	assert.match(page.text(), /000128/)
	assert.doesNotMatch(page.text(), /No invoice records found/)
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceReportPanel"),
		false
	)
	assert.equal(
		page.nodes().some(node => node.type === "FinanceSummaryStrip"),
		false
	)
	assert.equal(
		page.nodes().find(node => node.type === "SourceDocumentToolbar").props.countLabel,
		"1 invoices"
	)
	query.isFetching = true
	page.render()
	const retry = page.nodes().find(node => node.type === "Button" && text(node) === "Retrying…")
	assert.ok(retry)
	assert.equal(retry.props.disabled, true, "an active retry cannot be duplicated")
	assert.equal(page.writes.length, 0)
})

for (const seriesFailure of [404, 503]) {
	test(`a numbered existing invoice remains editable when new numbering lookup returns ${seriesFailure}`, async () => {
		const invoice = numberedInvoice
		const page = await mount({
			invoices: [invoice],
			seriesStatus: seriesFailure,
		})
		await page.edit()
		assert.ok(page.preview())
		assert.equal(page.preview().props.receipt.documentNo, "000128")
		assert.equal(page.preview().props.receipt.lineItems[0].description, "Saved invoice description")
		const save = page.nodes().find(node => node.type === "Button" && text(node) === "Save & Post")
		assert.ok(save)
		assert.equal(
			save.props.disabled,
			false,
			"editing an assigned number does not require an unused series"
		)
		assert.equal(
			page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
			false
		)
		assert.doesNotMatch(page.text(), /Loading company invoice settings/)
		assert.ok(page.calls.some(url => url.startsWith("/api/setup/document-series/resolve?")))
		assert.equal(
			page.writes.length,
			0,
			"number lookups and editing cannot create numbering or financial records"
		)
	})
}

test("late setup reads cannot assign a branch or terminal to an existing unassigned invoice", async () => {
	const delay = { ...deferred(), url: "/api/v1/products-services" }
	const page = await mount({
		delay,
		invoices: [{ ...numberedInvoice, branchId: null, terminalId: null }],
		series: { prefix: "", nextNo: 1, startNo: 1, endNo: 100 },
		branches: seriesLocation.branches,
		terminals: [{ id: "31", terminalCode: "POS-31", branchId: "21", status: "Active" }],
	})
	await page.edit()
	delay.resolve()
	await page.flush()
	const receipt = page.preview().props.receipt
	assert.equal(receipt.documentNo, "000128")
	assert.equal(
		receipt.branchId,
		"",
		"editing cannot add branch attribution from newly loaded options"
	)
	assert.equal(
		receipt.terminalId,
		"",
		"editing cannot add terminal attribution from newly loaded options"
	)
	const save = page.nodes().find(node => node.type === "Button" && text(node) === "Save & Post")
	assert.equal(save.props.disabled, false)
	assert.equal(page.writes.length, 0)
})

const salesSeries = { prefix: "", nextNo: 42, startNo: 1, endNo: 100 }
const serviceSeries = { prefix: "", nextNo: 80, startNo: 1, endNo: 100 }
const separateSeries = {
	sales_invoice: { series: salesSeries, status: 200 },
	service_invoice: { series: serviceSeries, status: 200 },
}

for (const [invoiceNo, currentDigits, expectedRange] of [
	["000128", 12, "000001 to 001000"],
	["000000000128", 6, "000000000001 to 000000001000"],
]) {
	test(`editing ${invoiceNo} preserves its issued width after switching to ${currentDigits} digits`, async () => {
		const page = await mount({
			invoices: [{ ...numberedInvoice, invoiceNo, primaryDocumentNo: invoiceNo }],
			series: { prefix: "", nextNo: 129, startNo: 1, endNo: 1000 },
			templateSettings: { invoiceNumberDigits: currentDigits },
		})
		await page.edit()
		assert.equal(page.preview().props.receipt.documentNo, invoiceNo)
		assert.equal(page.preview().props.receipt.approvedInclusiveSeries, expectedRange)
		assert.equal(page.preview().props.receipt.isDraft, true)
		assert.equal(page.preview().props.receipt.documentStatus, "draft")
	})
}

for (const [documentType, itemType, label] of [
	["sales_invoice", "Product", "Product"],
	["service_invoice", "Service", "Service"],
]) {
	test(`${label.toLowerCase()} catalog choices display only the name, keeping identifiers internal`, async () => {
		const item = {
			id: "987654",
			name: `Named ${label}`,
			sku: "INTERNAL-SKU-987654",
			description: "Separate catalog description",
			type: itemType,
			status: "Active",
			unitPrice: "250.00",
		}
		const page = await mount({ items: [item], seriesByType: separateSeries })
		await page.create()
		if (documentType === "service_invoice") await page.select("invoice-document-type", documentType)
		const choice = page
			.nodes()
			.find(node => node.type === "CommandItem" && text(node).includes(item.name))
		assert.ok(choice, "the actual product/service option is rendered")
		assert.equal(text(choice), item.name)
		choice.props.onSelect()
		page.render()
		await page.flush()
		const trigger = page
			.nodes()
			.find(
				node =>
					node.type === "Button" &&
					node.props.role === "combobox" &&
					node.props["aria-label"] === `${label} line 1`
			)
		assert.ok(trigger)
		assert.equal(text(trigger), item.name)
		assert.doesNotMatch(text(choice), /INTERNAL-SKU|987654|Separate catalog description/)
		assert.doesNotMatch(text(trigger), /INTERNAL-SKU|987654/)
		assert.equal(page.writes.length, 0)
	})
}

test("starting a new invoice after editing clears the assigned invoice number", async () => {
	const page = await mount({ invoices: [numberedInvoice], series: salesSeries })
	await page.edit()
	assert.equal(page.preview().props.receipt.documentNo, "000128")
	await page.close()
	await page.create()
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.equal(page.nodes().find(node => node.props.id === "invoice-number").props.value, "000042")
	assert.equal(page.writes.length, 0)
})

test("reopening a mixed-scope create draft preserves its selected invoice type and numbering", async () => {
	const page = await mount({ seriesByType: separateSeries })
	await page.create()
	await page.select("invoice-document-type", "service_invoice")
	assert.equal(page.preview().props.receipt.documentNo, "000080")
	await page.close()
	await page.create()
	assert.equal(page.preview().props.receipt.documentLabel, "Service Invoice")
	assert.equal(page.preview().props.receipt.documentNo, "000080")
	assert.equal(page.nodes().find(node => node.props.id === "invoice-number").props.value, "000080")
	assert.equal(page.writes.length, 0)
})

test("a commercial invoice keeps its own numbering request and commercial label", async () => {
	const page = await mount({
		seriesByType: {
			...separateSeries,
			commercial_invoice: {
				series: { prefix: "", nextNo: 7, startNo: 1, endNo: 20 },
				status: 200,
			},
		},
	})
	await page.create()
	await page.select("invoice-document-type", "commercial_invoice")
	assert.equal(page.preview().props.receipt.documentLabel, "Commercial Invoice")
	assert.equal(page.preview().props.receipt.documentNo, "000007")
	assert.equal(page.nodes().find(node => node.props.id === "invoice-number").props.value, "000007")
	assert.ok(page.calls.some(url => url.includes("documentType=commercial_invoice")))
	assert.equal(page.writes.length, 0)
})

test("a services-only company starts new drafts with service numbering", async () => {
	const page = await mount({ issuingScope: "services_only", seriesByType: separateSeries })
	await page.create()
	assert.equal(page.preview().props.receipt.documentLabel, "Service Invoice")
	assert.equal(page.preview().props.receipt.documentNo, "000080")
	assert.equal(page.nodes().find(node => node.props.id === "invoice-number").props.value, "000080")
})

test("a pending same-type recheck retains the known number while blocking submission", async () => {
	const page = await mount({ series: salesSeries })
	await page.create()
	page.input("invoice-customer-name", "Retained customer")
	const held = deferred()
	page.setSeriesResolver(() => held.promise)
	page.refresh()
	await page.flush()
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.equal(page.preview().props.receipt.customerName, "Retained customer")
	assert.equal(page.nodes().find(node => node.props.id === "invoice-number").props.value, "000042")
	assert.match(page.text(), /Refreshing Sales Invoice numbering/)
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
	await page.submitBlocked()
	held.resolve(reply({ series: { ...salesSeries, nextNo: 43 } }))
	await page.flush()
	assert.equal(page.preview().props.receipt.documentNo, "000043")
})

test("a successful numbering callback applies the actual saved result immediately without refetching all setup", async () => {
	const page = await mount()
	await page.create()
	page.input("invoice-customer-name", "Retained customer")
	const before = page.calls.length
	page.saveNumbering({
		...salesSeries,
		atpNo: "CLIENT-ATP",
		ptuNo: "CLIENT-PTU",
		dateIssued: "2025-01-15",
	})
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.equal(page.preview().props.receipt.ptuNo, "CLIENT-PTU")
	assert.equal(page.preview().props.receipt.dateIssued, "2025-01-15")
	assert.equal(page.preview().props.receipt.customerName, "Retained customer")
	assert.equal(page.nodes().find(node => node.props.id === "invoice-number").props.value, "000042")
	assert.equal(page.preview().props.receipt.approvedInclusiveSeries, "000001 to 000100")
	await page.flush()
	assert.deepEqual(
		page.calls.slice(before),
		[],
		"a confirmed saved row does not trigger unrelated setup reads"
	)
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
	assert.equal(page.writes.length, 0)
})

test("a successful numbering callback cannot be overwritten by an older missing-series response", async () => {
	const page = await mount()
	await page.create()
	const saved = page.captureNumberingSave()
	const held = deferred()
	page.setSeriesResolver(() => held.promise)
	page.refresh()
	await page.flush()
	page.saveNumbering(salesSeries, saved)
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	held.resolve(reply({ series: null }, 404))
	await page.flush()
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
})

test("transient numbering failures keep the saved number visible and retry only numbering", async () => {
	const page = await mount({ series: salesSeries })
	await page.create()
	page.input("invoice-customer-name", "Retained customer")
	page.setSeriesResolver(async () => reply({ message: "Temporarily unavailable" }, 503))
	page.refresh()
	await page.flush()
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.match(page.text(), /Unable to load invoice numbering/)
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
	await page.submitBlocked()
	const before = page.calls.length
	page.setSeriesResolver(async () => reply({ series: { ...salesSeries, nextNo: 43 } }))
	await page.retryNumbering()
	assert.equal(page.preview().props.receipt.documentNo, "000043")
	assert.equal(page.preview().props.receipt.customerName, "Retained customer")
	assert.ok(page.calls.length > before)
	assert.ok(
		page.calls.slice(before).every(url => url.startsWith("/api/setup/document-series/resolve?"))
	)
	assert.equal(page.writes.length, 0)
})

for (const status of [404, 409]) {
	test(`a definitive numbering response ${status} clears the old saved number and offers setup`, async () => {
		const page = await mount({ series: salesSeries })
		await page.create()
		page.input("invoice-customer-name", "Retained customer")
		page.setSeriesResolver(async () => reply({ message: "Range unavailable" }, status))
		page.refresh()
		await page.flush()
		assert.equal(page.preview().props.receipt.documentNo, "Not assigned")
		assert.equal(page.preview().props.receipt.customerName, "Retained customer")
		assert.ok(page.nodes().some(node => node.type === "InvoiceSeriesSetup"))
		await page.submitBlocked()
	})
}

test("rapid invoice-type changes ignore an older lookup result for a different type", async () => {
	const page = await mount({ seriesByType: separateSeries })
	await page.create()
	const serviceRead = deferred()
	page.setSeriesResolver(documentType =>
		documentType === "service_invoice"
			? serviceRead.promise
			: reply({ series: { ...salesSeries, documentType: "sales_invoice", ptuNo: "SALES-PTU" } })
	)
	await page.select("invoice-document-type", "service_invoice")
	await page.select("invoice-document-type", "sales_invoice")
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	serviceRead.resolve(
		reply({ series: { ...serviceSeries, documentType: "service_invoice", ptuNo: "SERVICE-PTU" } })
	)
	await page.flush()
	assert.equal(page.preview().props.receipt.documentLabel, "Sales Invoice")
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.equal(page.preview().props.receipt.ptuNo, "SALES-PTU")
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
	assert.equal(page.writes.length, 0)
})

for (const wrongScope of [{ companyId: "another-company" }, { documentType: "service_invoice" }]) {
	test(`a saved numbering callback cannot apply a row outside its captured scope: ${JSON.stringify(wrongScope)}`, async () => {
		const page = await mount()
		await page.create()
		page.saveNumbering({ ...salesSeries, ...wrongScope, ptuNo: "UNRELATED-PTU" })
		await page.flush()
		assert.equal(page.preview().props.receipt.documentNo, "Not assigned")
		assert.notEqual(page.preview().props.receipt.ptuNo, "UNRELATED-PTU")
		assert.ok(page.nodes().some(node => node.type === "InvoiceSeriesSetup"))
		assert.equal(page.writes.length, 0)
	})
}

for (const taxType of ["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"]) {
	test(`draft PDF data follows the selected ${taxType} tax treatment even before amounts are entered`, async () => {
		const page = await mount({
			series: salesSeries,
			templateSettings: { sellerVatRegistrationType: "vat" },
			taxes: [
				{
					id: "tax-selected",
					code: "SELECTED",
					name: "Selected treatment",
					taxType,
					rate: taxType === "vatable" ? "0.12" : "0",
				},
			],
		})
		await page.create()
		await page.select("invoice-tax-treatment", "tax-selected")
		assert.equal(page.preview().props.receipt.taxTreatment, taxType)
		assert.equal(page.preview().props.receipt.sellerVatRegistrationType, "vat")
	})
}

test("a reviewed eligible PWD invoice uses the exempt PDF tax label and removes VAT before discount", async () => {
	const page = await prepareBeneficiaryInvoice()
	page.input("invoice-line-0-discount", "0.00")
	page.input("invoice-withholding-tax", "0.00")
	await verifyStatutoryContext(page)
	const receipt = page.preview().props.receipt
	assert.equal(receipt.calculationComplete, true)
	assert.equal(receipt.totalAmountDue, 80)
	assert.equal(receipt.lessVat, 12)
	assert.equal(receipt.discountBase, 20)
	assert.equal(receipt.statutoryDiscountAmount, 20)
	assert.equal(receipt.taxTreatment, "vat_exempt")
	assert.match(
		template.buildReceiptDocumentMarkup(receipt, template.DEFAULT_RECEIPT_TEMPLATE),
		/VAT Exempt Sales/
	)
})

test("turning verified benefits off retains original per-line taxes and ordinary promotional discounts", async () => {
	const page = await prepareBeneficiaryInvoice()
	const before = receiptAmountSnapshot(page.preview().props.receipt)
	await verifyStatutoryContext(page)
	assert.equal(page.draft().lineItems[0].discountAmount, "11.20")
	assert.equal(page.draft().lineItems[0].taxConfigId, "1")
	assert.equal(page.preview().props.receipt.totalAmountDue, 75)
	await setPwdDiscount(page, false)
	assert.equal(page.draft().lineItems[0].discountAmount, "11.20")
	assert.equal(page.draft().lineItems[0].taxConfigId, "1")
	assert.deepEqual(receiptAmountSnapshot(page.preview().props.receipt), before)
	assert.equal(page.writes.length, 0)
})

test("editing an existing draft preserves discount and withholding, then posts that invoice", async () => {
	const invoice = {
		...numberedInvoice,
		customerName: "Verified test buyer",
		lineItems: [{ ...numberedInvoice.lineItems[0], unitPrice: "112.00", taxConfigId: 15 }],
	}
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		customers: [{ id: "1", name: "Verified test buyer", status: "Active" }],
		templateSettings: { sellerVatRegistrationType: "vat" },
		taxes: [{ id: "15", code: "VAT", name: "VAT", taxType: "vatable", rate: "0.12" }],
		onUpdate: async payload => Object.assign(invoice, payload),
		onPost: async () => Object.assign(invoice, { status: "posted", postingStatus: "posted" }),
	})
	await page.edit()
	await page.select("invoice-tax-treatment", "15")
	page.input("invoice-line-0-discount", "11.20")
	let receipt = page.preview().props.receipt
	assert.equal(receipt.totalSalesVatInclusive, 112)
	assert.equal(receipt.lessVat, 12)
	assert.equal(receipt.amountNetOfVat, 100)
	assert.equal(receipt.discountBase, 10)
	assert.equal(receipt.outputVat, 10.8)
	assert.equal(receipt.netAmount, 100.8)
	assert.equal(receipt.totalAmountDue, 100.8)
	page.input("invoice-withholding-tax", "5.00")
	receipt = page.preview().props.receipt
	assert.equal(receipt.withholdingTax, 5)
	assert.equal(receipt.outputVat, 10.8)
	assert.equal(receipt.netAmount, 100.8)
	assert.equal(receipt.totalAmountDue, 95.8)
	await page.submit("Save & Post")
	const update = page.writes.find(write => write.kind === "update")
	assert.ok(update, "the ordinary discount and withholding draft can be saved")
	assert.equal(update.payload.lineItems[0].discountAmount, "11.20")
	assert.equal(update.payload.withholdingTax, "5.00")
	assert.equal(update.payload.additionalVat, "0.00")
	assert.equal(update.payload.scPwdDiscount, "0.00")
	const post = page.writes.find(write => write.kind === "post")
	assert.ok(post, "saving an existing draft posts the same invoice")
	assert.equal(post.payload.id, invoice.id)
	assert.equal(invoice.postingStatus, "posted")
	assert.equal(page.draft().lineItems[0].discountAmount, "11.20")
	assert.equal(page.draft().withholdingTax, "5.00")
	assert.equal(page.preview().props.receipt.totalAmountDue, 95.8)
})

test("verified benefits require an explicit original tax treatment rather than the ordinary preview fallback", async () => {
	const page = await prepareBeneficiaryInvoice({ taxes: [] })
	await verifyStatutoryContext(page)
	assert.match(page.text(), /original tax treatment/)
	assert.equal(page.preview().props.receipt.statutoryDiscountBreakdown.length, 0)
	await page.submit("Create & Post Invoice")
	assert.equal(page.writes.length, 0)
})

for (const sellerVatRegistrationType of ["non_vat", "vat", "unconfigured"]) {
	test(`draft PDF data carries the company's ${sellerVatRegistrationType} registration independently of the selected template`, async () => {
		const page = await mount({
			series: salesSeries,
			templateSettings: { templateType: "vat_invoice", sellerVatRegistrationType },
		})
		await page.create()
		const receipt = page.preview().props.receipt
		assert.equal(receipt.sellerVatRegistrationType, sellerVatRegistrationType)
		const html = template.buildReceiptDocumentMarkup(receipt, template.DEFAULT_RECEIPT_TEMPLATE)
		if (sellerVatRegistrationType === "non_vat") {
			assert.match(
				html,
				/<section class="qb-receipt-form">[\s\S]*NON-VAT REG TIN 123-456-789-00000/
			)
			assert.doesNotMatch(html, /class="qb-receipt-vat-title"|NON-VAT INVOICE/)
		} else if (sellerVatRegistrationType === "vat") {
			assert.match(html, /VAT REG TIN 123-456-789-00000/)
			assert.doesNotMatch(html, /NON-VAT REG TIN/)
		} else {
			assert.match(html, />TIN 123-456-789-00000</)
			assert.doesNotMatch(html, /(?:NON-VAT|VAT) REGISTERED TIN/)
		}
		assert.equal(page.writes.length, 0)
	})
}

test("NON-VAT invoices offer zero-VAT classifications and fixed selling price", async () => {
	const page = await mount({
		series: salesSeries,
		templateSettings: { sellerVatRegistrationType: "non_vat" },
		taxes: [
			{ id: "vat", code: "VAT12", name: "VAT 12%", taxType: "vatable", rate: "0.12" },
			{ id: "zero", code: "ZERO", name: "Zero-Rated", taxType: "zero_rated", rate: "0" },
			{ id: "non-vat", code: "NONVAT", name: "Non-VAT", taxType: "non_vat", rate: "0" },
			{ id: "exempt", code: "VATEX", name: "Exempt", taxType: "vat_exempt", rate: "0" },
			{
				id: "bad-rate",
				code: "WRONG",
				name: "Wrong percentage charge",
				taxType: "non_vat",
				rate: "0.03",
			},
		],
	})
	await page.create()
	const basis = page.nodes().find(node => node.props.id === "invoice-price-basis")
	assert.equal(basis.props.value, "No VAT — selling price")
	assert.equal(basis.props.disabled, true)
	const options = page
		.nodes()
		.filter(node => node.type === "SelectItem")
		.map(node => node.props.value)
	assert.ok(options.includes("non-vat"))
	assert.ok(options.includes("exempt"))
	assert.ok(!options.includes("vat") && !options.includes("zero") && !options.includes("bad-rate"))
	assert.equal(page.draft().taxConfigId, "non-vat")
	assert.equal(page.draft().priceBasis, "exclusive")
	assert.doesNotMatch(page.text(), /Less: VAT|Add: VAT|Total Sales \(VAT Inclusive\)/)
})

test("NON-VAT preview never extracts VAT or adds percentage tax, and rejects a stale VAT selection", () => {
	const line = formModel.createSalesInvoiceEditorLine({
		quantity: "1",
		unitPrice: "1120.00",
		taxConfigId: "non-vat",
		vatInclusive: true,
	})
	const totals = formModel.calculateInvoiceEditorTotals(
		[line],
		{ scPwdDiscount: "0", withholdingTax: "20", additionalVat: "120" },
		[{ id: "non-vat", taxType: "non_vat", rate: "0" }],
		0.12,
		{ taxConfigId: "non-vat", priceBasis: "inclusive", sellerIsNonVat: true }
	)
	assert.equal(totals.isComplete, true)
	assert.equal(totals.vatAmount, "0.00")
	assert.equal(totals.amountNetOfVat, "1120.00")
	assert.equal(totals.additionalVat, "0.00")
	assert.equal(totals.totalAmountDue, "1100.00")
	const stale = formModel.calculateInvoiceEditorTotals(
		[{ ...line, taxConfigId: "stale-vat" }],
		{ scPwdDiscount: "0", withholdingTax: "20", additionalVat: "120" },
		[{ id: "stale-vat", taxType: "vatable", rate: "0.12" }],
		0.12,
		{ taxConfigId: "stale-vat", priceBasis: "inclusive", sellerIsNonVat: true }
	)
	assert.equal(stale.isComplete, false)
	assert.match(stale.errors.join(" "), /NON-VAT seller cannot charge VAT/)
	assert.equal(stale.totalAmountDue, "")
})

test("a mixed NON-VAT draft preserves each saved line classification after a settings refresh", async () => {
	const page = await mount({
		series: salesSeries,
		templateSettings: { sellerVatRegistrationType: "non_vat" },
		taxes: [
			{ id: "1", code: "NONVAT", name: "Non-VAT", taxType: "non_vat", rate: "0" },
			{ id: "2", code: "VATEX", name: "Exempt", taxType: "vat_exempt", rate: "0" },
		],
		invoices: [
			{
				...numberedInvoice,
				lineItems: [
					{
						...numberedInvoice.lineItems[0],
						taxConfigId: 1,
						unitPrice: "1000.00",
						vatInclusive: false,
					},
					{
						...numberedInvoice.lineItems[0],
						id: 2,
						taxConfigId: 2,
						unitPrice: "120.00",
						vatInclusive: false,
					},
				],
			},
		],
	})
	await page.edit()
	assert.equal(page.draft().taxConfigId, "")
	assert.deepEqual(
		Array.from(page.draft().lineItems, line => line.taxConfigId),
		["1", "2"]
	)
	assert.equal(page.preview().props.receipt.taxTreatment, "mixed")
	assert.equal(page.preview().props.receipt.nonVatSales, 1000)
	assert.equal(page.preview().props.receipt.exemptSales, 120)
	page.refresh()
	await page.flush()
	assert.deepEqual(
		Array.from(page.draft().lineItems, line => line.taxConfigId),
		["1", "2"]
	)
	assert.equal(page.preview().props.receipt.taxTreatment, "mixed")
})

const sourceCustomer = {
	id: "42",
	customerNo: "SOURCE-CUSTOMER",
	name: "Verified source customer",
	tin: "",
	address: "",
	status: "Active",
}
const historicalDraft = {
	...numberedInvoice,
	id: 99,
	recordOrigin: "historical",
	originalInvoiceNo: null,
	sourceReference: "Source Ledger.xlsx / Fees 2025!C8:E8",
	evidenceType: "client_ledger_extract",
	historicalFactsConfirmed: false,
	historicalReceivableConfirmed: false,
	sourceCustomerName: sourceCustomer.name,
	sourceCustomerTin: null,
	sourceCustomerAddress: null,
	sellerVatRegistrationType: null,
	customerId: null,
	transactionDate: "2025-03-31",
	salesType: "cash",
	terms: "Cash",
	netAmount: "1250.00",
	amountPaid: "0.00",
	balanceDue: "0.00",
	paymentStatus: "unconfirmed",
	lineItems: [
		{
			...numberedInvoice.lineItems[0],
			unit: "source record",
			description: "Source-backed service fee",
			unitPrice: "1250.00",
			netAmount: "1250.00",
			taxConfigId: null,
			taxType: null,
		},
	],
}
async function historicalPage(options = {}) {
	const page = await mount({
		invoices: [historicalDraft],
		customers: [sourceCustomer],
		templateSettings: { sellerVatRegistrationType: "vat" },
		onUpdate: async payload => ({
			...payload,
			status: "draft",
			paymentStatus: "unconfirmed",
		}),
		...options,
	})
	await page.edit()
	return page
}
function fillHistoricalSource(page) {
	page.input("invoice-source-provenance", "Source Ledger.xlsx / Fees 2025!C8:E8")
	page.input("invoice-date", "2025-03-31")
	page.input("invoice-customer-name", sourceCustomer.name)
	page.input("invoice-line-0-articles", "Source-backed service fee")
	page.input("invoice-line-0-source-amount", "1250.00")
}

test("reopening historical drafts preserves source facts and blank unknown identity without requiring current numbering", async () => {
	const page = await historicalPage({ seriesStatus: 404, templateQueryState: { isError: true } })
	assert.equal(page.draft().recordOrigin, "historical")
	for (const key of [
		"invoiceNo",
		"customerId",
		"customerTin",
		"customerAddress",
		"branchId",
		"terminalId",
	])
		assert.equal(page.draft()[key], "", `${key} must not copy a current default`)
	assert.equal(page.draft().customerName, historicalDraft.sourceCustomerName)
	assert.equal(page.draft().transactionDate, historicalDraft.transactionDate)
	assert.equal(page.draft().sourceReference, historicalDraft.sourceReference)
	assert.equal(page.draft().lineItems[0].description, historicalDraft.lineItems[0].description)
	assert.equal(page.preview(), undefined, "history must not render a newly issued invoice")
	assert.ok(page.nodes().some(node => node.props["data-testid"] === "historical-source-summary"))
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
	assert.match(page.text(), /Client ledger extract, not an original invoice image/)
	assert.match(page.text(), /filing treatment remains unconfirmed/)
	const callsBefore = page.calls.filter(url => url.startsWith("/api/setup/document-series/")).length
	page.refresh()
	await page.flush()
	assert.equal(
		page.calls.filter(url => url.startsWith("/api/setup/document-series/")).length,
		callsBefore
	)
})

test("historical ledger save carries exact source date, Non-VAT snapshot and provenance without invented invoice or collection", async () => {
	const page = await historicalPage({ templateQueryState: { isError: true } })
	assert.doesNotMatch(page.text(), /Quanby own billing/)
	fillHistoricalSource(page)
	await page.select("invoice-historical-vat-registration", "non_vat")
	await page.submit()
	assert.equal(page.writes.length, 1)
	const saved = page.writes[0]
	assert.equal(saved.kind, "update")
	assert.deepEqual(JSON.parse(JSON.stringify(saved.payload)), {
		id: historicalDraft.id,
		recordOrigin: "historical",
		sourceReference: "Source Ledger.xlsx / Fees 2025!C8:E8",
		evidenceType: "client_ledger_extract",
		historicalSellerVatRegistrationType: "non_vat",
		historicalFactsConfirmed: false,
		historicalReceivableConfirmed: false,
		sourceCustomerName: "Verified source customer",
		companyId: "test-company",
		transactionDate: "2025-03-31",
		documentType: "sales_invoice",
		salesType: "cash",
		terms: "Cash",
		beneficiaryIdType: null,
		beneficiaryIdNo: null,
		scPwdDiscount: "0.00",
		withholdingTax: "0.00",
		additionalVat: "0.00",
		sendToBuyerOnPost: false,
		notes:
			"Historical evidence: client_ledger_extract; source: Source Ledger.xlsx / Fees 2025!C8:E8\nSold to: Verified source customer",
		lineItems: [
			{
				unit: "source record",
				description: "Source-backed service fee",
				quantity: "1",
				unitPrice: "1250.00",
				discountAmount: "0.00",
				historicalTaxType: "non_vat",
				recordedVatAmount: "0.00",
				vatInclusive: false,
			},
		],
	})
	assert.equal(saved.payload.originalInvoiceNo, undefined)
	assert.equal(saved.payload.customerId, undefined)
	assert.equal(saved.payload.sourceCustomerTin, undefined)
	assert.equal(saved.payload.sourceCustomerAddress, undefined)
	assert.equal(saved.payload.lineItems[0].taxConfigId, undefined)
	assert.doesNotMatch(saved.payload.notes, /TIN:|Business address:/)
})

test("ledger extracts capture one aggregate source amount without claiming physical quantity or original itemization", async () => {
	const page = await historicalPage()
	fillHistoricalSource(page)
	await page.select("invoice-historical-vat-registration", "non_vat")
	page.input("invoice-number", "OR/INV-000042")
	assert.match(page.text(), /One aggregate ledger record/)
	assert.match(page.text(), /Original invoice itemization is unconfirmed/)
	assert.match(page.text(), /Source Document Reference/)
	assert.ok(
		page
			.nodes()
			.some(node => node.props.id === "invoice-document-type" && node.props.value === "Unconfirmed")
	)
	for (const id of [
		"invoice-line-0-quantity",
		"invoice-line-0-unit",
		"invoice-line-0-unit-price",
		"invoice-discount-enabled",
	])
		assert.equal(
			page.nodes().some(node => node.props.id === id),
			false,
			`${id} cannot imply original facts`
		)
	assert.equal(
		page.nodes().some(node => node.type === "Button" && text(node) === "Add line item"),
		false
	)
	await page.submit()
	assert.equal(page.writes.length, 1)
	const { lineItems } = page.writes[0].payload
	assert.equal(lineItems.length, 1)
	assert.equal(lineItems[0].unit, "source record")
	assert.equal(lineItems[0].quantity, "1")
	assert.equal(lineItems[0].unitPrice, "1250.00")
	assert.equal(lineItems[0].description, "Source-backed service fee")
	assert.equal(page.writes[0].payload.originalInvoiceNo, "OR/INV-000042")
})

test("switching original itemization to ledger evidence preserves its total as an aggregate source amount", async () => {
	const page = await historicalPage()
	fillHistoricalSource(page)
	await page.select("invoice-evidence-type", "original_invoice")
	await page.select("invoice-historical-vat-registration", "vat")
	await page.select("invoice-tax-treatment", "vatable")
	await page.select("invoice-price-basis", "exclusive")
	page.input("invoice-line-0-quantity", "2")
	page.input("invoice-line-0-unit-price", "100.00")
	page.input("invoice-line-0-recorded-vat", "10.00")
	await page.select("invoice-evidence-type", "client_ledger_extract")
	assert.equal(page.draft().lineItems[0].quantity, "1")
	assert.equal(page.draft().lineItems[0].unit, "source record")
	assert.equal(page.draft().lineItems[0].unitPrice, "210.00")
	assert.equal(page.draft().priceBasis, "inclusive")
	await page.submit()
	assert.equal(page.writes[0].payload.lineItems[0].unitPrice, "210.00")
	assert.equal(page.writes[0].payload.lineItems[0].recordedVatAmount, "10.00")
	assert.equal(page.writes[0].payload.lineItems[0].vatInclusive, true)
})

test("ledger source amounts remain face amounts when correcting a Non-VAT snapshot to recorded VAT", async () => {
	const page = await historicalPage()
	fillHistoricalSource(page)
	await page.select("invoice-historical-vat-registration", "non_vat")
	await page.select("invoice-historical-vat-registration", "vat")
	await page.select("invoice-tax-treatment", "vatable")
	page.input("invoice-line-0-recorded-vat", "50.00")
	const review = page
		.nodes()
		.find(node => node.props["data-testid"] === "historical-source-summary")
	assert.match(text(review), /1,250\.00/)
	assert.doesNotMatch(text(review), /1,300\.00/)
	await page.submit()
	assert.equal(page.writes[0].payload.lineItems[0].unitPrice, "1250.00")
	assert.equal(page.writes[0].payload.lineItems[0].recordedVatAmount, "50.00")
	assert.equal(page.writes[0].payload.lineItems[0].vatInclusive, true)
})

test("historical original-invoice mode preserves letters, prefixes and leading zeros exactly", async () => {
	const page = await historicalPage()
	fillHistoricalSource(page)
	await page.select("invoice-historical-vat-registration", "non_vat")
	await page.select("invoice-evidence-type", "original_invoice")
	assert.ok(page.nodes().some(node => node.props.id === "invoice-line-0-quantity"))
	assert.ok(page.nodes().some(node => node.props.id === "invoice-line-0-unit-price"))
	assert.ok(page.nodes().some(node => node.props.id === "invoice-line-0-unit"))
	assert.equal(
		page.nodes().some(node => node.props.id === "invoice-line-0-source-amount"),
		false
	)
	page.input("invoice-number", "SI-OLD-000042-A")
	await page.submit()
	assert.equal(page.writes[0].payload.originalInvoiceNo, "SI-OLD-000042-A")
	assert.equal(page.writes[0].payload.historicalFactsConfirmed, false)
})

test("historical validation rejects missing source, original date and required original number before any record write", async () => {
	const page = await historicalPage()
	page.input("invoice-source-provenance", "")
	page.input("invoice-date", "")
	await page.submit()
	assert.match(page.text(), /Enter the source workbook/)
	assert.equal(page.writes.length, 0)
	page.input("invoice-source-provenance", "Source Ledger.xlsx / Fees!C8")
	await page.submit()
	assert.match(page.text(), /Source record date is required/)
	assert.equal(page.writes.length, 0)
	fillHistoricalSource(page)
	await page.select("invoice-evidence-type", "original_invoice")
	await page.submit()
	assert.match(page.text(), /official number printed on the original invoice/)
	assert.equal(page.writes.length, 0)
})

test("historical VAT uses the exact recorded amount rather than a current tax rate", async () => {
	const page = await historicalPage({
		templateSettings: { sellerVatRegistrationType: "non_vat" },
		taxes: [{ id: "15", code: "VAT", name: "Current VAT", taxType: "vatable", rate: "0.12" }],
	})
	fillHistoricalSource(page)
	await page.select("invoice-evidence-type", "original_invoice")
	page.input("invoice-number", "VAT-SOURCE-1")
	await page.select("invoice-historical-vat-registration", "vat")
	await page.select("invoice-tax-treatment", "vatable")
	await page.select("invoice-price-basis", "exclusive")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100.00")
	page.input("invoice-line-0-recorded-vat", "10.00")
	await page.submit()
	assert.equal(page.writes[0].payload.lineItems[0].recordedVatAmount, "10.00")
	assert.equal(page.writes[0].payload.lineItems[0].historicalTaxType, "vatable")
	assert.equal(page.writes[0].payload.historicalSellerVatRegistrationType, "vat")
	const totals = formModel.calculateInvoiceEditorTotals(
		[
			formModel.createSalesInvoiceEditorLine({
				id: "source",
				quantity: "1",
				unitPrice: "100",
				taxConfigId: "vatable",
				vatInclusive: false,
			}),
		],
		{ scPwdDiscount: "0", withholdingTax: "0", additionalVat: "0" },
		[{ id: "vatable", taxType: "vatable", rate: "0.12" }],
		0.12,
		{
			historicalRecord: true,
			recordedVatAmounts: { source: "10" },
			taxConfigId: "vatable",
			priceBasis: "exclusive",
		}
	)
	assert.equal(totals.vatAmount, "10.00")
	assert.equal(totals.totalAmountDue, "110.00")
})

test("saved historical drafts reopen their original reference and source registration independently of today's company", async () => {
	const invoice = {
		...numberedInvoice,
		recordOrigin: "historical",
		originalInvoiceNo: "SOURCE-000009-X",
		sourceReference: "Original Ledger.xlsx / Apr!D5",
		evidenceType: "client_ledger_extract",
		historicalFactsConfirmed: false,
		sourceCustomerName: "Verified source customer",
		sourceCustomerTin: null,
		sourceCustomerAddress: null,
		sellerVatRegistrationType: "non_vat",
		paymentStatus: "unconfirmed",
		lineItems: [
			{
				...numberedInvoice.lineItems[0],
				taxConfigId: null,
				taxType: "non_vat",
				vatInclusive: false,
			},
		],
	}
	const page = await mount({
		invoices: [invoice],
		customers: [
			{
				...sourceCustomer,
				id: "1",
				name: "Current directory name",
				tin: "CURRENT-ONLY",
				address: "Current directory address",
			},
		],
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	const post = page.nodes().find(node => node.type === "Button" && text(node).trim() === "Post")
	assert.ok(post)
	assert.equal(post.props.disabled, true)
	assert.match(page.text(), /SOURCE-000009-X/)
	assert.match(page.text(), /Historical · Unconfirmed/)
	await page.edit()
	assert.equal(page.draft().recordOrigin, "historical")
	assert.equal(page.draft().invoiceNo, "SOURCE-000009-X")
	assert.equal(page.draft().sourceReference, invoice.sourceReference)
	assert.equal(page.draft().historicalSellerVatRegistrationType, "non_vat")
	assert.equal(page.draft().lineItems[0].taxConfigId, "non_vat")
	assert.equal(page.draft().customerName, "Verified source customer")
	assert.equal(page.draft().customerTin, "")
	assert.equal(page.draft().customerAddress, "")
	assert.equal(page.preview(), undefined)
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceSeriesSetup"),
		false
	)
})

test("unconfirmed historical face amounts stay out of register balances and report totals are server-owned", async () => {
	const historical = {
		...numberedInvoice,
		recordOrigin: "historical",
		originalInvoiceNo: null,
		sourceReference: "Fee source.xlsx / Mar!C8",
		evidenceType: "client_ledger_extract",
		historicalFactsConfirmed: false,
		paymentStatus: "unconfirmed",
		netAmount: "900.00",
		balanceDue: "900.00",
	}
	const page = await mount({
		invoices: [
			historical,
			{ ...numberedInvoice, id: 129, netAmount: "50.00", balanceDue: "20.00" },
		],
	})
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceReportPanel"),
		false
	)
	assert.equal(
		page.nodes().some(node => node.type === "FinanceSummaryStrip"),
		false
	)
	const balanceCells = page
		.nodes()
		.filter(node => node.type === "TableCell" && node.props["data-label"] === "Balance")
	assert.equal(text(balanceCells[0]), "Unconfirmed")
	assert.match(page.text(), /Source amount/)
	assert.match(page.text(), /Source record date/)
	const typeCells = page
		.nodes()
		.filter(node => node.type === "TableCell" && node.props["data-label"] === "Type")
	assert.equal(text(typeCells[0]), "Original document type unconfirmed")
})

test("historical draft reopening preserves different line classifications without a global overwrite", async () => {
	const invoice = {
		...numberedInvoice,
		recordOrigin: "historical",
		originalInvoiceNo: null,
		sourceReference: "Source.xlsx / Apr!A2:C2",
		evidenceType: "client_ledger_extract",
		historicalFactsConfirmed: false,
		sellerVatRegistrationType: "non_vat",
		paymentStatus: "unconfirmed",
		lineItems: [
			{
				...numberedInvoice.lineItems[0],
				taxConfigId: null,
				taxType: "non_vat",
				vatInclusive: false,
			},
			{
				...numberedInvoice.lineItems[0],
				id: 2,
				taxConfigId: null,
				taxType: "vat_exempt",
				vatInclusive: false,
			},
		],
	}
	const page = await mount({ invoices: [invoice] })
	await page.edit()
	assert.equal(page.draft().taxConfigId, "")
	assert.deepEqual(
		page.draft().lineItems.map(line => line.taxConfigId),
		["non_vat", "vat_exempt"]
	)
})

const directoryCustomerA = {
	id: "41",
	customerNo: "CUST-A",
	name: "Same Registered Name",
	tin: "123-456-789-000",
	address: "First registered address",
	status: "Active",
	arStatus: "Good Standing",
}
const directoryCustomerB = {
	id: "42",
	customerNo: "CUST-B",
	name: "Same Registered Name",
	tin: "987-654-321-000",
	address: "Second registered address",
	status: "Active",
	arStatus: "Good Standing",
}
const customerDraft = {
	customerId: "41",
	customerName: directoryCustomerA.name,
	customerTin: directoryCustomerA.tin,
	customerAddress: directoryCustomerA.address,
	notes: "Keep invoice data",
}

test("choosing a directory customer copies exact identity, including blank details, without mutating the previous draft", () => {
	const selected = formModel.selectInvoiceCustomer(customerDraft, {
		...directoryCustomerB,
		tin: "",
		address: null,
	})
	assert.equal(selected.customerId, "42")
	assert.equal(selected.customerName, directoryCustomerB.name)
	assert.equal(selected.customerTin, "")
	assert.equal(selected.customerAddress, "")
	assert.equal(selected.notes, "Keep invoice data")
	assert.equal(customerDraft.customerTin, directoryCustomerA.tin)
})

test("changing a bound customer name detaches its ID and stale TIN/address but preserves manual unbound values", () => {
	const edited = formModel.editInvoiceCustomerName(customerDraft, "A different buyer", [
		directoryCustomerA,
	])
	assert.equal(edited.customerId, "")
	assert.equal(edited.customerTin, "")
	assert.equal(edited.customerAddress, "")
	assert.equal(edited.notes, customerDraft.notes)
	const manual = {
		...edited,
		customerTin: "Entered source TIN",
		customerAddress: "Entered source address",
	}
	const typed = formModel.editInvoiceCustomerName(manual, "A different buyer Ltd", [
		directoryCustomerA,
	])
	assert.equal(typed.customerTin, manual.customerTin)
	assert.equal(typed.customerAddress, manual.customerAddress)
	const same = formModel.editInvoiceCustomerName(customerDraft, "  SAME REGISTERED NAME  ", [
		directoryCustomerA,
	])
	assert.equal(same.customerId, customerDraft.customerId)
	assert.equal(same.customerTin, customerDraft.customerTin)
	assert.equal(same.customerAddress, customerDraft.customerAddress)
})

test("renaming a customer whose old directory record is unavailable still clears its stale linked identity", () => {
	const edited = formModel.editInvoiceCustomerName(customerDraft, "New manual source buyer", [])
	assert.equal(edited.customerId, "")
	assert.equal(edited.customerTin, "")
	assert.equal(edited.customerAddress, "")
})

test("submission honors an explicitly selected later ID before an earlier customer with the same name", () => {
	const current = formModel.selectInvoiceCustomer(customerDraft, directoryCustomerB)
	const result = formModel.findInvoiceCustomerForSubmit(current, [
		directoryCustomerA,
		directoryCustomerB,
	])
	assert.equal(result.customer.id, "42")
	assert.equal(result.ambiguous, false)
	const identicalDetails = {
		...directoryCustomerB,
		tin: directoryCustomerA.tin,
		address: directoryCustomerA.address,
	}
	const explicit = formModel.findInvoiceCustomerForSubmit(
		formModel.selectInvoiceCustomer(customerDraft, identicalDetails),
		[directoryCustomerA, identicalDetails]
	)
	assert.equal(explicit.customer.id, "42")
})

test("submission can reuse a unique exact customer number or disambiguate a duplicate name by compatible metadata", () => {
	const byNumber = formModel.findInvoiceCustomerForSubmit(
		{
			...customerDraft,
			customerId: "",
			customerName: " cust-b ",
			customerTin: "987654321000",
			customerAddress: "SECOND REGISTERED ADDRESS",
		},
		[directoryCustomerA, directoryCustomerB]
	)
	assert.equal(byNumber.customer.id, "42")
	const byMetadata = formModel.findInvoiceCustomerForSubmit(
		{ ...customerDraft, customerId: "", customerTin: directoryCustomerB.tin, customerAddress: "" },
		[directoryCustomerA, directoryCustomerB]
	)
	assert.equal(byMetadata.customer.id, "42")
	assert.equal(byMetadata.ambiguous, false)
})

test("duplicate names and existing names with conflicting metadata require explicit correction instead of creating another customer", () => {
	for (const [current, customers] of [
		[
			{ ...customerDraft, customerId: "", customerTin: "", customerAddress: "" },
			[directoryCustomerA, directoryCustomerB],
		],
		[{ ...customerDraft, customerTin: "Different TIN" }, [directoryCustomerA]],
		[{ ...customerDraft, customerAddress: "Different address" }, [directoryCustomerA]],
	]) {
		const result = formModel.findInvoiceCustomerForSubmit(current, customers)
		assert.equal(result.customer, undefined)
		assert.equal(result.ambiguous, true)
	}
})

test("inactive, draft and blocked exact-name records cannot be bypassed by creating an active duplicate", () => {
	for (const customer of [
		{ ...directoryCustomerA, status: "Archived" },
		{ ...directoryCustomerA, status: "Draft" },
		{ ...directoryCustomerA, status: "For Review" },
		{ ...directoryCustomerA, arStatus: "Blocked" },
	]) {
		const result = formModel.findInvoiceCustomerForSubmit(customerDraft, [customer])
		assert.equal(result.customer, undefined)
		assert.equal(result.ambiguous, true)
	}
	const manual = formModel.findInvoiceCustomerForSubmit(
		{ ...customerDraft, customerId: "", customerName: "Distinct new buyer" },
		[directoryCustomerA]
	)
	assert.equal(manual.customer, undefined)
	assert.equal(manual.ambiguous, false)
})

test("the invoice picker starts without an invented customer, selects exact directory details and clears stale metadata when typing a new buyer", async () => {
	const emptyCustomer = {
		...directoryCustomerB,
		name: "Buyer without TIN or address",
		tin: "",
		address: "",
	}
	const blocked = { ...directoryCustomerA, id: "43", name: "Blocked buyer", arStatus: "Blocked" }
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA, emptyCustomer, blocked],
	})
	await page.create()
	assert.equal(page.draft().customerId, "")
	assert.equal(page.draft().customerName, "")
	const choose = async id => {
		const option = page
			.nodes()
			.find(node => node.type === "CommandItem" && node.props.value?.startsWith(`${id} `))
		assert.ok(option)
		option.props.onSelect()
		page.render()
		await page.flush()
	}
	assert.ok(
		!page.nodes().some(node => node.type === "CommandItem" && node.props.value?.startsWith("43 "))
	)
	await choose("41")
	assert.equal(page.draft().customerTin, directoryCustomerA.tin)
	assert.equal(page.draft().customerAddress, directoryCustomerA.address)
	await choose("42")
	assert.equal(page.draft().customerTin, "")
	assert.equal(page.draft().customerAddress, "")
	await choose("41")
	page.input("invoice-customer-name", "Manual new buyer")
	assert.equal(page.draft().customerId, "")
	assert.equal(page.draft().customerTin, "")
	assert.equal(page.draft().customerAddress, "")
	page.input("invoice-customer-tin", "Entered TIN")
	page.input("invoice-customer-address", "Entered address")
	page.input("invoice-customer-name", "Manual new buyer Ltd")
	assert.equal(page.draft().customerTin, "Entered TIN")
	assert.equal(page.draft().customerAddress, "Entered address")
	assert.equal(page.writes.length, 0)
})

test("ambiguous typed directory names cannot create customers or invoices before the user chooses a matching record", async () => {
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA, directoryCustomerB],
	})
	await page.create()
	page.input("invoice-customer-name", directoryCustomerA.name)
	await page.submit("Create & Post Invoice")
	assert.match(page.text(), /Choose a matching active customer/)
	assert.equal(page.writes.length, 0)
})

test("an archived exact-name customer remains visible to duplicate checks while hidden from selectable customers", async () => {
	const archived = { ...directoryCustomerA, status: "Archived" }
	const page = await mount({ series: salesSeries, customers: [archived] })
	await page.create()
	assert.ok(
		!page.nodes().some(node => node.type === "CommandItem" && node.props.value?.startsWith("41 "))
	)
	page.input("invoice-customer-name", archived.name)
	await page.submit("Create & Post Invoice")
	assert.match(page.text(), /Choose a matching active customer/)
	assert.equal(page.writes.length, 0)
})

test("a distinct manually typed buyer remains saveable through the existing customer endpoint and canonical invoice customer ID", async () => {
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA],
		onCustomerCreate: async body => ({ id: "105", ...body }),
		onCreate: async payload => ({ id: 99, ...payload, status: "paid", postingStatus: "posted" }),
	})
	await page.create()
	page.input("invoice-customer-name", "New typed buyer")
	page.input("invoice-customer-tin", "12345678900000")
	page.input("invoice-customer-address", "Entered business address")
	page.input("invoice-line-0-articles", "User entered service")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.submit("Create & Post Invoice")
	const customerWrite = page.writes.find(write => write.url === "/api/v1/customers")
	assert.ok(customerWrite)
	const body = JSON.parse(customerWrite.options.body)
	assert.equal(body.name, "New typed buyer")
	assert.equal(body.tin, "12345678900000")
	assert.equal(body.address, "Entered business address")
	assert.equal(body.email, "")
	assert.equal(body.phone, "")
	const invoiceWrite = page.writes.find(write => write.kind === "create")
	assert.ok(invoiceWrite)
	assert.equal(invoiceWrite.payload.customerId, 105)
})

test("a cash sale saves with no buyer details, while a charge sale or a TIN without a name is stopped", async () => {
	const page = await mount({
		series: salesSeries,
		onCreate: async payload => ({ id: 99, ...payload, status: "paid", postingStatus: "posted" }),
	})
	await page.create()
	page.input("invoice-line-0-articles", "Counter sale")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.select("invoice-sales-type", "credit")
	await page.submit("Create & Post Invoice")
	assert.match(page.text(), /Choose or enter a customer for a charge sale\./)
	await page.select("invoice-sales-type", "cash")
	assert.match(page.text(), /Registered Name \(optional\)/)
	page.input("invoice-customer-tin", "123-456-789-000")
	await page.submit("Create & Post Invoice")
	assert.match(page.text(), /Enter the registered name for this TIN or address/)
	assert.equal(page.writes.length, 0)
	page.input("invoice-customer-tin", "")
	await page.submit("Create & Post Invoice")
	assert.equal(page.writes.filter(write => write.url === "/api/v1/customers").length, 0)
	const created = page.writes.find(write => write.kind === "create")
	assert.ok(created)
	assert.equal(created.payload.customerId, undefined)
	assert.doesNotMatch(created.payload.notes ?? "", /Sold to/)
})

test("a buyer typed by name only is saved without asking for a TIN or address", async () => {
	const page = await mount({
		series: salesSeries,
		onCustomerCreate: async body => ({ id: "106", ...body }),
		onCreate: async payload => ({ id: 99, ...payload, status: "paid", postingStatus: "posted" }),
	})
	await page.create()
	page.input("invoice-customer-name", "Name only buyer")
	page.input("invoice-line-0-articles", "Counter sale")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.submit("Create & Post Invoice")
	const customer = page.writes.find(write => write.url === "/api/v1/customers")
	assert.ok(customer)
	const body = JSON.parse(customer.options.body)
	// The server asks every other customer type for a TIN and an address.
	assert.equal(body.type, "Walk-in")
	assert.equal(body.tin, "")
	assert.equal(page.writes.find(write => write.kind === "create").payload.customerId, 106)
})

test("a cash sale with withholding explains automatic settlement and submits the withheld amount", async () => {
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA],
		onCreate: async payload => ({
			...numberedInvoice,
			...payload,
			status: "paid",
			postingStatus: "posted",
			balanceDue: "0.00",
		}),
	})
	await page.create()
	await page.select("invoice-sales-type", "cash")
	page.input("invoice-customer-name", directoryCustomerA.name)
	page.input("invoice-line-0-articles", "Withheld service")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "112")
	page.input("invoice-withholding-tax", "2.00")
	assert.match(
		page.text(),
		/Cash Sales CWT is applied when the invoice is posted\. The cash receipt is the amount due after CWT\./
	)
	await page.select("invoice-sales-type", "credit")
	assert.match(page.text(), /Charge Sales CWT is settled when payment is recorded\./)
	await page.select("invoice-sales-type", "cash")
	await page.submit("Create & Post Invoice")
	const created = page.writes.find(write => write.kind === "create")
	assert.ok(created)
	assert.equal(created.payload.salesType, "cash")
	assert.equal(created.payload.withholdingTax, "2.00")
	assert.equal(page.writes.filter(write => write.kind === "post").length, 0)
})

for (const salesType of ["cash", "credit"]) {
	test(`new ${salesType} invoices use the automatic posting result without a second Post request`, async () => {
		const page = await mount({
			series: salesSeries,
			customers: [directoryCustomerA],
			onCreate: async payload => ({
				...numberedInvoice,
				...payload,
				status: salesType === "cash" ? "paid" : "posted",
				postingStatus: "posted",
			}),
		})
		await page.create()
		await page.select("invoice-sales-type", salesType)
		page.input("invoice-customer-name", directoryCustomerA.name)
		page.input("invoice-line-0-articles", "User entered service")
		page.input("invoice-line-0-quantity", "1")
		page.input("invoice-line-0-unit-price", "100")
		assert.match(page.text(), /New invoices post automatically/)
		await page.submit("Create & Post Invoice")
		assert.equal(page.writes.filter(write => write.kind === "create").length, 1)
		assert.equal(page.writes.find(write => write.kind === "create").payload.salesType, salesType)
		assert.equal(page.writes.filter(write => write.kind === "post").length, 0)
		assert.equal(page.editorOpen(), false)
	})
}

test("offline saving confirms the local draft outside the closed editor", async () => {
	const reference = "OFF-20261128-153045123-E4F156D2657C4B0180A9B49A8D0A1320"
	const page = await mount({
		online: false,
		series: salesSeries,
		customers: [directoryCustomerA],
		onCreate: async payload => ({
			...numberedInvoice,
			...payload,
			id: "tmp_e4f156d2-657c-4b01-80a9-b49a8d0a1320",
			invoiceNo: reference,
			offlineReference: reference,
			pendingSync: true,
			status: "draft",
			postingStatus: "not_posted",
		}),
	})
	await page.create()
	page.input("invoice-customer-name", directoryCustomerA.name)
	page.input("invoice-line-0-articles", "Offline service")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.submit("Save on this device")
	const confirmation = page
		.nodes()
		.find(node => node.props.role === "status" && text(node).includes(reference))
	assert.ok(confirmation)
	assert.match(text(confirmation), /Review and post after synchronization/)
	assert.ok(
		!page.nodes().some(node => node.type === "Dialog" && nodes(node).includes(confirmation)),
		"the confirmation remains visible after the form closes"
	)
	assert.doesNotMatch(page.text(), /Provisional No\.|final number follows/)
	assert.equal(page.writes.filter(write => write.kind === "post").length, 0)
	assert.equal(page.editorOpen(), false)
})

test("an existing draft can post even when new invoice setup or numbering is unavailable", async () => {
	const page = await mount({
		invoices: [{ ...numberedInvoice }],
		seriesStatus: 503,
		templateQueryState: { isError: true },
		onPost: async payload => ({
			...numberedInvoice,
			id: payload.id,
			status: "posted",
			postingStatus: "posted",
		}),
	})
	await page.post()
	assert.equal(page.writes.length, 1)
	assert.equal(page.writes[0].kind, "post")
	assert.equal(page.writes[0].payload.id, numberedInvoice.id)
	assert.doesNotMatch(page.text(), /The invoice was not posted/)
})

test("a legacy server's saved draft retries the same invoice and preserves input after posting fails", async () => {
	const saved = {
		...numberedInvoice,
		invoiceNo: "000042",
		primaryDocumentNo: "000042",
		postingStatus: "not_posted",
		postingError: "Temporary posting failure.",
	}
	let postAttempts = 0
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA],
		onCreate: async () => saved,
		onUpdate: async payload => ({ ...saved, ...payload }),
		onPost: async () => {
			postAttempts++
			if (postAttempts === 1) throw new Error("Posting service is temporarily unavailable.")
			return { ...saved, status: "posted", postingStatus: "posted" }
		},
	})
	await page.create()
	page.input("invoice-customer-name", directoryCustomerA.name)
	page.input("invoice-line-0-articles", "Preserve this description")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.submit("Create & Post Invoice")
	assert.equal(page.editorOpen(), true)
	assert.match(page.text(), /saved as a draft.*Temporary posting failure.*Save & Post/)
	assert.equal(page.draft().invoiceNo, "000042")
	assert.equal(page.draft().lineItems[0].description, "Preserve this description")
	await page.submit("Save & Post")
	assert.equal(page.editorOpen(), true)
	assert.match(page.text(), /Posting service is temporarily unavailable/)
	assert.equal(page.draft().lineItems[0].description, "Preserve this description")
	await page.submit("Save & Post")
	assert.equal(page.editorOpen(), false)
	assert.equal(page.writes.filter(write => write.kind === "create").length, 1)
	assert.equal(page.writes.filter(write => write.kind === "update").length, 2)
	assert.ok(
		page.writes
			.filter(write => write.kind === "update" || write.kind === "post")
			.every(write => write.payload.id === saved.id)
	)
})

test("Post reports a server response that remains unposted instead of treating it as success", async () => {
	const page = await mount({
		invoices: [{ ...numberedInvoice }],
		onPost: async () => ({ ...numberedInvoice, postingStatus: "not_posted" }),
	})
	await page.post()
	assert.match(page.text(), /The invoice was not posted. Try Post again/)
	assert.equal(page.writes.filter(write => write.kind === "post").length, 1)
})

const mixedVatTaxes = [
	{ id: "1", code: "VAT12", name: "VAT 12%", taxType: "vatable", rate: "0.12" },
	{ id: "2", code: "EXEMPT", name: "VAT exempt", taxType: "vat_exempt", rate: "0" },
	{ id: "3", code: "ZERO", name: "Zero-rated", taxType: "zero_rated", rate: "0" },
]

for (const [id, taxType, label, bucket] of [
	["2", "vat_exempt", "VAT Exempt Sales (exempt)", "vatExemptSales"],
	["3", "zero_rated", "Zero-Rated Sale (0% VAT)", "vatZeroRatedSales"],
]) {
	test(`a whole-invoice ${taxType} choice keeps the VAT seller identity and exact separate-invoice label`, async () => {
		const page = await mount({
			series: salesSeries,
			taxes: mixedVatTaxes,
			templateSettings: { sellerVatRegistrationType: "vat" },
		})
		await page.create()
		const add = page.nodes().find(node => node.type === "Button" && text(node) === "Add line item")
		add.props.onClick()
		page.render()
		await page.flush()
		await page.select("invoice-tax-treatment", id)
		page.input("invoice-line-0-quantity", "1")
		page.input("invoice-line-0-unit-price", "100.00")
		page.input("invoice-line-1-quantity", "1")
		page.input("invoice-line-1-unit-price", "50.00")
		const option = page.nodes().find(node => node.type === "SelectItem" && node.props.value === id)
		assert.equal(text(option), label)
		assert.deepEqual(
			Array.from(page.draft().lineItems, line => line.taxConfigId),
			[id, id]
		)
		const receipt = page.preview().props.receipt
		assert.equal(receipt.sellerVatRegistrationType, "vat")
		assert.equal(receipt.taxTreatment, taxType)
		assert.equal(receipt.outputVat, 0)
		assert.equal(receipt.vatableSales, 0)
		assert.equal(receipt[bucket], 150)
		assert.equal(receipt.netAmount, 150)
		assert.equal(page.writes.length, 0)
	})
}

function mixedVatInvoice(overrides = {}) {
	return {
		...numberedInvoice,
		recordOrigin: "system_issued",
		sellerVatRegistrationType: "vat",
		grossAmount: "192.00",
		discountAmount: "0.00",
		vatableAmount: "100.00",
		outputVatAmount: "12.00",
		vatExemptAmount: "50.00",
		zeroRatedAmount: "30.00",
		netAmount: "192.00",
		totalAmountDue: "192.00",
		balanceDue: "192.00",
		amountPaid: "0.00",
		payments: [],
		lineItems: [
			{ id: 1, taxConfigId: 1, taxType: "vatable", unitPrice: "112.00", vatAmount: "12.00" },
			{ id: 2, taxConfigId: 2, taxType: "vat_exempt", unitPrice: "50.00", vatAmount: "0.00" },
			{ id: 3, taxConfigId: 3, taxType: "zero_rated", unitPrice: "30.00", vatAmount: "0.00" },
		].map(line => ({
			...numberedInvoice.lineItems[0],
			...line,
			description: `${line.taxType} test line`,
			netAmount: line.unitPrice,
		})),
		...overrides,
	}
}

for (const priceBasis of ["inclusive", "exclusive"]) {
	test(`a new ${priceBasis} invoice can mix VATable, exempt and zero-rated lines and post exact withholding`, async () => {
		const page = await mount({
			series: salesSeries,
			taxes: mixedVatTaxes,
			customers: [directoryCustomerA],
			templateSettings: { sellerVatRegistrationType: "vat" },
			onCreate: async payload => ({ ...mixedVatInvoice(), ...payload, postingStatus: "posted" }),
		})
		await page.create()
		await page.select("invoice-price-basis", priceBasis)
		await page.select("invoice-tax-treatment", "1")
		await page.select("invoice-tax-treatment", "__per_line__")
		assert.equal(page.draft().lineItems[0].taxConfigId, "1")
		page.input("invoice-customer-name", directoryCustomerA.name)
		const prices = [priceBasis === "inclusive" ? "112.00" : "100.00", "50.00", "30.00"]
		for (let index = 0; index < 3; index++) {
			if (index > 0) {
				const add = page
					.nodes()
					.find(node => node.type === "Button" && text(node) === "Add line item")
				add.props.onClick()
				page.render()
				await page.flush()
			}
			page.input(`invoice-line-${index}-articles`, `Mixed tax line ${index + 1}`)
			page.input(`invoice-line-${index}-quantity`, "1")
			page.input(`invoice-line-${index}-unit-price`, prices[index])
			await page.select(`invoice-line-${index}-tax-treatment`, String(index + 1))
		}
		assert.deepEqual(
			Array.from(page.draft().lineItems, line => line.taxConfigId),
			["1", "2", "3"]
		)
		assert.equal(page.draft().taxConfigId, "")
		const receipt = page.preview().props.receipt
		assert.equal(receipt.taxTreatment, "mixed")
		assert.deepEqual(
			Array.from(receipt.lineItems, line => line.taxType),
			["vatable", "vat_exempt", "zero_rated"]
		)
		for (const [index, label] of ["VATable", "VAT Exempt", "Zero-Rated"].entries())
			assert.equal(
				text(
					page
						.nodes()
						.find(
							node => node.props["data-testid"] === `invoice-line-${index}-effective-tax-treatment`
						)
				),
				`Effective tax treatment: ${label}`
			)
		assert.equal(receipt.vatableSales, 100)
		assert.equal(receipt.outputVat, 12)
		assert.equal(receipt.vatExemptSales, 50)
		assert.equal(receipt.vatZeroRatedSales, 30)
		assert.equal(receipt.totalAmountDue, 192)
		const totals = page.nodes().find(node => node.props["data-testid"] === "sales-invoice-totals")
		assert.match(
			text(totals),
			/VATable Sales.*100\.00VAT Amount.*12\.00VAT Exempt Sales.*50\.00Zero-Rated Sales.*30\.00/
		)
		page.input("invoice-withholding-tax", "3.05")
		page.input("invoice-withholding-vatable", "1.25")
		page.input("invoice-withholding-vat_exempt", "0.80")
		await page.submit("Create & Post Invoice")
		assert.equal(page.writes.length, 0, "a partial breakdown cannot be saved")
		page.input("invoice-withholding-zero_rated", "31.00")
		assert.match(page.text(), /within each invoice tax class’s sales/)
		page.input("invoice-withholding-zero_rated", "1.00")
		await page.submit("Create & Post Invoice")
		const saved = page.writes.find(write => write.kind === "create")
		assert.ok(saved)
		assert.deepEqual(
			Array.from(saved.payload.lineItems, line => line.taxConfigId),
			[1, 2, 3]
		)
		assert.ok(
			saved.payload.lineItems.every(line => line.vatInclusive === (priceBasis === "inclusive"))
		)
		assert.deepEqual(
			{ ...saved.payload.withholdingTaxAllocation },
			{ vatable: "1.25", vat_exempt: "0.80", zero_rated: "1.00" }
		)
	})
}

for (const outOfScope of [false, true]) {
	test(`a saved draft drops its withholding breakdown when ${outOfScope ? "CAS mapping no longer applies" : "the user clears it"}`, async () => {
		const invoice = mixedVatInvoice({
			withholdingTax: "3.05",
			withholdingTaxAllocation: { vatable: "1.25", vat_exempt: "0.80", zero_rated: "1.00" },
		})
		const page = await mount({
			series: salesSeries,
			invoices: [invoice],
			taxes: [
				...mixedVatTaxes,
				{ id: "4", code: "OTHER", name: "Out of scope", taxType: "out_of_scope", rate: "0" },
			],
			customers: [{ id: "1", name: "Test buyer", status: "Active" }],
			templateSettings: { sellerVatRegistrationType: "vat" },
			onUpdate: async payload => ({ ...invoice, ...payload }),
			onPost: async () => ({ ...invoice, postingStatus: "posted" }),
		})
		await page.edit()
		const allocationField = () =>
			page.nodes().find(node => node.props.id === "invoice-withholding-vatable")
		assert.equal(allocationField()?.props.value, "1.25")
		if (outOfScope) {
			await page.select("invoice-line-2-tax-treatment", "4")
			assert.equal(allocationField(), undefined)
		} else {
			const clear = page
				.nodes()
				.find(node => node.type === "Button" && text(node) === "Clear breakdown")
			assert.ok(clear, "valid recorded amounts may be cleared directly")
			clear.props.onClick()
			page.render()
			await page.flush()
		}
		await page.submit("Save & Post")
		const saved = page.writes.find(write => write.kind === "update")
		assert.equal(saved?.payload.withholdingTaxAllocation, null)
		assert.equal(saved?.payload.withholdingTax, "3.05")
	})
}

test("editing a mixed draft preserves its line taxes, supports deliberate bulk changes, and saves the mixed breakdown", async () => {
	const invoice = mixedVatInvoice()
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		taxes: mixedVatTaxes,
		customers: [{ id: "1", name: "Test buyer", status: "Active" }],
		templateSettings: { sellerVatRegistrationType: "vat" },
		onUpdate: async payload => ({ ...invoice, ...payload }),
		onPost: async () => ({ ...invoice, postingStatus: "posted" }),
	})
	await page.edit()
	await page.select("invoice-tax-treatment", "__per_line__")
	assert.deepEqual(
		Array.from(page.draft().lineItems, line => line.taxConfigId),
		["1", "2", "3"]
	)
	await page.select("invoice-tax-treatment", "1")
	assert.deepEqual(
		Array.from(page.draft().lineItems, line => line.taxConfigId),
		["1", "1", "1"]
	)
	await page.select("invoice-line-1-tax-treatment", "2")
	await page.select("invoice-line-2-tax-treatment", "3")
	page.input("invoice-line-0-quantity", "2")
	assert.equal(page.draft().taxConfigId, "")
	assert.equal(page.preview().props.receipt.vatableSales, 200)
	assert.equal(page.preview().props.receipt.outputVat, 24)
	assert.equal(page.preview().props.receipt.vatExemptSales, 50)
	assert.equal(page.preview().props.receipt.vatZeroRatedSales, 30)
	assert.equal(page.preview().props.receipt.totalAmountDue, 304)
	await page.submit("Save & Post")
	const saved = page.writes.find(write => write.kind === "update")
	assert.ok(saved)
	assert.deepEqual(
		Array.from(saved.payload.lineItems, line => line.taxConfigId),
		[1, 2, 3]
	)
	assert.equal(saved.payload.id, invoice.id)
})

test("per-line choices for a NON-VAT seller exclude VATable and zero-rated treatments", async () => {
	const page = await mount({
		series: salesSeries,
		templateSettings: { sellerVatRegistrationType: "non_vat" },
		taxes: [
			...mixedVatTaxes,
			{ id: "4", code: "NONVAT", name: "Non-VAT", taxType: "non_vat", rate: "0" },
		],
	})
	await page.create()
	const select = page
		.nodes()
		.find(
			node =>
				node.type === "Select" &&
				nodes(node.props.children).some(child => child.props.id === "invoice-line-0-tax-treatment")
		)
	assert.ok(select)
	assert.deepEqual(
		nodes(select)
			.filter(node => node.type === "SelectItem")
			.map(node => node.props.value),
		["2", "4"]
	)
	await page.select("invoice-line-0-tax-treatment", "2")
	assert.equal(page.preview().props.receipt.outputVat, 0)
	assert.equal(page.writes.length, 0)
})

const dualExemptionTaxes = [
	...mixedVatTaxes,
	{ id: "4", code: "NONVAT", name: "Percentage-tax sales", taxType: "non_vat", rate: "0" },
	{ id: "5", code: "OUT", name: "Out of scope", taxType: "out_of_scope", rate: "0" },
]

for (const [sellerVatRegistrationType, taxIds, expected] of [
	["non_vat", ["2"], true],
	["non_vat", ["5"], true],
	["non_vat", ["2", "5"], true],
	["non_vat", ["4"], false],
	["non_vat", ["2", "4"], false],
	["vat", ["2"], false],
	["vat", ["3"], false],
	["unconfigured", ["2"], false],
]) {
	test(`draft dual-tax exemption is ${expected} for ${sellerVatRegistrationType} seller with explicit treatments ${taxIds.join("/")}`, async () => {
		const page = await mount({
			series: salesSeries,
			taxes: dualExemptionTaxes,
			templateSettings: { sellerVatRegistrationType },
		})
		await page.create()
		await page.select("invoice-tax-treatment", "__per_line__")
		for (let index = 0; index < taxIds.length; index++) {
			if (index > 0) {
				page
					.nodes()
					.find(node => node.type === "Button" && text(node) === "Add line item")
					.props.onClick()
				page.render()
				await page.flush()
			}
			page.input(`invoice-line-${index}-quantity`, "1")
			page.input(`invoice-line-${index}-unit-price`, "100.00")
			await page.select(`invoice-line-${index}-tax-treatment`, taxIds[index])
		}
		const receipt = page.preview().props.receipt
		assert.equal(receipt.vatAndPercentageTaxExempt, expected)
		assert.equal(receipt.sellerVatRegistrationType, sellerVatRegistrationType)
		assert.equal(receipt.outputVat, 0)
		assert.equal(page.writes.length, 0)
	})
}

test("a missing line tax choice never becomes dual-tax exempt through the NON-VAT calculator fallback", async () => {
	const page = await mount({
		series: salesSeries,
		taxes: dualExemptionTaxes,
		templateSettings: { sellerVatRegistrationType: "non_vat" },
	})
	await page.create()
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100.00")
	await page.select("invoice-tax-treatment", "2")
	assert.equal(page.preview().props.receipt.vatAndPercentageTaxExempt, true)
	await page.select("invoice-line-0-tax-treatment", "missing-tax")
	const receipt = page.preview().props.receipt
	assert.equal(receipt.calculationComplete, true)
	assert.equal(receipt.outputVat, 0)
	assert.equal(receipt.vatAndPercentageTaxExempt, false)
	assert.equal(page.writes.length, 0)
})

test("changing an exempt draft to percentage-tax sales clears its dual-tax exemption flag", async () => {
	const page = await mount({
		series: salesSeries,
		taxes: dualExemptionTaxes,
		templateSettings: { sellerVatRegistrationType: "non_vat" },
	})
	await page.create()
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100.00")
	await page.select("invoice-tax-treatment", "2")
	assert.equal(page.preview().props.receipt.vatAndPercentageTaxExempt, true)
	await page.select("invoice-tax-treatment", "4")
	assert.equal(page.preview().props.receipt.vatAndPercentageTaxExempt, false)
	assert.equal(page.preview().props.receipt.nonVatSales, 100)
	await page.select("invoice-tax-treatment", "2")
	assert.equal(page.preview().props.receipt.vatAndPercentageTaxExempt, true)
	page.input("invoice-line-0-quantity", "")
	assert.equal(page.preview().props.receipt.calculationComplete, false)
	assert.equal(
		page.nodes().some(node => node.props["data-testid"] === "invoice-pending-preview"),
		false
	)
	assert.equal(page.writes.length, 0)
})

test("a new NON-VAT invoice shows SSPT before Exempt Sales and submits mixed line classifications without charging tax", async () => {
	const page = await mount({
		series: salesSeries,
		taxes: dualExemptionTaxes,
		customers: [directoryCustomerA],
		templateSettings: { sellerVatRegistrationType: "non_vat" },
		onCreate: async payload => ({ ...mixedVatInvoice(), ...payload, postingStatus: "posted" }),
	})
	await page.create()
	await page.select("invoice-tax-treatment", "__per_line__")
	page.input("invoice-customer-name", directoryCustomerA.name)
	for (const [index, taxId, amount] of [
		[0, "4", "100.00"],
		[1, "2", "50.00"],
		[2, "5", "25.00"],
	]) {
		if (index > 0) {
			page
				.nodes()
				.find(node => node.type === "Button" && text(node) === "Add line item")
				.props.onClick()
			page.render()
			await page.flush()
		}
		page.input(`invoice-line-${index}-articles`, `NON-VAT classified line ${index + 1}`)
		page.input(`invoice-line-${index}-quantity`, "1")
		page.input(`invoice-line-${index}-unit-price`, amount)
		await page.select(`invoice-line-${index}-tax-treatment`, taxId)
	}
	const receipt = page.preview().props.receipt
	assert.equal(receipt.nonVatSales, 100)
	assert.equal(receipt.exemptSales, 75)
	assert.equal(receipt.outputVat, 0)
	assert.equal(receipt.netAmount, 175)
	assert.equal(receipt.totalAmountDue, 175)
	assert.equal(receipt.vatAndPercentageTaxExempt, false)
	const totals = page.nodes().find(node => node.props["data-testid"] === "sales-invoice-totals")
	assert.match(
		text(totals),
		/Sales Subject to Percentage Tax \(SSPT\).*100\.00Exempt Sales.*75\.00/
	)
	assert.doesNotMatch(text(totals), /VATable Sales|VAT Amount|VAT Exempt Sales|Zero-Rated Sales/)
	await page.submit("Create & Post Invoice")
	const saved = page.writes.find(write => write.kind === "create")
	assert.ok(saved)
	assert.deepEqual(
		Array.from(saved.payload.lineItems, line => line.taxConfigId),
		[4, 2, 5]
	)
	assert.ok(saved.payload.lineItems.every(line => line.vatInclusive === false))
})

function savedNonVatInvoice(lines, overrides = {}) {
	const total = lines.reduce((sum, line) => sum + Number(line.netAmount ?? "0"), 0).toFixed(2)
	return mixedVatInvoice({
		sellerVatRegistrationType: "non_vat",
		grossAmount: total,
		vatableAmount: "0.00",
		outputVatAmount: "0.00",
		vatExemptAmount: total,
		zeroRatedAmount: "0.00",
		netAmount: total,
		totalAmountDue: total,
		balanceDue: total,
		lineItems: lines.map((line, index) => ({
			...numberedInvoice.lineItems[0],
			id: index + 1,
			taxConfigId: index + 1,
			unitPrice: line.netAmount ?? "100.00",
			vatInclusive: false,
			vatAmount: "0.00",
			...line,
		})),
		...overrides,
	})
}

async function openSavedInvoice(page) {
	const view = page.nodes().find(node => node.type === "Button" && text(node).trim() === "View")
	assert.ok(view)
	view.props.onClick()
	page.render()
	await page.flush()
	return page.nodes().find(node => node.props["data-testid"] === "saved-invoice-non-vat-breakdown")
}

function assertDocumentOnlyView(page, invoiceId) {
	const dialog = page
		.nodes()
		.find(
			node =>
				node.type === "Dialog" &&
				nodes(node.props.children).some(
					child => child.type === "InvoicePdfPreview" && child.props.invoiceId === invoiceId
				)
		)
	assert.ok(dialog, "View opens the saved document directly")
	assert.equal(dialog.props.open, true)
	const content = nodes(dialog).find(node => node.type === "DialogContent")
	const children = nodes(content)
	const title = children.find(node => node.type === "DialogTitle")
	assert.match(title.props.className, /sr-only/)
	assert.match(text(title), /Invoice Preview/)
	assert.equal(
		content.props.showCloseButton,
		undefined,
		"the accessible built-in close control remains"
	)
	assert.equal(children.filter(node => node.type === "InvoicePdfPreview").length, 1)
	const pdf = children.find(node => node.type === "InvoicePdfPreview")
	assert.equal(pdf.props.documentOnly, true)
	assert.equal(
		pdf.props.receipt,
		undefined,
		"saved documents never use reconstructed current facts"
	)
	assert.equal(
		pdf.props.onExport,
		undefined,
		"opening the document does not record a print mutation"
	)
	assert.equal(
		children.some(node =>
			[
				"DialogHeader",
				"DialogFooter",
				"Button",
				"Table",
				"BirEisStatusPanel",
				"InvoiceCreditPanel",
			].includes(node.type)
		),
		false
	)
	assert.equal(
		children.some(node => node.props["data-testid"]?.startsWith("saved-invoice-")),
		false
	)
	assert.equal(
		page.invoiceDocumentReads.length,
		0,
		"archive loading does not depend on live detail or preview reads"
	)
	return dialog
}

test("the invoice number updates its review without opening the saved document or writing", async () => {
	const first = mixedVatInvoice({ status: "posted" })
	const second = mixedVatInvoice({
		id: 129,
		primaryDocumentNo: "000129",
		transactionNo: "TEST-129",
		status: "paid",
		balanceDue: "0.00",
		buyerDeliveryStatus: "sent",
	})
	const page = await mount({ invoices: [first, second] })
	const review = () => page.nodes().find(node => node.type === "InvoiceReviewCard")
	const savedDocument = () =>
		page.nodes().find(node => node.type === "InvoicePdfPreview" && node.props.invoiceId)
	assert.equal(review().props.invoiceNumber, first.primaryDocumentNo)
	assert.equal(savedDocument(), undefined)

	const selectSecond = () =>
		page.nodes().find(node => node.props.id === `review-invoice-${second.id}`)
	const trigger = selectSecond()
	assert.ok(trigger)
	assert.equal(trigger.props["aria-current"], undefined)
	let restoredFocus = false
	trigger.props.onClick({
		currentTarget: {
			isConnected: true,
			focus: () => {
				restoredFocus = true
			},
		},
	})
	await page.flush()
	assert.equal(review().props.invoiceNumber, second.primaryDocumentNo)
	assert.equal(review().props.paid, true)
	assert.equal(review().props.delivery, "SMTP accepted")
	assert.equal(selectSecond().props["aria-current"], "true")
	assert.equal(savedDocument(), undefined)
	assert.equal(page.invoiceDocumentReads.length, 0)
	assert.equal(page.writes.length, 0)

	review().props.onOpenInvoice()
	await page.flush()
	const dialog = assertDocumentOnlyView(page, second.id)
	dialog.props.onOpenChange(false)
	await page.flush()
	assert.equal(review().props.invoiceNumber, second.primaryDocumentNo)
	assert.equal(savedDocument(), undefined)
	review().props.onClose()
	await page.flush()
	assert.equal(review(), undefined)
	assert.equal(restoredFocus, true)
	assert.equal(page.writes.length, 0)
})

test("clicking row content moves the highlight and preview while delivery controls act independently", async () => {
	const first = mixedVatInvoice({ status: "paid", buyerDeliveryStatus: "sent" })
	const second = mixedVatInvoice({ id: 129, primaryDocumentNo: "000129", status: "posted" })
	const page = await mount({ invoices: [first, second] })
	const row = id =>
		page
			.nodes()
			.find(
				node =>
					node.type === "TableRow" &&
					nodes(node.props.children).some(child => child.props.id === `review-invoice-${id}`)
			)
	const review = () => page.nodes().find(node => node.type === "InvoiceReviewCard")
	const rowElement = {
		contains: () => true,
		querySelector: () => null,
	}
	assert.equal(row(first.id).props["data-state"], "selected")
	row(second.id).props.onClick({ currentTarget: rowElement, target: { closest: () => null } })
	await page.flush()
	assert.equal(row(first.id).props["data-state"], undefined)
	assert.equal(row(second.id).props["data-state"], "selected")
	assert.equal(review().props.invoiceNumber, second.primaryDocumentNo)

	const badge = nodes(row(first.id).props.children).find(
		node => node.type === "Button" && node.props.title === "View Email history"
	)
	assert.ok(badge)
	badge.props.onClick()
	row(first.id).props.onClick({ currentTarget: rowElement, target: { closest: () => badge } })
	await page.flush()
	assert.deepEqual(page.deliveryHistoryReads, [first.id])
	assert.equal(row(second.id).props["data-state"], "selected")
	assert.equal(review().props.invoiceNumber, second.primaryDocumentNo)
	assert.equal(page.writes.length, 0)
})

for (const [label, changes] of [
	["issued", { status: "posted", postingStatus: "posted" }],
	["paid", { status: "paid", postingStatus: "posted", buyerDeliveryStatus: "sent" }],
	["historical source", { recordOrigin: "historical", paymentStatus: "unconfirmed" }],
	["legacy unconfirmed tax", { sellerVatRegistrationType: null, withholdingTax: undefined }],
]) {
	test(`View opens only the saved ${label} invoice PDF without live preview facts or financial effects`, async () => {
		const invoice = mixedVatInvoice(changes)
		const original = JSON.stringify(invoice)
		const page = await mount({ invoices: [invoice] })
		await openSavedInvoice(page)
		const dialog = assertDocumentOnlyView(page, invoice.id)
		assert.equal(JSON.stringify(invoice), original)
		assert.equal(page.writes.length, 0)
		dialog.props.onOpenChange(false)
		await page.flush()
		assert.equal(
			page.nodes().some(node => node.type === "InvoicePdfPreview" && node.props.invoiceId),
			false
		)
		assert.equal(page.writes.length, 0)
	})
}

for (const sellerVatRegistrationType of ["vat", "non_vat"]) {
	test(`a ${sellerVatRegistrationType} invoice keeps CWT separate from its discount and tax buckets when created`, async () => {
		const taxId = sellerVatRegistrationType === "vat" ? "1" : "4"
		const page = await mount({
			series: salesSeries,
			taxes: dualExemptionTaxes,
			customers: [directoryCustomerA],
			templateSettings: { sellerVatRegistrationType },
			onCreate: async payload => ({ ...mixedVatInvoice(), ...payload, postingStatus: "posted" }),
		})
		await page.create()
		await page.select("invoice-sales-type", "credit")
		await page.select("invoice-tax-treatment", taxId)
		page.input("invoice-customer-name", directoryCustomerA.name)
		page.input("invoice-line-0-articles", "Discounted CWT test sale")
		page.input("invoice-line-0-quantity", "1")
		page.input("invoice-line-0-unit-price", "112.00")
		page.input("invoice-line-0-discount", "11.20")
		const before = page.preview().props.receipt
		const unchanged = receipt => [
			receipt.vatableSales,
			receipt.vatExemptSales,
			receipt.vatZeroRatedSales,
			receipt.nonVatSales,
			receipt.exemptSales,
			receipt.outputVat,
			receipt.discountAmount,
			receipt.netAmount,
		]
		assert.equal(before.netAmount, 100.8)
		page.input("invoice-withholding-tax", "5.00")
		const after = page.preview().props.receipt
		assert.deepEqual(unchanged(after), unchanged(before))
		assert.equal(after.withholdingTax, 5)
		assert.equal(after.totalAmountDue, 95.8)
		const label = page
			.nodes()
			.find(node => node.type === "Label" && node.props.htmlFor === "invoice-withholding-tax")
		assert.equal(text(label), "Less: Creditable Withholding Tax (CWT)")
		await page.submit("Create & Post Invoice")
		const saved = page.writes.find(write => write.kind === "create")
		assert.ok(saved)
		assert.equal(saved.payload.withholdingTax, "5.00")
		assert.equal(saved.payload.lineItems[0].discountAmount, "11.20")
		assert.equal(saved.payload.lineItems[0].taxConfigId, Number(taxId))
	})
}

const beneficiaryIdCases = [
	["senior_citizen", "OSCA or SC ID No."],
	["pwd", "PWD ID No."],
	["national_athlete_coach", "Philippine National Sports Team (PNSTM) Identification Card No."],
	["solo_parent", "Solo Parent Identification Card No."],
	["medal_of_valor_awardee", "MOV ID No."],
	["medal_of_valor_dependent", "MOV Dependent ID No."],
]

async function setPwdDiscount(page, checked) {
	const checkbox = page.nodes().find(node => node.props.id === "invoice-discount-enabled")
	assert.ok(checkbox)
	checkbox.props.onChange({ target: { checked } })
	page.render()
	await page.flush()
}

async function prepareBeneficiaryInvoice(options = {}) {
	const items = options.items ?? [statutoryItem(["sc_pwd_20"])]
	const page = await mount({
		series: salesSeries,
		items,
		taxes: mixedVatTaxes,
		customers: [directoryCustomerA],
		templateSettings: { sellerVatRegistrationType: "vat" },
		onCreate: async payload => ({ ...mixedVatInvoice(), ...payload, postingStatus: "posted" }),
		...options,
		items,
	})
	await page.create()
	await page.select("invoice-sales-type", "credit")
	await page.select("invoice-tax-treatment", "1")
	page.input("invoice-customer-name", directoryCustomerA.name)
	await selectCatalogLine(page, 0, items[0].name)
	page.input("invoice-line-0-articles", "Beneficiary identification test sale")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "112.00")
	page.input("invoice-line-0-discount", "11.20")
	page.input("invoice-withholding-tax", "5.00")
	return page
}

function receiptAmountSnapshot(receipt) {
	return [
		receipt.taxTreatment,
		receipt.outputVat,
		receipt.vatableSales,
		receipt.vatExemptSales,
		receipt.vatZeroRatedSales,
		receipt.discountAmount,
		receipt.statutoryDiscountAmount,
		receipt.netAmount,
		receipt.withholdingTax,
		receipt.totalAmountDue,
	]
}

for (const [type, label] of beneficiaryIdCases) {
	test(`a ${type} identification is captured and saved without enabling a statutory discount or changing VAT`, async () => {
		const page = await prepareBeneficiaryInvoice()
		const before = receiptAmountSnapshot(page.preview().props.receipt)
		await page.select("invoice-beneficiary-id-type", type)
		page.input("invoice-beneficiary-id-number", "  0007-A/09  ")
		const receipt = page.preview().props.receipt
		assert.equal(receipt.beneficiaryIdType, type)
		assert.equal(receipt.beneficiaryIdNo, "0007-A/09")
		assert.deepEqual(receiptAmountSnapshot(receipt), before)
		assert.equal(page.draft().discountEnabled, false)
		assert.equal(page.draft().oscaPwdIdNo, "")
		assert.equal(page.draft().lineItems[0].taxConfigId, "1")
		assert.equal(
			page.nodes().find(node => node.props["data-testid"] === "draft-invoice-discount-breakdown"),
			undefined
		)
		assert.equal(
			text(
				page
					.nodes()
					.find(
						node => node.type === "Label" && node.props.htmlFor === "invoice-beneficiary-id-number"
					)
			),
			label
		)
		await page.submit("Create & Post Invoice")
		const saved = page.writes.find(write => write.kind === "create")
		assert.ok(saved)
		assert.equal(saved.payload.beneficiaryIdType, type)
		assert.equal(saved.payload.beneficiaryIdNo, "0007-A/09")
		assert.equal(saved.payload.oscaPwdIdNo, undefined)
		assert.equal(saved.payload.scPwdDiscount, "0.00")
		assert.equal(saved.payload.lineItems[0].taxConfigId, 1)
		assert.equal(saved.payload.lineItems[0].discountAmount, "11.20")
		assert.equal(saved.payload.withholdingTax, "5.00")
	})

	test(`saved ${type} identification retains its recorded category when reopened without enabling PWD mode`, async () => {
		const invoice = mixedVatInvoice({ beneficiaryIdType: type, beneficiaryIdNo: "0007-A/09" })
		const page = await mount({
			series: salesSeries,
			invoices: [invoice],
			taxes: mixedVatTaxes,
			templateSettings: { sellerVatRegistrationType: "vat" },
		})
		await page.edit()
		assert.equal(page.draft().beneficiaryIdType, type)
		assert.equal(page.draft().beneficiaryIdNo, "0007-A/09")
		assert.equal(page.draft().discountEnabled, false)
		assert.equal(page.preview().props.receipt.beneficiaryIdType, type)
		assert.equal(page.preview().props.receipt.beneficiaryIdNo, "0007-A/09")
		assert.equal(page.preview().props.receipt.netAmount, 192)
		assert.equal(page.preview().props.receipt.statutoryDiscountAmount, 0)
		assert.equal(page.writes.length, 0)
	})
}

for (const [type] of beneficiaryIdCases.filter(
	([type]) => !["senior_citizen", "pwd"].includes(type)
)) {
	test(`${type} identification cannot accidentally activate the PWD benefit calculation`, async () => {
		const page = await prepareBeneficiaryInvoice()
		await page.select("invoice-beneficiary-id-type", type)
		page.input("invoice-beneficiary-id-number", "BENEFICIARY-001")
		const before = receiptAmountSnapshot(page.preview().props.receipt)
		await setPwdDiscount(page, true)
		assert.equal(page.draft().discountEnabled, false)
		assert.equal(page.draft().beneficiaryIdType, type)
		assert.equal(page.draft().beneficiaryIdNo, "BENEFICIARY-001")
		assert.deepEqual(receiptAmountSnapshot(page.preview().props.receipt), before)
		assert.equal(page.draft().benefitMode, "apply")
		assert.match(page.text(), /not covered by this beneficiary/)
		assert.equal(page.preview().props.receipt.statutoryDiscountBreakdown.length, 0)
		assert.equal(page.writes.length, 0)
	})
}

test("a beneficiary identification category without its number is rejected before invoice creation", async () => {
	const page = await prepareBeneficiaryInvoice()
	await page.select("invoice-beneficiary-id-type", "solo_parent")
	page.input("invoice-beneficiary-id-number", "   ")
	await page.submit("Create & Post Invoice")
	assert.match(
		page.text(),
		/Select the beneficiary identification type and enter its ID number, or clear both/
	)
	assert.equal(page.writes.length, 0)
})

test("clearing a saved beneficiary identification sends an explicit null pair and preserves monetary details", async () => {
	const invoice = mixedVatInvoice({
		customerId: 41,
		customerName: directoryCustomerA.name,
		customerTin: directoryCustomerA.tin,
		customerAddress: directoryCustomerA.address,
		beneficiaryIdType: "solo_parent",
		beneficiaryIdNo: "SP-001",
	})
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		taxes: mixedVatTaxes,
		customers: [directoryCustomerA],
		templateSettings: { sellerVatRegistrationType: "vat" },
		onUpdate: async payload => Object.assign(invoice, payload),
		onPost: async () => Object.assign(invoice, { postingStatus: "posted" }),
	})
	await page.edit()
	const before = receiptAmountSnapshot(page.preview().props.receipt)
	await page.select("invoice-beneficiary-id-type", "__none__")
	assert.equal(page.draft().beneficiaryIdNo, "")
	assert.deepEqual(receiptAmountSnapshot(page.preview().props.receipt), before)
	await page.submit("Save & Post")
	const saved = page.writes.find(write => write.kind === "update")
	assert.ok(saved)
	assert.equal(saved.payload.beneficiaryIdType, null)
	assert.equal(saved.payload.beneficiaryIdNo, null)
	assert.equal(saved.payload.scPwdDiscount, "0.00")
	assert.deepEqual(
		Array.from(saved.payload.lineItems, line => line.taxConfigId),
		[1, 2, 3]
	)
})

test("a legacy OSCA/SC/PWD ID stays untyped and retains its existing discount mode when reopened", async () => {
	const page = await mount({
		series: salesSeries,
		invoices: [mixedVatInvoice({ oscaPwdIdNo: "LEGACY-0009" })],
		taxes: mixedVatTaxes,
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	await page.edit()
	assert.equal(page.draft().beneficiaryIdType, "")
	assert.equal(page.draft().beneficiaryIdNo, "")
	assert.equal(page.draft().discountEnabled, true)
	assert.equal(page.draft().discountCardNumber, "LEGACY-0009")
	assert.equal(page.draft().oscaPwdIdNo, "LEGACY-0009")
	assert.match(page.text(), /OSCA \/ SC \/ PWD ID No\. \(type not recorded\): LEGACY-0009/)
	assert.equal(page.writes.length, 0)
})

test("verified PWD benefits preserve the typed ID and never populate a separate legacy automatic-discount identity", async () => {
	const page = await prepareBeneficiaryInvoice()
	await page.select("invoice-beneficiary-id-type", "pwd")
	page.input("invoice-beneficiary-id-number", "000-PWD-08")
	const before = receiptAmountSnapshot(page.preview().props.receipt)
	await verifyStatutoryContext(page)
	assert.equal(page.draft().beneficiaryIdType, "pwd")
	assert.equal(page.draft().beneficiaryIdNo, "000-PWD-08")
	assert.equal(page.draft().oscaPwdIdNo, "")
	assert.equal(page.preview().props.receipt.statutoryDiscountAmount, 20)
	await setPwdDiscount(page, false)
	assert.deepEqual(receiptAmountSnapshot(page.preview().props.receipt), before)
	await page.submit("Create & Post Invoice")
	const saved = page.writes.find(write => write.kind === "create")
	assert.equal(saved.payload.beneficiaryIdType, "pwd")
	assert.equal(saved.payload.beneficiaryIdNo, "000-PWD-08")
	assert.equal(saved.payload.oscaPwdIdNo, undefined)
	assert.equal(saved.payload.scPwdDiscount, "0.00")
})

test("existing SC identification remains SC when verified item benefits are requested", async () => {
	const page = await prepareBeneficiaryInvoice()
	await page.select("invoice-beneficiary-id-type", "senior_citizen")
	page.input("invoice-beneficiary-id-number", "  SC-0007  ")
	await verifyStatutoryContext(page)
	await page.submit("Create & Post Invoice")
	const saved = page.writes.find(write => write.kind === "create")
	assert.ok(saved)
	assert.equal(saved.payload.beneficiaryIdType, "senior_citizen")
	assert.equal(saved.payload.beneficiaryIdNo, "SC-0007")
	assert.equal(saved.payload.oscaPwdIdNo, undefined)
	assert.equal(saved.payload.scPwdDiscount, "20.00")
	assert.equal(saved.payload.statutoryBenefitVerification.identityVerified, true)
})

test("a conflicting saved typed ID and legacy discount ID must be reconciled before saving", async () => {
	const page = await mount({
		series: salesSeries,
		invoices: [
			mixedVatInvoice({
				customerId: 41,
				customerName: directoryCustomerA.name,
				customerTin: directoryCustomerA.tin,
				customerAddress: directoryCustomerA.address,
				beneficiaryIdType: "pwd",
				beneficiaryIdNo: "PWD-001",
				oscaPwdIdNo: "PWD-002",
				lineItems: [
					{
						...numberedInvoice.lineItems[0],
						taxConfigId: 2,
						taxType: "vat_exempt",
						vatInclusive: false,
					},
				],
			}),
		],
		taxes: mixedVatTaxes,
		customers: [directoryCustomerA],
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	await page.edit()
	await page.submit("Save & Post")
	assert.match(page.text(), /beneficiary ID number must match the SC\/PWD discount ID number/)
	assert.equal(page.writes.length, 0)
})

test("a new invoice resets the previous draft beneficiary and discount identity", async () => {
	const page = await mount({
		series: salesSeries,
		invoices: [
			mixedVatInvoice({
				beneficiaryIdType: "pwd",
				beneficiaryIdNo: "PWD-001",
				oscaPwdIdNo: "PWD-001",
			}),
		],
		taxes: mixedVatTaxes,
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	await page.edit()
	await page.close()
	await page.create()
	assert.equal(page.draft().beneficiaryIdType, "")
	assert.equal(page.draft().beneficiaryIdNo, "")
	assert.equal(page.draft().discountEnabled, false)
	assert.equal(page.draft().discountCardNumber, "")
	assert.equal(page.draft().oscaPwdIdNo, "")
	assert.equal(page.preview().props.receipt.beneficiaryIdType, null)
	assert.equal(page.preview().props.receipt.beneficiaryIdNo, null)
	assert.equal(page.writes.length, 0)
})

function discountBreakdown(page, saved = false) {
	return page
		.nodes()
		.find(
			node =>
				node.props["data-testid"] === `${saved ? "saved" : "draft"}-invoice-discount-breakdown`
		)
}

function discountBreakdownValues(section, kind) {
	return nodes(section)
		.filter(node => node.props["data-breakdown-kind"] === kind)
		.map(node =>
			nodes(node)
				.filter(child => child.type === "dd")
				.map(text)
		)
}

for (const [price, base, discount, removedVat, due] of [
	["120.00", "107.14", "21.43", "12.86", 85.71],
	["200.00", "178.57", "35.71", "21.43", 142.86],
	["800.00", "714.29", "142.86", "85.71", 571.43],
]) {
	test(`the explicit PWD discount details show the verified 20% discount and 12% VAT exemption for a ${price} inclusive line`, async () => {
		const page = await prepareBeneficiaryInvoice()
		page.input("invoice-line-0-quantity", "1")
		page.input("invoice-line-0-unit-price", price)
		page.input("invoice-withholding-tax", "0.00")
		await verifyStatutoryContext(page)
		const receipt = page.preview().props.receipt
		assert.deepEqual(
			Array.from(receipt.statutoryDiscountBreakdown, row => ({
				lineNo: row.lineNo,
				description: row.description,
				discountRate: row.discountRate,
				discountBase: row.discountBase,
				discountAmount: row.discountAmount,
				vatExemptionRate: row.vatExemptionRate,
				vatExemptionAmount: row.vatExemptionAmount,
			})),
			[
				{
					lineNo: 1,
					description: "Beneficiary identification test sale",
					discountRate: "0.2",
					discountBase: base,
					discountAmount: discount,
					vatExemptionRate: "0.12",
					vatExemptionAmount: removedVat,
				},
			]
		)
		assert.equal(receipt.totalAmountDue, due)
		assert.equal(
			receipt.discountDetails,
			undefined,
			"automatic details do not fabricate separate module discounts"
		)
		const breakdown = discountBreakdown(page)
		assert.ok(breakdown)
		assert.deepEqual(discountBreakdownValues(breakdown, "statutory"), [
			[`₱${base}`, "20%", `₱${discount}`, "12%", `₱${removedVat}`],
		])
		page.input("invoice-discount-card-name", "Verified beneficiary")
		page.input("invoice-discount-card-address", "Verified address")
		await page.submit("Create & Post Invoice")
		const saved = page.writes.find(write => write.kind === "create")
		assert.ok(saved)
		assert.equal(saved.payload.lineItems[0].vatExemptionRate, undefined)
		assert.equal(saved.payload.lineItems[0].taxConfigId, 1)
		assert.equal(saved.payload.statutoryBenefitVerification.identityVerified, true)
		assert.equal(
			Object.hasOwn(saved.payload, "statutoryDiscountBreakdown"),
			false,
			"the server records the breakdown from verified source inputs"
		)
	})
}

test("NON-VAT PWD discount details show their amount with no invented 12% VAT exemption", async () => {
	const page = await mount({
		series: salesSeries,
		taxes: dualExemptionTaxes,
		items: [statutoryItem(["sc_pwd_20"])],
		templateSettings: { sellerVatRegistrationType: "non_vat" },
	})
	await page.create()
	await page.select("invoice-tax-treatment", "4")
	await selectCatalogLine(page, 0, "Reviewed covered item")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100.00")
	await verifyStatutoryContext(page)
	const receipt = page.preview().props.receipt
	assert.equal(receipt.totalAmountDue, 80)
	assert.equal(receipt.statutoryDiscountBreakdown[0].vatExemptionRate, "0")
	assert.equal(receipt.statutoryDiscountBreakdown[0].vatExemptionAmount, "0.00")
	const breakdown = discountBreakdown(page)
	assert.deepEqual(discountBreakdownValues(breakdown, "statutory"), [
		["₱100.00", "20%", "₱20.00", "Not applicable", "₱0.00"],
	])
	assert.doesNotMatch(text(breakdown), /12%/)
	assert.equal(page.writes.length, 0)
})

test("VAT-exclusive verified benefits record the actual original VAT forgone separately", async () => {
	const page = await prepareBeneficiaryInvoice()
	await page.select("invoice-price-basis", "exclusive")
	page.input("invoice-withholding-tax", "0.00")
	await verifyStatutoryContext(page)
	assert.equal(page.preview().props.receipt.totalAmountDue, 89.6)
	assert.deepEqual(discountBreakdownValues(discountBreakdown(page), "statutory"), [
		["₱112.00", "20%", "₱22.40", "12%", "₱13.44"],
	])
	assert.equal(page.preview().props.receipt.statutoryDiscountBreakdown[0].vatExemptionRate, "0.12")
	assert.equal(page.writes.length, 0)
})

test("incomplete statutory source facts leave the draft discount breakdown pending without guessed rates or amounts", async () => {
	const page = await prepareBeneficiaryInvoice({ taxes: [] })
	await verifyStatutoryContext(page)
	const breakdown = discountBreakdown(page)
	assert.ok(breakdown)
	assert.match(text(breakdown), /verify the original VAT treatment/)
	assert.deepEqual(discountBreakdownValues(breakdown, "statutory"), [])
	assert.doesNotMatch(text(breakdown), /12%|20%|₱/)
	assert.equal(page.writes.length, 0)
})

function savedAutomaticDiscountInvoice(overrides = {}) {
	return mixedVatInvoice({
		customerId: 41,
		customerName: directoryCustomerA.name,
		customerTin: directoryCustomerA.tin,
		customerAddress: directoryCustomerA.address,
		beneficiaryIdType: "pwd",
		beneficiaryIdNo: "PWD-SAVED",
		oscaPwdIdNo: "PWD-SAVED",
		discountBeneficiaryName: "Recorded beneficiary",
		discountBeneficiaryAddress: "Recorded address",
		grossAmount: "112.00",
		discountAmount: "32.00",
		scPwdDiscount: "20.00",
		withholdingTax: "0.00",
		vatableAmount: "0.00",
		outputVatAmount: "0.00",
		vatExemptAmount: "80.00",
		zeroRatedAmount: "0.00",
		netAmount: "80.00",
		totalAmountDue: "80.00",
		balanceDue: "80.00",
		lineItems: [
			{
				...numberedInvoice.lineItems[0],
				description: "Saved eligible line",
				taxConfigId: 2,
				taxType: "vat_exempt",
				unitPrice: "112.00",
				discountAmount: "32.00",
				netAmount: "80.00",
				vatAmount: "0.00",
			},
		],
		statutoryDiscountBreakdown: [
			{
				lineNo: 1,
				description: "Saved eligible line",
				discountRate: "0.2000",
				discountBase: "100.00",
				discountAmount: "20.00",
				vatExemptionRate: "0.120000",
				vatExemptionAmount: "12.00",
			},
		],
		...overrides,
	})
}

function invoicePreviewData(invoice, overrides = {}) {
	return {
		invoiceNo: invoice.invoiceNo,
		sellerVatRegistrationType: invoice.sellerVatRegistrationType,
		beneficiaryIdType: invoice.beneficiaryIdType,
		beneficiaryIdNo: invoice.beneficiaryIdNo,
		oscaPwdIdNo: invoice.oscaPwdIdNo,
		statutoryDiscountBreakdown: invoice.statutoryDiscountBreakdown,
		lineItems: invoice.lineItems,
		payments: [],
		summary: {
			grandTotal: invoice.netAmount,
			balanceDue: invoice.balanceDue,
			subtotal: invoice.grossAmount,
			discountTotal: invoice.discountAmount,
			scPwdDiscount: invoice.scPwdDiscount,
		},
		...overrides,
	}
}

test("reopening a saved automatic discount restores only its recorded original VAT rate and submits no editable breakdown", async () => {
	const invoice = savedAutomaticDiscountInvoice()
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		customers: [directoryCustomerA],
		taxes: [
			...mixedVatTaxes.filter(tax => tax.id !== "1"),
			{ id: "1", code: "CHANGED", name: "Current VAT changed", taxType: "vatable", rate: "0.30" },
		],
		templateSettings: { sellerVatRegistrationType: "vat" },
		onUpdate: async payload => Object.assign(invoice, payload),
		onPost: async () => Object.assign(invoice, { postingStatus: "posted" }),
	})
	await page.edit()
	assert.equal(page.draft().lineItems[0].vatExemptionRate, "0.120000")
	assert.equal(page.preview().props.receipt.totalAmountDue, 80)
	assert.equal(
		page.preview().props.receipt.statutoryDiscountBreakdown[0].vatExemptionRate,
		"0.120000"
	)
	assert.deepEqual(discountBreakdownValues(discountBreakdown(page), "statutory"), [
		["₱100.00", "20%", "₱20.00", "12%", "₱12.00"],
	])
	await page.submit("Save & Post")
	const saved = page.writes.find(write => write.kind === "update")
	assert.ok(saved)
	assert.equal(saved.payload.lineItems[0].vatExemptionRate, undefined)
	assert.equal(Object.hasOwn(saved.payload, "statutoryBenefitVerification"), false)
	assert.equal(saved.payload.lineItems[0].discountAmount, "32.00")
	assert.equal(Object.hasOwn(saved.payload, "statutoryDiscountBreakdown"), false)
})

test("a saved exemption amount with an unrecorded original VAT rate stays unconfirmed when reopened", async () => {
	const invoice = savedAutomaticDiscountInvoice()
	invoice.statutoryDiscountBreakdown[0].vatExemptionRate = null
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		taxes: mixedVatTaxes,
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	await page.edit()
	assert.equal(page.draft().lineItems[0].vatExemptionRate, undefined)
	assert.equal(page.draft().benefitMode, "recorded")
	assert.deepEqual(discountBreakdownValues(discountBreakdown(page), "statutory"), [
		["₱100.00", "20%", "₱20.00", "Rate not recorded", "₱12.00"],
	])
	assert.equal(page.writes.length, 0)
})

function statutoryItem(categoryCodes, overrides = {}) {
	return {
		id: "901",
		sku: "BENEFIT-901",
		name: "Reviewed covered item",
		description: "Reviewed covered item",
		type: "Product",
		unit: "unit",
		unitPrice: "1120.00",
		status: "Active",
		taxCode: "VAT12 - VAT 12%",
		discountable: "No",
		statutoryDiscountClassification:
			categoryCodes === null
				? null
				: {
						version: 1,
						categoryCodes,
						evidence: "Coverage reviewed against supporting product documents",
						reviewedById: "catalog-reviewer",
						reviewedAt: "2026-11-28T01:00:00Z",
					},
		...overrides,
	}
}

async function setCheckbox(page, id, checked = true) {
	const control = page.nodes().find(node => node.props.id === id && node.props.onChange)
	assert.ok(control, `${id} verification control exists`)
	control.props.onChange({ target: { checked } })
	page.render()
	await page.flush()
}

async function verifyStatutoryContext(page, { type, weeklyAmount = "2500.00" } = {}) {
	if (type || !page.draft().beneficiaryIdType)
		await page.select("invoice-beneficiary-id-type", type || "pwd")
	if (!page.draft().beneficiaryIdNo.trim())
		page.input("invoice-beneficiary-id-number", "VERIFIED-0001")
	await setPwdDiscount(page, true)
	await setCheckbox(page, "invoice-benefit-identity-verified")
	await setCheckbox(page, "invoice-benefit-personal-use-verified")
	page.input("invoice-benefit-evidence-reference", "Verified documents / transaction reference")
	for (const id of [
		"invoice-benefit-sc-pwd-documents",
		"invoice-benefit-bnpc-booklet",
		"invoice-benefit-bnpc-requirements",
		"invoice-benefit-solo-booklet",
		"invoice-benefit-naac-booklet",
		"invoice-benefit-naac-equipment",
		"invoice-benefit-mov-entitlement",
		"invoice-benefit-mov-dependent",
		"invoice-benefit-lpg-no-previous",
	]) {
		if (page.nodes().some(node => node.props.id === id)) await setCheckbox(page, id)
	}
	for (const [id, value] of [
		["invoice-benefit-bnpc-remaining", weeklyAmount],
		["invoice-benefit-kerosene-remaining", "2.00"],
		["invoice-benefit-solo-annual-income", "100000.00"],
		["invoice-benefit-solo-child-birth-date", "2024-01-01"],
	]) {
		if (page.nodes().some(node => node.props.id === id)) page.input(id, value)
	}
	page.render()
	await page.flush()
}

async function selectCatalogLine(page, index, name) {
	const row = page
		.nodes()
		.find(
			node =>
				node.type === "TableRow" &&
				nodes(node).some(child => child.props.id === `invoice-line-${index}-articles`)
		)
	assert.ok(row)
	const item = nodes(row).find(node => node.type === "CommandItem" && text(node) === name)
	assert.ok(item, `${name} is available on line ${index + 1}`)
	item.props.onSelect()
	page.render()
	await page.flush()
}

async function addCatalogLine(page, index, name) {
	page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "Add line item")
		.props.onClick()
	page.render()
	await page.flush()
	await selectCatalogLine(page, index, name)
	page.input(`invoice-line-${index}-quantity`, "1")
}

test("verified SC/PWD benefits affect only reviewed eligible lines while other items retain VAT and CWT stays separate", async () => {
	const items = [
		statutoryItem(["sc_pwd_20"]),
		statutoryItem([], { id: "902", name: "Reviewed not eligible" }),
		statutoryItem(null, { id: "903", name: "Unclassified ordinary item" }),
	]
	const page = await prepareBeneficiaryInvoice({ items })
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "1120.00")
	page.input("invoice-line-0-discount", "0.00")
	await addCatalogLine(page, 1, items[1].name)
	await addCatalogLine(page, 2, items[2].name)
	await verifyStatutoryContext(page)
	const receipt = page.preview().props.receipt
	assert.equal(receipt.netAmount, 3040)
	assert.equal(receipt.totalAmountDue, 3035)
	assert.equal(receipt.outputVat, 240)
	assert.equal(receipt.taxTreatment, "mixed")
	assert.equal(receipt.statutoryDiscountBreakdown.length, 1)
	assert.equal(receipt.statutoryDiscountBreakdown[0].policyCode, "sc_pwd_20")
	assert.equal(receipt.statutoryDiscountBreakdown[0].discountAmount, "200.00")
	assert.deepEqual(
		Array.from(receipt.lineItems, line => line.taxType),
		["vat_exempt", "vatable", "vatable"]
	)
	assert.match(
		text(
			page.nodes().find(node => node.props["data-testid"] === "invoice-line-1-benefit-decision")
		),
		/not covered|no eligible/
	)
	assert.match(
		text(
			page.nodes().find(node => node.props["data-testid"] === "invoice-line-2-benefit-decision")
		),
		/classif/i
	)
	assert.ok(page.draft().lineItems.every(line => line.taxConfigId === "1"))
	await page.submit("Create & Post Invoice")
	const saved = page.writes.find(write => write.kind === "create")
	assert.ok(saved)
	assert.deepEqual(
		Array.from(saved.payload.lineItems, line => line.discountAmount),
		["0.00", "0.00", "0.00"]
	)
	assert.deepEqual(
		Array.from(saved.payload.lineItems, line => line.taxConfigId),
		[1, 1, 1]
	)
	assert.equal(Object.hasOwn(saved.payload, "statutoryDiscountBreakdown"), false)
	assert.equal(saved.payload.withholdingTax, "5.00")
})

test("whole-line companion exclusion retains the ordinary tax and price without applying a benefit", async () => {
	const page = await prepareBeneficiaryInvoice()
	const before = receiptAmountSnapshot(page.preview().props.receipt)
	await verifyStatutoryContext(page)
	await setCheckbox(page, "invoice-line-0-exclude-benefit")
	assert.deepEqual(receiptAmountSnapshot(page.preview().props.receipt), before)
	assert.deepEqual(Array.from(page.preview().props.receipt.statutoryDiscountBreakdown), [])
	assert.match(
		text(
			page.nodes().find(node => node.props["data-testid"] === "invoice-line-0-benefit-decision")
		),
		/exclud/i
	)
	await page.submit("Create & Post Invoice")
	assert.equal(
		page.writes.find(write => write.kind === "create").payload.lineItems[0]
			.excludeFromStatutoryBenefit,
		true
	)
})

test("an ordinary promotion that wins does not consume BNPC allowance needed by the next eligible line", async () => {
	const items = [
		statutoryItem(["bnpc_general_5"]),
		statutoryItem(["bnpc_general_5"], { id: "902", name: "Second covered basic item" }),
	]
	const page = await prepareBeneficiaryInvoice({ items })
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "1120.00")
	page.input("invoice-line-0-discount", "200.00")
	page.input("invoice-withholding-tax", "0.00")
	await addCatalogLine(page, 1, items[1].name)
	await verifyStatutoryContext(page, { weeklyAmount: "1120.00" })
	const receipt = page.preview().props.receipt
	assert.equal(receipt.totalAmountDue, 1984)
	assert.equal(receipt.statutoryDiscountBreakdown.length, 1)
	const proof = receipt.statutoryDiscountBreakdown[0]
	assert.equal(proof.lineNo, 2)
	assert.equal(proof.discountRate, "0.05")
	assert.equal(proof.discountAmount, "56.00")
	assert.equal(proof.capEligibleAmount, "1120.00")
	assert.equal(proof.vatExemptionAmount, "0.00")
	assert.equal(proof.discountBasis, "retail_price")
	assert.match(
		text(
			page.nodes().find(node => node.props["data-testid"] === "invoice-line-0-benefit-decision")
		),
		/promotion.*retained/
	)
	assert.match(text(discountBreakdown(page)), /Eligible Retail Price/)
	assert.equal(page.draft().lineItems[0].discountAmount, "200.00")
})

for (const [type, category, due, vat, discount] of [
	["national_athlete_coach", "naac_20", 920, 120, "200.00"],
	["solo_parent", "solo_parent_child_goods_10", 900, 0, "100.00"],
	["medal_of_valor_awardee", "mov_20", 896, 96, "224.00"],
	["medal_of_valor_dependent", "mov_20", 896, 96, "224.00"],
]) {
	test(`reviewed ${type} items use the verified programme's own discount and VAT treatment`, async () => {
		const page = await prepareBeneficiaryInvoice({ items: [statutoryItem([category])] })
		page.input("invoice-line-0-quantity", "1")
		page.input("invoice-line-0-unit-price", "1120.00")
		page.input("invoice-line-0-discount", "0.00")
		page.input("invoice-withholding-tax", "0.00")
		await verifyStatutoryContext(page, { type })
		const receipt = page.preview().props.receipt
		assert.equal(receipt.totalAmountDue, due)
		assert.equal(receipt.outputVat, vat)
		assert.equal(receipt.statutoryDiscountBreakdown[0].policyCode, category)
		assert.equal(receipt.statutoryDiscountBreakdown[0].discountAmount, discount)
		assert.equal(receipt.lineItems[0].taxType, type === "solo_parent" ? "vat_exempt" : "vatable")
		assert.equal(
			text(
				page
					.nodes()
					.find(node => node.props["data-testid"] === "invoice-line-0-effective-tax-treatment")
			),
			`Effective tax treatment: ${type === "solo_parent" ? "VAT Exempt" : "VATable"}`
		)
		assert.equal(
			receipt.statutoryDiscountBreakdown[0].vatExemptionAmount,
			type === "solo_parent" ? "120.00" : "0.00"
		)
		const inline = page
			.nodes()
			.find(node => node.props["data-testid"] === "invoice-line-0-benefit-amounts")
		assert.ok(inline)
		if (type === "solo_parent") assert.match(text(inline), /VAT exemption: 120\.00/)
		else assert.doesNotMatch(text(inline), /VAT exemption:/)
		await page.submit("Create & Post Invoice")
		const saved = page.writes.find(write => write.kind === "create")
		assert.ok(saved)
		assert.equal(saved.payload.beneficiaryIdType, type)
		assert.equal(saved.payload.lineItems[0].discountAmount, "0.00")
		assert.equal(saved.payload.lineItems[0].taxConfigId, 1)
		assert.equal(saved.payload.statutoryBenefitVerification.identityVerified, true)
		assert.equal(saved.payload.oscaPwdIdNo, undefined)
		assert.equal(Object.hasOwn(saved.payload.statutoryBenefitVerification, "verifiedById"), false)
	})
}

test("missing programme verification blocks only the requested benefit save and ordinary invoicing remains available", async () => {
	const page = await prepareBeneficiaryInvoice({
		items: [statutoryItem(["solo_parent_child_goods_10"])],
	})
	await verifyStatutoryContext(page, { type: "solo_parent" })
	await setCheckbox(page, "invoice-benefit-solo-booklet", false)
	await page.submit("Create & Post Invoice")
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /booklet/i)
	await setPwdDiscount(page, false)
	await page.submit("Create & Post Invoice")
	const saved = page.writes.find(write => write.kind === "create")
	assert.ok(saved)
	assert.equal(saved.payload.statutoryBenefitVerification, null)
	assert.equal(saved.payload.scPwdDiscount, "0.00")
})

test("leaving recorded mode requires explicit original-source review before clearing benefits", async () => {
	const invoice = savedAutomaticDiscountInvoice()
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		taxes: mixedVatTaxes,
		customers: [directoryCustomerA],
		templateSettings: { sellerVatRegistrationType: "vat" },
		onUpdate: async payload => Object.assign(invoice, payload),
		onPost: async () => Object.assign(invoice, { postingStatus: "posted" }),
	})
	await page.edit()
	const before = page.preview().props.receipt.totalAmountDue
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "999.00")
	assert.equal(page.draft().lineItems[0].unitPrice, "112.00")
	assert.equal(page.preview().props.receipt.totalAmountDue, before)
	page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "Review without statutory benefits")
		.props.onClick()
	page.render()
	await page.flush()
	assert.equal(page.draft().benefitMode, "none")
	assert.equal(page.draft().lineItems[0].taxConfigId, "")
	await page.submit("Save & Post")
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /Review and confirm the original prices/)
	await page.select("invoice-tax-treatment", "1")
	await setCheckbox(page, "invoice-benefit-ordinary-inputs-reviewed")
	await page.submit("Save & Post")
	const saved = page.writes.find(write => write.kind === "update")
	assert.ok(saved)
	assert.equal(saved.payload.statutoryBenefitVerification, null)
	assert.equal(saved.payload.statutoryBenefitClearConfirmed, true)
	assert.equal(saved.payload.lineItems[0].discountAmount, "0.00")
	assert.equal(saved.payload.lineItems[0].taxConfigId, 1)
})

test("an explicit benefit request requires a beneficiary ID even when the ordinary sale itself is valid", async () => {
	const page = await prepareBeneficiaryInvoice()
	await setPwdDiscount(page, true)
	await page.submit("Create & Post Invoice")
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /beneficiary identification type.*ID number/)
	await setPwdDiscount(page, false)
	await page.submit("Create & Post Invoice")
	assert.ok(page.writes.find(write => write.kind === "create"))
})

test("recorded benefit inputs retain their saved tax facts when the current company registration and catalog have changed", async () => {
	const invoice = savedAutomaticDiscountInvoice()
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		taxes: dualExemptionTaxes,
		items: [statutoryItem(null, { unitPrice: "9999.00" })],
		customers: [directoryCustomerA],
		templateSettings: { sellerVatRegistrationType: "non_vat" },
	})
	await page.edit()
	assert.equal(page.draft().benefitMode, "recorded")
	assert.equal(page.draft().priceBasis, "inclusive")
	assert.equal(page.draft().taxConfigId, "2")
	assert.equal(page.draft().lineItems[0].taxConfigId, "2")
	assert.equal(page.draft().lineItems[0].unitPrice, "112.00")
	assert.equal(page.draft().lineItems[0].discountAmount, "32.00")
	assert.equal(page.preview().props.receipt.sellerVatRegistrationType, "vat")
	assert.equal(page.preview().props.receipt.totalAmountDue, 80)
	page.refresh()
	await page.flush()
	assert.equal(page.draft().priceBasis, "inclusive")
	assert.equal(page.draft().lineItems[0].discountAmount, "32.00")
	assert.equal(page.preview().props.receipt.totalAmountDue, 80)
	assert.equal(page.writes.length, 0)
})

test("unused programme contexts are omitted and unclassified items keep ordinary invoicing available", async () => {
	for (const [type, categories] of [
		["pwd", ["sc_pwd_20", "bnpc_general_5"]],
		["solo_parent", null],
	]) {
		const page = await prepareBeneficiaryInvoice({ items: [statutoryItem(categories)] })
		await verifyStatutoryContext(page, { type })
		await page.submit("Create & Post Invoice")
		const saved = page.writes.find(write => write.kind === "create")
		assert.ok(saved)
		assert.equal(Object.hasOwn(saved.payload.statutoryBenefitVerification, "bnpc"), false)
		assert.equal(Object.hasOwn(saved.payload.statutoryBenefitVerification, "soloParent"), false)
		assert.equal(saved.payload.scPwdDiscount, type === "pwd" ? "20.00" : "0.00")
	}
})

test("BNPC help states the retail discount and weekly conditions while a partial allowance can cover one eligible kind", async () => {
	const page = await prepareBeneficiaryInvoice({ items: [statutoryItem(["bnpc_general_5"])] })
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "1120.00")
	page.input("invoice-line-0-discount", "0.00")
	page.input("invoice-withholding-tax", "0.00")
	await verifyStatutoryContext(page, { weeklyAmount: "1000.00" })
	const section = page
		.nodes()
		.find(node => node.props["data-testid"] === "bnpc-benefit-verification")
	assert.ok(section)
	assert.match(text(section), /5% discount on the retail price, with no VAT exemption/)
	assert.match(text(section), /₱2,500 in eligible purchases and ₱125 in total discount/)
	assert.match(text(section), /Unused allowance does not carry over/)
	assert.match(text(section), /BMBE establishments and CDA-registered cooperatives are excluded/)
	assert.match(
		text(section),
		/When the full ₱2,500 weekly allowance is used, verify at least four kinds/
	)
	assert.match(text(section), /purchase booklet.*SC\/PWD ID/)
	const keroseneFields = benefitVerificationFields.StatutoryBenefitVerificationFields({
		value: benefitForm.emptyStatutoryBenefitVerification(),
		beneficiaryType: "pwd",
		categoryCodes: ["bnpc_kerosene_5"],
		onChange() {},
	})
	assert.equal(
		text(
			nodes(keroseneFields).find(
				node => node.type === "Label" && node.props.htmlFor === "invoice-benefit-kerosene-remaining"
			)
		),
		"Remaining Monthly Kerosene Allowance (litres)"
	)
	const receipt = page.preview().props.receipt
	assert.equal(receipt.totalAmountDue, 1070)
	assert.equal(receipt.statutoryDiscountBreakdown.length, 1)
	assert.equal(receipt.statutoryDiscountBreakdown[0].discountBasis, "retail_price")
	assert.equal(receipt.statutoryDiscountBreakdown[0].discountRate, "0.05")
	assert.equal(receipt.statutoryDiscountBreakdown[0].discountAmount, "50.00")
	assert.equal(receipt.statutoryDiscountBreakdown[0].vatExemptionAmount, "0.00")
	assert.equal(receipt.taxTreatment, "vatable")
	assert.equal(receipt.lineItems[0].taxType, "vatable")
	assert.ok(receipt.outputVat > 0)
	assert.doesNotMatch(
		text(page.nodes().find(node => node.props["data-testid"] === "invoice-line-0-benefit-amounts")),
		/VAT exemption:/
	)
	page.input("invoice-discount-card-name", "Verified buyer")
	page.input("invoice-discount-card-address", "Verified address")
	await page.submit("Create & Post Invoice")
	const saved = page.writes.find(write => write.kind === "create")
	assert.ok(saved, "partial allowance is not subjected to a blanket four-line/kind gate")
	assert.equal(saved.payload.statutoryBenefitVerification.bnpc.remainingWeeklyAmount, "1000.00")
	assert.equal(saved.payload.lineItems.length, 1)
})

test("server-adjusted BNPC discount allowance is stripped from editable and submitted verification", () => {
	const saved = {
		...benefitForm.emptyStatutoryBenefitVerification(),
		verifiedById: "prior-user",
		verifiedAt: "2026-11-28T00:00:00Z",
		policyVersion: "old-policy",
	}
	saved.bnpc = {
		...saved.bnpc,
		remainingWeeklyAmount: "1000.00",
		remainingWeeklyDiscountAmount: "0.01",
	}
	const editable = benefitForm.editableStatutoryBenefitVerification(saved)
	assert.equal(Object.hasOwn(editable, "verifiedById"), false)
	assert.equal(Object.hasOwn(editable.bnpc, "remainingWeeklyDiscountAmount"), false)
	assert.equal(editable.bnpc.remainingWeeklyAmount, "1000.00")
	const payload = benefitForm.statutoryBenefitVerificationPayload(saved, "pwd", ["bnpc_general_5"])
	assert.equal(Object.hasOwn(payload, "verifiedById"), false)
	assert.equal(Object.hasOwn(payload.bnpc, "remainingWeeklyDiscountAmount"), false)
	assert.equal(payload.bnpc.remainingWeeklyAmount, "1000.00")
})

test("regular invoice discounts distinguish the entered VAT-inclusive amount from the net VAT deduction", async () => {
	const page = await prepareBeneficiaryInvoice()
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "1120.00")
	page.input("invoice-line-0-discount", "112.00")
	page.input("invoice-withholding-tax", "0.00")
	const receipt = page.preview().props.receipt
	assert.equal(receipt.totalAmountDue, 1008)
	assert.equal(receipt.outputVat, 108)
	assert.equal(receipt.discountAmount, 112)
	assert.equal(receipt.discountBase, 100)
	assert.match(
		text(
			page.nodes().find(node => node.props["data-testid"] === "invoice-line-0-ordinary-discount")
		),
		/Line discount: 112\.00/
	)
	const totals = page.nodes().find(node => node.props["data-testid"] === "sales-invoice-totals")
	assert.match(text(totals), /Line Discounts \(net of VAT\)/)
	assert.equal(
		page.nodes().some(node => node.props["data-testid"] === "invoice-line-0-benefit-amounts"),
		false
	)
	assert.equal(page.writes.length, 0)
})

for (const [type, category] of [
	["pwd", "sc_pwd_20"],
	["senior_citizen", "sc_pwd_20"],
	["solo_parent", "solo_parent_child_goods_10"],
]) {
	test(`a higher regular promotion for ${type} is labeled by its actual source while retaining verified VAT exemption`, async () => {
		const page = await prepareBeneficiaryInvoice({ items: [statutoryItem([category])] })
		page.input("invoice-line-0-quantity", "1")
		page.input("invoice-line-0-unit-price", "1120.00")
		page.input("invoice-line-0-discount", "500.00")
		page.input("invoice-withholding-tax", "0.00")
		await verifyStatutoryContext(page, { type })
		const receipt = page.preview().props.receipt
		assert.equal(receipt.totalAmountDue, 553.57)
		assert.equal(receipt.outputVat, 0)
		const proof = receipt.statutoryDiscountBreakdown[0]
		assert.equal(proof.discountSource, "regular_promotion")
		assert.equal(proof.discountRate, null)
		assert.equal(proof.discountAmount, "446.43")
		assert.equal(proof.vatExemptionAmount, "120.00")
		assert.deepEqual(discountBreakdownValues(discountBreakdown(page), "statutory"), [
			["₱1,000.00", "Rate not recorded", "₱446.43", "12%", "₱120.00"],
		])
		assert.match(text(discountBreakdown(page)), /Regular promotional discount/)
		const inline = page
			.nodes()
			.find(node => node.props["data-testid"] === "invoice-line-0-benefit-amounts")
		assert.match(text(inline), /Regular promotional discount: 446\.43/)
		assert.match(text(inline), /VAT exemption: 120\.00/)
		assert.doesNotMatch(text(inline), /Statutory discount:/)
		assert.match(
			text(
				page.nodes().find(node => node.props["data-testid"] === "invoice-line-0-benefit-decision")
			),
			/higher regular promotion.*VAT exemption is retained/
		)
	})
}

test("unconfigured VAT previews leave line classification unknown while explicitly selected VATable zero sales stay VATable", async () => {
	for (const price of ["0.00", "112.00"]) {
		const page = await mount({
			series: salesSeries,
			templateSettings: { sellerVatRegistrationType: "vat" },
		})
		await page.create()
		page.input("invoice-line-0-quantity", "1")
		page.input("invoice-line-0-unit-price", price)
		assert.equal(page.preview().props.receipt.lineItems[0].taxType, null)
		assert.equal(
			text(
				page
					.nodes()
					.find(node => node.props["data-testid"] === "invoice-line-0-effective-tax-treatment")
			),
			"Effective tax treatment: Review tax treatment"
		)
		assert.equal(page.writes.length, 0)
	}
	const page = await mount({
		series: salesSeries,
		taxes: mixedVatTaxes,
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	await page.create()
	await page.select("invoice-tax-treatment", "1")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "0.00")
	assert.equal(page.preview().props.receipt.lineItems[0].vatAmount, 0)
	assert.equal(page.preview().props.receipt.lineItems[0].taxType, "vatable")
	assert.equal(
		text(
			page
				.nodes()
				.find(node => node.props["data-testid"] === "invoice-line-0-effective-tax-treatment")
		),
		"Effective tax treatment: VATable"
	)
})

test("View keeps BIR status and other workflow panels outside the saved invoice document", async () => {
	const invoice = mixedVatInvoice({ status: "posted", postingStatus: "posted" })
	const original = JSON.stringify(invoice)
	const page = await mount({ invoices: [invoice] })
	assert.equal(
		page.nodes().some(node => node.type === "BirEisStatusPanel"),
		false
	)
	await openSavedInvoice(page)
	assertDocumentOnlyView(page, invoice.id)
	assert.equal(JSON.stringify(invoice), original)
	assert.equal(page.writes.length, 0)
})

test("reopened offline invoices keep the provisional reference, original capture time and server serial separate", async () => {
	const invoice = mixedVatInvoice({
		invoiceNo: "000042",
		primaryDocumentNo: "000042",
		offlineReference: "OFF-20261128-153045123-E4F156D2657C4B0180A9B49A8D0A1320",
		offlineCreatedAt: "2026-11-28T07:30:45.123Z",
		offlineProvisionalNumber: "000017",
		finalNumber: "000042",
	})
	const editPage = await mount({ invoices: [invoice], series: salesSeries, taxes: mixedVatTaxes })
	await editPage.edit()
	assert.equal(editPage.preview().props.receipt.offlineReference, invoice.offlineReference)
	assert.equal(editPage.preview().props.receipt.offlineCreatedAt, invoice.offlineCreatedAt)
	assert.equal(editPage.preview().props.receipt.documentNo, "000042")
})

test("older offline invoice transaction references do not invent capture metadata or replace the issued serial", async () => {
	const invoice = mixedVatInvoice({
		invoiceNo: "000099",
		primaryDocumentNo: "000099",
		transactionNo: "OFFLINE-e4f156d2-657c-4b01-80a9-b49a8d0a1320",
		offlineReference: null,
		offlineCreatedAt: null,
	})
	const page = await mount({ invoices: [invoice] })
	await openSavedInvoice(page)
	assert.equal(
		page.nodes().find(node => node.props["data-testid"] === "saved-invoice-offline-provenance"),
		undefined
	)
	assert.equal(invoice.invoiceNo, "000099")
	assert.equal(page.writes.length, 0)
})

test("recorded benefit editor keeps its saved effective classification rather than the current tax directory", async () => {
	const invoice = savedAutomaticDiscountInvoice()
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		taxes: [{ id: "2", code: "CHANGED", name: "Now VATable", taxType: "vatable", rate: "0.12" }],
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	await page.edit()
	assert.equal(page.draft().benefitMode, "recorded")
	assert.equal(page.preview().props.receipt.lineItems[0].taxType, "vat_exempt")
	assert.equal(
		text(
			page
				.nodes()
				.find(node => node.props["data-testid"] === "invoice-line-0-effective-tax-treatment")
		),
		"Effective tax treatment: VAT Exempt"
	)
	assert.equal(page.preview().props.receipt.totalAmountDue, 80)
	assert.equal(page.writes.length, 0)
})

test("posted unpaid invoices are labeled Posted while paid invoices retain Paid and compatible filtering", async () => {
	const page = await mount({
		invoices: [
			{ ...numberedInvoice, status: "posted", postingStatus: "posted", paymentStatus: "unpaid" },
			{
				...numberedInvoice,
				id: 129,
				status: "paid",
				postingStatus: "posted",
				paymentStatus: "paid",
			},
		],
	})
	let statuses = page
		.nodes()
		.filter(node => node.type === "TableCell" && node.props["data-label"] === "Status")
	assert.deepEqual(statuses.map(text), ["posted", "paid"])
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceReportPanel"),
		false
	)
	assert.equal(
		text(page.nodes().find(node => node.type === "SelectItem" && node.props.value === "submitted")),
		"posted"
	)
	await page.select("sales-invoice-status", "submitted")
	statuses = page
		.nodes()
		.filter(node => node.type === "TableCell" && node.props["data-label"] === "Status")
	assert.deepEqual(statuses.map(text), ["posted"])
	assert.equal(page.invoiceListInputs.at(-1).status, undefined)
})

test("an atomic create failure keeps the unsaved invoice open with its input and error available for retry", async () => {
	let attempts = 0
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA],
		onCreate: async payload => {
			attempts++
			if (attempts === 1) throw new Error("The invoice could not be posted; no invoice was saved.")
			return { ...numberedInvoice, ...payload, status: "paid", postingStatus: "posted" }
		},
	})
	await page.create()
	page.input("invoice-customer-name", directoryCustomerA.name)
	page.input("invoice-line-0-articles", "Keep entered invoice")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.submit("Create & Post Invoice")
	assert.equal(page.editorOpen(), true)
	assert.match(page.text(), /no invoice was saved/)
	assert.equal(page.draft().lineItems[0].description, "Keep entered invoice")
	assert.equal(
		page.nodes().some(node => node.type === "Button" && text(node) === "Save & Post"),
		false
	)
	await page.submit("Create & Post Invoice")
	assert.equal(page.editorOpen(), false)
	assert.equal(attempts, 2)
	assert.equal(
		page.writes.filter(write => write.kind === "update" || write.kind === "post").length,
		0
	)
})

test("an unconfirmed invoice creation keeps the entered invoice open and never resubmits while the list is refreshed", async () => {
	const invoices = []
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA],
		invoices,
		onCreate: async payload => {
			// The server committed the invoice, but the client did not receive its response.
			invoices.push({
				...numberedInvoice,
				...payload,
				id: 129,
				invoiceNo: "000129",
				primaryDocumentNo: "000129",
				status: "paid",
				postingStatus: "posted",
			})
			throw new Error(
				"The invoice creation outcome could not be confirmed. Refresh the invoice list before creating another invoice."
			)
		},
	})
	await page.create()
	page.input("invoice-customer-name", directoryCustomerA.name)
	page.input("invoice-line-0-articles", "Preserve after lost response")
	page.input("invoice-line-0-quantity", "2")
	page.input("invoice-line-0-unit-price", "125")
	const entered = JSON.stringify(page.draft())
	await page.submit("Create & Post Invoice")
	assert.equal(page.editorOpen(), true)
	assert.equal(JSON.stringify(page.draft()), entered)
	assert.match(
		page.text(),
		/outcome could not be confirmed.*Refresh the invoice list before creating another invoice/
	)
	await page.flush()
	assert.equal(page.writes.filter(write => write.kind === "create").length, 1)
	page.refresh()
	await page.flush()
	assert.match(page.text(), /000129/, "the confirmed server record remains available for review")
	assert.equal(page.editorOpen(), true)
	assert.equal(JSON.stringify(page.draft()), entered)
	assert.equal(page.writes.filter(write => write.kind === "create").length, 1)
	assert.equal(
		page.writes.filter(write => write.kind === "post" || write.kind === "update").length,
		0
	)
})

test("a new invoice starts blank and prices inclusive VAT only after the user enters a line", async () => {
	const catalogItem = {
		id: "catalog-1",
		name: "Sample Widget",
		sku: "SAMPLE-WIDGET",
		description: "Demo catalog item",
		type: "Product",
		status: "Active",
		unit: "pc",
		unitPrice: "112.00",
		taxCode: "VAT",
	}
	const page = await mount({
		series: salesSeries,
		customers: [directoryCustomerA],
		items: [catalogItem],
		taxes: [{ id: "vat", code: "VAT", name: "VAT 12%", taxType: "vatable", rate: "0.12" }],
		templateSettings: { sellerVatRegistrationType: "vat" },
	})
	await page.create()
	const draft = page.draft()
	assert.equal(draft.customerId, "")
	assert.equal(draft.customerName, "")
	assert.equal(draft.productServiceId, "")
	assert.equal(draft.productServiceName, "")
	assert.equal(draft.description, "")
	assert.equal(draft.quantity, "")
	assert.equal(draft.unitPrice, "")
	assert.equal(draft.discountAmount, "")
	assert.equal(draft.priceBasis, "inclusive")
	assert.equal(draft.taxConfigId, "")
	assert.match(draft.transactionDate, /^\d{4}-\d{2}-\d{2}$/)
	assert.equal(draft.lineItems.length, 1)
	assert.equal(draft.lineItems[0].productServiceId, "")
	assert.equal(draft.lineItems[0].productServiceName, "")
	assert.equal(draft.lineItems[0].description, "")
	assert.equal(draft.lineItems[0].quantity, "")
	assert.equal(draft.lineItems[0].unit, "")
	assert.equal(draft.lineItems[0].unitPrice, "")
	assert.equal(draft.lineItems[0].discountAmount, "")
	assert.equal(
		page.nodes().find(node => node.props.id === "invoice-line-0-quantity").props.value,
		""
	)
	assert.equal(
		page.nodes().find(node => node.props.id === "invoice-line-0-unit-price").props.value,
		""
	)
	const productTrigger = page
		.nodes()
		.find(node => node.type === "Button" && node.props["aria-label"] === "Product line 1")
	assert.equal(text(productTrigger), "Use invoice description only")
	assert.equal(page.preview().props.receipt.documentNo, "000042")
	assert.equal(page.preview().props.receipt.companyId, "test-company")
	assert.equal(page.preview().props.receipt.lineItems.length, 0)
	const emptyHtml = template.buildReceiptDocumentMarkup(
		page.preview().props.receipt,
		template.DEFAULT_RECEIPT_TEMPLATE
	)
	const emptyLines = emptyHtml.match(/<table class="qb-receipt-lines">[\s\S]*?<\/tbody>/)?.[0] ?? ""
	assert.match(emptyLines, /No items entered/)
	assert.doesNotMatch(emptyLines, /Sample Widget|Demo catalog item|Product \/ Service/)
	assert.equal(
		(emptyLines.match(/<tr(?:\s|>)/g) ?? []).length,
		5,
		"one header and four ruled item rows"
	)
	assert.equal((emptyLines.match(/class="qb-receipt-blank-line"/g) ?? []).length, 3)

	page.input("invoice-customer-name", directoryCustomerA.name)
	await page.submit("Create & Post Invoice")
	assert.match(page.text(), /At least one line item is required/)
	assert.equal(page.writes.filter(write => write.kind === "create").length, 0)

	page.input("invoice-line-0-articles", "Entered item")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "112.00")
	const addLine = page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "Add line item")
	addLine.props.onClick()
	page.render()
	const receipt = page.preview().props.receipt
	assert.equal(receipt.lineItems.length, 1)
	assert.equal(receipt.lineItems[0].description, "Entered item")
	assert.equal(receipt.lineItems[0].quantity, 1)
	assert.equal(receipt.lineItems[0].unitPrice, 112)
	assert.equal(receipt.vatableSales, 100)
	assert.equal(receipt.outputVat, 12)
	assert.equal(receipt.amountNetOfVat, 100)
	assert.equal(receipt.totalAmountDue, 112)
	const html = template.buildReceiptDocumentMarkup(receipt, template.DEFAULT_RECEIPT_TEMPLATE)
	const lines = html.match(/<table class="qb-receipt-lines">[\s\S]*?<\/tbody>/)?.[0] ?? ""
	assert.match(lines, /Entered item/)
	assert.equal((lines.match(/<tr>/g) ?? []).length, 2)
	assert.doesNotMatch(lines, /Sample Widget|Product \/ Service|No items entered/)
})

for (const [now, expected] of [
	["2026-12-01T15:59:59.000Z", "2026-12-01"],
	["2026-12-01T16:00:00.000Z", "2026-12-02"],
]) {
	test(`electronic invoice date previews Philippine day ${expected} and cannot be edited`, async () => {
		const page = await mount({ series: salesSeries, now })
		await page.create()
		const field = page.nodes().find(node => node.props.id === "invoice-date")
		assert.equal(field.props.value, expected)
		assert.equal(field.props.readOnly, true)
		assert.equal(field.props.onChange, undefined)
		assert.equal(field.props["aria-describedby"], "invoice-date-help")
		assert.equal(page.preview().props.receipt.transactionDate, expected)
		assert.match(page.text(), /server sets the final date when the electronic invoice is issued/)
		assert.equal(page.writes.length, 0)
	})
}

test("reopening an electronic draft refreshes only its date preview, leaving the issued date to the server", async () => {
	const page = await mount({
		series: salesSeries,
		invoices: [{ ...numberedInvoice, transactionDate: "2025-03-31" }],
		now: "2026-12-01T17:30:00.000Z",
	})
	await page.edit()
	const field = page.nodes().find(node => node.props.id === "invoice-date")
	assert.equal(field.props.readOnly, true)
	assert.equal(field.props.onChange, undefined)
	assert.equal(field.props.value, "2026-12-02")
	assert.equal(page.writes.length, 0)
})

for (const source of ["historical", "paper"]) {
	test(`${source} invoice date preserves the editable original source date`, async () => {
		const page = await mount({
			series: salesSeries,
			invoices: [
				source === "historical"
					? historicalDraft
					: { ...numberedInvoice, transactionDate: "2025-03-31", manualSerial: "PAPER-042" },
			],
			now: "2026-12-01T17:30:00.000Z",
		})
		await page.edit()
		const field = page.nodes().find(node => node.props.id === "invoice-date")
		assert.equal(field.props.value, "2025-03-31")
		assert.equal(field.props.readOnly, false)
		assert.equal(typeof field.props.onChange, "function")
		page.input("invoice-date", "2025-04-01")
		assert.equal(page.draft().transactionDate, "2025-04-01")
		assert.doesNotMatch(
			page.text(),
			/server sets the final date when the electronic invoice is issued/
		)
		assert.equal(page.writes.length, 0)
	})
}

async function previousDayGroupDraft() {
	const allocation = birFunctional.allocateGroupStatutoryDiscount({
		grossVatInclusive: 112,
		vatRate: 0.12,
		headCount: 2,
		mode: "per_person",
		beneficiaries: [{ classification: "pwd", name: "Qualified diner", idNo: "PWD-001" }],
	}).allocation
	assert.ok(allocation)
	const invoice = {
		...numberedInvoice,
		transactionDate: "2026-12-01",
		customerId: 41,
		groupDiscountAllocation: allocation,
		lineItems: [
			{
				...numberedInvoice.lineItems[0],
				productServiceId: 1,
				unitPrice: "112.00",
				netAmount: "112.00",
				vatAmount: "12.00",
			},
		],
	}
	const page = await mount({
		series: salesSeries,
		invoices: [invoice],
		customers: [directoryCustomerA],
		items: [{ id: "1", name: "Meal", type: "Product", status: "Active", isFood: true }],
		taxes: mixedVatTaxes,
		templateSettings: { sellerVatRegistrationType: "vat" },
		now: "2026-12-01T17:30:00.000Z",
		onUpdate: async payload => ({ ...invoice, ...payload, postingStatus: "posted" }),
	})
	await page.edit()
	return page
}

async function reverifyGroupDate(page) {
	const button = page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "Reverify group discount for today")
	assert.ok(button, "an old group draft has a reachable explicit review action")
	assert.equal(button.props.disabled, false)
	button.props.onClick()
	page.render()
	await page.flush()
}

test("a previous-day group draft needs explicit date review before saved beneficiary rows can post", async () => {
	const page = await previousDayGroupDraft()
	assert.equal(page.nodes().find(node => node.props.id === "invoice-date").props.readOnly, true)
	await page.submit("Save & Post")
	assert.equal(page.writes.length, 0, "resending saved rows does not imply fresh group review")
	assert.match(page.text(), /Reverify the shared-bill discount for today's Philippine date/)
	await reverifyGroupDate(page)
	await page.submit("Save & Post")
	const saved = page.writes.find(write => write.kind === "update")
	assert.ok(saved, page.text())
	assert.equal(saved.payload.transactionDate, "2026-12-02")
	assert.equal(saved.payload.groupDiscountReviewedForDate, "2026-12-02")
	assert.equal(saved.payload.groupBeneficiaries[0].idNo, "PWD-001")
})

test("editing reviewed group inputs requires a fresh explicit review for the issuance day", async () => {
	const page = await previousDayGroupDraft()
	await reverifyGroupDate(page)
	assert.match(page.text(), /Group review confirmed for 2026-12-02/)
	page.input("group-head-count", "3")
	await page.flush()
	assert.doesNotMatch(page.text(), /Group review confirmed for/)
	await page.submit("Save & Post")
	assert.equal(page.writes.length, 0)
	assert.match(page.text(), /Reverify the shared-bill discount for today's Philippine date/)
})

const registeredInvoiceBranches = [
	{
		id: "21",
		code: "001",
		seriesCode: "001",
		name: "First issuing branch",
		status: "Active",
		address: "First registered branch address",
		tinBranchSuffix: "98765",
	},
	{
		id: "22",
		code: "002",
		seriesCode: "002",
		name: "Second issuing branch",
		status: "Active",
		address: "Second registered branch address",
		tinBranchSuffix: "042",
	},
]

test("switching issuing branches overrides the template address and uses the registered TIN suffix", async () => {
	const page = await mount({ series: salesSeries, branches: registeredInvoiceBranches })
	await page.create()
	let receipt = page.preview().props.receipt
	assert.equal(receipt.sellerAddress, "First registered branch address")
	assert.equal(receipt.sellerBranchCode, "98765")
	assert.equal(receipt.sellerRegisteredName, "Test Business")
	assert.equal(receipt.sellerTin, "123-456-789-98765")
	assert.ok(
		template
			.buildReceiptDocumentMarkup(receipt, page.preview().props.template)
			.includes("TIN 123-456-789-98765")
	)
	await page.select("invoice-branch", "22")
	receipt = page.preview().props.receipt
	assert.equal(receipt.sellerAddress, "Second registered branch address")
	assert.equal(receipt.branchAddress, "Second registered branch address")
	assert.equal(receipt.sellerBranchCode, "00042")
	assert.notEqual(receipt.sellerBranchCode, "00002", "a series code is not a registered TIN suffix")
	assert.equal(receipt.sellerRegisteredName, "Test Business")
	assert.equal(receipt.sellerTin, "123-456-789-00042")
	assert.ok(
		template
			.buildReceiptDocumentMarkup(receipt, page.preview().props.template)
			.includes("TIN 123-456-789-00042")
	)
	assert.equal(page.writes.length, 0)
})

for (const suffix of ["042", "0042", "00042"]) {
	test(`a registered ${suffix.length}-digit TIN suffix is padded without deriving the branch series code`, async () => {
		const page = await mount({
			series: salesSeries,
			branches: [{ ...registeredInvoiceBranches[0], tinBranchSuffix: suffix }],
		})
		await page.create()
		assert.equal(page.preview().props.receipt.sellerBranchCode, "00042")
	})
}

for (const [label, change] of [
	["missing registered address", { address: " " }],
	["missing registered TIN suffix", { tinBranchSuffix: "" }],
	["invalid registered TIN suffix", { tinBranchSuffix: "BR-21" }],
]) {
	test(`${label} blocks a non-head-office draft preview and save without borrowing company identity`, async () => {
		const page = await mount({
			series: salesSeries,
			branches: [{ ...registeredInvoiceBranches[0], ...change }],
		})
		await page.create()
		assert.equal(
			page.preview(),
			undefined,
			"an incomplete branch cannot render a false head-office PDF"
		)
		assert.ok(
			page.nodes().some(node => node.props["data-testid"] === "invoice-branch-preview-blocked")
		)
		assert.match(
			page.text(),
			/registered address and TIN branch suffix in Branch settings before saving/
		)
		await page.submitBlocked()
		assert.equal(page.editorOpen(), true)
		assert.equal(page.writes.length, 0)
	})
}

for (const code of ["000", "00000"]) {
	test(`head office ${code} may use the company address and head-office TIN suffix`, async () => {
		const page = await mount({
			series: salesSeries,
			branches: [
				{
					...registeredInvoiceBranches[0],
					code,
					seriesCode: "000",
					address: "",
					tinBranchSuffix: "",
				},
			],
		})
		await page.create()
		assert.equal(page.preview().props.receipt.sellerAddress, "Saved business address")
		assert.equal(page.preview().props.receipt.sellerBranchCode, "00000")
		assert.doesNotMatch(
			page.text(),
			/registered address and TIN branch suffix in Branch settings before saving/
		)
	})
}

for (const recordedBenefit of [false, true]) {
	test(`reopened current ${recordedBenefit ? "recorded-benefit" : "ordinary"} draft uses its issuing branch identity`, async () => {
		const invoice = recordedBenefit
			? savedAutomaticDiscountInvoice({ branchId: 21 })
			: mixedVatInvoice({ branchId: 21 })
		const page = await mount({
			series: salesSeries,
			invoices: [invoice],
			branches: registeredInvoiceBranches,
			taxes: mixedVatTaxes,
		})
		await page.edit()
		const receipt = page.preview().props.receipt
		assert.equal(receipt.sellerAddress, "First registered branch address")
		assert.equal(receipt.branchName, "First issuing branch")
		assert.equal(receipt.sellerBranchCode, "98765")
		assert.equal(receipt.sellerRegisteredName, "Test Business")
		assert.equal(receipt.sellerTin, "123-456-789-98765")
		assert.equal(receipt.totalAmountDue, Number(invoice.totalAmountDue))
		assert.equal(page.writes.length, 0)
	})
}

test("only an explicitly legacy branch schema may reuse its saved five-digit registered branch code as the TIN suffix", async () => {
	for (const [branchSeriesReady, code, allowed] of [
		[false, "12345", true],
		[true, "12345", false],
		[undefined, "12345", false],
		[false, "123", false],
	]) {
		const page = await mount({
			series: salesSeries,
			branches: [{ ...registeredInvoiceBranches[0], code, seriesCode: "", tinBranchSuffix: "" }],
			branchSeriesReady,
		})
		await page.create()
		if (allowed) {
			assert.equal(page.preview().props.receipt.sellerBranchCode, "12345")
			assert.equal(page.preview().props.receipt.sellerAddress, "First registered branch address")
		} else {
			assert.equal(page.preview(), undefined)
			await page.submitBlocked()
		}
		assert.equal(page.writes.length, 0)
	}
})

test("a current draft TIN whose company base ends with its branch suffix still prints the full registered TIN", async () => {
	const page = await mount({
		series: salesSeries,
		branches: registeredInvoiceBranches,
		templateSettings: { sellerTin: "123-498-765" },
	})
	await page.create()
	const preview = page.preview()
	assert.equal(preview.props.receipt.sellerTin, "123-498-765-98765")
	assert.ok(
		template
			.buildReceiptDocumentMarkup(preview.props.receipt, preview.props.template)
			.includes("TIN 123-498-765-98765")
	)
	assert.equal(preview.props.template.sellerTin, "123-498-765")
	assert.equal(page.writes.length, 0)
})

test("reopening an incomplete non-head-office draft blocks Save & Post before updating or posting", async () => {
	const page = await mount({
		series: salesSeries,
		invoices: [mixedVatInvoice({ branchId: 21 })],
		branches: [{ ...registeredInvoiceBranches[0], address: "" }],
	})
	await page.edit()
	assert.equal(page.preview(), undefined)
	const save = page.nodes().find(node => node.type === "Button" && text(node) === "Save & Post")
	assert.equal(save.props.disabled, true)
	await save.props.onClick()
	await page.flush()
	assert.equal(page.writes.length, 0)
	assert.equal(page.editorOpen(), true)
	assert.match(
		page.text(),
		/registered address and TIN branch suffix in Branch settings before saving/
	)
})

test("reopening a draft with an unavailable issuing branch blocks its preview and all save requests", async () => {
	const page = await mount({
		series: salesSeries,
		invoices: [mixedVatInvoice({ branchId: 99 })],
		branches: registeredInvoiceBranches,
	})
	await page.edit()
	assert.equal(page.draft().branchId, "99", "a stale branch is not silently changed to head office")
	assert.equal(page.preview(), undefined)
	assert.match(
		page.text(),
		/issuing branch is no longer available.*Choose an active issuing branch/
	)
	const save = page.nodes().find(node => node.type === "Button" && text(node) === "Save & Post")
	assert.equal(save.props.disabled, true)
	await save.props.onClick()
	await page.flush()
	assert.equal(page.writes.length, 0)
	assert.equal(page.editorOpen(), true)
})

test("invalid saved ATP dates do not block current electronic invoice setup or appear in its preview", async () => {
	const page = await mount({
		series: {
			...salesSeries,
			atpNo: "OLD-ATP",
			atpIssuedAt: "not-a-date",
			atpValidUntil: "2024-02-30",
		},
	})
	await page.create()
	const preview = page.preview()
	assert.equal(preview.props.receipt.isElectronicInvoice, true)
	const save = page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "Create & Post Invoice")
	assert.equal(save.props.disabled, false)
	const html = template.buildReceiptDocumentMarkup(preview.props.receipt, preview.props.template)
	assert.doesNotMatch(html, /AUTHORITY TO PRINT|OLD-ATP|not-a-date/)
	assert.ok(html.includes("APPROVED SERIES: 000001 to 000100"))
	assert.equal(page.writes.length, 0)
})

test("a recorded manual paper invoice preview keeps legacy ATP metadata and has no electronic suppression marker", async () => {
	const page = await mount({
		series: { ...salesSeries, atpNo: "PAPER-ATP", atpIssuedAt: "2024-02-23" },
		invoices: [{ ...mixedVatInvoice(), manualSerial: "PAPER-042" }],
	})
	await page.edit()
	const preview = page.preview()
	assert.equal(preview.props.receipt.isElectronicInvoice, undefined)
	assert.equal(preview.props.receipt.softwareIdentity, undefined)
	assert.equal(preview.props.receipt.atpNo, "PAPER-ATP")
	assert.equal(preview.props.receipt.atpIssuedAt, "2024-02-23")
	const html = template.buildReceiptDocumentMarkup(preview.props.receipt, preview.props.template)
	assert.ok(html.includes("BIR AUTHORITY TO PRINT: PAPER-ATP"))
	assert.equal(page.writes.length, 0)
})

test("new electronic draft release identity is separate from the taxpayer name, TIN and logo", async () => {
	const identity = load("packages/contracts/src/product-identity.ts")
	const page = await mount({
		series: salesSeries,
		templateSettings: {
			sellerRegisteredName: "Registered Taxpayer Inc",
			brandName: "Taxpayer Trade Name",
			sellerTin: "248-732-649-00000",
			logoUrl: "/uploads/taxpayer-logo.png",
		},
	})
	await page.create()
	const preview = page.preview()
	assert.equal(preview.props.receipt.softwareIdentity, identity.PRODUCT_IDENTITY)
	assert.equal(preview.props.receipt.sellerSoftwareVersion, identity.PRODUCT_VERSION_LABEL)
	assert.equal(preview.props.receipt.sellerRegisteredName, "Registered Taxpayer Inc")
	assert.equal(preview.props.receipt.sellerTradeName, "Taxpayer Trade Name")
	assert.equal(preview.props.receipt.sellerTin, "248-732-649-00000")
	assert.equal(preview.props.template.logoUrl, "/uploads/taxpayer-logo.png")
	const html = template.buildReceiptDocumentMarkup(preview.props.receipt, preview.props.template)
	assert.ok(html.includes(`Generated by ${identity.PRODUCT_IDENTITY}`))
	assert.ok(html.includes("Registered Taxpayer Inc"))
	assert.ok(html.includes("/uploads/taxpayer-logo.png"))
	assert.equal(page.writes.length, 0)
})

for (const status of ["posted", "paid", "partially_paid"]) {
	test(`a confirmed ${status} invoice offers buyer QR and a separate copy link action without an email`, async () => {
		const invoice = mixedVatInvoice({ status, postingStatus: "posted", buyerEmail: "" })
		const page = await mount({ invoices: [invoice] })
		const qr = page.nodes().find(node => node.type === "InvoiceQrCode")
		const copy = page
			.nodes()
			.find(node => node.type === "Button" && text(node) === "Copy buyer link")
		assert.equal(qr.props.disabled, false)
		assert.equal(copy.props.disabled, false)
		assert.equal(page.writes.length, 0, "reading invoice rows never mints buyer tokens")
		copy.props.onClick()
		await page.flush()
		let sharing = page.nodes().find(node => node.type === "InvoiceQrEnlargeDialog")
		assert.equal(sharing.props.open, true)
		assert.equal(sharing.props.copyOnReady, true)
		assert.equal(sharing.props.invoiceId, invoice.id)
		assert.equal(sharing.props.canShare, true)
		assert.equal(page.writes.length, 0, "the share panel owns its explicit request")
		await sharing.props.onCreateBuyerLink(invoice.id)
		assert.deepEqual(
			page.writes.map(row => row.kind),
			["buyerLink"]
		)
		assert.equal(page.writes[0].payload.id, invoice.id)
		sharing.props.onOpenChange(false)
		await page.flush()
		qr.props.onEnlarge()
		await page.flush()
		sharing = page.nodes().find(node => node.type === "InvoiceQrEnlargeDialog")
		assert.equal(sharing.props.open, true)
		assert.equal(sharing.props.copyOnReady, false)
		assert.equal(sharing.props.invoiceId, invoice.id)
	})
}

for (const [label, changes] of [
	["draft", { status: "draft", postingStatus: "not_posted" }],
	[
		"historical source",
		{
			recordOrigin: "historical",
			status: "posted",
			postingStatus: "posted",
			historicalFactsConfirmed: true,
		},
	],
	["unconfirmed posting", { status: "paid", postingStatus: "not_posted" }],
	["voided", { status: "voided", postingStatus: "posted" }],
	["offline pending", { status: "posted", postingStatus: "posted", pendingSync: true }],
]) {
	test(`a ${label} invoice cannot open buyer QR or copy sharing`, async () => {
		const page = await mount({ invoices: [mixedVatInvoice(changes)] })
		const qr = page.nodes().find(node => node.type === "InvoiceQrCode")
		const copy = page
			.nodes()
			.find(node => node.type === "Button" && text(node) === "Copy buyer link")
		assert.equal(qr.props.disabled, true)
		assert.equal(copy.props.disabled, true)
		qr.props.onEnlarge()
		copy.props.onClick()
		await page.flush()
		const sharing = page.nodes().find(node => node.type === "InvoiceQrEnlargeDialog")
		assert.equal(sharing.props.open, false)
		assert.equal(page.writes.length, 0)
	})
}

test("the staff scanner keeps numeric invoice opening and routes public buyer QR links to the public page", async () => {
	const page = await mount({ invoices: [mixedVatInvoice()] })
	const scanner = page.nodes().find(node => node.type === "InvoiceQrScanDialog")
	scanner.props.onScanBuyerUrl("/buyer-invoice/PublicBuyerInvoiceToken12345")
	await page.flush()
	assert.deepEqual(page.navigations, ["/buyer-invoice/PublicBuyerInvoiceToken12345"])
	scanner.props.onScan(numberedInvoice.id)
	await page.flush()
	const preview = page
		.nodes()
		.find(
			node =>
				node.type === "Dialog" &&
				nodes(node.props.children).some(
					child => child.type === "DialogTitle" && /Preview/.test(text(child))
				)
		)
	assert.equal(preview.props.open, true)
	assert.equal(page.writes.length, 0)
})

function deliveryAction(page, label) {
	const button = page.nodes().find(node => node.type === "Button" && text(node) === label)
	assert.ok(button, `${label} is available`)
	return button
}

test("creating buyer Link and QR shares refreshes the register and the matching history", async () => {
	const invoice = mixedVatInvoice({ status: "paid", postingStatus: "posted" })
	const page = await mount({ invoices: [invoice] })
	deliveryAction(page, "Copy buyer link").props.onClick()
	await page.flush()
	const sharing = page.nodes().find(node => node.type === "InvoiceQrEnlargeDialog")
	assert.equal(sharing.props.open, true)
	assert.deepEqual(page.invalidations, [])
	await sharing.props.onCreateBuyerLink(invoice.id)
	assert.deepEqual(
		page.writes.map(write => [write.kind, write.payload?.id]),
		[["buyerLink", invoice.id]]
	)
	assert.ok(page.invalidations.some(([key]) => key === "invoiceList"))
	assert.ok(page.invalidations.some(([key, id]) => key === "deliveryHistory" && id === invoice.id))
	assert.deepEqual(page.deliveryHistoryReads, [])
})

for (const [status, label] of [
	[null, "No recorded delivery"],
	["pending", "Email sending"],
	["sent", "Email accepted"],
	["failed", "Email failed"],
	["unknown", "Legacy delivery"],
]) {
	test(`buyer delivery ${status ?? "unset"} is separate from the paid invoice in the register`, async () => {
		const invoice = mixedVatInvoice({
			status: "paid",
			postingStatus: "posted",
			buyerDeliveryStatus: status,
		})
		const original = JSON.stringify(invoice)
		const page = await mount({ invoices: [invoice] })
		assert.equal(
			text(
				page
					.nodes()
					.find(node => node.props["data-testid"] === `invoice-${invoice.id}-buyer-delivery`)
			),
			label
		)
		assert.match(
			text(
				page
					.nodes()
					.find(node => node.type === "TableCell" && node.props["data-label"] === "Status")
			),
			/Paid/i
		)
		assert.equal(
			page.deliveryHistoryReads.length,
			0,
			"viewing the register does not request history"
		)
		await openSavedInvoice(page)
		assertDocumentOnlyView(page, invoice.id)
		assert.equal(
			JSON.stringify(invoice),
			original,
			"delivery presentation leaves recorded financial facts unchanged"
		)
		assert.equal(page.writes.length, 0)
	})
}

test("the delivery column shows recorded buyer channels without hiding the invoice status", async () => {
	const invoice = mixedVatInvoice({
		status: "paid",
		postingStatus: "posted",
		buyerDeliveryStatus: "sent",
		buyerAccessModes: ["email", "link", "qr", "legacy"],
	})
	const page = await mount({ invoices: [invoice] })
	const delivery = page
		.nodes()
		.find(node => node.props["data-testid"] === `invoice-${invoice.id}-buyer-delivery`)
	assert.equal(delivery.props["data-label"], "Delivery mode")
	assert.deepEqual(
		nodes(delivery)
			.filter(node => node.type === "Badge")
			.map(text),
		["Email link accessed", "Link accessed", "QR accessed", "Link / QR accessed"]
	)
	assert.doesNotMatch(text(delivery), /Email accepted/)
	assert.equal(page.writes.length, 0)
})

test("clicking delivery badges opens invoice-specific history filtered to each recorded channel", async () => {
	const invoice = mixedVatInvoice({
		id: 129,
		status: "paid",
		postingStatus: "posted",
		buyerDeliveryStatus: "sent",
		buyerAccessModes: ["email", "link", "qr", "legacy"],
	})
	const other = mixedVatInvoice({
		status: "paid",
		postingStatus: "posted",
		buyerDeliveryStatus: "sent",
	})
	const accessEvent = {
		status: "accessed",
		attemptId: null,
		recipient: null,
		messageId: null,
		errorCategory: null,
		format: "html",
	}
	const events = [
		{
			id: 1,
			status: "sent",
			channel: "smtp",
			occurredAt: "2026-12-02T01:01:01.000Z",
			attemptId: 7,
			recipient: "buyer@example.test",
			messageId: "<smtp-message@example.test>",
			errorCategory: null,
		},
		{ ...accessEvent, id: 2, channel: "email-link", occurredAt: "2026-12-02T02:02:02.000Z" },
		{ ...accessEvent, id: 3, channel: "link", occurredAt: "2026-12-02T03:03:03.000Z" },
		{ ...accessEvent, id: 4, channel: "qr", occurredAt: "2026-12-02T04:04:04.000Z" },
		{ ...accessEvent, id: 5, channel: "link-or-qr", occurredAt: "2026-12-02T05:05:05.000Z" },
	]
	const displayTimes = ["9:01:01 AM", "10:02:02 AM", "11:03:03 AM", "12:04:04 PM", "1:05:05 PM"]
	const page = await mount({
		invoices: [other, invoice],
		deliveryHistoryById: { [invoice.id]: events },
	})
	const history = () =>
		page.nodes().find(node => node.props["data-testid"] === "buyer-delivery-history")
	const historyDialog = () =>
		page.nodes().find(node => node.type === "Dialog" && nodes(node).includes(history()))
	assert.deepEqual(page.deliveryHistoryReads, [])
	for (const [badge, title, expectedEvents] of [
		["Email link accessed", /Email history/, [0, 1]],
		["Link accessed", /Link history/, [2]],
		["QR accessed", /QR history/, [3]],
		["Link / QR accessed", /Link \/ QR history/, [4]],
	]) {
		const delivery = page
			.nodes()
			.find(node => node.props["data-testid"] === `invoice-${invoice.id}-buyer-delivery`)
		const button = nodes(delivery).find(node => node.type === "Button" && text(node) === badge)
		assert.ok(button, `${badge} is available for the selected invoice`)
		button.props.onClick({ currentTarget: { isConnected: true, focus() {} } })
		await page.flush()
		const dialog = historyDialog()
		assert.equal(dialog?.props.open, true)
		assert.match(text(nodes(dialog).find(node => node.type === "DialogTitle")), title)
		for (const [index, time] of displayTimes.entries()) {
			assert.equal(
				text(history()).includes(time),
				expectedEvents.includes(index),
				`${badge}: ${time}`
			)
		}
		dialog.props.onOpenChange(false)
		await page.flush()
	}
	assert.deepEqual(page.deliveryHistoryReads, [invoice.id])
	assert.equal(page.writes.length, 0, "opening a delivery badge only reads history")
})

test("Link and QR show their creation times before opening and the first opening when recorded", async () => {
	const createdOnly = mixedVatInvoice({
		status: "paid",
		postingStatus: "posted",
		buyerCreatedModes: ["link", "qr"],
	})
	const linkOpened = mixedVatInvoice({
		id: 129,
		status: "paid",
		postingStatus: "posted",
		buyerCreatedModes: ["link", "qr"],
		buyerAccessModes: ["link"],
	})
	const metadata = { attemptId: null, recipient: null, messageId: null, errorCategory: null }
	const createdLink = {
		...metadata,
		id: 11,
		status: "created",
		channel: "link",
		occurredAt: "2026-12-02T01:01:01.000Z",
		firstOpenedAt: null,
	}
	const createdQr = {
		...createdLink,
		id: 12,
		channel: "qr",
		occurredAt: "2026-12-02T02:02:02.000Z",
	}
	const firstOpenedAt = "2026-12-02T03:03:03.000Z"
	const page = await mount({
		invoices: [createdOnly, linkOpened],
		deliveryHistoryById: {
			[createdOnly.id]: [createdQr, createdLink],
			[linkOpened.id]: [
				{
					...metadata,
					id: 13,
					status: "accessed",
					channel: "link",
					occurredAt: "2026-12-02T04:04:04.000Z",
					firstOpenedAt,
					format: "html",
				},
				createdQr,
				{ ...createdLink, firstOpenedAt },
			],
		},
	})
	const delivery = id =>
		page.nodes().find(node => node.props["data-testid"] === `invoice-${id}-buyer-delivery`)
	const history = () =>
		page.nodes().find(node => node.props["data-testid"] === "buyer-delivery-history")
	const historyDialog = () =>
		page.nodes().find(node => node.type === "Dialog" && nodes(node).includes(history()))
	assert.deepEqual(
		nodes(delivery(createdOnly.id))
			.filter(node => node.type === "Button")
			.map(text),
		["Link created", "QR created"]
	)
	for (const [invoice, badge, title, share, createdTime, openedTime] of [
		[createdOnly, "Link created", /Link history/, createdLink, "9:01:01 AM", null],
		[createdOnly, "QR created", /QR history/, createdQr, "10:02:02 AM", null],
		[linkOpened, "Link accessed", /Link history/, createdLink, "9:01:01 AM", "11:03:03 AM"],
	]) {
		const button = nodes(delivery(invoice.id)).find(
			node => node.type === "Button" && text(node) === badge
		)
		assert.ok(button, `${badge} appears in the invoice's Delivery mode column`)
		button.props.onClick({ currentTarget: { isConnected: true, focus() {} } })
		await page.flush()
		const dialog = historyDialog()
		assert.equal(dialog?.props.open, true)
		assert.match(text(nodes(dialog).find(node => node.type === "DialogTitle")), title)
		const shareCards = nodes(history()).filter(node =>
			node.props["data-testid"]?.startsWith("buyer-share-event-")
		)
		assert.deepEqual(
			shareCards.map(node => node.props["data-testid"]),
			[`buyer-share-event-${share.channel}-${share.id}`],
			"the badge filters out shares from the other channel"
		)
		const shareText = text(shareCards[0])
		assert.match(shareText, /Created/)
		assert.ok(shareText.includes(createdTime))
		assert.match(shareText, /First opened/)
		if (openedTime) {
			assert.ok(
				shareText.includes(openedTime),
				"the creation card shows this share's first opening"
			)
			assert.doesNotMatch(shareText, /Not opened yet/)
		} else {
			assert.match(shareText, /Not opened yet/)
		}
		dialog.props.onOpenChange(false)
		await page.flush()
	}
	assert.deepEqual(page.deliveryHistoryReads, [createdOnly.id, linkOpened.id])
	assert.equal(page.writes.length, 0, "inspecting share timestamps never generates new links")
})

test("delivery history is requested only on opening and shows SMTP evidence and unknown legacy methods", async () => {
	const invoice = mixedVatInvoice({ status: "posted", postingStatus: "posted" })
	const common = {
		occurredAt: "2026-12-02T04:00:00.000Z",
		attemptId: 7,
		recipient: "buyer@example.test",
		channel: "smtp",
		messageId: null,
		errorCategory: null,
	}
	const page = await mount({
		invoices: [invoice],
		deliveryHistoryById: {
			[invoice.id]: [
				{ ...common, id: 1, status: "pending" },
				{ ...common, id: 2, status: "sent", messageId: "<smtp-message@example.test>" },
				{ ...common, id: 3, status: "failed", errorCategory: "configuration" },
				{ ...common, id: 4, status: "sent", channel: "unknown", recipient: null, attemptId: null },
			],
		},
	})
	assert.equal(page.deliveryHistoryReads.length, 0)
	deliveryAction(page, "Delivery history").props.onClick()
	await page.flush()
	assert.deepEqual(page.deliveryHistoryReads, [invoice.id])
	const history = page.nodes().find(node => node.props["data-testid"] === "buyer-delivery-history")
	assert.match(text(history), /Sending/)
	assert.match(text(history), /SMTP accepted/)
	assert.match(text(history), /buyer@example.test/)
	assert.match(text(history), /<smtp-message@example.test>/)
	assert.match(text(history), /Email configuration/)
	const legacy = page.nodes().find(node => node.props["data-testid"] === "buyer-delivery-event-4")
	assert.match(text(legacy), /Recorded delivery event.*Unknown \(legacy\)/)
	assert.doesNotMatch(text(legacy), /SMTP accepted|SMTP send attempt/)
	deliveryAction(page, "Refresh delivery history").props.onClick()
	await page.flush()
	assert.deepEqual(page.deliveryHistoryReads, [invoice.id, invoice.id])
	assert.equal(page.writes.length, 0, "opening and refreshing history cannot send email")
})

test("a pending email disables repeated sends, refreshes records on settlement and never auto resends", async () => {
	const invoice = mixedVatInvoice({
		status: "paid",
		postingStatus: "posted",
		buyerDeliveryStatus: null,
	})
	let finish
	const result = new Promise(resolve => {
		finish = resolve
	})
	const page = await mount({ invoices: [invoice], onSendBuyer: () => result })
	const send = deliveryAction(page, "Send to buyer")
	send.props.onClick()
	send.props.onClick()
	await page.flush()
	assert.equal(page.writes.filter(row => row.kind === "email").length, 1)
	assert.equal(deliveryAction(page, "Sending…").props.disabled, true)
	assert.equal(
		text(
			page
				.nodes()
				.find(node => node.props["data-testid"] === `invoice-${invoice.id}-buyer-delivery`)
		),
		"Email sending"
	)
	assert.equal(invoice.status, "paid")
	invoice.buyerDeliveryStatus = "sent"
	finish({ status: "sent" })
	await page.flush()
	assert.deepEqual(
		page.invalidations.map(key => Array.from(key)),
		[["invoiceList"], ["invoiceGet"], ["deliveryHistory", invoice.id]]
	)
	assert.equal(
		text(
			page
				.nodes()
				.find(node => node.props["data-testid"] === `invoice-${invoice.id}-buyer-delivery`)
		),
		"Email accepted"
	)
	assert.match(page.text(), /accepted by SMTP.*does not confirm receipt by the buyer/)
	await page.flush()
	assert.equal(page.writes.filter(row => row.kind === "email").length, 1)
})

test("failed email refreshes invoice and open history, with a second send only on explicit retry", async () => {
	const invoice = mixedVatInvoice({
		status: "paid",
		postingStatus: "posted",
		buyerDeliveryStatus: null,
	})
	let attempts = 0
	const page = await mount({
		invoices: [invoice],
		onSendBuyer: () => {
			attempts++
			invoice.buyerDeliveryStatus = "failed"
			throw new Error("Email configuration unavailable")
		},
	})
	deliveryAction(page, "Delivery history").props.onClick()
	await page.flush()
	deliveryAction(page, "Send to buyer").props.onClick()
	await page.flush()
	assert.equal(page.invoiceRefetches, 1)
	assert.deepEqual(page.deliveryHistoryReads, [invoice.id, invoice.id])
	assert.match(
		page.text(),
		/Email configuration unavailable.*Review delivery history before retrying/
	)
	assert.equal(deliveryAction(page, "Retry email").props.disabled, false)
	assert.equal(invoice.status, "paid")
	deliveryAction(page, "Refresh delivery history").props.onClick()
	await page.flush()
	assert.equal(attempts, 1)
	deliveryAction(page, "Retry email").props.onClick()
	await page.flush()
	assert.equal(attempts, 2)
})

test("an unconfirmed SMTP outcome stays pending and directs review without another send", async () => {
	const invoice = mixedVatInvoice({ status: "posted", postingStatus: "posted" })
	const page = await mount({
		invoices: [invoice],
		onSendBuyer: () => {
			invoice.buyerDeliveryStatus = "pending"
			return { status: "pending" }
		},
	})
	deliveryAction(page, "Send to buyer").props.onClick()
	await page.flush()
	assert.match(page.text(), /send outcome.*unconfirmed.*Review delivery history before retrying/)
	assert.equal(
		text(
			page
				.nodes()
				.find(node => node.props["data-testid"] === `invoice-${invoice.id}-buyer-delivery`)
		),
		"Email sending"
	)
	await page.flush()
	assert.equal(page.writes.filter(row => row.kind === "email").length, 1)
})

test("a failed delivery history read can refresh without sending email", async () => {
	const invoice = mixedVatInvoice({ status: "posted", postingStatus: "posted" })
	const query = {
		isError: true,
		refetch() {
			query.isError = false
		},
	}
	const page = await mount({ invoices: [invoice], deliveryHistoryQueryState: query })
	deliveryAction(page, "Delivery history").props.onClick()
	await page.flush()
	assert.match(page.text(), /Delivery history could not be loaded/)
	deliveryAction(page, "Refresh delivery history").props.onClick()
	await page.flush()
	assert.doesNotMatch(page.text(), /Delivery history could not be loaded/)
	assert.match(page.text(), /No recorded delivery events/)
	assert.equal(page.writes.length, 0)
})

test("offline email is disabled and its handler never invokes a send mutation or queued retry", async () => {
	const page = await mount({
		online: false,
		invoices: [mixedVatInvoice({ status: "posted", postingStatus: "posted" })],
	})
	const send = deliveryAction(page, "Send to buyer")
	assert.equal(send.props.disabled, true)
	send.props.onClick()
	await page.flush()
	assert.match(page.text(), /Connect to the internet.*Direct email requests are not queued offline/)
	assert.equal(page.writes.length, 0)
})

test("Incomplete drafts shows saved electronic drafts with missing fields and lists what to review", async () => {
	const draft = mixedVatInvoice({ branchId: 1, customerId: 1, status: "draft" })
	const incomplete = {
		...draft,
		customerId: null,
		branchId: null,
		transactionDate: null,
		lineItems: [],
	}
	const page = await mount({
		branches: registeredInvoiceBranches,
		invoices: [
			{ ...incomplete, id: 21 },
			{
				...draft,
				id: 22,
				lineItems: [{ ...draft.lineItems[0], description: "", quantity: "0", unitPrice: "-1" }],
			},
			{ ...draft, id: 23, lineItems: [{ ...draft.lineItems[0], unitPrice: "0.00" }] },
			{ ...incomplete, id: 24, status: "paid" },
			{ ...incomplete, id: 25, recordOrigin: "historical" },
			{ ...incomplete, id: 26, manualSerial: "SOURCE-PAPER-1" },
			{ ...incomplete, id: 27, pendingSync: true },
		],
	})
	const invoiceRows = () =>
		page
			.nodes()
			.map(node => node.props?.["data-testid"])
			.filter(id => /^invoice-\d+-buyer-delivery$/.test(id ?? ""))
	const filter = page
		.nodes()
		.find(node => node.type === "SelectItem" && node.props.value === "incomplete_drafts")
	assert.equal(text(filter), "Incomplete drafts")
	assert.equal(invoiceRows().length, 7)

	await page.select("sales-invoice-status", "incomplete_drafts")
	assert.deepEqual(invoiceRows(), ["invoice-21-buyer-delivery", "invoice-22-buyer-delivery"])
	assert.match(page.text(), /Review issuing branch, customer, invoice date, line items/)
	assert.match(page.text(), /Review item description, positive quantity, unit price/)
	assert.equal(page.writes.length, 0)

	await page.select("sales-invoice-status", "all")
	assert.equal(invoiceRows().length, 7)
})

test("reconciliation opens the branch's incomplete drafts, saves the existing invoice and clears the finding", async () => {
	const branch = registeredInvoiceBranches[0]
	const invoice = mixedVatInvoice({
		branchId: Number(branch.id),
		customerId: 1,
		status: "draft",
		invoiceNo: null,
		lineItems: [{ ...mixedVatInvoice().lineItems[0], description: "", taxConfigId: 15 }],
	})
	const page = await mount({
		initialStatus: "incomplete_drafts",
		series: salesSeries,
		invoices: [invoice],
		branchWorkspace: {
			branchId: Number(branch.id),
			branches: [{ ...branch, id: Number(branch.id) }],
		},
		branches: registeredInvoiceBranches,
		customers: [{ id: "1", name: "Test buyer", status: "Active" }],
		templateSettings: { sellerVatRegistrationType: "vat" },
		taxes: [{ id: "15", code: "VAT", name: "VAT", taxType: "vatable", rate: "0.12" }],
		onUpdate: async payload => Object.assign(invoice, payload),
	})
	assert.ok(
		page.invoiceListInputs.some(
			input => input.status === "draft" && input.branchId === Number(branch.id)
		)
	)
	assert.match(page.text(), /Review item description/)
	const post = page.nodes().find(node => node.type === "Button" && text(node).trim() === "Post")
	assert.equal(post.props.disabled, true)
	await post.props.onClick()
	assert.equal(page.writes.length, 0)
	await page.edit()
	page.input("invoice-line-0-articles", "Reconciled description")
	await page.submit("Save corrected draft")
	assert.deepEqual(
		page.writes.map(write => write.kind),
		["update"]
	)
	assert.equal(page.writes[0].payload.id, invoice.id)
	assert.equal(invoice.status, "draft")
	assert.match(page.text(), /No incomplete drafts match these filters/)
})

test("reconciliation flags an unassigned legacy draft for branch review without offering a write", async () => {
	const page = await mount({
		initialStatus: "incomplete_drafts",
		branchWorkspace: { branchId: null, branches: [] },
		invoices: [mixedVatInvoice({ status: "draft", branchId: null })],
	})
	assert.match(page.text(), /An administrator must review the issuing branch/)
	const edit = page.nodes().find(node => node.type === "Button" && text(node).trim() === "Edit")
	assert.equal(edit.props.disabled, true)
	edit.props.onClick()
	await page.flush()
	assert.equal(page.editorOpen(), false)
	assert.equal(page.writes.length, 0)
})

test("invoice register filters stay separate from dashboard reports", async () => {
	const page = await mount({
		branches: registeredInvoiceBranches,
		invoices: [mixedVatInvoice({ status: "paid", postingStatus: "posted" })],
	})
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceReportPanel"),
		false
	)
	await page.select("sales-invoice-status", "draft")
	page.input("sales-invoice-date-from", "2026-01-01")
	page.input("sales-invoice-date-to", "2026-01-31")
	assert.equal(
		page.nodes().some(node => node.type === "InvoiceReportPanel"),
		false
	)
	assert.match(page.text(), /The filters below apply to this invoice register/)
	assert.doesNotMatch(page.text(), /Invoice report totals and CSV|separate applied filters above/)
	assert.equal(
		page.nodes().some(node => node.type === "FinanceSummaryStrip"),
		false
	)
	assert.equal(page.writes.length, 0)
})

test("archive preview receives viewer restrictions and the active authenticated workspace", async () => {
	const page = await mount({
		workspaceReadOnly: true,
		invoices: [mixedVatInvoice({ status: "paid", postingStatus: "posted" })],
	})
	await openSavedInvoice(page)
	const preview = page
		.nodes()
		.find(node => node.type === "InvoicePdfPreview" && node.props.invoiceId)
	assert.ok(preview)
	assert.equal(preview.props.readOnly, true)
	assert.equal(typeof preview.props.workspaceUserId, "string")
	assert.equal(typeof preview.props.workspaceCompanyId, "string")
	assert.ok(preview.props.workspaceUserId.length > 0)
	assert.ok(preview.props.workspaceCompanyId.length > 0)
	assert.equal(page.writes.length, 0)
})

for (const isAdmin of [false, true]) {
	test(`a ${isAdmin ? "selected administrator" : "staff assigned"} branch workspace fixes the issuing branch without changing saved facts`, async () => {
		const page = await mount({
			series: salesSeries,
			branches: registeredInvoiceBranches,
			branchWorkspace: { branchId: 22, isAdmin },
		})
		await page.create()
		assert.equal(page.draft().branchId, "22")
		// The active branch issues the invoice, so there is no branch field to show or change.
		assert.equal(
			page.nodes().some(node => node.props.id === "invoice-branch"),
			false
		)
		assert.equal(page.preview().props.receipt.branchId, "22")
		assert.equal(page.writes.length, 0)
	})
}
test("a concrete workspace branch is retained when a draft opens before branch setup finishes", async () => {
	const delay = { ...deferred(), url: "/api/v1/products-services" }
	const page = await mount({
		delay,
		series: salesSeries,
		branches: registeredInvoiceBranches,
		branchWorkspace: { branchId: 22, isAdmin: true },
	})
	await page.create()
	assert.equal(page.draft().branchId, "22")
	assert.doesNotMatch(page.text(), /All branches is a reporting view/)
	assert.equal(page.preview(), undefined)
	delay.resolve()
	await page.flush()
	assert.equal(page.draft().branchId, "22")
	assert.equal(page.preview().props.receipt.branchId, "22")
	assert.equal(page.writes.length, 0)
})
test("an invoice preview uses the selected branch's resolved number and permitted range", async () => {
	const page = await mount({
		series: {
			...salesSeries,
			branchId: 22,
			prefix: "BR2-",
			startNo: 40,
			nextNo: 42,
			endNo: 80,
			ptuNo: "PTU-002",
		},
		branches: registeredInvoiceBranches,
		branchWorkspace: { branchId: 22, isAdmin: true },
	})
	await page.create()
	const receipt = page.preview().props.receipt
	assert.equal(receipt.documentNo, "BR2-000042")
	assert.equal(receipt.approvedInclusiveSeries, "BR2-000040 to BR2-000080")
	assert.equal(receipt.ptuNo, "PTU-002")
})

test("a branch cannot use a number returned for the old workspace", async () => {
	const page = await mount({
		series: { ...salesSeries, branchId: 21, prefix: "BR1-" },
		branches: registeredInvoiceBranches,
		branchWorkspace: { branchId: 22, isAdmin: true },
	})
	await page.create()
	assert.equal(page.preview().props.receipt.documentNo, "Not assigned")
	await page.submitBlocked()
})

test("a branch without a series routes setup to its branch settings", async () => {
	const page = await mount({
		branches: registeredInvoiceBranches,
		branchWorkspace: { branchId: 22, isAdmin: true },
	})
	await page.create()
	assert.ok(page.nodes().some(node => node.props.href === "/settings/branches"))
	assert.ok(page.nodes().every(node => node.type !== "InvoiceSeriesSetup"))
	await page.submitBlocked()
})
test("All branches directs branch selection to the workspace and cannot issue a draft", async () => {
	const page = await mount({
		series: salesSeries,
		branches: registeredInvoiceBranches,
		branchWorkspace: { branchId: null, isAdmin: true },
	})
	await page.create()
	assert.equal(page.draft().branchId, "")
	assert.equal(page.preview(), undefined)
	assert.match(page.text(), /All branches is a reporting view/)
	const branchDisplay = page.nodes().find(node => node.props.id === "invoice-branch")
	assert.equal(branchDisplay.type, "Input")
	assert.equal(branchDisplay.props.readOnly, true)
	assert.match(page.text(), /Branch workspace/)
	await page.submitBlocked()
	// An old form value cannot turn the reporting scope into an issuing workspace.
	page.draft().branchId = "22"
	await page.flush()
	assert.equal(
		page.nodes().find(node => node.props.id === "invoice-branch").props.value,
		"All branches (reporting only)"
	)
	assert.equal(page.preview(), undefined)
	await page.submitBlocked()
	assert.equal(page.writes.length, 0)
})

test("a new invoice payload uses the active workspace branch and its terminal without a second branch selection", async () => {
	const page = await mount({
		series: salesSeries,
		branches: registeredInvoiceBranches,
		terminals: [
			{ id: "31", branchId: "21", terminalCode: "OTHER", status: "Active" },
			{ id: "32", branchId: "22", terminalCode: "CURRENT", status: "Active" },
		],
		customers: [directoryCustomerA],
		branchWorkspace: { branchId: 22, isAdmin: true },
		onCreate: async payload => ({
			...numberedInvoice,
			...payload,
			status: "paid",
			postingStatus: "posted",
		}),
	})
	await page.create()
	page.input("invoice-customer-name", directoryCustomerA.name)
	page.input("invoice-line-0-articles", "Workspace-scoped invoice")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.submit("Create & Post Invoice")
	const created = page.writes.find(write => write.kind === "create")
	assert.ok(created)
	assert.equal(created.payload.companyId, "test-company")
	assert.equal(created.payload.branchId, 22)
	assert.equal(created.payload.terminalId, 32)
	assert.equal(page.writes.filter(write => write.kind === "create").length, 1)
})

test("a saved draft keeps its recorded branch when another workspace branch is active", async () => {
	const page = await mount({
		series: salesSeries,
		branches: registeredInvoiceBranches,
		branchWorkspace: {
			branchId: 22,
			isAdmin: true,
			branches: [{ id: 22, code: "002", name: "Second issuing branch" }],
		},
		invoices: [{ ...numberedInvoice, postingStatus: "draft", branchId: 21 }],
	})
	await page.edit()
	assert.equal(page.draft().branchId, "21")
	const branchDisplay = page.nodes().find(node => node.props.id === "invoice-branch")
	assert.equal(branchDisplay.props.value, "Recorded branch 21")
	assert.equal(page.writes.length, 0)
})

test("a credited invoice is labelled in the list and keeps its own total and status", async () => {
	const full = mixedVatInvoice({ status: "paid" })
	full.creditedAmount = full.netAmount
	const partial = mixedVatInvoice({ id: 129, primaryDocumentNo: "000129", status: "paid" })
	partial.creditedAmount = "1.00"
	const plain = mixedVatInvoice({ id: 130, primaryDocumentNo: "000130", status: "paid" })
	const page = await mount({ invoices: [full, partial, plain] })
	const labels = id => {
		const row = page
			.nodes()
			.find(
				node =>
					node.type === "TableRow" &&
					nodes(node.props.children).some(child => child.props.id === `review-invoice-${id}`)
			)
		return nodes(row.props.children)
			.filter(node => node.type === "Badge")
			.map(node => node.props.children)
			.filter(value => typeof value === "string" && /credited/i.test(value))
	}
	assert.equal(labels(full.id).join(), "Credited")
	assert.equal(labels(129).join(), "Partly credited")
	assert.equal(labels(130).length, 0)
	const review = page.nodes().find(node => node.type === "InvoiceReviewCard")
	assert.equal(review.props.creditLabel, "Credited")
	assert.equal(review.props.credited, review.props.total)
	assert.equal(review.props.statusLabel, "paid")
})

test("the old automatic walk-in record is recognised by name only, so real buyers stay selectable", () => {
	assert.equal(formModel.isAutomaticWalkIn(" Walk-in Customer "), true)
	for (const name of ["", null, "Walk-in Closets Inc", "Juan dela Cruz"])
		assert.equal(formModel.isAutomaticWalkIn(name), false)
})

test("typing Walk-in Customer asks for a real name or a blank one, and saves nothing", async () => {
	const page = await mount({ series: salesSeries })
	await page.create()
	page.input("invoice-customer-name", "Walk-in Customer")
	page.input("invoice-line-0-articles", "Counter sale")
	page.input("invoice-line-0-quantity", "1")
	page.input("invoice-line-0-unit-price", "100")
	await page.submit("Create & Post Invoice")
	assert.match(page.text(), /leave the name, TIN and address blank/)
	assert.equal(page.writes.length, 0)
})
