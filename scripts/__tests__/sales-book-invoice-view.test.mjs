import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const names = new Proxy({}, { get: (_, name) => name })
const jsx = (type, props, key) => ({ type, props, key })

function load(path, imports = {}) {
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
			console,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "@/core/lib/api-error") return load("apps/web/core/lib/api-error.ts")
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (
					name.startsWith("@/core/components/") ||
					name.startsWith("@hugeicons/") ||
					name === "@/features/accounting-fmis/components/finance-summary-strip" ||
					name === "@/features/accounting-fmis/components/source-document-toolbar" ||
					name === "@/features/e-journal/components/e-journal-export-button" ||
					name === "@/features/gam/components/module-loading-skeleton" ||
					name === "@/features/gam/components/module-primitives" ||
					name === "./supplier-invoice-attachment-viewer" ||
					name === "./payment-proof-attachment-viewer" ||
					name === "./posted-account-cell" ||
					name === "@/features/sales-invoice-official-receipt/components/invoice-pdf-preview"
				)
					return names
				throw new Error(`Unexpected looseleaf book dependency: ${name}`)
			},
		}
	)
	return module.exports
}

const definitions = load(
	"packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection.ts"
)

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object" || (value.type === "Dialog" && !value.props.open))
		return []
	return [value, ...nodes(value.props?.children), ...nodes(value.props?.headerChildren)]
}

function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	if (value.type === "Dialog" && !value.props.open) return ""
	return text(value.props?.children)
}

function row(id, invoiceId, overrides = {}) {
	return {
		id,
		companyId: "company-a",
		branchId: null,
		documentType: "sale",
		journalKind: "sales_book",
		documentDate: "2026-11-04",
		partyTin: "000-000-000",
		partyName: `Test customer ${id}`,
		partyAddress: "Test address",
		invoiceNo: "SI-SHARED-NUMBER",
		referenceNo: `REF-${id}`,
		sourceModule: "sales-invoice",
		sourceRecordId: String(invoiceId),
		sourceInvoiceId: invoiceId,
		postingStatus: "posted",
		canonicalJournalEntryId: id + 100,
		postedAccounts: [],
		reversalOfId: null,
		description: `Test journal entry ${id}`,
		taxTreatment: "vatable",
		grossAmount: "1120.00",
		vatRate: "0.12",
		vatExclusiveAmount: "1000.00",
		vatAmount: "120.00",
		vatableAmount: "1120.00",
		taxExemptAmount: "0.00",
		zeroRatedAmount: "0.00",
		createdById: "test-actor",
		createdAt: "2026-11-04T00:00:00Z",
		updatedAt: "2026-11-04T00:00:00Z",
		...overrides,
	}
}

function receipt(id, invoiceId, paymentId, overrides = {}) {
	return row(id, invoiceId, {
		journalKind: "cash_receipts",
		sourceModule: "payments",
		sourceRecordId: String(paymentId),
		paymentId,
		referenceNo: `OR-${paymentId}`,
		...overrides,
	})
}

function purchase(id, purchaseInvoiceId, overrides = {}) {
	return row(id, null, {
		documentType: "purchase",
		journalKind: "purchases_book",
		sourceModule: "accounts-payable",
		sourceRecordId: String(purchaseInvoiceId),
		sourcePurchaseInvoiceId: purchaseInvoiceId,
		purchaseOrderId: null,
		purchaseOrderNo: null,
		purchaseOrderReferenceNo: null,
		invoiceNo: "SUPPLIER-SHARED-NUMBER",
		referenceNo: `PI-${id}`,
		...overrides,
	})
}

