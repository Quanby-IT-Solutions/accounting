"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Add01Icon, Eye, ReceiptDollarIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { withholdingForAtc } from "@repo/contracts/withholding-amount"

import { OverrideDeleteButton } from "@/core/components/accounting/override-delete-button"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import {
	useApPostingAccountsQuery,
	useApproveApSupplierInvoiceMutation,
	useApPurchaseOrderQuery,
	useApPurchaseOrdersQuery,
	useApSupplierInvoicesQuery,
	useApVouchersQuery,
	useCreateApPurchaseOrderMutation,
	useCreateApSupplierInvoiceMutation,
	useCreateApVoucherMutation,
	usePostApSupplierInvoiceMutation,
	useReverseApVoucherMutation,
	type ApSupplierInvoice,
} from "@/features/accounts-payable/api/use-accounts-payable-ap"
import {
	createPaymentProofAttachmentUploader,
	validatePaymentProofFile,
} from "@/features/accounts-payable/lib/payment-proof-attachment"
import { normalizePurchaseInvoiceOcr } from "@/features/accounts-payable/lib/purchase-invoice-ocr"
import {
	purchaseLineAmounts,
	suggestedVat,
	type PurchaseVatTreatment,
} from "@/features/accounts-payable/lib/purchase-vat"
import {
	createSupplierInvoiceAttachmentUploader,
	validateSupplierInvoiceFile,
} from "@/features/accounts-payable/lib/supplier-invoice-attachment"
import { useBirFormsQuery } from "@/features/bir-compliance/api/use-bir-compliance"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useSuppliersQuery } from "@/features/gam/suppliers/api/use-suppliers"
import {
	SourceDocumentOcrDialog,
	type SourceDocumentOcrResult,
} from "@/features/source-document-ocr/components/source-document-ocr-dialog"
import {
	invoiceOcrAmountMismatch,
	invoiceOcrField,
	invoiceOcrHasUnreadableAmounts,
	matchInvoiceOcrParty,
} from "@/features/source-document-ocr/lib/invoice-ocr-mapping"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"

const NO_ATC_VALUE = "__none__"
const tabs = ["purchase-orders", "invoices", "vouchers"] as const
type Tab = (typeof tabs)[number]
const TAB_LABEL: Record<Tab, string> = {
	"purchase-orders": "Purchase Orders",
	"invoices": "Purchase Invoices",
	"vouchers": "Vouchers",
}

