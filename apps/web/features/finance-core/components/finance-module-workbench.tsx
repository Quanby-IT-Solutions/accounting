"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { WorkflowRibbon } from "@/features/lgu/components/workflow-ribbon"

import {
	useCreateFinanceRecordMutation,
	useDeleteFinanceRecordMutation,
	useFinanceModuleRecordsQuery,
	useSetFinanceStatusMutation,
	useUpdateFinanceRecordMutation,
	type FinanceQuarter,
	type FinanceRecord,
	type FinanceStatus,
} from "../api/use-finance-module"
import {
	FINANCE_FISCAL_YEARS,
	FINANCE_FUND_SOURCES,
	FINANCE_QUARTERS,
	FINANCE_STATUSES,
	type FinanceModuleConfig,
	type FinanceModuleExtraFieldConfig,
} from "../finance-config"

type StatusFilter = (typeof FINANCE_STATUSES)[number]

type FinanceExtraFormState = {
	sourceProposalRef: string
	sourceAllocationRef: string
	linkedPrNo: string
	collectionSource: string
	accountableOffice: string
	linkedFundReleaseRef: string
	linkedPoNo: string
	observationType: string
	linkedExpenditureRef: string
	resolutionStatus: string
}

type FinanceFormState = {
	title: string
	department: string
	departmentId: string
	fiscalYear: string
	preparedBy: string
	preparedByDesignation: string
	reviewedBy: string
	reviewedByDesignation: string
	approvedBy: string
	approvedByDesignation: string
	sourceDocumentType: string
	sourceDocumentNo: string
	remarks: string
} & FinanceExtraFormState

type FinanceLineItemDraft = {
	id: string
	accountCode: string
	particulars: string
	amount: string
	quarter: FinanceQuarter
	fundSource: string
	remarks: string
}

type PlanningPpmpRecord = {
	ppmpNo: string
	endUserUnit: string
	fiscalYear: string
	status: string
}

type PlanningAppItem = {
	id: string
	code: string
	procurementProject: string
	pmoEndUser: string
	sourceOfFunds: string
	estimatedBudgetMooe: string
	estimatedBudgetCo: string
	remarks: string
	ppmpReferenceNo?: string
}

type PlanningAppRecord = {
	appNo: string
	fiscalYear: string
	status: string
	items: PlanningAppItem[]
}

type PlanningLinkRow = {
	key: string
	department: string
	appNo: string | null
	ppmpNos: string[]
	appItems: PlanningAppItem[]
	totalBudget: number
	proposalRef: string | null
	allocationRef: string | null
	allocationStatus: string | null
	fundReleaseRef: string | null
	fundReleaseStatus: string | null
	releasedAmount: number
}

const EMPTY_LINE_ITEM_DRAFT: FinanceLineItemDraft = {
	id: "",
	accountCode: "",
	particulars: "",
	amount: "0",
	quarter: "Full Year",
	fundSource: "General Fund",
	remarks: "",
}

const EMPTY_EXTRA_FORM_STATE: FinanceExtraFormState = {
	sourceProposalRef: "",
	sourceAllocationRef: "",
	linkedPrNo: "",
	collectionSource: "",
	accountableOffice: "",
	linkedFundReleaseRef: "",
	linkedPoNo: "",
	observationType: "",
	linkedExpenditureRef: "",
	resolutionStatus: "",
}

function formatCurrency(value: number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)
}

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function parseCurrencyValue(value: string | number | null | undefined) {
	return Number(value ?? 0) || 0
}

function normalizePlanningDepartmentName(value: string | null | undefined) {
	return (value ?? "")
		.toLowerCase()
		.replace(/\b(division|office|unit|department)\b/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

function departmentNamesMatch(left: string | null | undefined, right: string | null | undefined) {
	const normalizedLeft = normalizePlanningDepartmentName(left)
	const normalizedRight = normalizePlanningDepartmentName(right)
	return normalizedLeft.length > 0 && normalizedLeft === normalizedRight
}

function buildPlanningLineItems(items: PlanningAppItem[], fallbackQuarter: FinanceQuarter = "Full Year") {
	return items.map(item => ({
		id: crypto.randomUUID(),
		accountCode: item.code || "",
		particulars: item.procurementProject,
		amount: (
			parseCurrencyValue(item.estimatedBudgetMooe) + parseCurrencyValue(item.estimatedBudgetCo)
		).toFixed(2),
		quarter: fallbackQuarter,
		fundSource: item.sourceOfFunds || "General Fund",
		remarks: item.ppmpReferenceNo ? `Linked PPMP ${item.ppmpReferenceNo}` : item.remarks || "",
	}))
}

function buildPlanningPrefill(
	module: FinanceModuleConfig,
	row: PlanningLinkRow,
	preparedByName: string,
) {
	const baseForm = buildEmptyForm(module, preparedByName)

	if (module.slug === "budget-proposals") {
		return {
			form: {
				...baseForm,
				title: `Budget Proposal - ${row.department}`,
				department: row.department,
				fiscalYear: row.appItems[0]?.ppmpReferenceNo?.slice(5, 9) ?? baseForm.fiscalYear,
				sourceDocumentType: row.appNo ? "APP" : baseForm.sourceDocumentType,
				sourceDocumentNo: row.appNo ?? "",
				remarks: `Prepared from ${row.ppmpNos.length} consolidated PPMP record${row.ppmpNos.length === 1 ? "" : "s"}${row.appNo ? ` under ${row.appNo}` : ""}.`,
			},
			items: buildPlanningLineItems(row.appItems, "Full Year"),
		}
	}

	if (module.slug === "budget-allocations") {
		return {
			form: {
				...baseForm,
				title: `Budget Allocation - ${row.department}`,
				department: row.department,
				sourceDocumentType: row.appNo ? "APP" : "Budget Proposal",
				sourceDocumentNo: row.appNo ?? row.proposalRef ?? "",
				sourceProposalRef: row.proposalRef ?? "",
				remarks: `Allocation prepared for approved annual budget ${row.appNo ?? "link pending"} and consolidated PPMP coverage.`,
			},
			items: buildPlanningLineItems(row.appItems, "Full Year"),
		}
	}

	return {
		form: {
			...baseForm,
			title: `Fund Release - ${row.department}`,
			department: row.department,
			sourceDocumentType: row.allocationRef ? "Budget Allocation" : row.appNo ? "APP" : baseForm.sourceDocumentType,
			sourceDocumentNo: row.allocationRef ?? row.appNo ?? "",
			sourceAllocationRef: row.allocationRef ?? "",
			remarks: `Fund release prepared for ${row.department} based on approved annual budget and PPMP coverage.`,
		},
		items: buildPlanningLineItems(row.appItems, "Full Year"),
	}
}

function extractName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const name = (user as { name?: unknown }).name
	return typeof name === "string" && name.trim().length > 0 ? name.trim() : null
}

function extractUserId(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("id" in user)) return null
	const id = (user as { id?: unknown }).id
	return typeof id === "string" && id.trim().length > 0 ? id.trim() : null
}

