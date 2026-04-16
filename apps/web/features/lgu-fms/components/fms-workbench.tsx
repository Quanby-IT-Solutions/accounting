"use client"

import Link from "next/link"
import type { Route } from "next"
import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { authClient } from "@/services/better-auth/auth-client"
import type { V1Inputs } from "@/services/orpc/contract-types"

import {
	useCreateLguFmsRecordMutation,
	useDeleteLguFmsRecordMutation,
	useLguFmsRecordsQuery,
	useSetLguFmsStatusMutation,
	useUpdateLguFmsRecordMutation,
} from "../api/use-lgu-fms"
import {
	FMS_FISCAL_YEARS,
	FMS_FUND_SOURCES,
	FMS_MODULES,
	FMS_QUARTERS,
	FMS_RECORD_TYPES,
	type LguFmsQuarter,
	type LguFmsRecord,
	type LguFmsRecordType,
	type LguFmsStatus,
} from "../fms-config"

type StatusFilter = "All" | LguFmsStatus

type FmsFormState = {
	recordType: LguFmsRecordType
	title: string
	department: string
	fiscalYear: string
	preparedBy: string
	preparedByDesignation: string
	reviewedBy: string
	reviewedByDesignation: string
	approvedBy: string
	approvedByDesignation: string
	remarks: string
}

type FmsLineItemDraft = {
	id: string
	accountCode: string
	particulars: string
	amount: string
	quarter: LguFmsQuarter
	fundSource: string
	remarks: string
}

type FmsWorkbenchProps = {
	pageTitle: string
	pageDescription: string
	fixedRecordType?: LguFmsRecordType
	showModuleLinks?: boolean
}