function mount(records, kind = "sales-book-journal") {
	const states = [],
		dependencies = [],
		cleanups = [],
		effects = [],
		writes = [],
		navigation = [],
		downloads = []
	let cursor = 0,
		effectCursor = 0,
		tree,
		dirty = false
	let searchParams = new URLSearchParams()
	const react = {
		useRef(initial) {
			const index = cursor++
			if (!Object.hasOwn(states, index)) states[index] = { current: initial }
			return states[index]
		},
		useState(initial) {
			const index = cursor++
			if (!Object.hasOwn(states, index))
				states[index] = typeof initial === "function" ? initial() : initial
			return [
				states[index],
				update => {
					const next = typeof update === "function" ? update(states[index]) : update
					if (!Object.is(next, states[index])) {
						states[index] = next
						dirty = true
					}
				},
			]
		},
		useDeferredValue: value => value,
		useMemo: callback => callback(),
		useEffect(callback, next) {
			const index = effectCursor++
			if (
				!dependencies[index] ||
				next.some((value, i) => !Object.is(value, dependencies[index][i]))
			) {
				dependencies[index] = next
				effects.push(() => {
					cleanups[index]?.()
					cleanups[index] = callback()
				})
			}
		},
	}
	const mutation = name => () => ({
		isPending: false,
		mutateAsync: async input => {
			writes.push({ name, input })
			throw new Error("Viewing a book entry cannot write financial records.")
		},
	})
	const { LooseleafBookPage } = load(
		"apps/web/features/looseleaf-books/components/looseleaf-book-page.tsx",
		{
			react,
			"@repo/contracts": definitions,
			"next/navigation": {
				useRouter: () => ({
					push: value => navigation.push(value),
					replace: value => {
						navigation.push(value)
						searchParams = new URLSearchParams(value.split("?")[1])
					},
				}),
				useSearchParams: () => searchParams,
			},
			"sonner": { toast: { success() {}, error() {} } },
			"@/features/accounting-fmis/lib/accounting-report-download": {
				downloadAccountingCsv(fileName, columns, rows) {
					downloads.push({ format: "csv", fileName, columns, rows })
				},
				async downloadAccountingPdf(report) {
					downloads.push({ format: "pdf", ...report })
				},
			},
			"../api/use-looseleaf-books": {
				useLooseleafBooksQuery: () => ({
					data: {
						company: {
							id: "company-a",
							legalName: "Test company",
							tin: "000",
							businessAddress: "",
						},
						records,
					},
					isLoading: false,
					isError: false,
				}),
				useCreateLooseleafSourceDocumentMutation: mutation("create"),
				useUpdateLooseleafSourceDocumentMutation: mutation("update"),
				useDeleteLooseleafSourceDocumentMutation: mutation("delete"),
			},
		}
	)
	function render() {
		cursor = effectCursor = 0
		dirty = false
		tree = LooseleafBookPage({ kind })
		for (const effect of effects.splice(0)) effect()
	}
	function flush() {
		for (let i = 0; i < 10; i++) {
			render()
			if (!dirty) return
		}
		throw new Error("Book view did not settle.")
	}
	flush()
	return {
		writes,
		navigation,
		downloads,
		get nodes() {
			return nodes(tree)
		},
		get text() {
			return text(tree)
		},
		press(label) {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(button, `Book has a ${label} button`)
			button.props.onClick()
			flush()
		},
		view(record) {
			const action = nodes(tree).find(
				node => node.type === "Button" && node.props["aria-label"] === `View ${record.referenceNo}`
			)
			assert.ok(action, "journal row has its View action")
			action.props.onClick()
			flush()
		},
		close() {
			const dialog = nodes(tree).find(node => node.type === "Dialog" && node.props.open)
			assert.ok(dialog, "a journal detail dialog is open")
			dialog.props.onOpenChange(false)
			flush()
		},
		clickInvoiceNumber(record) {
			const tableRow = nodes(tree).find(node => node.type === "TableRow" && node.key === record.id)
			assert.ok(tableRow, "the selected journal row exists")
			const action = nodes(tableRow).find(
				node => node.type === "button" && text(node) === record.invoiceNo
			)
			assert.ok(action, "a linked invoice number is an accessible button")
			action.props.onClick()
			flush()
		},
	}
}

