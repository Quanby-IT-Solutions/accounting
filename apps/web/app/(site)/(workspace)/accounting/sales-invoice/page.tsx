"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
	Cancel01Icon,
	Edit,
	Eye,
	MoreHorizontal,
	ReceiptDollarIcon,
	ReturnRequestIcon,
	TaskDone01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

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
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Skeleton } from "@/core/components/ui/skeleton"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { birDocumentTitleForScope, DEFAULT_ISSUING_SCOPE } from "@/core/lib/bir-document-labels"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useRequestRefundTransactionMutation } from "@/features/refund-transactions/api/use-refund-transactions"
import {
	useCreateSalesInvoiceMutation,
	usePostSalesInvoiceMutation,
	useReceiptTemplateQuery,
	useSalesInvoicePreviewQuery,
	useSalesInvoiceQuery,
	useSalesInvoicesQuery,
	useUpdateSalesInvoiceMutation,
	type SalesInvoice,
	type SalesInvoiceListInput,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { ReceiptDocument } from "@/features/sales-invoice-official-receipt/components/receipt-document"
import {
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"
import {
	SourceDocumentOcrDialog,
	type SourceDocumentOcrResult,
} from "@/features/source-document-ocr/components/source-document-ocr-dialog"
import { useRequestVoidTransactionMutation } from "@/features/void-transactions/api/use-void-transactions"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"

const moduleSlug = "sales-invoice"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!
const statusFilters = [
	"all",
	"submitted",
	"draft",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
] as const

function lookupById<T extends { id: string }>(
	records: T[],
	id: string | number | null | undefined
) {
	if (id === null || id === undefined) return null
	const normalizedId = String(id)
	return records.find(record => record.id === normalizedId) ?? null
}

type FormMode = "create" | "edit"
type SalesInvoiceRow = SalesInvoice & {
	primaryDocumentNo?: string
	documentLabel?: string
	receiptNo?: string | null
}
type InvoiceListInput = NonNullable<SalesInvoiceListInput>
type BackendInvoiceStatus = Exclude<InvoiceListInput["status"], undefined>
type StatusFilter = (typeof statusFilters)[number]
type DisplayInvoiceStatus = BackendInvoiceStatus | "submitted"
type InvoicePreviewFields = {
	tradeName?: string
	tin?: string
	registeredAddress?: string
	branchCode?: string
	softwareVersion?: string
	atpNo?: string
	dateIssued?: string | null
	approvedInclusiveSeries?: string
	customerTin?: string | null
	customerAddress?: string | null
}

type InvoiceFormState = {
	companyId: string
	branchId: string
	terminalId: string
	customerId: string
	customerName: string
	customerTin: string
	customerAddress: string
	transactionDate: string
	dueDate: string
	salesType: "cash" | "credit"
	productServiceId: string
	productServiceName: string
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
	notes: string
}

type CustomerOption = {
	id: string
	customerNo: string
	name: string
	tin: string
	address: string
	status: string
}

type BranchOption = {
	id: string
	code: string
	name: string
	address: string
	status: string
	permitToUseNo: string
}

type TerminalOption = {
	id: string
	terminalCode: string
	branchId: string
	branch: string
	serialNo: string
	machineIdentificationNo: string
	permitToUseNo: string
	accreditationNo: string
	softwareVersion: string
	seriesPrefix: string | null
	seriesNextNo: number | null
	seriesStartNo: number | null
	seriesEndNo: number | null
	seriesAtpNo: string | null
	seriesPtuNo: string | null
	seriesDocumentTitle: string | null
	status: string
}

type ProductServiceOption = {
	id: string
	sku: string
	name: string
	description: string
	type: string
	unitPrice: string
	status: string
	taxCode: string
}

type InvoiceSetupOptions = {
	customers: CustomerOption[]
	branches: BranchOption[]
	terminals: TerminalOption[]
	items: ProductServiceOption[]
}

const EMPTY_FORM: InvoiceFormState = {
	companyId: "quanby-company-demo",
	branchId: "1",
	terminalId: "1",
	customerId: "1",
	customerName: "Quanby",
	customerTin: "000-000-000-000",
	customerAddress: "Metro Manila, Philippines",
	transactionDate: new Date().toISOString().slice(0, 10),
	dueDate: "",
	salesType: "cash",
	productServiceId: "1",
	productServiceName: "Quanby Platform Fee",
	description: "Platform access and service fee for the Quanby platform.",
	quantity: "1",
	unitPrice: "100.00",
	discountAmount: "0.00",
	notes: "",
}

let setupOptionsCache: InvoiceSetupOptions | null = null
let setupOptionsPromise: Promise<InvoiceSetupOptions> | null = null

async function fetchRecords<T>(url: string, cache: RequestCache = "force-cache"): Promise<T[]> {
	const response = await fetch(url, { cache })
	if (!response.ok) return []
	const data = (await response.json()) as { records?: T[] }
	return data.records ?? []
}

function normalizeLookup(value: string | null | undefined) {
	return value?.trim().toLowerCase() ?? ""
}

async function createManualCustomerRecord(formState: InvoiceFormState) {
	const customerNo = `MAN-${Date.now()}`
	const response = await fetch("/api/v1/customers", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			mode: "create",
			status: "Active",
			customerNo,
			type: "Company",
			name: formState.customerName.trim(),
			tin: formState.customerTin.trim(),
			email: "",
			phone: "",
			address: formState.customerAddress.trim(),
			creditLimit: "0.00",
			arStatus: "Cash Only",
			isProtected: "No",
			notes: "Created from Sales Invoice manual customer entry.",
		}),
	})

	if (!response.ok) {
		const data = (await response.json().catch(() => null)) as { message?: string } | null
		throw new Error(data?.message ?? "Failed to create manual customer.")
	}

	const customerRows = await fetchRecords<Record<string, unknown>>("/api/v1/customers", "no-store")
	const customers = customerRows
		.filter(row => String(row.status ?? "") !== "Archived")
		.map(row => ({
			id: String(row.id ?? ""),
			customerNo: String(row.customerNo ?? ""),
			name: String(row.name ?? ""),
			tin: String(row.tin ?? ""),
			address: String(row.address ?? ""),
			status: String(row.status ?? ""),
		}))
		.filter(customer => customer.id && customer.name)
	const created = customers.find(customer => customer.customerNo === customerNo)
	if (!created) throw new Error("Manual customer was saved but could not be reloaded.")
	return { created, customers }
}