function getErrorMessage(error: unknown) {
	if (error instanceof Error && error.message) return error.message
	return "Something went wrong while saving the record."
}

function updateFinanceFormField<K extends keyof FinanceFormState>(
	setForm: React.Dispatch<React.SetStateAction<FinanceFormState>>,
	key: K,
	value: FinanceFormState[K]
) {
	setForm(prev => ({ ...prev, [key]: value }))
}

function getModuleExtraFieldValues(
	module: FinanceModuleConfig,
	data: Partial<Record<keyof FinanceExtraFormState, string | undefined>>
) {
	return module.extraFields.map(field => ({
		...field,
		value: data[field.key]?.trim() ?? "",
	}))
}

function getModuleSourceLines(module: FinanceModuleConfig, record: FinanceRecord) {
	const sourceLines: string[] = []
	if (record.sourceDocumentType && record.sourceDocumentNo) {
		sourceLines.push(`${record.sourceDocumentType} - ${record.sourceDocumentNo}`)
	}

	for (const field of getModuleExtraFieldValues(module, record)) {
		if (field.value) {
			sourceLines.push(`${field.label}: ${field.value}`)
		}
	}

	return sourceLines
}

function buildEmptyForm(module: FinanceModuleConfig, preparedBy: string): FinanceFormState {
	return {
		title: "",
		department: "",
		departmentId: "",
		fiscalYear: String(new Date().getFullYear()),
		preparedBy,
		preparedByDesignation: module.defaultPreparedDesignation,
		reviewedBy: "",
		reviewedByDesignation: module.defaultReviewedDesignation,
		approvedBy: "",
		approvedByDesignation: module.defaultApprovedDesignation,
		sourceDocumentType: module.sourceDocumentTypes[0] ?? "",
		sourceDocumentNo: "",
		remarks: "",
		...EMPTY_EXTRA_FORM_STATE,
	}
}

function mapRecordToForm(record: FinanceRecord): FinanceFormState {
	return {
		title: record.title,
		department: record.department,
		departmentId: record.departmentId ?? "",
		fiscalYear: record.fiscalYear,
		preparedBy: record.preparedBy,
		preparedByDesignation: record.preparedByDesignation ?? "",
		reviewedBy: record.reviewedBy ?? "",
		reviewedByDesignation: record.reviewedByDesignation ?? "",
		approvedBy: record.approvedBy ?? "",
		approvedByDesignation: record.approvedByDesignation ?? "",
		sourceDocumentType: record.sourceDocumentType ?? "",
		sourceDocumentNo: record.sourceDocumentNo ?? "",
		remarks: record.remarks ?? "",
		sourceProposalRef: record.sourceProposalRef ?? "",
		sourceAllocationRef: record.sourceAllocationRef ?? "",
		linkedPrNo: record.linkedPrNo ?? "",
		collectionSource: record.collectionSource ?? "",
		accountableOffice: record.accountableOffice ?? "",
		linkedFundReleaseRef: record.linkedFundReleaseRef ?? "",
		linkedPoNo: record.linkedPoNo ?? "",
		observationType: record.observationType ?? "",
		linkedExpenditureRef: record.linkedExpenditureRef ?? "",
		resolutionStatus: record.resolutionStatus ?? "",
	}
}

function mapRecordItemsToDraft(record: FinanceRecord): FinanceLineItemDraft[] {
	return record.lineItems.map(item => ({
		id: item.id ?? crypto.randomUUID(),
		accountCode: item.accountCode ?? "",
		particulars: item.particulars,
		amount: item.amount,
		quarter: item.quarter,
		fundSource: item.fundSource,
		remarks: item.remarks ?? "",
	}))
}

function getStatusActions(record: FinanceRecord) {
	if (record.referenceNo.startsWith("BA-")) {
		if (record.status === "For Review") {
			return [{ label: "Release", status: "Released" as const }]
		}
		return []
	}

	if (record.status === "Draft")
		return [{ label: "Submit for Review", status: "For Review" as const }]
	if (record.status === "For Review") {
		return [
			{ label: "Approve", status: "Approved" as const },
			{ label: "Return to Draft", status: "Draft" as const },
		]
	}
	if (record.status === "Approved") {
		return [
			{ label: "Mark Released", status: "Released" as const },
			{ label: "Revise to Draft", status: "Draft" as const },
		]
	}
	if (record.status === "Released") return [{ label: "Mark Audited", status: "Audited" as const }]
	return []
}

