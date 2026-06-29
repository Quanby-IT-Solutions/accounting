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
	useApproveRefundTransactionMutation,
	usePostRefundTransactionMutation,
	useRefundTransactionQuery,
	useRefundTransactionsQuery,
	useRejectRefundTransactionMutation,
	useRequestRefundTransactionMutation,
} from "@/features/refund-transactions/api/use-refund-transactions"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"
import { TableSkeletonRows } from "../components/table-skeleton-rows"

const moduleSlug = "refund-transactions"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!
const statusTabs = ["all", "pending", "approved", "rejected", "posted"] as const

const REFUND_METHODS = ["cash", "card", "ewallet", "bank_transfer", "check", "credit"] as const

type FormState = {
	salesInvoiceId: string
	refundReason: string
	refundMethod: string
	refundAmount: string
	outputVatAmount: string
	linkedReturnRef: string
	notes: string
}

const EMPTY_FORM: FormState = {
	salesInvoiceId: "1",
	refundReason: "",
	refundMethod: "cash",
	refundAmount: "",
	outputVatAmount: "",
	linkedReturnRef: "",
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
	if (status === "approved") return "bg-sky-100 text-sky-700"
	if (status === "pending") return "bg-amber-100 text-amber-700"
	if (status === "rejected") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

export default function RefundTransactionsPage() {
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
			approvalStatus: statusFilter === "all" ? undefined : statusFilter,
		}),
		[search, statusFilter]
	)

	const refundsQuery = useRefundTransactionsQuery(listInput)
	const detailQuery = useRefundTransactionQuery(selectedId, typeof selectedId === "number")
	const requestMutation = useRequestRefundTransactionMutation()
	const approveMutation = useApproveRefundTransactionMutation()
	const rejectMutation = useRejectRefundTransactionMutation()
	const postMutation = usePostRefundTransactionMutation()

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	const liveRefunds = refundsQuery.data ?? []
	const fallbackRows = accountingModule.defaultRows.map((row, index) => ({
		id: -(index + 1),
		refundNo: row.refundNo ?? `RF-SAMPLE-${String(index + 1).padStart(3, "0")}`,
		salesInvoiceId: Number(row.originalTransactionId ?? 1),
		originalReceiptNo: row.originalOrSi ?? "OR-SAMPLE-000001",
		originalSaleReference: row.originalOrSi ?? row.originalTransactionId ?? "TXN-SAMPLE-000001",
		customerName: row.customer ?? null,
		terminalId: 1,
		branchId: 1,
		refundReason: row.notes ?? "Sample seeded row",
		refundMethod: "cash" as const,
		refundAmount: String(row.grossRefund ?? "0"),
		outputVatAmount: String(row.vatReversal ?? "0"),
		tenderReversalAmount: String(row.grossRefund ?? "0"),
		linkedReturnRef: row.refundLink ?? null,
		requestedById: null,
		approvedById: row.approver ?? null,
		approvalStatus: String(row.status || "pending").toLowerCase() as
			| "pending"
			| "approved"
			| "rejected"
			| "posted",
		postingStatus:
			String(row.status || "").toLowerCase() === "posted"
				? ("posted" as const)
				: ("unposted" as const),
		reversalJournalEntryId: null,
		reversalJournalRef: null,
		originalNetAmount: String(row.grossRefund ?? "0"),
		refundableBalance: String(row.grossRefund ?? "0"),
		notes: row.notes ?? null,
		createdAt: new Date().toISOString(),
		refundedAt: new Date(0).toISOString(),
	}))

	const rows = liveRefunds.length > 0 ? liveRefunds : fallbackRows
	const rowPagination = useRecordPagination(rows, `${search}|${statusFilter}`)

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
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const selectedRefund = selectedId !== null ? rows.find(item => item.id === selectedId) : null
	const detail = detailQuery.data ?? selectedRefund
	const pendingCount = rows.filter(item => item.approvalStatus === "pending").length
	const approvedCount = rows.filter(item => item.approvalStatus === "approved").length
	const rejectedCount = rows.filter(item => item.approvalStatus === "rejected").length
	const postedCount = rows.filter(item => item.approvalStatus === "posted").length

	async function handleRequest() {
		setFormError(null)
		const salesInvoiceId = Number(formState.salesInvoiceId)
		const refundAmount = Number(formState.refundAmount)
		const outputVatAmount = formState.outputVatAmount.trim().length
			? Number(formState.outputVatAmount)
			: undefined

		if (!Number.isInteger(salesInvoiceId) || salesInvoiceId <= 0) {
			setFormError("Original sale is required.")
			return
		}
		if (!formState.refundReason.trim()) {
			setFormError("Refund reason is required.")
			return
		}
		if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
			setFormError("Refund amount must be positive.")
			return
		}
		if (!REFUND_METHODS.includes(formState.refundMethod as (typeof REFUND_METHODS)[number])) {
			setFormError("Refund method is invalid.")
			return
		}
		if (
			outputVatAmount !== undefined &&
			(!Number.isFinite(outputVatAmount) || outputVatAmount < 0)
		) {
			setFormError("VAT reversal must be zero or positive.")
			return
		}

		try {
			await requestMutation.mutateAsync({
				salesInvoiceId,
				refundReason: formState.refundReason.trim(),
				refundMethod: formState.refundMethod as (typeof REFUND_METHODS)[number],
				refundAmount,
				outputVatAmount,
				linkedReturnRef: formState.linkedReturnRef.trim() || undefined,
				notes: formState.notes.trim() || undefined,
			})
			setIsCreateOpen(false)
			setFormState(EMPTY_FORM)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to request refund transaction.")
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
					<Badge variant="outline">{rows.length} records</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Pending</div>
						<div className="mt-1 text-lg font-semibold">{pendingCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Approved</div>
						<div className="mt-1 text-lg font-semibold">{approvedCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Rejected</div>
						<div className="mt-1 text-lg font-semibold">{rejectedCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Posted</div>
						<div className="mt-1 text-lg font-semibold">{postedCount}</div>
					</div>
				</div>

				<div className="bg-background rounded-lg border p-4">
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
								Add Refund Transactions
							</Button>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[1480px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Refund Ref</th>
									<th className="px-3 py-2 font-semibold">Original OR/SI</th>
									<th className="px-3 py-2 font-semibold">Customer</th>
									<th className="px-3 py-2 font-semibold">Terminal / Branch</th>
									<th className="px-3 py-2 font-semibold">Reason</th>
									<th className="px-3 py-2 font-semibold">Refund Method</th>
									<th className="px-3 py-2 font-semibold">Refunded Amount</th>
									<th className="px-3 py-2 font-semibold">VAT Reversal</th>
									<th className="px-3 py-2 font-semibold">Tender Reversal</th>
									<th className="px-3 py-2 font-semibold">Linked Return</th>
									<th className="px-3 py-2 font-semibold">Approval</th>
									<th className="px-3 py-2 font-semibold">Posting</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{refundsQuery.isLoading ? (
									<TableSkeletonRows columnCount={13} rowCount={rowPagination.pageSize} />
								) : (
									rowPagination.pageItems.map(item => {
										const isLive = item.id > 0
										return (
											<tr key={item.id} className="border-b last:border-0">
												<td className="px-3 py-3 align-top">
													<div className="font-medium">{item.refundNo}</div>
													<div className="text-muted-foreground text-xs">
														Invoice #{item.salesInvoiceId}
													</div>
												</td>
												<td className="px-3 py-3 align-top">{item.originalReceiptNo}</td>
												<td className="px-3 py-3 align-top">{item.customerName ?? "-"}</td>
												<td className="px-3 py-3 align-top">
													<div>Terminal {item.terminalId}</div>
													<div className="text-muted-foreground text-xs">
														Branch {item.branchId}
													</div>
												</td>
												<td className="px-3 py-3 align-top">{item.refundReason}</td>
												<td className="px-3 py-3 align-top">{item.refundMethod}</td>
												<td className="px-3 py-3 align-top">{formatCurrency(item.refundAmount)}</td>
												<td className="px-3 py-3 align-top">
													{formatCurrency(item.outputVatAmount)}
												</td>
												<td className="px-3 py-3 align-top">
													{formatCurrency(item.tenderReversalAmount)}
												</td>
												<td className="px-3 py-3 align-top">{item.linkedReturnRef ?? "-"}</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(item.approvalStatus)}`}
													>
														{item.approvalStatus}
													</span>
												</td>
												<td className="px-3 py-3 align-top">{item.postingStatus}</td>
												<td className="px-3 py-3 text-right align-top">
													<DataTableRowActions
														row={item}
														onView={row => setSelectedId(row.id)}
														customActions={[
															...(isLive && item.approvalStatus === "pending"
																? [
																		{
																			label: "Approve",
																			onClick: (row: typeof item) =>
																				approveMutation.mutate({ id: row.id }),
																		},
																		{
																			label: "Reject",
																			onClick: (row: typeof item) =>
																				rejectMutation.mutate({
																					id: row.id,
																					reason: "Rejected from UI",
																				}),
																		},
																	]
																: []),
															...(isLive && item.approvalStatus === "approved"
																? [
																		{
																			label: "Post",
																			onClick: (row: typeof item) =>
																				postMutation.mutate({ id: row.id }),
																		},
																	]
																: []),
														]}
													/>
												</td>
											</tr>
										)
									})
								)}
								{!refundsQuery.isLoading && rows.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={13}>
											No refund records match current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
					<RecordPagination {...rowPagination} itemLabel="refund records" />
				</div>

				<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>Request Refund Transaction</DialogTitle>
							<DialogDescription>
								Create a refund request and route it through approval and posting.
							</DialogDescription>
						</DialogHeader>
						<div className="mt-3 grid gap-3 md:grid-cols-4">
							<Input
								value={formState.salesInvoiceId}
								onChange={event =>
									setFormState(prev => ({ ...prev, salesInvoiceId: event.target.value }))
								}
								placeholder="Sales Invoice ID"
							/>
							<Input
								value={formState.refundReason}
								onChange={event =>
									setFormState(prev => ({ ...prev, refundReason: event.target.value }))
								}
								placeholder="Refund Reason"
							/>
							<Input
								value={formState.refundMethod}
								onChange={event =>
									setFormState(prev => ({ ...prev, refundMethod: event.target.value }))
								}
								placeholder="Refund Method (cash, card, ewallet, bank_transfer, check, credit)"
							/>
							<Input
								value={formState.refundAmount}
								onChange={event =>
									setFormState(prev => ({ ...prev, refundAmount: event.target.value }))
								}
								placeholder="Refund Amount"
							/>
							<Input
								value={formState.outputVatAmount}
								onChange={event =>
									setFormState(prev => ({ ...prev, outputVatAmount: event.target.value }))
								}
								placeholder="VAT Reversal (optional)"
							/>
							<Input
								value={formState.linkedReturnRef}
								onChange={event =>
									setFormState(prev => ({ ...prev, linkedReturnRef: event.target.value }))
								}
								placeholder="Linked Return Ref (optional)"
							/>
							<Input
								value={formState.notes}
								onChange={event => setFormState(prev => ({ ...prev, notes: event.target.value }))}
								placeholder="Notes"
							/>
						</div>
						{formError ? <p className="mt-2 text-sm text-rose-600">{formError}</p> : null}
						<DialogFooter className="mt-3">
							<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
								Cancel
							</Button>
							<Button type="button" onClick={handleRequest} disabled={requestMutation.isPending}>
								Create Refund Request
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
						<DialogHeader>
							<DialogTitle>Refund Transaction Detail</DialogTitle>
							<DialogDescription>View the selected refund transaction record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isLoading && !detail ? (
							<p className="text-muted-foreground mt-2 text-sm">Loading detail...</p>
						) : null}
						{detail ? (
							<div className="mt-3 grid gap-3 md:grid-cols-4">
								<div>
									<div className="text-muted-foreground text-xs">Refund Reference</div>
									<div className="font-medium">{detail.refundNo}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Original Receipt</div>
									<div className="font-medium">{detail.originalReceiptNo}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Refund Method</div>
									<div className="font-medium">{detail.refundMethod}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Linked Return</div>
									<div className="font-medium">{detail.linkedReturnRef ?? "-"}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Approval Status</div>
									<div className="font-medium">{detail.approvalStatus}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Posting Status</div>
									<div className="font-medium">{detail.postingStatus}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Refunded At</div>
									<div className="font-medium">{formatDateTime(detail.refundedAt)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Reversal Journal Ref</div>
									<div className="font-medium">{detail.reversalJournalRef ?? "-"}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Refund Amount</div>
									<div className="font-medium">{formatCurrency(detail.refundAmount)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">VAT Reversal</div>
									<div className="font-medium">{formatCurrency(detail.outputVatAmount)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Tender Reversal</div>
									<div className="font-medium">{formatCurrency(detail.tenderReversalAmount)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Refundable Balance</div>
									<div className="font-medium">{formatCurrency(detail.refundableBalance)}</div>
								</div>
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
