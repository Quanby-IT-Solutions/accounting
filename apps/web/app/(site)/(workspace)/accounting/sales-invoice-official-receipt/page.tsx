"use client"

import { useEffect, useMemo, useState } from "react"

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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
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
	useSalesInvoicesQuery,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { ReceiptDocument } from "@/features/sales-invoice-official-receipt/components/receipt-document"
import {
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
	formatReceiptCurrency,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"

const moduleSlug = "sales-invoice-official-receipt"
const defaultCompanyId = "quanby-company-demo"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusTabs = ["all", "draft", "posted", "paid", "partially_paid", "voided", "refunded"]

function formatCurrency(value: string | number) {
	return formatReceiptCurrency(value)
}

function formatDate(value: string | null) {
	if (!value) return "-"
	return value
}

function parseMoney(value: string) {
	const amount = Number(String(value).replace(/[^\d.-]/g, ""))
	return Number.isFinite(amount) ? amount : 0
}

function statusChipClass(status: string) {
	if (["paid", "posted"].includes(status)) return "bg-chart-2/20 text-chart-2"
	if (["draft", "partially_paid"].includes(status)) return "bg-chart-3/20 text-foreground"
	if (["voided", "refunded", "cancelled"].includes(status)) {
		return "bg-destructive/15 text-destructive"
	}
	return "bg-muted text-muted-foreground"
}

type DraftFormState = {
	companyId: string
	branchId: string
	terminalId: string
	customerId: string
	customerName: string
	transactionDate: string
	salesType: "cash" | "credit"
	productServiceId: string
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
}

const EMPTY_FORM: DraftFormState = {
	companyId: "",
	branchId: "",
	terminalId: "",
	customerId: "",
	customerName: "",
	transactionDate: new Date().toISOString().slice(0, 10),
	salesType: "cash",
	productServiceId: "",
	description: "",
	quantity: "1",
	unitPrice: "0",
	discountAmount: "0",
}

type CustomerOption = {
	id: string
	customerNo: string
	name: string
	type: string
	arStatus: string
	status: string
}

const FALLBACK_CUSTOMERS: CustomerOption[] = [
	{
		id: "1",
		customerNo: "WALK-IN",
		name: "Walk-in Customer",
		type: "Walk-in",
		arStatus: "Cash Only",
		status: "Active",
	},
	{
		id: "2",
		customerNo: "CUST-IND-001",
		name: "Juan dela Cruz",
		type: "Individual",
		arStatus: "Good Standing",
		status: "Active",
	},
	{
		id: "3",
		customerNo: "CUST-CORP-001",
		name: "ABC Trading Corporation",
		type: "Company",
		arStatus: "Good Standing",
		status: "Active",
	},
	{
		id: "4",
		customerNo: "CUST-GOVT-001",
		name: "Department of Finance",
		type: "Government",
		arStatus: "Good Standing",
		status: "Active",
	},
	{
		id: "5",
		customerNo: "CUST-IND-002",
		name: "Maria Santos",
		type: "Individual",
		arStatus: "Watchlist",
		status: "Active",
	},
]

function normalizeLookup(value: string) {
	return value.trim().toLowerCase()
}

function resolveCustomerName(customerId: number | null, customers: CustomerOption[]) {
	if (!customerId) return "-"
	const id = String(customerId)
	return (
		customers.find(customer => customer.id === id)?.name ??
		FALLBACK_CUSTOMERS.find(customer => customer.id === id)?.name ??
		id
	)
}

async function loadCustomerOptions(): Promise<CustomerOption[]> {
	const response = await fetch("/api/v1/customers", { cache: "no-store" })
	if (!response.ok) return []
	const data = (await response.json()) as { records?: Array<Record<string, string>> }
	return (data.records ?? [])
		.filter(record => record.status !== "Archived")
		.map(record => ({
			id: String(record.id ?? ""),
			customerNo: String(record.customerNo ?? ""),
			name: String(record.name ?? ""),
			type: String(record.type ?? ""),
			arStatus: String(record.arStatus ?? ""),
			status: String(record.status ?? ""),
		}))
		.filter(customer => customer.id && customer.name)
}

async function createManualCustomer(name: string) {
	const customerNo = `MAN-${Date.now()}`
	const response = await fetch("/api/v1/customers", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			mode: "create",
			status: "Active",
			customerNo,
			type: "Individual",
			name,
			tin: "",
			email: "",
			phone: "",
			address: "",
			creditLimit: "0.00",
			arStatus: "Cash Only",
			isProtected: "No",
			notes: "Created from Sales Invoice / OR manual customer entry.",
		}),
	})

	if (!response.ok) {
		const data = (await response.json().catch(() => null)) as { message?: string } | null
		throw new Error(data?.message ?? "Failed to create manual customer.")
	}

	const customers = await loadCustomerOptions()
	const created = customers.find(customer => customer.customerNo === customerNo)
	if (!created) throw new Error("Manual customer was saved but could not be reloaded.")
	return { created, customers }
}

export default function SalesInvoiceOfficialReceiptPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState("all")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [previewId, setPreviewId] = useState<number | null>(null)
	const [formState, setFormState] = useState<DraftFormState>(EMPTY_FORM)
	const [formError, setFormError] = useState<string | null>(null)
	const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([])
	const [receiptTemplate, setReceiptTemplate] =
		useState<ReceiptTemplateSettings>(DEFAULT_RECEIPT_TEMPLATE)

	const listInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			status: statusFilter === "all" ? undefined : (statusFilter as never),
		}),
		[search, statusFilter]
	)

	const invoicesQuery = useSalesInvoicesQuery(listInput)
	const createMutation = useCreateSalesInvoiceMutation()
	const postMutation = usePostSalesInvoiceMutation()
	const previewQuery = useSalesInvoicePreviewQuery(previewId, typeof previewId === "number")
	const templateCompanyId =
		formState.companyId.trim() || invoicesQuery.data?.[0]?.companyId || defaultCompanyId
	const templateQuery = useReceiptTemplateQuery(templateCompanyId, !isPending)

	useEffect(() => {
		let isMounted = true
		loadCustomerOptions()
			.then(customers => {
				if (isMounted) setCustomerOptions(customers)
			})
			.catch(() => {
				if (isMounted) setCustomerOptions([])
			})
		return () => {
			isMounted = false
		}
	}, [])

	useEffect(() => {
		if (!templateQuery.data) return
		setReceiptTemplate({
			brandName: templateQuery.data.brandName,
			brandSubtitle: templateQuery.data.brandSubtitle,
			documentTitle: templateQuery.data.documentTitle,
			accentColor: templateQuery.data.accentColor,
			footerHtml: templateQuery.data.footerHtml,
			showVatBreakdown: templateQuery.data.showVatBreakdown,
			showDraftBadge: templateQuery.data.showDraftBadge,
		})
	}, [templateQuery.data])

	useEffect(() => {
		const first = invoicesQuery.data?.[0]
		if (!first || formState.companyId) return
		const firstLine = first.lineItems[0]
		const firstCustomerName = resolveCustomerName(first.customerId, customerOptions)
		setFormState(prev => ({
			...prev,
			companyId: first.companyId,
			branchId: String(first.branchId),
			terminalId: String(first.terminalId),
			customerId: String(first.customerId ?? ""),
			customerName: firstCustomerName === "-" ? "" : firstCustomerName,
			salesType: first.salesType,
			productServiceId: String(firstLine?.productServiceId ?? ""),
			description: firstLine?.description ?? "",
			unitPrice: firstLine?.unitPrice ?? prev.unitPrice,
			discountAmount: firstLine?.discountAmount ?? prev.discountAmount,
		}))
	}, [customerOptions, invoicesQuery.data, formState.companyId])

	if (!accountingModule) {
		return null
	}

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	if (isPending) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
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
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-card rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const invoices = invoicesQuery.data ?? []
	type SalesInvoiceRow = (typeof invoices)[number]
	const postedCount = invoices.filter(invoice => ["posted", "paid"].includes(invoice.status)).length
	const draftCount = invoices.filter(invoice => invoice.status === "draft").length
	const totalSales = invoices.reduce((sum, invoice) => sum + Number(invoice.netAmount), 0)
	const totalBalance = invoices.reduce((sum, invoice) => sum + Number(invoice.balanceDue), 0)
	const customerChoices = customerOptions.length > 0 ? customerOptions : FALLBACK_CUSTOMERS
	const receiptPreview = (() => {
		const quantity = Math.max(0, parseMoney(formState.quantity))
		const unitPrice = Math.max(0, parseMoney(formState.unitPrice))
		const grossAmount = quantity * unitPrice
		const discountAmount = Math.min(Math.max(0, parseMoney(formState.discountAmount)), grossAmount)
		const netAmount = Math.max(0, grossAmount - discountAmount)
		const taxExempt = /vat-?exempt|zero|non-?vat/i.test(formState.description)
		const outputVat = taxExempt ? 0 : netAmount - netAmount / 1.12
		const vatableSales = taxExempt ? 0 : netAmount - outputVat

		return {
			documentNo: "DRAFT-OR-SI",
			companyId: formState.companyId,
			branchId: formState.branchId,
			terminalId: formState.terminalId,
			customerName: formState.customerName || "Walk-in Customer",
			transactionDate: formState.transactionDate,
			salesType: formState.salesType,
			description: formState.description || "Product / Service",
			quantity,
			unitPrice,
			grossAmount,
			discountAmount,
			vatableSales,
			outputVat,
			netAmount,
		} satisfies ReceiptPreviewData
	})()
	const selectedPreviewReceipt = previewQuery.data
		? ({
				documentNo: previewQuery.data.receiptNo || previewQuery.data.invoiceNo || "Receipt",
				companyId: previewQuery.data.taxpayerName,
				branchId: previewQuery.data.branchName,
				terminalId: previewQuery.data.terminalCode,
				customerName: previewQuery.data.customerName || "Walk-in Customer",
				transactionDate: previewQuery.data.transactionDate ?? "",
				salesType: Number(previewQuery.data.summary.balanceDue) > 0 ? "credit" : "cash",
				description: previewQuery.data.lineItems[0]?.description || "Product / Service",
				quantity: parseMoney(previewQuery.data.lineItems[0]?.quantity ?? "1"),
				unitPrice: parseMoney(previewQuery.data.lineItems[0]?.unitPrice ?? "0"),
				grossAmount: parseMoney(previewQuery.data.summary.subtotal),
				discountAmount: parseMoney(previewQuery.data.summary.discountTotal),
				vatableSales: parseMoney(previewQuery.data.summary.vatableSales),
				outputVat: parseMoney(previewQuery.data.summary.outputVat),
				netAmount: parseMoney(previewQuery.data.summary.grandTotal),
			} satisfies ReceiptPreviewData)
		: null
	const selectedInvoice = previewId ? invoices.find(invoice => invoice.id === previewId) : null
	const modalPreviewReceipt =
		selectedPreviewReceipt ?? (selectedInvoice ? buildReceiptFromInvoice(selectedInvoice) : null)

	function openCreateDialog() {
		setFormError(null)
		setIsCreateOpen(true)
	}

	function buildReceiptFromInvoice(invoice: (typeof invoices)[number]): ReceiptPreviewData {
		const firstLine = invoice.lineItems[0]
		const quantity = parseMoney(firstLine?.quantity ?? "1")
		const unitPrice = parseMoney(firstLine?.unitPrice ?? invoice.netAmount)
		return {
			documentNo: invoice.receiptNo || invoice.invoiceNo || invoice.transactionNo,
			companyId: invoice.companyId,
			branchId: String(invoice.branchId),
			terminalId: String(invoice.terminalId),
			customerName: resolveCustomerName(invoice.customerId, customerChoices),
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

	async function resolveCustomerIdForSubmit() {
		const typedName = formState.customerName.trim()
		const selected = customerChoices.find(customer => {
			const normalizedName = normalizeLookup(customer.name)
			const normalizedNo = normalizeLookup(customer.customerNo)
			const normalizedTyped = normalizeLookup(typedName)
			return (
				customer.id === formState.customerId ||
				normalizedName === normalizedTyped ||
				normalizedNo === normalizedTyped
			)
		})

		if (selected) return Number(selected.id)
		if (!typedName) return Number.NaN

		const { created, customers } = await createManualCustomer(typedName)
		setCustomerOptions(customers)
		setFormState(prev => ({ ...prev, customerId: created.id, customerName: created.name }))
		return Number(created.id)
	}

	async function handleCreateDraft() {
		setFormError(null)
		if (!formState.companyId || !formState.branchId || !formState.terminalId) {
			setFormError("Company, branch, and terminal are required.")
			return
		}
		if (!formState.customerName.trim()) {
			setFormError(
				"Customer name is required. Choose from the dropdown or type a new customer name."
			)
			return
		}
		if (!formState.productServiceId) {
			setFormError("Product/Service ID is required.")
			return
		}

		try {
			const customerId = await resolveCustomerIdForSubmit()
			if (!Number.isFinite(customerId) || customerId <= 0) {
				setFormError("Customer could not be resolved.")
				return
			}

			await createMutation.mutateAsync({
				companyId: formState.companyId,
				branchId: Number(formState.branchId),
				terminalId: Number(formState.terminalId),
				customerId,
				transactionDate: formState.transactionDate,
				salesType: formState.salesType,
				lineItems: [
					{
						productServiceId: Number(formState.productServiceId),
						description: formState.description,
						quantity: formState.quantity,
						unitPrice: formState.unitPrice,
						discountAmount: formState.discountAmount,
					},
				],
			})
			setIsCreateOpen(false)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create invoice draft.")
		}
	}

	async function handlePost(id: number) {
		try {
			await postMutation.mutateAsync({ id })
		} catch {
			// Let query state surface updated data; page keeps interaction simple.
		}
	}

	function handlePrintReceipt() {
		const printWindow = window.open("", "_blank", "width=900,height=1100")
		if (!printWindow) {
			setFormError("Allow pop-ups to export the receipt.")
			return
		}
		printWindow.document.open()
		printWindow.document.write(buildReceiptExportHtml(receiptPreview, receiptTemplate))
		printWindow.document.close()
		printWindow.focus()
		window.setTimeout(() => {
			printWindow.print()
		}, 250)
	}

	function handleDownloadReceipt() {
		const html = buildReceiptExportHtml(receiptPreview, receiptTemplate)
		const blob = new Blob([html], { type: "text/html;charset=utf-8" })
		const url = URL.createObjectURL(blob)
		const link = document.createElement("a")
		link.href = url
		link.download = `${receiptPreview.documentNo.toLowerCase()}-${Date.now()}.html`
		document.body.appendChild(link)
		link.click()
		link.remove()
		URL.revokeObjectURL(url)
	}

	function handleExportInvoiceReceipt(
		invoice: (typeof invoices)[number],
		mode: "download" | "pdf"
	) {
		const receipt = buildReceiptFromInvoice(invoice)
		exportReceiptDocument(receipt, mode)
	}

	function exportReceiptDocument(receipt: ReceiptPreviewData, mode: "download" | "pdf") {
		const html = buildReceiptExportHtml(receipt, receiptTemplate)

		if (mode === "pdf") {
			const printWindow = window.open("", "_blank", "width=900,height=1100")
			if (!printWindow) {
				setFormError("Allow pop-ups to export the receipt.")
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
		link.download = `${receipt.documentNo.toLowerCase()}-${Date.now()}.html`
		document.body.appendChild(link)
		link.click()
		link.remove()
		URL.revokeObjectURL(url)
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Live API</Badge>
					<Badge variant="outline">{invoices.length} records</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Total Sales</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totalSales)}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Outstanding</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totalBalance)}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Posted/Paid</div>
						<div className="mt-1 text-lg font-semibold">{postedCount}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Drafts</div>
						<div className="mt-1 text-lg font-semibold">{draftCount}</div>
					</div>
				</div>

				<div className="bg-card rounded-lg border p-4">
					<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
						<div className="flex flex-wrap gap-2">
							{statusTabs.map(status => (
								<Button
									key={status}
									type="button"
									variant={statusFilter === status ? "default" : "outline"}
									size="sm"
									onClick={() => setStatusFilter(status)}
								>
									{status === "all" ? "All" : status}
								</Button>
							))}
						</div>
						<div className="flex w-full gap-2 md:max-w-xl">
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search sales invoice / or records"
							/>
							<Button type="button" onClick={openCreateDialog}>
								Add Sales Invoice / OR
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[980px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Transaction</th>
									<th className="px-3 py-2 font-semibold">OR / SI</th>
									<th className="px-3 py-2 font-semibold">Date</th>
									<th className="px-3 py-2 font-semibold">Customer</th>
									<th className="px-3 py-2 font-semibold">Net</th>
									<th className="px-3 py-2 font-semibold">Balance</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{invoices.map(invoice => (
									<tr key={invoice.id} className="border-b last:border-0">
										<td className="px-3 py-3 align-top">{invoice.transactionNo}</td>
										<td className="px-3 py-3 align-top">
											<div>{invoice.receiptNo}</div>
											<div className="text-muted-foreground text-xs">
												{invoice.invoiceNo ?? "-"}
											</div>
										</td>
										<td className="px-3 py-3 align-top">{formatDate(invoice.transactionDate)}</td>
										<td className="px-3 py-3 align-top">
											{resolveCustomerName(invoice.customerId, customerChoices)}
										</td>
										<td className="px-3 py-3 align-top">{formatCurrency(invoice.netAmount)}</td>
										<td className="px-3 py-3 align-top">{formatCurrency(invoice.balanceDue)}</td>
										<td className="px-3 py-3 align-top">
											<span
												className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${statusChipClass(invoice.status)}`}
											>
												{invoice.status}
											</span>
										</td>
										<td className="px-3 py-3 align-top">
											<DataTableRowActions
												row={invoice}
												onView={(row: SalesInvoiceRow) => setPreviewId(row.id)}
												customActions={[
													{
														label: "Download",
														onClick: (row: SalesInvoiceRow) =>
															handleExportInvoiceReceipt(row, "download"),
													},
													{
														label: "Export PDF",
														onClick: (row: SalesInvoiceRow) =>
															handleExportInvoiceReceipt(row, "pdf"),
													},
													...(invoice.status === "draft"
														? [
																{
																	label: postMutation.isPending ? "Posting..." : "Post",
																	onClick: (row: SalesInvoiceRow) => handlePost(row.id),
																},
															]
														: []),
												]}
											/>
										</td>
									</tr>
								))}
								{invoices.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={8}>
											No records found.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
				</div>

				<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
						<DialogHeader>
							<DialogTitle>Add Sales Invoice / OR</DialogTitle>
							<DialogDescription>
								Create a draft invoice. Choose an existing customer or type a new customer name.
							</DialogDescription>
						</DialogHeader>

						<div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_390px]">
							<div className="grid gap-5">
								<div>
									<h3 className="text-sm font-semibold">Invoice Details</h3>
									<div className="mt-3 grid gap-3 md:grid-cols-2">
										<div className="space-y-2">
											<Label htmlFor="sales-company-id">Company ID</Label>
											<Input
												id="sales-company-id"
												value={formState.companyId}
												onChange={event =>
													setFormState(prev => ({ ...prev, companyId: event.target.value }))
												}
												placeholder="Company ID"
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-transaction-date">Transaction Date</Label>
											<Input
												id="sales-transaction-date"
												type="date"
												value={formState.transactionDate}
												onChange={event =>
													setFormState(prev => ({ ...prev, transactionDate: event.target.value }))
												}
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-branch-id">Branch ID</Label>
											<Input
												id="sales-branch-id"
												value={formState.branchId}
												onChange={event =>
													setFormState(prev => ({ ...prev, branchId: event.target.value }))
												}
												placeholder="Branch ID"
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-terminal-id">Terminal ID</Label>
											<Input
												id="sales-terminal-id"
												value={formState.terminalId}
												onChange={event =>
													setFormState(prev => ({ ...prev, terminalId: event.target.value }))
												}
												placeholder="Terminal ID"
											/>
										</div>
										<div className="space-y-2 md:col-span-2">
											<Label htmlFor="sales-customer-name">Customer Name</Label>
											<Input
												id="sales-customer-name"
												list="sales-customer-options"
												value={formState.customerName}
												onChange={event => {
													const nextName = event.target.value
													const matched = customerChoices.find(
														customer => normalizeLookup(customer.name) === normalizeLookup(nextName)
													)
													setFormState(prev => ({
														...prev,
														customerName: nextName,
														customerId: matched?.id ?? "",
													}))
												}}
												placeholder="Select a customer or type a new name"
											/>
											<datalist id="sales-customer-options">
												{customerChoices.map(customer => (
													<option key={customer.id} value={customer.name}>
														{customer.customerNo}
													</option>
												))}
											</datalist>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-type">Sale Type</Label>
											<select
												id="sales-type"
												value={formState.salesType}
												onChange={event =>
													setFormState(prev => ({
														...prev,
														salesType: event.target.value as DraftFormState["salesType"],
													}))
												}
												className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-lg border px-3 text-sm outline-none focus-visible:ring-[3px]"
											>
												<option value="cash">Cash</option>
												<option value="credit">Credit</option>
											</select>
										</div>
									</div>
								</div>

								<div>
									<h3 className="text-sm font-semibold">Line Items</h3>
									<div className="mt-3 grid gap-3 md:grid-cols-2">
										<div className="space-y-2">
											<Label htmlFor="sales-product-id">Product / Service ID</Label>
											<Input
												id="sales-product-id"
												value={formState.productServiceId}
												onChange={event =>
													setFormState(prev => ({ ...prev, productServiceId: event.target.value }))
												}
												placeholder="Product/Service ID"
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-description">Description</Label>
											<Input
												id="sales-description"
												value={formState.description}
												onChange={event =>
													setFormState(prev => ({ ...prev, description: event.target.value }))
												}
												placeholder="Description"
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-quantity">Quantity</Label>
											<Input
												id="sales-quantity"
												value={formState.quantity}
												onChange={event =>
													setFormState(prev => ({ ...prev, quantity: event.target.value }))
												}
												placeholder="Quantity"
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-unit-price">Unit Price</Label>
											<Input
												id="sales-unit-price"
												value={formState.unitPrice}
												onChange={event =>
													setFormState(prev => ({ ...prev, unitPrice: event.target.value }))
												}
												placeholder="Unit Price"
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="sales-discount">Discount Amount</Label>
											<Input
												id="sales-discount"
												value={formState.discountAmount}
												onChange={event =>
													setFormState(prev => ({ ...prev, discountAmount: event.target.value }))
												}
												placeholder="Discount Amount"
											/>
										</div>
									</div>
								</div>

								<div className="bg-muted text-muted-foreground rounded-lg border p-3 text-sm">
									The posted invoice will generate compliant OR/SI numbers from terminal receipt
									sequences.
								</div>

								{formError ? <div className="text-destructive text-sm">{formError}</div> : null}
							</div>

							<aside className="lg:sticky lg:top-0">
								<div className="bg-card overflow-hidden rounded-lg border shadow-sm">
									<div className="bg-muted flex items-center justify-between gap-3 border-b px-4 py-3">
										<div>
											<div className="text-sm font-semibold">Receipt</div>
											<div className="text-muted-foreground text-xs">
												{receiptPreview.documentNo}
											</div>
										</div>
										<div className="flex flex-wrap justify-end gap-2">
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={handleDownloadReceipt}
											>
												Download
											</Button>
											<Button type="button" size="sm" onClick={handlePrintReceipt}>
												Export PDF
											</Button>
										</div>
									</div>

									<div className="bg-accent p-4">
										<ReceiptDocument receipt={receiptPreview} template={receiptTemplate} />
										<div className="mt-3 text-right">
											<a
												href="/accounting/receipt-template"
												className="text-primary text-xs font-medium underline-offset-4 hover:underline"
											>
												Customize template
											</a>
										</div>
									</div>
								</div>
							</aside>
						</div>

						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
								Cancel
							</Button>
							<Button type="button" onClick={handleCreateDraft} disabled={createMutation.isPending}>
								Create Sales Invoice / OR
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={previewId !== null} onOpenChange={open => !open && setPreviewId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
						<DialogHeader>
							<DialogTitle>Receipt Preview</DialogTitle>
							<DialogDescription>
								View the same official receipt document used for downloads and PDF export.
							</DialogDescription>
						</DialogHeader>

						{previewQuery.isLoading && !modalPreviewReceipt ? (
							<div className="text-muted-foreground bg-card rounded-lg border p-6 text-sm">
								Loading preview...
							</div>
						) : null}
						{previewQuery.isError && !modalPreviewReceipt ? (
							<div className="text-destructive bg-card rounded-lg border p-6 text-sm">
								Unable to load receipt preview.
							</div>
						) : null}
						{modalPreviewReceipt ? (
							<div className="bg-accent rounded-lg border p-4">
								<ReceiptDocument receipt={modalPreviewReceipt} template={receiptTemplate} />
							</div>
						) : null}

						<DialogFooter className="gap-2 sm:justify-between">
							<Button type="button" variant="outline" onClick={() => setPreviewId(null)}>
								Close
							</Button>
							{modalPreviewReceipt ? (
								<div className="flex flex-wrap justify-end gap-2">
									<Button
										type="button"
										variant="outline"
										onClick={() => exportReceiptDocument(modalPreviewReceipt, "download")}
									>
										Download
									</Button>
									<Button
										type="button"
										onClick={() => exportReceiptDocument(modalPreviewReceipt, "pdf")}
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