test("Sales Book View opens the exact source invoice and changes safely between journal records", () => {
	const first = row(7, 41),
		second = row(8, 84)
	const page = mount([first, second])
	assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
	page.view(first)
	let previews = page.nodes.filter(node => node.type === "InvoicePdfPreview")
	assert.equal(previews.length, 1)
	assert.equal(previews[0].props.bookSourceId, first.id)
	assert.equal(previews[0].props.invoiceId, first.sourceInvoiceId)
	assert.equal(previews[0].props.bookKind, "sales-book-journal")
	assert.equal(previews[0].props.documentNumber, first.invoiceNo)
	assert.equal(page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length, 0)
	assert.match(page.text, /Source invoice/)
	assert.match(page.text, /Test journal entry 7/)
	page.close()
	assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
	page.view(second)
	previews = page.nodes.filter(node => node.type === "InvoicePdfPreview")
	assert.equal(previews.length, 1)
	assert.equal(previews[0].props.bookSourceId, second.id)
	assert.equal(previews[0].props.invoiceId, second.sourceInvoiceId)
	assert.equal(page.writes.length, 0)
	assert.equal(page.navigation.length, 0)
})

test("the invoice number opens the matching source even when two rows share a printed number", () => {
	const first = row(7, 41),
		second = row(8, 84)
	const page = mount([first, second])
	page.clickInvoiceNumber(second)
	const preview = page.nodes.find(node => node.type === "InvoicePdfPreview")
	assert.ok(preview)
	assert.equal(preview.props.bookSourceId, second.id)
	assert.equal(preview.props.invoiceId, 84)
	assert.equal(page.writes.length, 0)
})

test("Cash Receipts View opens the paid invoice rather than the payment source record", () => {
	const first = receipt(71, 41, 941),
		second = receipt(72, 84, 984)
	const page = mount([first, second], "cash-receipts-journal")
	assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
	for (const record of [first, second]) {
		page.view(record)
		const previews = page.nodes.filter(node => node.type === "InvoicePdfPreview")
		assert.equal(previews.length, 1)
		assert.equal(previews[0].props.bookSourceId, record.id)
		assert.equal(previews[0].props.bookKind, "cash-receipts-journal")
		assert.equal(previews[0].props.invoiceId, record.sourceInvoiceId)
		assert.notEqual(previews[0].props.invoiceId, record.paymentId)
		assert.notEqual(previews[0].props.invoiceId, Number(record.sourceRecordId))
		assert.equal(previews[0].props.documentNumber, record.invoiceNo)
		assert.equal(
			page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length,
			0
		)
		assert.match(page.text, /Paid invoice/)
		assert.match(page.text, new RegExp(`Test journal entry ${record.id}`))
		page.close()
		assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
	}
	assert.equal(page.writes.length, 0)
	assert.equal(page.navigation.length, 0)
})

test("a Cash Receipts invoice number opens its selected invoice despite duplicate printed numbers", () => {
	const first = receipt(71, 41, 941),
		second = receipt(72, 84, 984)
	const page = mount([first, second], "cash-receipts-journal")
	page.clickInvoiceNumber(second)
	const previews = page.nodes.filter(node => node.type === "InvoicePdfPreview")
	assert.equal(previews.length, 1)
	assert.equal(previews[0].props.bookSourceId, second.id)
	assert.equal(previews[0].props.bookKind, "cash-receipts-journal")
	assert.equal(previews[0].props.invoiceId, second.sourceInvoiceId)
	assert.equal(page.writes.length, 0)
	assert.equal(page.navigation.length, 0)
})