const EMPTY_LINE_ITEM_DRAFT: FmsLineItemDraft = {
	id: "",
	accountCode: "",
	particulars: "",
	amount: "0",
	quarter: "Full Year",
	fundSource: "General Fund",
	remarks: "",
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

function buildEmptyForm(preparedBy: string, fixedRecordType?: LguFmsRecordType): FmsFormState {
	return {
		recordType: fixedRecordType ?? "Budget Proposal",
		title: "",
		department: "",
		fiscalYear: String(new Date().getFullYear()),
		preparedBy,
		preparedByDesignation: "",
		reviewedBy: "",
		reviewedByDesignation: "",
		approvedBy: "",
		approvedByDesignation: "",
		remarks: "",
	}
}

function mapRecordToForm(record: LguFmsRecord): FmsFormState {
	return {
		recordType: record.recordType,
		title: record.title,
		department: record.department,
		fiscalYear: record.fiscalYear,
		preparedBy: record.preparedBy,
		preparedByDesignation: record.preparedByDesignation ?? "",
		reviewedBy: record.reviewedBy ?? "",
		reviewedByDesignation: record.reviewedByDesignation ?? "",
		approvedBy: record.approvedBy ?? "",
		approvedByDesignation: record.approvedByDesignation ?? "",
		remarks: record.remarks ?? "",
	}
}

function mapRecordItemsToDraft(record: LguFmsRecord): FmsLineItemDraft[] {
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

function getStatusActions(record: LguFmsRecord) {
	if (record.status === "Draft") return [{ label: "Submit for Review", status: "For Review" as const }]
	if (record.status === "For Review") return [{ label: "Approve", status: "Approved" as const }]
	if (record.status === "Approved") return [{ label: "Mark Released", status: "Released" as const }]
	if (record.status === "Released") return [{ label: "Mark Audited", status: "Audited" as const }]
	return []
}

function FmsPreview({
	form,
	itemsList,
	budget,
	referenceNo,
}: {
	form: FmsFormState
	itemsList: FmsLineItemDraft[]
	budget: number
	referenceNo?: string
}) {
	const byFundSource = itemsList.reduce<Record<string, number>>((acc, item) => {
		acc[item.fundSource] = (acc[item.fundSource] || 0) + Number(item.amount)
		return acc
	}, {})

	return (
		<div className="rounded-md border bg-white p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">LOCAL GOVERNMENT UNIT</h4>
			<p className="mb-1 text-center text-sm font-semibold">{form.recordType.toUpperCase()}</p>
			<p className="mb-4 text-center text-[11px] text-muted-foreground">FY {form.fiscalYear}</p>

			<div className="mb-4 space-y-1">
				<p>
					<span className="font-semibold">TITLE:</span> {form.title || "___"}
				</p>
				<p>
					<span className="font-semibold">DEPARTMENT:</span> {form.department || "___"}
				</p>
				<p>
					<span className="font-semibold">REFERENCE NO.:</span>{" "}
					{referenceNo ? referenceNo : <span className="italic text-slate-600">Auto-generated on save</span>}
				</p>
			</div>

			<p className="mb-2 font-semibold">Budget Line Items</p>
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
						{itemsList.map(item => (
							<tr key={`preview-${item.id}`}>
								<td className="border p-1.5">{item.accountCode || "—"}</td>
								<td className="border p-1.5">{item.particulars}</td>
								<td className="border p-1.5 text-right">{formatCurrency(Number(item.amount))}</td>
								<td className="border p-1.5 text-center">{item.quarter}</td>
								<td className="border p-1.5">{item.fundSource}</td>
								<td className="border p-1.5">{item.remarks || "—"}</td>
							</tr>
						))}
						{itemsList.length === 0 && (
							<tr>
								<td className="border p-3 text-center text-muted-foreground" colSpan={6}>
									No line items added yet.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<div className="mt-2 space-y-1 text-right">
				<p className="font-bold">TOTAL: {formatCurrency(budget)}</p>
			</div>

			{Object.keys(byFundSource).length > 1 && (
				<div className="mt-3">
					<p className="mb-1 font-semibold">Breakdown by Fund Source:</p>
					{Object.entries(byFundSource).map(([source, amount]) => (
						<p key={source} className="text-right">
							{source}: {formatCurrency(amount)}
						</p>
					))}
				</div>
			)}

			{form.remarks && (
				<div className="mt-3">
					<p>
						<span className="font-semibold">REMARKS:</span> {form.remarks}
					</p>
				</div>
			)}

			<table className="mt-4 min-w-full border-collapse">
				<tbody>
					<tr>
						<td className="border p-3" style={{ width: "33%" }}>
							<p className="font-semibold">Prepared By:</p>
							<p className="mt-4 text-center font-semibold">{form.preparedBy || "___"}</p>
							<p className="text-center text-muted-foreground">
								{form.preparedByDesignation || "Budget Officer"}
							</p>
						</td>
						<td className="border p-3" style={{ width: "33%" }}>
							<p className="font-semibold">Reviewed By:</p>
							<p className="mt-4 text-center font-semibold">{form.reviewedBy || "___"}</p>
							<p className="text-center text-muted-foreground">
								{form.reviewedByDesignation || "Finance Head"}
							</p>
						</td>
						<td className="border p-3">
							<p className="font-semibold">Approved By:</p>
							<p className="mt-4 text-center font-semibold">{form.approvedBy || "___"}</p>
							<p className="text-center text-muted-foreground">
								{form.approvedByDesignation || "Local Chief Executive"}
							</p>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}

function FmsForm({
	form,
	setForm,
	itemsList,
	draft,
	setDraft,
	onAddItem,
	onRemoveItem,
	error,
	tabValue,
	onTabChange,
	recordTypeLocked,
}: {
	form: FmsFormState
	setForm: React.Dispatch<React.SetStateAction<FmsFormState>>
	itemsList: FmsLineItemDraft[]
	draft: FmsLineItemDraft
	setDraft: React.Dispatch<React.SetStateAction<FmsLineItemDraft>>
	onAddItem: () => void
	onRemoveItem: (id: string) => void
	error: string | null
	tabValue: string
	onTabChange: (value: string) => void
	recordTypeLocked?: boolean
}) {
	return (
		<Tabs value={tabValue} onValueChange={onTabChange}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="items">Budget Line Items</TabsTrigger>
			</TabsList>

			<TabsContent value="basic" className="mt-4 space-y-3">
				<div>
					<label className="mb-1 block text-xs font-medium text-muted-foreground">RECORD TYPE *</label>
					<select
						value={form.recordType}
						onChange={event =>
							setForm(prev => ({ ...prev, recordType: event.target.value as LguFmsRecordType }))
						}
						disabled={recordTypeLocked}
						className="w-full rounded-md border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:bg-slate-50"
					>
						{FMS_RECORD_TYPES.map(type => (
							<option key={type} value={type}>
								{type}
							</option>
						))}
					</select>
				</div>
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
					<p className="text-xs font-medium text-muted-foreground">Reference Number</p>
					<p className="text-sm italic text-slate-600">Auto-generated on save</p>
				</div>
				<div>
					<label className="mb-1 block text-xs font-medium text-muted-foreground">TITLE *</label>
					<input
						value={form.title}
						onChange={event => setForm(prev => ({ ...prev, title: event.target.value }))}
						placeholder="e.g. Annual Budget Proposal — General Services"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className="mb-1 block text-xs font-medium text-muted-foreground">
							DEPARTMENT *
						</label>
						<input
							value={form.department}
							onChange={event => setForm(prev => ({ ...prev, department: event.target.value }))}
							placeholder="e.g. Finance Division"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="mb-1 block text-xs font-medium text-muted-foreground">
							Fiscal Year
						</label>
						<select
							value={form.fiscalYear}
							onChange={event => setForm(prev => ({ ...prev, fiscalYear: event.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						>
							{FMS_FISCAL_YEARS.map(year => (
								<option key={year} value={year}>
									{year}
								</option>
							))}
						</select>
					</div>
				</div>
				<p className="pt-2 text-xs font-semibold text-muted-foreground">Prepared By</p>
				<div className="grid gap-2 md:grid-cols-2">
					<input
						value={form.preparedBy}
						readOnly
						className="w-full rounded-md border bg-slate-50 px-3 py-2 text-sm"
					/>
					<input
						value={form.preparedByDesignation}
						onChange={event =>
							setForm(prev => ({ ...prev, preparedByDesignation: event.target.value }))
						}
						placeholder="Designation"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<p className="pt-2 text-xs font-semibold text-muted-foreground">Reviewed By</p>
				<div className="grid gap-2 md:grid-cols-2">
					<input
						value={form.reviewedBy}
						onChange={event => setForm(prev => ({ ...prev, reviewedBy: event.target.value }))}
						placeholder="Name"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={form.reviewedByDesignation}
						onChange={event =>
							setForm(prev => ({ ...prev, reviewedByDesignation: event.target.value }))
						}
						placeholder="Designation"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<p className="pt-2 text-xs font-semibold text-muted-foreground">Approved By</p>
				<div className="grid gap-2 md:grid-cols-2">
					<input
						value={form.approvedBy}
						onChange={event => setForm(prev => ({ ...prev, approvedBy: event.target.value }))}
						placeholder="Name"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={form.approvedByDesignation}
						onChange={event =>
							setForm(prev => ({ ...prev, approvedByDesignation: event.target.value }))
						}
						placeholder="Designation"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<textarea
					value={form.remarks}
					onChange={event => setForm(prev => ({ ...prev, remarks: event.target.value }))}
					placeholder="Remarks"
					className="w-full rounded-md border px-3 py-2 text-sm"
					rows={2}
				/>
				{error && tabValue === "basic" && <p className="text-sm text-rose-600">{error}</p>}
			</TabsContent>

			<TabsContent value="items" className="mt-4 space-y-3">
				<p className="text-xs font-semibold text-muted-foreground">Budget Line Items</p>
				<div className="overflow-x-auto rounded-md border">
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
							{itemsList.map(item => (
								<tr key={item.id}>
									<td className="border p-2">{item.accountCode || "—"}</td>
									<td className="border p-2">{item.particulars}</td>
									<td className="border p-2 text-right">{formatCurrency(Number(item.amount))}</td>
									<td className="border p-2">{item.quarter}</td>
									<td className="border p-2 text-xs">{item.fundSource}</td>
									<td className="border p-2 text-xs">{item.remarks || "—"}</td>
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
							{itemsList.length === 0 && (
								<tr>
									<td className="border p-3 text-center text-muted-foreground" colSpan={7}>
										No line items added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>
				<div className="space-y-2 rounded-md border bg-slate-50 p-3">
					<p className="text-xs font-semibold">Add Line Item</p>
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
								setDraft(prev => ({ ...prev, quarter: event.target.value as LguFmsQuarter }))
							}
							className="w-full rounded-md border px-3 py-2 text-sm"
						>
							{FMS_QUARTERS.map(quarter => (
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
							{FMS_FUND_SOURCES.map(source => (
								<option key={source} value={source}>
									{source}
								</option>
							))}
						</select>
					</div>
					<input
						value={draft.remarks}
						onChange={event => setDraft(prev => ({ ...prev, remarks: event.target.value }))}
						placeholder="Remarks (optional)"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<button
						type="button"
						onClick={onAddItem}
						className="rounded-md bg-primary px-3 py-2 text-sm text-white"
					>
						Add Line Item
					</button>
				</div>
				{error && tabValue === "items" && <p className="text-sm text-rose-600">{error}</p>}
			</TabsContent>
		</Tabs>
	)
}

export function FmsWorkbench({
	pageTitle,
	pageDescription,
	fixedRecordType,
	showModuleLinks = false,
}: FmsWorkbenchProps) {
	const { data: session } = authClient.useSession()
	const preparedByName = extractName(session?.user) ?? "Budget Officer"
	const currentUserId = extractUserId(session?.user) ?? undefined

	const queryInput = useMemo<V1Inputs["lguFms"]["list"]>(
		() => (fixedRecordType ? { recordType: fixedRecordType } : {}),
		[fixedRecordType]
	)

	const {
		data: records = [],
		isLoading,
		isFetching,
	} = useLguFmsRecordsQuery(queryInput)
	const createMutation = useCreateLguFmsRecordMutation()
	const updateMutation = useUpdateLguFmsRecordMutation()
	const deleteMutation = useDeleteLguFmsRecordMutation()
	const setStatusMutation = useSetLguFmsStatusMutation()

	const [statusFilter, setStatusFilter] = useState<StatusFilter>("All")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [tableError, setTableError] = useState<string | null>(null)

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [createTab, setCreateTab] = useState("basic")
	const [createError, setCreateError] = useState<string | null>(null)
	const [createForm, setCreateForm] = useState<FmsFormState>(buildEmptyForm(preparedByName, fixedRecordType))
	const [createItems, setCreateItems] = useState<FmsLineItemDraft[]>([])
	const [createDraft, setCreateDraft] = useState<FmsLineItemDraft>({ ...EMPTY_LINE_ITEM_DRAFT })

	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editTab, setEditTab] = useState("basic")
	const [editError, setEditError] = useState<string | null>(null)
	const [editingRecord, setEditingRecord] = useState<LguFmsRecord | null>(null)
	const [editForm, setEditForm] = useState<FmsFormState>(buildEmptyForm(preparedByName, fixedRecordType))
	const [editItems, setEditItems] = useState<FmsLineItemDraft[]>([])
	const [editDraft, setEditDraft] = useState<FmsLineItemDraft>({ ...EMPTY_LINE_ITEM_DRAFT })

	const [viewRecord, setViewRecord] = useState<LguFmsRecord | null>(null)
	const [isViewOpen, setIsViewOpen] = useState(false)

	useEffect(() => {
		setCreateForm(prev => ({
			...prev,
			recordType: fixedRecordType ?? prev.recordType,
			preparedBy: preparedByName,
		}))
		setEditForm(prev => ({
			...prev,
			recordType: fixedRecordType ?? prev.recordType,
			preparedBy: prev.preparedBy || preparedByName,
		}))
	}, [fixedRecordType, preparedByName])

	const metrics = useMemo(
		() => ({
			total: records.length,
			draft: records.filter(record => record.status === "Draft").length,
			forReview: records.filter(record => record.status === "For Review").length,
			approved: records.filter(record => record.status === "Approved").length,
			released: records.filter(record => record.status === "Released").length,
			audited: records.filter(record => record.status === "Audited").length,
		}),
		[records]
	)

	const moduleCounts = useMemo(
		() =>
			FMS_MODULES.map(module => ({
				...module,
				count: records.filter(record => record.recordType === module.recordType).length,
			})),
		[records]
	)

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchesStatus = statusFilter === "All" || record.status === statusFilter
			const haystack =
				`${record.referenceNo} ${record.title} ${record.department} ${record.recordType}`.toLowerCase()
			const matchesSearch =
				search.trim().length === 0 || haystack.includes(search.trim().toLowerCase())
			return matchesStatus && matchesSearch
		})
	}, [records, search, statusFilter])

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	const createTotalBudget = useMemo(
		() => createItems.reduce((sum, item) => sum + Number(item.amount || 0), 0),
		[createItems]
	)
	const editTotalBudget = useMemo(
		() => editItems.reduce((sum, item) => sum + Number(item.amount || 0), 0),
		[editItems]
	)

	function resetCreateForm() {
		setCreateForm(buildEmptyForm(preparedByName, fixedRecordType))
		setCreateItems([])
		setCreateDraft({ ...EMPTY_LINE_ITEM_DRAFT })
		setCreateError(null)
		setCreateTab("basic")
	}

	function openCreateModal() {
		resetCreateForm()
		setIsCreateOpen(true)
	}

	function addCreateItem() {
		setCreateError(null)
		if (createDraft.particulars.trim().length === 0) {
			setCreateError("Particulars is required.")
			setCreateTab("items")
			return
		}

		const amount = Number(createDraft.amount)
		if (!Number.isFinite(amount) || amount < 0) {
			setCreateError("Amount must be a valid non-negative number.")
			setCreateTab("items")
			return
		}

		setCreateItems(prev => [
			...prev,
			{
				...createDraft,
				id: crypto.randomUUID(),
				accountCode: createDraft.accountCode.trim(),
				particulars: createDraft.particulars.trim(),
				amount: createDraft.amount,
				fundSource: createDraft.fundSource.trim(),
				remarks: createDraft.remarks.trim(),
			},
		])
		setCreateDraft({ ...EMPTY_LINE_ITEM_DRAFT })
	}

	function addEditItem() {
		setEditError(null)
		if (editDraft.particulars.trim().length === 0) {
			setEditError("Particulars is required.")
			setEditTab("items")
			return
		}

		const amount = Number(editDraft.amount)
		if (!Number.isFinite(amount) || amount < 0) {
			setEditError("Amount must be a valid non-negative number.")
			setEditTab("items")
			return
		}

		setEditItems(prev => [
			...prev,
			{
				...editDraft,
				id: crypto.randomUUID(),
				accountCode: editDraft.accountCode.trim(),
				particulars: editDraft.particulars.trim(),
				amount: editDraft.amount,
				fundSource: editDraft.fundSource.trim(),
				remarks: editDraft.remarks.trim(),
			},
		])
		setEditDraft({ ...EMPTY_LINE_ITEM_DRAFT })
	}

	function openEditModal(record: LguFmsRecord) {
		setEditingRecord(record)
		setEditForm(mapRecordToForm(record))
		setEditItems(mapRecordItemsToDraft(record))
		setEditDraft({ ...EMPTY_LINE_ITEM_DRAFT })
		setEditError(null)
		setEditTab("basic")
		setIsEditOpen(true)
	}

	async function createRecord() {
		setCreateError(null)
		if (createForm.title.trim().length === 0) {
			setCreateError("Title is required.")
			setCreateTab("basic")
			return
		}
		if (createForm.department.trim().length === 0) {
			setCreateError("Department is required.")
			setCreateTab("basic")
			return
		}
		if (createItems.length === 0) {
			setCreateError("Add at least one line item before saving.")
			setCreateTab("items")
			return
		}

		try {
			await createMutation.mutateAsync({
				recordType: fixedRecordType ?? createForm.recordType,
				title: createForm.title.trim(),
				department: createForm.department.trim(),
				fiscalYear: createForm.fiscalYear,
				preparedBy: createForm.preparedBy.trim(),
				preparedByDesignation: createForm.preparedByDesignation.trim() || undefined,
				reviewedBy: createForm.reviewedBy.trim() || undefined,
				reviewedByDesignation: createForm.reviewedByDesignation.trim() || undefined,
				approvedBy: createForm.approvedBy.trim() || undefined,
				approvedByDesignation: createForm.approvedByDesignation.trim() || undefined,
				remarks: createForm.remarks.trim() || undefined,
				lineItems: createItems.map(item => ({
					accountCode: item.accountCode.trim() || undefined,
					particulars: item.particulars.trim(),
					amount: item.amount,
					quarter: item.quarter,
					fundSource: item.fundSource.trim(),
					remarks: item.remarks.trim() || undefined,
				})),
				createdById: currentUserId,
			})
			setIsCreateOpen(false)
			resetCreateForm()
		} catch (error) {
			setCreateError(getErrorMessage(error))
		}
	}

	async function saveEditedRecord() {
		if (!editingRecord) return

		setEditError(null)
		if (editForm.title.trim().length === 0) {
			setEditError("Title is required.")
			setEditTab("basic")
			return
		}
		if (editForm.department.trim().length === 0) {
			setEditError("Department is required.")
			setEditTab("basic")
			return
		}
		if (editItems.length === 0) {
			setEditError("Add at least one line item before saving.")
			setEditTab("items")
			return
		}

		try {
			await updateMutation.mutateAsync({
				id: editingRecord.id,
				recordType: fixedRecordType ?? editForm.recordType,
				title: editForm.title.trim(),
				department: editForm.department.trim(),
				fiscalYear: editForm.fiscalYear,
				preparedBy: editForm.preparedBy.trim(),
				preparedByDesignation: editForm.preparedByDesignation.trim() || undefined,
				reviewedBy: editForm.reviewedBy.trim() || undefined,
				reviewedByDesignation: editForm.reviewedByDesignation.trim() || undefined,
				approvedBy: editForm.approvedBy.trim() || undefined,
				approvedByDesignation: editForm.approvedByDesignation.trim() || undefined,
				remarks: editForm.remarks.trim() || undefined,
				lineItems: editItems.map(item => ({
					accountCode: item.accountCode.trim() || undefined,
					particulars: item.particulars.trim(),
					amount: item.amount,
					quarter: item.quarter,
					fundSource: item.fundSource.trim(),
					remarks: item.remarks.trim() || undefined,
				})),
				updatedById: currentUserId,
			})
			setIsEditOpen(false)
			setEditingRecord(null)
		} catch (error) {
			setEditError(getErrorMessage(error))
		}
	}

	async function advanceStatus(record: LguFmsRecord, status: LguFmsStatus) {
		setTableError(null)
		try {
			await setStatusMutation.mutateAsync({
				id: record.id,
				status,
				updatedById: currentUserId,
			})
		} catch (error) {
			setTableError(getErrorMessage(error))
		}
	}

	async function removeRecord(record: LguFmsRecord) {
		setTableError(null)
		try {
			await deleteMutation.mutateAsync({ id: record.id })
		} catch (error) {
			setTableError(getErrorMessage(error))
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel={fixedRecordType ? `Create ${fixedRecordType}` : "Create FMS Record"}
			onCreate={openCreateModal}
			storyTitle="LGU Financial Management User Stories"
			story="As an LGU finance officer, I want to manage budgets, fund releases, revenue collections, expenditure records, and audit-related entries so financial records remain organized, visible, and accountable."
			regulatoryBasis="LGU financial operations and accountability workflows aligned to Philippine government reporting practice, with supply and property reporting anchored on GAM Volume II and COA Circular No. 2022-004."
			acceptanceChecks={[
				"Users can create draft financial records with one or more budget line items.",
				"Finance records support the workflow Draft → For Review → Approved → Released → Audited.",
				"Each line item stores account code, particulars, amount, quarter, and fund source.",
				"The module supports list view, detail preview, update, delete, and status progression.",
			]}
			schemaReference="lgu_fms_records and lgu_fms_line_items"
			schemaTables={[
				{
					name: "lgu_fms_records",
					columns: [
						"reference_no",
						"record_type",
						"title",
						"department_name",
						"fiscal_year",
						"status",
						"total_amount",
						"prepared_by",
						"reviewed_by",
						"approved_by",
					],
				},
				{
					name: "lgu_fms_line_items",
					columns: ["record_id", "line_no", "account_code", "particulars", "amount", "quarter", "fund_source"],
				},
			]}
		/>
	)

	if (isLoading) {
		return (
			<PsmsModulePage title={pageTitle} description={pageDescription} headerChildren={headerContent}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage title={pageTitle} description={pageDescription} headerChildren={headerContent}>
			<div className="space-y-4">
				{showModuleLinks && (
					<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
						{moduleCounts.map(module => (
								<Link
									key={module.slug}
									href={`/lgu/fms/${module.slug}` as Route}
									className="rounded-xl border bg-white p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5"
								>
								<div className="flex items-start justify-between gap-3">
									<div>
										<p className="text-sm font-semibold text-foreground">{module.title}</p>
										<p className="mt-1 text-xs text-muted-foreground">{module.description}</p>
									</div>
									<span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
										{module.count}
									</span>
								</div>
							</Link>
						))}
					</div>
				)}

				<div className="grid gap-3 md:grid-cols-5">
					<ModuleMetricCard
						label="Total Records"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
						onClick={() => setStatusFilter("All")}
						active={statusFilter === "All"}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						onClick={() => setStatusFilter("Draft")}
						active={statusFilter === "Draft"}
					/>
					<ModuleMetricCard
						label="For Review"
						value={metrics.forReview}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
						onClick={() => setStatusFilter("For Review")}
						active={statusFilter === "For Review"}
					/>
					<ModuleMetricCard
						label="Approved"
						value={metrics.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						onClick={() => setStatusFilter("Approved")}
						active={statusFilter === "Approved"}
					/>
					<ModuleMetricCard
						label="Released / Audited"
						value={metrics.released + metrics.audited}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						onClick={() => setStatusFilter("Released")}
						active={statusFilter === "Released" || statusFilter === "Audited"}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as StatusFilter)}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "For Review", label: "For Review", count: metrics.forReview },
								{ value: "Approved", label: "Approved", count: metrics.approved },
								{ value: "Released", label: "Released", count: metrics.released },
								{ value: "Audited", label: "Audited", count: metrics.audited },
							]}
						/>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search reference no., title, department, or record type"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						{tableError && <p className="text-sm text-rose-600">{tableError}</p>}
					</div>

					<div className="mt-4 overflow-x-auto">
						{isFetching ? (
							<DataTableSkeleton columnCount={7} rowCount={8} />
						) : (
							<table className="min-w-full divide-y divide-gray-200 text-sm">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Ref. No.</th>
										<th className="px-3 py-2 text-left">Type</th>
										<th className="px-3 py-2 text-left">Title</th>
										<th className="px-3 py-2 text-left">Department</th>
										<th className="px-3 py-2 text-right">Total Amount</th>
										<th className="px-3 py-2 text-left">Status</th>
										<th className="px-3 py-2 text-left">Actions</th>
									</tr>
								</thead>
								<tbody>
									{paginatedRecords.map(record => (
										<tr key={record.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">
												<p>{record.referenceNo}</p>
												<p className="text-xs text-muted-foreground">
													{formatDateTime(record.createdAt)}
												</p>
											</td>
											<td className="px-3 py-2 text-xs">{record.recordType}</td>
											<td className="max-w-64 truncate px-3 py-2">{record.title}</td>
											<td className="px-3 py-2">{record.department}</td>
											<td className="px-3 py-2 text-right">
												{formatCurrency(Number(record.totalAmount))}
											</td>
											<td className="px-3 py-2">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs ${
														record.status === "Approved" || record.status === "Released"
															? "bg-green-100 text-green-700"
															: record.status === "Audited"
																? "bg-blue-100 text-blue-700"
																: "bg-slate-100 text-slate-700"
													}`}
												>
													{record.status}
												</span>
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={record}
													onView={row => {
														setViewRecord(row)
														setIsViewOpen(true)
													}}
													onEdit={record.status === "Draft" ? openEditModal : undefined}
													onDelete={record.status === "Draft" ? removeRecord : undefined}
													customActions={getStatusActions(record).map(action => ({
														label: action.label,
														onClick: () => void advanceStatus(record, action.status),
													}))}
												/>
											</td>
										</tr>
									))}
									{paginatedRecords.length === 0 && (
										<tr>
											<td className="px-3 py-6 text-center text-muted-foreground" colSpan={7}>
												No financial records found.
											</td>
										</tr>
									)}
								</tbody>
							</table>
						)}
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
				title={fixedRecordType ? `Create ${fixedRecordType}` : "Create FMS Record"}
				description="Fill in the finance details and review the live document preview."
				createLabel="Create Record"
				form={
					<FmsForm
						form={createForm}
						setForm={setCreateForm}
						itemsList={createItems}
						draft={createDraft}
						setDraft={setCreateDraft}
						onAddItem={addCreateItem}
						onRemoveItem={id => setCreateItems(prev => prev.filter(item => item.id !== id))}
						error={createError}
						tabValue={createTab}
						onTabChange={setCreateTab}
						recordTypeLocked={!!fixedRecordType}
					/>
				}
				preview={
					<FmsPreview
						form={createForm}
						itemsList={createItems}
						budget={createTotalBudget}
					/>
				}
				onCreate={createRecord}
				onReset={resetCreateForm}
				error={createError}
				isLoading={createMutation.isPending}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title={editingRecord ? `Edit ${editingRecord.referenceNo}` : "Edit FMS Record"}
				description="Update the record details and save the changes."
				createLabel="Save Changes"
				form={
					<FmsForm
						form={editForm}
						setForm={setEditForm}
						itemsList={editItems}
						draft={editDraft}
						setDraft={setEditDraft}
						onAddItem={addEditItem}
						onRemoveItem={id => setEditItems(prev => prev.filter(item => item.id !== id))}
						error={editError}
						tabValue={editTab}
						onTabChange={setEditTab}
						recordTypeLocked={!!fixedRecordType}
					/>
				}
				preview={
					<FmsPreview
						form={editForm}
						itemsList={editItems}
						budget={editTotalBudget}
						referenceNo={editingRecord?.referenceNo}
					/>
				}
				onCreate={saveEditedRecord}
				onReset={() => {
					if (!editingRecord) return
					setEditForm(mapRecordToForm(editingRecord))
					setEditItems(mapRecordItemsToDraft(editingRecord))
					setEditDraft({ ...EMPTY_LINE_ITEM_DRAFT })
					setEditError(null)
					setEditTab("basic")
				}}
				error={editError}
				isLoading={updateMutation.isPending}
			/>

			{viewRecord && (
				<CreateRecordModal
					open={isViewOpen}
					onOpenChange={setIsViewOpen}
					title={`View ${viewRecord.referenceNo}`}
					description={`Viewing ${viewRecord.recordType}`}
					createLabel="Close"
					viewMode
					showActions={false}
					onCreate={() => setIsViewOpen(false)}
					form={<div />}
					preview={
						<FmsPreview
							form={mapRecordToForm(viewRecord)}
							itemsList={mapRecordItemsToDraft(viewRecord)}
							budget={Number(viewRecord.totalAmount)}
							referenceNo={viewRecord.referenceNo}
						/>
					}
				/>
			)}
		</PsmsModulePage>
	)
}
