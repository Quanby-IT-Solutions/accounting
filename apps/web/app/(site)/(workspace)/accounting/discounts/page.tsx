"use client"

import { useEffect, useMemo, useState } from "react"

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
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { useCascadeDeleteController } from "@/features/cascade-delete/components/cascade-delete-dialog"
import {
	useApproveDiscountMutation,
	useCreateDiscountMutation,
	useDiscountQuery,
	useDiscountsQuery,
	useRejectDiscountMutation,
	useReverseDiscountMutation,
	useUpdateDiscountMutation,
} from "@/features/discounts/api/use-discounts"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { AccountingRecordLoadError } from "../components/accounting-record-load-error"
import {
	ComplianceDialogContent,
	ComplianceError,
	ComplianceField,
	ComplianceSection,
} from "../components/compliance-dialog"
import { RecordPagination, useRecordPagination } from "../components/record-pagination"

const moduleSlug = "discounts"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)
const statusTabs = ["all", "pending_approval", "applied", "reversed"] as const
const discountPolicyDescription =
	"Capture source-backed statutory discounts and the beneficiary evidence required for BIR sales reports."
const discountTypeOptions = [
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
] as const
const qualifiedIdRequiredDiscountTypes = discountTypeOptions
const discountTypeLabels: Record<(typeof discountTypeOptions)[number], string> = {
	senior_citizen: "Senior Citizen - 20% Discount + VAT Exemption",
	pwd: "PWD - 20% Discount + VAT Exemption",
	national_athlete_coach: "National Athlete / Coach statutory discount",
	solo_parent: "Solo Parent statutory discount",
}

type FormState = {
	salesInvoiceId: string
	discountType: (typeof discountTypeOptions)[number]
	rate: string
	amount: string
	beneficiaryName: string
	beneficiaryIdNo: string
	referenceNo: string
	beneficiaryEvidence: string
	discountBasis: string
	notes: string
}