test("an unresolved receipt never substitutes its payment ID or printed invoice number", () => {
	const linked = receipt(71, 84, 941)
	for (const sourceInvoiceId of [null, undefined, 0, -1, "41", 41.5]) {
		const unresolved = receipt(72, sourceInvoiceId, 41, { invoiceNo: "41" })
		const page = mount([linked, unresolved], "cash-receipts-journal")
		page.view(linked)
		assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 1)
		page.close()
		page.view(unresolved)
		assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
		const unavailable = page.nodes.find(node => node.props?.role === "status")
		assert.ok(unavailable, "the missing paid invoice is announced accessibly")
		assert.match(text(unavailable), /No linked invoice is available for this receipt entry\./)
		assert.match(page.text, /Paid invoice/)
		assert.match(page.text, /Test journal entry 72/)
		assert.equal(page.writes.length, 0)
		assert.equal(page.navigation.length, 0)
	}
})

test("manual or unresolved entries do not guess an invoice from its printed number or source id", () => {
	for (const overrides of [
		{
			sourceModule: null,
			sourceRecordId: null,
			canonicalJournalEntryId: null,
			sourceInvoiceId: null,
		},
		{ sourceModule: "sales-invoice", sourceRecordId: "41", sourceInvoiceId: undefined },
		{ sourceInvoiceId: 0 },
		{ sourceInvoiceId: -1 },
		{ sourceInvoiceId: "41" },
		{ sourceInvoiceId: 41.5 },
		{ sourceInvoiceId: Number.MAX_SAFE_INTEGER + 1 },
	]) {
		const missing = row(7, 41, { ...overrides, invoiceNo: "41" })
		const page = mount([missing])
		page.view(missing)
		assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
		const unavailable = page.nodes.find(node => node.props?.role === "status")
		assert.ok(unavailable, "an unavailable source is announced accessibly")
		assert.match(text(unavailable), /No linked invoice is available for this journal entry\./)
		assert.match(page.text, /Test journal entry 7/)
		assert.equal(page.writes.length, 0)
	}
})

test("Purchases View opens the uploaded supplier invoice for the exact selected journal entry", () => {
	const first = purchase(21, 701),
		second = purchase(22, 702)
	const page = mount([first, second], "purchases-book-journal")
	assert.equal(page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length, 0)
	for (const record of [first, second]) {
		page.view(record)
		const viewers = page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer")
		assert.equal(viewers.length, 1)
		assert.equal(viewers[0].props.bookSourceId, record.id)
		assert.notEqual(viewers[0].props.bookSourceId, record.sourcePurchaseInvoiceId)
		assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
		assert.match(page.text, /Supplier invoice/)
		assert.match(page.text, new RegExp(`Test journal entry ${record.id}`))
		page.close()
		assert.equal(
			page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length,
			0
		)
	}
	assert.equal(page.writes.length, 0)
	assert.equal(page.navigation.length, 0)
})

test("Purchase Book Journal shows its linked PO numbers in the table and read-only details", () => {
	const linked = purchase(91, 701, {
		purchaseOrderId: 20,
		purchaseOrderNo: "PO-020",
		purchaseOrderReferenceNo: "SUPPLIER-ORDER-020",
	})
	const page = mount([linked], "purchases-book-journal")
	assert.match(page.text, /PO NO\./)
	assert.match(page.text, /PO REFERENCE NO\./)
	assert.match(page.text, /PO-020/)
	assert.match(page.text, /SUPPLIER-ORDER-020/)
	page.view(linked)
	const descriptions = page.nodes.filter(node => node.type === "dt").map(text)
	assert.ok(descriptions.includes("PO No."))
	assert.ok(descriptions.includes("PO Reference No."))
	assert.match(page.text, /PO-020/)
	assert.match(page.text, /SUPPLIER-ORDER-020/)
	assert.equal(page.writes.length, 0)
	assert.equal(page.navigation.length, 0, "PBJ-only readers are not sent to a denied PO page")
})