function getVisibleStatusTabs(module: FinanceModuleConfig) {
	if (module.slug === "budget-allocations") {
		return ["For Review", "Released"] as const satisfies readonly StatusFilter[]
	}

	return FINANCE_STATUSES
}

function buildFundReleaseDraftFromAllocation(record: FinanceRecord, currentUserId?: string) {
	return {
		title: `Fund Release for ${record.department}`,
		department: record.department,
		departmentId: record.departmentId,
		fiscalYear: record.fiscalYear,
		preparedBy: record.preparedBy,
		preparedByDesignation: record.preparedByDesignation,
		reviewedBy: record.reviewedBy,
		reviewedByDesignation: record.reviewedByDesignation,
		approvedBy: record.approvedBy,
		approvedByDesignation: record.approvedByDesignation,
		sourceDocumentType: "Budget Allocation",
		sourceDocumentNo: record.referenceNo,
		sourceAllocationRef: record.referenceNo,
		linkedPrNo: record.linkedPrNo,
		remarks: `Auto-created from released budget allocation ${record.referenceNo}.`,
		lineItems: record.lineItems.map(item => ({
			accountCode: item.accountCode,
			particulars: item.particulars,
			amount: item.amount,
			quarter: item.quarter,
			fundSource: item.fundSource,
			remarks: item.remarks,
		})),
		createdById: currentUserId,
	}
}

function buildFinanceStory(module: FinanceModuleConfig) {
	return `As the assigned finance owner, I want to prepare and track ${module.title.toLowerCase()} in one document workspace so review, approval, and audit transitions stay visible.`
}

function getFinanceStatusBadgeClass(status: FinanceStatus) {
	if (status === "Approved" || status === "Released" || status === "Audited") {
		return "bg-primary/10 text-primary"
	}

	if (status === "For Review") {
		return "bg-amber-100 text-amber-700"
	}

	return "bg-slate-100 text-slate-700"
}