function parseNumeric(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}
function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return `PHP ${amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

type PostingAccountOption = {
	id: number
	accountCode: string
	accountName: string
	accountType: string
}

function postingAccountLabel(account: Pick<PostingAccountOption, "accountCode" | "accountName">) {
	return `${account.accountCode} - ${account.accountName}`
}

function findPostingAccount(
	accounts: PostingAccountOption[] | undefined,
	id: number | string | null | undefined
) {
	if (id === null || id === undefined || id === "") return undefined
	return accounts?.find(account => String(account.id) === String(id))
}

function orderedPostingAccounts(accounts: PostingAccountOption[] | undefined, firstType: string) {
	const preferred = firstType.trim().toLowerCase()
	return [...(accounts ?? [])].sort(
		(left, right) =>
			Number(right.accountType.trim().toLowerCase() === preferred) -
				Number(left.accountType.trim().toLowerCase() === preferred) ||
			left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true })
	)
}
function filingMonthLabel(key: string) {
	const [year, month] = key.split("-").map(Number)
	if (!year || !month) return key
	return new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-PH", {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	})
}

function chip(status: string) {
	const s = status.toLowerCase()
	if (["approved", "posted", "paid", "closed"].includes(s))
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (["pending", "draft", "unposted"].includes(s))
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (["disputed", "cancelled", "reversed"].includes(s))
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	if (s !== "none") return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}
function paymentStatus(
	invoice: Pick<
		ApSupplierInvoice,
		"paymentStatus" | "historicalRecord" | "historicalFactsConfirmed" | "postingStatus"
	>
) {
	if (invoice.historicalRecord && invoice.postingStatus === "unposted")
		return invoice.historicalFactsConfirmed ? "Ready to post" : "Historical draft · unconfirmed"
	return invoice.paymentStatus === "paid" ? "Paid" : "For Payment"
}

type InvoiceLineForm = {
	id: string
	description: string
	atc: string
	quantity: string
	unitCost: string
	taxAmount: string
	vatTreatment: PurchaseVatTreatment
	vatOverridden: boolean
	withholdingAmount: string
	withholdingOverridden: boolean
}
type InvForm = {
	historicalRecord: boolean
	historicalBuyerVatRegistrationType: "" | "vat" | "non_vat"
	supplierId: string
	invoiceNo: string
	invoiceDate: string
	dueDate: string
	purchaseOrderId: string
	lines: InvoiceLineForm[]
	notes: string
}
type VoucherForm = { supplierInvoiceId: string; amount: string; paymentReference: string }

const EMPTY_INV: InvForm = {
	historicalRecord: false,
	historicalBuyerVatRegistrationType: "",
	supplierId: "",
	invoiceNo: "",
	invoiceDate: new Date().toISOString().slice(0, 10),
	dueDate: "",
	purchaseOrderId: "",
	lines: [
		{
			id: "line-1",
			description: "",
			atc: "",
			quantity: "1",
			unitCost: "",
			taxAmount: "0.00",
			vatTreatment: "vatable",
			vatOverridden: false,
			withholdingAmount: "0.00",
			withholdingOverridden: false,
		},
	],
	notes: "",
}
const EMPTY_VOUCHER: VoucherForm = { supplierInvoiceId: "1", amount: "1000", paymentReference: "" }

export default function PurchaseDocumentsWorkspace({
	documentKind = "invoice",
}: { documentKind?: "invoice" | "purchase_order" } = {}) {
	const isPurchaseOrder = documentKind === "purchase_order"
	const { data: session, isPending } = authClient.useSession()
	const user = session?.user as
		| {
				isAdmin?: boolean
				role?: string
				workspaceRole?: string
				isReadOnlyWorkspace?: boolean
		  }
		| undefined
	const canWrite = Boolean(
		user &&
		!user.isReadOnlyWorkspace &&
		user.workspaceRole !== "viewer" &&
		(user.isAdmin || user.role === "accountant" || user.workspaceRole === "administrator")
	)
	const router = useRouter()
	const searchParams = useSearchParams()
	const [activeTab, setActiveTab] = useState<Tab>(isPurchaseOrder ? "purchase-orders" : "invoices")
	const sourceSearch = searchParams.get("search") ?? ""
	const [search, setSearch] = useState(sourceSearch)
	useEffect(() => setSearch(sourceSearch), [sourceSearch])
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [isOcrOpen, setIsOcrOpen] = useState(false)
	const ocrSession = useRef({ returnToForm: false, applied: false })
	const [pendingOcr, setPendingOcr] = useState<{
		result: SourceDocumentOcrResult
		file?: File
	} | null>(null)
	const [ocrReview, setOcrReview] = useState<string[]>([])
	const [ocrSupplier, setOcrSupplier] = useState<{
		name: string
		tin: string
		address: string
	} | null>(null)
	const [ocrSourceAmounts, setOcrSourceAmounts] = useState<{ total: string; vat: string } | null>(
		null
	)
	const [formError, setFormError] = useState<string | null>(null)
	const [invForm, setInvForm] = useState<InvForm>(EMPTY_INV)
	const [inputVatAccountId, setInputVatAccountId] = useState("")
	const [saveInputVatAccount, setSaveInputVatAccount] = useState(true)
	const [withholdingAccountId, setWithholdingAccountId] = useState("")
	const [saveWithholdingAccount, setSaveWithholdingAccount] = useState(true)
	const postingAccountsQuery = useApPostingAccountsQuery()
	const [ewtLateDataAcknowledged, setEwtLateDataAcknowledged] = useState(false)
	const isHistoricalInvoice = !isPurchaseOrder && invForm.historicalRecord
	const [paymentMethod, setPaymentMethod] = useState<
		"cash" | "card" | "bank_transfer" | "check" | "ewallet"
	>("cash")
	const [paymentReference, setPaymentReference] = useState("")
	const [paymentDate, setPaymentDate] = useState("")
	const [paymentProofFile, setPaymentProofFile] = useState<File | null>(null)
	const uploadPaymentProof = useRef(createPaymentProofAttachmentUploader())
	const paymentRequestReference = useRef("")
	const invoiceSubmission = useRef(false)
	const [viewPurchaseOrderId, setViewPurchaseOrderId] = useState<number | null>(null)
	const [supplierInvoiceFile, setSupplierInvoiceFile] = useState<File | null>(null)
	const uploadSupplierInvoice = useRef(createSupplierInvoiceAttachmentUploader())
	const [isUploadingInvoice, setIsUploadingInvoice] = useState(false)
	const [viewInvoice, setViewInvoice] = useState<ApSupplierInvoice | null>(null)
	const [historyRegistration, setHistoryRegistration] = useState<"" | "vat" | "non_vat">("")
	const [historyConfirmed, setHistoryConfirmed] = useState(false)
	const [historyPayableConfirmed, setHistoryPayableConfirmed] = useState(false)
	const [historyFile, setHistoryFile] = useState<File | null>(null)
	const [historyError, setHistoryError] = useState<string | null>(null)
	const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null)
	const [voucherForm, setVoucherForm] = useState<VoucherForm>(EMPTY_VOUCHER)
	const voucherRequestReference = useRef("")

	// The invoice date decides the EWT month, so the alert follows the chosen date exactly.
	const invoiceEwtPeriod = (() => {
		const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(invForm.invoiceDate)
		if (!match) return null
		const month = Number(match[2])
		if (month < 1 || month > 12) return null
		return { year: Number(match[1]), key: `${match[1]}-${match[2]}` }
	})()
	const invoiceEwtMonthKey = invoiceEwtPeriod?.key ?? ""
	const ewtFormsQuery = useBirFormsQuery(
		{ formType: "0619-E", filingYear: invoiceEwtPeriod?.year },
		isFormOpen && !isPurchaseOrder && Boolean(invoiceEwtPeriod)
	)
	const submittedEwtMonth = useMemo(() => {
		if (!invoiceEwtPeriod || !ewtFormsQuery.data) return null
		const matches = ewtFormsQuery.data.filter(record => {
			if (record.status !== "submitted") return false
			const formData = record.formData as { monthOf?: unknown } | null
			return String(formData?.monthOf ?? "").slice(0, 7) === invoiceEwtPeriod.key
		})
		return matches.reduce<(typeof matches)[number] | null>(
			(latest, record) => (!latest || record.updatedAt > latest.updatedAt ? record : latest),
			null
		)
	}, [ewtFormsQuery.data, invoiceEwtPeriod?.key])
	useEffect(() => setEwtLateDataAcknowledged(false), [invoiceEwtMonthKey, isHistoricalInvoice])
	const needsEwtLateDataAcknowledgement = Boolean(submittedEwtMonth) && !ewtLateDataAcknowledged

	const posQuery = useApPurchaseOrdersQuery(
		isPurchaseOrder
			? { search: search.trim() || undefined }
			: {
					forInvoice: true,
					supplierId: invForm.supplierId ? Number(invForm.supplierId) : undefined,
				},
		isPurchaseOrder || (isFormOpen && !isHistoricalInvoice && Boolean(invForm.supplierId))
	)
	const invoicesQuery = useApSupplierInvoicesQuery(
		{ search: search.trim() || undefined },
		!isPurchaseOrder
	)
	const vouchersQuery = useApVouchersQuery({ search: search.trim() || undefined }, false)
	const purchaseOrderQuery = useApPurchaseOrderQuery(viewPurchaseOrderId, isPurchaseOrder)
	const viewPurchaseOrder =
		!purchaseOrderQuery.isFetching &&
		!purchaseOrderQuery.isError &&
		purchaseOrderQuery.data?.id === viewPurchaseOrderId
			? purchaseOrderQuery.data
			: null
	const suppliersQuery = useSuppliersQuery()

	const createPo = useCreateApPurchaseOrderMutation()
	const createInvoice = useCreateApSupplierInvoiceMutation()
	const approveInvoice = useApproveApSupplierInvoiceMutation()
	const postInvoice = usePostApSupplierInvoiceMutation()
	const createVoucher = useCreateApVoucherMutation()
	const reverseVoucher = useReverseApVoucherMutation()
	useEffect(() => {
		setHistoryRegistration(viewInvoice?.historicalBuyerVatRegistrationType ?? "")
		setHistoryConfirmed(false)
		setHistoryPayableConfirmed(false)
		setHistoryFile(null)
		setHistoryError(null)
	}, [viewInvoice?.id])

	useEffect(() => {
		let cancelled = false
		setAttachmentPreviewUrl(null)
		if (!viewInvoice?.attachmentKey) return
		void fetch(
			`${getApiUrl()}/upload/presigned-download-url?key=${encodeURIComponent(viewInvoice.attachmentKey)}`,
			{ credentials: "include" }
		)
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load the supplier invoice document.")
				return (await response.json()) as { url?: string }
			})
			.then(payload => {
				if (!cancelled) setAttachmentPreviewUrl(payload.url ?? null)
			})
			.catch(() => {
				if (!cancelled) setAttachmentPreviewUrl(null)
			})
		return () => {
			cancelled = true
		}
	}, [viewInvoice])

	useEffect(() => {
		setActiveTab(isPurchaseOrder ? "purchase-orders" : "invoices")
		if (searchParams.get("ocr") === "1") {
			setIsOcrOpen(true)
		} else if (searchParams.get("create") === "1") {
			setIsFormOpen(true)
		}
		if (searchParams.get("ocr") === "1" || searchParams.get("create") === "1") {
			router.replace(
				isPurchaseOrder ? "/accounting/purchase-orders" : "/accounting/accounts-payable",
				{ scroll: false }
			)
		}
		const requestedId = Number(searchParams.get("view"))
		if (isPurchaseOrder && Number.isSafeInteger(requestedId) && requestedId > 0)
			setViewPurchaseOrderId(requestedId)
	}, [router, searchParams, isPurchaseOrder])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{ label: "Finance", href: "/accounting?category=finance" },
		{ label: isPurchaseOrder ? "Purchase Orders" : "Purchase Invoices" },
	]

	const pos = posQuery.data ?? []
	const invoices = invoicesQuery.data ?? []
	// Invoices dated in a month whose 0619-E is already submitted are late data:
	// that month's remittance understates the tax withheld until it is amended.
	const submittedEwtFormsQuery = useBirFormsQuery(
		{ formType: "0619-E" },
		!isPurchaseOrder && activeTab === "invoices" && invoices.length > 0
	)
	const ewtLateDataMonths = useMemo(() => {
		const submitted = submittedEwtFormsQuery.data
		if (!submitted) return []
		// One 0619-E per month, so the newest submitted copy is the filed one.
		const submittedAtByMonth = new Map<string, number>()
		for (const record of submitted) {
			if (record.status !== "submitted") continue
			const formData = record.formData as { monthOf?: unknown } | null
			const monthKey = String(formData?.monthOf ?? "").slice(0, 7)
			if (!/^\d{4}-\d{2}$/.test(monthKey)) continue
			const submittedAt = Date.parse(record.updatedAt)
			if (!Number.isFinite(submittedAt)) continue
			const existing = submittedAtByMonth.get(monthKey)
			if (existing === undefined || submittedAt > existing) {
				submittedAtByMonth.set(monthKey, submittedAt)
			}
		}
		const countByMonth = new Map<string, number>()
		for (const invoice of invoices) {
			const monthKey = String(invoice.invoiceDate ?? "").slice(0, 7)
			const submittedAt = submittedAtByMonth.get(monthKey)
			if (submittedAt === undefined) continue
			const addedAt = Date.parse(invoice.createdAt)
			if (!Number.isFinite(addedAt) || addedAt <= submittedAt) continue
			countByMonth.set(monthKey, (countByMonth.get(monthKey) ?? 0) + 1)
		}
		return [...countByMonth.entries()]
			.sort(([left], [right]) => right.localeCompare(left))
			.map(([key, count]) => ({ key, count, label: filingMonthLabel(key) }))
	}, [submittedEwtFormsQuery.data, invoices])
	const vouchers = vouchersQuery.data ?? []
	const suppliers = suppliersQuery.data ?? []
	const selectedSupplier = suppliers.find(supplier => String(supplier.id) === invForm.supplierId)
	// A purchase-order line may only carry an ATC registered to the chosen supplier.
	const supplierAtcs = useMemo(() => {
		const codes = (selectedSupplier?.atc ?? [])
			.map(code => code.trim().toUpperCase())
			.filter(Boolean)
		return [...new Set(codes)].sort()
	}, [selectedSupplier])
	const eligiblePurchaseOrders = pos.filter(
		order =>
			order.supplierId === Number(invForm.supplierId) &&
			["draft", "approved"].includes(order.status) &&
			!order.hasLinkedInvoice &&
			parseNumeric(order.amountPaid) === 0 &&
			order.paymentStatus === "for_payment" &&
			parseNumeric(order.balanceDue) > 0
	)
	const selectedPurchaseOrder = eligiblePurchaseOrders.find(
		order => String(order.id) === invForm.purchaseOrderId
	)
	useEffect(() => {
		if (!ocrSupplier) return
		const matched = matchInvoiceOcrParty(
			(suppliersQuery.data ?? []).filter(supplier => supplier.status === "Active"),
			ocrSupplier.name,
			ocrSupplier.tin
		)
		if (!matched) return
		setInvForm(current =>
			current.supplierId ? current : { ...current, supplierId: String(matched.id) }
		)
	}, [suppliersQuery.data, ocrSupplier])
	const invoiceAmounts = invForm.lines.map(line =>
		purchaseLineAmounts(
			parseNumeric(line.quantity),
			parseNumeric(line.unitCost),
			parseNumeric(line.taxAmount),
			line.vatTreatment
		)
	)
	const invoiceSubtotal = invoiceAmounts.reduce((sum, line) => sum + line.net, 0)
	const invoiceTaxAmount = invoiceAmounts.reduce((sum, line) => sum + line.tax, 0)
	const invoiceWithholding = invForm.lines.reduce(
		(sum, line) => sum + parseNumeric(line.withholdingAmount),
		0
	)
	const invoiceTotal = invoiceAmounts.reduce((sum, line) => sum + line.total, 0)
	const invoiceAmountDue = invoiceTotal - invoiceWithholding
	const ocrTotalsMismatch = Boolean(
		ocrSourceAmounts &&
		(invoiceOcrAmountMismatch(invoiceTotal, ocrSourceAmounts.total) ||
			invoiceOcrAmountMismatch(invoiceTaxAmount, ocrSourceAmounts.vat))
	)
	const poPagination = useRecordPagination(pos, `${activeTab}|${search}|purchase-orders`)
	const invoicePagination = useRecordPagination(invoices, `${activeTab}|${search}|invoices`)
	const voucherPagination = useRecordPagination(vouchers, `${activeTab}|${search}|vouchers`)

	const metrics = useMemo(() => {
		const posted = invoices.filter(inv => inv.postingStatus === "posted")
		const payable = posted.reduce((sum, inv) => sum + parseNumeric(inv.balanceDue), 0)
		return {
			pos: pos.length,
			invoices: invoices.length,
			forPayment: posted.filter(inv => parseNumeric(inv.balanceDue) > 0.009).length,
			payable,
		}
	}, [pos, invoices])

	function openForm() {
		if (!canWrite || invoiceSubmission.current) return
		setFormError(null)
		setIsFormOpen(true)
	}

	function selectSupplierInvoiceFile(file: File | undefined) {
		setFormError(null)
		if (!file) {
			setSupplierInvoiceFile(null)
			return
		}
		const invalid = validateSupplierInvoiceFile(file)
		if (invalid) {
			setFormError(invalid)
			return
		}
		setSupplierInvoiceFile(file)
	}
	function selectPaymentProof(file: File | undefined) {
		setFormError(null)
		if (file) {
			const invalid = validatePaymentProofFile(file)
			if (invalid) {
				setFormError(invalid)
				return
			}
		}
		setPaymentProofFile(file ?? null)
	}

	function lineWithVat(line: InvoiceLineForm, patch: Partial<InvoiceLineForm>): InvoiceLineForm {
		let next = { ...line, ...patch }
		const quantity = parseNumeric(next.quantity)
		const unitCost = parseNumeric(next.unitCost)
		if (patch.vatTreatment && patch.vatTreatment !== "vatable")
			next = { ...next, taxAmount: "0.00", vatOverridden: false }
		else if (!next.vatOverridden && next.vatTreatment === "vatable") {
			next =
				next.unitCost.trim() && !isHistoricalInvoice
					? { ...next, taxAmount: suggestedVat(quantity, unitCost, next.vatTreatment).toFixed(2) }
					: { ...next, taxAmount: isHistoricalInvoice ? next.taxAmount : "" }
		}
		if (!next.withholdingOverridden) {
			const amounts = purchaseLineAmounts(
				parseNumeric(next.quantity),
				parseNumeric(next.unitCost),
				parseNumeric(next.taxAmount),
				next.vatTreatment
			)
			const code = next.atc.trim() || supplierAtcs[0]
			next = {
				...next,
				withholdingAmount: withholdingForAtc(amounts.net.toFixed(2), code).withholding ?? "0.00",
			}
		}
		return next
	}

	function updateInvoiceLine(
		id: string,
		field: "description" | "atc" | "quantity" | "unitCost" | "taxAmount" | "withholdingAmount",
		value: string
	) {
		setInvForm(current => ({
			...current,
			lines: current.lines.map(line => {
				if (line.id !== id) return line
				if (field === "taxAmount")
					return lineWithVat(line, { taxAmount: value, vatOverridden: true })
				if (field === "withholdingAmount")
					return lineWithVat(line, { withholdingAmount: value, withholdingOverridden: true })
				return lineWithVat(line, { [field]: value })
			}),
		}))
	}

	function updateVatTreatment(id: string, treatment: PurchaseVatTreatment) {
		setInvForm(current => ({
			...current,
			lines: current.lines.map(line =>
				line.id === id ? lineWithVat(line, { vatTreatment: treatment, vatOverridden: false }) : line
			),
		}))
	}

	function addInvoiceLine() {
		setInvForm(current => ({
			...current,
			lines: [
				...current.lines,
				{
					id: `line-${Date.now()}`,
					description: "",
					atc: "",
					quantity: "1",
					unitCost: "",
					taxAmount: "0.00",
					vatTreatment: "vatable",
					vatOverridden: false,
					withholdingAmount: "0.00",
					withholdingOverridden: false,
				},
			],
		}))
	}

	function removeInvoiceLine(id: string) {
		setInvForm(current => ({
			...current,
			lines:
				current.lines.length === 1 ? current.lines : current.lines.filter(line => line.id !== id),
		}))
	}

	async function handleCreateInvoice() {
		if (invoiceSubmission.current || !canWrite) return
		setFormError(null)
		if (!isPurchaseOrder && needsEwtLateDataAcknowledgement) {
			setFormError(
				`Acknowledge that this invoice is late data for ${filingMonthLabel(invoiceEwtMonthKey)} before saving.`
			)
			return
		}
		if (ocrTotalsMismatch) {
			setFormError("Match the invoice total and tax to the source document before saving.")
			return
		}
		if (!isPurchaseOrder && !invForm.invoiceNo.trim()) {
			setFormError("Supplier invoice number is required.")
			return
		}
		if (
			!isPurchaseOrder &&
			!isHistoricalInvoice &&
			invForm.purchaseOrderId &&
			(posQuery.isError || posQuery.isFetching || !selectedPurchaseOrder)
		) {
			setFormError(
				"The selected purchase order is no longer available. Refresh its details or choose Direct purchase before saving."
			)
			return
		}
		if (
			isHistoricalInvoice &&
			(!invForm.invoiceDate || invForm.lines.some(line => !line.taxAmount.trim()))
		) {
			setFormError(
				"Enter the original date and each line's source tax amount, including zero. Leave unverified registration and payment facts unconfirmed."
			)
			return
		}
		if (
			invForm.lines.some(
				line =>
					!line.quantity.trim() ||
					!Number.isFinite(Number(line.quantity)) ||
					Number(line.quantity) <= 0 ||
					!line.unitCost.trim() ||
					!Number.isFinite(Number(line.unitCost)) ||
					Number(line.unitCost) < 0
			)
		) {
			setFormError("Enter a valid quantity and unit cost for every invoice item.")
			return
		}
		if (
			invForm.lines.some(line => {
				const inclusive = parseNumeric(line.quantity) * parseNumeric(line.unitCost)
				const vat = parseNumeric(line.taxAmount)
				return (
					line.taxAmount.trim() &&
					(!Number.isFinite(Number(line.taxAmount)) || vat < 0 || vat - inclusive > 0.001)
				)
			})
		) {
			setFormError("Enter a VAT amount from 0 up to the VAT-inclusive line amount for each item.")
			return
		}
		const enteredVat = invForm.lines.some(
			line => line.vatTreatment === "vatable" && parseNumeric(line.taxAmount) > 0
		)
		const enteredWithholding = invForm.lines.some(line => parseNumeric(line.withholdingAmount) > 0)
		if (
			enteredWithholding &&
			postingAccountsQuery.data?.withholdingPayableAccountId === null &&
			!withholdingAccountId.trim()
		) {
			setFormError("Choose the withholding tax payable account before saving.")
			return
		}
		if (enteredVat && postingAccountsQuery.isLoading) {
			setFormError("Wait for the Input VAT accounts to load before saving.")
			return
		}
		if (
			enteredVat &&
			postingAccountsQuery.data?.inputVatAccountId === null &&
			!inputVatAccountId.trim()
		) {
			setFormError("Choose the Input VAT account for this company before saving.")
			return
		}
		if (invForm.lines.some(line => !line.description.trim())) {
			setFormError("Each line item needs a description.")
			return
		}
		let attachmentSaved = false
		invoiceSubmission.current = true
		try {
			setIsUploadingInvoice(true)
			if (!invForm.supplierId.trim()) {
				setFormError("Select a supplier before creating the purchase document.")
				return
			}
			const attachment = supplierInvoiceFile
				? await uploadSupplierInvoice.current(supplierInvoiceFile)
				: null
			attachmentSaved = Boolean(attachment)
			const sourceInput = {
				supplierId: Number(invForm.supplierId),
				dueDate: invForm.dueDate || undefined,
				...(attachment
					? {
							attachmentKey: attachment.key,
							attachmentUrl: attachment.url,
							attachmentFileName: attachment.fileName,
							attachmentMimeType: attachment.mimeType,
							attachmentSize: attachment.size,
						}
					: {}),
				lines: invForm.lines.map(line => {
					const amounts = purchaseLineAmounts(
						parseNumeric(line.quantity),
						parseNumeric(line.unitCost),
						parseNumeric(line.taxAmount),
						line.vatTreatment
					)
					return {
						description: line.description.trim(),
						atc: line.atc?.trim() || undefined,
						quantity: parseNumeric(line.quantity),
						unitCost: amounts.unitCost,
						taxAmount: amounts.tax,
						withholdingAmount: parseNumeric(line.withholdingAmount),
					}
				}),
				notes: invForm.notes.trim() || undefined,
			}
			const postingChoice = {
				...(inputVatAccountId.trim()
					? { inputVatAccountId: Number(inputVatAccountId), saveInputVatAccount }
					: {}),
				...(withholdingAccountId.trim()
					? {
							withholdingPayableAccountId: Number(withholdingAccountId),
							saveWithholdingAccount,
						}
					: {}),
			}
			if (isPurchaseOrder) {
				await createPo.mutateAsync({
					...sourceInput,
					...postingChoice,
					referenceNo: invForm.invoiceNo.trim() || undefined,
					poDate: invForm.invoiceDate || undefined,
				})
			} else {
				const proof =
					!isHistoricalInvoice && paymentProofFile
						? await uploadPaymentProof.current(paymentProofFile)
						: null
				await createInvoice.mutateAsync({
					...sourceInput,
					...postingChoice,
					historicalRecord: isHistoricalInvoice,
					historicalBuyerVatRegistrationType: isHistoricalInvoice
						? invForm.historicalBuyerVatRegistrationType || undefined
						: undefined,
					invoiceNo: invForm.invoiceNo.trim(),
					invoiceDate: invForm.invoiceDate || undefined,
					...(!isHistoricalInvoice && selectedPurchaseOrder
						? { purchaseOrderId: selectedPurchaseOrder.id }
						: {}),
					...(isHistoricalInvoice ? { hasReceipt: Boolean(attachment) } : {}),
					...(!isHistoricalInvoice
						? {
								cashDisbursement: {
									paymentMethod,
									paymentReference:
										paymentReference.trim() ||
										(paymentRequestReference.current ||= `PI-PAY-${crypto.randomUUID()}`),
									paidAt: paymentDate || undefined,
									...(proof
										? {
												proofAttachmentKey: proof.key,
												proofAttachmentFileName: proof.fileName,
												proofAttachmentMimeType: proof.mimeType,
												proofAttachmentSize: proof.size,
											}
										: {}),
								},
							}
						: {}),
				})
			}
			setIsFormOpen(false)
			setInvForm(EMPTY_INV)
			resetPostingAccountChoice()
			setEwtLateDataAcknowledged(false)
			if (postingChoice.saveInputVatAccount || postingChoice.saveWithholdingAccount)
				void postingAccountsQuery.refetch()
			setSupplierInvoiceFile(null)
			setPaymentProofFile(null)
			setPaymentReference("")
			setPaymentDate("")
			paymentRequestReference.current = ""
			setOcrSourceAmounts(null)
			setOcrReview([])
			setOcrSupplier(null)
		} catch (error) {
			const message = getApiErrorMessage(error, "Failed to create purchase document.")
			setFormError(
				attachmentSaved
					? `${message} Your uploaded document is retained. Check whether the purchase document was created before retrying.`
					: message
			)
		} finally {
			setIsUploadingInvoice(false)
			invoiceSubmission.current = false
		}
	}

	function resetPostingAccountChoice() {
		setInputVatAccountId("")
		setSaveInputVatAccount(true)
		setWithholdingAccountId("")
		setSaveWithholdingAccount(true)
	}

	function openInvoiceOcr() {
		if (!canWrite || invoiceSubmission.current) return
		ocrSession.current = { returnToForm: isFormOpen, applied: false }
		setIsFormOpen(false)
		setIsOcrOpen(true)
	}
	function changeOcrOpen(open: boolean) {
		setIsOcrOpen(open)
		if (!open && ocrSession.current.returnToForm && !ocrSession.current.applied) setIsFormOpen(true)
	}
	function cancelOcrReplacement() {
		setPendingOcr(null)
		if (ocrSession.current.returnToForm) setIsFormOpen(true)
	}
	function commitOcrResult(result: SourceDocumentOcrResult, file?: File) {
		const extracted = normalizePurchaseInvoiceOcr(result)
		setOcrSourceAmounts(extracted.sourceAmounts)
		setOcrSupplier({
			name: extracted.supplierName,
			tin: extracted.supplierTin,
			address: extracted.supplierAddress,
		})
		const keepCurrent = ocrSession.current.returnToForm
		const supplier = matchInvoiceOcrParty(
			suppliers.filter(item => item.status === "Active"),
			extracted.supplierName,
			extracted.supplierTin
		)
		setInvForm((prev): InvForm => {
			const base: InvForm = keepCurrent
				? prev
				: {
						...EMPTY_INV,
						supplierId: "",
						invoiceNo: "",
						invoiceDate: "",
						lines: [
							{
								id: "line-1",
								description: "",
								atc: "",
								quantity: "",
								unitCost: "",
								taxAmount: "",
								vatTreatment: "vatable",
								vatOverridden: false,
								withholdingAmount: "0.00",
								withholdingOverridden: false,
							},
						],
						notes: "",
					}
			const lines: InvoiceLineForm[] = extracted.lines.length
				? extracted.lines.map(line =>
						lineWithVat(
							{
								id: line.id,
								description: line.description,
								atc: "",
								quantity: line.quantity,
								unitCost: line.unitCost,
								taxAmount: line.taxAmount,
								vatTreatment: "vatable",
								vatOverridden: line.taxAmount.trim().length > 0,
								withholdingAmount: "0.00",
								withholdingOverridden: false,
							},
							{}
						)
					)
				: base.lines
			return {
				...base,
				purchaseOrderId: "",
				supplierId:
					extracted.supplierName || extracted.supplierTin
						? supplier
							? String(supplier.id)
							: ""
						: base.supplierId,
				invoiceNo: extracted.invoiceNo || base.invoiceNo,
				invoiceDate: extracted.invoiceDate || base.invoiceDate,
				lines,
				notes: [
					base.notes,
					`Source document: ${result.sourceFile.name}`,
					extracted.supplierName ? `Supplier: ${extracted.supplierName}` : "",
					extracted.supplierTin ? `TIN: ${extracted.supplierTin}` : "",
					extracted.supplierAddress ? `Address: ${extracted.supplierAddress}` : "",
					invoiceOcrField(result, "vat_amount")
						? `Source VAT amount: ${invoiceOcrField(result, "vat_amount")}`
						: "",
				]
					.filter(Boolean)
					.join("\n"),
			}
		})
		if (file) setSupplierInvoiceFile(file)
		else if (!keepCurrent) setSupplierInvoiceFile(null)
		setOcrReview(
			[
				...extracted.lineReviewMessages,
				!supplier
					? "Confirm the matching supplier before saving. The scanned supplier identity is shown below."
					: "",
				!extracted.invoiceDate
					? "Check the invoice date against the source; it was missing or ambiguous."
					: "",
				!extracted.lines.length
					? "No line items were recognized. Enter or review the invoice items before saving."
					: "",
				extracted.lines.some(line => !line.quantity || !line.unitCost)
					? "Check the unreadable quantities or unit costs before saving."
					: "",
				invoiceOcrHasUnreadableAmounts(result)
					? "Review the unreadable invoice total or tax against the source document."
					: "",
			].filter(Boolean)
		)
		setPendingOcr(null)
		setActiveTab("invoices")
		setFormError(null)
		setIsFormOpen(true)
	}
	function applyOcrResult(result: SourceDocumentOcrResult, file?: File) {
		ocrSession.current.applied = true
		const hasCurrentValues =
			invForm.invoiceNo.trim() ||
			invForm.notes.trim() ||
			supplierInvoiceFile ||
			invForm.lines.some(line => line.description.trim() || Number(line.unitCost) > 0)
		if (ocrSession.current.returnToForm && hasCurrentValues) setPendingOcr({ result, file })
		else commitOcrResult(result, file)
	}

	async function handleCreateVoucher() {
		setFormError(null)
		try {
			await createVoucher.mutateAsync({
				supplierInvoiceId: Number(voucherForm.supplierInvoiceId),
				amount: voucherForm.amount.trim() ? parseNumeric(voucherForm.amount) : undefined,
				paymentReference:
					voucherForm.paymentReference.trim() ||
					(voucherRequestReference.current ||= `PAY-${crypto.randomUUID()}`),
				payImmediately: true,
			})
			setIsFormOpen(false)
			setVoucherForm(EMPTY_VOUCHER)
			voucherRequestReference.current = ""
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create voucher.")
		}
	}

	async function handleReverseVoucher(id: number) {
		setFormError(null)
		try {
			await reverseVoucher.mutateAsync({ id, reason: "Controlled voucher reversal" })
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Voucher reversal failed.")
		}
	}

	async function confirmHistoricalInvoice() {
		if (!viewInvoice || !historyConfirmed || !historyPayableConfirmed || !historyRegistration) {
			setHistoryError(
				"Verify the source facts and select the buyer's registration on the original date."
			)
			return
		}
		if (!viewInvoice.attachmentKey && !historyFile) {
			setHistoryError("Upload the original supplier invoice before confirming this draft.")
			return
		}
		try {
			setHistoryError(null)
			const attachment = historyFile ? await uploadSupplierInvoice.current(historyFile) : null
			const confirmed = await approveInvoice.mutateAsync({
				id: viewInvoice.id,
				historicalFactsConfirmed: true,
				historicalPayableConfirmed: true,
				historicalBuyerVatRegistrationType: historyRegistration,
				...(attachment
					? {
							attachmentKey: attachment.key,
							attachmentFileName: attachment.fileName,
							attachmentMimeType: attachment.mimeType,
							attachmentSize: attachment.size,
						}
					: {}),
			})
			setViewInvoice(confirmed)
			setHistoryConfirmed(false)
		} catch (error) {
			setHistoryError(
				error instanceof Error ? error.message : "Unable to confirm this historical invoice."
			)
		}
	}

	async function postHistoricalInvoice() {
		if (!viewInvoice) return
		try {
			setHistoryError(null)
			setViewInvoice(
				await postInvoice.mutateAsync({
					id: viewInvoice.id,
					...(inputVatAccountId.trim()
						? { inputVatAccountId: Number(inputVatAccountId), saveInputVatAccount }
						: {}),
				})
			)
		} catch (error) {
			setHistoryError(
				error instanceof Error ? error.message : "Unable to post this historical invoice."
			)
		}
	}

	if (isPending) {
		return (
			<PsmsModulePage
				title="Accounts Payable"
				description="Purchase orders, supplier invoices, vouchers, and AP posting."
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={isPurchaseOrder ? "Purchase Orders" : "Purchase Invoices"}
			description={
				isPurchaseOrder
					? "Record supplier orders and track payments entered under Payments."
					: "Record supplier invoices and their cash disbursements in one step."
			}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={openInvoiceOcr}
						disabled={
							!canWrite || isUploadingInvoice || createInvoice.isPending || createPo.isPending
						}
					>
						{isPurchaseOrder ? "Upload or scan source" : "Upload or scan invoice"}
					</Button>
					<Button
						type="button"
						size="sm"
						className="gap-1.5"
						onClick={openForm}
						disabled={
							!canWrite || isUploadingInvoice || createInvoice.isPending || createPo.isPending
						}
					>
						<HugeiconsIcon icon={Add01Icon} className="size-4" />
						{isPurchaseOrder ? "Add Purchase Order" : "Add Purchase Invoice"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<FinanceSummaryStrip
					variant="cards"
					className="sm:grid-cols-3"
					items={
						isPurchaseOrder
							? [
									{ label: "Purchase Orders", value: pos.length },
									{
										label: "For Payment",
										value: pos.filter(po => !po.hasLinkedInvoice && po.paymentStatus !== "paid")
											.length,
									},
									{
										label: "Outstanding orders",
										value: formatCurrency(
											pos
												.filter(po => !po.hasLinkedInvoice)
												.reduce((sum, po) => sum + parseNumeric(po.balanceDue), 0)
										),
									},
								]
							: [
									{ label: "Purchase Invoices", value: metrics.invoices },
									{ label: "For Payment", value: metrics.forPayment },
									{ label: "Open Payable", value: formatCurrency(metrics.payable) },
								]
					}
				/>

				<div className="space-y-4">
					{(isPurchaseOrder ? posQuery.isError : invoicesQuery.isError) ? (
						<div
							role="alert"
							className="text-destructive flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm"
						>
							Unable to load {isPurchaseOrder ? "purchase orders" : "purchase invoices"}.
							<Button
								type="button"
								variant="outline"
								onClick={() =>
									void (isPurchaseOrder ? posQuery.refetch() : invoicesQuery.refetch())
								}
							>
								Retry
							</Button>
						</div>
					) : null}
					<SourceDocumentToolbar
						id="ap-search"
						search={search}
						onSearchChange={setSearch}
						placeholder={
							isPurchaseOrder
								? "Search order no., reference or supplier"
								: "Search invoice no. or supplier"
						}
						countLabel={
							isPurchaseOrder
								? `${pos.length} purchase orders`
								: `${invoices.length} purchase invoices`
						}
						onReset={search ? () => setSearch("") : undefined}
					/>
					<div className="mt-4">
						{activeTab === "purchase-orders" ? (
							<div className="min-w-0 space-y-5">
								<RecordTableViewport>
									<table className="w-full min-w-5xl text-sm">
										<thead>
											<tr className="bg-muted/60 border-b text-left">
												<th className="px-3 py-2 font-semibold">PO No.</th>
												<th className="px-3 py-2 font-semibold">Supplier</th>
												<th className="px-3 py-2 font-semibold">Lines</th>
												<th className="px-3 py-2 font-semibold">Gross / Tax</th>
												<th className="px-3 py-2 font-semibold">Total</th>
												<th className="px-3 py-2 font-semibold">Payment</th>
												<th className="px-3 py-2 font-semibold">Actions</th>
											</tr>
										</thead>
										<tbody>
											{poPagination.pageItems.map(po => (
												<tr key={po.id} className="border-b last:border-0">
													<td className="px-3 py-3 align-top">
														<div className="font-medium">{po.poNo}</div>
														{po.referenceNo ? (
															<div className="text-muted-foreground text-xs">{po.referenceNo}</div>
														) : null}
														<div className="text-muted-foreground text-xs">#{po.id}</div>
													</td>
													<td className="px-3 py-3 align-top">
														<div>{po.supplierName ?? "-"}</div>
														<div className="text-muted-foreground text-xs">
															{po.supplierTin ?? ""}
														</div>
													</td>
													<td className="px-3 py-3 align-top">{po.lineCount}</td>
													<td className="px-3 py-3 align-top">
														{formatCurrency(po.grossAmount)} / {formatCurrency(po.taxAmount)}
													</td>
													<td className="px-3 py-3 align-top">{formatCurrency(po.totalAmount)}</td>
													<td className="px-3 py-3 align-top">
														<span
															className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${chip(po.hasLinkedInvoice ? "invoiced" : po.paymentStatus === "paid" ? "paid" : "pending")}`}
														>
															{po.hasLinkedInvoice
																? "Invoiced"
																: po.paymentStatus === "paid"
																	? "Paid"
																	: "For Payment"}
														</span>
													</td>
													<td className="px-3 py-3 align-top">
														<RowActionsMenu label={`Actions for ${po.poNo}`}>
															<Button
																type="button"
																variant="outline"
																size="sm"
																onClick={() => setViewPurchaseOrderId(po.id)}
															>
																View order
															</Button>
															<OverrideDeleteButton
																kind="purchase-order"
																id={po.id}
																reference={po.poNo}
																onDeleted={() => setViewPurchaseOrderId(null)}
															/>
														</RowActionsMenu>
													</td>
												</tr>
											))}
											{pos.length === 0 ? (
												<tr>
													<td className="text-muted-foreground px-3 py-8 text-center" colSpan={7}>
														No purchase orders yet.
													</td>
												</tr>
											) : null}
										</tbody>
									</table>
								</RecordTableViewport>
								<RecordPagination {...poPagination} itemLabel="purchase orders" />
							</div>
						) : null}

						{activeTab === "invoices" ? (
							<div className="min-w-0 space-y-4">
								{ewtLateDataMonths.length > 0 ? (
									<Alert
										role="status"
										className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
									>
										<div className="min-w-0 space-y-1">
											<AlertTitle>Invoices added after a 0619-E was submitted</AlertTitle>
											<AlertDescription className="text-amber-800 dark:text-amber-300">
												These invoices were recorded after the 0619-E for their month was filed, so
												the remittance it reported is short until that month is amended. Open the
												amended 0619-E to recalculate and refile it.
											</AlertDescription>
											<div className="mt-3 space-y-2">
												{ewtLateDataMonths.map(month => (
													<div
														key={month.key}
														className="flex flex-wrap items-center justify-between gap-3"
													>
														<span className="text-sm">
															{month.label} - {month.count} invoice
															{month.count === 1 ? "" : "s"} added after filing
														</span>
														<Button
															type="button"
															size="sm"
															variant="outline"
															onClick={() =>
																router.push(`/accounting/bir-forms/0619-e?month=${month.key}`)
															}
														>
															Amend 0619-E
														</Button>
													</div>
												))}
											</div>
										</div>
									</Alert>
								) : null}
								<div className="bg-background min-w-0 overflow-hidden rounded-lg border shadow-xs">
									<RecordTableViewport
										label="Purchase invoices"
										sizing="natural"
										stackOnSmallScreens
									>
										<table role="table" className="w-full text-sm">
											<colgroup>
												{[21, 23, 14, 20, 14, 8].map((width, index) => (
													<col key={index} style={{ width: `${width}%` }} />
												))}
											</colgroup>
											<thead>
												<tr className="dark:bg-muted/35 border-b bg-gray-50 text-left">
													<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
														Invoice No.
													</th>
													<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
														Supplier
													</th>
													<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
														Matched PO
													</th>
													<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
														Total / Balance
													</th>
													<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
														Payment Status
													</th>
													<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
														Actions
													</th>
												</tr>
											</thead>
											<tbody>
												{invoicePagination.pageItems.map(inv => (
													<tr
														key={inv.id}
														className="hover:bg-muted/60 border-b transition-colors last:border-0"
													>
														<td className="px-4 py-3 align-top" data-label="Invoice No.">
															<div>
																<div className="font-medium">{inv.invoiceNo}</div>
																<div className="text-muted-foreground text-xs">#{inv.id}</div>
															</div>
														</td>
														<td className="px-4 py-3 align-top" data-label="Supplier">
															<div>{inv.supplierName ?? "-"}</div>
														</td>
														<td className="px-4 py-3 align-top" data-label="Matched PO">
															<div>{inv.purchaseOrderNo ?? "-"}</div>
														</td>
														<td className="px-4 py-3 align-top" data-label="Total / Balance">
															<div>
																<div className="text-right tabular-nums">
																	<p className="font-medium">{formatCurrency(inv.totalAmount)}</p>
																	<p className="text-muted-foreground text-xs">
																		{inv.historicalRecord && inv.postingStatus === "unposted"
																			? "Balance unconfirmed"
																			: `Amount due: ${formatCurrency(inv.balanceDue)}`}
																	</p>
																</div>
															</div>
														</td>
														<td className="px-4 py-3 align-top" data-label="Payment Status">
															<div>
																{paymentStatus(inv) === "Paid" ? (
																	<span className="inline-flex rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
																		Paid
																	</span>
																) : (
																	<span className="inline-flex rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
																		{paymentStatus(inv)}
																	</span>
																)}
															</div>
														</td>
														<td className="px-4 py-3 align-top" data-label="Actions">
															<RowActionsMenu label={`Actions for ${inv.invoiceNo}`}>
																<Button
																	type="button"
																	size="sm"
																	variant="ghost"
																	className="text-slate-400"
																	aria-label={`View invoice ${inv.invoiceNo}`}
																	title="View invoice"
																	onClick={() => setViewInvoice(inv)}
																>
																	<HugeiconsIcon icon={Eye} className="size-4" />
																	View invoice
																</Button>
																<OverrideDeleteButton
																	kind="purchase-invoice"
																	id={inv.id}
																	reference={inv.invoiceNo}
																	onDeleted={() => setViewInvoice(null)}
																/>
															</RowActionsMenu>
														</td>
													</tr>
												))}
												{invoices.length === 0 ? (
													<tr>
														<td className="text-muted-foreground px-3 py-8 text-center" colSpan={6}>
															<HugeiconsIcon
																icon={ReceiptDollarIcon}
																className="mx-auto mb-2 size-10 opacity-30"
															/>
															<p>
																{search
																	? "No purchase invoices match your search."
																	: "No purchase invoices yet."}
															</p>
														</td>
													</tr>
												) : null}
											</tbody>
										</table>
									</RecordTableViewport>
									<div className="px-4 pb-3">
										<RecordPagination {...invoicePagination} itemLabel="purchase invoices" />
									</div>
								</div>
							</div>
						) : null}

						{activeTab === "vouchers" ? (
							<div className="min-w-0 space-y-5">
								<RecordTableViewport>
									<table className="w-full min-w-5xl text-sm">
										<thead>
											<tr className="bg-muted/60 border-b text-left">
												<th className="px-3 py-2 font-semibold">Voucher No.</th>
												<th className="px-3 py-2 font-semibold">Invoice</th>
												<th className="px-3 py-2 font-semibold">Supplier</th>
												<th className="px-3 py-2 font-semibold">Amount</th>
												<th className="px-3 py-2 font-semibold">Payment Journal</th>
												<th className="px-3 py-2 font-semibold">Status</th>
												<th className="px-3 py-2 font-semibold">Actions</th>
											</tr>
										</thead>
										<tbody>
											{voucherPagination.pageItems.map(v => (
												<tr key={v.id} className="border-b last:border-0">
													<td className="px-3 py-3 align-top">{v.voucherNo}</td>
													<td className="px-3 py-3 align-top">{v.supplierInvoiceNo}</td>
													<td className="px-3 py-3 align-top">{v.supplierName ?? "-"}</td>
													<td className="px-3 py-3 align-top">{formatCurrency(v.amount)}</td>
													<td className="px-3 py-3 align-top">{v.paymentJournalRef ?? "-"}</td>
													<td className="px-3 py-3 align-top">
														<span
															className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${chip(v.status)}`}
														>
															{v.status}
														</span>
													</td>
													<td className="px-3 py-3 align-top">
														<RowActionsMenu label={`Actions for ${v.voucherNo}`}>
															{v.status === "paid" ? (
																<Button
																	type="button"
																	size="sm"
																	variant="destructive"
																	onClick={() => handleReverseVoucher(v.id)}
																>
																	Reverse
																</Button>
															) : null}
															<OverrideDeleteButton
																kind="payment"
																id={v.id}
																reference={v.voucherNo}
															/>
														</RowActionsMenu>
													</td>
												</tr>
											))}
											{vouchers.length === 0 ? (
												<tr>
													<td className="text-muted-foreground px-3 py-8 text-center" colSpan={7}>
														No vouchers yet.
													</td>
												</tr>
											) : null}
										</tbody>
									</table>
								</RecordTableViewport>
								<RecordPagination {...voucherPagination} itemLabel="vouchers" />
							</div>
						) : null}
					</div>
				</div>

				{isFormOpen && activeTab === "vouchers" ? (
					<div className="bg-background rounded-lg border p-4">
						<h3 className="text-sm font-semibold">Create Disbursement Voucher</h3>
						<p className="text-muted-foreground mt-1 text-xs">
							Creates a voucher and records the supplier payment against accounts payable and cash
							or bank.
						</p>
						<div className="mt-3 grid gap-3 md:grid-cols-3">
							<Input
								value={voucherForm.supplierInvoiceId}
								onChange={e => setVoucherForm(p => ({ ...p, supplierInvoiceId: e.target.value }))}
								placeholder="Supplier Invoice ID"
							/>
							<Input
								value={voucherForm.amount}
								onChange={e => setVoucherForm(p => ({ ...p, amount: e.target.value }))}
								placeholder="Amount (optional)"
							/>
							<Input
								value={voucherForm.paymentReference}
								onChange={e => setVoucherForm(p => ({ ...p, paymentReference: e.target.value }))}
								placeholder="Payment Reference"
							/>
						</div>
						{formError ? (
							<p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{formError}</p>
						) : null}
						<div className="mt-3">
							<Button
								type="button"
								onClick={handleCreateVoucher}
								disabled={createVoucher.isPending}
							>
								Create &amp; Pay Voucher
							</Button>
						</div>
					</div>
				) : null}
			</div>

			<Dialog
				open={isFormOpen && canWrite}
				onOpenChange={open => {
					if (invoiceSubmission.current) return
					setIsFormOpen(open)
					if (!open && !ocrSession.current.returnToForm) resetPostingAccountChoice()
				}}
			>
				<DialogContent className="dark:border-border dark:bg-muted/35 flex max-h-[calc(100dvh-1rem)] min-h-0 flex-col gap-0 overflow-hidden border-slate-200 bg-slate-50 p-0 shadow-2xl sm:max-w-[min(72rem,calc(100vw-1rem))]">
					<DialogHeader className="dark:border-border dark:bg-card max-h-[35dvh] shrink-0 overflow-y-auto border-b border-slate-200 bg-white px-4 py-3 sm:px-6 sm:py-5">
						<div className="flex items-start gap-3 pr-8">
							<div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-lg font-bold text-white shadow-sm">
								₱
							</div>
							<div>
								<DialogTitle className="dark:text-foreground text-lg tracking-tight text-slate-950">
									{isPurchaseOrder
										? "Create Purchase Order"
										: isHistoricalInvoice
											? "Capture Historical Purchase Invoice"
											: "Create Purchase Invoice"}
								</DialogTitle>
								<DialogDescription className="mt-1 leading-5">
									{isPurchaseOrder
										? "Record the supplier, source reference and items. This order remains For Payment until a payment is entered under Payments."
										: isHistoricalInvoice
											? "Preserve the original supplier number and date. Save a draft while registration, documents or settlement facts are being verified."
											: "Record the supplier invoice, items and actual cash disbursement. Saving records its full payment under Payments."}
								</DialogDescription>
							</div>
						</div>
						<Button
							type="button"
							variant="outline"
							className="mt-3 w-fit"
							disabled={isUploadingInvoice || createInvoice.isPending || createPo.isPending}
							onClick={openInvoiceOcr}
						>
							{isPurchaseOrder ? "Upload or scan source" : "Upload or scan invoice"}
						</Button>
						{ocrReview.length ? (
							<p role="status" className="text-muted-foreground mt-2 text-xs">
								{ocrReview.join(" ")}
							</p>
						) : null}
						{ocrSourceAmounts && (ocrSourceAmounts.total || ocrSourceAmounts.vat) ? (
							<div
								role={ocrTotalsMismatch ? "alert" : "status"}
								className="mt-2 rounded-md border px-3 py-2 text-xs"
							>
								<p>
									Source total:{" "}
									{ocrSourceAmounts.total ? formatCurrency(ocrSourceAmounts.total) : "Not detected"}{" "}
									· Source VAT:{" "}
									{ocrSourceAmounts.vat ? formatCurrency(ocrSourceAmounts.vat) : "Not detected"}
								</p>
								<p
									className={
										ocrTotalsMismatch ? "text-destructive mt-1" : "text-muted-foreground mt-1"
									}
								>
									Form total: {formatCurrency(invoiceTotal)} · Tax:{" "}
									{formatCurrency(invoiceTaxAmount)}.{" "}
									{ocrTotalsMismatch
										? "Review item amounts and tax to match the source before saving."
										: "Amounts match the recognized source values."}
								</p>
							</div>
						) : null}
					</DialogHeader>
					<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-5">
						<fieldset
							disabled={isUploadingInvoice || createInvoice.isPending || createPo.isPending}
							aria-busy={isUploadingInvoice || createInvoice.isPending || createPo.isPending}
							className="min-w-0 space-y-5"
						>
							{!isPurchaseOrder ? (
								<div className="bg-background space-y-2 rounded-xl border p-4">
									<Label htmlFor="purchase-capture-mode">Record type</Label>
									<Select
										value={isHistoricalInvoice ? "historical" : "current"}
										onValueChange={value =>
											setInvForm(current => ({
												...current,
												historicalRecord: value === "historical",
												purchaseOrderId: "",
												historicalBuyerVatRegistrationType: "",
												invoiceDate:
													value === "historical" ? "" : new Date().toISOString().slice(0, 10),
												lines: current.lines.map(line => ({
													...line,
													taxAmount: value === "historical" ? "" : line.taxAmount,
												})),
											}))
										}
									>
										<SelectTrigger id="purchase-capture-mode">
											<SelectValue>
												{isHistoricalInvoice
													? "Historical record · save draft"
													: "New purchase invoice"}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="current">New purchase invoice</SelectItem>
											<SelectItem value="historical">Historical record · save draft</SelectItem>
										</SelectContent>
									</Select>
									{isHistoricalInvoice ? (
										<p className="text-muted-foreground text-xs">
											Enter source amounts, including zero tax where shown. A draft does not
											establish an unpaid balance or record a payment.
										</p>
									) : null}
								</div>
							) : null}
							<section className="dark:border-border dark:bg-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
								<div className="mb-4 flex items-center gap-3">
									<span className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
										1
									</span>
									<div>
										<h3 className="dark:text-foreground text-sm font-semibold text-slate-900">
											{isPurchaseOrder ? "Order details" : "Invoice details"}
										</h3>
										<p className="text-xs text-slate-500 dark:text-slate-400">
											Identify the supplier and source document.
										</p>
									</div>
								</div>
								<div className="grid gap-4 md:grid-cols-2">
									<div className="space-y-2">
										<Label htmlFor="purchase-supplier-id">Supplier</Label>
										<Select
											value={invForm.supplierId}
											onValueChange={value =>
												setInvForm(current => ({
													...current,
													supplierId: value ?? "",
													purchaseOrderId: "",
												}))
											}
										>
											<SelectTrigger id="purchase-supplier-id" className="h-10 w-full">
												<SelectValue placeholder="Select supplier">
													{selectedSupplier?.name ?? "Select supplier"}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{suppliers
													.filter(supplier => supplier.status === "Active")
													.map(supplier => (
														<SelectItem key={supplier.id} value={String(supplier.id)}>
															{supplier.name}
															{supplier.tin ? ` · TIN ${supplier.tin}` : ""}
														</SelectItem>
													))}
											</SelectContent>
										</Select>
										{ocrSupplier && (ocrSupplier.name || ocrSupplier.tin || ocrSupplier.address) ? (
											<p className="text-muted-foreground text-xs" data-testid="scanned-supplier">
												Scanned supplier:{" "}
												{[ocrSupplier.name, ocrSupplier.tin, ocrSupplier.address]
													.filter(Boolean)
													.join(" · ")}
											</p>
										) : null}
										{!suppliersQuery.isLoading && suppliers.length === 0 ? (
											<div className="text-muted-foreground text-xs">
												No suppliers found. Add one under Setup → Suppliers.
											</div>
										) : null}
										{selectedSupplier && supplierAtcs.length === 0 ? (
											<div
												role="status"
												className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
											>
												<span className="min-w-0 flex-1">
													{selectedSupplier.name} has no registered ATC. Add at least one ATC in the
													supplier directory before assigning ATCs to{" "}
													{isPurchaseOrder ? "order" : "invoice"} items.
												</span>
												<Button
													type="button"
													variant="outline"
													size="sm"
													nativeButton={false}
													render={
														<Link
															href="/shared/suppliers-directory"
															target="_blank"
															rel="noreferrer"
														/>
													}
												>
													Open Suppliers
												</Button>
											</div>
										) : null}
									</div>
									<div className="space-y-2">
										<Label htmlFor="purchase-invoice-no">
											{isPurchaseOrder ? "PO reference (optional)" : "Purchase Invoice No."}
										</Label>
										<Input
											id="purchase-invoice-no"
											value={invForm.invoiceNo}
											onChange={event =>
												setInvForm(current => ({ ...current, invoiceNo: event.target.value }))
											}
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="purchase-invoice-date">
											{isPurchaseOrder ? "Order Date" : "Invoice Date"}
										</Label>
										<Input
											id="purchase-invoice-date"
											type="date"
											value={invForm.invoiceDate}
											onChange={event =>
												setInvForm(current => ({ ...current, invoiceDate: event.target.value }))
											}
										/>
									</div>

									{!isPurchaseOrder && submittedEwtMonth && invoiceEwtPeriod ? (
										<div className="space-y-3 md:col-span-2">
											<div
												role="status"
												className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
											>
												<p className="font-medium">
													{filingMonthLabel(invoiceEwtPeriod.key)} already has a submitted 0619-E (
													{submittedEwtMonth.formNumber}).
												</p>
												<p className="mt-1">
													This invoice falls outside that filed remittance, so that 0619-E will need
													an amendment. You can still save it now.
												</p>
											</div>
											<label className="flex items-start gap-2 text-xs">
												<Checkbox
													checked={ewtLateDataAcknowledged}
													onCheckedChange={checked => setEwtLateDataAcknowledged(checked === true)}
													aria-describedby="ewt-late-data-ack"
												/>
												<span id="ewt-late-data-ack">
													I understand this purchase invoice is late data for a month whose 0619-E
													is already submitted.
												</span>
											</label>
										</div>
									) : null}
									{!isPurchaseOrder && !isHistoricalInvoice ? (
										<div className="space-y-2 md:col-span-2">
											<Label htmlFor="purchase-order-reference">Purchase order (optional)</Label>
											<Select
												value={invForm.purchaseOrderId || "direct"}
												disabled={!invForm.supplierId || posQuery.isFetching || posQuery.isLoading}
												onValueChange={value => {
													const order =
														!value || value === "direct"
															? undefined
															: eligiblePurchaseOrders.find(item => String(item.id) === value)
													setInvForm(current => ({
														...current,
														purchaseOrderId: order ? String(order.id) : "",
														lines: order?.lines.length
															? order.lines.map(line => {
																	const quantity = parseNumeric(line.quantity)
																	const inclusive =
																		quantity > 0
																			? parseNumeric(line.lineTotal) / quantity
																			: parseNumeric(line.unitCost)
																	return {
																		id: `po-${line.id}`,
																		description: line.description,
																		atc: line.atc ?? "",
																		quantity: line.quantity,
																		unitCost: inclusive.toFixed(2),
																		taxAmount: parseNumeric(line.taxAmount).toFixed(2),
																		vatTreatment:
																			parseNumeric(line.taxAmount) > 0
																				? ("vatable" as const)
																				: ("exempt" as const),
																		vatOverridden: true,
																		withholdingAmount: parseNumeric(line.withholdingAmount).toFixed(
																			2
																		),
																		withholdingOverridden: true,
																	}
																})
															: current.lines,
													}))
												}}
											>
												<SelectTrigger id="purchase-order-reference" className="w-full">
													<SelectValue>
														{selectedPurchaseOrder
															? `${selectedPurchaseOrder.poNo}${selectedPurchaseOrder.referenceNo ? ` · ${selectedPurchaseOrder.referenceNo}` : ""}`
															: "Direct purchase"}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="direct">Direct purchase</SelectItem>
													{eligiblePurchaseOrders.map(order => (
														<SelectItem key={order.id} value={String(order.id)}>
															{order.poNo}
															{order.referenceNo ? ` · ${order.referenceNo}` : ""}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
											<p className="text-muted-foreground text-xs">
												Choose an unpaid, uninvoiced order for this supplier. Its reference will
												appear in the Purchase Book Journal. Your invoice items stay as entered.
											</p>
											{posQuery.isError ? (
												<p role="alert" className="text-destructive text-xs">
													Order choices could not be loaded. Retry or save as a direct purchase.{" "}
													<button
														type="button"
														className="underline"
														onClick={() => void posQuery.refetch()}
													>
														Retry orders
													</button>
												</p>
											) : null}
										</div>
									) : null}
									{isPurchaseOrder ? (
										<div className="space-y-2">
											<Label htmlFor="purchase-due-date">Payment due date (optional)</Label>
											<Input
												id="purchase-due-date"
												type="date"
												value={invForm.dueDate}
												onChange={event =>
													setInvForm(current => ({ ...current, dueDate: event.target.value }))
												}
											/>
										</div>
									) : null}
									{isHistoricalInvoice ? (
										<div className="space-y-2 md:col-span-2">
											<Label htmlFor="purchase-historical-registration">
												Buyer VAT registration on the original invoice date
											</Label>
											<Select
												value={invForm.historicalBuyerVatRegistrationType || "unconfirmed"}
												onValueChange={value =>
													setInvForm(current => ({
														...current,
														historicalBuyerVatRegistrationType:
															value === "vat" || value === "non_vat" ? value : "",
													}))
												}
											>
												<SelectTrigger id="purchase-historical-registration">
													<SelectValue>
														{invForm.historicalBuyerVatRegistrationType === "vat"
															? "VAT registered"
															: invForm.historicalBuyerVatRegistrationType === "non_vat"
																? "NON-VAT registered"
																: "Unconfirmed"}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="unconfirmed">Unconfirmed</SelectItem>
													<SelectItem value="vat">VAT registered</SelectItem>
													<SelectItem value="non_vat">NON-VAT registered</SelectItem>
												</SelectContent>
											</Select>
											<p className="text-muted-foreground text-xs">
												Use the registration applicable to that date. Today&apos;s company profile
												does not establish historical eligibility for input VAT.
											</p>
										</div>
									) : null}
								</div>
							</section>

							<section className="bg-card space-y-3 rounded-2xl border p-4">
								<div className="space-y-1">
									<h3 className="text-foreground text-sm font-semibold">Input VAT account</h3>
									<p className="text-muted-foreground text-xs">
										Used when this purchase has VAT. Asset accounts are listed first. The choice is
										checked against this company&apos;s active posting accounts.
									</p>
								</div>
								{postingAccountsQuery.isLoading ? (
									<p role="status" className="text-muted-foreground text-sm">
										Loading posting accounts…
									</p>
								) : postingAccountsQuery.isError ? (
									<p role="alert" className="text-destructive text-sm">
										Posting accounts could not be loaded.{" "}
										<button
											type="button"
											className="underline"
											onClick={() => void postingAccountsQuery.refetch()}
										>
											Retry
										</button>
									</p>
								) : (postingAccountsQuery.data?.accounts.length ?? 0) === 0 ? (
									<p className="text-muted-foreground text-sm">
										No active posting accounts yet.{" "}
										<Link href="/accounting/chart-of-accounts" className="underline">
											Add one in the chart of accounts
										</Link>
										.
									</p>
								) : postingAccountsQuery.data?.inputVatAccountId !== null &&
								  postingAccountsQuery.data?.inputVatAccountId !== undefined &&
								  !inputVatAccountId ? (
									<p className="text-foreground text-sm">
										Company default{" "}
										{
											findPostingAccount(
												postingAccountsQuery.data.accounts,
												postingAccountsQuery.data?.inputVatAccountId
											)?.accountCode
										}{" "}
										<Button
											type="button"
											variant="link"
											className="h-auto p-0 underline"
											onClick={() =>
												setInputVatAccountId(String(postingAccountsQuery.data?.inputVatAccountId))
											}
										>
											Change
										</Button>
									</p>
								) : (
									<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
										<div className="space-y-2">
											<Label htmlFor="purchase-input-vat-account">Input VAT account</Label>
											<Select
												value={inputVatAccountId || "unset"}
												onValueChange={value =>
													setInputVatAccountId(!value || value === "unset" ? "" : value)
												}
											>
												<SelectTrigger id="purchase-input-vat-account" className="w-full">
													<SelectValue>
														{(() => {
															const selected = findPostingAccount(
																postingAccountsQuery.data?.accounts,
																inputVatAccountId
															)
															return selected ? postingAccountLabel(selected) : "Choose an account"
														})()}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="unset">Choose an account</SelectItem>
													{orderedPostingAccounts(postingAccountsQuery.data?.accounts, "asset").map(
														account => (
															<SelectItem key={account.id} value={String(account.id)}>
																{postingAccountLabel(account)}
															</SelectItem>
														)
													)}
												</SelectContent>
											</Select>
										</div>
										<label className="text-foreground flex items-center gap-2 pb-2 text-sm">
											<Checkbox
												checked={saveInputVatAccount}
												onCheckedChange={checked => setSaveInputVatAccount(checked === true)}
											/>
											Save as the company default
										</label>
									</div>
								)}
							</section>

							<section className="bg-card space-y-3 rounded-2xl border p-4">
								<div className="space-y-1">
									<h3 className="text-foreground text-sm font-semibold">Withholding tax payable</h3>
									<p className="text-muted-foreground text-xs">
										Recorded when the purchase invoice is paid. Liability accounts are listed first.
										The choice is checked against this company&apos;s active posting accounts.
									</p>
								</div>
								{postingAccountsQuery.isLoading ? (
									<p role="status" className="text-muted-foreground text-sm">
										Loading posting accounts…
									</p>
								) : postingAccountsQuery.isError ? (
									<p role="alert" className="text-destructive text-sm">
										Withholding accounts could not be loaded.{" "}
										<button
											type="button"
											className="underline"
											onClick={() => void postingAccountsQuery.refetch()}
										>
											Retry
										</button>
									</p>
								) : (postingAccountsQuery.data?.accounts.length ?? 0) === 0 ? (
									<p className="text-muted-foreground text-sm">
										No active posting accounts yet.{" "}
										<Link href="/accounting/chart-of-accounts" className="underline">
											Add one in the chart of accounts
										</Link>
										.
									</p>
								) : postingAccountsQuery.data?.withholdingPayableAccountId !== null &&
								  postingAccountsQuery.data?.withholdingPayableAccountId !== undefined &&
								  !withholdingAccountId ? (
									<p className="text-foreground text-sm">
										Company default{" "}
										{
											findPostingAccount(
												postingAccountsQuery.data.accounts,
												postingAccountsQuery.data?.withholdingPayableAccountId
											)?.accountCode
										}{" "}
										<Button
											type="button"
											variant="link"
											className="h-auto p-0 underline"
											onClick={() =>
												setWithholdingAccountId(
													String(postingAccountsQuery.data?.withholdingPayableAccountId)
												)
											}
										>
											Change
										</Button>
									</p>
								) : (
									<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
										<div className="space-y-2">
											<Label htmlFor="purchase-withholding-account">
												Withholding tax payable account
											</Label>
											<Select
												value={withholdingAccountId || "unset"}
												onValueChange={value =>
													setWithholdingAccountId(!value || value === "unset" ? "" : value)
												}
											>
												<SelectTrigger id="purchase-withholding-account" className="w-full">
													<SelectValue>
														{(() => {
															const selected = findPostingAccount(
																postingAccountsQuery.data?.accounts,
																withholdingAccountId
															)
															return selected ? postingAccountLabel(selected) : "Choose an account"
														})()}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="unset">Choose an account</SelectItem>
													{orderedPostingAccounts(
														postingAccountsQuery.data?.accounts,
														"liability"
													).map(account => (
														<SelectItem key={account.id} value={String(account.id)}>
															{postingAccountLabel(account)}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
										<label className="text-foreground flex items-center gap-2 pb-2 text-sm">
											<Checkbox
												checked={saveWithholdingAccount}
												onCheckedChange={checked => setSaveWithholdingAccount(checked === true)}
											/>
											Save as the company default
										</label>
									</div>
								)}
							</section>

							<section className="dark:border-border dark:bg-card overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
								<div className="dark:border-border flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
									<div className="flex items-center gap-3">
										<span className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
											2
										</span>
										<div>
											<h3 className="dark:text-foreground text-sm font-semibold text-slate-900">
												{isPurchaseOrder ? "Order items" : "Invoice items"}
											</h3>
											<p className="text-xs text-slate-500 dark:text-slate-400">
												{isPurchaseOrder
													? "Add every item in this supplier order."
													: "Add every billable item from this supplier invoice."}
											</p>
										</div>
									</div>
									<Badge variant="secondary" className="rounded-full px-2.5 py-1 text-xs">
										{invForm.lines.length} {invForm.lines.length === 1 ? "item" : "items"}
									</Badge>
								</div>
								<div className="overflow-x-auto">
									<div className="min-w-0 px-3 py-4 sm:px-5 xl:min-w-[960px]">
										<div className="hidden grid-cols-[minmax(180px,1fr)_90px_80px_110px_130px_120px_110px_36px] gap-3 px-1 pb-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase xl:grid dark:text-slate-400">
											<span>Description</span>
											<span>ATC</span>
											<span>Qty</span>
											<span>Unit cost</span>
											<span>VAT amount</span>
											<span>Withholding</span>
											<span className="text-right">Line total</span>
											<span />
										</div>
										<div className="space-y-3">
											{invForm.lines.map((line, index) => {
												const amounts = purchaseLineAmounts(
													parseNumeric(line.quantity),
													parseNumeric(line.unitCost),
													parseNumeric(line.taxAmount),
													line.vatTreatment
												)
												const lineTotal = amounts.inclusive
												const atcCode = line.atc.trim().toUpperCase()
												return (
													<div
														key={line.id}
														className="dark:bg-muted/35 grid min-w-0 grid-cols-2 items-end gap-3 rounded-xl border bg-slate-50/80 p-3 xl:grid-cols-[minmax(180px,1fr)_90px_80px_110px_130px_120px_110px_36px] xl:items-center xl:border-0 xl:p-2 [&>div]:min-w-0 [&>div:first-child]:col-span-2 xl:[&>div:first-child]:col-span-1"
													>
														<div>
															<Label
																htmlFor={`purchase-description-${line.id}`}
																className="mb-1.5 block text-xs font-medium xl:sr-only"
															>
																{index === 0 ? "Description" : `Description for item ${index + 1}`}
															</Label>
															<Textarea
																id={`purchase-description-${line.id}`}
																rows={2}
																value={line.description}
																placeholder="e.g. Office supplies"
																className="dark:bg-card min-h-16 resize-y bg-white"
																onChange={event =>
																	updateInvoiceLine(line.id, "description", event.target.value)
																}
															/>
														</div>
														<div>
															<Label
																htmlFor={`purchase-atc-${line.id}`}
																className="mb-1.5 block text-xs font-medium xl:sr-only"
															>
																ATC for item {index + 1}
															</Label>
															<Select
																value={atcCode || NO_ATC_VALUE}
																disabled={
																	supplierAtcs.length === 0 ||
																	isUploadingInvoice ||
																	createInvoice.isPending ||
																	createPo.isPending
																}
																onValueChange={value =>
																	updateInvoiceLine(
																		line.id,
																		"atc",
																		value === NO_ATC_VALUE ? "" : String(value)
																	)
																}
															>
																<SelectTrigger
																	id={`purchase-atc-${line.id}`}
																	className="dark:bg-card h-10 w-full bg-white"
																>
																	<SelectValue>
																		{atcCode ||
																			(!invForm.supplierId
																				? "Select supplier first"
																				: supplierAtcs.length === 0
																					? "No ATCs registered"
																					: "No ATC")}
																	</SelectValue>
																</SelectTrigger>
																<SelectContent>
																	<SelectItem value={NO_ATC_VALUE}>No ATC</SelectItem>
																	{atcCode && !supplierAtcs.includes(atcCode) ? (
																		<SelectItem value={atcCode}>{atcCode} (saved)</SelectItem>
																	) : null}
																	{supplierAtcs.map(code => (
																		<SelectItem key={code} value={code}>
																			{code}
																		</SelectItem>
																	))}
																</SelectContent>
															</Select>
														</div>
														<div>
															<Label
																htmlFor={`purchase-quantity-${line.id}`}
																className="mb-1.5 block text-xs font-medium xl:sr-only"
															>
																Quantity for item {index + 1}
															</Label>
															<Input
																id={`purchase-quantity-${line.id}`}
																type="number"
																min="0"
																step="0.0001"
																value={line.quantity}
																className="dark:bg-card bg-white"
																onChange={event =>
																	updateInvoiceLine(line.id, "quantity", event.target.value)
																}
															/>
														</div>
														<div>
															<Label
																htmlFor={`purchase-unit-cost-${line.id}`}
																className="mb-1.5 block text-xs font-medium xl:sr-only"
															>
																{line.vatTreatment === "vatable"
																	? `VAT-inclusive unit cost for item ${index + 1}`
																	: `Unit cost for item ${index + 1}`}
															</Label>
															<Input
																id={`purchase-unit-cost-${line.id}`}
																type="number"
																min="0"
																step="0.01"
																value={line.unitCost}
																className="dark:bg-card bg-white"
																onChange={event =>
																	updateInvoiceLine(line.id, "unitCost", event.target.value)
																}
															/>
														</div>
														<div>
															<Label
																htmlFor={`purchase-vat-treatment-${line.id}`}
																className="mb-1.5 block text-xs font-medium xl:sr-only"
															>
																VAT treatment for item {index + 1}
															</Label>
															<Select
																value={line.vatTreatment}
																onValueChange={value =>
																	updateVatTreatment(
																		line.id,
																		value === "exempt" || value === "zero_rated" ? value : "vatable"
																	)
																}
															>
																<SelectTrigger
																	id={`purchase-vat-treatment-${line.id}`}
																	className="bg-card mb-2 h-10 w-full"
																>
																	<SelectValue />
																</SelectTrigger>
																<SelectContent>
																	<SelectItem value="vatable">VATable</SelectItem>
																	<SelectItem value="exempt">Exempt</SelectItem>
																	<SelectItem value="zero_rated">Zero-rated</SelectItem>
																</SelectContent>
															</Select>
															<Label
																htmlFor={`purchase-tax-${line.id}`}
																className="mb-1.5 block text-xs font-medium xl:sr-only"
															>
																VAT amount for item {index + 1}
															</Label>
															<Input
																id={`purchase-tax-${line.id}`}
																type="number"
																min="0"
																step="0.01"
																value={line.taxAmount}
																disabled={line.vatTreatment !== "vatable"}
																className="bg-card"
																placeholder="0.00"
																aria-describedby={`purchase-net-${line.id}`}
																onChange={event =>
																	updateInvoiceLine(line.id, "taxAmount", event.target.value)
																}
															/>
															<p
																id={`purchase-net-${line.id}`}
																className="text-muted-foreground mt-1 text-xs"
															>
																Net {formatCurrency(amounts.net)}
															</p>
														</div>
														<div>
															<Label
																htmlFor={`purchase-withholding-${line.id}`}
																className="mb-1.5 block text-xs font-medium xl:sr-only"
															>
																Withholding tax for item {index + 1}
															</Label>
															<Input
																id={`purchase-withholding-${line.id}`}
																type="number"
																min="0"
																step="0.01"
																value={line.withholdingAmount}
																className="bg-card"
																onChange={event =>
																	updateInvoiceLine(
																		line.id,
																		"withholdingAmount",
																		event.target.value
																	)
																}
															/>
														</div>
														<div className="dark:text-foreground min-w-0 pr-1 text-right text-sm font-semibold text-slate-800 tabular-nums">
															{formatCurrency(lineTotal)}
														</div>
														<Button
															type="button"
															variant="ghost"
															size="icon"
															className="text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
															disabled={invForm.lines.length === 1}
															onClick={() => removeInvoiceLine(line.id)}
															aria-label={`Remove item ${index + 1}`}
														>
															×
														</Button>
													</div>
												)
											})}
										</div>
										<div className="dark:border-border mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
											<Button
												type="button"
												variant="outline"
												size="sm"
												className="border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950/40"
												onClick={addInvoiceLine}
											>
												+ Add line item
											</Button>
											<div className="flex items-baseline gap-4">
												<span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
													Net
												</span>
												<span className="dark:text-foreground text-lg font-bold text-slate-950 tabular-nums">
													{formatCurrency(invoiceSubtotal)}
												</span>
											</div>
										</div>
										<div className="mt-3 flex flex-wrap justify-end gap-x-5 gap-y-2 text-sm">
											<span>VAT: {formatCurrency(invoiceTaxAmount)}</span>
											<span>Withholding: {formatCurrency(invoiceWithholding)}</span>
											<strong>Total: {formatCurrency(invoiceTotal)}</strong>
											<strong>Amount due: {formatCurrency(invoiceAmountDue)}</strong>
										</div>
									</div>
								</div>
							</section>

							{!isPurchaseOrder && !isHistoricalInvoice ? (
								<section
									aria-labelledby="purchase-cash-disbursement"
									className="dark:border-border dark:bg-card space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
								>
									<div>
										<h3 id="purchase-cash-disbursement" className="text-sm font-semibold">
											Cash disbursement
										</h3>
										<p className="text-muted-foreground mt-1 text-xs">
											Saving records the amount due of {formatCurrency(invoiceAmountDue)} under
											Payments. Use Purchase Orders for purchases that will be paid later.
										</p>
									</div>
									<div className="grid gap-4 sm:grid-cols-2">
										<div className="space-y-2">
											<Label htmlFor="purchase-disbursement-method">Mode of payment</Label>
											<Select
												value={paymentMethod}
												onValueChange={value => {
													if (
														value === "cash" ||
														value === "card" ||
														value === "bank_transfer" ||
														value === "check" ||
														value === "ewallet"
													)
														setPaymentMethod(value)
												}}
											>
												<SelectTrigger id="purchase-disbursement-method" className="w-full">
													<SelectValue>
														{paymentMethod === "bank_transfer"
															? "Bank transfer"
															: paymentMethod === "ewallet"
																? "E-wallet"
																: paymentMethod === "card"
																	? "Card"
																	: paymentMethod === "check"
																		? "Check"
																		: "Cash"}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="cash">Cash</SelectItem>
													<SelectItem value="card">Card</SelectItem>
													<SelectItem value="bank_transfer">Bank transfer</SelectItem>
													<SelectItem value="check">Check</SelectItem>
													<SelectItem value="ewallet">E-wallet</SelectItem>
												</SelectContent>
											</Select>
										</div>
										<div className="space-y-2">
											<Label htmlFor="purchase-disbursement-date">
												Actual payment date (optional)
											</Label>
											<Input
												id="purchase-disbursement-date"
												type="date"
												value={paymentDate}
												onChange={event => setPaymentDate(event.target.value)}
											/>
											<p className="text-muted-foreground text-xs">
												Leave blank for a payment made now.
											</p>
										</div>
										<div className="space-y-2 sm:col-span-2">
											<Label htmlFor="purchase-disbursement-reference">
												Payment reference (optional)
											</Label>
											<Input
												id="purchase-disbursement-reference"
												value={paymentReference}
												onChange={event => setPaymentReference(event.target.value)}
												placeholder="Check, transfer or receipt reference"
											/>
										</div>
										<div className="space-y-2 sm:col-span-2">
											<Label htmlFor="purchase-disbursement-proof">Payment proof (optional)</Label>
											<Input
												id="purchase-disbursement-proof"
												type="file"
												accept="application/pdf,image/jpeg,image/png,image/webp,image/tiff,.tif,.tiff"
												onChange={event => selectPaymentProof(event.target.files?.[0])}
											/>
											<p className="text-muted-foreground text-xs">
												PDF, JPG, PNG, WebP or TIFF, up to 5 MB. {paymentProofFile?.name}
											</p>
										</div>
									</div>
								</section>
							) : null}

							<section className="dark:border-border dark:bg-card grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2">
								<div className="md:col-span-2">
									<div className="flex items-center gap-3">
										<span className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
											3
										</span>
										<Label htmlFor="purchase-notes">Notes</Label>
									</div>
								</div>
								<div className="space-y-2 md:col-span-2">
									<Textarea
										id="purchase-notes"
										className="min-h-28 resize-y"
										value={invForm.notes}
										onChange={event =>
											setInvForm(current => ({ ...current, notes: event.target.value }))
										}
									/>
								</div>
								<div className="space-y-2 md:col-span-2">
									<Label htmlFor="purchase-invoice-file">
										{isPurchaseOrder ? "Source document" : "Supplier Invoice Document"} (optional)
									</Label>
									<label
										htmlFor="purchase-invoice-file"
										className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-blue-200 bg-blue-50/40 px-6 py-7 text-center transition-colors hover:border-blue-400 hover:bg-blue-50 dark:border-blue-800 dark:bg-blue-950/40 dark:hover:bg-blue-950/40"
									>
										<span className="dark:text-foreground text-sm font-semibold text-slate-900">
											{supplierInvoiceFile
												? supplierInvoiceFile.name
												: isPurchaseOrder
													? "Upload order source document"
													: "Upload supplier invoice"}
										</span>
										<span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
											PDF, JPG, PNG, WebP or TIFF up to 5 MB
										</span>
									</label>
									<Input
										id="purchase-invoice-file"
										type="file"
										accept="application/pdf,image/jpeg,image/png,image/webp,image/tiff,.tif,.tiff"
										className="mb-1.5 block text-xs font-medium lg:sr-only"
										onChange={event => selectSupplierInvoiceFile(event.target.files?.[0])}
									/>
								</div>
							</section>
						</fieldset>
					</div>
					{formError ? <p className="text-destructive px-6 pb-2 text-sm">{formError}</p> : null}
					<DialogFooter className="mx-0 mb-0 shrink-0 border-t px-4 py-3 sm:px-6 sm:py-4">
						<Button
							type="button"
							variant="outline"
							disabled={isUploadingInvoice || createInvoice.isPending || createPo.isPending}
							onClick={() => {
								if (invoiceSubmission.current) return
								setIsFormOpen(false)
								resetPostingAccountChoice()
							}}
						>
							Cancel
						</Button>
						<Button
							type="button"
							onClick={handleCreateInvoice}
							disabled={
								!canWrite ||
								createInvoice.isPending ||
								createPo.isPending ||
								isUploadingInvoice ||
								needsEwtLateDataAcknowledgement
							}
						>
							{isUploadingInvoice
								? "Saving purchase…"
								: createInvoice.isPending || createPo.isPending
									? "Creating..."
									: isPurchaseOrder
										? "Create Purchase Order"
										: isHistoricalInvoice
											? "Save Historical Draft"
											: "Create Paid Purchase Invoice"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={viewPurchaseOrderId !== null && isPurchaseOrder}
				onOpenChange={open => !open && setViewPurchaseOrderId(null)}
			>
				<DialogContent className="flex max-h-[calc(100dvh-1rem)] min-h-0 flex-col sm:max-w-4xl">
					<DialogHeader>
						<DialogTitle>Purchase Order {viewPurchaseOrder?.poNo}</DialogTitle>
						<DialogDescription>
							{viewPurchaseOrder?.hasLinkedInvoice
								? "This order is invoiced. Payment is tracked on its linked purchase invoice."
								: "Saved order details. Payments are recorded separately as supplier advances until an invoice is received."}
						</DialogDescription>
					</DialogHeader>
					{purchaseOrderQuery.isLoading || purchaseOrderQuery.isFetching ? (
						<p role="status">Loading purchase order…</p>
					) : !viewPurchaseOrder ? (
						<div role="alert" className="space-y-3 text-sm">
							<p>Unable to load this purchase order.</p>
							<Button
								type="button"
								variant="outline"
								onClick={() => void purchaseOrderQuery.refetch()}
							>
								Retry
							</Button>
						</div>
					) : (
						<div className="min-h-0 space-y-5 overflow-y-auto text-sm">
							<dl className="grid gap-4 sm:grid-cols-2">
								{[
									["Supplier", viewPurchaseOrder.supplierName || "—"],
									["PO reference", viewPurchaseOrder.referenceNo || "—"],
									[
										"Order date",
										new Date(viewPurchaseOrder.poDate).toLocaleDateString("en-PH", {
											timeZone: "Asia/Manila",
										}),
									],
									[
										"Payment due date",
										viewPurchaseOrder.dueDate
											? new Date(viewPurchaseOrder.dueDate).toLocaleDateString("en-PH", {
													timeZone: "Asia/Manila",
												})
											: "—",
									],
									["Total", formatCurrency(viewPurchaseOrder.totalAmount)],
									["Withholding tax", formatCurrency(viewPurchaseOrder.withholdingAmount ?? 0)],
									[
										"Amount due",
										formatCurrency(
											parseNumeric(viewPurchaseOrder.totalAmount) -
												parseNumeric(viewPurchaseOrder.withholdingAmount)
										),
									],
									["Supplier advances", formatCurrency(viewPurchaseOrder.amountPaid)],
									[
										"Order balance",
										viewPurchaseOrder.hasLinkedInvoice
											? "Tracked on linked purchase invoice"
											: formatCurrency(viewPurchaseOrder.balanceDue),
									],
									[
										"Payment status",
										viewPurchaseOrder.hasLinkedInvoice
											? "Invoiced"
											: viewPurchaseOrder.paymentStatus === "paid"
												? "Paid"
												: "For Payment",
									],
								].map(([label, value]) => (
									<div key={label}>
										<dt className="text-muted-foreground text-xs">{label}</dt>
										<dd className="mt-1 font-medium">{value}</dd>
									</div>
								))}
							</dl>
							<RecordTableViewport label="Order items">
								<table className="w-full min-w-[600px] text-sm">
									<thead>
										<tr className="border-b text-left">
											<th className="p-2">Description</th>
											<th className="p-2">ATC</th>
											<th className="p-2">Quantity</th>
											<th className="p-2">Unit cost</th>
											<th className="p-2">Tax</th>
											<th className="p-2">Total</th>
										</tr>
									</thead>
									<tbody>
										{viewPurchaseOrder.lines.map(line => (
											<tr key={line.id} className="border-b">
												<td className="p-2">{line.description}</td>
												<td className="p-2">{line.atc || "—"}</td>
												<td className="p-2">{line.quantity}</td>
												<td className="p-2">{formatCurrency(line.unitCost)}</td>
												<td className="p-2">{formatCurrency(line.taxAmount)}</td>
												<td className="p-2">{formatCurrency(line.lineTotal)}</td>
											</tr>
										))}
									</tbody>
								</table>
							</RecordTableViewport>
							{viewPurchaseOrder.notes ? (
								<p className="rounded-lg border p-3 whitespace-pre-wrap">
									{viewPurchaseOrder.notes}
								</p>
							) : null}
							{viewPurchaseOrder.attachmentKey ? (
								<a
									className="text-primary underline"
									href={`/upload/file?key=${encodeURIComponent(viewPurchaseOrder.attachmentKey)}`}
									target="_blank"
									rel="noopener noreferrer"
								>
									{viewPurchaseOrder.attachmentFileName || "Open source document"}
								</a>
							) : (
								<p className="text-muted-foreground">No source document attached.</p>
							)}
							{canWrite &&
							!viewPurchaseOrder.hasLinkedInvoice &&
							viewPurchaseOrder.paymentStatus !== "paid" ? (
								<Button
									type="button"
									onClick={() =>
										router.push(
											`/accounting/payments?create=1&purchaseOrderId=${viewPurchaseOrder.id}`
										)
									}
								>
									Record payment in Payments
								</Button>
							) : null}
						</div>
					)}
				</DialogContent>
			</Dialog>

			<Dialog open={viewInvoice !== null} onOpenChange={open => !open && setViewInvoice(null)}>
				<DialogContent className="flex max-h-[calc(100dvh-1rem)] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl">
					<DialogHeader className="shrink-0 border-b px-4 py-3 pr-10 sm:px-6 sm:py-4 sm:pr-10">
						<DialogTitle>Purchase Invoice {viewInvoice?.invoiceNo}</DialogTitle>
						<DialogDescription>
							Recorded supplier data and the original uploaded invoice document.
						</DialogDescription>
					</DialogHeader>
					{viewInvoice ? (
						<div className="dark:bg-muted/35 grid min-h-0 min-w-0 flex-1 gap-4 overflow-y-auto overscroll-contain bg-slate-50/60 px-3 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
							<div className="space-y-5">
								<div className="dark:bg-card rounded-2xl border bg-white p-5 text-sm shadow-sm">
									<div className="mb-4 flex items-center justify-between border-b pb-3">
										<div>
											<div className="text-xs font-semibold tracking-[0.16em] text-slate-400 uppercase">
												Invoice summary
											</div>
											<div className="dark:text-foreground mt-1 text-sm font-semibold text-slate-900">
												{viewInvoice.supplierName || `Supplier #${viewInvoice.supplierId ?? "-"}`}
											</div>
										</div>
										<span
											className={`rounded-full px-2.5 py-1 text-xs font-medium ${paymentStatus(viewInvoice) === "Paid" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"}`}
										>
											{paymentStatus(viewInvoice)}
										</span>
									</div>
									<div className="grid min-w-0 gap-x-5 gap-y-4 wrap-anywhere sm:grid-cols-2">
										{[
											[
												"Supplier",
												viewInvoice.supplierName || `Supplier #${viewInvoice.supplierId ?? "-"}`,
											],
											["Supplier TIN", viewInvoice.supplierTin || "-"],
											[
												"Invoice Date",
												new Date(viewInvoice.invoiceDate).toLocaleDateString("en-PH", {
													timeZone: "Asia/Manila",
												}),
											],
											[
												"Due Date",
												viewInvoice.dueDate
													? new Date(viewInvoice.dueDate).toLocaleDateString("en-PH", {
															timeZone: "Asia/Manila",
														})
													: "-",
											],
											["Matched PO", viewInvoice.purchaseOrderNo || "Direct purchase"],
											["Total", formatCurrency(viewInvoice.totalAmount)],
											["Withholding tax", formatCurrency(viewInvoice.withholdingAmount ?? 0)],
											[
												"Amount due",
												formatCurrency(
													parseNumeric(viewInvoice.totalAmount) -
														parseNumeric(viewInvoice.withholdingAmount)
												),
											],
										].map(([label, value]) => (
											<div key={label}>
												<div className="text-muted-foreground text-xs">{label}</div>
												<div className="mt-1 font-semibold">{value}</div>
											</div>
										))}
									</div>
								</div>
								<div className="dark:bg-card overflow-hidden rounded-2xl border bg-white shadow-sm">
									<div className="dark:bg-muted/35 dark:text-foreground border-b bg-slate-50 px-5 py-4 text-sm font-semibold text-slate-900">
										Invoice Lines
									</div>
									{viewInvoice.lines.map(line => (
										<div
											key={line.id}
											className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-3 border-b px-4 py-3 text-sm wrap-anywhere last:border-0"
										>
											<div>
												<div className="font-medium">{line.description}</div>
												<div className="text-muted-foreground text-xs">
													{line.quantity} × {formatCurrency(line.unitCost)}
												</div>
											</div>
											<div className="font-semibold tabular-nums">
												{formatCurrency(line.lineTotal)}
											</div>
										</div>
									))}
								</div>
								{viewInvoice.notes ? (
									<div className="dark:bg-card rounded-2xl border bg-white p-4 text-sm shadow-sm">
										{viewInvoice.notes}
									</div>
								) : null}
								{viewInvoice.historicalRecord && viewInvoice.postingStatus === "unposted" ? (
									<section className="bg-background space-y-3 rounded-xl border p-4">
										<h3 className="font-semibold">Review historical record</h3>
										<p className="text-muted-foreground text-sm">
											This draft has no journal or payment. Confirm the original source values and
											settlement facts before posting it.
										</p>
										{!viewInvoice.historicalFactsConfirmed ? (
											<>
												<Label htmlFor="history-buyer-registration">
													Buyer registration on the original date
												</Label>
												<Select
													value={historyRegistration || "unconfirmed"}
													onValueChange={value =>
														setHistoryRegistration(
															value === "vat" || value === "non_vat" ? value : ""
														)
													}
												>
													<SelectTrigger id="history-buyer-registration">
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="unconfirmed">Unconfirmed</SelectItem>
														<SelectItem value="vat">VAT registered</SelectItem>
														<SelectItem value="non_vat">NON-VAT registered</SelectItem>
													</SelectContent>
												</Select>
												<Label htmlFor="history-source-document">
													Original supplier invoice{" "}
													{viewInvoice.attachmentKey
														? "(already attached; replace if needed)"
														: "(required to confirm)"}
												</Label>
												<Input
													id="history-source-document"
													type="file"
													accept="application/pdf,image/jpeg,image/png,image/webp,image/tiff"
													onChange={event => {
														const file = event.target.files?.[0] ?? null
														const invalid = file ? validateSupplierInvoiceFile(file) : null
														setHistoryError(invalid)
														setHistoryFile(invalid ? null : file)
													}}
												/>
												<label className="flex gap-2 text-sm">
													<input
														type="checkbox"
														checked={historyConfirmed}
														onChange={event => setHistoryConfirmed(event.target.checked)}
													/>
													<span>
														I verified the original document amounts, date and buyer registration.
													</span>
												</label>
												<label className="flex gap-2 text-sm">
													<input
														type="checkbox"
														checked={historyPayableConfirmed}
														onChange={event => setHistoryPayableConfirmed(event.target.checked)}
													/>
													<span>
														I verified that the full invoice amount remains unpaid and payable. Keep
														this draft unconfirmed if the outstanding balance is unknown.
													</span>
												</label>
												<Button
													type="button"
													onClick={confirmHistoricalInvoice}
													disabled={
														approveInvoice.isPending ||
														!historyConfirmed ||
														!historyPayableConfirmed ||
														!historyRegistration
													}
												>
													{approveInvoice.isPending ? "Confirming…" : "Confirm source facts"}
												</Button>
											</>
										) : (
											<>
												{postingAccountsQuery.data?.inputVatAccountId === null ? (
													<div className="space-y-2">
														<Label htmlFor="history-input-vat-account">Input VAT account</Label>
														<Select
															value={inputVatAccountId || "unset"}
															onValueChange={value =>
																setInputVatAccountId(!value || value === "unset" ? "" : value)
															}
														>
															<SelectTrigger id="history-input-vat-account" className="w-full">
																<SelectValue>
																	{(() => {
																		const selected = findPostingAccount(
																			postingAccountsQuery.data?.accounts,
																			inputVatAccountId
																		)
																		return selected
																			? postingAccountLabel(selected)
																			: "Choose an account"
																	})()}
																</SelectValue>
															</SelectTrigger>
															<SelectContent>
																<SelectItem value="unset">Choose an account</SelectItem>
																{orderedPostingAccounts(
																	postingAccountsQuery.data?.accounts,
																	"asset"
																).map(account => (
																	<SelectItem key={account.id} value={String(account.id)}>
																		{postingAccountLabel(account)}
																	</SelectItem>
																))}
															</SelectContent>
														</Select>
													</div>
												) : null}
												<Button
													type="button"
													onClick={postHistoricalInvoice}
													disabled={
														postInvoice.isPending ||
														(postingAccountsQuery.data?.inputVatAccountId === null &&
															!inputVatAccountId.trim() &&
															parseNumeric(viewInvoice.taxAmount) > 0)
													}
												>
													{postInvoice.isPending ? "Posting…" : "Post confirmed purchase invoice"}
												</Button>
											</>
										)}
										{historyError ? (
											<p role="alert" className="text-destructive text-sm">
												{historyError}
											</p>
										) : null}
									</section>
								) : null}
							</div>
							<div className="dark:bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-sm lg:min-h-[620px]">
								<div className="dark:bg-card flex items-center justify-between border-b bg-white px-5 py-4">
									<div className="min-w-0">
										<div className="text-xs font-semibold tracking-[0.16em] text-slate-400 uppercase">
											Attached document
										</div>
										<div
											className="dark:text-foreground mt-1 truncate text-sm font-semibold text-slate-900"
											title={viewInvoice.attachmentFileName ?? undefined}
										>
											{viewInvoice.attachmentFileName || "Supplier invoice document"}
										</div>
									</div>
									<span className="dark:bg-muted/65 ml-3 shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300">
										{viewInvoice.attachmentMimeType === "application/pdf" ? "PDF" : "Image"}
									</span>
								</div>
								<div className="dark:bg-muted/65 min-h-0 min-w-0 flex-1 bg-slate-100/70 p-3 sm:p-4">
									{attachmentPreviewUrl ? (
										<a
											href={attachmentPreviewUrl}
											target="_blank"
											rel="noopener noreferrer"
											className="text-primary mb-3 inline-flex text-sm font-medium underline underline-offset-4"
										>
											Open full size
										</a>
									) : null}
									{attachmentPreviewUrl ? (
										viewInvoice.attachmentMimeType === "application/pdf" ||
										viewInvoice.attachmentFileName?.toLowerCase().endsWith(".pdf") ? (
											<iframe
												title={`Supplier invoice ${viewInvoice.invoiceNo}`}
												src={`${attachmentPreviewUrl}#view=FitH&zoom=page-width`}
												className="h-[60dvh] min-h-64 w-full max-w-full rounded-xl border bg-white sm:min-h-96 lg:h-[calc(70dvh-4rem)] lg:min-h-[560px]"
											/>
										) : viewInvoice.attachmentMimeType === "image/tiff" ? (
											<div className="text-muted-foreground flex min-h-48 items-center justify-center p-6 text-center text-sm">
												The original TIFF is saved. Use the link above to download it for viewing.
											</div>
										) : (
											<img
												src={attachmentPreviewUrl}
												alt={`Supplier invoice ${viewInvoice.invoiceNo}`}
												className="max-h-[65dvh] w-full max-w-full rounded-xl border bg-white object-contain p-2 sm:p-3"
											/>
										)
									) : viewInvoice.attachmentKey ? (
										<div className="text-muted-foreground flex h-full min-h-48 items-center justify-center p-5 text-center text-sm lg:min-h-[620px] lg:p-8">
											Loading supplier invoice document…
										</div>
									) : (
										<div className="text-muted-foreground flex h-full min-h-48 items-center justify-center p-5 text-center text-sm lg:min-h-[620px] lg:p-8">
											No supplier invoice document was uploaded for this record.
										</div>
									)}
								</div>
							</div>
						</div>
					) : null}
				</DialogContent>
			</Dialog>

			<Dialog
				open={pendingOcr !== null}
				onOpenChange={open => {
					if (!open) cancelOcrReplacement()
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Replace purchase invoice values?</DialogTitle>
						<DialogDescription>
							Use the recognized fields, line items and source document? Fields that were not
							recognized will keep their current values.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button type="button" variant="outline" onClick={cancelOcrReplacement}>
							Keep current values
						</Button>
						<Button
							type="button"
							onClick={() => {
								if (pendingOcr) commitOcrResult(pendingOcr.result, pendingOcr.file)
							}}
						>
							Use scanned values
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<SourceDocumentOcrDialog
				type="purchase-invoices"
				open={isOcrOpen}
				onOpenChange={changeOcrOpen}
				onApply={applyOcrResult}
			/>
		</PsmsModulePage>
	)
}