test("direct purchase journal rows keep missing PO references as dashes", () => {
	const direct = purchase(92, 702)
	const page = mount([direct], "purchases-book-journal")
	const tableRow = page.nodes.find(node => node.type === "TableRow" && node.key === direct.id)
	const orderColumns = definitions.LOOSELEAF_BOOK_DEFINITIONS[
		"purchases-book-journal"
	].columns.filter(column => column.key.startsWith("purchaseOrder"))
	assert.equal(orderColumns.length, 2)
	const cells = nodes(tableRow).filter(node => node.type === "TableCell")
	assert.ok(cells.filter(cell => text(cell) === "—").length >= 2)
	page.view(direct)
	for (const label of ["PO No.", "PO Reference No."]) {
		const dt = page.nodes.find(node => node.type === "dt" && text(node) === label)
		const group = page.nodes.find(
			node =>
				node.type === "div" &&
				Array.isArray(node.props.children) &&
				node.props.children.includes(dt)
		)
		assert.ok(group)
		assert.equal(text(nodes(group).find(node => node.type === "dd")), "—")
	}
	assert.equal(page.writes.length, 0)
})

test("Purchases View does not infer an upload link from a source record, sales ID, or invoice number", () => {
	const linked = purchase(21, 701)
	for (const sourcePurchaseInvoiceId of [
		null,
		undefined,
		0,
		-1,
		"701",
		701.5,
		Number.MAX_SAFE_INTEGER + 1,
	]) {
		const unresolved = purchase(22, sourcePurchaseInvoiceId, {
			sourceRecordId: "701",
			sourceInvoiceId: 701,
			invoiceNo: "701",
		})
		const page = mount([linked, unresolved], "purchases-book-journal")
		page.view(linked)
		assert.equal(
			page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length,
			1
		)
		page.close()
		page.view(unresolved)
		assert.equal(
			page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length,
			0
		)
		assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
		const unavailable = page.nodes.find(node => node.props?.role === "status")
		assert.ok(unavailable, "a missing supplier invoice link is announced accessibly")
		assert.match(
			text(unavailable),
			/No linked purchase invoice is available for this journal entry\./
		)
		assert.match(page.text, /Supplier invoice/)
		assert.match(page.text, /Test journal entry 22/)
		assert.equal(page.writes.length, 0)
		assert.equal(page.navigation.length, 0)
	}
})

test("unlinked cash disbursements do not substitute a sales or supplier invoice for payment proof", () => {
	const disbursement = purchase(9, 701, {
		journalKind: "cash_disbursements",
		sourceInvoiceId: 41,
	})
	const page = mount([disbursement], "cash-disbursements-journal")
	page.view(disbursement)
	assert.match(page.text, /Test journal entry 9/)
	assert.doesNotMatch(page.text, /Source invoice|Paid invoice|Supplier invoice/)
	assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
	assert.equal(page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length, 0)
	assert.equal(page.nodes.filter(node => node.type === "PaymentProofAttachmentViewer").length, 0)
	assert.match(page.text, /No linked purchase payment is available for this journal entry\./)
	assert.equal(page.writes.length, 0)
	assert.equal(page.navigation.length, 0)
})

test("Cash Disbursements View selects proof by the exact journal entry and its trusted voucher link", () => {
	const first = purchase(31, 701, {
			journalKind: "cash_disbursements",
			sourcePaymentVoucherId: 91,
		}),
		second = purchase(32, 701, { journalKind: "cash_disbursements", sourcePaymentVoucherId: 92 })
	const page = mount([first, second], "cash-disbursements-journal")
	for (const record of [first, second]) {
		page.view(record)
		const viewers = page.nodes.filter(node => node.type === "PaymentProofAttachmentViewer")
		assert.equal(viewers.length, 1)
		assert.equal(viewers[0].props.bookSourceId, record.id)
		assert.notEqual(viewers[0].props.bookSourceId, record.sourcePaymentVoucherId)
		assert.notEqual(viewers[0].props.bookSourceId, record.sourcePurchaseInvoiceId)
		assert.match(page.text, /Proof of payment/)
		assert.equal(page.nodes.filter(node => node.type === "InvoicePdfPreview").length, 0)
		assert.equal(
			page.nodes.filter(node => node.type === "SupplierInvoiceAttachmentViewer").length,
			0
		)
		page.close()
		assert.equal(page.nodes.filter(node => node.type === "PaymentProofAttachmentViewer").length, 0)
	}
	assert.equal(page.writes.length, 0)
})

