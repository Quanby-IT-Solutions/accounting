"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
	ModuleSection,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import { useItemsQuery } from "@/features/gam/items/api/use-items"

// ─── API ──────────────────────────────────────────────────────────────────────
const API_BASE = "/api/v1/spc-reports"

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(`${API_BASE}${path}`, {
		headers: { "Content-Type": "application/json" },
		...init,
	})
	if (!res.ok) {
		const err = await res.json().catch(() => ({}))
		throw new Error((err as any)?.message ?? `HTTP ${res.status}`)
	}
	return res.json() as Promise<T>
}

function triggerDownload(url: string, filename: string) {
	const a = document.createElement("a")
	a.href = url
	a.download = filename
	document.body.appendChild(a)
	a.click()
	document.body.removeChild(a)
}

// ─── Types ────────────────────────────────────────────────────────────────────
type SpcStatus = "Draft" | "Submitted" | "Approved" | "Closed" | "Returned" | "Cancelled"

interface SpcEntry {
	lineNo: number
	entryDate: string
	reference: string
	receiptQty: string
	receiptUnitCost: string
	receiptTotalCost: string
	itemNo: string
	issueTransferDisposalQty: string
	issueTransferDisposalOfficeOfficer: string
	balanceQty: string
	amount: string
	remarks: string
}

interface SpcRecord {
	id: string
	spcNo: string
	entityName: string
	fundCluster: string
	semiExpendableProperty: string
	semiExpendablePropertyNumber: string
	itemCode: string
	itemName: string
	description: string
	warehouse: string
	stockNo: string
	unit: string
	unitCost: number
	onHandQty: number
	status: SpcStatus
	updatedAt: string
	updatedBy: string
	note: string
	entries: SpcEntry[]
}

interface SpcForm {
	spcNo: string
	entityName: string
	fundCluster: string
	semiExpendableProperty: string
	semiExpendablePropertyNumber: string
	itemCode: string
	itemName: string
	description: string
	warehouse: string
	stockNo: string
	unit: string
	unitCost: string
	onHandQty: string
	entryDate: string
	reference: string
	receiptQty: string
	receiptUnitCost: string
	receiptTotalCost: string
	itemNo: string
	issueTransferDisposalQty: string
	issueTransferDisposalOfficeOfficer: string
	balanceQty: string
	amount: string
	remarks: string
}

const EMPTY_FORM: SpcForm = {
	spcNo: "",
	entityName: "",
	fundCluster: "",
	semiExpendableProperty: "",
	semiExpendablePropertyNumber: "",
	itemCode: "",
	itemName: "",
	description: "",
	warehouse: "",
	stockNo: "",
	unit: "",
	unitCost: "",
	onHandQty: "",
	entryDate: "",
	reference: "",
	receiptQty: "",
	receiptUnitCost: "",
	receiptTotalCost: "",
	itemNo: "",
	issueTransferDisposalQty: "",
	issueTransferDisposalOfficeOfficer: "",
	balanceQty: "",
	amount: "",
	remarks: "",
}

function generateSpcNo(count: number) {
	return `REPORTS-SPC-${String(count).padStart(4, "0")}`
}

function fmtDate(val: string) {
	if (!val) return "-"
	try {
		return new Date(val).toLocaleDateString("en-PH")
	} catch {
		return val
	}
}

function fmtDateTime(val: string) {
	if (!val) return "-"
	try {
		return new Date(val).toLocaleString("en-PH")
	} catch {
		return val
	}
}

function statusClassName(status: SpcStatus) {
	if (status === "Approved")
		return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
	if (status === "Submitted")
		return "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
	if (status === "Closed")
		return "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
	if (status === "Returned")
		return "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
	if (status === "Cancelled")
		return "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
	return "bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-300"
}

