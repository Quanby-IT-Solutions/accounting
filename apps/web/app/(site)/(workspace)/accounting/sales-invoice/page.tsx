"use client"

import { useEffect, useMemo, useState } from "react"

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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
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
import {
	birDocumentTitleForScope,
	DEFAULT_ISSUING_SCOPE,
} from "@/core/lib/bir-document-labels"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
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

const moduleSlug = "sales-invoice"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusFilters = [
	"all",
	"draft",
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
] as const

type FormMode = "create" | "edit"
type SalesInvoiceRow = SalesInvoice & {
	primaryDocumentNo?: string
	documentLabel?: string
	receiptNo?: string | null
}
type InvoiceListInput = NonNullable<SalesInvoiceListInput>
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
	transactionDate: string
	dueDate: string
	salesType: "cash" | "credit"
	productServiceId: string
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
	notes: string
}

const EMPTY_FORM: InvoiceFormState = {
	companyId: "quanby-company-demo",
	branchId: "1",
	terminalId: "1",
	customerId: "1",
	transactionDate: new Date().toISOString().slice(0, 10),
	dueDate: "",
	salesType: "cash",
	productServiceId: "1",
	description: "",
	quantity: "1",
	unitPrice: "0.00",
	discountAmount: "0.00",
	notes: "",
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

function statusClass(status: string) {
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
		transactionDate: invoice.transactionDate ?? new Date().toISOString().slice(0, 10),
		dueDate: invoice.dueDate ?? "",
		salesType: invoice.salesType,
		productServiceId: String(firstLine?.productServiceId ?? ""),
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
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<(typeof statusFilters)[number]>("all")
	const [formMode, setFormMode] = useState<FormMode>("create")
	const [editingId, setEditingId] = useState<number | null>(null)
	const [detailId, setDetailId] = useState<number | null>(null)
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [formState, setFormState] = useState<InvoiceFormState>(EMPTY_FORM)
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [receiptTemplate, setReceiptTemplate] =
		useState<ReceiptTemplateSettings>(DEFAULT_RECEIPT_TEMPLATE)
	const [documentTitle, setDocumentTitle] = useState(birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE))

	const listInput = useMemo<InvoiceListInput>(
		() => ({
			search: search.trim() || undefined,
			status:
				statusFilter === "all"
					? undefined
					: (statusFilter as Exclude<InvoiceListInput["status"], undefined>),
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

	useEffect(() => {
		if (!templateQuery.data) return
		setReceiptTemplate({
			brandName: templateQuery.data.brandName,
			brandSubtitle: templateQuery.data.brandSubtitle,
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
				if (!cancelled) setDocumentTitle(data?.documentTitle ?? birDocumentTitleForScope(data?.issuingScope))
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
			productServiceId: next.productServiceId || prev.productServiceId,
			description: next.description || prev.description,
			unitPrice: next.unitPrice || prev.unitPrice,
		}))
	}, [invoicesQuery.data, isFormOpen])

	if (!accountingModule) return null

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: documentTitle },
	]

	if (isPending) {
		return (
			<PsmsModulePage
				title={documentTitle}
				description={accountingModule.description.replaceAll("invoice", documentTitle.toLowerCase())}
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
				description={accountingModule.description.replaceAll("invoice", documentTitle.toLowerCase())}
				breadcrumbs={breadcrumbs}
			>
				<div className="bg-card text-muted-foreground rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const invoices = (invoicesQuery.data ?? []) as SalesInvoiceRow[]
	const detailInvoice =
		(detailQuery.data as SalesInvoiceRow | undefined) ??
		invoices.find(invoice => invoice.id === detailId) ??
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
	const totalSales = invoices.reduce((sum, invoice) => sum + Number(invoice.netAmount), 0)
	const totalBalance = invoices.reduce((sum, invoice) => sum + Number(invoice.balanceDue), 0)
	const draftCount = invoices.filter(invoice => invoice.status === "draft").length
	const postedCount = invoices.filter(invoice =>
		["posted", "paid", "partially_paid"].includes(invoice.status)
	).length

	function openCreateDialog() {
		setFormMode("create")
		setEditingId(null)
		setFormError(null)
		setFormState(prev => ({
			...prev,
			transactionDate: new Date().toISOString().slice(0, 10),
			dueDate: "",
			quantity: "1",
			discountAmount: "0.00",
			notes: "",
		}))
		setIsFormOpen(true)
	}

	function openEditDialog(invoice: SalesInvoiceRow) {
		setFormMode("edit")
		setEditingId(invoice.id)
		setFormError(null)
		setFormState(buildFormFromInvoice(invoice))
		setIsFormOpen(true)
	}

	function updateForm(key: keyof InvoiceFormState, value: string) {
		setFormState(prev => ({ ...prev, [key]: value }))
	}

	function buildPayload() {
		const companyId = formState.companyId.trim()
		if (!companyId) throw new Error("Company ID is required.")
		const branchId = toPositiveNumber(formState.branchId, "Branch ID")
		const terminalId = toPositiveNumber(formState.terminalId, "Terminal ID")
		const customerId = toPositiveNumber(formState.customerId, "Customer ID")
		const productServiceId = toPositiveNumber(formState.productServiceId, "Product/Service ID")
		if (!formState.transactionDate) throw new Error("Invoice date is required.")

		return {
			companyId,
			branchId,
			terminalId,
			customerId,
			transactionDate: formState.transactionDate,
			dueDate: formState.dueDate || undefined,
			salesType: formState.salesType,
			notes: formState.notes.trim() || undefined,
			lineItems: [
				{
					productServiceId,
					description: formState.description.trim() || undefined,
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
			const payload = buildPayload()
			if (formMode === "edit") {
				if (!editingId) throw new Error("Select an invoice to edit.")
				await updateMutation.mutateAsync({ id: editingId, ...payload })
			} else {
				await createMutation.mutateAsync(payload)
			}
			setIsFormOpen(false)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to save the invoice draft.")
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
			customerName: `Customer #${invoice.customerId ?? "-"}`,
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
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Primary {documentTitle}</Badge>
					<Badge variant="outline">{invoices.length} records</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Total Invoiced</div>
						<div className="mt-1 text-xl font-semibold">{formatCurrency(totalSales)}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Outstanding</div>
						<div className="mt-1 text-xl font-semibold">{formatCurrency(totalBalance)}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Posted Invoices</div>
						<div className="mt-1 text-xl font-semibold">{postedCount}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Drafts</div>
						<div className="mt-1 text-xl font-semibold">{draftCount}</div>
					</div>
				</div>

				<div className="bg-card rounded-lg border">
					<div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-end lg:justify-between">
						<div className="grid gap-3 sm:grid-cols-[minmax(220px,360px)_180px]">
							<div className="space-y-2">
								<Label htmlFor="sales-invoice-search">Search</Label>
								<Input
									id="sales-invoice-search"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search invoice records"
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
												{status === "all" ? "All statuses" : status.replaceAll("_", " ")}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
						<Button type="button" onClick={openCreateDialog}>
							Add {documentTitle}
						</Button>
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
							{invoices.map(invoice => (
								<TableRow key={invoice.id}>
									<TableCell>
										<div className="font-medium">{invoiceNumber(invoice)}</div>
										<div className="text-muted-foreground text-xs">{invoice.transactionNo}</div>
									</TableCell>
									<TableCell>{formatDate(invoice.transactionDate)}</TableCell>
									<TableCell>Customer #{invoice.customerId ?? "-"}</TableCell>
									<TableCell className="text-right">{formatCurrency(invoice.netAmount)}</TableCell>
									<TableCell className="text-right">{formatCurrency(invoice.balanceDue)}</TableCell>
									<TableCell>
										<span
											className={`inline-flex rounded-full px-2 py-1 text-xs font-medium capitalize ${statusClass(invoice.status)}`}
										>
											{invoice.status.replaceAll("_", " ")}
										</span>
									</TableCell>
									<TableCell>
										<div className="flex justify-end gap-2">
											<Button
												type="button"
												variant="outline"
												size="sm"
												onClick={() => setDetailId(invoice.id)}
											>
												Preview
											</Button>
											{invoice.status === "draft" ? (
												<>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEditDialog(invoice)}
													>
														Edit
													</Button>
													<Button
														type="button"
														size="sm"
														disabled={postMutation.isPending}
														onClick={() => postInvoice(invoice)}
													>
														Post {documentTitle}
													</Button>
												</>
											) : null}
										</div>
									</TableCell>
								</TableRow>
							))}
							{invoices.length === 0 ? (
								<TableRow>
									<TableCell colSpan={7} className="text-muted-foreground h-24 text-center">
										{invoicesQuery.isLoading
											? `Loading ${documentTitle.toLowerCase()} records...`
											: `No ${documentTitle.toLowerCase()} records found.`}
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
				</div>

				<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
					<DialogContent className="max-h-[90vh] overflow-hidden p-0 sm:max-w-4xl">
						<DialogHeader className="border-b px-6 py-4">
							<DialogTitle>
								{formMode === "edit"
									? `Edit ${documentTitle} Draft`
									: `Create ${documentTitle} Draft`}
							</DialogTitle>
							<DialogDescription>
								{documentTitle} number assignment happens only when the draft is posted.
							</DialogDescription>
						</DialogHeader>

						<div className="max-h-[calc(90vh-10rem)] overflow-y-auto px-6 py-4">
							<div className="grid gap-6 lg:grid-cols-[1fr_280px]">
								<div className="space-y-5">
									<div className="grid gap-3 md:grid-cols-3">
										<div className="space-y-2">
											<Label htmlFor="invoice-company">Company ID</Label>
											<Input
												id="invoice-company"
												value={formState.companyId}
												onChange={event => updateForm("companyId", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-branch">Branch ID</Label>
											<Input
												id="invoice-branch"
												value={formState.branchId}
												onChange={event => updateForm("branchId", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-terminal">Terminal ID</Label>
											<Input
												id="invoice-terminal"
												value={formState.terminalId}
												onChange={event => updateForm("terminalId", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-customer">Customer ID</Label>
											<Input
												id="invoice-customer"
												value={formState.customerId}
												onChange={event => updateForm("customerId", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-date">{documentTitle} Date</Label>
											<Input
												id="invoice-date"
												type="date"
												value={formState.transactionDate}
												onChange={event => updateForm("transactionDate", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-due-date">Due Date</Label>
											<Input
												id="invoice-due-date"
												type="date"
												value={formState.dueDate}
												onChange={event => updateForm("dueDate", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-sales-type">Sale Type</Label>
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
													<SelectItem value="cash">Cash</SelectItem>
													<SelectItem value="credit">Credit</SelectItem>
												</SelectContent>
											</Select>
										</div>
									</div>

									<div className="grid gap-3 md:grid-cols-4">
										<div className="space-y-2">
											<Label htmlFor="invoice-product">Product/Service ID</Label>
											<Input
												id="invoice-product"
												value={formState.productServiceId}
												onChange={event => updateForm("productServiceId", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-quantity">Quantity</Label>
											<Input
												id="invoice-quantity"
												value={formState.quantity}
												onChange={event => updateForm("quantity", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-unit-price">Unit Price</Label>
											<Input
												id="invoice-unit-price"
												value={formState.unitPrice}
												onChange={event => updateForm("unitPrice", event.target.value)}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="invoice-discount">Discount</Label>
											<Input
												id="invoice-discount"
												value={formState.discountAmount}
												onChange={event => updateForm("discountAmount", event.target.value)}
											/>
										</div>
										<div className="space-y-2 md:col-span-4">
											<Label htmlFor="invoice-description">Line Description</Label>
											<Input
												id="invoice-description"
												value={formState.description}
												onChange={event => updateForm("description", event.target.value)}
												placeholder="Item description"
											/>
										</div>
										<div className="space-y-2 md:col-span-4">
											<Label htmlFor="invoice-notes">Notes</Label>
											<Textarea
												id="invoice-notes"
												value={formState.notes}
												onChange={event => updateForm("notes", event.target.value)}
												placeholder="Internal notes"
											/>
										</div>
									</div>
								</div>

								<div className="bg-muted/40 rounded-lg border p-4">
									<div className="text-sm font-semibold">Primary {documentTitle}</div>
									<div className="text-muted-foreground mt-1 text-xs">
										{documentTitle} No. is pending until posting.
									</div>
									<div className="mt-4 space-y-3 text-sm">
										<div className="flex justify-between gap-3">
											<span className="text-muted-foreground">Quantity</span>
											<span>{formState.quantity || "0"}</span>
										</div>
										<div className="flex justify-between gap-3">
											<span className="text-muted-foreground">Unit Price</span>
											<span>{formatCurrency(formState.unitPrice)}</span>
										</div>
										<div className="flex justify-between gap-3">
											<span className="text-muted-foreground">Discount</span>
											<span>{formatCurrency(formState.discountAmount)}</span>
										</div>
										<div className="border-t pt-3">
											<div className="flex justify-between gap-3 font-semibold">
												<span>Estimated Net</span>
												<span>
													{formatCurrency(
														Math.max(
															Number(formState.quantity || 0) * Number(formState.unitPrice || 0) -
																Number(formState.discountAmount || 0),
															0
														)
													)}
												</span>
											</div>
										</div>
									</div>
								</div>
							</div>
							{formError ? <div className="text-destructive mt-4 text-sm">{formError}</div> : null}
						</div>

						<DialogFooter className="border-t px-6 py-4">
							<Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
								Cancel
							</Button>
							<Button
								type="button"
								onClick={submitForm}
								disabled={createMutation.isPending || updateMutation.isPending}
							>
								{formMode === "edit" ? "Save Draft" : "Create Draft"}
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
								<div className="rounded-lg border bg-white p-4">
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
			</div>
		</PsmsModulePage>
	)
}
