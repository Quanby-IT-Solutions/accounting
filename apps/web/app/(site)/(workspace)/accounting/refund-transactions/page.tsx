"use client"

import { useState } from "react"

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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { AdjustmentDocumentActions } from "@/features/adjustment-documents/components/adjustment-document-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useApproveRefundTransactionMutation,
	usePostRefundTransactionMutation,
	useRefundTransactionQuery,
	useRefundTransactionsQuery,
	useRejectRefundTransactionMutation,
	useRequestRefundTransactionMutation,
} from "@/features/refund-transactions/api/use-refund-transactions"

import {
	ComplianceCallout,
	ComplianceDialogContent,
	ComplianceError,
	ComplianceField,
	ComplianceSection,
} from "../components/compliance-dialog"
import { RecordPagination, useRecordPagination } from "../components/record-pagination"
import { TableSkeletonRows } from "../components/table-skeleton-rows"

const moduleSlug = "refund-transactions"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!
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
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [formState, setFormState] = useState<FormState>(EMPTY_FORM)

	const listInput = { search: search.trim() || undefined }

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
		adjustmentDocumentId: null,
		adjustmentDocumentNo: null,
		originalNetAmount: String(row.grossRefund ?? "0"),
		refundableBalance: String(row.grossRefund ?? "0"),
		notes: row.notes ?? null,
		createdAt: new Date().toISOString(),
		refundedAt: new Date(0).toISOString(),
	}))

	const rows = liveRefunds.length > 0 ? liveRefunds : fallbackRows
	const rowPagination = useRecordPagination(rows, search)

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
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">Live API</Badge>
					<Badge variant="outline">{rows.length} records</Badge>
					<Button type="button" onClick={() => setIsCreateOpen(true)}>
						Add Refund Transactions
					</Button>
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
						<div className="flex w-full gap-2 md:max-w-xl">
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${accountingModule.shortTitle.toLowerCase()} records`}
							/>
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
									<th className="px-3 py-2 font-semibold">VAT Refund</th>
									<th className="px-3 py-2 font-semibold">Tender Refund</th>
									<th className="px-3 py-2 font-semibold">Linked Return</th>
									<th className="px-3 py-2 font-semibold">Approval</th>
									<th className="px-3 py-2 font-semibold">Posting</th>
									<th className="px-3 py-2 font-semibold">Adjustment Document</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{refundsQuery.isLoading ? (
									<TableSkeletonRows columnCount={14} rowCount={rowPagination.pageSize} />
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
												<td className="px-3 py-3 align-top font-medium">
													{item.adjustmentDocumentNo ?? "After posting"}
												</td>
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
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={14}>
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
					<ComplianceDialogContent
						code="REF / TENDER"
						title="Request Refund Transaction"
						description="Document the approved cash or tender outflow and preserve its link to the original paid invoice."
						tone="caution"
						steps={["Select paid sale", "Verify tender", "Approve & post"]}
						footer={
							<>
								<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
									Cancel
								</Button>
								<Button type="button" onClick={handleRequest} disabled={requestMutation.isPending}>
									Create Refund Request
								</Button>
							</>
						}
					>
						<div className="space-y-4">
							<ComplianceCallout tone="caution">
								Refunds require an existing posted customer payment. Use Sales Return when the
								invoice is still unpaid.
							</ComplianceCallout>
							<ComplianceSection
								title="Original payment"
								description="Identify the paid sale and explain why funds are being returned."
							>
								<div className="grid gap-4 md:grid-cols-2">
									<ComplianceField htmlFor="refund-invoice-id" label="Sales Invoice ID" required>
										<Input
											id="refund-invoice-id"
											value={formState.salesInvoiceId}
											onChange={event =>
												setFormState(prev => ({ ...prev, salesInvoiceId: event.target.value }))
											}
											placeholder="e.g. 58"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="refund-reason" label="Refund Reason" required>
										<Input
											id="refund-reason"
											value={formState.refundReason}
											onChange={event =>
												setFormState(prev => ({ ...prev, refundReason: event.target.value }))
											}
											placeholder="Reason visible to approver"
										/>
									</ComplianceField>
								</div>
							</ComplianceSection>
							<ComplianceSection
								title="Tender and tax effect"
								description="Record the exact tender being reversed and the VAT portion included in the refund."
							>
								<div className="grid gap-4 md:grid-cols-2">
									<ComplianceField htmlFor="refund-method" label="Refund Method" required>
										<Select
											value={formState.refundMethod}
											onValueChange={value =>
												setFormState(prev => ({ ...prev, refundMethod: value ?? "cash" }))
											}
										>
											<SelectTrigger id="refund-method" className="h-9 w-full">
												<SelectValue placeholder="Choose tender" />
											</SelectTrigger>
											<SelectContent>
												{REFUND_METHODS.map(method => (
													<SelectItem key={method} value={method}>
														{method.replaceAll("_", " ")}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</ComplianceField>
									<ComplianceField htmlFor="refund-amount" label="Refund Amount" required>
										<Input
											id="refund-amount"
											value={formState.refundAmount}
											onChange={event =>
												setFormState(prev => ({ ...prev, refundAmount: event.target.value }))
											}
											placeholder="0.00"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="refund-vat" label="VAT Refund" hint="Optional">
										<Input
											id="refund-vat"
											value={formState.outputVatAmount}
											onChange={event =>
												setFormState(prev => ({ ...prev, outputVatAmount: event.target.value }))
											}
											placeholder="0.00"
										/>
									</ComplianceField>
									<ComplianceField
										htmlFor="refund-return-ref"
										label="Linked Return Reference"
										hint="Optional"
									>
										<Input
											id="refund-return-ref"
											value={formState.linkedReturnRef}
											onChange={event =>
												setFormState(prev => ({ ...prev, linkedReturnRef: event.target.value }))
											}
											placeholder="RET-YYYY-######"
										/>
									</ComplianceField>
									<ComplianceField
										htmlFor="refund-notes"
										label="Internal Notes"
										className="md:col-span-2"
									>
										<Input
											id="refund-notes"
											value={formState.notes}
											onChange={event =>
												setFormState(prev => ({ ...prev, notes: event.target.value }))
											}
											placeholder="Supporting context"
										/>
									</ComplianceField>
								</div>
							</ComplianceSection>
						</div>
						<ComplianceError message={formError} />
					</ComplianceDialogContent>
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
									<div className="text-muted-foreground text-xs">Refund Journal Ref</div>
									<div className="font-medium">{detail.reversalJournalRef ?? "-"}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Adjustment Document</div>
									<div className="font-medium">
										{detail.adjustmentDocumentNo ?? "Created after posting"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Refund Amount</div>
									<div className="font-medium">{formatCurrency(detail.refundAmount)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">VAT Refund</div>
									<div className="font-medium">{formatCurrency(detail.outputVatAmount)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Tender Refund</div>
									<div className="font-medium">{formatCurrency(detail.tenderReversalAmount)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Refundable Balance</div>
									<div className="font-medium">{formatCurrency(detail.refundableBalance)}</div>
								</div>
							</div>
						) : null}
						<DialogFooter>
							<AdjustmentDocumentActions documentId={detail?.adjustmentDocumentId} />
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