function toSpcRecord(raw: any): SpcRecord {
	return {
		id: String(raw.id),
		spcNo: raw.spcNo ?? raw.spc_no ?? "",
		entityName: raw.entityName ?? raw.entity_name ?? "",
		fundCluster: raw.fundCluster ?? raw.fund_cluster ?? "",
		semiExpendableProperty: raw.semiExpendableProperty ?? raw.semi_expendable_property ?? "",
		semiExpendablePropertyNumber:
			raw.semiExpendablePropertyNumber ?? raw.semi_expendable_property_number ?? "",
		itemCode: raw.itemCode ?? raw.item_code ?? "",
		itemName: raw.itemName ?? raw.item_name ?? "",
		description: raw.description ?? "",
		warehouse: raw.warehouse ?? "",
		stockNo: raw.stockNo ?? raw.stock_no ?? "",
		unit: raw.unit ?? "",
		unitCost: Number(raw.unitCost ?? raw.unit_cost ?? 0),
		onHandQty: Number(raw.onHandQty ?? raw.on_hand_qty ?? 0),
		status: (raw.status ?? "Draft") as SpcStatus,
		updatedAt: raw.updatedAt ?? raw.updated_at ?? new Date().toISOString(),
		updatedBy: raw.updatedBy ?? raw.updated_by ?? "",
		note: raw.note ?? "",
		entries: raw.entries ?? [],
	}
}

const SPC_SCHEMA_TABLES = [
	{
		name: "spc_reports",
		columns: [
			"spcNo",
			"itemCode",
			"itemName",
			"warehouse",
			"stockNo",
			"unit",
			"unitCost",
			"onHandQty",
			"status",
			"entityName",
			"fundCluster",
			"semiExpendableProperty",
			"semiExpendablePropertyNumber",
			"description",
		],
	},
	{
		name: "spc_entries",
		columns: [
			"spcId",
			"lineNo",
			"entryDate",
			"reference",
			"receiptQty",
			"receiptUnitCost",
			"receiptTotalCost",
			"itemNo",
			"issueTransferDisposalQty",
			"issueTransferDisposalOfficeOfficer",
			"balanceQty",
			"amount",
			"remarks",
		],
	},
]

const SPC_ACCEPTANCE_CHECKS = [
	"Tracks issue and return movements with running balance.",
	"Keeps custodian-level record for each semi-expendable item.",
	"Supports Draft → Submitted → Approved → Closed workflow.",
	"Supports export by period and office.",
]