test("cash and check views isolate displayed rows, totals, proof previews, and downloaded books", () => {
	const methods = ["cash", "check", "ada", "bank_transfer", null]
	const records = methods.map((paymentMethod, index) =>
		purchase(30 + index, 701, {
			journalKind: "cash_disbursements",
			paymentMethod,
			paymentReference: `PAYMENT-${index}`,
			sourcePaymentVoucherId: 90 + index,
			grossAmount: ((index + 1) * 100).toFixed(2),
		})
	)
	const page = mount(records, "cash-disbursements-journal")
	const expectedViewLabels = records.map(record => `View ${record.referenceNo}`)
	const viewButtons = () =>
		page.nodes
			.map(node => node.props?.["aria-label"])
			.filter(label => expectedViewLabels.includes(label))
	const summary = () => page.nodes.find(node => node.type === "FinanceSummaryStrip").props.items
	assert.equal(viewButtons().length, 5)
	assert.ok(page.nodes.some(node => node.type === "EJournalExportButton"))
	page.view(records[1])
	assert.ok(page.nodes.some(node => node.type === "PaymentProofAttachmentViewer"))

	page.press("Cash only")
	assert.equal(page.navigation.at(-1), "/accounting/cash-disbursements-journal?instrument=cash")
	assert.equal(viewButtons().join(), `View ${records[0].referenceNo}`)
	assert.equal(summary()[0].value, 1)
	assert.match(String(summary()[1].value), /100\.00/)
	assert.ok(!page.nodes.some(node => node.type === "PaymentProofAttachmentViewer"))
	assert.ok(!page.nodes.some(node => node.type === "EJournalExportButton"))
	page.press("Download CSV")
	page.press("Download PDF")
	assert.equal(page.downloads.length, 2)
	for (const download of page.downloads) {
		assert.equal(download.fileName, "cash-only-disbursements-journal")
		assert.equal(download.rows.length, 1)
		assert.equal(download.rows[0][1], records[0].referenceNo)
		assert.equal(download.rows[0][4], "PAYMENT-0")
	}
	assert.match(page.downloads[1].title, /\(Cash only\)$/)
	page.view(records[0])
	assert.equal(
		page.nodes.find(node => node.type === "PaymentProofAttachmentViewer").props.bookSourceId,
		records[0].id
	)
	page.close()

	page.press("Check Disbursements Journal")
	assert.equal(page.navigation.at(-1), "/accounting/cash-disbursements-journal?instrument=check")
	assert.equal(viewButtons().join(), `View ${records[1].referenceNo}`)
	assert.ok(!page.nodes.some(node => node.type === "EJournalExportButton"))
	page.press("Download CSV")
	assert.equal(page.downloads.at(-1).fileName, "check-disbursements-journal")
	assert.equal(page.downloads.at(-1).rows[0][4], "PAYMENT-1")
	page.press("All Disbursements")
	assert.equal(viewButtons().length, records.length)
	assert.ok(page.nodes.some(node => node.type === "EJournalExportButton"))
	assert.equal(page.writes.length, 0)
})

test("Cash Disbursements never guesses proof from sourceRecordId, invoice ID, or a printed reference", () => {
	for (const sourcePaymentVoucherId of [
		null,
		undefined,
		0,
		-1,
		"91",
		91.5,
		Number.MAX_SAFE_INTEGER + 1,
	]) {
		const record = purchase(31, 91, {
			journalKind: "cash_disbursements",
			sourcePaymentVoucherId,
			sourceRecordId: "91",
			sourceInvoiceId: 91,
		})
		const page = mount([record], "cash-disbursements-journal")
		page.view(record)
		assert.equal(page.nodes.filter(node => node.type === "PaymentProofAttachmentViewer").length, 0)
		assert.match(page.text, /No linked purchase payment is available for this journal entry\./)
		assert.equal(page.writes.length, 0)
	}
})