function FinancePreview({
	module,
	form,
	items,
	referenceNo,
}: {
	module: FinanceModuleConfig
	form: FinanceFormState
	items: FinanceLineItemDraft[]
	referenceNo?: string
}) {
	const total = items.reduce((sum, item) => sum + Number(item.amount || 0), 0)
	const extraFieldValues = getModuleExtraFieldValues(module, form)

	return (
		<div className="rounded-md border bg-white p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">LOCAL GOVERNMENT UNIT</h4>
			<p className="mb-1 text-center text-sm font-semibold">{module.title.toUpperCase()}</p>
			<p className="text-muted-foreground mb-4 text-center text-[11px]">FY {form.fiscalYear}</p>

			<div className="mb-4 space-y-1">
				<p>
					<span className="font-semibold">TITLE:</span> {form.title || "___"}
				</p>
				<p>
					<span className="font-semibold">DEPARTMENT:</span> {form.department || "___"}
				</p>
				<p>
					<span className="font-semibold">SOURCE DOCUMENT:</span>{" "}
					{form.sourceDocumentType && form.sourceDocumentNo
						? `${form.sourceDocumentType} - ${form.sourceDocumentNo}`
						: "___"}
				</p>
				<p>
					<span className="font-semibold">REFERENCE NO.:</span>{" "}
					{referenceNo ? (
						referenceNo
					) : (
						<span className="italic text-slate-600">Auto-generated on save</span>
					)}
				</p>
				{extraFieldValues.map(field => (
					<p key={field.key}>
						<span className="font-semibold">{field.label.toUpperCase()}:</span>{" "}
						{field.value || "___"}
					</p>
				))}
			</div>

			<div className="overflow-x-auto">
				<table className="mb-2 min-w-full border-collapse">
					<thead>
						<tr>
							<th className="border p-1.5 text-left">Account Code</th>
							<th className="border p-1.5 text-left">Particulars</th>
							<th className="border p-1.5 text-right">Amount</th>
							<th className="border p-1.5 text-center">Quarter</th>
							<th className="border p-1.5 text-left">Fund Source</th>
							<th className="border p-1.5 text-left">Remarks</th>
						</tr>
					</thead>
					<tbody>
						{items.map(item => (
							<tr key={`preview-${item.id}`}>
								<td className="border p-1.5">{item.accountCode || "—"}</td>
								<td className="border p-1.5">{item.particulars}</td>
								<td className="border p-1.5 text-right">{formatCurrency(Number(item.amount))}</td>
								<td className="border p-1.5 text-center">{item.quarter}</td>
								<td className="border p-1.5">{item.fundSource}</td>
								<td className="border p-1.5">{item.remarks || "—"}</td>
							</tr>
						))}
						{items.length === 0 && (
							<tr>
								<td className="text-muted-foreground border p-3 text-center" colSpan={6}>
									No line items added yet.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<div className="mt-2 text-right font-bold">TOTAL: {formatCurrency(total)}</div>

			{form.remarks && (
				<div className="mt-3">
					<p>
						<span className="font-semibold">REMARKS:</span> {form.remarks}
					</p>
				</div>
			)}
		</div>
	)
}

function FinanceForm({
	module,
	form,
	setForm,
	items,
	draft,
	setDraft,
	onAddItem,
	onRemoveItem,
	error,
}: {
	module: FinanceModuleConfig
	form: FinanceFormState
	setForm: React.Dispatch<React.SetStateAction<FinanceFormState>>
	items: FinanceLineItemDraft[]
	draft: FinanceLineItemDraft
	setDraft: React.Dispatch<React.SetStateAction<FinanceLineItemDraft>>
	onAddItem: () => void
	onRemoveItem: (id: string) => void
	error: string | null
}) {
	const moduleExtraFields = module.extraFields

	const renderExtraFieldInput = (field: FinanceModuleExtraFieldConfig) => {
		if (field.options && field.options.length > 0) {
			return (
				<select
					value={form[field.key]}
					onChange={event => updateFinanceFormField(setForm, field.key, event.target.value)}
					className="w-full rounded-md border px-3 py-2 text-sm"
				>
					<option value="">Select {field.label}</option>
					{field.options.map(option => (
						<option key={option} value={option}>
							{option}
						</option>
					))}
				</select>
			)
		}

		return (
			<input
				value={form[field.key]}
				onChange={event => updateFinanceFormField(setForm, field.key, event.target.value)}
				placeholder={field.placeholder ?? field.label}
				className="w-full rounded-md border px-3 py-2 text-sm"
			/>
		)
	}

	return (
		<div className="space-y-4">
			<div className="grid gap-3 md:grid-cols-2">
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">TITLE *</label>
					<input
						value={form.title}
						onChange={event => setForm(prev => ({ ...prev, title: event.target.value }))}
						placeholder={`${module.title} title`}
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						DEPARTMENT *
					</label>
					<input
						value={form.department}
						onChange={event => setForm(prev => ({ ...prev, department: event.target.value }))}
						placeholder="Department / Office"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-3">
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						FISCAL YEAR
					</label>
					<select
						value={form.fiscalYear}
						onChange={event => setForm(prev => ({ ...prev, fiscalYear: event.target.value }))}
						className="w-full rounded-md border px-3 py-2 text-sm"
					>
						{FINANCE_FISCAL_YEARS.map(year => (
							<option key={year} value={year}>
								{year}
							</option>
						))}
					</select>
				</div>
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						SOURCE DOCUMENT TYPE
					</label>
					<select
						value={form.sourceDocumentType}
						onChange={event =>
							setForm(prev => ({ ...prev, sourceDocumentType: event.target.value }))
						}
						className="w-full rounded-md border px-3 py-2 text-sm"
					>
						{module.sourceDocumentTypes.map(type => (
							<option key={type} value={type}>
								{type}
							</option>
						))}
					</select>
				</div>
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						SOURCE DOCUMENT NO.
					</label>
					<input
						value={form.sourceDocumentNo}
						onChange={event => setForm(prev => ({ ...prev, sourceDocumentNo: event.target.value }))}
						placeholder="e.g. PR-2026-0001"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
			</div>

			{moduleExtraFields.length > 0 ? (
				<div className="grid gap-3 md:grid-cols-2">
					{moduleExtraFields.map(field => (
						<div key={field.key}>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">
								{field.label}
							</label>
							{renderExtraFieldInput(field)}
							{field.description ? (
								<p className="text-muted-foreground mt-1 text-[11px]">{field.description}</p>
							) : null}
						</div>
					))}
				</div>
			) : null}

			<div className="grid gap-3 md:grid-cols-2">
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						PREPARED BY
					</label>
					<input
						value={form.preparedBy}
						readOnly
						className="w-full rounded-md border bg-slate-50 px-3 py-2 text-sm"
					/>
				</div>
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						PREPARER DESIGNATION
					</label>
					<input
						value={form.preparedByDesignation}
						onChange={event =>
							setForm(prev => ({ ...prev, preparedByDesignation: event.target.value }))
						}
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						REVIEWED BY
					</label>
					<input
						value={form.reviewedBy}
						onChange={event => setForm(prev => ({ ...prev, reviewedBy: event.target.value }))}
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						REVIEWER DESIGNATION
					</label>
					<input
						value={form.reviewedByDesignation}
						onChange={event =>
							setForm(prev => ({ ...prev, reviewedByDesignation: event.target.value }))
						}
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						APPROVED BY
					</label>
					<input
						value={form.approvedBy}
						onChange={event => setForm(prev => ({ ...prev, approvedBy: event.target.value }))}
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div>
					<label className="text-muted-foreground mb-1 block text-xs font-medium">
						APPROVER DESIGNATION
					</label>
					<input
						value={form.approvedByDesignation}
						onChange={event =>
							setForm(prev => ({ ...prev, approvedByDesignation: event.target.value }))
						}
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
			</div>

			<div className="space-y-2 rounded-md border bg-slate-50 p-3">
				<p className="text-xs font-semibold">Line Items</p>
				<div className="overflow-x-auto rounded-md border bg-white">
					<table className="min-w-full border-collapse text-xs">
						<thead className="bg-gray-50">
							<tr>
								<th className="border p-2 text-left">Account Code</th>
								<th className="border p-2 text-left">Particulars</th>
								<th className="border p-2 text-right">Amount</th>
								<th className="border p-2 text-left">Quarter</th>
								<th className="border p-2 text-left">Fund Source</th>
								<th className="border p-2 text-left">Remarks</th>
								<th className="border p-2">Action</th>
							</tr>
						</thead>
						<tbody>
							{items.map(item => (
								<tr key={item.id}>
									<td className="border p-2">{item.accountCode || "—"}</td>
									<td className="border p-2">{item.particulars}</td>
									<td className="border p-2 text-right">{formatCurrency(Number(item.amount))}</td>
									<td className="border p-2">{item.quarter}</td>
									<td className="border p-2">{item.fundSource}</td>
									<td className="border p-2">{item.remarks || "—"}</td>
									<td className="border p-2 text-center">
										<button
											type="button"
											onClick={() => onRemoveItem(item.id)}
											className="rounded border px-2 py-1 text-xs"
										>
											Remove
										</button>
									</td>
								</tr>
							))}
							{items.length === 0 && (
								<tr>
									<td className="text-muted-foreground border p-3 text-center" colSpan={7}>
										No line items added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="grid gap-2 md:grid-cols-3">
					<input
						value={draft.accountCode}
						onChange={event => setDraft(prev => ({ ...prev, accountCode: event.target.value }))}
						placeholder="Account Code"
						className="rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={draft.particulars}
						onChange={event => setDraft(prev => ({ ...prev, particulars: event.target.value }))}
						placeholder="Particulars *"
						className="rounded-md border px-3 py-2 text-sm md:col-span-2"
					/>
				</div>

				<div className="grid gap-2 md:grid-cols-3">
					<input
						type="number"
						min={0}
						value={draft.amount}
						onChange={event => setDraft(prev => ({ ...prev, amount: event.target.value }))}
						placeholder="Amount (₱)"
						className="rounded-md border px-3 py-2 text-sm"
					/>
					<select
						value={draft.quarter}
						onChange={event =>
							setDraft(prev => ({ ...prev, quarter: event.target.value as FinanceQuarter }))
						}
						className="w-full rounded-md border px-3 py-2 text-sm"
					>
						{FINANCE_QUARTERS.map(quarter => (
							<option key={quarter} value={quarter}>
								{quarter}
							</option>
						))}
					</select>
					<select
						value={draft.fundSource}
						onChange={event => setDraft(prev => ({ ...prev, fundSource: event.target.value }))}
						className="w-full rounded-md border px-3 py-2 text-sm"
					>
						{FINANCE_FUND_SOURCES.map(source => (
							<option key={source} value={source}>
								{source}
							</option>
						))}
					</select>
				</div>

				<input
					value={draft.remarks}
					onChange={event => setDraft(prev => ({ ...prev, remarks: event.target.value }))}
					placeholder="Remarks"
					className="w-full rounded-md border px-3 py-2 text-sm"
				/>

				<button
					type="button"
					onClick={onAddItem}
					className="bg-primary rounded-md px-3 py-2 text-sm text-white"
				>
					Add Line Item
				</button>
			</div>

			<textarea
				value={form.remarks}
				onChange={event => setForm(prev => ({ ...prev, remarks: event.target.value }))}
				placeholder="Remarks"
				className="w-full rounded-md border px-3 py-2 text-sm"
				rows={3}
			/>

			{error ? <p className="text-sm text-rose-600">{error}</p> : null}
		</div>
	)
}

export function FinanceModuleWorkbench({ module }: { module: FinanceModuleConfig }) {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const preparedByName = extractName(session?.user) ?? module.defaultPreparedDesignation
	const currentUserId = extractUserId(session?.user) ?? undefined
	const canAccessModule = canAccessAnyCapability(currentRole, [
		`module.finance_core.${module.slug}` as AppCapability,
	])
	const isPlanningLinkedModule =
		module.slug === "budget-proposals" ||
		module.slug === "budget-allocations" ||
		module.slug === "fund-releases"
	const { value: planningPpmpRecords } = useGamCollectionState<PlanningPpmpRecord[]>({
		moduleKey: "enduser-ppmp",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: planningAppRecords } = useGamCollectionState<PlanningAppRecord[]>({
		moduleKey: "enduser-app",
		collectionKey: "rows",
		initialValue: [],
	})

	const [statusFilter, setStatusFilter] = useState<StatusFilter>("All")
	const [search, setSearch] = useState("")
	const [fiscalYear, setFiscalYear] = useState(String(new Date().getFullYear()))
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const queryInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			fiscalYear: fiscalYear || undefined,
		}),
		[search, fiscalYear]
	)

	const { data: records = [], isLoading } = useFinanceModuleRecordsQuery(
		module.contractKey,
		queryInput,
		!isSessionLoading && canAccessModule
	)
	const createMutation = useCreateFinanceRecordMutation(module.contractKey)
	const updateMutation = useUpdateFinanceRecordMutation(module.contractKey)
	const deleteMutation = useDeleteFinanceRecordMutation(module.contractKey)
	const setStatusMutation = useSetFinanceStatusMutation(module.contractKey)
	const fundReleaseRecordsQuery = useFinanceModuleRecordsQuery(
		"fundReleases",
		{ fiscalYear: fiscalYear || undefined },
		!isSessionLoading && canAccessModule
	)
	const budgetProposalRecordsQuery = useFinanceModuleRecordsQuery(
		"budgetProposals",
		{ fiscalYear: fiscalYear || undefined },
		!isSessionLoading && canAccessModule && isPlanningLinkedModule
	)
	const budgetAllocationRecordsQuery = useFinanceModuleRecordsQuery(
		"budgetAllocations",
		{ fiscalYear: fiscalYear || undefined },
		!isSessionLoading && canAccessModule && isPlanningLinkedModule
	)
	const createFundReleaseMutation = useCreateFinanceRecordMutation("fundReleases")
	const setFundReleaseStatusMutation = useSetFinanceStatusMutation("fundReleases")

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [createError, setCreateError] = useState<string | null>(null)
	const [createForm, setCreateForm] = useState<FinanceFormState>(
		buildEmptyForm(module, preparedByName)
	)
	const [createItems, setCreateItems] = useState<FinanceLineItemDraft[]>([])
	const [createDraft, setCreateDraft] = useState<FinanceLineItemDraft>({ ...EMPTY_LINE_ITEM_DRAFT })

	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editError, setEditError] = useState<string | null>(null)
	const [editingRecord, setEditingRecord] = useState<FinanceRecord | null>(null)
	const [editForm, setEditForm] = useState<FinanceFormState>(buildEmptyForm(module, preparedByName))
	const [editItems, setEditItems] = useState<FinanceLineItemDraft[]>([])
	const [editDraft, setEditDraft] = useState<FinanceLineItemDraft>({ ...EMPTY_LINE_ITEM_DRAFT })

	const [viewRecord, setViewRecord] = useState<FinanceRecord | null>(null)

	useEffect(() => {
		setCreateForm(buildEmptyForm(module, preparedByName))
	}, [module, preparedByName])

	useEffect(() => {
		setPage(1)
	}, [statusFilter, search, fiscalYear])

	const totals = useMemo(() => {
		const totalAmount = records.reduce((sum, record) => sum + Number(record.totalAmount), 0)
		const approvedCount = records.filter(record =>
			["Approved", "Released", "Audited"].includes(record.status)
		).length
		return { totalAmount, approvedCount }
	}, [records])

	const planningLinkRows = useMemo(() => {
		if (!isPlanningLinkedModule) return []

		const consolidatedPpmps = planningPpmpRecords.filter(
			record => record.status === "Consolidated" && record.fiscalYear === fiscalYear
		)
		const approvedApps = planningAppRecords.filter(
			record => record.status === "Approved" && record.fiscalYear === fiscalYear
		)
		const proposalRecords =
			module.contractKey === "budgetProposals"
				? records
				: (budgetProposalRecordsQuery.data ?? [])
		const allocationRecords =
			module.contractKey === "budgetAllocations"
				? records
				: (budgetAllocationRecordsQuery.data ?? [])
		const releaseRecords =
			module.contractKey === "fundReleases" ? records : (fundReleaseRecordsQuery.data ?? [])

		const ppmpByDepartment = new Map<string, PlanningPpmpRecord[]>()
		for (const record of consolidatedPpmps) {
			const key = normalizePlanningDepartmentName(record.endUserUnit)
			const current = ppmpByDepartment.get(key) ?? []
			current.push(record)
			ppmpByDepartment.set(key, current)
		}

		const appRowsByDepartment = new Map<
			string,
			{ department: string; appNo: string; appItems: PlanningAppItem[] }
		>()
		for (const appRecord of approvedApps) {
			for (const item of appRecord.items) {
				const key = normalizePlanningDepartmentName(item.pmoEndUser)
				const current = appRowsByDepartment.get(key)
				if (current) {
					current.appItems.push(item)
				} else {
					appRowsByDepartment.set(key, {
						department: item.pmoEndUser,
						appNo: appRecord.appNo,
						appItems: [item],
					})
				}
			}
		}

		const keys = new Set([...ppmpByDepartment.keys(), ...appRowsByDepartment.keys()])

		return [...keys]
			.map(key => {
				const ppmps = ppmpByDepartment.get(key) ?? []
				const appRow = appRowsByDepartment.get(key)
				const department = ppmps[0]?.endUserUnit ?? appRow?.department ?? "Unassigned Department"
				const appNo = appRow?.appNo ?? null
				const proposal = proposalRecords.find(record => {
					if (!departmentNamesMatch(record.department, department)) return false
					if (!appNo) return true
					return record.sourceDocumentNo === appNo || record.sourceDocumentType === "APP"
				})
				const allocation = allocationRecords.find(record => {
					if (!departmentNamesMatch(record.department, department)) return false
					if (!appNo) return true
					return record.sourceDocumentNo === appNo || record.sourceProposalRef === proposal?.referenceNo
				})
				const fundRelease = releaseRecords.find(record => {
					if (allocation?.referenceNo && record.sourceAllocationRef === allocation.referenceNo) return true
					return departmentNamesMatch(record.department, department)
				})

				return {
					key,
					department,
					appNo,
					ppmpNos: ppmps.map(record => record.ppmpNo),
					appItems: appRow?.appItems ?? [],
					totalBudget: (appRow?.appItems ?? []).reduce(
						(sum, item) =>
							sum +
							parseCurrencyValue(item.estimatedBudgetMooe) +
							parseCurrencyValue(item.estimatedBudgetCo),
						0,
					),
					proposalRef: proposal?.referenceNo ?? null,
					allocationRef: allocation?.referenceNo ?? null,
					allocationStatus: allocation?.status ?? null,
					fundReleaseRef: fundRelease?.referenceNo ?? null,
					fundReleaseStatus: fundRelease?.status ?? null,
					releasedAmount: parseCurrencyValue(fundRelease?.totalAmount),
				}
			})
			.filter(row => row.appNo || row.ppmpNos.length > 0)
			.sort((left, right) => left.department.localeCompare(right.department))
	}, [
		budgetAllocationRecordsQuery.data,
		budgetProposalRecordsQuery.data,
		fiscalYear,
		fundReleaseRecordsQuery.data,
		isPlanningLinkedModule,
		module.contractKey,
		planningAppRecords,
		planningPpmpRecords,
		records,
	])

	const filteredRecords = useMemo(() => {
		if (statusFilter === "All") return records
		return records.filter(record => record.status === statusFilter)
	}, [records, statusFilter])
	const visibleStatusTabs = useMemo(() => getVisibleStatusTabs(module), [module])

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	if (isSessionLoading) {
		return (
			<PsmsModulePage title={module.title} description={module.description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessModule) {
		return (
			<PsmsModulePage title={module.title} description={module.description}>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to this LGU finance module.
				</div>
			</PsmsModulePage>
		)
	}

	const addCreateItem = () => {
		if (!createDraft.particulars.trim()) {
			setCreateError("Line item particulars are required.")
			return
		}

		setCreateItems(prev => [...prev, { ...createDraft, id: crypto.randomUUID() }])
		setCreateDraft({ ...EMPTY_LINE_ITEM_DRAFT })
		setCreateError(null)
	}

	const addEditItem = () => {
		if (!editDraft.particulars.trim()) {
			setEditError("Line item particulars are required.")
			return
		}

		setEditItems(prev => [...prev, { ...editDraft, id: crypto.randomUUID() }])
		setEditDraft({ ...EMPTY_LINE_ITEM_DRAFT })
		setEditError(null)
	}

	const submitCreate = async () => {
		if (!createForm.title.trim() || !createForm.department.trim()) {
			setCreateError("Title and department are required.")
			return
		}

		if (createItems.length === 0) {
			setCreateError("Add at least one line item before saving.")
			return
		}

		try {
			await createMutation.mutateAsync({
				...createForm,
				lineItems: createItems.map(item => ({
					accountCode: item.accountCode || undefined,
					particulars: item.particulars,
					amount: item.amount,
					quarter: item.quarter,
					fundSource: item.fundSource,
					remarks: item.remarks || undefined,
				})),
				createdById: currentUserId,
			})
			setCreateForm(buildEmptyForm(module, preparedByName))
			setCreateItems([])
			setCreateDraft({ ...EMPTY_LINE_ITEM_DRAFT })
			setCreateError(null)
			setIsCreateOpen(false)
		} catch (error) {
			setCreateError(getErrorMessage(error))
		}
	}

	const submitEdit = async () => {
		if (!editingRecord) return

		if (!editForm.title.trim() || !editForm.department.trim()) {
			setEditError("Title and department are required.")
			return
		}

		if (editItems.length === 0) {
			setEditError("Add at least one line item before saving.")
			return
		}

		try {
			await updateMutation.mutateAsync({
				id: editingRecord.referenceNo,
				...editForm,
				lineItems: editItems.map(item => ({
					accountCode: item.accountCode || undefined,
					particulars: item.particulars,
					amount: item.amount,
					quarter: item.quarter,
					fundSource: item.fundSource,
					remarks: item.remarks || undefined,
				})),
				updatedById: currentUserId,
			})
			setEditError(null)
			setIsEditOpen(false)
			setEditingRecord(null)
		} catch (error) {
			setEditError(getErrorMessage(error))
		}
	}

	const openEdit = (record: FinanceRecord) => {
		setEditingRecord(record)
		setEditForm(mapRecordToForm(record))
		setEditItems(mapRecordItemsToDraft(record))
		setEditDraft({ ...EMPTY_LINE_ITEM_DRAFT })
		setEditError(null)
		setIsEditOpen(true)
	}

	const changeStatus = async (record: FinanceRecord, nextStatus: FinanceStatus) => {
		try {
			if (module.slug === "budget-allocations" && nextStatus === "Released") {
				const existingFundRelease = (fundReleaseRecordsQuery.data ?? []).find(
					fundRelease => fundRelease.sourceAllocationRef === record.referenceNo
				)

				if (!existingFundRelease) {
					const createdFundRelease = await createFundReleaseMutation.mutateAsync(
						buildFundReleaseDraftFromAllocation(record, currentUserId)
					)
					await setFundReleaseStatusMutation.mutateAsync({
						id: createdFundRelease.referenceNo,
						status: "Released",
						updatedById: currentUserId,
					})
				}
			}

			await setStatusMutation.mutateAsync({
				id: record.referenceNo,
				status: nextStatus,
				updatedById: currentUserId,
			})
		} catch (error) {
			window.alert(getErrorMessage(error))
		}
	}

	const removeRecord = async (record: FinanceRecord) => {
		if (!window.confirm(`Delete ${record.referenceNo}?`)) return

		try {
			await deleteMutation.mutateAsync({ id: record.referenceNo })
		} catch (error) {
			window.alert(getErrorMessage(error))
		}
	}

	const openCreateModal = () => {
		const emptyForm = buildEmptyForm(module, preparedByName)
		const preferredRow =
			planningLinkRows.find(row => {
				if (module.slug === "fund-releases") return Boolean(row.allocationRef)
				if (module.slug === "budget-allocations") return Boolean(row.appNo)
				return true
			}) ?? planningLinkRows[0]

		if (isPlanningLinkedModule && preferredRow) {
			const prefill = buildPlanningPrefill(module, preferredRow, preparedByName)
			setCreateForm(prefill.form)
			setCreateItems(prefill.items)
		} else {
			setCreateForm(emptyForm)
			setCreateItems([])
		}

		setCreateDraft({ ...EMPTY_LINE_ITEM_DRAFT })
		setCreateError(null)
		setIsCreateOpen(true)
	}

	const recordSchemaColumns = [
		"id",
		"referenceNo",
		"title",
		"department",
		"fiscalYear",
		"status",
		"sourceDocumentType",
		"sourceDocumentNo",
		...module.extraFields.map(field => field.key),
		"totalAmount",
		"createdAt",
		"updatedAt",
	]

	const headerContent = (
		<ModuleHeaderActions
			createLabel={`Create ${module.title.slice(0, -1)}`}
			onCreate={openCreateModal}
			storyTitle={`${module.title} User Stories`}
			story={buildFinanceStory(module)}
			regulatoryBasis="Financial TOR finance-core implementation with normalized header/detail records."
			schemaTables={[
				{
					name: `${module.slug.replace(/-/g, "_")}_records`,
					columns: recordSchemaColumns,
				},
				{
					name: `${module.slug.replace(/-/g, "_")}_line_items`,
					columns: [
						"id",
						"recordId",
						"accountCode",
						"particulars",
						"amount",
						"quarter",
						"fundSource",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"Header action opens a document-style create modal with preview.",
				"Metrics, status stepper, and search/filter controls sit above the records table.",
				"Each record supports view, edit, delete, and workflow progression actions.",
			]}
		/>
	)

	return (
		<PsmsModulePage
			title={module.title}
			description={module.description}
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				{!isPlanningLinkedModule ? (
					<WorkflowRibbon
						title="LGU FMS Process Ribbon"
						description="Each finance-core module stays inside the same LGU FMIS process, while individual records still move through Draft, For Review, Approved, Released, and Audited states."
						steps={[
							"Budget Planning and Preparation",
							"Budget Allocation",
							"Fund Release and Disbursement",
							"Revenue Collection",
							"Monitoring and Reporting",
							"Audit and Reconciliation",
							"Year-End Closing and Audit",
						]}
					/>
				) : null}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Records"
						value={records.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={records.filter(record => record.status === "Draft").length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="For Review"
						value={records.filter(record => record.status === "For Review").length}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved / Released / Audited"
						value={totals.approvedCount}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
						<div>
							<h3 className="text-foreground text-sm font-semibold">Finance Records</h3>
							<p className="text-muted-foreground text-xs">
								Track status flow, linked source documents, and total monitored amount.
							</p>
						</div>
						<div className="border-primary/20 bg-primary/5 rounded-lg border px-3 py-2 text-right">
							<p className="text-muted-foreground text-[11px] uppercase tracking-wide">
								Tracked Amount
							</p>
							<p className="text-foreground text-sm font-semibold">
								{formatCurrency(totals.totalAmount)}
							</p>
						</div>
					</div>

					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as StatusFilter)}
							items={visibleStatusTabs.map(status => ({
								value: status,
								label: status,
								count:
									status === "All"
										? records.length
										: records.filter(record => record.status === status).length,
							}))}
						/>
						<div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_180px]">
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${module.title.toLowerCase()} reference, title, department, or source`}
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
							<select
								value={fiscalYear}
								onChange={event => setFiscalYear(event.target.value)}
								className="rounded-md border px-3 py-2 text-sm"
							>
								{FINANCE_FISCAL_YEARS.map(year => (
									<option key={year} value={year}>
										{year}
									</option>
								))}
							</select>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Reference</th>
									<th className="px-3 py-2 text-left">Title / Department</th>
									<th className="px-3 py-2 text-left">Source</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-right">Amount</th>
									<th className="px-3 py-2 text-left">Updated</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isLoading ? (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center text-sm" colSpan={7}>
											Loading records...
										</td>
									</tr>
								) : paginatedRecords.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center text-sm" colSpan={7}>
											No records found for the selected filters.
										</td>
									</tr>
								) : (
									paginatedRecords.map(record => (
										<tr key={record.referenceNo} className="border-b align-top">
											<td className="px-3 py-2 font-medium">
												<div>{record.referenceNo}</div>
												<div className="text-muted-foreground text-xs">FY {record.fiscalYear}</div>
											</td>
											<td className="px-3 py-2">
												<div>{record.title}</div>
												<div className="text-muted-foreground text-xs">{record.department}</div>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												<div className="space-y-1">
													{getModuleSourceLines(module, record).length > 0 ? (
														getModuleSourceLines(module, record).map(line => (
															<div key={`${record.referenceNo}-${line}`}>{line}</div>
														))
													) : (
														<div>—</div>
													)}
												</div>
											</td>
											<td className="px-3 py-2">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs ${getFinanceStatusBadgeClass(record.status)}`}
												>
													{record.status}
												</span>
											</td>
											<td className="px-3 py-2 text-right">
												{formatCurrency(Number(record.totalAmount))}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDateTime(record.updatedAt)}
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={record}
													onView={setViewRecord}
													onEdit={record.status === "Draft" ? openEdit : undefined}
													onDelete={record.status === "Draft" ? removeRecord : undefined}
													customActions={getStatusActions(record).map(action => ({
														label: action.label,
														onClick: (_target: FinanceRecord) => {
															void changeStatus(record, action.status)
														},
													}))}
												/>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</div>

					<ModulePagination
						page={page}
						totalPages={totalPages}
						onPageChange={setPage}
						pageSize={pageSize}
						onPageSizeChange={size => {
							setPageSize(size)
							setPage(1)
						}}
					/>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title={`Create ${module.title.slice(0, -1)}`}
				description={module.description}
				createLabel="Create Record"
				form={
					<FinanceForm
						module={module}
						form={createForm}
						setForm={setCreateForm}
						items={createItems}
						draft={createDraft}
						setDraft={setCreateDraft}
						onAddItem={addCreateItem}
						onRemoveItem={id => setCreateItems(prev => prev.filter(item => item.id !== id))}
						error={createError}
					/>
				}
				preview={<FinancePreview module={module} form={createForm} items={createItems} />}
				onCreate={submitCreate}
				onSaveDraft={submitCreate}
				onReset={() => {
					setCreateForm(buildEmptyForm(module, preparedByName))
					setCreateItems([])
					setCreateDraft({ ...EMPTY_LINE_ITEM_DRAFT })
					setCreateError(null)
				}}
				error={createError}
				isLoading={createMutation.isPending}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title={`Edit ${module.title.slice(0, -1)}`}
				description={module.description}
				createLabel="Save Changes"
				form={
					<FinanceForm
						module={module}
						form={editForm}
						setForm={setEditForm}
						items={editItems}
						draft={editDraft}
						setDraft={setEditDraft}
						onAddItem={addEditItem}
						onRemoveItem={id => setEditItems(prev => prev.filter(item => item.id !== id))}
						error={editError}
					/>
				}
				preview={
					<FinancePreview
						module={module}
						form={editForm}
						items={editItems}
						referenceNo={editingRecord?.referenceNo}
					/>
				}
				onCreate={submitEdit}
				error={editError}
				isLoading={updateMutation.isPending}
			/>

			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={viewRecord.referenceNo}
					description={module.description}
					createLabel="Close"
					form={null}
					preview={
						<FinancePreview
							module={module}
							form={mapRecordToForm(viewRecord)}
							items={mapRecordItemsToDraft(viewRecord)}
							referenceNo={viewRecord.referenceNo}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