async function loadInvoiceSetupOptions(): Promise<InvoiceSetupOptions> {
	if (setupOptionsCache) return setupOptionsCache
	if (setupOptionsPromise) return setupOptionsPromise

	setupOptionsPromise = Promise.all([
		fetchRecords<Record<string, unknown>>("/api/v1/customers"),
		fetchRecords<Record<string, unknown>>("/api/v1/branches"),
		fetchRecords<Record<string, unknown>>("/api/v1/pos-terminals"),
		fetchRecords<Record<string, unknown>>("/api/v1/products-services"),
	]).then(([customerRows, branchRows, terminalRows, itemRows]) => {
		const options: InvoiceSetupOptions = {
			customers: customerRows
				.filter(row => String(row.status ?? "") !== "Archived")
				.map(row => ({
					id: String(row.id ?? ""),
					customerNo: String(row.customerNo ?? ""),
					name: String(row.name ?? ""),
					tin: String(row.tin ?? ""),
					address: String(row.address ?? ""),
					status: String(row.status ?? ""),
				}))
				.filter(customer => customer.id && customer.name),
			branches: branchRows
				.filter(row => String(row.status ?? "") === "Active")
				.map(row => ({
					id: String(row.id ?? ""),
					code: String(row.code ?? ""),
					name: String(row.name ?? ""),
					address: String(row.address ?? ""),
					status: String(row.status ?? ""),
					permitToUseNo: String(row.permitToUseNo ?? ""),
				}))
				.filter(branch => branch.id && branch.name),
			terminals: terminalRows
				.filter(row => String(row.status ?? "") === "Active")
				.map(row => ({
					id: String(row.id ?? ""),
					terminalCode: String(row.terminalCode ?? ""),
					branchId: String(row.branchId ?? ""),
					branch: String(row.branch ?? ""),
					serialNo: String(row.serialNo ?? ""),
					machineIdentificationNo: String(row.machineIdentificationNo ?? ""),
					permitToUseNo: String(row.permitToUseNo ?? ""),
					accreditationNo: String(row.accreditationNo ?? ""),
					softwareVersion: String(row.softwareVersion ?? ""),
					seriesPrefix:
						row.seriesPrefix === null || row.seriesPrefix === undefined
							? null
							: String(row.seriesPrefix),
					seriesNextNo:
						row.seriesNextNo === null || row.seriesNextNo === undefined
							? null
							: Number(row.seriesNextNo),
					seriesStartNo:
						row.seriesStartNo === null || row.seriesStartNo === undefined
							? null
							: Number(row.seriesStartNo),
					seriesEndNo:
						row.seriesEndNo === null || row.seriesEndNo === undefined
							? null
							: Number(row.seriesEndNo),
					seriesAtpNo:
						row.seriesAtpNo === null || row.seriesAtpNo === undefined
							? null
							: String(row.seriesAtpNo),
					seriesPtuNo:
						row.seriesPtuNo === null || row.seriesPtuNo === undefined
							? null
							: String(row.seriesPtuNo),
					seriesDocumentTitle:
						row.seriesDocumentTitle === null || row.seriesDocumentTitle === undefined
							? null
							: String(row.seriesDocumentTitle),
					status: String(row.status ?? ""),
				}))
				.filter(terminal => terminal.id && terminal.terminalCode),
			items: itemRows
				.filter(row => String(row.status ?? "") === "Active")
				.map(row => ({
					id: String(row.id ?? ""),
					sku: String(row.sku ?? ""),
					name: String(row.name ?? ""),
					description: String(row.description ?? ""),
					type: String(row.type ?? ""),
					unitPrice: String(row.unitPrice ?? "0.00"),
					status: String(row.status ?? ""),
					taxCode: String(row.taxCode ?? ""),
				}))
				.filter(item => item.id && item.name),
		}
		setupOptionsCache = options
		return options
	})

	return setupOptionsPromise
}

function formatCurrency(value: string | number) {
	const amount = Number(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		maximumFractionDigits: 2,
	}).format(Number.isFinite(amount) ? amount : 0)
}

function parseMoney(value: string | number | null | undefined) {
	const amount = Number(value)
	return Number.isFinite(amount) ? amount : 0
}

function formatDate(value: string | null) {
	if (!value) return "-"
	return value
}

function invoiceNumber(invoice: SalesInvoiceRow) {
	if (invoice.status === "draft") return "Pending assignment"
	return invoice.primaryDocumentNo || invoice.invoiceNo || "Pending assignment"
}

function isQlegalPlatformFeeInvoice(invoice: SalesInvoiceRow) {
	return (
		invoice.transactionNo.startsWith("QUANBY-") ||
		invoice.lineItems.some(line => line.description.toLowerCase().includes("quanby platform fee"))
	)
}

function backendStatusFilter(status: StatusFilter): BackendInvoiceStatus | undefined {
	if (status === "all" || status === "submitted") return undefined
	return status
}

function displayInvoiceStatus(invoice: SalesInvoiceRow): DisplayInvoiceStatus {
	if (invoice.status === "posted" && invoice.paymentStatus === "unpaid") return "submitted"
	return invoice.status
}

function displayStatusLabel(status: DisplayInvoiceStatus) {
	if (status === "refunded") return "refund"
	return status.replaceAll("_", " ")
}

function canVoidInvoice(invoice: SalesInvoiceRow) {
	return invoice.status === "posted" && invoice.paymentStatus === "unpaid"
}

function canRefundInvoice(invoice: SalesInvoiceRow) {
	return ["paid", "partially_paid"].includes(invoice.status)
}

function canReturnInvoice(invoice: SalesInvoiceRow) {
	return invoice.status === "paid" && parseMoney(invoice.netAmount) > 0
}

function isQlegalItem(item: ProductServiceOption | null | undefined) {
	return item?.sku === "QUANBY-PLATFORM-FEE" || item?.name.toLowerCase().includes("quanby")
}

function itemUnitPrice(item: ProductServiceOption | null | undefined, fallback: string) {
	if (isQlegalItem(item)) return "100.00"
	return item?.unitPrice || fallback
}

function statusClass(status: DisplayInvoiceStatus) {
	if (status === "submitted") return "bg-indigo-100 text-indigo-800"
	if (status === "paid") return "bg-emerald-100 text-emerald-800"
	if (status === "posted" || status === "partially_paid") return "bg-sky-100 text-sky-800"
	if (status === "draft") return "bg-amber-100 text-amber-800"
	if (status === "voided" || status === "refunded" || status === "cancelled") {
		return "bg-destructive/15 text-destructive"
	}
	return "bg-muted text-muted-foreground"
}

function buildFormFromInvoice(invoice: SalesInvoiceRow): InvoiceFormState {
	const firstLine = invoice.lineItems[0]
	return {
		companyId: invoice.companyId,
		branchId: String(invoice.branchId),
		terminalId: String(invoice.terminalId),
		customerId: String(invoice.customerId ?? ""),
		customerName: "",
		customerTin: "",
		customerAddress: "",
		transactionDate: invoice.transactionDate ?? new Date().toISOString().slice(0, 10),
		dueDate: invoice.dueDate ?? "",
		salesType: invoice.salesType,
		productServiceId: String(firstLine?.productServiceId ?? ""),
		productServiceName: "",
		description: firstLine?.description ?? "",
		quantity: firstLine?.quantity ?? "1",
		unitPrice: firstLine?.unitPrice ?? "0.00",
		discountAmount: firstLine?.discountAmount ?? "0.00",
		notes: invoice.notes ?? "",
	}
}

function toPositiveNumber(value: string, label: string) {
	const parsed = Number(value)
	if (!Number.isFinite(parsed) || parsed <= 0) {
		throw new Error(`${label} must be a positive number.`)
	}
	return parsed
}