const inputCls =
	"w-full rounded-md border border-gray-300 dark:border-border bg-background px-3 py-2 text-sm text-gray-900 dark:text-foreground " +
	"placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 " +
	"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500"

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function Page() {
	const [records, setRecords] = useState<SpcRecord[]>([])
	const { data: items = [] } = useItemsQuery()
	const [isLoading, setIsLoading] = useState(true)
	const [apiError, setApiError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<SpcStatus | "All">("All")
	const [actionReason, setActionReason] = useState("")
	const [actionError, setActionError] = useState<string | null>(null)
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [viewMode, setViewMode] = useState(false)
	const [form, setForm] = useState<SpcForm>({ ...EMPTY_FORM })
	const [formError, setFormError] = useState<string | null>(null)
	const [, setIsSaving] = useState(false)

	const itemByStockNo = useMemo(
		() => new Map(items.map(item => [item.stockNo, item] as const)),
		[items]
	)

	const loadRecords = useCallback(async (background = false) => {
		try {
			if (!background) setIsLoading(true)
			setApiError(null)
			const raw = await apiFetch<any[]>("")
			setRecords(raw.map(toSpcRecord))
		} catch (e: any) {
			setApiError(e.message)
		} finally {
			setIsLoading(false)
		}
	}, [])

	useEffect(() => {
		loadRecords()
	}, [loadRecords])
	useRealtimeRefresh(() => loadRecords(true), { enabled: !isCreateOpen })

	const filteredRecords = useMemo(
		() =>
			records.filter(r => {
				const text = `${r.spcNo} ${r.itemCode} ${r.itemName} ${r.warehouse}`.toLowerCase()
				return (
					(statusFilter === "All" || r.status === statusFilter) &&
					(search.trim() === "" || text.includes(search.toLowerCase()))
				)
			}),
		[records, search, statusFilter]
	)

	const metrics = useMemo(
		() => ({
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			submitted: records.filter(r => r.status === "Submitted").length,
			approved: records.filter(r => r.status === "Approved").length,
			closed: records.filter(r => r.status === "Closed").length,
			returned: records.filter(r => r.status === "Returned").length,
			cancelled: records.filter(r => r.status === "Cancelled").length,
		}),
		[records]
	)

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function openCreateModal() {
		setViewMode(false)
		setEditingId(null)
		setForm({ ...EMPTY_FORM, spcNo: generateSpcNo(records.length + 1) })
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(record: SpcRecord) {
		setViewMode(false)
		const e = record.entries?.[0]
		setEditingId(record.id)
		setForm({
			spcNo: record.spcNo,
			entityName: record.entityName,
			fundCluster: record.fundCluster,
			semiExpendableProperty: record.semiExpendableProperty,
			semiExpendablePropertyNumber: record.semiExpendablePropertyNumber,
			itemCode: record.itemCode,
			itemName: record.itemName,
			description: record.description,
			warehouse: record.warehouse,
			stockNo: record.stockNo,
			unit: record.unit,
			unitCost: String(record.unitCost),
			onHandQty: String(record.onHandQty),
			entryDate: e?.entryDate ?? "",
			reference: e?.reference ?? "",
			receiptQty: e?.receiptQty ?? "",
			receiptUnitCost: e?.receiptUnitCost ?? "",
			receiptTotalCost: e?.receiptTotalCost ?? "",
			itemNo: e?.itemNo ?? "",
			issueTransferDisposalQty: e?.issueTransferDisposalQty ?? "",
			issueTransferDisposalOfficeOfficer: e?.issueTransferDisposalOfficeOfficer ?? "",
			balanceQty: e?.balanceQty ?? "",
			amount: e?.amount ?? "",
			remarks: e?.remarks ?? "",
		})
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openViewModal(record: SpcRecord) {
		setViewMode(true)
		const e = record.entries?.[0]
		setEditingId(record.id)
		setForm({
			spcNo: record.spcNo,
			entityName: record.entityName,
			fundCluster: record.fundCluster,
			semiExpendableProperty: record.semiExpendableProperty,
			semiExpendablePropertyNumber: record.semiExpendablePropertyNumber,
			itemCode: record.itemCode,
			itemName: record.itemName,
			description: record.description,
			warehouse: record.warehouse,
			stockNo: record.stockNo,
			unit: record.unit,
			unitCost: String(record.unitCost),
			onHandQty: String(record.onHandQty),
			entryDate: e?.entryDate ?? "",
			reference: e?.reference ?? "",
			receiptQty: e?.receiptQty ?? "",
			receiptUnitCost: e?.receiptUnitCost ?? "",
			receiptTotalCost: e?.receiptTotalCost ?? "",
			itemNo: e?.itemNo ?? "",
			issueTransferDisposalQty: e?.issueTransferDisposalQty ?? "",
			issueTransferDisposalOfficeOfficer: e?.issueTransferDisposalOfficeOfficer ?? "",
			balanceQty: e?.balanceQty ?? "",
			amount: e?.amount ?? "",
			remarks: e?.remarks ?? "",
		})
		setFormError(null)
		setIsCreateOpen(true)
	}

	function resetForm() {
		setForm({ ...EMPTY_FORM })
		setEditingId(null)
		setViewMode(false)
		setFormError(null)
	}

	function validateForm(): boolean {
		const required: (keyof SpcForm)[] = ["spcNo", "itemCode", "itemName", "warehouse"]
		for (const key of required) {
			if (!form[key]?.trim()) {
				setFormError(`"${key}" is required.`)
				return false
			}
		}
		return true
	}

	async function saveRecord(nextStatus: SpcStatus = "Draft"): Promise<boolean> {
		setFormError(null)
		if (!validateForm()) return false
		setIsSaving(true)
		const body = {
			spcNo: form.spcNo,
			entityName: form.entityName,
			fundCluster: form.fundCluster,
			semiExpendableProperty: form.semiExpendableProperty,
			semiExpendablePropertyNumber: form.semiExpendablePropertyNumber,
			itemCode: form.itemCode,
			itemName: form.itemName,
			description: form.description,
			warehouse: form.warehouse,
			stockNo: form.stockNo,
			unit: form.unit,
			unitCost: form.unitCost || "0",
			onHandQty: form.onHandQty || "0",
			status: nextStatus,
			entries: [
				{
					lineNo: 1,
					entryDate: form.entryDate || null,
					reference: form.reference,
					receiptQty: form.receiptQty || "0",
					receiptUnitCost: form.receiptUnitCost || "0",
					receiptTotalCost: form.receiptTotalCost || "0",
					itemNo: form.itemNo,
					issueTransferDisposalQty: form.issueTransferDisposalQty || "0",
					issueTransferDisposalOfficeOfficer: form.issueTransferDisposalOfficeOfficer,
					balanceQty: form.balanceQty || "0",
					amount: form.amount || "0",
					remarks: form.remarks,
				},
			],
		}
		try {
			if (editingId) {
				await apiFetch(`/${editingId}`, { method: "PATCH", body: JSON.stringify(body) })
			} else {
				await apiFetch("", { method: "POST", body: JSON.stringify(body) })
			}
			await loadRecords()
			resetForm()
			return true
		} catch (e: any) {
			setFormError(e.message ?? "Failed to save record.")
			return false
		} finally {
			setIsSaving(false)
		}
	}

	async function updateStatus(id: string, nextStatus: SpcStatus) {
		setActionError(null)
		if (
			(nextStatus === "Returned" || nextStatus === "Cancelled") &&
			actionReason.trim().length < 5
		) {
			setActionError("A reason (min 5 characters) is required for Returned / Cancelled.")
			return
		}
		try {
			await apiFetch(`/${id}/status`, {
				method: "PATCH",
				body: JSON.stringify({ status: nextStatus, note: actionReason.trim() || undefined }),
			})
			await loadRecords()
		} catch (e: any) {
			setActionError(e.message ?? "Failed to update status.")
		}
	}

	async function deleteRecord(id: string) {
		try {
			await apiFetch(`/${id}`, { method: "DELETE" })
			await loadRecords()
		} catch (e: any) {
			setActionError(e.message ?? "Failed to delete record.")
		}
	}

	// ── Form UI ───────────────────────────────────────────────────────────────
	const formUI = (
		<div className="space-y-3 text-sm">
			<p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
				Report Info
			</p>
			<div>
				<label className="mb-1 block text-xs font-medium">Linked Inventory Item *</label>
				<select
					value={form.itemCode}
					onChange={event => {
						const nextStockNo = event.target.value
						const selectedItem = itemByStockNo.get(nextStockNo)
						setForm(prev => ({
							...prev,
							itemCode: nextStockNo,
							stockNo: nextStockNo,
							itemName: selectedItem?.description ?? prev.itemName,
							description: selectedItem?.description ?? prev.description,
							unit: selectedItem?.unit ?? prev.unit,
							semiExpendableProperty: selectedItem?.category ?? prev.semiExpendableProperty,
							semiExpendablePropertyNumber: nextStockNo,
						}))
					}}
					className={inputCls}
				>
					<option value="">Select inventory item</option>
					{form.itemCode && !itemByStockNo.has(form.itemCode) && (
						<option value={form.itemCode}>{form.itemCode} (Current)</option>
					)}
					{items.map(item => (
						<option key={item.id} value={item.stockNo}>
							{item.stockNo} - {item.description}
						</option>
					))}
				</select>
			</div>
			{(
				[
					["spcNo", "SPC No. *", "text"],
					["entityName", "Entity Name", "text"],
					["fundCluster", "Fund Cluster", "text"],
					["semiExpendableProperty", "Semi-Expendable Property", "text"],
					["semiExpendablePropertyNumber", "Semi-Expendable Property Number", "text"],
					["itemName", "Item Name *", "text"],
					["description", "Description", "text"],
					["warehouse", "Warehouse *", "text"],
					["stockNo", "Stock No.", "text"],
					["unit", "Unit", "text"],
					["unitCost", "Unit Cost", "number"],
					["onHandQty", "On-Hand Qty", "number"],
				] as [keyof SpcForm, string, string][]
			).map(([key, label, type]) => (
				<div key={key}>
					<label className="mb-1 block text-xs font-medium">{label}</label>
					<input
						type={type}
						value={form[key]}
						onChange={e => setForm(prev => ({ ...prev, [key]: e.target.value }))}
						className={inputCls}
						placeholder={label}
					/>
				</div>
			))}
			<p className="text-muted-foreground pt-2 text-xs font-semibold tracking-wide uppercase">
				Entry Details
			</p>
			{(
				[
					["entryDate", "Entry Date", "date"],
					["reference", "Reference", "text"],
					["receiptQty", "Receipt Qty", "number"],
					["receiptUnitCost", "Receipt Unit Cost", "number"],
					["receiptTotalCost", "Receipt Total Cost", "number"],
					["itemNo", "Item No.", "text"],
					["issueTransferDisposalQty", "Issue / Transfer / Disposal Qty", "number"],
					[
						"issueTransferDisposalOfficeOfficer",
						"Issue / Transfer / Disposal Office / Officer",
						"text",
					],
					["balanceQty", "Balance Qty", "number"],
					["amount", "Amount", "number"],
					["remarks", "Remarks", "text"],
				] as [keyof SpcForm, string, string][]
			).map(([key, label, type]) => (
				<div key={key}>
					<label className="mb-1 block text-xs font-medium">{label}</label>
					<input
						type={type}
						value={form[key]}
						onChange={e => setForm(prev => ({ ...prev, [key]: e.target.value }))}
						className={inputCls}
						placeholder={label}
					/>
				</div>
			))}
		</div>
	)

	// ── Preview UI ────────────────────────────────────────────────────────────
	const previewUI = (
		<div className="bg-background rounded-md border p-6 text-xs dark:bg-gray-900">
			<h4 className="mb-4 text-center text-lg font-semibold tracking-wide">
				SEMI-EXPENDABLE PROPERTY CARD (SPC)
			</h4>
			<div className="mb-3 grid grid-cols-2 gap-2 border p-3">
				{[
					["SPC No", form.spcNo],
					["Item Code", form.itemCode],
					["Item Name", form.itemName],
					["Warehouse", form.warehouse],
					["Entity Name", form.entityName],
					["Fund Cluster", form.fundCluster],
					["Stock No", form.stockNo],
					["Unit", form.unit],
					["Unit Cost", form.unitCost],
					["On-Hand Qty", form.onHandQty],
				].map(([label, value]) => (
					<p key={label}>
						<span className="font-semibold">{label}:</span> {value || "-"}
					</p>
				))}
			</div>
			<table className="min-w-full border-collapse">
				<thead>
					<tr className="bg-gray-50 dark:bg-gray-800">
						{[
							"Date",
							"Reference",
							"Rcpt Qty",
							"Unit Cost",
							"Total Cost",
							"Item No.",
							"Issue Qty",
							"Office/Officer",
							"Balance Qty",
							"Amount",
							"Remarks",
						].map(h => (
							<th key={h} className="border p-1 text-left text-xs">
								{h}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border p-1">{fmtDate(form.entryDate)}</td>
						<td className="border p-1">{form.reference || "-"}</td>
						<td className="border p-1">{form.receiptQty || "-"}</td>
						<td className="border p-1">{form.receiptUnitCost || "-"}</td>
						<td className="border p-1">{form.receiptTotalCost || "-"}</td>
						<td className="border p-1">{form.itemNo || "-"}</td>
						<td className="border p-1">{form.issueTransferDisposalQty || "-"}</td>
						<td className="border p-1">{form.issueTransferDisposalOfficeOfficer || "-"}</td>
						<td className="border p-1">{form.balanceQty || "-"}</td>
						<td className="border p-1">{form.amount || "-"}</td>
						<td className="border p-1">{form.remarks || "-"}</td>
					</tr>
				</tbody>
			</table>
		</div>
	)

	if (isLoading) {
		return (
			<PsmsModulePage
				title="Semi-Expendable Property Card (SPC)"
				description="Semi-Expendable Property Card (SPC) management."
				headerChildren={
					<ModuleHeaderActions
						createLabel="Create SPC"
						onCreate={openCreateModal}
						storyTitle="Semi-Expendable Property Card (SPC) User Stories"
						story="As a Property Custodian, I want SPC records so semi-expendable accountability is tracked per item."
						regulatoryBasis="COA Circular No. 2022-004 prescribed Semi-Expendable Property Card (SPC)."
						schemaTables={SPC_SCHEMA_TABLES}
						acceptanceChecks={SPC_ACCEPTANCE_CHECKS}
					/>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Semi-Expendable Property Card (SPC)"
			description="Semi-Expendable Property Card (SPC) management."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create SPC"
					onCreate={openCreateModal}
					storyTitle="Semi-Expendable Property Card (SPC) User Stories"
					story="As a Property Custodian, I want SPC records so semi-expendable accountability is tracked per item."
					regulatoryBasis="COA Circular No. 2022-004 prescribed Semi-Expendable Property Card (SPC)."
					schemaTables={SPC_SCHEMA_TABLES}
					acceptanceChecks={SPC_ACCEPTANCE_CHECKS}
				/>
			}
		>
			<div className="min-w-0 space-y-4">
				{apiError && (
					<div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-400">
						API Error: {apiError}{" "}
						<button className="underline" onClick={() => void loadRecords()}>
							Retry
						</button>
					</div>
				)}

				<ModuleSection variant="plain">
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
						<ModuleMetricCard
							label="Total"
							value={metrics.total}
							icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("All")
								setPage(1)
							}}
							tooltipText="Click to filter All Statuses"
							active={statusFilter === "All"}
						/>
						<ModuleMetricCard
							label="Draft"
							value={metrics.draft}
							icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Draft")
								setPage(1)
							}}
							tooltipText="Click to filter Draft"
							active={statusFilter === "Draft"}
						/>
						<ModuleMetricCard
							label="Submitted"
							value={metrics.submitted}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Submitted")
								setPage(1)
							}}
							tooltipText="Click to filter Submitted"
							active={statusFilter === "Submitted"}
						/>
						<ModuleMetricCard
							label="Approved"
							value={metrics.approved}
							icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Approved")
								setPage(1)
							}}
							tooltipText="Click to filter Approved"
							active={statusFilter === "Approved"}
						/>
						<ModuleMetricCard
							label="Closed"
							value={metrics.closed}
							icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Closed")
								setPage(1)
							}}
							tooltipText="Click to filter Closed"
							active={statusFilter === "Closed"}
						/>
					</div>
				</ModuleSection>

				<ModuleSection>
					<div className="mb-3">
						<StepperTabs
							value={statusFilter}
							onValueChange={val => setStatusFilter(val as SpcStatus | "All")}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "Submitted", label: "Submitted", count: metrics.submitted },
								{ value: "Approved", label: "Approved", count: metrics.approved },
								{ value: "Closed", label: "Closed", count: metrics.closed },
								{ value: "Returned", label: "Returned", count: metrics.returned },
								{ value: "Cancelled", label: "Cancelled", count: metrics.cancelled },
							]}
						/>
					</div>
					<ModuleSearchFilterRow>
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search records"
							className={`${inputCls} md:col-span-2`}
						/>
						<input
							value={actionReason}
							onChange={e => setActionReason(e.target.value)}
							placeholder="Action reason (for return/cancel)"
							className={inputCls}
						/>
					</ModuleSearchFilterRow>

					{actionError && (
						<p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{actionError}</p>
					)}

					<ModuleTableShell className="w-full">
						<table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
							<thead className="bg-gray-50 dark:bg-gray-800/60">
								<tr>
									{[
										"SPC No.",
										"Entity Name",
										"Fund Cluster",
										"Semi-Expendable Property",
										"Semi-Expendable Property Number",
										"Description",
										"Date",
										"Reference",
										"Receipt Qty",
										"Receipt Unit Cost",
										"Receipt Total Cost",
										"Item No.",
										"Issue / Transfer / Disposal Qty",
										"Issue / Transfer / Disposal Office / Officer",
										"Balance Qty",
										"Amount",
										"Remarks",
										"Status",
										"Trail",
										"Actions",
									].map(h => (
										<th
											key={h}
											className="px-3 py-2 text-left text-xs font-semibold whitespace-nowrap text-gray-600 dark:text-gray-300"
										>
											{h}
										</th>
									))}
								</tr>
							</thead>
							<tbody className="divide-y divide-gray-100 dark:divide-gray-800">
								{paginatedRecords.length === 0 && (
									<tr>
										<td
											colSpan={20}
											className="text-muted-foreground px-3 py-8 text-center text-sm dark:text-gray-500"
										>
											No records found.
										</td>
									</tr>
								)}
								{paginatedRecords.map(record => {
									const e = record.entries?.[0]
									return (
										<tr
											key={record.id}
											className="align-top transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/40"
										>
											<td className="px-3 py-2 font-medium whitespace-nowrap text-gray-900 dark:text-gray-100">
												{record.spcNo}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{record.entityName || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{record.fundCluster || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{record.semiExpendableProperty || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{record.semiExpendablePropertyNumber || "-"}
											</td>
											<td className="text-muted-foreground max-w-[120px] truncate px-3 py-2 text-xs dark:text-gray-400">
												{record.description || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap dark:text-gray-400">
												{fmtDate(e?.entryDate ?? "")}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.reference || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.receiptQty || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.receiptUnitCost || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.receiptTotalCost || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.itemNo || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.issueTransferDisposalQty || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.issueTransferDisposalOfficeOfficer || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												{e?.balanceQty || "-"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap dark:text-gray-400">
												{e?.amount || "-"}
											</td>
											<td className="text-muted-foreground max-w-[120px] truncate px-3 py-2 text-xs dark:text-gray-400">
												{e?.remarks || "-"}
											</td>
											<td className="px-3 py-2">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusClassName(record.status)}`}
												>
													{record.status}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
												<p>{fmtDateTime(record.updatedAt)}</p>
												<p>{record.updatedBy}</p>
												{record.note && (
													<p className="mt-0.5 text-amber-600 dark:text-amber-400">
														Note: {record.note}
													</p>
												)}
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={record}
													onView={target => openViewModal(target)}
													onEdit={target => openEditModal(target)}
													onDelete={target => deleteRecord(target.id)}
													customActions={[
														...(record.status === "Draft"
															? [
																	{
																		label: "Submit",
																		onClick: (t: SpcRecord) => {
																			void updateStatus(t.id, "Submitted")
																		},
																	},
																]
															: []),
														{
															label: "Approve",
															onClick: (t: SpcRecord) => {
																void updateStatus(t.id, "Approved")
															},
														},
														{
															label: "Close",
															onClick: (t: SpcRecord) => {
																void updateStatus(t.id, "Closed")
															},
														},
														{
															label: "Return",
															onClick: (t: SpcRecord) => {
																void updateStatus(t.id, "Returned")
															},
														},
														{
															label: "Cancel",
															onClick: (t: SpcRecord) => {
																void updateStatus(t.id, "Cancelled")
															},
														},
														{
															label: "Download PDF",
															onClick: (t: SpcRecord) =>
																triggerDownload(
																	`${API_BASE}/${t.id}/export/pdf`,
																	`SPC-${t.spcNo}.pdf`
																),
														},
														{
															label: "Download Excel",
															onClick: (t: SpcRecord) =>
																triggerDownload(
																	`${API_BASE}/${t.id}/export/excel`,
																	`SPC-${t.spcNo}.xlsx`
																),
														},
													]}
												/>
											</td>
										</tr>
									)
								})}
							</tbody>
						</table>
					</ModuleTableShell>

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
				</ModuleSection>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				viewMode={viewMode}
				title={
					viewMode
						? "View Semi-Expendable Property Card"
						: editingId
							? "Edit Semi-Expendable Property Card"
							: "Add Semi-Expendable Property Card (SPC)"
				}
				description={
					viewMode
						? "Review document details and export."
						: "Left side is form entry, right side is live document preview."
				}
				createLabel={viewMode ? "Close" : editingId ? "Save and Submit" : "Create and Submit SPC"}
				onReset={viewMode ? undefined : resetForm}
				error={formError}
				onSaveDraft={
					viewMode
						? undefined
						: async () => {
								if (await saveRecord("Draft")) setIsCreateOpen(false)
							}
				}
				onCreate={
					viewMode
						? () => setIsCreateOpen(false)
						: async () => {
								if (await saveRecord("Submitted")) setIsCreateOpen(false)
							}
				}
				form={
					viewMode ? (
						<div className="text-muted-foreground flex h-full items-center justify-center">
							<p>View mode - see preview on the right</p>
						</div>
					) : (
						formUI
					)
				}
				preview={
					<div>
						<div className="mb-3 flex items-center justify-end gap-2">
							{editingId && (
								<>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() =>
											triggerDownload(
												`${API_BASE}/${editingId}/export/pdf`,
												`SPC-${form.spcNo}.pdf`
											)
										}
									>
										Download PDF
									</Button>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() =>
											triggerDownload(
												`${API_BASE}/${editingId}/export/excel`,
												`SPC-${form.spcNo}.xlsx`
											)
										}
									>
										Download Excel
									</Button>
								</>
							)}
						</div>
						{previewUI}
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
