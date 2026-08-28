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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { AdjustmentDocumentActions } from "@/features/adjustment-documents/components/adjustment-document-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useApproveVoidTransactionMutation,
	usePostVoidTransactionMutation,
	useRejectVoidTransactionMutation,
	useRequestVoidTransactionMutation,
	useVoidTransactionQuery,
	useVoidTransactionsQuery,
} from "@/features/void-transactions/api/use-void-transactions"

import {
	ComplianceCallout,
	ComplianceDialogContent,
	ComplianceError,
	ComplianceField,
	ComplianceSection,
} from "../components/compliance-dialog"
import { RecordPagination, useRecordPagination } from "../components/record-pagination"
import { TableSkeletonRows } from "../components/table-skeleton-rows"

const moduleSlug = "void-transactions"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!
type FormState = {
	salesInvoiceId: string
	voidReason: string
	notes: string
}

const EMPTY_FORM: FormState = {
	salesInvoiceId: "1",
	voidReason: "",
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

export default function VoidTransactionsPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [formState, setFormState] = useState<FormState>(EMPTY_FORM)

	const listInput = { search: search.trim() || undefined }

	const voidsQuery = useVoidTransactionsQuery(listInput)
	const detailQuery = useVoidTransactionQuery(selectedId, typeof selectedId === "number")
	const requestMutation = useRequestVoidTransactionMutation()
	const approveMutation = useApproveVoidTransactionMutation()
	const rejectMutation = useRejectVoidTransactionMutation()
	const postMutation = usePostVoidTransactionMutation()

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	const liveVoids = voidsQuery.data ?? []
	const fallbackRows = accountingModule.defaultRows.map((row, index) => ({
		id: -(index + 1),
		voidNo: row.voidNo ?? `VOID-SAMPLE-${String(index + 1).padStart(3, "0")}`,
		salesInvoiceId: Number(row.originalTransactionId ?? 1),
		originalReceiptNo: row.originalReceiptNo ?? row.originalORNo ?? "OR-SAMPLE-000001",
		originalSaleReference: row.originalSale ?? row.originalTransactionId ?? "TXN-SAMPLE-000001",
		terminalId: Number(row.terminalId ?? 1),
		branchId: Number(row.branchId ?? 1),
		voidReason: row.voidReason ?? "Sample seeded row",
		requestedById: row.requestedBy ?? null,
		approvedById: row.approvedBy ?? null,
		approvalStatus: String(row.status || "pending").toLowerCase() as
			| "pending"
			| "approved"
			| "rejected"
			| "posted",
		reversalJournalEntryId: null,
		reversalJournalRef: row.reversalJournalRef ?? null,
		adjustmentDocumentId: null,
		adjustmentDocumentNo: null,
		originalNetAmount: String(row.amount || row.originalAmount || "0"),
		notes: row.notes ?? "Sample seeded record",
		createdAt: new Date().toISOString(),
		voidedAt: new Date(0).toISOString(),
	}))

	const rows = liveVoids.length > 0 ? liveVoids : fallbackRows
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

	const selectedVoid = selectedId !== null ? rows.find(item => item.id === selectedId) : null
	const detail = detailQuery.data ?? selectedVoid
	const pendingCount = rows.filter(item => item.approvalStatus === "pending").length
	const approvedCount = rows.filter(item => item.approvalStatus === "approved").length
	const rejectedCount = rows.filter(item => item.approvalStatus === "rejected").length
	const postedCount = rows.filter(item => item.approvalStatus === "posted").length

	async function handleRequest() {
		setFormError(null)
		if (!formState.salesInvoiceId.trim()) {
			setFormError("Original Sales Invoice ID is required.")
			return
		}
		if (!formState.voidReason.trim()) {
			setFormError("Void reason is required.")
			return
		}

		try {
			await requestMutation.mutateAsync({
				salesInvoiceId: Number(formState.salesInvoiceId),
				voidReason: formState.voidReason.trim(),
				notes: formState.notes.trim() || undefined,
			})
			setIsCreateOpen(false)
			setFormState(EMPTY_FORM)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to request void transaction.")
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
						Add Void Transactions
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
						<table className="w-full min-w-[1220px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Void Ref</th>
									<th className="px-3 py-2 font-semibold">Original Receipt</th>
									<th className="px-3 py-2 font-semibold">Original Sale</th>
									<th className="px-3 py-2 font-semibold">Terminal / Branch</th>
									<th className="px-3 py-2 font-semibold">Reason</th>
									<th className="px-3 py-2 font-semibold">Requested By</th>
									<th className="px-3 py-2 font-semibold">Approved By</th>
									<th className="px-3 py-2 font-semibold">Void Timestamp</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Reversal Journal</th>
									<th className="px-3 py-2 font-semibold">Adjustment Document</th>
									<th className="px-3 py-2 font-semibold">Notes</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{voidsQuery.isLoading ? (
									<TableSkeletonRows columnCount={13} rowCount={rowPagination.pageSize} />
								) : (
									rowPagination.pageItems.map(item => {
										const isLive = item.id > 0
										return (
											<tr key={item.id} className="border-b last:border-0">
												<td className="px-3 py-3 align-top">
													<div className="font-medium">{item.voidNo}</div>
													<div className="text-muted-foreground text-xs">
														Invoice #{item.salesInvoiceId}
													</div>
												</td>
												<td className="px-3 py-3 align-top">{item.originalReceiptNo}</td>
												<td className="px-3 py-3 align-top">{item.originalSaleReference}</td>
												<td className="px-3 py-3 align-top">
													<div>Terminal {item.terminalId}</div>
													<div className="text-muted-foreground text-xs">
														Branch {item.branchId}
													</div>
												</td>
												<td className="px-3 py-3 align-top">{item.voidReason}</td>
												<td className="px-3 py-3 align-top">{item.requestedById ?? "-"}</td>
												<td className="px-3 py-3 align-top">{item.approvedById ?? "-"}</td>
												<td className="px-3 py-3 align-top">
													{item.approvalStatus === "posted" ? formatDateTime(item.voidedAt) : "-"}
												</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(item.approvalStatus)}`}
													>
														{item.approvalStatus}
													</span>
												</td>
												<td className="px-3 py-3 align-top">{item.reversalJournalRef ?? "-"}</td>
												<td className="px-3 py-3 align-top font-medium">
													{item.adjustmentDocumentNo ?? "After posting"}
												</td>
												<td className="px-3 py-3 align-top">
													<div>{item.notes ?? "-"}</div>
													<div className="text-muted-foreground text-xs">
														{formatCurrency(item.originalNetAmount)}
													</div>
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
								{!voidsQuery.isLoading && rows.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={13}>
											No void records match current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
					<RecordPagination {...rowPagination} itemLabel="void records" />
				</div>

				<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
					<ComplianceDialogContent
						code="VOID / REVERSAL"
						title="Request Void Transaction"
						description="Start a controlled reversal for a posted sales invoice. The original record remains immutable and fully traceable."
						tone="critical"
						steps={["Identify sale", "Approve request", "Post reversal"]}
						footer={
							<>
								<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
									Cancel
								</Button>
								<Button type="button" onClick={handleRequest} disabled={requestMutation.isPending}>
									Create Void Request
								</Button>
							</>
						}
					>
						<div className="space-y-4">
							<ComplianceCallout tone="critical">
								Voiding never deletes the invoice. Approval creates a linked reversing journal and a
								negative Sales Book effect.
							</ComplianceCallout>
							<ComplianceSection
								title="Original transaction"
								description="Reference the exact posted invoice that must be reversed."
							>
								<ComplianceField htmlFor="void-invoice-id" label="Sales Invoice ID" required>
									<Input
										id="void-invoice-id"
										value={formState.salesInvoiceId}
										onChange={event =>
											setFormState(prev => ({ ...prev, salesInvoiceId: event.target.value }))
										}
										placeholder="e.g. 58"
									/>
								</ComplianceField>
							</ComplianceSection>
							<ComplianceSection
								title="Reason and audit note"
								description="Use a specific reason that an approver can validate later."
							>
								<div className="grid gap-4 md:grid-cols-2">
									<ComplianceField htmlFor="void-reason" label="Void Reason" required>
										<Input
											id="void-reason"
											value={formState.voidReason}
											onChange={event =>
												setFormState(prev => ({ ...prev, voidReason: event.target.value }))
											}
											placeholder="Why this sale must be reversed"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="void-notes" label="Internal Notes">
										<Input
											id="void-notes"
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
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>Void Transaction Detail</DialogTitle>
							<DialogDescription>View the selected void transaction record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isLoading && !detail ? (
							<p className="text-muted-foreground mt-2 text-sm">Loading detail...</p>
						) : null}
						{detail ? (
							<div className="mt-3 grid gap-3 md:grid-cols-3">
								<div>
									<div className="text-muted-foreground text-xs">Void Reference</div>
									<div className="font-medium">{detail.voidNo}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Original Receipt</div>
									<div className="font-medium">{detail.originalReceiptNo}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Reversal Journal Ref</div>
									<div className="font-medium">{detail.reversalJournalRef ?? "-"}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Adjustment Document</div>
									<div className="font-medium">
										{detail.adjustmentDocumentNo ?? "Created after posting"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Status</div>
									<div className="font-medium">{detail.approvalStatus}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Void Timestamp</div>
									<div className="font-medium">{formatDateTime(detail.voidedAt)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Amount</div>
									<div className="font-medium">{formatCurrency(detail.originalNetAmount)}</div>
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
