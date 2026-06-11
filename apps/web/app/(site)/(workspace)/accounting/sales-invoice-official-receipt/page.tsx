"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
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
	useSalesInvoicePreviewQuery,
	useSalesInvoicesQuery,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"

const moduleSlug = "sales-invoice-official-receipt"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusTabs = ["all", "draft", "posted", "paid", "partially_paid", "voided", "refunded"]

function formatCurrency(value: string | number) {
	const amount = Number(value)
	return `PHP ${Number.isFinite(amount) ? amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}`
}

function formatDate(value: string | null) {
	if (!value) return "-"
	return value
}

function statusChipClass(status: string) {
	if (["paid", "posted"].includes(status)) return "bg-emerald-100 text-emerald-700"
	if (["draft", "partially_paid"].includes(status)) return "bg-amber-100 text-amber-700"
	if (["voided", "refunded", "cancelled"].includes(status)) return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

type DraftFormState = {
	companyId: string
	branchId: string
	terminalId: string
	customerId: string
	transactionDate: string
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
	transactionDate: new Date().toISOString().slice(0, 10),
	productServiceId: "",
	description: "",
	quantity: "1",
	unitPrice: "0",
	discountAmount: "0",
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

	useEffect(() => {
		const first = invoicesQuery.data?.[0]
		if (!first || formState.companyId) return
		const firstLine = first.lineItems[0]
		setFormState(prev => ({
			...prev,
			companyId: first.companyId,
			branchId: String(first.branchId),
			terminalId: String(first.terminalId),
			customerId: String(first.customerId ?? ""),
			productServiceId: String(firstLine?.productServiceId ?? ""),
			description: firstLine?.description ?? "",
			unitPrice: firstLine?.unitPrice ?? prev.unitPrice,
			discountAmount: firstLine?.discountAmount ?? prev.discountAmount,
		}))
	}, [invoicesQuery.data, formState.companyId])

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
			<PsmsModulePage title={accountingModule.title} description={accountingModule.description} breadcrumbs={breadcrumbs}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage title={accountingModule.title} description={accountingModule.description} breadcrumbs={breadcrumbs}>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const invoices = invoicesQuery.data ?? []
	const postedCount = invoices.filter(invoice => ["posted", "paid"].includes(invoice.status)).length
	const draftCount = invoices.filter(invoice => invoice.status === "draft").length
	const totalSales = invoices.reduce((sum, invoice) => sum + Number(invoice.netAmount), 0)
	const totalBalance = invoices.reduce((sum, invoice) => sum + Number(invoice.balanceDue), 0)

	async function handleCreateDraft() {
		setFormError(null)
		if (!formState.companyId || !formState.branchId || !formState.terminalId || !formState.customerId) {
			setFormError("Company, branch, terminal, and customer are required.")
			return
		}
		if (!formState.productServiceId) {
			setFormError("Product/Service ID is required.")
			return
		}

		try {
			await createMutation.mutateAsync({
				companyId: formState.companyId,
				branchId: Number(formState.branchId),
				terminalId: Number(formState.terminalId),
				customerId: Number(formState.customerId),
				transactionDate: formState.transactionDate,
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
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Total Sales</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totalSales)}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Outstanding</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totalBalance)}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Posted/Paid</div>
						<div className="mt-1 text-lg font-semibold">{postedCount}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Drafts</div>
						<div className="mt-1 text-lg font-semibold">{draftCount}</div>
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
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
							<Button type="button" onClick={() => setIsCreateOpen(prev => !prev)}>
								Add Sales Invoice / OR
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[980px] text-sm">
							<thead>
								<tr className="border-b bg-muted/60 text-left">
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
											<div className="text-muted-foreground text-xs">{invoice.invoiceNo ?? "-"}</div>
										</td>
										<td className="px-3 py-3 align-top">{formatDate(invoice.transactionDate)}</td>
										<td className="px-3 py-3 align-top">{invoice.customerId ?? "-"}</td>
										<td className="px-3 py-3 align-top">{formatCurrency(invoice.netAmount)}</td>
										<td className="px-3 py-3 align-top">{formatCurrency(invoice.balanceDue)}</td>
										<td className="px-3 py-3 align-top">
											<span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${statusChipClass(invoice.status)}`}>
												{invoice.status}
											</span>
										</td>
										<td className="px-3 py-3 align-top">
											<div className="flex flex-wrap gap-2">
												{invoice.status === "draft" ? (
													<Button type="button" size="sm" onClick={() => handlePost(invoice.id)} disabled={postMutation.isPending}>
														Post
													</Button>
												) : null}
												<Button type="button" size="sm" variant="outline" onClick={() => setPreviewId(invoice.id)}>
													Preview
												</Button>
											</div>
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

				{isCreateOpen ? (
					<div className="rounded-lg border bg-white p-4">
						<h3 className="text-sm font-semibold">Invoice Details</h3>
						<div className="mt-3 grid gap-3 md:grid-cols-3">
							<Input value={formState.companyId} onChange={event => setFormState(prev => ({ ...prev, companyId: event.target.value }))} placeholder="Company ID" />
							<Input value={formState.branchId} onChange={event => setFormState(prev => ({ ...prev, branchId: event.target.value }))} placeholder="Branch ID" />
							<Input value={formState.terminalId} onChange={event => setFormState(prev => ({ ...prev, terminalId: event.target.value }))} placeholder="Terminal ID" />
							<Input value={formState.customerId} onChange={event => setFormState(prev => ({ ...prev, customerId: event.target.value }))} placeholder="Customer ID" />
							<Input value={formState.transactionDate} onChange={event => setFormState(prev => ({ ...prev, transactionDate: event.target.value }))} placeholder="Transaction Date (YYYY-MM-DD)" />
						</div>

						<h3 className="mt-5 text-sm font-semibold">Line Items</h3>
						<div className="mt-3 grid gap-3 md:grid-cols-3">
							<Input value={formState.productServiceId} onChange={event => setFormState(prev => ({ ...prev, productServiceId: event.target.value }))} placeholder="Product/Service ID" />
							<Input value={formState.description} onChange={event => setFormState(prev => ({ ...prev, description: event.target.value }))} placeholder="Description" />
							<Input value={formState.quantity} onChange={event => setFormState(prev => ({ ...prev, quantity: event.target.value }))} placeholder="Quantity" />
							<Input value={formState.unitPrice} onChange={event => setFormState(prev => ({ ...prev, unitPrice: event.target.value }))} placeholder="Unit Price" />
							<Input value={formState.discountAmount} onChange={event => setFormState(prev => ({ ...prev, discountAmount: event.target.value }))} placeholder="Discount Amount" />
						</div>

						<h3 className="mt-5 text-sm font-semibold">Document Preview</h3>
						<div className="text-muted-foreground mt-2 text-sm">
							The posted invoice will generate compliant OR/SI numbers from terminal receipt sequences.
						</div>

						{formError ? <div className="mt-3 text-sm text-rose-600">{formError}</div> : null}

						<div className="mt-4 flex flex-wrap gap-2">
							<Button type="button" onClick={handleCreateDraft} disabled={createMutation.isPending}>
								Create Sales Invoice / OR
							</Button>
							<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
								Cancel
							</Button>
						</div>
					</div>
				) : null}

				{previewId ? (
					<div className="rounded-lg border bg-white p-4">
						<div className="flex items-center justify-between">
							<h3 className="text-sm font-semibold">Receipt Preview</h3>
							<Button type="button" size="sm" variant="outline" onClick={() => setPreviewId(null)}>
								Close
							</Button>
						</div>
						{previewQuery.isLoading ? <div className="text-muted-foreground mt-3 text-sm">Loading preview...</div> : null}
						{previewQuery.data ? (
							<div className="mt-3 grid gap-2 text-sm">
								<div className="font-semibold">{previewQuery.data.documentLabel}</div>
								<div>{previewQuery.data.taxpayerName}</div>
								<div>{previewQuery.data.branchName} - {previewQuery.data.branchAddress}</div>
								<div>OR: {previewQuery.data.receiptNo}</div>
								<div>SI: {previewQuery.data.invoiceNo ?? "-"}</div>
								<div>Total: {formatCurrency(previewQuery.data.summary.grandTotal)}</div>
								<div>Balance Due: {formatCurrency(previewQuery.data.summary.balanceDue)}</div>
							</div>
						) : null}
					</div>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
