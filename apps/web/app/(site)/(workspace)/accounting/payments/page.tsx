"use client"

import { useMemo, useState } from "react"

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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useCreatePaymentMutation,
	usePaymentQuery,
	usePaymentsQuery,
	useReversePaymentMutation,
} from "@/features/payments/api/use-payments"

const moduleSlug = "payments"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusTabs = ["all", "posted", "reversed"] as const
const tenderTypes = [
	"cash",
	"card",
	"bank_transfer",
	"ewallet",
	"check",
	"mixed_tender",
	"on_account",
] as const

type FormState = {
	salesInvoiceId: string
	tenderType: (typeof tenderTypes)[number]
	amountTendered: string
	amountApplied: string
	referenceNo: string
	bankName: string
	notes: string
}

const EMPTY_FORM: FormState = {
	salesInvoiceId: "1",
	tenderType: "cash",
	amountTendered: "",
	amountApplied: "",
	referenceNo: "",
	bankName: "",
	notes: "",
}

function parseNumeric(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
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
	return new Date(value).toLocaleString("en-PH")
}

function getStatusChipClass(status: string) {
	if (status === "posted") return "bg-emerald-100 text-emerald-700"
	if (status === "reversed") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

export default function PaymentsPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<(typeof statusTabs)[number]>("all")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [formState, setFormState] = useState<FormState>(EMPTY_FORM)

	const listInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			status: statusFilter === "all" ? undefined : statusFilter,
		}),
		[search, statusFilter]
	)

	const paymentsQuery = usePaymentsQuery(listInput)
	const detailQuery = usePaymentQuery(selectedId, typeof selectedId === "number")
	const createMutation = useCreatePaymentMutation()
	const reverseMutation = useReversePaymentMutation()

	if (!accountingModule) return null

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
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const payments = paymentsQuery.data ?? []
	const selectedPayment =
		selectedId !== null ? payments.find(payment => payment.id === selectedId) : null
	const detail = detailQuery.data ?? selectedPayment
	const postedCount = payments.filter(payment => payment.status === "posted").length
	const reversedCount = payments.filter(payment => payment.status === "reversed").length
	const totalApplied = payments.reduce(
		(sum, payment) => sum + parseNumeric(payment.amountApplied),
		0
	)
	const totalChange = payments.reduce((sum, payment) => sum + parseNumeric(payment.changeAmount), 0)

	async function handleCreate() {
		setFormError(null)
		if (!formState.salesInvoiceId.trim()) {
			setFormError("Source Sales Invoice ID is required.")
			return
		}
		if (!formState.tenderType) {
			setFormError("Tender type is required.")
			return
		}
		if (parseNumeric(formState.amountTendered) <= 0) {
			setFormError("Amount tendered must be greater than zero.")
			return
		}

		try {
			await createMutation.mutateAsync({
				salesInvoiceId: Number(formState.salesInvoiceId),
				tenderType: formState.tenderType,
				amountTendered: formState.amountTendered,
				amountApplied: formState.amountApplied.trim() || undefined,
				referenceNo: formState.referenceNo.trim() || undefined,
				bankName: formState.bankName.trim() || undefined,
				notes: formState.notes.trim() || undefined,
			})
			setIsCreateOpen(false)
			setFormState(EMPTY_FORM)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create payment.")
		}
	}

	async function handleReverse(id: number) {
		await reverseMutation.mutateAsync({ id, reason: "UI reversal flow" })
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">Live API</Badge>
					<Badge variant="outline">{payments.length} records</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Total Applied</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totalApplied)}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Total Change</div>
						<div className="mt-1 text-lg font-semibold">{formatCurrency(totalChange)}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Posted</div>
						<div className="mt-1 text-lg font-semibold">{postedCount}</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground text-xs">Reversed</div>
						<div className="mt-1 text-lg font-semibold">{reversedCount}</div>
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
								placeholder={`Search ${accountingModule.shortTitle.toLowerCase()} records`}
							/>
							<Button type="button" onClick={() => setIsCreateOpen(true)}>
								Add Payments
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[1220px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Payment</th>
									<th className="px-3 py-2 font-semibold">Sale / Invoice Ref</th>
									<th className="px-3 py-2 font-semibold">Customer</th>
									<th className="px-3 py-2 font-semibold">Tender Type</th>
									<th className="px-3 py-2 font-semibold">Amount Tendered</th>
									<th className="px-3 py-2 font-semibold">Amount Applied</th>
									<th className="px-3 py-2 font-semibold">Change</th>
									<th className="px-3 py-2 font-semibold">Balance Due</th>
									<th className="px-3 py-2 font-semibold">Bank / Reference</th>
									<th className="px-3 py-2 font-semibold">Terminal / Branch</th>
									<th className="px-3 py-2 font-semibold">Reconciliation</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{payments.map(payment => (
									<tr key={payment.id} className="border-b last:border-0">
										<td className="px-3 py-3 align-top">
											<div className="font-medium">{payment.paymentCode}</div>
											<div className="text-muted-foreground text-xs">
												{formatDateTime(payment.createdAt)}
											</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{payment.saleReference}</div>
											<div className="text-muted-foreground text-xs">{payment.receiptNo}</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{payment.customerName ?? "-"}</div>
											<div className="text-muted-foreground text-xs">
												ID {payment.customerId ?? "-"}
											</div>
										</td>
										<td className="px-3 py-3 align-top">{payment.tenderType}</td>
										<td className="px-3 py-3 align-top">
											{formatCurrency(payment.amountTendered)}
										</td>
										<td className="px-3 py-3 align-top">{formatCurrency(payment.amountApplied)}</td>
										<td className="px-3 py-3 align-top">{formatCurrency(payment.changeAmount)}</td>
										<td className="px-3 py-3 align-top">
											{formatCurrency(payment.balanceDueAfter)}
										</td>
										<td className="px-3 py-3 align-top">
											<div>{payment.bankName ?? "-"}</div>
											<div className="text-muted-foreground text-xs">
												{payment.referenceNo ?? "-"}
											</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>Terminal {payment.terminalId}</div>
											<div className="text-muted-foreground text-xs">Branch {payment.branchId}</div>
										</td>
										<td className="px-3 py-3 align-top">{payment.reconciliationStatus}</td>
										<td className="px-3 py-3 align-top">
											<span
												className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(payment.status)}`}
											>
												{payment.status}
											</span>
										</td>
										<td className="px-3 py-3 text-right align-top">
											<DataTableRowActions
												row={payment}
												onView={row => setSelectedId(row.id)}
												customActions={
													payment.status === "posted"
														? [
																{
																	label: "Reverse",
																	onClick: row => handleReverse(row.id),
																},
															]
														: []
												}
											/>
										</td>
									</tr>
								))}
								{payments.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={13}>
											No payment records match current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
				</div>

				<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>Record Payment</DialogTitle>
							<DialogDescription>
								Add a payment and apply it to a sales invoice or official receipt.
							</DialogDescription>
						</DialogHeader>
						<div className="mt-3 grid gap-3 md:grid-cols-3">
							<Input
								value={formState.salesInvoiceId}
								onChange={event =>
									setFormState(prev => ({ ...prev, salesInvoiceId: event.target.value }))
								}
								placeholder="Sales Invoice ID"
							/>
							<Input
								value={formState.tenderType}
								onChange={event =>
									setFormState(prev => ({
										...prev,
										tenderType: event.target.value as FormState["tenderType"],
									}))
								}
								placeholder={`Tender Type (${tenderTypes.join(", ")})`}
							/>
							<Input
								value={formState.amountTendered}
								onChange={event =>
									setFormState(prev => ({ ...prev, amountTendered: event.target.value }))
								}
								placeholder="Amount Tendered"
							/>
							<Input
								value={formState.amountApplied}
								onChange={event =>
									setFormState(prev => ({ ...prev, amountApplied: event.target.value }))
								}
								placeholder="Amount Applied (optional)"
							/>
							<Input
								value={formState.referenceNo}
								onChange={event =>
									setFormState(prev => ({ ...prev, referenceNo: event.target.value }))
								}
								placeholder="Bank/Reference Number"
							/>
							<Input
								value={formState.bankName}
								onChange={event =>
									setFormState(prev => ({ ...prev, bankName: event.target.value }))
								}
								placeholder="Bank / Provider"
							/>
							<Input
								value={formState.notes}
								onChange={event => setFormState(prev => ({ ...prev, notes: event.target.value }))}
								placeholder="Notes"
							/>
						</div>
						{formError ? <div className="mt-3 text-sm text-rose-600">{formError}</div> : null}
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
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>Payment Detail</DialogTitle>
							<DialogDescription>View the selected payment record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isLoading && !detail ? (
							<div className="text-muted-foreground mt-3 text-sm">Loading...</div>
						) : null}
						{detail ? (
							<div className="mt-3 grid gap-2 text-sm md:grid-cols-2">
								<div>Payment Code: {detail.paymentCode}</div>
								<div>Status: {detail.status}</div>
								<div>Sale Ref: {detail.saleReference}</div>
								<div>Receipt No: {detail.receiptNo}</div>
								<div>Tender Type: {detail.tenderType}</div>
								<div>Reconciliation: {detail.reconciliationStatus}</div>
								<div>Amount Tendered: {formatCurrency(detail.amountTendered)}</div>
								<div>Amount Applied: {formatCurrency(detail.amountApplied)}</div>
								<div>Change: {formatCurrency(detail.changeAmount)}</div>
								<div>Balance Due: {formatCurrency(detail.balanceDueAfter)}</div>
								<div>Reference: {detail.referenceNo ?? "-"}</div>
								<div>Bank: {detail.bankName ?? "-"}</div>
								<div>Terminal: {detail.terminalId}</div>
								<div>Branch: {detail.branchId}</div>
								<div>Created At: {formatDateTime(detail.createdAt)}</div>
								<div>Notes: {detail.notes ?? "-"}</div>
							</div>
						) : null}
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setSelectedId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</div>
		</PsmsModulePage>
	)
}