const EMPTY_FORM: FormState = {
	salesInvoiceId: "",
	discountType: "senior_citizen",
	rate: "0.2000",
	amount: "",
	beneficiaryName: "",
	beneficiaryIdNo: "",
	referenceNo: "",
	beneficiaryEvidence: "",
	discountBasis: "",
	notes: "",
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

function normalizeDiscountType(value: string | null | undefined): FormState["discountType"] {
	return discountTypeOptions.includes(value as FormState["discountType"])
		? (value as FormState["discountType"])
		: "senior_citizen"
}

function discountTypeLabel(value: string) {
	return discountTypeLabels[normalizeDiscountType(value)]
}

export default function DiscountsPage() {
	const cascadeDelete = useCascadeDeleteController()
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<(typeof statusTabs)[number]>("all")
	const [isModalOpen, setIsModalOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	const [formState, setFormState] = useState<FormState>(EMPTY_FORM)

	const listInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			status: statusFilter === "all" ? undefined : statusFilter,
		}),
		[search, statusFilter]
	)

	const discountsQuery = useDiscountsQuery(listInput)
	const detailQuery = useDiscountQuery(selectedId, typeof selectedId === "number")
	const createMutation = useCreateDiscountMutation()
	const updateMutation = useUpdateDiscountMutation()
	const approveMutation = useApproveDiscountMutation()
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

	useEffect(() => {
		if (formState.salesInvoiceId || isModalOpen) return
		const first = discounts[0]
		if (!first) return
		setFormState(prev => ({
			...prev,
			salesInvoiceId: String(first.salesInvoiceId),
			discountType: normalizeDiscountType(first.discountType),
			rate: first.rate,
			amount: first.amount,
			beneficiaryName: first.beneficiaryName ?? "",
			beneficiaryIdNo: first.beneficiaryIdNo ?? "",
			referenceNo: first.referenceNo ?? "",
			beneficiaryEvidence: first.beneficiaryEvidence ?? "",
			discountBasis: first.discountBasis ?? "",
		}))
	}, [discounts, formState.salesInvoiceId, isModalOpen])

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

	function openCreateModal() {
		setFormError(null)
		setEditingId(null)
		setFormState({ ...EMPTY_FORM })
		setIsModalOpen(true)
	}

	function openEditModal(id: number) {
		const discount = discounts.find(row => row.id === id)
		if (!discount) return
		setFormError(null)
		setEditingId(id)
		setFormState({
			salesInvoiceId: String(discount.salesInvoiceId),
			discountType: normalizeDiscountType(discount.discountType),
			rate: discount.rate,
			amount: discount.amount,
			beneficiaryName: discount.beneficiaryName ?? "",
			beneficiaryIdNo: discount.beneficiaryIdNo ?? "",
			referenceNo: discount.referenceNo ?? "",
			beneficiaryEvidence: discount.beneficiaryEvidence ?? "",
			discountBasis: discount.discountBasis ?? "",
			notes: discount.notes ?? "",
		})
		setIsModalOpen(true)
	}

	async function handleSubmit() {
		setFormError(null)
		if (!formState.discountType) {
			setFormError("Discount type is required.")
			return
		}
		if (!formState.rate.trim() && !formState.amount.trim()) {
			setFormError("Either rate or amount is required.")
			return
		}
		if (parseNumeric(formState.rate) < 0 || parseNumeric(formState.amount) < 0) {
			setFormError("Rate and amount cannot be negative.")
			return
		}
		if (
			qualifiedIdRequiredDiscountTypes.includes(
				formState.discountType as (typeof qualifiedIdRequiredDiscountTypes)[number]
			) &&
			!formState.beneficiaryIdNo.trim()
		) {
			setFormError("Qualified discounts require an ID/reference number.")
			return
		}

		try {
			if (editingId) {
				await updateMutation.mutateAsync({
					id: editingId,
					rate: formState.rate.trim() || undefined,
					amount: formState.amount.trim() || undefined,
					beneficiaryName: formState.beneficiaryName.trim(),
					beneficiaryIdNo: formState.beneficiaryIdNo.trim(),
					referenceNo: formState.referenceNo.trim(),
					beneficiaryEvidence: formState.beneficiaryEvidence.trim(),
					discountBasis: formState.discountBasis.trim(),
					notes: formState.notes.trim(),
				})
			} else {
				if (!formState.salesInvoiceId.trim()) {
					setFormError("Sales Invoice ID is required.")
					return
				}
				await createMutation.mutateAsync({
					salesInvoiceId: Number(formState.salesInvoiceId),
					discountType: formState.discountType,
					rate: formState.rate.trim() || undefined,
					amount: formState.amount.trim() || undefined,
					beneficiaryName: formState.beneficiaryName.trim() || undefined,
					beneficiaryIdNo: formState.beneficiaryIdNo.trim() || undefined,
					referenceNo: formState.referenceNo.trim() || undefined,
					beneficiaryEvidence: formState.beneficiaryEvidence.trim() || undefined,
					discountBasis: formState.discountBasis.trim() || undefined,
					notes: formState.notes.trim() || undefined,
				})
			}

			setIsModalOpen(false)
			setEditingId(null)
			setFormState(EMPTY_FORM)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to save discount.")
		}
	}

	async function handleApprove(id: number) {
		await approveMutation.mutateAsync({ id })
	}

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
					<Button type="button" onClick={openCreateModal}>
						Add Discounts
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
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
											<div className="text-muted-foreground text-xs">
												20% discount + VAT exemption
											</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{discount.saleReference}</div>
											<div className="text-muted-foreground text-xs">{discount.receiptNo}</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{discount.customerName ?? "-"}</div>
										</td>
										<td className="px-3 py-3 align-top">{discount.rate}</td>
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
												onDelete={row =>
													cascadeDelete.open({
														entityType: "sales_discount",
														id: String(row.id),
													})
												}
												onEdit={
													discount.status === "pending_approval"
														? row => openEditModal(row.id)
														: undefined
												}
												customActions={[
													...(discount.status === "pending_approval"
														? [
																{
																	label: "Approve",
																	onClick: (row: typeof discount) => handleApprove(row.id),
																},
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

				<Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
					<ComplianceDialogContent
						code="DISC / STATUTORY"
						title={editingId ? "Edit Discount" : "Create Discount"}
						description={
							editingId
								? "Update the qualified-beneficiary details before approval and posting."
								: "Capture the statutory benefit, validate the beneficiary, and route the adjustment to approval and the canonical ledger."
						}
						steps={["Select invoice", "Verify benefit", "Approve & post"]}
						footer={
							<>
								<Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
									Cancel
								</Button>
								<Button
									type="button"
									onClick={handleSubmit}
									disabled={createMutation.isPending || updateMutation.isPending}
								>
									{editingId ? "Update Discount" : "Create Discount"}
								</Button>
							</>
						}
					>
						<div className="space-y-4">
							<ComplianceSection
								title="Source transaction"
								description="Choose the posted sale and the statutory discount classification."
							>
								<div className="grid gap-4 md:grid-cols-2">
									<ComplianceField htmlFor="discount-invoice-id" label="Sales Invoice ID" required>
										<Input
											id="discount-invoice-id"
											value={formState.salesInvoiceId}
											onChange={event =>
												setFormState(prev => ({ ...prev, salesInvoiceId: event.target.value }))
											}
											placeholder="e.g. 58"
											disabled={Boolean(editingId)}
										/>
									</ComplianceField>
									<ComplianceField htmlFor="discount-type" label="Discount Type" required>
										<Select
											value={formState.discountType}
											onValueChange={value =>
												setFormState(prev => ({
													...prev,
													discountType: normalizeDiscountType(value),
												}))
											}
											disabled={Boolean(editingId)}
										>
											<SelectTrigger id="discount-type" className="h-9 w-full">
												<SelectValue placeholder="Select discount type" />
											</SelectTrigger>
											<SelectContent>
												{discountTypeOptions.map(type => (
													<SelectItem key={type} value={type}>
														{discountTypeLabels[type]}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</ComplianceField>
								</div>
							</ComplianceSection>

							<ComplianceSection
								title="Benefit and beneficiary"
								description="Document the statutory rate, amount, and qualified person exactly as presented."
							>
								<div className="grid gap-4 md:grid-cols-2">
									<ComplianceField htmlFor="discount-rate" label="Rate" hint="Decimal format">
										<Input
											id="discount-rate"
											value={formState.rate}
											onChange={event =>
												setFormState(prev => ({ ...prev, rate: event.target.value }))
											}
											placeholder="0.2000"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="discount-amount" label="Discount Amount" required>
										<Input
											id="discount-amount"
											value={formState.amount}
											onChange={event =>
												setFormState(prev => ({ ...prev, amount: event.target.value }))
											}
											placeholder="0.00"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="discount-beneficiary" label="Beneficiary Name" required>
										<Input
											id="discount-beneficiary"
											value={formState.beneficiaryName}
											onChange={event =>
												setFormState(prev => ({ ...prev, beneficiaryName: event.target.value }))
											}
											placeholder="Name on qualified ID"
										/>
									</ComplianceField>
									<ComplianceField
										htmlFor="discount-beneficiary-id"
										label="Beneficiary ID / Reference"
										required
									>
										<Input
											id="discount-beneficiary-id"
											value={formState.beneficiaryIdNo}
											onChange={event =>
												setFormState(prev => ({ ...prev, beneficiaryIdNo: event.target.value }))
											}
											placeholder="Statutory beneficiary ID number"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="discount-reference" label="Approval / Reference No.">
										<Input
											id="discount-reference"
											value={formState.referenceNo}
											onChange={event =>
												setFormState(prev => ({ ...prev, referenceNo: event.target.value }))
											}
											placeholder="Optional reference"
										/>
									</ComplianceField>
									<ComplianceField
										htmlFor="discount-beneficiary-evidence"
										label="Eligibility evidence"
										hint="Card, certificate, or registry evidence"
									>
										<Input
											id="discount-beneficiary-evidence"
											value={formState.beneficiaryEvidence}
											onChange={event =>
												setFormState(prev => ({ ...prev, beneficiaryEvidence: event.target.value }))
											}
											placeholder="e.g. PSC/OSCA certificate reference"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="discount-basis" label="Discount basis">
										<Input
											id="discount-basis"
											value={formState.discountBasis}
											onChange={event =>
												setFormState(prev => ({ ...prev, discountBasis: event.target.value }))
											}
											placeholder="Legal basis or approved program"
										/>
									</ComplianceField>
									<ComplianceField htmlFor="discount-notes" label="Notes">
										<Input
											id="discount-notes"
											value={formState.notes}
											onChange={event =>
												setFormState(prev => ({ ...prev, notes: event.target.value }))
											}
											placeholder="Internal notes"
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
								<div>Benefit: 20% discount + VAT exemption</div>
								<div>Rate: {detail.rate}</div>
								<div>Amount: {formatCurrency(detail.amount)}</div>
								<div>VAT Impact: {formatCurrency(detail.vatImpactAmount)}</div>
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
				{cascadeDelete.dialog}
			</div>
		</PsmsModulePage>
	)
}