export default function SalesInvoicePage() {
	const { data: session, isPending } = authClient.useSession()
	const router = useRouter()
	const searchParams = useSearchParams()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [formMode, setFormMode] = useState<FormMode>("create")
	const [editingId, setEditingId] = useState<number | null>(null)
	const [detailId, setDetailId] = useState<number | null>(null)
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [isOcrOpen, setIsOcrOpen] = useState(false)
	const [formState, setFormState] = useState<InvoiceFormState>(EMPTY_FORM)
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [setupOptions, setSetupOptions] = useState<InvoiceSetupOptions>({
		customers: [],
		branches: [],
		terminals: [],
		items: [],
	})
	const [setupOptionsError, setSetupOptionsError] = useState<string | null>(null)
	const [receiptTemplate, setReceiptTemplate] =
		useState<ReceiptTemplateSettings>(DEFAULT_RECEIPT_TEMPLATE)
	const [documentTitle, setDocumentTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)

	useEffect(() => {
		if (searchParams.get("ocr") === "1") {
			setIsOcrOpen(true)
			router.replace("/accounting/sales-invoice", { scroll: false })
			return
		}
		if (searchParams.get("create") === "1") {
			setFormMode("create")
			setEditingId(null)
			setFormError(null)
			setIsFormOpen(true)
			router.replace("/accounting/sales-invoice", { scroll: false })
		}
	}, [router, searchParams])

	function applyOcrResult(result: SourceDocumentOcrResult) {
		const value = (key: string) => result.fields[key]?.value?.trim() ?? ""
		const amount = value("subtotal") || value("total_amount").replace(/[^\d.-]/g, "")
		const firstCustomer = setupOptions.customers[0]
		const firstItem = setupOptions.items.find(item => isQlegalItem(item)) ?? setupOptions.items[0]
		setFormMode("create")
		setEditingId(null)
		setFormError(null)
		setFormState(prev => ({
			...prev,
			customerId: prev.customerId || firstCustomer?.id || "",
			customerName: value("customer_name") || prev.customerName,
			customerTin: value("customer_tin") || prev.customerTin,
			customerAddress: value("customer_address") || prev.customerAddress,
			transactionDate: value("document_date") || prev.transactionDate,
			productServiceId: prev.productServiceId || firstItem?.id || "",
			productServiceName: value("description") || firstItem?.name || prev.productServiceName,
			description: value("description") || prev.description,
			quantity: "1",
			unitPrice: amount || prev.unitPrice,
			notes: [
				value("invoice_number") ? `OCR invoice no.: ${value("invoice_number")}` : "",
				value("vat_amount") ? `OCR VAT: ${value("vat_amount")}` : "",
			]
				.filter(Boolean)
				.join(" | "),
		}))
		setIsFormOpen(true)
	}

	const listInput = useMemo<InvoiceListInput>(
		() => ({
			search: search.trim() || undefined,
			status: backendStatusFilter(statusFilter),
		}),
		[search, statusFilter]
	)

	const invoicesQuery = useSalesInvoicesQuery(listInput, !isPending)
	const detailQuery = useSalesInvoiceQuery(detailId, typeof detailId === "number")
	const previewQuery = useSalesInvoicePreviewQuery(detailId, typeof detailId === "number")
	const templateCompanyId =
		formState.companyId.trim() || invoicesQuery.data?.[0]?.companyId || EMPTY_FORM.companyId
	const templateQuery = useReceiptTemplateQuery(templateCompanyId, !isPending)
	const createMutation = useCreateSalesInvoiceMutation()
	const updateMutation = useUpdateSalesInvoiceMutation()
	const postMutation = usePostSalesInvoiceMutation()
	const requestVoidMutation = useRequestVoidTransactionMutation()
	const requestRefundMutation = useRequestRefundTransactionMutation()

	useEffect(() => {
		if (isPending) return
		let cancelled = false
		loadInvoiceSetupOptions()
			.then(options => {
				if (cancelled) return
				setSetupOptions(options)
				setSetupOptionsError(null)
				setFormState(prev => {
					const firstBranch = options.branches[0]
					const firstTerminal =
						options.terminals.find(terminal => terminal.id === prev.terminalId) ??
						options.terminals.find(terminal => terminal.branchId === prev.branchId) ??
						options.terminals[0]
					const firstCustomer =
						options.customers.find(customer => customer.id === prev.customerId) ??
						options.customers.find(customer => customer.customerNo === "QUANBY") ??
						options.customers[0]
					const firstItem =
						options.items.find(item => item.id === prev.productServiceId) ??
						options.items.find(item => isQlegalItem(item)) ??
						options.items[0]

					return {
						...prev,
						branchId: firstTerminal?.branchId || firstBranch?.id || prev.branchId,
						terminalId: firstTerminal?.id || prev.terminalId,
						customerId: firstCustomer?.id || prev.customerId,
						customerName: prev.customerName || firstCustomer?.name || "",
						customerTin: prev.customerTin || firstCustomer?.tin || "",
						customerAddress: prev.customerAddress || firstCustomer?.address || "",
						productServiceId: firstItem?.id || prev.productServiceId,
						productServiceName: prev.productServiceName || firstItem?.name || "",
						description: prev.description || firstItem?.description || firstItem?.name || "",
						unitPrice:
							Number(prev.unitPrice) > 0 ? prev.unitPrice : itemUnitPrice(firstItem, "100.00"),
					}
				})
			})
			.catch(error => {
				if (!cancelled)
					setSetupOptionsError(
						error instanceof Error ? error.message : "Failed to load invoice setup options."
					)
			})

		return () => {
			cancelled = true
		}
	}, [isPending])

	useEffect(() => {
		if (!templateQuery.data) return
		setReceiptTemplate({
			templateType: templateQuery.data.templateType,
			brandName: templateQuery.data.brandName,
			brandSubtitle: templateQuery.data.brandSubtitle,
			logoUrl: templateQuery.data.logoUrl,
			logoAlt: templateQuery.data.logoAlt,
			sellerRegisteredName: templateQuery.data.sellerRegisteredName,
			sellerTin: templateQuery.data.sellerTin,
			sellerAddress: templateQuery.data.sellerAddress,
			documentTitle,
			accentColor: templateQuery.data.accentColor,
			footerHtml: templateQuery.data.footerHtml,
			showVatBreakdown: templateQuery.data.showVatBreakdown,
			showDraftBadge: templateQuery.data.showDraftBadge,
		})
	}, [documentTitle, templateQuery.data])

	useEffect(() => {
		let cancelled = false
		fetch("/api/setup/issuing-scope", { cache: "no-store" })
			.then(response => (response.ok ? response.json() : null))
			.then((data: { documentTitle?: string; issuingScope?: string } | null) => {
				if (!cancelled)
					setDocumentTitle(data?.documentTitle ?? birDocumentTitleForScope(data?.issuingScope))
			})
			.catch(() => {
				if (!cancelled) setDocumentTitle(birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE))
			})
		return () => {
			cancelled = true
		}
	}, [])

	useEffect(() => {
		const first = invoicesQuery.data?.[0]
		if (!first || isFormOpen) return
		const next = buildFormFromInvoice(first)
		setFormState(prev => ({
			...prev,
			companyId: next.companyId || prev.companyId,
			branchId: next.branchId || prev.branchId,
			terminalId: next.terminalId || prev.terminalId,
			customerId: next.customerId || prev.customerId,
			customerName: prev.customerName || next.customerName,
			customerTin: prev.customerTin || next.customerTin,
			customerAddress: prev.customerAddress || next.customerAddress,
			productServiceId: next.productServiceId || prev.productServiceId,
			productServiceName: prev.productServiceName || next.productServiceName,
			description: next.description || prev.description,
			unitPrice: next.unitPrice || prev.unitPrice,
		}))
	}, [invoicesQuery.data, isFormOpen])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: documentTitle },
	]

	const rawInvoices = (invoicesQuery.data ?? []) as SalesInvoiceRow[]
	const invoices = rawInvoices.filter(invoice => {
		const invoiceDate = invoice.transactionDate ?? ""
		const matchesDateFrom = dateFrom ? invoiceDate >= dateFrom : true
		const matchesDateTo = dateTo ? invoiceDate <= dateTo : true
		const matchesStatus =
			statusFilter === "all"
				? true
				: statusFilter === "submitted"
					? displayInvoiceStatus(invoice) === "submitted"
					: invoice.status === statusFilter

		return matchesDateFrom && matchesDateTo && matchesStatus
	})
	const invoicePagination = useRecordPagination(
		invoices,
		`${search}|${statusFilter}|${dateFrom}|${dateTo}`
	)

	if (isPending) {
		return (
			<PsmsModulePage
				title={documentTitle}
				description={accountingModule.description.replaceAll(
					"invoice",
					documentTitle.toLowerCase()
				)}
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage
				title={documentTitle}
				description={accountingModule.description.replaceAll(
					"invoice",
					documentTitle.toLowerCase()
				)}
				breadcrumbs={breadcrumbs}
			>
				<div className="bg-card text-muted-foreground rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const detailInvoice =
		(detailQuery.data as SalesInvoiceRow | undefined) ??
		rawInvoices.find(invoice => invoice.id === detailId) ??
		null
	const previewData = previewQuery.data as
		| (typeof previewQuery.data & InvoicePreviewFields)
		| undefined
	const selectedPreview =
		previewData && detailId
			? ({
					documentNo: previewData.receiptNo || previewData.invoiceNo || "Pending assignment",
					documentLabel: previewData.documentLabel || documentTitle.toUpperCase(),
					companyId: previewData.taxpayerName,
					sellerRegisteredName: previewData.taxpayerName,
					sellerTradeName: previewData.tradeName,
					sellerTin: previewData.tin,
					sellerAddress: previewData.registeredAddress,
					sellerBranchCode: previewData.branchCode,
					sellerSoftwareVersion: previewData.softwareVersion,
					branchId: previewData.branchName,
					branchName: previewData.branchName,
					branchAddress: previewData.branchAddress,
					terminalId: previewData.terminalCode,
					terminalCode: previewData.terminalCode,
					min: previewData.min,
					serialNo: previewData.serialNo,
					atpNo: previewData.atpNo,
					ptuNo: previewData.permitToUseNo,
					dateIssued: previewData.dateIssued ?? "",
					approvedInclusiveSeries: previewData.approvedInclusiveSeries,
					customerName: previewData.customerName || "Walk-in Customer",
					customerTin: previewData.customerTin ?? "",
					customerAddress: previewData.customerAddress ?? "",
					transactionDate: previewData.transactionDate ?? "",
					salesType: parseMoney(previewData.summary.balanceDue) > 0 ? "credit" : "cash",
					description: previewData.lineItems[0]?.description || "Product / Service",
					quantity: parseMoney(previewData.lineItems[0]?.quantity ?? "1"),
					unitPrice: parseMoney(previewData.lineItems[0]?.unitPrice ?? "0"),
					grossAmount: parseMoney(previewData.summary.subtotal),
					discountAmount: parseMoney(previewData.summary.discountTotal),
					vatableSales: parseMoney(previewData.summary.vatableSales),
					outputVat: parseMoney(previewData.summary.outputVat),
					netAmount: parseMoney(previewData.summary.grandTotal),
				} satisfies ReceiptPreviewData)
			: null
	const modalInvoicePreview =
		selectedPreview ?? (detailInvoice ? buildInvoicePreviewFromInvoice(detailInvoice) : null)
	const isInvoiceDataLoading = invoicesQuery.isLoading
	const totalSales = rawInvoices.reduce((sum, invoice) => sum + Number(invoice.netAmount), 0)
	const totalBalance = rawInvoices.reduce((sum, invoice) => sum + Number(invoice.balanceDue), 0)
	const draftCount = rawInvoices.filter(invoice => invoice.status === "draft").length
	const submittedCount = rawInvoices.filter(
		invoice => displayInvoiceStatus(invoice) === "submitted"
	).length
	const selectedCustomer = lookupById(setupOptions.customers, formState.customerId)
	const selectedBranch = lookupById(setupOptions.branches, formState.branchId)
	const selectedTerminal = lookupById(setupOptions.terminals, formState.terminalId)
	const selectedItem = lookupById(setupOptions.items, formState.productServiceId)
	const effectiveCustomerName =
		formState.customerName.trim() || selectedCustomer?.name || "Walk-in Customer"
	const effectiveCustomerTin = formState.customerTin.trim() || selectedCustomer?.tin || ""
	const effectiveCustomerAddress =
		formState.customerAddress.trim() || selectedCustomer?.address || ""
	const effectiveItemName = formState.productServiceName.trim() || selectedItem?.name || ""
	const effectiveItemDescription =
		formState.description.trim() ||
		selectedItem?.description ||
		effectiveItemName ||
		"Product / Service"
	const branchTerminals = setupOptions.terminals.filter(
		terminal => !formState.branchId || terminal.branchId === formState.branchId
	)
	const quantityValue = Math.max(parseMoney(formState.quantity), 0)
	const unitPriceValue = Math.max(parseMoney(formState.unitPrice), 0)
	const grossPreviewAmount = quantityValue * unitPriceValue
	const discountPreviewAmount = Math.min(
		Math.max(parseMoney(formState.discountAmount), 0),
		grossPreviewAmount
	)
	const netPreviewAmount = Math.max(grossPreviewAmount - discountPreviewAmount, 0)
	const outputVatPreviewAmount =
		netPreviewAmount > 0 ? netPreviewAmount - netPreviewAmount / 1.12 : 0
	const vatablePreviewAmount = Math.max(netPreviewAmount - outputVatPreviewAmount, 0)
	const invoiceSeriesPreview =
		selectedTerminal?.seriesPrefix && selectedTerminal.seriesNextNo
			? `${selectedTerminal.seriesPrefix}-${new Date().getFullYear()}-${String(
					selectedTerminal.seriesNextNo
				).padStart(6, "0")}`
			: "Pending assignment"
	const approvedSeriesPreview =
		selectedTerminal?.seriesPrefix && selectedTerminal.seriesStartNo && selectedTerminal.seriesEndNo
			? `${selectedTerminal.seriesPrefix}-${String(selectedTerminal.seriesStartNo).padStart(
					6,
					"0"
				)} to ${selectedTerminal.seriesPrefix}-${String(selectedTerminal.seriesEndNo).padStart(
					6,
					"0"
				)}`
			: "-"
	const draftReceiptPreview: ReceiptPreviewData = {
		documentNo: formMode === "edit" ? invoiceSeriesPreview : "Draft - Pending",
		documentLabel: documentTitle.toUpperCase(),
		companyId: formState.companyId,
		sellerRegisteredName: receiptTemplate.sellerRegisteredName,
		sellerTradeName: receiptTemplate.brandName,
		sellerTin: receiptTemplate.sellerTin,
		sellerAddress: receiptTemplate.sellerAddress || selectedBranch?.address || "",
		sellerBranchCode: selectedBranch?.code || "",
		sellerSoftwareVersion: selectedTerminal?.softwareVersion || "",
		branchId: formState.branchId,
		branchName: selectedBranch?.name || "",
		branchAddress: selectedBranch?.address || "",
		terminalId: formState.terminalId,
		terminalCode: selectedTerminal?.terminalCode || "",
		min: selectedTerminal?.machineIdentificationNo || "",
		serialNo: selectedTerminal?.serialNo || "",
		atpNo: selectedTerminal?.seriesAtpNo || "",
		ptuNo: selectedTerminal?.seriesPtuNo || selectedTerminal?.permitToUseNo || "",
		dateIssued: "",
		approvedInclusiveSeries: approvedSeriesPreview,
		customerName: effectiveCustomerName,
		customerTin: effectiveCustomerTin,
		customerAddress: effectiveCustomerAddress,
		transactionDate: formState.transactionDate,
		salesType: formState.salesType,
		description: effectiveItemDescription,
		quantity: quantityValue || 1,
		unitPrice: unitPriceValue,
		grossAmount: grossPreviewAmount,
		discountAmount: discountPreviewAmount,
		vatableSales: vatablePreviewAmount,
		outputVat: outputVatPreviewAmount,
		netAmount: netPreviewAmount,
	}

	function openCreateDialog() {
		setFormMode("create")
		setEditingId(null)
		setFormError(null)
		const firstBranch = setupOptions.branches[0]
		const firstTerminal =
			setupOptions.terminals.find(terminal => terminal.branchId === firstBranch?.id) ??
			setupOptions.terminals[0]
		const firstCustomer =
			setupOptions.customers.find(customer => customer.customerNo === "QUANBY") ??
			setupOptions.customers[0]
		const firstItem = setupOptions.items.find(item => isQlegalItem(item)) ?? setupOptions.items[0]
		setFormState(prev => ({
			...prev,
			branchId: firstTerminal?.branchId || firstBranch?.id || prev.branchId,
			terminalId: firstTerminal?.id || prev.terminalId,
			customerId: firstCustomer?.id || prev.customerId,
			customerName: firstCustomer?.name || "Quanby",
			customerTin: firstCustomer?.tin || "000-000-000-000",
			customerAddress: firstCustomer?.address || "Metro Manila, Philippines",
			productServiceId: firstItem?.id || prev.productServiceId,
			productServiceName: firstItem?.name || "Quanby Platform Fee",
			transactionDate: new Date().toISOString().slice(0, 10),
			dueDate: "",
			quantity: "1",
			unitPrice: itemUnitPrice(firstItem, "100.00"),
			discountAmount: "0.00",
			description:
				firstItem?.description || "Platform access and service fee for the Quanby platform.",
			notes: "",
		}))
		setIsFormOpen(true)
	}

	function openEditDialog(invoice: SalesInvoiceRow) {
		const customer = lookupById(setupOptions.customers, invoice.customerId)
		const firstLine = invoice.lineItems[0]
		const item = lookupById(setupOptions.items, firstLine?.productServiceId)
		setFormMode("edit")
		setEditingId(invoice.id)
		setFormError(null)
		setFormState({
			...buildFormFromInvoice(invoice),
			customerName: customer?.name || "",
			customerTin: customer?.tin || "",
			customerAddress: customer?.address || "",
			productServiceName: item?.name || "",
		})
		setIsFormOpen(true)
	}

	function updateForm(key: keyof InvoiceFormState, value: string) {
		setFormState(prev => {
			if (key === "branchId") {
				const nextTerminal =
					setupOptions.terminals.find(terminal => terminal.branchId === value) ?? null
				return {
					...prev,
					branchId: value,
					terminalId: nextTerminal?.id ?? prev.terminalId,
				}
			}
			if (key === "terminalId") {
				const terminal = setupOptions.terminals.find(option => option.id === value)
				return {
					...prev,
					terminalId: value,
					branchId: terminal?.branchId ?? prev.branchId,
				}
			}
			if (key === "productServiceId") {
				const item = setupOptions.items.find(option => option.id === value)
				return {
					...prev,
					productServiceId: value,
					productServiceName: item?.name || prev.productServiceName,
					description: item?.description || item?.name || prev.description,
					unitPrice: itemUnitPrice(item, prev.unitPrice),
				}
			}
			if (key === "customerId") {
				const customer = setupOptions.customers.find(option => option.id === value)
				return {
					...prev,
					customerId: value,
					customerName: customer?.name || prev.customerName,
					customerTin: customer?.tin || prev.customerTin,
					customerAddress: customer?.address || prev.customerAddress,
				}
			}
			return { ...prev, [key]: value }
		})
	}

	async function resolveCustomerForSubmit() {
		const typedName = formState.customerName.trim()
		const typedTin = formState.customerTin.trim()
		const typedAddress = formState.customerAddress.trim()
		const selected = setupOptions.customers.find(customer => {
			const normalizedTyped = normalizeLookup(typedName)
			const matchesSelectedRecord =
				customer.id === formState.customerId &&
				(!typedName || normalizeLookup(customer.name) === normalizedTyped)
			return (
				matchesSelectedRecord ||
				normalizeLookup(customer.name) === normalizedTyped ||
				normalizeLookup(customer.customerNo) === normalizedTyped
			)
		})

		if (
			selected &&
			(!typedTin || normalizeLookup(selected.tin) === normalizeLookup(typedTin)) &&
			(!typedAddress || normalizeLookup(selected.address) === normalizeLookup(typedAddress))
		) {
			return Number(selected.id)
		}

		if (!typedName) throw new Error("Registered name is required.")

		const { created, customers } = await createManualCustomerRecord(formState)
		setSetupOptions(prev => ({ ...prev, customers }))
		setFormState(prev => ({
			...prev,
			customerId: created.id,
			customerName: created.name,
			customerTin: created.tin,
			customerAddress: created.address,
		}))
		return Number(created.id)
	}

	function buildPayload(customerIdOverride?: number) {
		const companyId = formState.companyId.trim()
		if (!companyId) throw new Error("Company ID is required.")
		const branchId = toPositiveNumber(formState.branchId, "Branch ID")
		const terminalId = toPositiveNumber(formState.terminalId, "Terminal ID")
		const customerId = customerIdOverride ?? toPositiveNumber(formState.customerId, "Customer ID")
		const productServiceId = toPositiveNumber(formState.productServiceId, "Product/Service ID")
		if (!formState.transactionDate) throw new Error("Invoice date is required.")
		if (!formState.customerName.trim()) throw new Error("Registered name is required.")
		if (!formState.productServiceName.trim()) throw new Error("Product/service name is required.")
		const manualNotes = [
			formState.notes.trim(),
			`Sold to: ${formState.customerName.trim()}`,
			formState.customerTin.trim() ? `TIN: ${formState.customerTin.trim()}` : "",
			formState.customerAddress.trim()
				? `Business address: ${formState.customerAddress.trim()}`
				: "",
		]
			.filter(Boolean)
			.join("\n")

		return {
			companyId,
			branchId,
			terminalId,
			customerId,
			transactionDate: formState.transactionDate,
			dueDate: formState.dueDate || undefined,
			salesType: formState.salesType,
			notes: manualNotes || undefined,
			lineItems: [
				{
					productServiceId,
					description:
						formState.description.trim() || formState.productServiceName.trim() || undefined,
					quantity: formState.quantity,
					unitPrice: formState.unitPrice,
					discountAmount: formState.discountAmount || "0.00",
				},
			],
		}
	}

	async function submitForm() {
		setFormError(null)
		try {
			const customerId = await resolveCustomerForSubmit()
			const payload = buildPayload(customerId)
			if (formMode === "edit") {
				if (!editingId) throw new Error("Select an invoice to edit.")
				await updateMutation.mutateAsync({ id: editingId, ...payload })
			} else {
				const invoice = await createMutation.mutateAsync(payload)
				await postMutation.mutateAsync({ id: invoice.id })
			}
			setIsFormOpen(false)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to save the invoice.")
		}
	}

	async function postInvoice(invoice: SalesInvoiceRow) {
		setActionError(null)
		try {
			await postMutation.mutateAsync({ id: invoice.id })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to post the invoice.")
		}
	}

	async function requestVoid(invoice: SalesInvoiceRow) {
		setActionError(null)
		try {
			if (!canVoidInvoice(invoice)) {
				throw new Error("Only submitted unpaid invoices can be voided.")
			}
			await requestVoidMutation.mutateAsync({
				salesInvoiceId: invoice.id,
				voidReason: "Requested from sales invoice action menu.",
				notes: `Void requested for ${invoiceNumber(invoice)}.`,
			})
			setActionError(`Void request created for ${invoiceNumber(invoice)}.`)
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to request void.")
		}
	}

	async function requestRefund(invoice: SalesInvoiceRow) {
		setActionError(null)
		try {
			const refundAmount =
				Number(invoice.balanceDue) > 0 ? Number(invoice.balanceDue) : Number(invoice.netAmount)
			if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
				throw new Error("No refundable amount is available for this invoice.")
			}
			await requestRefundMutation.mutateAsync({
				salesInvoiceId: invoice.id,
				refundReason: "Requested from sales invoice action menu.",
				refundMethod: "cash",
				refundAmount,
				notes: `Refund requested for ${invoiceNumber(invoice)}.`,
			})
			setActionError(`Refund request created for ${invoiceNumber(invoice)}.`)
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to request refund.")
		}
	}

	function openSalesReturn(invoice: SalesInvoiceRow) {
		router.push(`/accounting/sales-return?invoiceId=${invoice.id}`)
	}

	function buildInvoicePreviewFromInvoice(invoice: SalesInvoiceRow): ReceiptPreviewData {
		const firstLine = invoice.lineItems[0]
		const quantity = parseMoney(firstLine?.quantity ?? "1")
		const unitPrice = parseMoney(firstLine?.unitPrice ?? invoice.netAmount)

		return {
			documentNo:
				invoice.primaryDocumentNo ||
				invoice.invoiceNo ||
				invoice.receiptNo ||
				invoice.transactionNo ||
				"Pending assignment",
			documentLabel: invoice.documentLabel ?? documentTitle.toUpperCase(),
			companyId: invoice.companyId,
			branchId: String(invoice.branchId),
			terminalId: String(invoice.terminalId),
			customerName:
				lookupById(setupOptions.customers, invoice.customerId)?.name ??
				`Customer #${invoice.customerId ?? "-"}`,
			customerTin: lookupById(setupOptions.customers, invoice.customerId)?.tin ?? "",
			customerAddress: lookupById(setupOptions.customers, invoice.customerId)?.address ?? "",
			transactionDate: invoice.transactionDate ?? "",
			salesType: invoice.salesType,
			description: firstLine?.description || "Product / Service",
			quantity,
			unitPrice,
			grossAmount: parseMoney(invoice.grossAmount),
			discountAmount: parseMoney(invoice.discountAmount),
			vatableSales: parseMoney(invoice.vatableAmount),
			outputVat: parseMoney(invoice.outputVatAmount),
			netAmount: parseMoney(invoice.netAmount),
		}
	}

	function exportInvoiceDocument(invoicePreview: ReceiptPreviewData, mode: "download" | "pdf") {
		const html = buildReceiptExportHtml(invoicePreview, receiptTemplate)

		if (mode === "pdf") {
			const printWindow = window.open("", "_blank", "width=900,height=1100")
			if (!printWindow) {
				setActionError("Allow pop-ups to export the invoice.")
				return
			}
			printWindow.document.open()
			printWindow.document.write(html)
			printWindow.document.close()
			printWindow.focus()
			window.setTimeout(() => {
				printWindow.print()
			}, 250)
			return
		}

		const blob = new Blob([html], { type: "text/html;charset=utf-8" })
		const url = URL.createObjectURL(blob)
		const link = document.createElement("a")
		link.href = url
		link.download = `${invoicePreview.documentNo.toLowerCase()}-${Date.now()}.html`
		document.body.appendChild(link)
		link.click()
		link.remove()
		URL.revokeObjectURL(url)
	}

	return (
		<PsmsModulePage
			title={documentTitle}
			description={accountingModule.description.replaceAll("invoice", documentTitle.toLowerCase())}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">Primary {documentTitle}</Badge>
					<Badge variant="outline">{invoices.length} records</Badge>
					<Button type="button" onClick={openCreateDialog}>
						Create {documentTitle}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Total Invoiced</div>
						{isInvoiceDataLoading ? (
							<Skeleton className="mt-2 h-7 w-32" />
						) : (
							<div className="mt-1 text-xl font-semibold">{formatCurrency(totalSales)}</div>
						)}
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Outstanding</div>
						{isInvoiceDataLoading ? (
							<Skeleton className="mt-2 h-7 w-32" />
						) : (
							<div className="mt-1 text-xl font-semibold">{formatCurrency(totalBalance)}</div>
						)}
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Submitted</div>
						{isInvoiceDataLoading ? (
							<Skeleton className="mt-2 h-7 w-16" />
						) : (
							<div className="mt-1 text-xl font-semibold">{submittedCount}</div>
						)}
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Drafts</div>
						{isInvoiceDataLoading ? (
							<Skeleton className="mt-2 h-7 w-16" />
						) : (
							<div className="mt-1 text-xl font-semibold">{draftCount}</div>
						)}
					</div>
				</div>

				<div className="bg-card rounded-lg border">
					<div className="border-b p-4">
						<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
							<div>
								<div className="text-sm font-semibold">{documentTitle} Records</div>
								<div className="text-muted-foreground text-xs">
									Search by invoice, transaction, customer, status, or date range.
								</div>
							</div>
							{search || statusFilter !== "all" || dateFrom || dateTo ? (
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => {
										setSearch("")
										setStatusFilter("all")
										setDateFrom("")
										setDateTo("")
									}}
								>
									Reset filters
								</Button>
							) : null}
						</div>
						<div className="grid gap-3 md:grid-cols-[minmax(240px,1fr)_180px_170px_170px]">
							<div className="space-y-2">
								<Label htmlFor="sales-invoice-search">Search</Label>
								<Input
									id="sales-invoice-search"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search invoice no., transaction no., customer"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="sales-invoice-status">Status</Label>
								<Select
									value={statusFilter}
									onValueChange={value =>
										setStatusFilter((value || "all") as (typeof statusFilters)[number])
									}
								>
									<SelectTrigger id="sales-invoice-status" className="h-9 w-full">
										<SelectValue placeholder="Status" />
									</SelectTrigger>
									<SelectContent>
										{statusFilters.map(status => (
											<SelectItem key={status} value={status}>
												{status === "all" ? "All statuses" : displayStatusLabel(status)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-2">
								<Label htmlFor="sales-invoice-date-from">Date From</Label>
								<Input
									id="sales-invoice-date-from"
									type="date"
									value={dateFrom}
									onChange={event => setDateFrom(event.target.value)}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="sales-invoice-date-to">Date To</Label>
								<Input
									id="sales-invoice-date-to"
									type="date"
									value={dateTo}
									onChange={event => setDateTo(event.target.value)}
								/>
							</div>
						</div>
					</div>

					{actionError ? (
						<div className="text-destructive border-b px-4 py-3 text-sm">{actionError}</div>
					) : null}

					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{documentTitle} No.</TableHead>
								<TableHead>{documentTitle} Date</TableHead>
								<TableHead>Customer</TableHead>
								<TableHead className="text-right">Net</TableHead>
								<TableHead className="text-right">Balance</TableHead>
								<TableHead>Status</TableHead>
								<TableHead className="text-right">Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{isInvoiceDataLoading
								? Array.from({ length: invoicePagination.pageSize }).map((_, index) => (
										<TableRow key={`invoice-skeleton-${index}`}>
											<TableCell>
												<Skeleton className="h-4 w-36" />
												<Skeleton className="mt-2 h-3 w-44" />
											</TableCell>
											<TableCell>
												<Skeleton className="h-4 w-24" />
											</TableCell>
											<TableCell>
												<Skeleton className="h-4 w-28" />
											</TableCell>
											<TableCell className="text-right">
												<Skeleton className="ml-auto h-4 w-24" />
											</TableCell>
											<TableCell className="text-right">
												<Skeleton className="ml-auto h-4 w-24" />
											</TableCell>
											<TableCell>
												<Skeleton className="h-6 w-20 rounded-full" />
											</TableCell>
											<TableCell className="text-right">
												<Skeleton className="ml-auto h-8 w-8 rounded-full" />
											</TableCell>
										</TableRow>
									))
								: invoicePagination.pageItems.map(invoice => {
										const visibleStatus = displayInvoiceStatus(invoice)
										const isFinalStatus = ["voided", "refunded", "cancelled"].includes(
											invoice.status
										)
										const canPost = invoice.status === "draft"
										const canVoid = canVoidInvoice(invoice)
										const canRefund = !isFinalStatus && canRefundInvoice(invoice)
										const canReturn = !isFinalStatus && canReturnInvoice(invoice)

										return (
											<TableRow key={invoice.id}>
												<TableCell>
													<div className="font-medium">{invoiceNumber(invoice)}</div>
													<div className="mt-1 flex flex-wrap items-center gap-2">
														<span className="text-muted-foreground text-xs">
															{invoice.transactionNo}
														</span>
														{isQlegalPlatformFeeInvoice(invoice) ? (
															<Badge variant="outline" className="px-1.5 py-0 text-[10px]">
																Quanby platform fee
															</Badge>
														) : null}
													</div>
												</TableCell>
												<TableCell>{formatDate(invoice.transactionDate)}</TableCell>
												<TableCell>
													{lookupById(setupOptions.customers, invoice.customerId)?.name ??
														`Customer #${invoice.customerId ?? "-"}`}
												</TableCell>
												<TableCell className="text-right">
													{formatCurrency(invoice.netAmount)}
												</TableCell>
												<TableCell className="text-right">
													{formatCurrency(invoice.balanceDue)}
												</TableCell>
												<TableCell>
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium capitalize ${statusClass(visibleStatus)}`}
													>
														{displayStatusLabel(visibleStatus)}
													</span>
												</TableCell>
												<TableCell className="text-right">
													<DropdownMenu>
														<DropdownMenuTrigger
															render={
																<Button
																	type="button"
																	variant="outline"
																	size="icon"
																	className="size-8"
																/>
															}
														>
															<HugeiconsIcon icon={MoreHorizontal} className="h-4 w-4" />
															<span className="sr-only">Open invoice actions</span>
														</DropdownMenuTrigger>
														<DropdownMenuContent align="end" className="w-40">
															<DropdownMenuItem onClick={() => setDetailId(invoice.id)}>
																<HugeiconsIcon icon={Eye} className="mr-2 h-4 w-4" />
																View
															</DropdownMenuItem>
															<DropdownMenuItem
																disabled={!canPost}
																onClick={() => openEditDialog(invoice)}
															>
																<HugeiconsIcon icon={Edit} className="mr-2 h-4 w-4" />
																Edit
															</DropdownMenuItem>
															<DropdownMenuItem
																disabled={!canPost || postMutation.isPending}
																onClick={() => void postInvoice(invoice)}
															>
																<HugeiconsIcon icon={TaskDone01Icon} className="mr-2 h-4 w-4" />
																Post
															</DropdownMenuItem>
															<DropdownMenuSeparator />
															{canVoid ? (
																<DropdownMenuItem
																	disabled={requestVoidMutation.isPending}
																	variant="destructive"
																	onClick={() => void requestVoid(invoice)}
																>
																	<HugeiconsIcon icon={Cancel01Icon} className="mr-2 h-4 w-4" />
																	Void
																</DropdownMenuItem>
															) : null}
															<DropdownMenuItem
																disabled={!canRefund || requestRefundMutation.isPending}
																onClick={() => void requestRefund(invoice)}
															>
																<HugeiconsIcon icon={ReceiptDollarIcon} className="mr-2 h-4 w-4" />
																Refund
															</DropdownMenuItem>
															<DropdownMenuItem
																disabled={!canReturn}
																onClick={() => openSalesReturn(invoice)}
															>
																<HugeiconsIcon icon={ReturnRequestIcon} className="mr-2 h-4 w-4" />
																Return
															</DropdownMenuItem>
														</DropdownMenuContent>
													</DropdownMenu>
												</TableCell>
											</TableRow>
										)
									})}
							{!isInvoiceDataLoading && invoices.length === 0 ? (
								<TableRow>
									<TableCell colSpan={7} className="text-muted-foreground h-24 text-center">
										No {documentTitle.toLowerCase()} records found.
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
					<RecordPagination {...invoicePagination} itemLabel={documentTitle.toLowerCase()} />
				</div>

				<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
					<DialogContent className="max-h-[92vh] overflow-hidden p-0 sm:max-w-7xl">
						<DialogHeader className="border-b px-6 py-4">
							<DialogTitle>
								{formMode === "edit" ? `Edit ${documentTitle} Draft` : `Create ${documentTitle}`}
							</DialogTitle>
							<DialogDescription>
								{formMode === "edit"
									? `${documentTitle} number assignment happens only when the draft is posted.`
									: `${documentTitle} will be posted immediately and assigned an official number.`}
							</DialogDescription>
						</DialogHeader>

						<div className="max-h-[calc(92vh-10rem)] overflow-y-auto px-6 py-4">
							<div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_560px]">
								<div className="space-y-5">
									<section className="space-y-4 rounded-md border p-4">
										<div className="flex items-center justify-between gap-3">
											<div className="text-sm font-semibold">Primary Invoice</div>
											<Badge variant="outline">Invoice No. pending</Badge>
										</div>
										<div className="grid gap-4 md:grid-cols-2">
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-company">Company</Label>
												<Input
													id="invoice-company"
													value={formState.companyId}
													onChange={event => updateForm("companyId", event.target.value)}
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-date">Date</Label>
												<Input
													id="invoice-date"
													type="date"
													value={formState.transactionDate}
													onChange={event => updateForm("transactionDate", event.target.value)}
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-due-date">Due Date</Label>
												<Input
													id="invoice-due-date"
													type="date"
													value={formState.dueDate}
													onChange={event => updateForm("dueDate", event.target.value)}
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-sales-type">Sales Type</Label>
												<Select
													value={formState.salesType}
													onValueChange={value =>
														updateForm("salesType", value === "credit" ? "credit" : "cash")
													}
												>
													<SelectTrigger id="invoice-sales-type" className="h-9 w-full">
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="cash">Cash Sales</SelectItem>
														<SelectItem value="credit">Charge Sales</SelectItem>
													</SelectContent>
												</Select>
											</div>
										</div>
									</section>

									<section className="space-y-3 rounded-md border p-4">
										<div className="text-sm font-semibold">Sold To</div>
										<div className="grid gap-4 md:grid-cols-2">
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-customer-record">Customer Record</Label>
												<Select
													value={formState.customerId}
													onValueChange={value => updateForm("customerId", value ?? "")}
												>
													<SelectTrigger id="invoice-customer-record" className="h-9 w-full">
														<SelectValue placeholder="Select customer">
															{() =>
																selectedCustomer?.name ||
																formState.customerName ||
																"Select customer"
															}
														</SelectValue>
													</SelectTrigger>
													<SelectContent>
														{setupOptions.customers.map(customer => (
															<SelectItem key={customer.id} value={customer.id}>
																{customer.customerNo ? `${customer.customerNo} - ` : ""}
																{customer.name}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-customer-name">Registered Name</Label>
												<Input
													id="invoice-customer-name"
													value={formState.customerName}
													onChange={event => updateForm("customerName", event.target.value)}
													placeholder="Customer registered name"
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-customer-tin">TIN</Label>
												<Input
													id="invoice-customer-tin"
													value={formState.customerTin}
													onChange={event => updateForm("customerTin", event.target.value)}
													placeholder="000-000-000-000"
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-customer-address">Business Address</Label>
												<Input
													id="invoice-customer-address"
													value={formState.customerAddress}
													onChange={event => updateForm("customerAddress", event.target.value)}
													placeholder="Customer business address"
												/>
											</div>
										</div>
									</section>

									<section className="space-y-4 rounded-md border p-4">
										<div className="text-sm font-semibold">
											Item Description / Nature Of Service
										</div>
										<div className="grid gap-4 md:grid-cols-2">
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-product-record">Product / Service Record</Label>
												<Select
													value={formState.productServiceId}
													onValueChange={value => updateForm("productServiceId", value ?? "")}
												>
													<SelectTrigger id="invoice-product-record" className="h-9 w-full">
														<SelectValue placeholder="Select product or service">
															{() =>
																selectedItem?.name ||
																formState.productServiceName ||
																"Select product or service"
															}
														</SelectValue>
													</SelectTrigger>
													<SelectContent>
														{setupOptions.items.map(item => (
															<SelectItem key={item.id} value={item.id}>
																{item.sku ? `${item.sku} - ` : ""}
																{item.name}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-product-name">Product / Service</Label>
												<Input
													id="invoice-product-name"
													value={formState.productServiceName}
													onChange={event => updateForm("productServiceName", event.target.value)}
													placeholder="Product or service name"
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-quantity">Quantity</Label>
												<Input
													id="invoice-quantity"
													value={formState.quantity}
													onChange={event => updateForm("quantity", event.target.value)}
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-unit-price">Unit Price</Label>
												<Input
													id="invoice-unit-price"
													value={formState.unitPrice}
													onChange={event => updateForm("unitPrice", event.target.value)}
												/>
											</div>
											<div className="min-w-0 space-y-2">
												<Label htmlFor="invoice-discount">Discount</Label>
												<Input
													id="invoice-discount"
													value={formState.discountAmount}
													onChange={event => updateForm("discountAmount", event.target.value)}
												/>
											</div>
											<div className="min-w-0 space-y-2 md:col-span-2">
												<Label htmlFor="invoice-description">Line Description</Label>
												<Input
													id="invoice-description"
													value={formState.description}
													onChange={event => updateForm("description", event.target.value)}
													placeholder="Item description or nature of service"
												/>
											</div>
											<div className="min-w-0 space-y-2 md:col-span-2">
												<Label htmlFor="invoice-notes">Notes</Label>
												<Textarea
													id="invoice-notes"
													value={formState.notes}
													onChange={event => updateForm("notes", event.target.value)}
													placeholder="Internal notes"
												/>
											</div>
										</div>
									</section>
								</div>

								<aside className="space-y-3">
									<div className="flex items-start justify-between gap-3">
										<div>
											<div className="text-sm font-semibold">Receipt Template Preview</div>
											<div className="text-muted-foreground mt-1 text-xs">
												Uses the saved template from /accounting/receipt-template.
											</div>
										</div>
										<Badge variant="outline">
											{templateQuery.isFetching ? "Loading template" : receiptTemplate.templateType}
										</Badge>
									</div>
									<div className="bg-muted/30 overflow-x-auto rounded-md border p-3">
										<ReceiptDocument
											receipt={draftReceiptPreview}
											template={{ ...receiptTemplate, documentTitle }}
											className="min-w-[520px]"
										/>
									</div>
									{setupOptionsError ? (
										<div className="text-destructive text-xs">{setupOptionsError}</div>
									) : null}
								</aside>
							</div>
							{formError ? <div className="text-destructive mt-4 text-sm">{formError}</div> : null}
						</div>

						<DialogFooter className="border-t px-6 pt-4 pb-7">
							<Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
								Cancel
							</Button>
							<Button
								type="button"
								onClick={submitForm}
								disabled={
									createMutation.isPending || updateMutation.isPending || postMutation.isPending
								}
							>
								{formMode === "edit" ? "Save Draft" : "Create Invoice"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={detailId !== null} onOpenChange={open => !open && setDetailId(null)}>
					<DialogContent className="max-h-[90vh] overflow-hidden p-0 sm:max-w-4xl">
						<DialogHeader className="border-b px-6 py-4">
							<DialogTitle>{documentTitle} Preview</DialogTitle>
							<DialogDescription>
								Primary {documentTitle.toLowerCase()} number, BIR details, and line item totals.
							</DialogDescription>
						</DialogHeader>

						<div className="max-h-[calc(90vh-9rem)] overflow-y-auto px-6 py-4">
							{(detailQuery.isLoading || previewQuery.isLoading) && !modalInvoicePreview ? (
								<div className="text-muted-foreground rounded-lg border p-6 text-sm">
									Loading {documentTitle.toLowerCase()} preview...
								</div>
							) : null}
							{(detailQuery.isError || previewQuery.isError) && !modalInvoicePreview ? (
								<div className="text-destructive rounded-lg border p-6 text-sm">
									Failed to load the invoice preview.
								</div>
							) : null}
							{modalInvoicePreview ? (
								<div className="bg-background rounded-lg border p-4">
									<ReceiptDocument receipt={modalInvoicePreview} template={receiptTemplate} />
								</div>
							) : null}
						</div>

						<DialogFooter className="flex-col gap-2 border-t px-6 py-4 sm:flex-row sm:justify-between">
							<Button type="button" variant="outline" onClick={() => setDetailId(null)}>
								Close
							</Button>
							{modalInvoicePreview ? (
								<div className="flex flex-wrap gap-2">
									<Button
										type="button"
										variant="outline"
										onClick={() => exportInvoiceDocument(modalInvoicePreview, "download")}
									>
										Download
									</Button>
									<Button
										type="button"
										onClick={() => exportInvoiceDocument(modalInvoicePreview, "pdf")}
									>
										Export PDF
									</Button>
								</div>
							) : null}
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<SourceDocumentOcrDialog
					type="invoices"
					open={isOcrOpen}
					onOpenChange={setIsOcrOpen}
					onApply={applyOcrResult}
				/>
			</div>
		</PsmsModulePage>
	)
}
