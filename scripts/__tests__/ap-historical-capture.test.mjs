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

async function mount(invoices = [], initialSearch = "") {
	const states = [],
		deps = [],
		effects = [],
		creates = [],
		invoiceInputs = [],
		approvals = [],
		posts = [],
		uploads = []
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
	const q = data => ({ data, isLoading: false, refetch: async () => {} })
	const mutation = fn => ({
		isPending: false,
		mutateAsync:
			fn ??
			(async () => {
				throw new Error("Unexpected financial mutation")
			}),
	})
	const api = {
		useApPurchaseOrdersQuery: () => q([]),
		useApSupplierInvoicesQuery: input => {
			invoiceInputs.push(input)
			return q(invoices)
		},
		useApVouchersQuery: () => q([]),
		useCreateApPurchaseOrderMutation: () => mutation(),
		useCreateApVoucherMutation: () => mutation(),
		useReverseApVoucherMutation: () => mutation(),
		useCreateApSupplierInvoiceMutation: () =>
			mutation(async input => {
				creates.push(input)
				const saved = {
					id: 9,
					...input,
					postingStatus: "unposted",
					approvalStatus: "pending",
					historicalFactsConfirmed: false,
					historicalPayableConfirmed: false,
					historicalBuyerVatRegistrationType: input.historicalBuyerVatRegistrationType ?? null,
					paymentStatus: "for_payment",
					totalAmount: "1000.00",
					balanceDue: "1000.00",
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
		"apps/web/app/(site)/(workspace)/accounting/accounts-payable/page.tsx",
		{
			react,
			"next/navigation": {
				useRouter: () => ({ replace() {} }),
				useSearchParams: () => new URLSearchParams(initialSearch ? { search: initialSearch } : {}),
			},
			"@/core/lib/utils": { getApiUrl: () => "/api" },
			"@/services/better-auth/auth-client": {
				authClient: { useSession: () => ({ isPending: false }) },
			},
			"@/features/accounts-payable/api/use-accounts-payable-ap": api,
			"@/features/gam/suppliers/api/use-suppliers": {
				useSuppliersQuery: () => q([{ id: 1, name: "Source supplier", status: "Active" }]),
			},
			"@/features/accounts-payable/lib/purchase-invoice-ocr": {},
			"@/features/source-document-ocr/lib/invoice-ocr-mapping": {
				invoiceOcrAmountMismatch: () => false,
			},
			"@/features/accounts-payable/lib/supplier-invoice-attachment": {
				validateSupplierInvoiceFile: () => null,
				createSupplierInvoiceAttachmentUploader: () => async file => {
					uploads.push(file)
					return {
						key: "companies/company-a/supplier-invoices/source.pdf",
						fileName: file.name,
						mimeType: file.type,
						size: file.size,
					}
				},
			},
			"../components/record-pagination": {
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
		tree = Page()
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
		invoiceInputs,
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

test("historical AP capture clears inferred date/tax and saves an unposted source draft without an original upload", async () => {
	const page = await mount()
	await page.click("Add Purchase Invoice")
	await page.select("purchase-capture-mode", "historical")
	assert.equal(page.node("purchase-invoice-date").props.value, "")
	assert.equal(page.node("purchase-tax-line-1").props.value, "")
	await page.select("purchase-supplier-id", "1")
	await page.change("purchase-invoice-no", "000-ORIGINAL-42")
	await page.change("purchase-invoice-date", "2024-04-28")
	await page.change("purchase-description-line-1", "Source service")
	await page.change("purchase-unit-cost-line-1", "1000")
	await page.click("Save Historical Draft")
	assert.equal(page.creates.length, 0)
	await page.change("purchase-tax-line-1", "0")
	await page.click("Save Historical Draft")
	assert.equal(page.uploads.length, 0)
	assert.equal(page.posts.length, 0)
	assert.equal(page.approvals.length, 0)
	assert.equal(page.creates[0].historicalRecord, true)
	assert.equal(page.creates[0].invoiceNo, "000-ORIGINAL-42")
	assert.equal(page.creates[0].invoiceDate, "2024-04-28")
	assert.equal(page.creates[0].hasReceipt, false)
	assert.equal(page.creates[0].historicalBuyerVatRegistrationType, undefined)
	assert.match(page.text(), /Balance unconfirmed/)
	assert.match(page.text(), /Historical draft/)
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
