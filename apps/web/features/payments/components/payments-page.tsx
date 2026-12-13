"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
	Add01Icon,
	File01Icon,
	ReceiptDollarIcon,
	ReturnRequestIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"

import { OverrideDeleteButton } from "@/core/components/accounting/override-delete-button"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Skeleton } from "@/core/components/ui/skeleton"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { cn, getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import {
	downloadAccountingCsv,
	downloadAccountingPdf,
} from "@/features/accounting-fmis/lib/accounting-report-download"
import {
	useApPurchaseOrderQuery,
	useApPurchaseOrdersQuery,
	useApSupplierInvoiceQuery,
	useApSupplierInvoicesQuery,
	useApVouchersQuery,
	useCreateApVoucherMutation,
	usePayApVoucherMutation,
	useReverseApVoucherMutation,
	type ApSupplierInvoice,
	type ApVoucher,
} from "@/features/accounts-payable/api/use-accounts-payable-ap"
import {
	createPaymentProofAttachmentUploader,
	validatePaymentProofFile,
} from "@/features/accounts-payable/lib/payment-proof-attachment"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useCreateAcknowledgementMutation,
	useCreatePaymentMutation,
	usePaymentQuery,
	usePaymentsQuery,
	useReversePaymentMutation,
	useUpdateReconciliationMutation,
} from "@/features/payments/api/use-payments"
import {
	useReceiptTemplateQuery,
	useSalesInvoiceQuery,
	useSalesInvoicesQuery,
	type SalesInvoice,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { InvoicePdfPreview } from "@/features/sales-invoice-official-receipt/components/invoice-pdf-preview"
import {
	DEFAULT_RECEIPT_TEMPLATE,
	defaultInvoiceReceiptType,
	normalizePaymentReceiptTitle,
	receiptTypeTitle,
	resolveStoredReceiptType,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"
import {
	SourceDocumentOcrDialog,
	type SourceDocumentOcrResult,
} from "@/features/source-document-ocr/components/source-document-ocr-dialog"
import { StoredDocumentViewer } from "@/features/transaction-documents/components/stored-document-viewer"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"
import { TableSkeletonRows } from "@/app/(site)/(workspace)/accounting/components/table-skeleton-rows"

const moduleSlug = "payments"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!
const statusTabs = ["all", "posted", "refund"] as const
const modeOfPaymentOptions = ["cash", "card", "bank_transfer", "check", "ewallet"] as const
const disbursementMethods = [...modeOfPaymentOptions, "ada"] as const
type PaymentTab = "sales" | "purchase"

function PurchaseInvoiceAttachment({
	invoice,
	preview,
	onRefresh,
	documentLabel = "Purchase invoice",
}: {
	invoice: Pick<
		ApSupplierInvoice,
		"id" | "attachmentKey" | "attachmentFileName" | "attachmentMimeType"
	> & { invoiceNo: string }
	preview: { invoiceId: number; key: string; url?: string; error?: string } | null
	onRefresh: () => void
	documentLabel?: string
}) {
	const current =
		preview?.invoiceId === invoice.id && preview.key === invoice.attachmentKey ? preview : null
	if (!invoice.attachmentKey)
		return (
			<p
				role="status"
				className="text-muted-foreground rounded-lg border border-dashed p-6 text-sm"
			>
				No {documentLabel.toLowerCase()} document was uploaded.
			</p>
		)
	if (current?.error)
		return (
			<div role="alert" className="space-y-3 rounded-lg border p-4 text-sm">
				<p>{current.error}</p>
				<Button type="button" variant="outline" onClick={onRefresh}>
					Retry attachment
				</Button>
			</div>
		)
	if (!current?.url)
		return (
			<p role="status" className="text-muted-foreground rounded-lg border p-6 text-sm">
				Loading attached {documentLabel.toLowerCase()}…
			</p>
		)
	const fileName = invoice.attachmentFileName?.toLowerCase() ?? ""
	const pdf = invoice.attachmentMimeType === "application/pdf" || fileName.endsWith(".pdf")
	const tiff = invoice.attachmentMimeType === "image/tiff" || /\.tiff?$/.test(fileName)
	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center gap-3">
				<Button type="button" variant="outline" size="sm" onClick={onRefresh}>
					Refresh attachment
				</Button>
				<a
					className="text-primary text-sm underline underline-offset-4"
					href={current.url}
					target="_blank"
					rel="noopener noreferrer"
				>
					Open original attachment
				</a>
			</div>
			{pdf ? (
				<iframe
					title={`${documentLabel} ${invoice.invoiceNo}`}
					src={current.url}
					className="h-[60dvh] min-h-80 w-full rounded-lg border bg-white"
				/>
			) : tiff ? (
				<p role="status" className="text-muted-foreground rounded-lg border p-5 text-sm">
					Your browser may not support TIFF previews. Open the original attachment to view it.
				</p>
			) : (
				<img
					src={current.url}
					alt={`${documentLabel} ${invoice.invoiceNo}`}
					className="max-h-[60dvh] w-full rounded-lg border bg-white object-contain p-2"
				/>
			)}
		</div>
	)
}

type CustomerOption = {
	id: string
	name: string
	tin: string
	address: string
	customerNo?: string
}

type FormState = {
	salesInvoiceId: string
	receivedDate: string
	receivedDateEntered: boolean
	tenderType: (typeof modeOfPaymentOptions)[number]
	amountTendered: string
	amountApplied: string
	withholdingApplied: string
	referenceNo: string
	referenceEntered: boolean
	bankName: string
	bankEntered: boolean
	notes: string
	receiptType: "official_receipt" | "collection_receipt"
	receiptTypeTouched: boolean
}

const EMPTY_FORM: FormState = {
	salesInvoiceId: "",
	receivedDate: "",
	receivedDateEntered: false,
	tenderType: "cash",
	amountTendered: "",
	amountApplied: "",
	withholdingApplied: "",
	referenceNo: "",
	referenceEntered: false,
	bankName: "",
	bankEntered: false,
	notes: "",
	receiptType: "collection_receipt",
	receiptTypeTouched: false,
}

function receiptToday() {
	const parts = new Intl.DateTimeFormat("en", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date())
	const part = (type: string) => parts.find(item => item.type === type)?.value ?? ""
	return `${part("year")}-${part("month")}-${part("day")}`
}

function validReceiptDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const date = new Date(`${value}T00:00:00.000Z`)
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function parseNumeric(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function invoiceWithholdingAmount(
	invoice: { withholdingTax?: string | number } | null | undefined
) {
	return parseNumeric(invoice?.withholdingTax)
}

function suggestedCollectionCash(
	invoice: { balanceDue?: string; withholdingTax?: string | number } | null | undefined
) {
	if (!invoice?.balanceDue) return ""
	const withholding = invoiceWithholdingAmount(invoice)
	if (withholding <= 0) return invoice.balanceDue
	return Math.max(parseNumeric(invoice.balanceDue) - withholding, 0).toFixed(2)
}

function suggestedWithholding(invoice: { withholdingTax?: string | number } | null | undefined) {
	const withholding = invoiceWithholdingAmount(invoice)
	return withholding > 0 ? withholding.toFixed(2) : ""
}

function withholdingInputError(value: string, invoiceWithholding: number) {
	const text = value.trim()
	if (!text) return null
	if (!/^\d+(?:\.\d{1,2})?$/.test(text))
		return "Withholding (2307) must be a nonnegative amount with at most two decimal places."
	if (parseNumeric(text) - invoiceWithholding > 0.0005)
		return "Withholding (2307) cannot exceed the invoice withholding tax."
	return null
}

function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return `PHP ${amount.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

function formatDateTime(value: string | null) {
	if (!value) return "-"
	return new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" })
}

function invoiceDisplayNo(invoice: SalesInvoice) {
	return (
		invoice.primaryDocumentNo || invoice.invoiceNo || invoice.receiptNo || invoice.transactionNo
	)
}

function customerForInvoice(invoice: SalesInvoice | null, customers: CustomerOption[]) {
	if (!invoice?.customerId) return null
	return customers.find(customer => customer.id === String(invoice.customerId)) ?? null
}

function customerLabel(invoice: SalesInvoice | null, customers: CustomerOption[]) {
	if (invoice?.recordOrigin === "historical" && invoice.sourceCustomerName)
		return invoice.sourceCustomerName
	const customer = invoice ? customerForInvoice(invoice, customers) : null
	return customer?.name || invoice?.sourceCustomerName || "Walk-in Customer"
}

function paymentReferenceFor(invoice: SalesInvoice, tenderType: FormState["tenderType"]) {
	const prefix =
		tenderType === "bank_transfer"
			? "BANK"
			: tenderType === "card"
				? "CARD"
				: tenderType === "check"
					? "CHECK"
					: "CASH"
	return `${prefix}-${invoice.transactionNo}-${crypto.randomUUID()}`
}

function bankNameForTender(tenderType: FormState["tenderType"]) {
	if (tenderType === "card") return "Card Processor"
	if (tenderType === "bank_transfer") return "Bank Transfer"
	if (tenderType === "check") return "Check"
	return ""
}

function modeOfPaymentLabel(value: string) {
	if (value === "ada") return "ADA"
	return value.replaceAll("_", " ").replace(/\b\w/g, character => character.toUpperCase())
}

function receiptCustomer(
	invoice: SalesInvoice | null,
	customers: CustomerOption[],
	paymentName?: string | null
) {
	const source = invoice as
		| (SalesInvoice & {
				sourceCustomerName?: string | null
				sourceCustomerTin?: string | null
				sourceCustomerAddress?: string | null
		  })
		| null
	if (source?.sourceCustomerName?.trim()) {
		return {
			name: source.sourceCustomerName.trim(),
			tin: source.sourceCustomerTin?.trim() || "",
			address: source.sourceCustomerAddress?.trim() || "",
		}
	}
	const customer = customerForInvoice(invoice, customers)
	return {
		name: paymentName?.trim() || customer?.name || "Walk-in Customer",
		tin: customer?.tin || "",
		address: customer?.address || "",
	}
}

function invoiceReferenceNumbers(
	invoice: {
		primaryDocumentNo?: string | null
		invoiceNo?: string | null
		receiptNo?: string | null
		originalInvoiceNo?: string | null
	} | null,
	payment?: {
		primaryDocumentNo?: string | null
		invoiceNo?: string | null
		receiptNo?: string | null
	} | null
) {
	return [
		...new Set(
			[
				payment?.primaryDocumentNo,
				payment?.invoiceNo,
				invoice?.originalInvoiceNo,
				invoice?.primaryDocumentNo,
				invoice?.invoiceNo,
				invoice?.receiptNo,
			]
				.map(value => value?.trim() || "")
				.filter(Boolean)
		),
	]
}

/** One collection or refund, printed with the saved payment-receipt template. */
export function collectionReceiptPreview(input: {
	companyId: string
	template: ReceiptTemplateSettings
	documentNo: string
	kind: "payment" | "refund"
	receivedAt: string
	customerName: string
	customerTin: string
	customerAddress: string
	method: string
	reference: string
	amountApplied: number
	amountTendered: number
	change: number
	balanceBefore: number
	balanceAfter: number
	invoiceNumbers: string[]
	isDraft: boolean
	documentLabel?: string
}): ReceiptPreviewData {
	const paid = Math.abs(input.amountApplied)
	const invoiceReference = input.invoiceNumbers.join(", ")
	return {
		documentNo: input.documentNo || "Pending",
		documentLabel:
			input.documentLabel || normalizePaymentReceiptTitle(input.template.documentTitle),
		companyId: input.companyId,
		isDraft: input.isDraft,
		sellerRegisteredName: input.template.sellerRegisteredName,
		sellerTradeName: input.template.brandName,
		sellerTin: input.template.sellerTin,
		sellerVatRegistrationType: input.template.sellerVatRegistrationType,
		sellerAddress: input.template.sellerAddress,
		branchId: "",
		terminalId: "",
		customerName: input.customerName || "Walk-in Customer",
		customerTin: input.customerTin,
		customerAddress: input.customerAddress,
		transactionDate: input.receivedAt,
		salesType: "cash",
		paymentRecorded: true,
		description: `Payment for ${invoiceReference}`,
		quantity: 1,
		unitPrice: paid,
		grossAmount: paid,
		discountAmount: 0,
		vatableSales: 0,
		outputVat: 0,
		netAmount: paid,
		totalAmountDue: paid,
		paymentDetails: {
			kind: input.kind,
			invoiceReference,
			method: input.method,
			reference: input.reference,
			amountApplied: paid,
			amountTendered: Math.abs(input.amountTendered),
			change: Math.max(input.change, 0),
			balanceBefore: input.balanceBefore,
			balanceAfter: input.balanceAfter,
		},
	}
}

function getStatusChipClass(status: string) {
	if (status === "posted")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "refund") return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

type PayablePurchaseDocument = Pick<
	ApSupplierInvoice,
	| "id"
	| "supplierName"
	| "balanceDue"
	| "totalAmount"
	| "attachmentKey"
	| "attachmentFileName"
	| "attachmentMimeType"
> & {
	sourceType: "invoice" | "purchase_order"
	documentNo: string
	documentDate: string
	historicalRecord: boolean
}

const sourceKey = (document: PayablePurchaseDocument) => `${document.sourceType}:${document.id}`

function PurchasePaymentView({ breadcrumbs }: { breadcrumbs: { label: string; href?: string }[] }) {
	const searchParams = useSearchParams()
	const router = useRouter()
	const sourceVoucher = searchParams.get("voucher") ?? ""
	const [search, setSearch] = useState(sourceVoucher)
	const [statusFilter, setStatusFilter] = useState("all")
	const instrument = searchParams.get("instrument")
	const instrumentFilter = instrument === "check" || instrument === "ada" ? instrument : "all"
	const isInstrumentRegister = instrumentFilter !== "all"
	useEffect(() => setSearch(sourceVoucher), [sourceVoucher])
	useEffect(() => setStatusFilter("all"), [instrumentFilter])
	const [postingVoucher, setPostingVoucher] = useState<ApVoucher | null>(null)
	const [postingDate, setPostingDate] = useState("")
	const [postingProofFile, setPostingProofFile] = useState<File | null>(null)
	const [postingError, setPostingError] = useState<string | null>(null)
	const [reversingVoucher, setReversingVoucher] = useState<ApVoucher | null>(null)
	const [reversalReason, setReversalReason] = useState("")
	const [isOpen, setIsOpen] = useState(false)
	const [selectedId, setSelectedId] = useState("")
	const [amountTendered, setAmountTendered] = useState("")
	const [amount, setAmount] = useState("")
	const [paymentMethod, setPaymentMethod] = useState("bank_transfer")
	const [reference, setReference] = useState("")
	const paymentRequestReference = useRef("")
	const handledPaymentRequest = useRef<string | null>(null)
	const [bankName, setBankName] = useState("")
	const [supplierAdvanceAccountId, setSupplierAdvanceAccountId] = useState("")
	const [advanceAccounts, setAdvanceAccounts] = useState<{ id: string; label: string }[]>([])
	const [advanceAccountsLoading, setAdvanceAccountsLoading] = useState(false)
	const [advanceAccountsError, setAdvanceAccountsError] = useState(false)
	const [notes, setNotes] = useState("")
	const [proofFile, setProofFile] = useState<File | null>(null)
	const [proofInputKey, setProofInputKey] = useState(0)
	const [isSubmitting, setIsSubmitting] = useState(false)
	const submissionLock = useRef(false)
	const uploadPaymentProof = useRef(createPaymentProofAttachmentUploader())
	const [viewInvoiceId, setViewInvoiceId] = useState<number | null>(null)
	const [viewOrderId, setViewOrderId] = useState<number | null>(null)
	const viewOrderQuery = useApPurchaseOrderQuery(viewOrderId)
	const viewOrderLoading = viewOrderQuery.isLoading || viewOrderQuery.isFetching
	const viewOrder =
		!viewOrderLoading && !viewOrderQuery.isError && viewOrderQuery.data?.id === viewOrderId
			? viewOrderQuery.data
			: null
	const viewInvoiceQuery = useApSupplierInvoiceQuery(viewInvoiceId)
	const viewInvoiceLoading = viewInvoiceQuery.isLoading || viewInvoiceQuery.isFetching
	const viewInvoice =
		!viewInvoiceLoading && !viewInvoiceQuery.isError && viewInvoiceQuery.data?.id === viewInvoiceId
			? viewInvoiceQuery.data
			: null
	const [attachmentPreview, setAttachmentPreview] = useState<{
		invoiceId: number
		key: string
		url?: string
		error?: string
	} | null>(null)
	const [attachmentAttempt, setAttachmentAttempt] = useState(0)
	const [error, setError] = useState<string | null>(null)
	const invoicesQuery = useApSupplierInvoicesQuery()
	const purchaseOrdersQuery = useApPurchaseOrdersQuery()
	const vouchersQuery = useApVouchersQuery()
	const createVoucher = useCreateApVoucherMutation()
	const payVoucher = usePayApVoucherMutation()
	const reverseVoucher = useReverseApVoucherMutation()
	const invoicedOrderIds = useMemo(
		() =>
			new Set(
				(invoicesQuery.data ?? [])
					.filter(
						invoice => invoice.approvalStatus !== "cancelled" && invoice.purchaseOrderId !== null
					)
					.map(invoice => invoice.purchaseOrderId)
			),
		[invoicesQuery.data]
	)
	const payable = useMemo<PayablePurchaseDocument[]>(
		() => [
			...(invoicesQuery.data ?? [])
				.filter(
					invoice =>
						invoice.postingStatus === "posted" &&
						invoice.paymentStatus === "for_payment" &&
						parseNumeric(invoice.balanceDue) > 0.009
				)
				.map(invoice => ({
					...invoice,
					sourceType: "invoice" as const,
					documentNo: invoice.invoiceNo,
					documentDate: invoice.invoiceDate,
				})),
			...(purchaseOrdersQuery.data ?? [])
				.filter(
					order =>
						order.status !== "cancelled" &&
						order.status !== "closed" &&
						!invoicedOrderIds.has(order.id) &&
						order.paymentStatus === "for_payment" &&
						parseNumeric(order.balanceDue) > 0.009
				)
				.map(order => ({
					...order,
					sourceType: "purchase_order" as const,
					documentNo: order.poNo,
					documentDate: order.poDate,
					historicalRecord: false,
				})),
		],
		[invoicesQuery.data, purchaseOrdersQuery.data, invoicedOrderIds]
	)
	const selected = payable.find(document => sourceKey(document) === selectedId) ?? null
	const selectedLabel =
		selected?.sourceType === "purchase_order" ? "Purchase order" : "Purchase invoice"
	const selectingOrder = isOpen && selected?.sourceType === "purchase_order"
	useEffect(() => {
		if (!selectingOrder) return
		const controller = new AbortController()
		setAdvanceAccountsLoading(true)
		setAdvanceAccountsError(false)
		void fetch("/api/setup/module-records?module=chart-of-accounts", {
			credentials: "include",
			cache: "no-store",
			signal: controller.signal,
		})
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load supplier advance accounts.")
				const payload = (await response.json()) as {
					records?: {
						id: string
						accountCode: string
						accountName: string
						accountType: string
						normalBalance: string
						status: string
						isPostingAccount: string
					}[]
				}
				if (!controller.signal.aborted)
					setAdvanceAccounts(
						(payload.records ?? [])
							.filter(
								account =>
									account.status === "Active" &&
									account.accountType === "Asset" &&
									account.normalBalance === "Debit" &&
									account.isPostingAccount === "Yes" &&
									!["1010", "1020", "1100", "1170", "1300", "1310"].includes(account.accountCode) &&
									!/\b(cash|bank|inventory)\b|\binput\s*(vat|tax)\b|\b(vat|tax)\s*input\b|\baccounts?\s+receivable\b/i.test(
										account.accountName
									)
							)
							.map(account => ({
								id: String(account.id),
								label: `${account.accountCode} · ${account.accountName}`,
							}))
					)
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setAdvanceAccounts([])
					setAdvanceAccountsError(true)
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) setAdvanceAccountsLoading(false)
			})
		return () => controller.abort()
	}, [selectingOrder])
	const vouchers = vouchersQuery.data ?? []
	useEffect(() => {
		const voucher = searchParams.get("voucher")
		if (voucher) setSearch(voucher)
	}, [searchParams])
	const filteredVouchers = useMemo(() => {
		const query = search.trim().toLowerCase()
		return vouchers.filter(voucher => {
			const matchesStatus = statusFilter === "all" || voucher.status === statusFilter
			const matchesInstrument =
				instrumentFilter === "all" ||
				(voucher.paymentMethod === instrumentFilter && Boolean(voucher.paidAt))
			const haystack = [
				voucher.voucherNo,
				voucher.supplierInvoiceNo,
				voucher.sourceNo,
				voucher.supplierName,
				voucher.paymentMethod,
				voucher.paymentReference,
				voucher.paymentBank,
			]
				.join(" ")
				.toLowerCase()
			return matchesStatus && matchesInstrument && (!query || haystack.includes(query))
		})
	}, [search, statusFilter, instrumentFilter, vouchers])
	const voucherPagination = useRecordPagination(
		filteredVouchers,
		`${search}|${statusFilter}|${instrumentFilter}`
	)
	const paidVouchers = (isInstrumentRegister ? filteredVouchers : vouchers).filter(
		voucher => voucher.status === "paid"
	)
	const totalPaid = paidVouchers.reduce((sum, voucher) => sum + parseNumeric(voucher.amount), 0)
	const totalOutstanding = payable.reduce(
		(sum, invoice) => sum + parseNumeric(invoice.balanceDue),
		0
	)
	useEffect(() => {
		if (searchParams.get("create") !== "1") return
		const request = searchParams.toString()
		if (
			handledPaymentRequest.current === request ||
			invoicesQuery.isLoading ||
			purchaseOrdersQuery.isLoading
		)
			return
		handledPaymentRequest.current = request
		const orderId = searchParams.get("purchaseOrderId")
		const document = orderId
			? payable.find(item => item.sourceType === "purchase_order" && String(item.id) === orderId)
			: payable[0]
		setSelectedId(document ? sourceKey(document) : "")
		setAmount(document?.balanceDue ?? "")
		setAmountTendered(document?.balanceDue ?? "")
		setSupplierAdvanceAccountId("")
		setReference("")
		setBankName("")
		setNotes("")
		setError(
			orderId && !document
				? "This purchase order is unavailable or has no remaining balance. Select an unpaid purchase to continue."
				: null
		)
		paymentRequestReference.current = `PAY-${crypto.randomUUID()}`
		setProofFile(null)
		setProofInputKey(value => value + 1)
		setIsOpen(true)
		router.replace("/accounting/payments", { scroll: false })
	}, [router, searchParams, payable, invoicesQuery.isLoading, purchaseOrdersQuery.isLoading])
	const documentInvoice =
		viewOrderId !== null
			? viewOrder
			: viewInvoiceId !== null
				? viewInvoice
				: isOpen
					? selected
					: null
	const documentInvoiceId = documentInvoice?.id
	const documentAttachmentKey = documentInvoice?.attachmentKey
	useEffect(() => {
		const controller = new AbortController()
		setAttachmentPreview(null)
		if (!documentInvoiceId || !documentAttachmentKey) return
		void fetch(
			`${getApiUrl()}/upload/presigned-download-url?key=${encodeURIComponent(documentAttachmentKey)}`,
			{ credentials: "include", cache: "no-store", signal: controller.signal }
		)
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load the purchase invoice attachment.")
				return (await response.json()) as { url?: string }
			})
			.then(payload => {
				if (
					!payload ||
					typeof payload.url !== "string" ||
					!/^(?:https?:\/\/|\/(?!\/))/i.test(payload.url.trim())
				)
					throw new Error("The purchase invoice attachment is unavailable.")
				if (!controller.signal.aborted)
					setAttachmentPreview({
						invoiceId: documentInvoiceId,
						key: documentAttachmentKey,
						url: payload.url.trim(),
					})
			})
			.catch(failure => {
				if (!controller.signal.aborted)
					setAttachmentPreview({
						invoiceId: documentInvoiceId,
						key: documentAttachmentKey,
						error:
							failure instanceof Error
								? failure.message
								: "Unable to load the purchase invoice attachment.",
					})
			})
		return () => controller.abort()
	}, [documentInvoiceId, documentAttachmentKey, attachmentAttempt])

	function openPayment() {
		paymentRequestReference.current = `PAY-${crypto.randomUUID()}`
		setError(null)
		const invoice = payable[0]
		setSelectedId(invoice ? sourceKey(invoice) : "")
		setAmount(invoice ? invoice.balanceDue : "")
		setAmountTendered(invoice ? invoice.balanceDue : "")
		setReference("")
		setBankName("")
		setSupplierAdvanceAccountId("")
		setNotes("")
		setProofFile(null)
		setProofInputKey(value => value + 1)
		setIsOpen(true)
	}

	async function submit() {
		if (submissionLock.current) return
		if (!selected) {
			setError("Select an unpaid purchase invoice or purchase order.")
			return
		}
		if (
			!Number.isFinite(Number(amount)) ||
			Number(amount) <= 0 ||
			!Number.isFinite(Number(amountTendered)) ||
			Number(amountTendered) < Number(amount)
		) {
			setError("Enter a positive payment amount that does not exceed the amount tendered.")
			return
		}
		if (Number(amount) > parseNumeric(selected.balanceDue) + 0.009) {
			setError("The payment amount cannot exceed the document's remaining balance.")
			return
		}
		if (selected.historicalRecord && !reference.trim()) {
			setError("Enter the verified original payment reference for this historical payment.")
			return
		}
		if ((paymentMethod === "check" || paymentMethod === "ada") && !reference.trim()) {
			setError(paymentMethod === "check" ? "Enter the check number." : "Enter the ADA number.")
			return
		}
		if (paymentMethod === "ada" && !bankName.trim()) {
			setError("Enter the debit bank account label for the ADA.")
			return
		}
		const invalidProof = proofFile ? validatePaymentProofFile(proofFile) : null
		if (invalidProof) {
			setError(invalidProof)
			return
		}
		const payment = {
			...(selected.sourceType === "purchase_order"
				? { purchaseOrderId: selected.id }
				: { supplierInvoiceId: selected.id }),
			amount: parseNumeric(amount),
			...(selected.sourceType === "purchase_order" && supplierAdvanceAccountId
				? { supplierAdvanceAccountId: Number(supplierAdvanceAccountId) }
				: {}),
			paymentMethod,
			paymentReference:
				reference.trim() || (paymentRequestReference.current ||= `PAY-${crypto.randomUUID()}`),
			paymentBank: bankName.trim() || undefined,
			notes: notes.trim() || undefined,
		}
		submissionLock.current = true
		setIsSubmitting(true)
		let proofUploaded = false
		try {
			setError(null)
			const proof = proofFile ? await uploadPaymentProof.current(proofFile) : null
			proofUploaded = Boolean(proof)
			const voucher = await createVoucher.mutateAsync({
				...payment,
				...(proof
					? {
							proofAttachmentKey: proof.key,
							proofAttachmentFileName: proof.fileName,
							proofAttachmentMimeType: proof.mimeType,
							proofAttachmentSize: proof.size,
						}
					: {}),
			})
			toast.success(
				voucher.status === "draft"
					? `${voucher.voucherNo} is ready for approval.`
					: `${voucher.voucherNo} payment recorded.`
			)
			setIsOpen(false)
			setProofFile(null)
			setProofInputKey(value => value + 1)
			await Promise.all([
				invoicesQuery.refetch(),
				purchaseOrdersQuery.refetch(),
				vouchersQuery.refetch(),
			])
		} catch (e) {
			const message = e instanceof Error ? e.message : "Failed to record purchase payment."
			setError(
				proofUploaded
					? `${message} Your proof upload is retained. Retry with the same payment details to confirm.`
					: message
			)
		} finally {
			submissionLock.current = false
			setIsSubmitting(false)
		}
	}

	function openVoucherPosting(voucher: ApVoucher) {
		setPostingVoucher(voucher)
		setPostingDate("")
		setPostingProofFile(null)
		setPostingError(null)
	}

	async function postVoucherPayment() {
		if (!postingVoucher || submissionLock.current) return
		const proofError = postingProofFile ? validatePaymentProofFile(postingProofFile) : null
		if (proofError) return setPostingError(proofError)
		submissionLock.current = true
		setIsSubmitting(true)
		try {
			setPostingError(null)
			const proof = postingProofFile ? await uploadPaymentProof.current(postingProofFile) : null
			await payVoucher.mutateAsync({
				id: postingVoucher.id,
				paidAt: postingDate || undefined,
				...(proof && {
					proofAttachmentKey: proof.key,
					proofAttachmentFileName: proof.fileName,
					proofAttachmentMimeType: proof.mimeType,
					proofAttachmentSize: proof.size,
				}),
			})
			toast.success(`Posted payment for ${postingVoucher.voucherNo}.`)
			setPostingVoucher(null)
		} catch (error) {
			setPostingError(getApiErrorMessage(error, "Unable to post the approved voucher."))
		} finally {
			submissionLock.current = false
			setIsSubmitting(false)
		}
	}

	async function reversePostedVoucher() {
		if (!reversingVoucher || !reversalReason.trim() || reverseVoucher.isPending) return
		try {
			setPostingError(null)
			await reverseVoucher.mutateAsync({ id: reversingVoucher.id, reason: reversalReason.trim() })
			toast.success(`Reversed ${reversingVoucher.voucherNo}.`)
			setReversingVoucher(null)
		} catch (error) {
			setPostingError(getApiErrorMessage(error, "Unable to reverse the voucher payment."))
		}
	}

	function downloadVoucher(voucher: ApVoucher, advice = false) {
		void downloadAccountingPdf({
			fileName: `${advice ? "ada" : "disbursement"}-${voucher.voucherNo}`,
			title: advice ? "Authority to Debit Account" : "Disbursement Voucher",
			subtitle: voucher.voucherNo,
			columns: ["Field", "Details"],
			rows: [
				["Voucher status", voucher.status],
				["Payee", voucher.supplierName],
				["Purchase document", voucher.sourceNo],
				["Amount", formatCurrency(voucher.amount)],
				["Method", modeOfPaymentLabel(voucher.paymentMethod ?? "")],
				[advice ? "ADA number" : "Payment reference", voucher.paymentReference],
				["Debit account / provider", voucher.paymentBank],
				["Prepared", formatDateTime(voucher.createdAt)],
				["Approved by", voucher.approvedByName],
				["Approved on", formatDateTime(voucher.approvedAt)],
				["Payment date", formatDateTime(voucher.paidAt)],
				["Payment journal", voucher.paymentJournalRef],
				["Purpose / notes", voucher.notes],
				...(advice
					? [
							["Bank acknowledgement", ""],
							["Authorized signatory / date", ""],
						]
					: []),
			],
		}).catch(error => toast.error(getApiErrorMessage(error, "Unable to download the voucher.")))
	}

	function exportInstrumentRegister(asPdf: boolean) {
		const title = instrumentFilter === "ada" ? "ADA Register" : "Check Register"
		const fileName = instrumentFilter === "ada" ? "ada-register" : "check-register"
		const columns = [
			"Payment date",
			"Voucher",
			"Reference",
			"Debit account",
			"Payee",
			"Amount (PHP)",
			"Status",
			"Journal",
		]
		const rows = filteredVouchers.map(voucher => [
			formatDateTime(voucher.paidAt),
			voucher.voucherNo,
			voucher.paymentReference,
			voucher.paymentBank,
			voucher.supplierName,
			Number(voucher.amount),
			voucher.status,
			voucher.paymentJournalRef,
		])
		if (!asPdf) return downloadAccountingCsv(fileName, columns, rows)
		void downloadAccountingPdf({ fileName, title, columns, rows }).catch(error =>
			toast.error(getApiErrorMessage(error, "Unable to download the register."))
		)
	}

	return (
		<PsmsModulePage
			title={
				instrumentFilter === "check"
					? "Check Register"
					: instrumentFilter === "ada"
						? "ADA Register"
						: "Payments"
			}
			description="Prepare disbursement vouchers, post approved payments, and review check and ADA registers."
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
					<Button
						size="sm"
						variant="outline"
						nativeButton={false}
						render={<Link href="/accounting/accounts-payable?tab=vouchers" />}
					>
						Voucher Approvals
					</Button>
					<Button type="button" size="sm" className="gap-1.5" onClick={openPayment}>
						<HugeiconsIcon icon={Add01Icon} className="size-4" />
						Prepare Disbursement Voucher
					</Button>
				</div>
			}
		>
			<div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-4">
				<FinanceSummaryStrip
					variant="cards"
					items={
						isInstrumentRegister
							? [
									{ label: "Total Paid", value: formatCurrency(totalPaid) },
									{ label: "Paid Records", value: paidVouchers.length },
									{ label: "Matching Records", value: filteredVouchers.length },
								]
							: [
									{ label: "Total Paid", value: formatCurrency(totalPaid) },
									{ label: "Outstanding", value: formatCurrency(totalOutstanding) },
									{ label: "Paid Records", value: paidVouchers.length },
									{ label: "Unpaid Purchases", value: payable.length },
								]
					}
				/>
				<div className="w-full min-w-0 max-w-full space-y-4 overflow-hidden">
					<div className="flex flex-wrap items-center gap-2">
						{(["all", "check", "ada"] as const).map(instrument => (
							<Button
								key={instrument}
								size="sm"
								variant={instrument === instrumentFilter ? "default" : "outline"}
								nativeButton={false}
								render={
									<Link
										scroll={false}
										href={
											instrument === "all"
												? "/accounting/payments"
												: `/accounting/payments?instrument=${instrument}`
										}
									/>
								}
							>
								{instrument === "all"
									? "Vouchers"
									: instrument === "check"
										? "Check Register"
										: "ADA Register"}
							</Button>
						))}
						{instrumentFilter !== "all" && !vouchersQuery.isError && (
							<>
								<Button
									size="sm"
									variant="outline"
									disabled={!filteredVouchers.length}
									onClick={() => exportInstrumentRegister(false)}
								>
									Download CSV
								</Button>
								<Button
									size="sm"
									variant="outline"
									disabled={!filteredVouchers.length}
									onClick={() => exportInstrumentRegister(true)}
								>
									Download PDF
								</Button>
							</>
						)}
						{instrumentFilter === "check" && (
							<Button
								size="sm"
								variant="outline"
								nativeButton={false}
								render={<Link href="/accounting/cash-disbursements-journal?instrument=check" />}
							>
								Check Disbursements Journal
							</Button>
						)}
					</div>
					{vouchersQuery.isError && (
						<p className="text-destructive text-sm" role="alert">
							{getApiErrorMessage(vouchersQuery.error, "Unable to load disbursement vouchers.")}
						</p>
					)}
					<SourceDocumentToolbar
						filterGridClassName="sm:grid-cols-[minmax(0,1fr)_180px] xl:grid-cols-[minmax(0,1fr)_180px]"
						id="purchase-payments-search"
						search={search}
						onSearchChange={setSearch}
						placeholder="Payment no., purchase reference, supplier, or reference"
						countLabel={`${filteredVouchers.length} payments`}
						onReset={
							search || statusFilter !== "all"
								? () => {
										setSearch("")
										setStatusFilter("all")
									}
								: undefined
						}
					>
						<div className="space-y-1.5">
							<Label
								htmlFor="purchase-payments-status"
								className="text-muted-foreground text-xs font-medium"
							>
								Status
							</Label>
							<Select value={statusFilter} onValueChange={value => setStatusFilter(value ?? "all")}>
								<SelectTrigger id="purchase-payments-status" className="h-9 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{(instrumentFilter === "all"
										? ["all", "paid", "approved", "draft", "cancelled", "reversed"]
										: ["all", "paid", "reversed"]
									).map(status => (
										<SelectItem key={status} value={status}>
											{status === "all"
												? "All"
												: status.replace(/\b\w/g, char => char.toUpperCase())}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</SourceDocumentToolbar>
					<div className="bg-background shadow-xs min-w-0 overflow-hidden rounded-lg border">
						<RecordTableViewport appearance="source-document" sizing="natural">
							<table className="w-full min-w-[960px] text-sm">
								<thead>
									<tr className="dark:bg-muted/35 border-b bg-gray-50 text-left">
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Payment
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Purchase Document
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Supplier
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Mode
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Amount
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Payment Reference
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Status
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Actions
										</th>
									</tr>
								</thead>
								<tbody>
									{vouchersQuery.isLoading ? (
										<TableSkeletonRows columnCount={8} rowCount={voucherPagination.pageSize} />
									) : (
										voucherPagination.pageItems.map(voucher => (
											<tr
												key={voucher.id}
												className="hover:bg-muted/30 border-b transition-colors last:border-0"
											>
												<td className="px-4 py-3 align-top">
													<div className="font-medium">{voucher.voucherNo}</div>
													<div className="text-muted-foreground text-xs">
														{formatDateTime(voucher.paidAt ?? voucher.createdAt)}
													</div>
													{voucher.paymentJournalRef && (
														<div className="text-muted-foreground text-xs">
															{voucher.paymentJournalRef}
														</div>
													)}
												</td>
												<td className="px-4 py-3 align-top font-medium">
													{voucher.sourceNo ?? voucher.supplierInvoiceNo}
													<div className="text-muted-foreground text-xs font-normal">
														{voucher.sourceType === "purchase_order"
															? "Purchase order"
															: "Purchase invoice"}
													</div>
												</td>
												<td className="px-4 py-3 align-top">{voucher.supplierName ?? "-"}</td>
												<td
													className={cn("px-4 py-3 align-top", isInstrumentRegister && "whitespace-nowrap")}
												>
													{modeOfPaymentLabel(voucher.paymentMethod ?? "-")}
												</td>
												<td
													className={cn(
														"px-4 py-3 align-top font-medium",
														isInstrumentRegister && "whitespace-nowrap"
													)}
												>
													{formatCurrency(voucher.amount)}
												</td>
												<td className="px-4 py-3 align-top">
													{voucher.paymentReference ?? "-"}
													{voucher.paymentBank && (
														<div className="text-muted-foreground text-xs">
															{voucher.paymentBank}
														</div>
													)}
												</td>
												<td className="px-4 py-3 align-top">
													<Badge variant={voucher.status === "paid" ? "default" : "outline"}>
														{voucher.status}
													</Badge>
												</td>
												<td className="px-4 py-3 text-right align-top">
													<DataTableRowActions
														row={voucher}
														customActions={[
															{ label: "Download Voucher", onClick: row => downloadVoucher(row) },
															...(voucher.paymentMethod === "ada" &&
															["approved", "paid"].includes(voucher.status)
																? [
																		{
																			label: "Download ADA",
																			onClick: (row: ApVoucher) => downloadVoucher(row, true),
																		},
																	]
																: []),
															...(voucher.status === "draft"
																? [
																		{
																			label: "Open Voucher Approval",
																			onClick: (row: ApVoucher) =>
																				router.push(
																					`/accounting/accounts-payable?tab=vouchers&search=${encodeURIComponent(row.voucherNo)}`
																				),
																		},
																	]
																: []),
															...(voucher.status === "approved"
																? [{ label: "Post Approved Payment", onClick: openVoucherPosting }]
																: []),
															...(voucher.status === "paid"
																? [
																		{
																			label: "Reverse Payment",
																			onClick: (row: ApVoucher) => {
																				setReversingVoucher(row)
																				setReversalReason("")
																				setPostingError(null)
																			},
																		},
																	]
																: []),
															{
																label:
																	voucher.sourceType === "purchase_order"
																		? "View purchase order"
																		: "View purchase invoice",
																onClick: row => {
																	if (row.purchaseOrderId) setViewOrderId(row.purchaseOrderId)
																	else if (row.supplierInvoiceId)
																		setViewInvoiceId(row.supplierInvoiceId)
																},
															},
														]}
													>
														<OverrideDeleteButton
															kind="payment"
															id={voucher.id}
															reference={voucher.voucherNo}
														/>
													</DataTableRowActions>
												</td>
											</tr>
										))
									)}
									{!vouchersQuery.isLoading && voucherPagination.pageItems.length === 0 && (
										<tr>
											<td colSpan={8} className="text-muted-foreground px-3 py-10 text-center">
												No purchase payment records found.
											</td>
										</tr>
									)}
								</tbody>
							</table>
						</RecordTableViewport>
						<div className="border-t p-3">
							<RecordPagination {...voucherPagination} itemLabel="purchase payments" />
						</div>
					</div>
				</div>
				<Dialog
					open={isOpen}
					onOpenChange={open => {
						if (!submissionLock.current) setIsOpen(open)
					}}
				>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
						<DialogHeader>
							<DialogTitle>Prepare Disbursement Voucher</DialogTitle>
							<DialogDescription>
								Prepare a voucher for an unpaid purchase invoice or purchase order, then open
								Voucher Approvals.
							</DialogDescription>
						</DialogHeader>
						<div className="mt-3 grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(380px,1.1fr)]">
							<div className="bg-background min-w-0 rounded-xl border p-4 shadow-sm">
								<div className="mb-4 border-b pb-3">
									<div className="text-sm font-semibold">Payment details</div>
									<div className="text-muted-foreground mt-1 text-xs">
										Choose an outstanding purchase, then enter how the payment was made.
									</div>
								</div>
								<fieldset
									disabled={isSubmitting}
									className="grid min-w-0 content-start gap-4 md:grid-cols-2"
								>
									<div className="space-y-2 md:col-span-2">
										<Label htmlFor="purchase-payment-invoice">Purchase Document Reference</Label>
										<Select
											value={selectedId}
											disabled={isSubmitting}
											onValueChange={value => {
												const next = value ?? ""
												const invoice = payable.find(item => sourceKey(item) === next)
												if (next !== selectedId) {
													setSupplierAdvanceAccountId("")
													setProofFile(null)
													setProofInputKey(value => value + 1)
													setError(null)
												}
												setSelectedId(next)
												setAmount(invoice?.balanceDue ?? "")
												setAmountTendered(invoice?.balanceDue ?? "")
											}}
										>
											<SelectTrigger id="purchase-payment-invoice" className="h-10 w-full">
												<SelectValue placeholder="Select unpaid invoice or purchase order">
													{selected
														? `${selected.supplierName ?? "Supplier"} · ${selected.documentNo}`
														: "Select unpaid invoice or purchase order"}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{payable.map(invoice => (
													<SelectItem key={sourceKey(invoice)} value={sourceKey(invoice)}>
														{invoice.sourceType === "purchase_order" ? "Order" : "Invoice"}:{" "}
														{invoice.documentNo} - {invoice.supplierName ?? "Supplier"} -{" "}
														{formatCurrency(invoice.balanceDue)} due
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
									{selected ? (
										<div className="border-primary/20 bg-primary/[0.04] rounded-lg border p-3 text-sm md:col-span-2">
											{selected.sourceType === "purchase_order" ? (
												<p className="text-muted-foreground mb-3 text-xs">
													Recorded as a supplier advance until the supplier invoice is received.
													This payment does not claim input tax.
												</p>
											) : null}
											<div className="grid gap-2 md:grid-cols-3">
												<div>
													<div className="text-muted-foreground text-xs">{selectedLabel}</div>
													<div className="font-medium">{selected.documentNo}</div>
												</div>
												<div>
													<div className="text-muted-foreground text-xs">Supplier</div>
													<div>{selected.supplierName ?? "-"}</div>
												</div>
												<div>
													<div className="text-muted-foreground text-xs">Balance Due</div>
													<div className="font-medium">{formatCurrency(selected.balanceDue)}</div>
												</div>
											</div>
										</div>
									) : null}
									{selected?.sourceType === "purchase_order" ? (
										<div className="space-y-2 md:col-span-2">
											<Label htmlFor="purchase-payment-advance-account">
												Supplier advance account
											</Label>
											<Select
												value={supplierAdvanceAccountId || "automatic"}
												disabled={isSubmitting || advanceAccountsLoading}
												onValueChange={value =>
													setSupplierAdvanceAccountId(value === "automatic" ? "" : (value ?? ""))
												}
											>
												<SelectTrigger
													id="purchase-payment-advance-account"
													className="h-10 w-full"
												>
													<SelectValue placeholder="Choose the supplier prepayment account">
														{supplierAdvanceAccountId
															? (advanceAccounts.find(
																	account => account.id === supplierAdvanceAccountId
																)?.label ?? "Selected supplier advance account")
															: "Use configured supplier advance account"}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="automatic">
														Use configured supplier advance account
													</SelectItem>
													{advanceAccounts.map(account => (
														<SelectItem key={account.id} value={account.id}>
															{account.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
											<p className="text-muted-foreground text-xs">
												Choose the asset account used for supplier prepayments. Add one in Chart of
												Accounts if your company has none.
											</p>
											{advanceAccountsLoading ? (
												<p role="status" className="text-muted-foreground text-xs">
													Loading accounts…
												</p>
											) : null}
											{advanceAccountsError ? (
												<p role="alert" className="text-destructive text-xs">
													Account choices could not be loaded. Reopen this payment to retry, or use
													the configured supplier advance account.
												</p>
											) : null}
										</div>
									) : null}
									<div className="text-muted-foreground text-[11px] font-semibold uppercase tracking-[0.12em] md:col-span-2">
										Payment entry
									</div>
									<div className="space-y-2">
										<Label htmlFor="purchase-payment-method">Mode of Payment</Label>
										<Select
											value={paymentMethod}
											disabled={isSubmitting}
											onValueChange={value => setPaymentMethod(value ?? "bank_transfer")}
										>
											<SelectTrigger id="purchase-payment-method" className="h-10 w-full">
												<SelectValue>{modeOfPaymentLabel(paymentMethod)}</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{disbursementMethods.map(method => (
													<SelectItem key={method} value={method}>
														{modeOfPaymentLabel(method)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
									<div className="space-y-2">
										<Label htmlFor="purchase-payment-tendered">Amount Tendered</Label>
										<Input
											id="purchase-payment-tendered"
											className="h-10 font-mono tabular-nums"
											value={amountTendered}
											onChange={event => {
												setAmountTendered(event.target.value)
												setAmount(event.target.value)
											}}
											placeholder="Amount Tendered"
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="purchase-payment-applied">Amount Applied</Label>
										<Input
											id="purchase-payment-applied"
											className="h-10 font-mono tabular-nums"
											value={amount}
											onChange={event => setAmount(event.target.value)}
											placeholder="Amount Applied"
										/>
									</div>
									<div className="bg-muted/20 rounded-lg border p-3 text-sm md:col-span-2">
										<div className="grid gap-3 sm:grid-cols-3">
											<div>
												<div className="text-muted-foreground text-xs">Document balance</div>
												<div className="font-medium tabular-nums">
													{formatCurrency(selected?.balanceDue)}
												</div>
											</div>
											<div>
												<div className="text-muted-foreground text-xs">Change</div>
												<div className="font-medium tabular-nums">
													{formatCurrency(
														Math.max(parseNumeric(amountTendered) - parseNumeric(amount), 0)
													)}
												</div>
											</div>
											<div>
												<div className="text-muted-foreground text-xs">Remaining balance</div>
												<div className="font-medium tabular-nums">
													{formatCurrency(
														Math.max(parseNumeric(selected?.balanceDue) - parseNumeric(amount), 0)
													)}
												</div>
											</div>
										</div>
									</div>
									<div className="text-muted-foreground mt-1 border-t pt-4 text-[11px] font-semibold uppercase tracking-[0.12em] md:col-span-2">
										Reference details
									</div>
									<div className="space-y-2">
										<Label htmlFor="purchase-payment-reference">
											{selected?.historicalRecord
												? "Original payment reference (required)"
												: paymentMethod === "check"
													? "Check Number"
													: paymentMethod === "ada"
														? "ADA Number"
														: "Reference Number"}
										</Label>
										<Input
											id="purchase-payment-reference"
											className="h-10"
											value={reference}
											onChange={event => setReference(event.target.value)}
											placeholder="Payment reference number"
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="purchase-payment-bank">
											{paymentMethod === "ada"
												? "Debit Bank Account Label (required)"
												: "Bank / Provider"}
										</Label>
										<Input
											id="purchase-payment-bank"
											className="h-10"
											value={bankName}
											onChange={event => setBankName(event.target.value)}
											maxLength={160}
											placeholder={
												paymentMethod === "ada"
													? "Bank name and masked account number"
													: "Bank / Provider"
											}
										/>
									</div>
									<div className="space-y-2 md:col-span-2">
										<Label htmlFor="purchase-payment-notes">Notes</Label>
										<Input
											id="purchase-payment-notes"
											className="h-10"
											value={notes}
											onChange={event => setNotes(event.target.value)}
											placeholder="Notes"
										/>
									</div>
									<div className="bg-muted/20 space-y-3 rounded-lg border p-4 md:col-span-2">
										<div>
											<Label htmlFor="purchase-payment-proof">Proof of payment (optional)</Label>
											<p
												id="purchase-payment-proof-help"
												className="text-muted-foreground mt-1 text-xs leading-relaxed"
											>
												Attach a transfer receipt, deposit slip, or other payment proof. PDF, JPG,
												PNG, WebP or TIFF, up to 5 MB. It will appear in the Cash Disbursements
												record.
											</p>
										</div>
										<Input
											key={proofInputKey}
											id="purchase-payment-proof"
											type="file"
											accept="application/pdf,image/png,image/jpeg,image/webp,image/tiff,.pdf,.png,.jpg,.jpeg,.webp,.tif,.tiff"
											aria-describedby="purchase-payment-proof-help"
											onChange={event => {
												const file = event.target.files?.[0]
												if (!file) return
												const invalid = validatePaymentProofFile(file)
												if (invalid) {
													setError(invalid)
													setProofFile(file)
													return
												}
												setError(null)
												setProofFile(file)
											}}
										/>
										{proofFile ? (
											<div className="flex items-center justify-between gap-3 text-xs">
												<span className="min-w-0 break-all">
													{proofFile.name} · {Math.ceil(proofFile.size / 1024)} KB
												</span>
												<Button
													type="button"
													variant="ghost"
													size="sm"
													onClick={() => {
														setProofFile(null)
														setError(null)
														setProofInputKey(value => value + 1)
													}}
												>
													Remove
												</Button>
											</div>
										) : null}
									</div>
									{error && (
										<div
											role="alert"
											className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 md:col-span-2 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
										>
											{error}
										</div>
									)}
								</fieldset>
							</div>
							<div className="min-h-[520px] rounded-lg border bg-sky-50/60 p-3 dark:bg-sky-950/60">
								<div className="mb-3 flex items-center justify-between gap-3">
									<div>
										<div className="text-sm font-semibold">{selectedLabel} document</div>
										<div className="text-muted-foreground text-xs">
											{selected?.attachmentFileName ?? "No document attached"}
										</div>
									</div>
									{selected?.attachmentMimeType ? (
										<Badge variant="outline">
											{selected.attachmentMimeType === "application/pdf" ? "PDF" : "Image"}
										</Badge>
									) : null}
								</div>
								<div className="bg-background h-full max-h-[620px] overflow-auto rounded-md p-5">
									<div className="mx-auto max-w-xl space-y-6 text-sm">
										<div className="border-b pb-4">
											<div className="text-muted-foreground text-xs uppercase tracking-wide">
												{selectedLabel}
											</div>
											<div className="mt-1 text-xl font-semibold">
												{selected?.documentNo ?? "Select a purchase"}
											</div>
										</div>
										{selected ? (
											<>
												<div className="grid gap-4 sm:grid-cols-2">
													<div>
														<div className="text-muted-foreground text-xs">Supplier</div>
														<div className="font-medium">{selected.supplierName ?? "-"}</div>
													</div>
													<div>
														<div className="text-muted-foreground text-xs">Document date</div>
														<div>
															{new Date(selected.documentDate).toLocaleDateString("en-PH", {
																timeZone: "Asia/Manila",
															})}
														</div>
													</div>
												</div>
												<div className="rounded-lg border p-4">
													<div className="flex justify-between gap-4">
														<span>Document total</span>
														<span className="font-medium">
															{formatCurrency(selected.totalAmount)}
														</span>
													</div>
													<div className="mt-3 flex justify-between gap-4">
														<span>Balance due</span>
														<span className="text-lg font-semibold">
															{formatCurrency(selected.balanceDue)}
														</span>
													</div>
												</div>
												<PurchaseInvoiceAttachment
													invoice={{ ...selected, invoiceNo: selected.documentNo }}
													documentLabel={selectedLabel}
													preview={attachmentPreview}
													onRefresh={() => setAttachmentAttempt(value => value + 1)}
												/>
											</>
										) : (
											<p className="text-muted-foreground">
												Select a purchase invoice or order to preview its payment details.
											</p>
										)}
									</div>
								</div>
							</div>
						</div>
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								onClick={() => setIsOpen(false)}
								disabled={isSubmitting}
							>
								Cancel
							</Button>
							<Button
								type="button"
								onClick={() => void submit()}
								disabled={isSubmitting || createVoucher.isPending || !selected}
							>
								{isSubmitting ? "Saving…" : "Save for Approval"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog
					open={postingVoucher !== null}
					onOpenChange={open => !open && !isSubmitting && setPostingVoucher(null)}
				>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>Post approved payment</DialogTitle>
							<DialogDescription>
								{postingVoucher?.voucherNo} · {postingVoucher?.supplierName} ·{" "}
								{formatCurrency(postingVoucher?.amount ?? "0")}
							</DialogDescription>
						</DialogHeader>
						<div className="space-y-2">
							<Label htmlFor="voucher-posting-date">Actual payment date</Label>
							<Input
								id="voucher-posting-date"
								type="date"
								value={postingDate}
								onChange={event => setPostingDate(event.target.value)}
								disabled={isSubmitting}
							/>
							<p className="text-muted-foreground text-xs">
								Required for historical settlements. Leave blank for a payment made now.
							</p>
						</div>
						{!postingVoucher?.proofAttachmentKey && (
							<div className="space-y-2">
								<Label htmlFor="voucher-posting-proof">Proof of payment (optional)</Label>
								<Input
									id="voucher-posting-proof"
									type="file"
									accept=".pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff"
									disabled={isSubmitting}
									onChange={event => setPostingProofFile(event.target.files?.[0] ?? null)}
								/>
							</div>
						)}
						{postingError && (
							<p className="text-destructive text-sm" role="alert">
								{postingError}
							</p>
						)}
						<DialogFooter>
							<Button
								variant="outline"
								disabled={isSubmitting}
								onClick={() => setPostingVoucher(null)}
							>
								Cancel
							</Button>
							<Button disabled={isSubmitting} onClick={() => void postVoucherPayment()}>
								{isSubmitting ? "Posting…" : "Post Payment"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog
					open={reversingVoucher !== null}
					onOpenChange={open => !open && !reverseVoucher.isPending && setReversingVoucher(null)}
				>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>Reverse voucher payment</DialogTitle>
							<DialogDescription>
								Record a reversal for {reversingVoucher?.voucherNo}.
							</DialogDescription>
						</DialogHeader>
						<div className="space-y-2">
							<Label htmlFor="voucher-reversal-reason">Reason</Label>
							<Input
								id="voucher-reversal-reason"
								value={reversalReason}
								onChange={event => setReversalReason(event.target.value)}
								disabled={reverseVoucher.isPending}
							/>
						</div>
						{postingError && (
							<p className="text-destructive text-sm" role="alert">
								{postingError}
							</p>
						)}
						<DialogFooter>
							<Button
								variant="outline"
								disabled={reverseVoucher.isPending}
								onClick={() => setReversingVoucher(null)}
							>
								Cancel
							</Button>
							<Button
								variant="destructive"
								disabled={!reversalReason.trim() || reverseVoucher.isPending}
								onClick={() => void reversePostedVoucher()}
							>
								{reverseVoucher.isPending ? "Reversing…" : "Reverse Payment"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={viewOrderId !== null} onOpenChange={open => !open && setViewOrderId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
						<DialogHeader>
							<DialogTitle>Purchase Order{viewOrder ? ` ${viewOrder.poNo}` : ""}</DialogTitle>
							<DialogDescription>View the purchase order linked to this payment.</DialogDescription>
						</DialogHeader>
						{viewOrderLoading ? (
							<p role="status" className="text-muted-foreground py-6 text-sm">
								Loading purchase order…
							</p>
						) : viewOrder ? (
							<div className="grid gap-5 lg:grid-cols-2">
								<div className="space-y-4">
									<dl className="grid gap-3 text-sm sm:grid-cols-2">
										{[
											["Supplier", viewOrder.supplierName || "Not recorded"],
											["PO reference", viewOrder.referenceNo || "Not recorded"],
											["Order date", formatDateTime(viewOrder.poDate)],
											["Due date", formatDateTime(viewOrder.dueDate)],
											["Order total", formatCurrency(viewOrder.totalAmount)],
											["Amount paid", formatCurrency(viewOrder.amountPaid)],
											["Balance due", formatCurrency(viewOrder.balanceDue)],
											[
												"Payment status",
												viewOrder.paymentStatus === "paid" ? "Paid" : "For payment",
											],
										].map(([label, value]) => (
											<div key={label} className="bg-muted/20 rounded-lg border p-3">
												<dt className="text-muted-foreground text-xs">{label}</dt>
												<dd className="mt-1 break-words font-medium">{value}</dd>
											</div>
										))}
									</dl>
									<div className="overflow-x-auto rounded-lg border">
										<table className="w-full text-left text-sm">
											<thead className="bg-muted/20">
												<tr>
													<th className="p-2">Description</th>
													<th className="p-2 text-right">Quantity</th>
													<th className="p-2 text-right">Unit cost</th>
													<th className="p-2 text-right">Total</th>
												</tr>
											</thead>
											<tbody>
												{viewOrder.lines.map(line => (
													<tr key={line.id} className="border-t">
														<td className="p-2">{line.description}</td>
														<td className="p-2 text-right">{line.quantity}</td>
														<td className="p-2 text-right">{formatCurrency(line.unitCost)}</td>
														<td className="p-2 text-right">{formatCurrency(line.lineTotal)}</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
									{viewOrder.notes ? (
										<p className="text-muted-foreground text-sm">{viewOrder.notes}</p>
									) : null}
								</div>
								<PurchaseInvoiceAttachment
									invoice={{ ...viewOrder, invoiceNo: viewOrder.poNo }}
									documentLabel="Purchase order"
									preview={attachmentPreview}
									onRefresh={() => setAttachmentAttempt(value => value + 1)}
								/>
							</div>
						) : (
							<div role="alert" className="space-y-3 rounded-lg border p-4 text-sm">
								<p>Unable to load this purchase order.</p>
								<Button
									type="button"
									variant="outline"
									onClick={() => void viewOrderQuery.refetch()}
								>
									Retry purchase order
								</Button>
							</div>
						)}
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setViewOrderId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog
					open={viewInvoiceId !== null}
					onOpenChange={open => !open && setViewInvoiceId(null)}
				>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
						<DialogHeader>
							<DialogTitle>
								Purchase Invoice{viewInvoice ? ` ${viewInvoice.invoiceNo}` : ""}
							</DialogTitle>
							<DialogDescription>
								View the purchase invoice linked to this payment.
							</DialogDescription>
						</DialogHeader>
						{viewInvoiceLoading ? (
							<div role="status" aria-label="Loading purchase invoice" className="space-y-3 py-4">
								<Skeleton className="h-5 w-1/2" />
								<Skeleton className="h-32 w-full" />
								<p className="text-muted-foreground text-sm">Loading purchase invoice…</p>
							</div>
						) : viewInvoice ? (
							<div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
								<div className="space-y-4">
									<dl className="grid gap-3 text-sm sm:grid-cols-2">
										{[
											["Supplier", viewInvoice.supplierName || "Not recorded"],
											["Supplier TIN", viewInvoice.supplierTin || "Not recorded"],
											["Invoice date", formatDateTime(viewInvoice.invoiceDate)],
											["Due date", formatDateTime(viewInvoice.dueDate)],
											[
												"Payment status",
												viewInvoice.paymentStatus === "paid" ? "Paid" : "For payment",
											],
											["Posting status", viewInvoice.postingStatus],
											["Invoice total", formatCurrency(viewInvoice.totalAmount)],
											["Amount paid", formatCurrency(viewInvoice.amountPaid)],
											["Balance due", formatCurrency(viewInvoice.balanceDue)],
										].map(([label, value]) => (
											<div key={label} className="bg-muted/20 rounded-lg border p-3">
												<dt className="text-muted-foreground text-xs">{label}</dt>
												<dd className="mt-1 break-words font-medium">{value}</dd>
											</div>
										))}
									</dl>
									<div className="overflow-x-auto rounded-lg border">
										<table className="w-full text-left text-sm">
											<thead className="bg-muted/20">
												<tr>
													<th className="p-2">Description</th>
													<th className="p-2 text-right">Quantity</th>
													<th className="p-2 text-right">Unit cost</th>
													<th className="p-2 text-right">Total</th>
												</tr>
											</thead>
											<tbody>
												{viewInvoice.lines.map(line => (
													<tr key={line.id} className="border-t">
														<td className="p-2">{line.description}</td>
														<td className="p-2 text-right">{line.quantity}</td>
														<td className="p-2 text-right">{formatCurrency(line.unitCost)}</td>
														<td className="p-2 text-right">{formatCurrency(line.lineTotal)}</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
									{viewInvoice.notes ? (
										<p className="text-muted-foreground text-sm">{viewInvoice.notes}</p>
									) : null}
								</div>
								<div className="min-w-0 space-y-3">
									<div className="text-sm font-semibold">
										{viewInvoice.attachmentFileName || "Attached purchase invoice"}
									</div>
									<PurchaseInvoiceAttachment
										invoice={viewInvoice}
										preview={attachmentPreview}
										onRefresh={() => setAttachmentAttempt(value => value + 1)}
									/>
								</div>
							</div>
						) : (
							<div role="alert" className="space-y-3 rounded-lg border p-4 text-sm">
								<p>Unable to load this purchase invoice. Retry to check the linked record.</p>
								<Button
									type="button"
									variant="outline"
									onClick={() => void viewInvoiceQuery.refetch()}
								>
									Retry purchase invoice
								</Button>
							</div>
						)}
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setViewInvoiceId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</div>
		</PsmsModulePage>
	)
}

export function ReceiptsPage() {
	const { data: session, isPending } = authClient.useSession()
	const sessionCompanyId =
		session?.user && "companyId" in session.user ? String(session.user.companyId ?? "") : ""
	const router = useRouter()
	const searchParams = useSearchParams()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const sourceSearch = searchParams.get("search") ?? ""
	const linkedPaymentId = Number(searchParams.get("paymentId"))
	const initialPaymentId =
		Number.isSafeInteger(linkedPaymentId) && linkedPaymentId > 0 ? linkedPaymentId : null
	const [search, setSearch] = useState(sourceSearch)
	useEffect(() => setSearch(sourceSearch), [sourceSearch])
	const [statusFilter, setStatusFilter] = useState<(typeof statusTabs)[number]>("all")
	const [typeFilter, setTypeFilter] = useState<
		"all" | "official_receipt" | "collection_receipt" | "acknowledgement_receipt"
	>("all")
	const [unappliedOpen, setUnappliedOpen] = useState(false)
	const [selectedId, setSelectedId] = useState<number | null>(initialPaymentId)
	useEffect(() => setSelectedId(initialPaymentId), [initialPaymentId])
	const [invoiceFileId, setInvoiceFileId] = useState<number | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isOcrOpen, setIsOcrOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [formState, setFormState] = useState<FormState>(EMPTY_FORM)
	const receiptRequestReference = useRef("")
	const [customerData, setCustomerData] = useState<{
		companyId: string
		records: CustomerOption[]
	}>({ companyId: "", records: [] })
	const [realtimeRevision, setRealtimeRevision] = useState(0)
	useRealtimeRefresh(() => setRealtimeRevision(value => value + 1), { enabled: !isPending })

	const listInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			status: statusFilter === "all" ? undefined : statusFilter,
			receiptType: typeFilter === "all" ? undefined : typeFilter,
		}),
		[search, statusFilter, typeFilter]
	)

	const paymentsQuery = usePaymentsQuery(listInput)
	const salesInvoicesQuery = useSalesInvoicesQuery(undefined, !isPending)
	const companyInvoices = (salesInvoicesQuery.data ?? []).filter(
		invoice => !sessionCompanyId || invoice.companyId === sessionCompanyId
	)
	const detailQuery = usePaymentQuery(selectedId, !isPending && typeof selectedId === "number")
	const matchingPayment =
		(detailQuery.data?.id === selectedId ? detailQuery.data : null) ??
		paymentsQuery.data?.find(payment => payment.id === selectedId) ??
		null
	const detailPreviewInvoiceId = matchingPayment?.salesInvoiceId ?? null
	const previewInvoiceId = isCreateOpen
		? formState.salesInvoiceId
			? Number(formState.salesInvoiceId)
			: null
		: detailPreviewInvoiceId
	const detailInvoiceQuery = useSalesInvoiceQuery(
		previewInvoiceId,
		typeof previewInvoiceId === "number" && previewInvoiceId > 0
	)
	const matchingDetailInvoice =
		detailInvoiceQuery.data?.id === previewInvoiceId &&
		(!sessionCompanyId || detailInvoiceQuery.data.companyId === sessionCompanyId)
			? detailInvoiceQuery.data
			: null
	const sourceInvoice =
		matchingDetailInvoice ??
		companyInvoices.find(invoice => invoice.id === previewInvoiceId) ??
		null
	const historicalInvoice = sourceInvoice?.recordOrigin === "historical" ? sourceInvoice : null
	const templateCompanyId =
		matchingDetailInvoice?.companyId ??
		companyInvoices.find(invoice => invoice.id === previewInvoiceId)?.companyId ??
		sessionCompanyId
	const templateQuery = useReceiptTemplateQuery(templateCompanyId, !isPending, "payment_receipt")
	const customers = customerData.companyId === sessionCompanyId ? customerData.records : []
	const matchingTemplate =
		templateQuery.data?.companyId === templateCompanyId ? templateQuery.data : null
	const receiptTemplate: ReceiptTemplateSettings = matchingTemplate
		? {
				...matchingTemplate,
				sellerVatRegistrationType: matchingTemplate.sellerVatRegistrationType ?? "unconfigured",
			}
		: {
				...DEFAULT_RECEIPT_TEMPLATE,
				brandName: "",
				brandSubtitle: "",
				logoUrl: "",
				logoAlt: "",
				sellerRegisteredName: "",
				sellerTin: "",
				sellerAddress: "",
				sellerVatRegistrationType: "unconfigured",
				templateType: "payment_receipt",
			}
	const paymentTemplate: ReceiptTemplateSettings = {
		...receiptTemplate,
		templateType: "payment_receipt",
		logoUrl: receiptTemplate.logoUrl || "",
	}
	const createMutation = useCreatePaymentMutation()
	const sendReceipt = useMutation(orpc.einvoiceFunctional.sendReceipt.mutationOptions())
	const [receiptSendMessage, setReceiptSendMessage] = useState<string | null>(null)
	const acknowledgeMutation = useCreateAcknowledgementMutation()
	const [unappliedForm, setUnappliedForm] = useState({
		receivedDate: "",
		payerName: "",
		payerTin: "",
		payerAddress: "",
		description: "",
		tenderType: "cash",
		amount: "",
		referenceNo: "",
		bankName: "",
		creditAccountId: "",
	})
	const [creditAccounts, setCreditAccounts] = useState<{ id: string; label: string }[]>([])
	const [creditAccountsLoading, setCreditAccountsLoading] = useState(false)
	const [creditAccountsError, setCreditAccountsError] = useState(false)
	const [unappliedError, setUnappliedError] = useState<string | null>(null)
	const reverseMutation = useReversePaymentMutation()
	const updateReconciliationMutation = useUpdateReconciliationMutation()

	useEffect(() => {
		if (searchParams.get("ocr") === "1") setIsOcrOpen(true)
		else if (searchParams.get("create") === "1") setIsCreateOpen(true)
		else return
		router.replace("/accounting/receipts", { scroll: false })
	}, [router, searchParams])

	useEffect(() => {
		if (isPending) return
		let cancelled = false
		fetch("/api/v1/customers", { cache: "no-store" })
			.then(response => (response.ok ? response.json() : null))
			.then((data: { records?: Record<string, unknown>[] } | null) => {
				if (cancelled) return
				const records = data?.records ?? []
				setCustomerData({
					companyId: sessionCompanyId,
					records: records
						.map(row => ({
							id: String(row.id ?? ""),
							name: String(row.name ?? ""),
							tin: String(row.tin ?? ""),
							address: String(row.address ?? ""),
						}))
						.filter(customer => customer.id && customer.name),
				})
			})
			.catch(() => {
				if (!cancelled) setCustomerData({ companyId: sessionCompanyId, records: [] })
			})
		return () => {
			cancelled = true
		}
	}, [isPending, realtimeRevision, sessionCompanyId])

	useEffect(() => {
		if (!unappliedOpen) return
		const controller = new AbortController()
		setCreditAccountsLoading(true)
		setCreditAccountsError(false)
		void fetch("/api/setup/module-records?module=chart-of-accounts", {
			credentials: "include",
			cache: "no-store",
			signal: controller.signal,
		})
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load accounts.")
				const payload = (await response.json()) as {
					records?: {
						id: string
						accountCode: string
						accountName: string
						accountType: string
						status: string
						isPostingAccount: string
					}[]
				}
				if (controller.signal.aborted) return
				setCreditAccounts(
					(payload.records ?? [])
						.filter(
							account =>
								account.status === "Active" &&
								account.isPostingAccount === "Yes" &&
								["liability", "equity"].includes(account.accountType.toLowerCase())
						)
						.map(account => ({
							id: String(account.id),
							label: `${account.accountCode} · ${account.accountName}`,
						}))
				)
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setCreditAccounts([])
					setCreditAccountsError(true)
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) setCreditAccountsLoading(false)
			})
		return () => controller.abort()
	}, [unappliedOpen])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	const payments = paymentsQuery.data ?? []
	const paymentPagination = useRecordPagination(payments, `${search}|${statusFilter}|${typeFilter}`)

	if (isPending) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description="Record cash, card, bank transfer, and check payments; update outstanding balances when applicable."
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description="Record cash, card, bank transfer, and check payments; update outstanding balances when applicable."
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const detail = matchingPayment
	const postedCount = payments.filter(payment => payment.status === "posted").length
	const refundCount = payments.filter(payment => payment.status === "refund").length
	const totalApplied = payments.reduce(
		(sum, payment) => sum + parseNumeric(payment.amountApplied),
		0
	)
	const totalChange = payments.reduce((sum, payment) => sum + parseNumeric(payment.changeAmount), 0)
	const payableInvoices = companyInvoices.filter(invoice => {
		const closedStatus = ["draft", "voided", "cancelled", "refunded"].includes(invoice.status)
		const unconfirmedHistory =
			invoice.recordOrigin === "historical" &&
			(!invoice.historicalFactsConfirmed ||
				!invoice.historicalReceivableConfirmed ||
				invoice.evidenceType !== "original_invoice" ||
				!invoice.originalInvoiceNo?.trim())
		return (
			!closedStatus &&
			!unconfirmedHistory &&
			invoice.paymentStatus !== "paid" &&
			parseNumeric(invoice.balanceDue) > 0
		)
	})
	const invoiceReferenceOptions = payableInvoices
	const selectedInvoice =
		payableInvoices.find(invoice => String(invoice.id) === formState.salesInvoiceId) ?? null
	const selectedBalanceDue = parseNumeric(selectedInvoice?.balanceDue)
	const amountTenderedValue = parseNumeric(formState.amountTendered)
	const amountAppliedValue = parseNumeric(formState.amountApplied)
	const invoiceWithholding = invoiceWithholdingAmount(selectedInvoice)
	const withholdingError = withholdingInputError(formState.withholdingApplied, invoiceWithholding)
	const withholdingValue =
		formState.withholdingApplied.trim() === "" || withholdingError
			? 0
			: parseNumeric(formState.withholdingApplied)
	const calculatedChange = Math.max(amountTenderedValue - amountAppliedValue, 0)
	const calculatedRemainingBalance = Math.max(
		selectedBalanceDue - amountAppliedValue - withholdingValue,
		0
	)
	const historicalReceipt =
		selectedInvoice?.recordOrigin === "historical" ||
		(validReceiptDate(formState.receivedDate) && formState.receivedDate < receiptToday())
	const paymentMethodNeedsProvider = formState.tenderType !== "cash"
	const paymentMethodNeedsReference = paymentMethodNeedsProvider || historicalReceipt
	const invoiceById = new Map(companyInvoices.map(invoice => [invoice.id, invoice]))
	const draftCustomer = receiptCustomer(selectedInvoice, customers)
	const draftReceipt = selectedInvoice
		? collectionReceiptPreview({
				companyId: selectedInvoice.companyId || sessionCompanyId,
				template: paymentTemplate,
				documentNo: "Pending",
				kind: "payment",
				receivedAt: formState.receivedDate,
				customerName: draftCustomer.name,
				customerTin: draftCustomer.tin,
				customerAddress: draftCustomer.address,
				method: formState.tenderType,
				reference: formState.referenceNo,
				amountApplied: amountAppliedValue,
				amountTendered: amountTenderedValue,
				change: calculatedChange,
				balanceBefore: selectedBalanceDue,
				balanceAfter: calculatedRemainingBalance,
				invoiceNumbers: invoiceReferenceNumbers(selectedInvoice, null),
				isDraft: true,
				documentLabel: receiptTypeTitle(formState.receiptType),
			})
		: null
	const savedCustomer = receiptCustomer(sourceInvoice, customers, detail?.customerName)
	const savedReceipt = detail
		? collectionReceiptPreview({
				companyId: sourceInvoice?.companyId || sessionCompanyId,
				template: paymentTemplate,
				documentNo: detail.paymentCode || `PAY-${detail.id}`,
				kind: detail.status === "refund" ? "refund" : "payment",
				receivedAt: detail.receivedAt || detail.createdAt,
				customerName: savedCustomer.name,
				customerTin: savedCustomer.tin,
				customerAddress: savedCustomer.address,
				method: detail.tenderType,
				reference: detail.referenceNo ?? "",
				amountApplied: parseNumeric(detail.amountApplied),
				amountTendered: parseNumeric(detail.amountTendered),
				change: parseNumeric(detail.changeAmount),
				balanceBefore: parseNumeric(detail.balanceDueAfter) + parseNumeric(detail.amountApplied),
				balanceAfter: parseNumeric(detail.balanceDueAfter),
				invoiceNumbers: invoiceReferenceNumbers(sourceInvoice, detail),
				isDraft: false,
				documentLabel: receiptTypeTitle(
					detail.salesInvoiceId
						? resolveStoredReceiptType(detail.receiptType, paymentTemplate.documentTitle)
						: "acknowledgement_receipt"
				),
			})
		: null

	function openCreateDialog() {
		receiptRequestReference.current = `REC-${crypto.randomUUID()}`
		const firstInvoice = payableInvoices[0]
		const tenderType = EMPTY_FORM.tenderType
		setFormError(null)
		setFormState({
			...EMPTY_FORM,
			receivedDate: firstInvoice?.recordOrigin === "historical" ? "" : receiptToday(),
			salesInvoiceId: firstInvoice ? String(firstInvoice.id) : "",
			receiptType: defaultInvoiceReceiptType(
				firstInvoice?.salesType,
				paymentTemplate.documentTitle
			),
			receiptTypeTouched: false,
			amountTendered: suggestedCollectionCash(firstInvoice),
			amountApplied: suggestedCollectionCash(firstInvoice),
			withholdingApplied: suggestedWithholding(firstInvoice),
			referenceNo:
				firstInvoice && firstInvoice.recordOrigin !== "historical"
					? paymentReferenceFor(firstInvoice, tenderType)
					: "",
			bankName: firstInvoice?.recordOrigin === "historical" ? "" : bankNameForTender(tenderType),
		})
		setIsCreateOpen(true)
	}

	function applyOcrResult(result: SourceDocumentOcrResult) {
		const value = (key: string) => result.fields[key]?.value?.trim() ?? ""
		const amount = (value("amount") || value("total_amount")).replace(/[^\d.-]/g, "")
		const receiptNo = value("receipt_number")
		const sourceDate = value("document_date")
		const receivedDate = validReceiptDate(sourceDate) ? sourceDate : ""
		const invoiceMatch = (salesInvoicesQuery.data ?? []).find(invoice => {
			const candidate = invoice as SalesInvoice & { invoiceNo?: string; primaryDocumentNo?: string }
			return [candidate.invoiceNo, candidate.primaryDocumentNo].some(
				item => item && item === receiptNo
			)
		})
		setFormError(
			sourceDate && !receivedDate
				? "The scanned receipt date is invalid. Enter the actual date received."
				: null
		)
		setFormState(prev => ({
			...prev,
			receivedDate,
			receivedDateEntered: Boolean(receivedDate),
			salesInvoiceId: invoiceMatch ? String(invoiceMatch.id) : prev.salesInvoiceId,
			amountTendered: amount || prev.amountTendered,
			amountApplied: amount || prev.amountApplied,
			referenceNo: value("reference_number") || receiptNo || prev.referenceNo,
			referenceEntered: Boolean(value("reference_number") || receiptNo),
			notes: [
				value("customer_name") ? `OCR customer: ${value("customer_name")}` : "",
				value("customer_tin") ? `TIN: ${value("customer_tin")}` : "",
				value("document_date") ? `OCR date: ${value("document_date")}` : "",
			]
				.filter(Boolean)
				.join(" | "),
		}))
		setIsCreateOpen(true)
	}

	function selectInvoice(invoiceId: string | null) {
		if (!invoiceId) return
		const invoice = payableInvoices.find(row => String(row.id) === invoiceId)
		setFormState(prev => ({
			...prev,
			salesInvoiceId: invoiceId,
			...(prev.receiptTypeTouched
				? {}
				: {
						receiptType: defaultInvoiceReceiptType(
							invoice?.salesType,
							paymentTemplate.documentTitle
						),
					}),
			receivedDate: prev.receivedDateEntered
				? prev.receivedDate
				: invoice?.recordOrigin === "historical"
					? ""
					: receiptToday(),
			amountTendered: suggestedCollectionCash(invoice) || prev.amountTendered,
			amountApplied: suggestedCollectionCash(invoice) || prev.amountApplied,
			withholdingApplied: suggestedWithholding(invoice),
			referenceNo:
				invoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()
					? prev.referenceEntered
						? prev.referenceNo
						: ""
					: invoice
						? paymentReferenceFor(invoice, prev.tenderType)
						: prev.referenceNo,
			referenceEntered:
				(invoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()) &&
				prev.referenceEntered,
			bankName:
				invoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()
					? prev.bankEntered
						? prev.bankName
						: ""
					: bankNameForTender(prev.tenderType),
			bankEntered:
				(invoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()) &&
				prev.bankEntered,
		}))
	}

	function selectTenderType(value: string | null) {
		if (!value) return
		const tenderType = value as FormState["tenderType"]
		setFormState(prev => ({
			...prev,
			tenderType,
			referenceNo:
				selectedInvoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()
					? prev.referenceEntered
						? prev.referenceNo
						: ""
					: selectedInvoice
						? paymentReferenceFor(selectedInvoice, tenderType)
						: prev.referenceNo,
			referenceEntered:
				(selectedInvoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()) &&
				prev.referenceEntered,
			bankName:
				selectedInvoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()
					? prev.bankEntered
						? prev.bankName
						: ""
					: bankNameForTender(tenderType),
			bankEntered:
				(selectedInvoice?.recordOrigin === "historical" || prev.receivedDate < receiptToday()) &&
				prev.bankEntered,
		}))
	}

	function selectReceivedDate(receivedDate: string) {
		setFormState(prev => ({
			...prev,
			receivedDate,
			receivedDateEntered: Boolean(receivedDate),
			...(receivedDate < receiptToday() && !prev.referenceEntered ? { referenceNo: "" } : {}),
			...(receivedDate < receiptToday() && !prev.bankEntered ? { bankName: "" } : {}),
		}))
	}

	async function handleCreate() {
		setFormError(null)
		if (!validReceiptDate(formState.receivedDate)) {
			setFormError("Enter the actual date the payment was received.")
			return
		}
		if (formState.receivedDate > receiptToday()) {
			setFormError("Date received cannot be in the future.")
			return
		}
		if (historicalReceipt && !formState.receivedDateEntered) {
			setFormError("Enter the actual date this historical payment was received.")
			return
		}
		if (historicalReceipt && (!formState.referenceEntered || !formState.referenceNo.trim())) {
			setFormError("Enter the original receipt or source reference for this historical collection.")
			return
		}
		if (!formState.salesInvoiceId.trim()) {
			setFormError("Select an issued sales invoice with an outstanding balance.")
			return
		}
		if (
			selectedInvoice?.transactionDate &&
			formState.receivedDate < selectedInvoice.transactionDate
		) {
			setFormError("Date received cannot precede the linked invoice date.")
			return
		}
		if (!formState.tenderType) {
			setFormError("Mode of payment is required.")
			return
		}
		if (withholdingError) {
			setFormError(withholdingError)
			return
		}
		if (parseNumeric(formState.amountTendered) <= 0 && withholdingValue <= 0) {
			setFormError("Amount tendered must be greater than zero.")
			return
		}
		if (parseNumeric(formState.amountApplied) <= 0 && withholdingValue <= 0) {
			setFormError("Amount applied must be greater than zero.")
			return
		}
		if (parseNumeric(formState.amountApplied) + withholdingValue > selectedBalanceDue + 0.005) {
			setFormError("Cash plus withholding cannot exceed the invoice balance due.")
			return
		}
		if (parseNumeric(formState.amountApplied) > parseNumeric(formState.amountTendered) + 0.005) {
			setFormError("Amount applied cannot exceed the amount tendered.")
			return
		}
		if (paymentMethodNeedsReference && !formState.referenceNo.trim()) {
			setFormError("A reference number is required for this payment method.")
			return
		}
		if (
			paymentMethodNeedsProvider &&
			(!formState.bankName.trim() || (historicalReceipt && !formState.bankEntered))
		) {
			setFormError("A bank or payment provider is required for this payment method.")
			return
		}

		try {
			await createMutation.mutateAsync({
				salesInvoiceId: Number(formState.salesInvoiceId),
				receivedDate: formState.receivedDate,
				tenderType: formState.tenderType,
				amountTendered: formState.amountTendered,
				amountApplied: formState.amountApplied.trim() || undefined,
				withholdingApplied: withholdingValue > 0 ? formState.withholdingApplied.trim() : undefined,
				referenceNo:
					formState.referenceNo.trim() ||
					(receiptRequestReference.current ||= `REC-${crypto.randomUUID()}`),
				bankName: formState.bankName.trim() || undefined,
				notes: formState.notes.trim() || undefined,
				receiptType: formState.receiptType,
			})
			setIsCreateOpen(false)
			setFormState(EMPTY_FORM)
			receiptRequestReference.current = ""
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create payment.")
		}
	}

	async function handleRefund(id: number) {
		setActionError(null)
		try {
			await reverseMutation.mutateAsync({ id, reason: "UI refund flow" })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to refund payment.")
		}
	}

	async function updateReconciliation(id: number, value: string | null) {
		if (value !== "pending" && value !== "reconciled") return
		try {
			await updateReconciliationMutation.mutateAsync({
				id,
				reconciliationStatus: value,
			})
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to update reconciliation.")
		}
	}

	async function handleAcknowledge() {
		setUnappliedError(null)
		if (!validReceiptDate(unappliedForm.receivedDate)) {
			setUnappliedError("Enter the actual date the money was received.")
			return
		}
		if (unappliedForm.receivedDate > receiptToday()) {
			setUnappliedError("Date received cannot be in the future.")
			return
		}
		if (!unappliedForm.payerName.trim()) {
			setUnappliedError("Enter who the money was received from.")
			return
		}
		if (!unappliedForm.description.trim()) {
			setUnappliedError("Enter what this receipt is for.")
			return
		}
		if (parseNumeric(unappliedForm.amount) <= 0) {
			setUnappliedError("Amount must be greater than zero.")
			return
		}
		if (!unappliedForm.creditAccountId) {
			setUnappliedError("Choose the liability or equity account to credit.")
			return
		}
		if (unappliedForm.tenderType !== "cash" && !unappliedForm.referenceNo.trim()) {
			setUnappliedError("A reference number is required for this payment method.")
			return
		}
		if (unappliedForm.tenderType !== "cash" && !unappliedForm.bankName.trim()) {
			setUnappliedError("A bank or payment provider is required for this payment method.")
			return
		}
		try {
			await acknowledgeMutation.mutateAsync({
				receivedDate: unappliedForm.receivedDate,
				payerName: unappliedForm.payerName.trim(),
				payerTin: unappliedForm.payerTin.trim() || undefined,
				payerAddress: unappliedForm.payerAddress.trim() || undefined,
				description: unappliedForm.description.trim(),
				tenderType: unappliedForm.tenderType as FormState["tenderType"],
				amount: unappliedForm.amount,
				referenceNo: unappliedForm.referenceNo.trim() || undefined,
				bankName: unappliedForm.bankName.trim() || undefined,
				creditAccountId: Number(unappliedForm.creditAccountId),
			})
			setUnappliedOpen(false)
		} catch (error) {
			setUnappliedError(error instanceof Error ? error.message : "Unable to record this receipt.")
		}
	}

	function openSalesReturn(salesInvoiceId: number) {
		setActionError(null)
		router.push(`/accounting/sales-return?invoiceId=${salesInvoiceId}`)
	}

	return (
		<PsmsModulePage
			title="Receipts"
			description="Record and review customer receipts from sales invoices."
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
					<Button type="button" size="sm" variant="outline" onClick={() => setUnappliedOpen(true)}>
						Record payment without invoice
					</Button>
					<Button type="button" size="sm" className="gap-1.5" onClick={openCreateDialog}>
						<HugeiconsIcon icon={Add01Icon} className="size-4" />
						Record Payment
					</Button>
				</div>
			}
		>
			<div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-4">
				<FinanceSummaryStrip
					variant="cards"
					items={[
						{ label: "Total Applied", value: formatCurrency(totalApplied) },
						{ label: "Total Change", value: formatCurrency(totalChange) },
						{ label: "Posted", value: postedCount },
						{ label: "Refunds", value: refundCount },
					]}
				/>

				<div className="w-full min-w-0 max-w-full space-y-4 overflow-hidden">
					<div>
						{actionError ? (
							<div className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
								{actionError}
							</div>
						) : null}
						<SourceDocumentToolbar
							filterGridClassName="sm:grid-cols-[minmax(0,1fr)_180px] xl:grid-cols-[minmax(0,1fr)_180px]"
							id="payments-search"
							search={search}
							onSearchChange={setSearch}
							placeholder="Payment no., invoice no., transaction no., or customer"
							countLabel={`${payments.length} receipts`}
							onReset={
								search || statusFilter !== "all"
									? () => {
											setSearch("")
											setStatusFilter("all")
										}
									: undefined
							}
						>
							<div className="space-y-1.5">
								<Label
									htmlFor="payments-status"
									className="text-muted-foreground text-xs font-medium"
								>
									Status
								</Label>
								<Select
									value={statusFilter}
									onValueChange={value => setStatusFilter((value ?? "all") as typeof statusFilter)}
								>
									<SelectTrigger id="payments-status" className="h-9 w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{statusTabs.map(status => (
											<SelectItem key={status} value={status}>
												{status === "all" ? "All" : status}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-1.5">
								<Label
									htmlFor="payments-type"
									className="text-muted-foreground text-xs font-medium"
								>
									Type
								</Label>
								<Select
									value={typeFilter}
									onValueChange={value => setTypeFilter((value ?? "all") as typeof typeFilter)}
								>
									<SelectTrigger id="payments-type" className="h-9 w-full">
										<SelectValue>
											{typeFilter === "all" ? "All" : receiptTypeTitle(typeFilter)}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">All</SelectItem>
										<SelectItem value="official_receipt">Official Receipt</SelectItem>
										<SelectItem value="collection_receipt">Collection Receipt</SelectItem>
										<SelectItem value="acknowledgement_receipt">Acknowledgement Receipt</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</SourceDocumentToolbar>
					</div>
					<div className="bg-background shadow-xs min-w-0 overflow-hidden rounded-lg border">
						<RecordTableViewport appearance="source-document" sizing="natural">
							<table className="w-full min-w-[1280px] text-sm">
								<thead>
									<tr className="dark:bg-muted/35 border-b bg-gray-50 text-left">
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Payment
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Invoice
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Customer
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Type
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Mode
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Tendered
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Applied
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Change
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Payment Reference
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Status
										</th>
										<th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
											Actions
										</th>
									</tr>
								</thead>
								<tbody>
									{paymentsQuery.isLoading ? (
										<TableSkeletonRows columnCount={11} rowCount={paymentPagination.pageSize} />
									) : (
										paymentPagination.pageItems.map(payment => {
											const linkedInvoice = payment.salesInvoiceId
												? invoiceById.get(payment.salesInvoiceId)
												: undefined
											const canRefundOrReturn =
												payment.status === "posted" && linkedInvoice?.status === "paid"

											return (
												<tr
													key={payment.id}
													className="hover:bg-muted/30 border-b transition-colors last:border-0"
												>
													<td className="px-4 py-3 align-top">
														<div className="font-medium">{payment.paymentCode}</div>
														<div className="text-muted-foreground text-xs">
															{formatDateTime(payment.receivedAt ?? payment.createdAt)}
														</div>
													</td>
													<td className="px-4 py-3 align-top">
														<div className="font-medium">{payment.primaryDocumentNo}</div>
														<div className="text-muted-foreground text-xs">
															{payment.saleReference}
														</div>
														<div className="text-muted-foreground text-xs">{payment.receiptNo}</div>
													</td>
													<td className="px-4 py-3 align-top">
														<div>{payment.customerName ?? "-"}</div>
													</td>
													<td className="min-w-32 px-4 py-3 align-top">
														{payment.status === "refund"
															? "Refund Receipt"
															: receiptTypeTitle(
																	resolveStoredReceiptType(
																		payment.receiptType,
																		paymentTemplate.documentTitle
																	)
																)}
													</td>
													<td className="px-4 py-3 align-top whitespace-nowrap capitalize">
														{modeOfPaymentLabel(payment.tenderType)}
													</td>
													<td className="px-4 py-3 align-top whitespace-nowrap">
														{formatCurrency(payment.amountTendered)}
													</td>
													<td className="px-4 py-3 align-top whitespace-nowrap">
														{formatCurrency(payment.amountApplied)}
													</td>
													<td className="px-4 py-3 align-top whitespace-nowrap">
														{formatCurrency(payment.changeAmount)}
													</td>
													<td className="px-4 py-3 align-top">
														<div>{payment.bankName ?? "-"}</div>
														<div className="text-muted-foreground text-xs">
															{payment.referenceNo ?? "-"}
														</div>
													</td>
													<td className="px-4 py-3 align-top">
														<span
															className={`inline-flex rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap ${getStatusChipClass(payment.status)}`}
														>
															{payment.status}
														</span>
													</td>
													<td className="px-4 py-3 text-right align-top">
														<DataTableRowActions
															row={payment}
															onView={row => setSelectedId(row.id)}
															customActions={[
																{
																	label: `Reconciliation: ${payment.reconciliationStatus === "reconciled" ? "Reconciled" : "Pending"}`,
																	onClick: row =>
																		void updateReconciliation(
																			row.id,
																			row.reconciliationStatus === "reconciled"
																				? "pending"
																				: "reconciled"
																		),
																},
																...(payment.salesInvoiceId
																	? [
																			{
																				label: "Sales invoice",
																				icon: (
																					<HugeiconsIcon
																						icon={File01Icon}
																						className="mr-2 h-4 w-4"
																					/>
																				),
																				onClick: (item: typeof payment) => {
																					if (item.salesInvoiceId)
																						setInvoiceFileId(item.salesInvoiceId)
																				},
																			},
																		]
																	: []),
																...(canRefundOrReturn
																	? [
																			{
																				label: "Refund",
																				icon: (
																					<HugeiconsIcon
																						icon={ReceiptDollarIcon}
																						className="mr-2 h-4 w-4"
																					/>
																				),
																				onClick: (row: typeof payment) => handleRefund(row.id),
																			},
																			{
																				label: "Return",
																				icon: (
																					<HugeiconsIcon
																						icon={ReturnRequestIcon}
																						className="mr-2 h-4 w-4"
																					/>
																				),
																				onClick: (row: typeof payment) => {
																					if (row.salesInvoiceId)
																						openSalesReturn(row.salesInvoiceId)
																				},
																			},
																		]
																	: []),
															]}
														>
															<OverrideDeleteButton
																kind="receipt"
																id={payment.id}
																reference={payment.paymentCode}
																onDeleted={() => setSelectedId(null)}
															/>
														</DataTableRowActions>
													</td>
												</tr>
											)
										})
									)}
									{!paymentsQuery.isLoading && payments.length === 0 ? (
										<tr>
											<td className="text-muted-foreground px-3 py-8 text-center" colSpan={10}>
												No payment records match current filters.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</RecordTableViewport>
						<div className="border-t p-3">
							<RecordPagination {...paymentPagination} itemLabel="receipts" />
						</div>
					</div>
				</div>

				<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
						<DialogHeader>
							<DialogTitle>Record Payment</DialogTitle>
							<DialogDescription>Add a payment and apply it to a sales invoice.</DialogDescription>
						</DialogHeader>
						<div className="mt-3 grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(380px,1.1fr)]">
							<div className="bg-background min-w-0 rounded-xl border p-4 shadow-sm">
								<div className="mb-4 border-b pb-3">
									<div className="text-sm font-semibold">Payment details</div>
									<div className="text-muted-foreground mt-1 text-xs">
										Choose an outstanding invoice, then enter how the payment was received.
									</div>
								</div>
								<div className="grid content-start gap-4 md:grid-cols-2">
									<div className="space-y-2 md:col-span-2">
										<Label htmlFor="payment-sales-invoice">Sales Invoice Reference</Label>
										<Select value={formState.salesInvoiceId} onValueChange={selectInvoice}>
											<SelectTrigger id="payment-sales-invoice" className="bg-muted/20 h-10 w-full">
												<SelectValue placeholder="Select unpaid sales invoice">
													{() =>
														selectedInvoice
															? `${invoiceDisplayNo(selectedInvoice)} - ${formatCurrency(
																	selectedInvoice.balanceDue
																)} due`
															: "Select unpaid sales invoice"
													}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{invoiceReferenceOptions.map(invoice => {
													return (
														<SelectItem key={invoice.id} value={String(invoice.id)}>
															{invoiceDisplayNo(invoice)} - {formatCurrency(invoice.balanceDue)} due
														</SelectItem>
													)
												})}
											</SelectContent>
										</Select>
										{salesInvoicesQuery.isLoading ? (
											<div className="text-muted-foreground text-xs">
												Loading submitted sales invoices...
											</div>
										) : null}
										{!salesInvoicesQuery.isLoading && invoiceReferenceOptions.length === 0 ? (
											<div className="text-muted-foreground text-xs">
												No unpaid sales invoices are available.
											</div>
										) : !salesInvoicesQuery.isLoading && payableInvoices.length === 0 ? (
											<div className="text-muted-foreground text-xs">
												Cash Sales are paid automatically. Only unpaid Charge Sales can be recorded
												here.
											</div>
										) : null}
									</div>
									{selectedInvoice ? (
										<div className="border-primary/20 bg-primary/[0.04] rounded-lg border p-3 text-sm md:col-span-2">
											<div className="grid gap-2 md:grid-cols-3">
												<div>
													<div className="text-muted-foreground text-xs">Invoice</div>
													<div className="font-medium">{invoiceDisplayNo(selectedInvoice)}</div>
												</div>
												<div>
													<div className="text-muted-foreground text-xs">Customer</div>
													<div>{customerLabel(selectedInvoice, customers)}</div>
												</div>
												<div>
													<div className="text-muted-foreground text-xs">Balance Due</div>
													<div className="font-medium">
														{formatCurrency(selectedInvoice.balanceDue)}
													</div>
												</div>
											</div>
										</div>
									) : null}
									<div className="text-muted-foreground text-[11px] font-semibold uppercase tracking-[0.12em] md:col-span-2">
										Payment entry
									</div>
									<div className="space-y-2 md:col-span-2">
										<Label htmlFor="payment-received-date">Date received</Label>
										<Input
											id="payment-received-date"
											type="date"
											max={receiptToday()}
											min={selectedInvoice?.transactionDate ?? undefined}
											required
											value={formState.receivedDate}
											onChange={event => selectReceivedDate(event.target.value)}
										/>
										<p className="text-muted-foreground text-xs">
											Use the actual receipt date from your records, in Philippine time.
										</p>
									</div>
									<div className="space-y-2">
										<Label htmlFor="payment-receipt-type">Receipt type</Label>
										<Select
											value={formState.receiptType}
											onValueChange={value => {
												if (value !== "official_receipt" && value !== "collection_receipt") return
												setFormState(prev => ({
													...prev,
													receiptType: value,
													receiptTypeTouched: true,
												}))
											}}
										>
											<SelectTrigger id="payment-receipt-type" className="h-10 w-full">
												<SelectValue>{receiptTypeTitle(formState.receiptType)}</SelectValue>
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="collection_receipt">Collection Receipt</SelectItem>
												<SelectItem value="official_receipt">Official Receipt</SelectItem>
											</SelectContent>
										</Select>
										<p className="text-muted-foreground text-xs">
											Charge sales default to a collection receipt. Cash sales can use an official
											receipt. A saved Official or Collection title on the payment template replaces
											that default.
										</p>
									</div>
									<div className="space-y-2">
										<Label htmlFor="payment-tender-type">Mode of Payment</Label>
										<Select value={formState.tenderType} onValueChange={selectTenderType}>
											<SelectTrigger id="payment-tender-type" className="h-10 w-full">
												<SelectValue>{modeOfPaymentLabel(formState.tenderType)}</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{modeOfPaymentOptions.map(type => (
													<SelectItem key={type} value={type}>
														{modeOfPaymentLabel(type)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
									<div className="space-y-2">
										<Label htmlFor="payment-amount-tendered">Amount Tendered</Label>
										<Input
											id="payment-amount-tendered"
											className="h-10 font-mono tabular-nums"
											value={formState.amountTendered}
											onChange={event =>
												setFormState(prev => ({
													...prev,
													amountTendered: event.target.value,
													amountApplied: prev.amountApplied || event.target.value,
												}))
											}
											placeholder="Amount Tendered"
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="payment-amount-applied">Amount Applied</Label>
										<Input
											id="payment-amount-applied"
											className="h-10 font-mono tabular-nums"
											value={formState.amountApplied}
											onChange={event =>
												setFormState(prev => ({ ...prev, amountApplied: event.target.value }))
											}
											placeholder="Amount Applied"
										/>
									</div>
									<div className="space-y-2 md:col-span-2">
										<Label htmlFor="payment-withholding-applied">Withholding (2307)</Label>
										<Input
											id="payment-withholding-applied"
											inputMode="decimal"
											autoComplete="off"
											aria-invalid={withholdingError ? true : undefined}
											aria-describedby="payment-withholding-help"
											className="font-mono tabular-nums"
											value={formState.withholdingApplied}
											onChange={event =>
												setFormState(prev => ({
													...prev,
													withholdingApplied: event.target.value,
												}))
											}
											placeholder="0.00"
										/>
										{salesInvoicesQuery.isLoading ? (
											<p
												id="payment-withholding-help"
												role="status"
												className="text-muted-foreground text-sm"
											>
												Loading invoice withholding…
											</p>
										) : salesInvoicesQuery.isError ? (
											<p
												id="payment-withholding-help"
												role="alert"
												className="text-destructive text-sm"
											>
												Invoice withholding could not be loaded. Retry the invoice list before
												entering a Form 2307 amount.
											</p>
										) : withholdingError ? (
											<p
												id="payment-withholding-help"
												role="alert"
												className="text-destructive text-sm"
											>
												{withholdingError}
											</p>
										) : !selectedInvoice ? (
											<p
												id="payment-withholding-help"
												role="status"
												className="text-muted-foreground text-sm"
											>
												Select an invoice before entering creditable withholding.
											</p>
										) : invoiceWithholding <= 0 ? (
											<p
												id="payment-withholding-help"
												role="status"
												className="text-muted-foreground text-sm"
											>
												This invoice has no withholding tax. Leave Withholding (2307) blank.
											</p>
										) : (
											<p id="payment-withholding-help" className="text-muted-foreground text-sm">
												Optional Form 2307 amount. Cash plus this withholding settles the invoice
												balance. Invoice withholding is{" "}
												{formatCurrency(selectedInvoice.withholdingTax)}.
											</p>
										)}
									</div>
									<div className="bg-muted/20 rounded-lg border p-3 text-sm md:col-span-2">
										<div className="grid gap-3 sm:grid-cols-3">
											<div>
												<div className="text-muted-foreground text-xs">Invoice balance</div>
												<div className="font-medium tabular-nums">
													{formatCurrency(selectedBalanceDue)}
												</div>
											</div>
											<div>
												<div className="text-muted-foreground text-xs">Change</div>
												<div className="font-medium tabular-nums">
													{formatCurrency(calculatedChange)}
												</div>
											</div>
											<div>
												<div className="text-muted-foreground text-xs">Remaining balance</div>
												<div className="font-medium tabular-nums">
													{formatCurrency(calculatedRemainingBalance)}
												</div>
											</div>
										</div>
									</div>
									<div className="text-muted-foreground mt-1 border-t pt-4 text-[11px] font-semibold uppercase tracking-[0.12em] md:col-span-2">
										Reference details
									</div>
									<div className="space-y-2">
										<Label htmlFor="payment-reference">
											{historicalReceipt
												? "Original receipt / source reference"
												: "Reference Number"}
											{paymentMethodNeedsReference ? " *" : ""}
										</Label>
										<Input
											id="payment-reference"
											className="h-10"
											value={formState.referenceNo}
											onChange={event =>
												setFormState(prev => ({
													...prev,
													referenceNo: event.target.value,
													referenceEntered: true,
												}))
											}
											placeholder={
												paymentMethodNeedsReference
													? "Required transaction/reference number"
													: "Optional cash reference"
											}
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="payment-bank">
											Bank / Provider{paymentMethodNeedsProvider ? " *" : ""}
										</Label>
										<Input
											id="payment-bank"
											className="h-10"
											value={formState.bankName}
											onChange={event =>
												setFormState(prev => ({
													...prev,
													bankName: event.target.value,
													bankEntered: true,
												}))
											}
											placeholder={
												paymentMethodNeedsProvider
													? "Required bank or payment provider"
													: "Optional for cash"
											}
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="payment-notes">Notes</Label>
										<Input
											id="payment-notes"
											className="h-10"
											value={formState.notes}
											onChange={event =>
												setFormState(prev => ({ ...prev, notes: event.target.value }))
											}
											placeholder="Notes"
										/>
									</div>
								</div>
							</div>
							<div className="min-h-[520px] rounded-lg border bg-sky-50/60 p-3 dark:bg-sky-950/60">
								<div className="mb-3 flex items-center justify-between gap-2">
									<div>
										<div className="text-sm font-semibold">Payment receipt</div>
										<div className="text-muted-foreground text-xs">
											{historicalInvoice
												? "This collection refers to an existing invoice. Its original tax document is not reissued."
												: "Uses the saved payment receipt template."}
										</div>
									</div>
									<Badge variant="outline">
										{normalizePaymentReceiptTitle(paymentTemplate.documentTitle)}
									</Badge>
								</div>
								<div className="bg-background max-h-[620px] overflow-auto rounded-md p-4">
									{historicalInvoice ? (
										<div className="text-muted-foreground mb-3 space-y-1 text-xs">
											<div>
												Original invoice number:{" "}
												{historicalInvoice.originalInvoiceNo || "Unconfirmed"}
											</div>
											<div className="break-words">
												Source reference: {historicalInvoice.sourceReference}
											</div>
											<div>
												Recorded source amount: {formatCurrency(historicalInvoice.netAmount)}
											</div>
											<div>Received from: {historicalInvoice.sourceCustomerName}</div>
										</div>
									) : null}
									{draftReceipt ? (
										<InvoicePdfPreview receipt={draftReceipt} template={paymentTemplate} />
									) : (
										<div className="text-muted-foreground p-6 text-sm">
											Select a sales invoice to preview its payment receipt.
										</div>
									)}
								</div>
							</div>
						</div>
						{formError ? (
							<div className="mt-3 text-sm text-rose-600 dark:text-rose-400">{formError}</div>
						) : null}
						<DialogFooter className="mt-4">
							<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
								Cancel
							</Button>
							<Button type="button" onClick={handleCreate} disabled={createMutation.isPending}>
								Create Payment
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-7xl">
						<DialogHeader>
							<DialogTitle>Payment Detail</DialogTitle>
							<DialogDescription>View the selected payment record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isError && !detail ? (
							<p role="alert" className="text-destructive text-sm">
								Payment details could not be loaded.
							</p>
						) : null}
						{detailQuery.isLoading && !detail ? (
							<div
								role="status"
								aria-label="Loading payment details"
								className="mt-3 grid gap-3 sm:grid-cols-2 lg:max-w-[40%]"
							>
								{Array.from({ length: 14 }, (_, index) => (
									<div key={index} className="bg-muted/25 space-y-3 rounded-lg border p-3">
										<Skeleton className="h-2.5 w-2/3" />
										<Skeleton className="h-4 w-4/5" />
									</div>
								))}
							</div>
						) : null}
						<div className="grid gap-5 lg:grid-cols-[minmax(320px,2fr)_minmax(0,3fr)]">
							<div className="min-w-0">
								{detail ? (
									<div className="[&>div]:border-border [&>div]:bg-muted/25 mt-3 grid gap-3 text-sm sm:grid-cols-2 [&>div]:rounded-lg [&>div]:border [&>div]:p-3 [&>div]:shadow-sm">
										<div>
											<div className="text-muted-foreground text-xs">Payment</div>
											<div className="font-medium">{detail.paymentCode}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Invoice</div>
											<div className="font-medium">{detail.primaryDocumentNo}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Status</div>
											<div className="font-medium capitalize">{detail.status}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Transaction / Invoice</div>
											<div className="font-medium">{detail.saleReference}</div>
											<div className="text-muted-foreground text-xs">{detail.receiptNo}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Customer</div>
											<div className="font-medium">{detail.customerName ?? "-"}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Mode of Payment</div>
											<div className="font-medium capitalize">
												{modeOfPaymentLabel(detail.tenderType)}
											</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Amount Tendered</div>
											<div className="font-medium">{formatCurrency(detail.amountTendered)}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Amount Applied</div>
											<div className="font-medium">{formatCurrency(detail.amountApplied)}</div>
										</div>
										{parseNumeric(detail.withholdingApplied) > 0 ? (
											<div>
												<div className="text-muted-foreground text-xs">Withholding (2307)</div>
												<div className="font-medium tabular-nums">
													{formatCurrency(detail.withholdingApplied)}
												</div>
											</div>
										) : null}
										<div>
											<div className="text-muted-foreground text-xs">Balance Due</div>
											<div className="font-medium">{formatCurrency(detail.balanceDueAfter)}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Reference</div>
											<div className="font-medium">{detail.referenceNo ?? "-"}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Bank / Provider</div>
											<div className="font-medium">{detail.bankName ?? "-"}</div>
										</div>
										<div>
											<div className="text-muted-foreground text-xs">Reconciliation</div>
											<div className="font-medium">{detail.reconciliationStatus}</div>
										</div>
										{detail.batchNo && (
											<div>
												<div className="text-muted-foreground text-xs">Bank Journal Reference</div>
												<div className="font-medium">JE-{detail.batchNo}</div>
											</div>
										)}
										<div className="[&>div]:border-border [&>div]:bg-muted/25 grid gap-3 !border-0 !bg-transparent !p-0 !shadow-none sm:col-span-2 sm:grid-cols-2 [&>div]:rounded-lg [&>div]:border [&>div]:p-3 [&>div]:shadow-sm">
											<div>
												<div className="text-muted-foreground text-xs">Payment Date</div>
												<div className="font-medium">
													{formatDateTime(detail.receivedAt ?? detail.createdAt)}
												</div>
											</div>
											<div>
												<div className="text-muted-foreground text-xs">Notes</div>
												<div className="font-medium">{detail.notes ?? "-"}</div>
											</div>
										</div>
									</div>
								) : null}
							</div>
							{detail && savedReceipt ? (
								<div className="min-w-0 space-y-3">
									<div className="flex items-start justify-between gap-3">
										<div>
											<div className="text-sm font-semibold">Payment receipt</div>
											<div className="text-muted-foreground text-xs">
												The saved payment receipt template for this collection.
											</div>
										</div>
										<div className="flex flex-wrap justify-end gap-2">
											<Button
												type="button"
												variant="outline"
												size="sm"
												disabled={sendReceipt.isPending}
												onClick={() => {
													setReceiptSendMessage(null)
													void sendReceipt
														.mutateAsync({ id: detail.id })
														.then(result => {
															setReceiptSendMessage(
																result.status === "sent"
																	? "The payment receipt PDF was emailed to the buyer."
																	: "The receipt was not emailed. Check the buyer email and mail delivery."
															)
														})
														.catch(error => {
															setReceiptSendMessage(
																error instanceof Error
																	? error.message
																	: "The receipt was not emailed."
															)
														})
												}}
											>
												{sendReceipt.isPending ? "Sending…" : "Send to buyer"}
											</Button>
											{detail.salesInvoiceId ? (
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => setInvoiceFileId(detail.salesInvoiceId)}
												>
													View sales invoice
												</Button>
											) : null}
										</div>
									</div>
									{receiptSendMessage ? (
										<p role="status" className="text-sm">
											{receiptSendMessage}
										</p>
									) : null}
									<InvoicePdfPreview
										receipt={savedReceipt}
										template={paymentTemplate}
										documentNumber={savedReceipt.documentNo}
									/>
								</div>
							) : null}
						</div>
						<DialogFooter>
							{detail?.salesInvoiceId ? (
								<Button
									type="button"
									variant="outline"
									nativeButton={false}
								render={
										<Link
											href={{
												pathname: "/accounting/accounts-receivable",
												query: { search: detail.saleReference, invoiceId: detail.salesInvoiceId },
											}}
										/>
									}
								>
									View receivable
								</Button>
							) : null}
							<Button type="button" variant="outline" onClick={() => setSelectedId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog
					open={invoiceFileId !== null}
					onOpenChange={open => !open && setInvoiceFileId(null)}
				>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
						<DialogHeader>
							<DialogTitle>Sales invoice</DialogTitle>
							<DialogDescription>
								The saved sales invoice PDF linked to this payment.
							</DialogDescription>
						</DialogHeader>
						{invoiceFileId !== null ? (
							<StoredDocumentViewer
								key={`${sessionCompanyId}:${invoiceFileId}`}
								invoiceId={invoiceFileId}
							/>
						) : null}
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setInvoiceFileId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={unappliedOpen} onOpenChange={setUnappliedOpen}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>Record payment without invoice</DialogTitle>
							<DialogDescription>
								Deposits, advances, refundable amounts, and other money not tied to a sales invoice.
								This prints an Acknowledgement Receipt and does not create VAT or a sales-book
								entry.
							</DialogDescription>
						</DialogHeader>
						<div className="grid gap-4 md:grid-cols-2">
							<div className="space-y-2">
								<Label htmlFor="unapplied-date">Date received</Label>
								<Input
									id="unapplied-date"
									type="date"
									max={receiptToday()}
									value={unappliedForm.receivedDate}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, receivedDate: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="unapplied-payer">Received from</Label>
								<Input
									id="unapplied-payer"
									value={unappliedForm.payerName}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, payerName: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="unapplied-tin">TIN</Label>
								<Input
									id="unapplied-tin"
									value={unappliedForm.payerTin}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, payerTin: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="unapplied-address">Address</Label>
								<Input
									id="unapplied-address"
									value={unappliedForm.payerAddress}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, payerAddress: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2 md:col-span-2">
								<Label htmlFor="unapplied-purpose">Description / purpose</Label>
								<Input
									id="unapplied-purpose"
									value={unappliedForm.description}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, description: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="unapplied-method">Mode of payment</Label>
								<Select
									value={unappliedForm.tenderType}
									onValueChange={value =>
										setUnappliedForm(prev => ({ ...prev, tenderType: value ?? "cash" }))
									}
								>
									<SelectTrigger id="unapplied-method" className="h-10 w-full">
										<SelectValue>{modeOfPaymentLabel(unappliedForm.tenderType)}</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{modeOfPaymentOptions.map(type => (
											<SelectItem key={type} value={type}>
												{modeOfPaymentLabel(type)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-2">
								<Label htmlFor="unapplied-amount">Amount</Label>
								<Input
									id="unapplied-amount"
									inputMode="decimal"
									value={unappliedForm.amount}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, amount: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="unapplied-reference">Reference</Label>
								<Input
									id="unapplied-reference"
									value={unappliedForm.referenceNo}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, referenceNo: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="unapplied-bank">Bank / provider</Label>
								<Input
									id="unapplied-bank"
									value={unappliedForm.bankName}
									onChange={event =>
										setUnappliedForm(prev => ({ ...prev, bankName: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2 md:col-span-2">
								<Label htmlFor="unapplied-account">Credit account</Label>
								{creditAccountsLoading ? (
									<p role="status" className="text-muted-foreground text-sm">
										Loading chart of accounts…
									</p>
								) : creditAccountsError ? (
									<p role="alert" className="text-destructive text-sm">
										Chart of accounts could not be loaded.
									</p>
								) : creditAccounts.length === 0 ? (
									<p className="text-muted-foreground text-sm">
										No active liability or equity posting account is available.
									</p>
								) : (
									<Select
										value={unappliedForm.creditAccountId}
										onValueChange={value =>
											setUnappliedForm(prev => ({ ...prev, creditAccountId: value ?? "" }))
										}
									>
										<SelectTrigger id="unapplied-account" className="h-10 w-full">
											<SelectValue placeholder="Choose an account" />
										</SelectTrigger>
										<SelectContent>
											{creditAccounts.map(account => (
												<SelectItem key={account.id} value={account.id}>
													{account.label}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								)}
							</div>
						</div>
						{unappliedError ? (
							<p role="alert" className="text-destructive text-sm">
								{unappliedError}
							</p>
						) : null}
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setUnappliedOpen(false)}>
								Cancel
							</Button>
							<Button
								type="button"
								onClick={() => void handleAcknowledge()}
								disabled={acknowledgeMutation.isPending}
							>
								{acknowledgeMutation.isPending ? "Saving…" : "Save acknowledgement receipt"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<SourceDocumentOcrDialog
					type="receipts"
					open={isOcrOpen}
					onOpenChange={setIsOcrOpen}
					onApply={applyOcrResult}
				/>
			</div>
		</PsmsModulePage>
	)
}

export default function PurchasePaymentsPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{ label: "Finance", href: "/accounting?category=finance" },
		{ label: "Payments" },
	]
	if (isPending) {
		return (
			<PsmsModulePage
				title="Payments"
				description="Pay supplier invoices."
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}
	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage
				title="Payments"
				description="Pay supplier invoices."
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}
	return <PurchasePaymentView breadcrumbs={breadcrumbs} />
}
