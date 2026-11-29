"use client"

import { useMemo, useState } from "react"
import Link from "next/link"

import { formatInvoiceDiscountRate } from "@repo/contracts/receipt-template"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import {
	useDiscountQuery,
	useDiscountsQuery,
	useRejectDiscountMutation,
	useReverseDiscountMutation,
} from "@/features/discounts/api/use-discounts"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { AccountingRecordLoadError } from "../components/accounting-record-load-error"
import { RecordPagination, useRecordPagination } from "../components/record-pagination"

const moduleSlug = "discounts"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusTabs = ["all", "pending_approval", "applied", "reversed"] as const
const discountPolicyDescription =
	"Review recorded discount history. Enter ordinary discounts or verify item-based statutory benefits on Sales Invoices."
const discountTypeLabels: Record<string, string> = {
	senior_citizen: "Senior Citizen",
	pwd: "PWD",
	national_athlete_coach: "National Athlete / Coach",
	solo_parent: "Solo Parent",
}

function parseNumeric(value: string | undefined) {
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
	const normalized = status.trim().toLowerCase()

	if (["applied", "approved", "paid", "posted"].includes(normalized)) {
		return "bg-primary/10 text-primary"
	}
	if (["pending_approval", "draft", "queued"].includes(normalized)) {
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	}
	if (["reversed", "voided", "refunded", "failed", "archived"].includes(normalized)) {
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	}

	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function discountTypeLabel(value: string) {
	return discountTypeLabels[value] ?? value.replaceAll("_", " ")
}

export default function DiscountsPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<(typeof statusTabs)[number]>("all")
	const [selectedId, setSelectedId] = useState<number | null>(null)

	const listInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			status: statusFilter === "all" ? undefined : statusFilter,
		}),
		[search, statusFilter]
	)

	const discountsQuery = useDiscountsQuery(listInput)
	const detailQuery = useDiscountQuery(selectedId, typeof selectedId === "number")
	const rejectMutation = useRejectDiscountMutation()
	const reverseMutation = useReverseDiscountMutation()

	const discounts = discountsQuery.data ?? []
	const discountPagination = useRecordPagination(
		discounts,
		`${search}|${statusFilter}|${discounts.length}`
	)
	const selectedDiscount =
		selectedId !== null ? discounts.find(discount => discount.id === selectedId) : null
	const detail = detailQuery.data ?? selectedDiscount

	if (!accountingModule) {
		return null
	}

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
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
				description={discountPolicyDescription}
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
				description={discountPolicyDescription}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	if (discountsQuery.isError) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={discountPolicyDescription}
				breadcrumbs={breadcrumbs}
			>
				<AccountingRecordLoadError
					title="discounts"
					error={discountsQuery.error}
					isRetrying={discountsQuery.isFetching}
					onRetry={() => discountsQuery.refetch()}
				/>
			</PsmsModulePage>
		)
	}

	const pendingCount = discounts.filter(discount => discount.status === "pending_approval").length
	const appliedCount = discounts.filter(discount => discount.status === "applied").length
	const reversedCount = discounts.filter(discount => discount.status === "reversed").length
	const totalAmount = discounts.reduce((sum, discount) => sum + parseNumeric(discount.amount), 0)

	async function handleReject(id: number) {
		await rejectMutation.mutateAsync({ id })
		if (selectedId === id) setSelectedId(null)
	}

	async function handleReverse(id: number) {
		await reverseMutation.mutateAsync({ id })
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={discountPolicyDescription}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Button nativeButton={false} render={<Link href="/accounting/sales-invoice" />}>
						Open Sales Invoices
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<section
					className="bg-card rounded-lg border p-4 text-sm"
					data-testid="discount-history-guidance"
				>
					<h2 className="font-semibold">New discounts are entered on Sales Invoices</h2>
					<p className="text-muted-foreground mt-1">
						Use ordinary invoice line discounts for regular promotions. Verify statutory benefits by
						item, beneficiary evidence and applicable tax treatment on the invoice. This register
						preserves recorded types, rates and amounts; pending legacy requests can be rejected and
						applied records can be reversed.
					</p>
				</section>
				<FinanceSummaryStrip
					items={[
						{ label: "Total discounts", value: formatCurrency(totalAmount) },
						{ label: "Pending approval", value: pendingCount },
						{ label: "Applied", value: appliedCount },
						{ label: "Reversed", value: reversedCount },
					]}
				/>

				<div className="bg-card min-w-0 rounded-lg border p-4">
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
									{status === "all" ? "All" : status.replaceAll("_", " ")}
								</Button>
							))}
						</div>
						<div className="flex w-full gap-2 md:max-w-xl">
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${accountingModule.shortTitle.toLowerCase()} records`}
							/>
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="w-full min-w-[1100px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Discount Code</th>
									<th className="px-3 py-2 font-semibold">Type</th>
									<th className="px-3 py-2 font-semibold">Sale Ref</th>
									<th className="px-3 py-2 font-semibold">Customer</th>
									<th className="px-3 py-2 font-semibold">Rate</th>
									<th className="px-3 py-2 font-semibold">Amount</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Approval Ref</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{discountPagination.pageItems.map(discount => (
									<tr key={discount.id} className="border-b last:border-0">
										<td className="px-3 py-3 align-top">
											<div className="font-medium">{discount.discountCode}</div>
											<div className="text-muted-foreground text-xs">
												{formatDateTime(discount.createdAt)}
											</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{discountTypeLabel(discount.discountType)}</div>
											<div className="text-muted-foreground text-xs">Recorded discount</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{discount.saleReference}</div>
											<div className="text-muted-foreground text-xs">{discount.receiptNo}</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{discount.customerName ?? "-"}</div>
										</td>
										<td className="px-3 py-3 align-top">
											{formatInvoiceDiscountRate(discount.rate)}
										</td>
										<td className="px-3 py-3 align-top">{formatCurrency(discount.amount)}</td>
										<td className="px-3 py-3 align-top">
											<span
												className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(discount.status)}`}
											>
												{discount.status}
											</span>
										</td>
										<td className="px-3 py-3 align-top">{discount.approvalReference ?? "-"}</td>
										<td className="px-3 py-3 text-right align-top">
											<DataTableRowActions
												row={discount}
												onView={row => setSelectedId(row.id)}
												customActions={[
													...(discount.status === "pending_approval"
														? [
																{
																	label: "Reject",
																	onClick: (row: typeof discount) => handleReject(row.id),
																},
															]
														: []),
													...(discount.status === "applied"
														? [
																{
																	label: "Reverse",
																	onClick: (row: typeof discount) => handleReverse(row.id),
																},
															]
														: []),
												]}
											/>
										</td>
									</tr>
								))}
								{discounts.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={9}>
											No discounts match the current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
					<RecordPagination {...discountPagination} itemLabel="discounts" />
				</div>

				<Dialog open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>Discount Detail</DialogTitle>
							<DialogDescription>View the selected discount record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isLoading && !detail ? (
							<div className="text-muted-foreground mt-3 text-sm">Loading details...</div>
						) : null}
						{detail ? (
							<div className="mt-3 grid gap-2 text-sm md:grid-cols-2">
								<div>Discount Code: {detail.discountCode}</div>
								<div>Status: {detail.status}</div>
								<div>Sale Reference: {detail.saleReference}</div>
								<div>Receipt No: {detail.receiptNo}</div>
								<div>Discount Type: {discountTypeLabel(detail.discountType)}</div>
								<div>Recorded Rate: {formatInvoiceDiscountRate(detail.rate)}</div>
								<div>Amount: {formatCurrency(detail.amount)}</div>
								<div>Recorded VAT Adjustment: {formatCurrency(detail.vatImpactAmount)}</div>
								<div>Customer: {detail.customerName ?? "-"}</div>
								<div>Reference No: {detail.referenceNo ?? "-"}</div>
								<div>Eligibility evidence: {detail.beneficiaryEvidence ?? "-"}</div>
								<div>Discount basis: {detail.discountBasis ?? "-"}</div>
								<div>Approval Ref: {detail.approvalReference ?? "-"}</div>
								<div>Posted Lock: {detail.isPostedLocked ? "Locked" : "Editable"}</div>
								<div>Created At: {formatDateTime(detail.createdAt)}</div>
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
