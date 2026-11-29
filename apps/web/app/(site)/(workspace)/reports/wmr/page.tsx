"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import {
	Alert02Icon,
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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import {
	extractAppRoleOrDefault,
	extractLegacyAccessRoleOrDefault,
	extractUserId,
} from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import {
	useActOnDocumentApprovalMutation,
	useSubmitDocumentApprovalMutation,
} from "@/features/approvals/api/use-document-approvals"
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
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	ensureIssuedItemWorkflow,
	isSuppliesCategory,
} from "@/features/gam/workflows/issued-item-workflow"
import {
	linkIssuedReportToWorkflowCollections,
	type IssuedWorkflowCollectionRow,
	type WorkflowNotification,
} from "@/features/gam/workflows/report-linking"

import {
	WastematerialReportWmrCreateForm,
	WastematerialReportWmrDocumentPreview,
} from "./components/waste-material-report-wmr-create-form"
import type {
	WmrBasicForm,
	WmrRecord,
	WmrStatus,
} from "./components/waste-material-report-wmr-types"
import {
	EMPTY_BASIC_FORM,
	formatCurrency,
	formatDate,
	formatDateTime,
	generateWmrNo,
} from "./components/waste-material-report-wmr-utils"

// ─── API base ─────────────────────────────────────────────────────────────────
const API_BASE = "/api/v1/waste-material-reports"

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

// ─── Status badge ─────────────────────────────────────────────────────────────
function statusClassName(status: WmrStatus) {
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

const inputCls =
	"w-full rounded-md border border-gray-300 dark:border-border bg-background px-3 py-2 text-sm text-gray-900 dark:text-foreground " +
	"placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 " +
	"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500"

type IssuedItemLog = {
	id: string
	risNo: string
	stockNo: string
	description: string
	category: string
	unit: string
	issuedQty: number
	issuedAt: string
	issuedBy: string
	requestedByName: string
	officeName: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		"Return Requested" | "Disposal Requested" | "Loss Reported" | "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	workflow?: IssuedWorkflowCollectionRow["workflow"]
	batchAllocations: Array<{ batchNo: string; qty: number; expiryDate?: string }>
}

// ─── Schema / user story constants ───────────────────────────────────────────
const WMR_SCHEMA_TABLES = [
	{
		name: "waste_material_reports",
		columns: [
			"wmrNo",
			"schoolStorageName",
			"reportDate",
			"sourceProcess",
			"wasteType",
			"quantity",
			"assessedValue",
			"disposition",
			"referenceDoc",
			"status",
			"createdAt",
			"updatedAt",
		],
	},
	{
		name: "waste_material_report_items",
		columns: [
			"wasteMaterialReportId",
			"lineNo",
			"item",
			"quantity",
			"description",
			"recordOfSales",
			"officialReceiptNo",
			"saleDate",
			"amount",
		],
	},
]

const WMR_ACCEPTANCE_CHECKS = [
	"Captures source process, waste type, quantity, and assessed value.",
	"Tracks disposition and completion status.",
	"Links entries to supporting references and approvals.",
	"Supports Draft → Submitted → Approved → Closed workflow.",
	"Records sale details including OR number, sale date, and amount.",
]

// ─── Map API record → WmrRecord (for table/form) ──────────────────────────────
function toWmrRecord(raw: any): WmrRecord {
	// The first item (if any) provides the per-item fields shown in the table
	const firstItem = raw.items?.[0]
	return {
		id: String(raw.id),
		wmrNo: raw.wmrNo ?? raw.wmr_no ?? "",
		schoolStorageName: raw.schoolStorageName ?? raw.school_storage_name ?? "",
		reportDate: raw.reportDate ?? raw.report_date ?? "",
		item: firstItem?.item ?? "",
		quantity: Number(firstItem?.quantity ?? raw.quantity ?? 0),
		description: firstItem?.description ?? "",
		recordOfSales: firstItem?.recordOfSales ?? firstItem?.record_of_sales ?? "",
		officialReceiptNo: firstItem?.officialReceiptNo ?? firstItem?.official_receipt_no ?? "",
		saleDate: firstItem?.saleDate ?? firstItem?.sale_date ?? "",
		amount: Number(firstItem?.amount ?? 0),
		sourceProcess: raw.sourceProcess ?? raw.source_process ?? "",
		wasteType: raw.wasteType ?? raw.waste_type ?? "",
		assessedValue: Number(raw.assessedValue ?? raw.assessed_value ?? 0),
		disposition: raw.disposition ?? "",
		referenceDoc: raw.referenceDoc ?? raw.reference_doc ?? "",
		status: (raw.status ?? "Draft") as WmrStatus,
		updatedAt: raw.updatedAt ?? raw.updated_at ?? new Date().toISOString(),
		updatedBy: raw.updatedBy ?? raw.updated_by ?? "",
		note: raw.note ?? "",
	}
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function Page() {
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const accessRole = extractLegacyAccessRoleOrDefault(session?.user)
	const currentUserId = extractUserId(session?.user) ?? undefined
	const submitApprovalMutation = useSubmitDocumentApprovalMutation()
	const actApprovalMutation = useActOnDocumentApprovalMutation()
	// ── Data state ───────────────────────────────────────────────────────────
	const [records, setRecords] = useState<WmrRecord[]>([])
	const [isLoading, setIsLoading] = useState(true)
	const [apiError, setApiError] = useState<string | null>(null)

	// ── UI state ─────────────────────────────────────────────────────────────
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<WmrStatus | "All">("All")
	const [actionReason, setActionReason] = useState("")
	const [actionError, setActionError] = useState<string | null>(null)
	const [isDownloading, setIsDownloading] = useState(false)
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	// ── Modal state ──────────────────────────────────────────────────────────
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [wmrNo, setWmrNo] = useState(generateWmrNo(1))
	const [form, setForm] = useState<WmrBasicForm>({ ...EMPTY_BASIC_FORM })
	const [selectedIssuedRequestId, setSelectedIssuedRequestId] = useState("")
	const [formError, setFormError] = useState<string | null>(null)
	const [isSaving, setIsSaving] = useState(false)
	const handledLaunchRef = useRef<string | null>(null)
	const { value: issuedItemsRows = [], setValue: setSupplyIssuedRows } = useGamCollectionState<
		IssuedItemLog[]
	>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setEnduserIssuedRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<WorkflowNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})

	// ── Load records ─────────────────────────────────────────────────────────
	const loadRecords = useCallback(async (background = false) => {
		try {
			if (!background) setIsLoading(true)
			setApiError(null)
			const raw = await apiFetch<any[]>("")
			setRecords(raw.map(toWmrRecord))
		} catch (e: any) {
			setApiError(e.message)
		} finally {
			setIsLoading(false)
		}
	}, [])

	useEffect(() => {
		loadRecords()
	}, [loadRecords])
	useRealtimeRefresh(() => loadRecords(true), { enabled: !isCreateOpen && !isSaving })

	// ── Derived data ─────────────────────────────────────────────────────────
	const launchPayload = useMemo(() => {
		if (searchParams.get("openCreate") !== "1") return null
		const get = (key: string) => (searchParams.get(key) ?? "").trim()
		const launchId = get("launchId") || searchParams.toString()
		const reportDate = get("reportDate") || new Date().toISOString().slice(0, 10)
		const actionType = get("actionType")
		const fallbackWasteType = actionType === "damaged" ? "Damaged Goods" : "Expired Supplies"
		return {
			launchId,
			issuedItemId: get("issuedItemId"),
			reportDate,
			entityName: get("entityName"),
			stockNo: get("stockNo"),
			description: get("description"),
			quantity: get("quantity") || "1",
			risNo: get("risNo"),
			sourceProcess: get("wmrSourceProcess") || "Other",
			wasteType: get("wmrWasteType") || fallbackWasteType,
			disposition: get("wmrDisposition") || "Disposal",
			expiryDate: get("expiryDate"),
		}
	}, [searchParams])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text =
				`${record.wmrNo} ${record.schoolStorageName} ${record.item} ${record.wasteType} ${record.disposition}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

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

	const wmrTrackedRequestKeys = useMemo(() => {
		return new Set(
			records
				.filter(record => record.referenceDoc?.trim().length > 0)
				.map(record => `${record.referenceDoc}::${record.item}`.toLowerCase())
		)
	}, [records])

	const pendingWmrRequests = useMemo(() => {
		return issuedItemsRows
			.map(row => ensureIssuedItemWorkflow(row))
			.filter(row => row.status === "Issued")
			.filter(row => isSuppliesCategory(row.category))
			.filter(row =>
				row.workflow.reportRefs.WMR
					? false
					: row.workflow.stage === "disposal_requested" ||
						row.workflow.stage === "damage_reported" ||
						row.endUserActionStatus === "Disposal Requested" ||
						row.endUserActionStatus === "Damage Reported"
			)
			.filter(row => !wmrTrackedRequestKeys.has(`${row.risNo}::${row.description}`.toLowerCase()))
	}, [issuedItemsRows, wmrTrackedRequestKeys])

	const pendingWmrRequestOptions = useMemo(
		() =>
			pendingWmrRequests.map(row => ({
				id: row.id,
				label: `${row.risNo} • ${row.requestedByName} • ${row.stockNo} • ${row.endUserActionStatus ?? "Request"}`,
			})),
		[pendingWmrRequests]
	)

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	// ── Modal helpers ─────────────────────────────────────────────────────────
	function openCreateModal() {
		setEditingId(null)
		setWmrNo(generateWmrNo(records.length + 1))
		setForm({ ...EMPTY_BASIC_FORM })
		setSelectedIssuedRequestId("")
		setFormError(null)
		setIsCreateOpen(true)
	}

	function applyIssuedRequestToForm(row: IssuedItemLog) {
		const firstExpiry =
			row.batchAllocations.find(batch => Boolean(batch.expiryDate))?.expiryDate ?? ""
		const wasteType =
			row.endUserActionStatus === "Damage Reported" ? "Damaged Goods" : "Expired Supplies"
		setForm({
			...EMPTY_BASIC_FORM,
			schoolStorageName: row.officeName,
			reportDate: new Date().toISOString().slice(0, 10),
			item: row.description || row.stockNo,
			quantity: String(row.issuedQty || 1),
			description: firstExpiry ? `${row.description} (expiry: ${firstExpiry})` : row.description,
			sourceProcess: "From End User Issued Item Request",
			wasteType,
			assessedValue: "0",
			disposition: "Disposal",
			referenceDoc: row.risNo,
		})
	}

	function openCreateModalFromIssuedRequest(row: IssuedItemLog) {
		setEditingId(null)
		setWmrNo(generateWmrNo(records.length + 1))
		setSelectedIssuedRequestId(row.id)
		applyIssuedRequestToForm(row)
		setFormError(null)
		setIsCreateOpen(true)
	}

	function selectIssuedRequestReference(id: string) {
		setSelectedIssuedRequestId(id)
		const row = pendingWmrRequests.find(request => request.id === id)
		if (!row) return
		applyIssuedRequestToForm(row)
	}

	useEffect(() => {
		if (!launchPayload) return
		if (handledLaunchRef.current === launchPayload.launchId) return
		setEditingId(null)
		setWmrNo(generateWmrNo(records.length + 1))
		setSelectedIssuedRequestId(launchPayload.issuedItemId || "")
		setForm({
			...EMPTY_BASIC_FORM,
			schoolStorageName: launchPayload.entityName,
			reportDate: launchPayload.reportDate,
			item: launchPayload.description || launchPayload.stockNo,
			quantity: launchPayload.quantity,
			description: launchPayload.expiryDate
				? `${launchPayload.description} (expiry: ${launchPayload.expiryDate})`
				: launchPayload.description,
			sourceProcess: launchPayload.sourceProcess,
			wasteType: launchPayload.wasteType,
			assessedValue: "0",
			disposition: launchPayload.disposition,
			referenceDoc: launchPayload.risNo,
		})
		setFormError(null)
		setIsCreateOpen(true)
		handledLaunchRef.current = launchPayload.launchId
	}, [launchPayload, records.length])

	function openEditModal(record: WmrRecord) {
		setEditingId(record.id)
		setWmrNo(record.wmrNo)
		setForm({
			schoolStorageName: record.schoolStorageName,
			reportDate: record.reportDate,
			item: record.item,
			quantity: String(record.quantity),
			description: record.description,
			recordOfSales: record.recordOfSales,
			officialReceiptNo: record.officialReceiptNo,
			saleDate: record.saleDate,
			amount: String(record.amount),
			sourceProcess: record.sourceProcess,
			wasteType: record.wasteType,
			assessedValue: String(record.assessedValue),
			disposition: record.disposition,
			referenceDoc: record.referenceDoc,
		})
		setFormError(null)
		setIsCreateOpen(true)
	}

	function resetForm() {
		setForm({ ...EMPTY_BASIC_FORM })
		setEditingId(null)
		setSelectedIssuedRequestId("")
		setFormError(null)
	}

	function handleFieldChange<K extends keyof WmrBasicForm>(field: K, value: WmrBasicForm[K]) {
		setForm(prev => ({ ...prev, [field]: value }))
	}

	function getFilenameFromDisposition(value: string | null, fallback: string) {
		if (!value) return fallback
		const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i)
		if (utf8Match?.[1]) return decodeURIComponent(utf8Match[1])
		const plainMatch = value.match(/filename="?([^";]+)"?/i)
		return plainMatch?.[1] ?? fallback
	}

	async function downloadRecordFile(id: string, format: "pdf" | "xlsx", defaultName?: string) {
		try {
			setIsDownloading(true)
			setActionError(null)
			const response = await fetch(`${API_BASE}/${id}/export/${format}`)
			if (!response.ok) {
				const err = await response.json().catch(() => ({}))
				throw new Error((err as { message?: string })?.message ?? `HTTP ${response.status}`)
			}

			const blob = await response.blob()
			const fallback = `${defaultName ?? `wmr-${id}`}.${format}`
			const filename = getFilenameFromDisposition(
				response.headers.get("content-disposition"),
				fallback
			)
			const url = window.URL.createObjectURL(blob)
			const a = document.createElement("a")
			a.href = url
			a.download = filename
			a.click()
			window.URL.revokeObjectURL(url)
		} catch (e: any) {
			setActionError(e.message ?? "Failed to download file.")
		} finally {
			setIsDownloading(false)
		}
	}

	// ── Validation ────────────────────────────────────────────────────────────
	function validateForm(): boolean {
		const required: (keyof WmrBasicForm)[] = [
			"schoolStorageName",
			"reportDate",
			"item",
			"quantity",
			"sourceProcess",
			"wasteType",
			"assessedValue",
			"disposition",
		]
		for (const key of required) {
			if (!form[key]?.trim()) {
				setFormError(
					`"${key.replace(/([A-Z])/g, " $1").replace(/^./, s => s.toUpperCase())}" is required.`
				)
				return false
			}
		}
		if (isNaN(Number(form.quantity)) || Number(form.quantity) <= 0) {
			setFormError("Quantity must be a valid number greater than zero.")
			return false
		}
		if (isNaN(Number(form.assessedValue)) || Number(form.assessedValue) < 0) {
			setFormError("Assessed Value must be a valid non-negative number.")
			return false
		}
		return true
	}

	// ── Save (create or update) ───────────────────────────────────────────────
	async function saveRecord(nextStatus: WmrStatus = "Draft"): Promise<boolean> {
		setFormError(null)
		if (!validateForm()) return false
		setIsSaving(true)

		// Build the item from the flat form fields
		const itemPayload = {
			lineNo: 1,
			item: form.item,
			quantity: form.quantity,
			description: form.description,
			recordOfSales: form.recordOfSales,
			officialReceiptNo: form.officialReceiptNo,
			saleDate: form.saleDate || null,
			amount: form.amount || "0",
		}

		const body = {
			wmrNo,
			schoolStorageName: form.schoolStorageName,
			reportDate: form.reportDate || null,
			sourceProcess: form.sourceProcess,
			wasteType: form.wasteType,
			quantity: form.quantity,
			assessedValue: form.assessedValue,
			disposition: form.disposition,
			referenceDoc: form.referenceDoc || null,
			status: nextStatus,
			items: [itemPayload],
		}

		try {
			let reportNoForLink = wmrNo
			if (editingId) {
				await apiFetch(`/${editingId}`, {
					method: "PATCH",
					body: JSON.stringify(body),
				})
			} else {
				const created = await apiFetch<{ wmrNo?: string }>("", {
					method: "POST",
					body: JSON.stringify(body),
				})
				reportNoForLink = (created?.wmrNo ?? "").trim() || wmrNo
				const issuedItemId = selectedIssuedRequestId || launchPayload?.issuedItemId || ""
				if (issuedItemId) {
					linkIssuedReportToWorkflowCollections({
						issuedItemId,
						reportCode: "WMR",
						reportNo: reportNoForLink,
						setSupplyIssuedRows,
						setEnduserIssuedRows,
						setNotifications,
					})
				}
			}

			if (nextStatus === "Submitted") {
				await submitApprovalMutation.mutateAsync({
					documentType: "WMR",
					documentNo: reportNoForLink,
					documentPk: editingId ?? reportNoForLink,
					submittedById: currentUserId,
				})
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

	// ── Status transitions ────────────────────────────────────────────────────
	async function updateStatus(id: string, nextStatus: WmrStatus) {
		setActionError(null)
		if (
			(nextStatus === "Returned" || nextStatus === "Cancelled") &&
			actionReason.trim().length < 5
		) {
			setActionError("A reason (min 5 characters) is required for Returned / Cancelled.")
			return
		}
		try {
			const target = records.find(record => record.id === id)
			if (!target) {
				setActionError("Record not found.")
				return
			}

			let resolvedStatus = nextStatus
			if (nextStatus === "Submitted") {
				const approval = await submitApprovalMutation.mutateAsync({
					documentType: "WMR",
					documentNo: target.wmrNo,
					documentPk: target.id,
					submittedById: currentUserId,
				})
				resolvedStatus = approval.status === "Approved" ? "Approved" : "Submitted"
			} else if (nextStatus === "Approved") {
				const approval = await actApprovalMutation.mutateAsync({
					documentType: "WMR",
					documentNo: target.wmrNo,
					action: "approve",
					actorRole: currentRole as never,
					actorUserId: currentUserId,
					remarks: actionReason.trim() || undefined,
				})
				resolvedStatus = approval.status === "Approved" ? "Approved" : "Submitted"
			} else if (nextStatus === "Returned") {
				await actApprovalMutation.mutateAsync({
					documentType: "WMR",
					documentNo: target.wmrNo,
					action: "return",
					actorRole: currentRole as never,
					actorUserId: currentUserId,
					remarks: actionReason.trim() || undefined,
				})
			} else if (nextStatus === "Cancelled") {
				await actApprovalMutation.mutateAsync({
					documentType: "WMR",
					documentNo: target.wmrNo,
					action: "reject",
					actorRole: currentRole as never,
					actorUserId: currentUserId,
					remarks: actionReason.trim() || undefined,
				})
			}

			await apiFetch(`/${id}/status`, {
				method: "PATCH",
				body: JSON.stringify({ status: resolvedStatus, note: actionReason.trim() || undefined }),
			})
			await loadRecords()
		} catch (e: any) {
			setActionError(e.message ?? "Failed to update status.")
		}
	}

	// ── Delete ────────────────────────────────────────────────────────────────
	async function deleteRecord(id: string) {
		try {
			await apiFetch(`/${id}`, { method: "DELETE" })
			await loadRecords()
		} catch (e: any) {
			setActionError(e.message ?? "Failed to delete record.")
		}
	}

	// ── Loading / error states ────────────────────────────────────────────────
	if (isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Waste Material Report (WMR)"
				description="Waste Material Report (WMR) for disposal and salvage documentation."
				headerChildren={
					<ModuleHeaderActions
						createLabel="Create WMR"
						onCreate={openCreateModal}
						storyTitle="Waste Material Report (WMR) User Stories"
						story="As a Property Officer, I want WMR entries so waste and salvage handling is auditable."
						regulatoryBasis="GAM Volume II prescribed Waste Material Report (WMR)."
						schemaTables={WMR_SCHEMA_TABLES}
						acceptanceChecks={WMR_ACCEPTANCE_CHECKS}
					/>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (accessRole !== "supply" && accessRole !== "superadmin") {
		return (
			<PsmsModulePage
				title="Waste Material Report (WMR)"
				description="Waste Material Report (WMR) for disposal and salvage documentation."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property and system-admin accounts can create WMR reports.
				</div>
			</PsmsModulePage>
		)
	}

	// ── Main render ───────────────────────────────────────────────────────────
	return (
		<PsmsModulePage
			title="Waste Material Report (WMR)"
			description="Waste Material Report (WMR) for disposal and salvage documentation."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create WMR"
					onCreate={openCreateModal}
					storyTitle="Waste Material Report (WMR) User Stories"
					story="As a Property Officer, I want WMR entries so waste and salvage handling is auditable."
					regulatoryBasis="GAM Volume II prescribed Waste Material Report (WMR)."
					schemaTables={WMR_SCHEMA_TABLES}
					acceptanceChecks={WMR_ACCEPTANCE_CHECKS}
				/>
			}
		>
			<div className="space-y-4">
				{apiError && (
					<div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-400">
						API Error: {apiError}{" "}
						<button className="underline" onClick={() => void loadRecords()}>
							Retry
						</button>
					</div>
				)}

				{/* ── Metric cards ── */}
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
						<h3 className="text-sm font-semibold">Pending End User Requests For WMR</h3>
						<p className="text-muted-foreground text-xs">
							Supply-created WMR queue from submitted end-user issued-item requests.
						</p>
					</div>
					{pendingWmrRequests.length === 0 ? (
						<div className="text-muted-foreground rounded-md border border-dashed px-4 py-3 text-sm">
							No pending end-user requests requiring WMR creation.
						</div>
					) : (
						<RecordTableViewport className="">
							<table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
								<thead className="bg-gray-50 dark:bg-gray-800/60">
									<tr>
										<th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">
											RIS
										</th>
										<th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">
											Requester
										</th>
										<th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">
											Item
										</th>
										<th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">
											Action
										</th>
										<th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">
											Submitted
										</th>
										<th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">
											Create Report
										</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-gray-100 dark:divide-gray-800">
									{pendingWmrRequests.map(row => (
										<tr key={`wmr-pending-${row.id}`} className="align-top">
											<td className="px-3 py-2">{row.risNo}</td>
											<td className="px-3 py-2">{row.requestedByName}</td>
											<td className="px-3 py-2">
												<p className="font-medium">{row.description}</p>
												<p className="text-muted-foreground text-xs">
													{row.stockNo} · qty {row.issuedQty}
												</p>
											</td>
											<td className="px-3 py-2">
												<span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
													<HugeiconsIcon icon={Alert02Icon} className="size-3.5" />
													{row.endUserActionStatus}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDateTime(row.endUserActionAt || row.issuedAt)}
											</td>
											<td className="px-3 py-2">
												<RowActionsMenu label={`Actions for ${row.risNo ?? row.id}`}>
													<Button
														type="button"
														size="sm"
														onClick={() => openCreateModalFromIssuedRequest(row)}
													>
														Create WMR
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					)}
				</ModuleSection>

				{/* ── Table section ── */}
				<ModuleSection>
					<div className="mb-3">
						<StepperTabs
							value={statusFilter}
							onValueChange={val => setStatusFilter(val as WmrStatus | "All")}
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

					<ModuleTableShell>
						<table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
							<thead className="bg-gray-50 dark:bg-gray-800/60">
								<tr>
									{[
										"WMR No.",
										"Name of School Storage",
										"Date",
										"Item",
										"Quantity",
										"Description",
										"Record of Sales",
										"Official Receipt No.",
										"Date",
										"Amount",
										"Status",
										"Trail",
										"Actions",
									].map((h, index) => (
										<th
											key={`${h}-${index}`}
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
											colSpan={13}
											className="text-muted-foreground px-3 py-8 text-center text-sm dark:text-gray-500"
										>
											No records found.
										</td>
									</tr>
								)}
								{paginatedRecords.map(record => (
									<tr
										key={record.id}
										className="align-top transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/40"
									>
										<td className="px-3 py-2 font-medium whitespace-nowrap text-gray-900 dark:text-gray-100">
											{record.wmrNo}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
											{record.schoolStorageName || "-"}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap dark:text-gray-400">
											{formatDate(record.reportDate) || "-"}
										</td>
										<td className="px-3 py-2 text-xs dark:text-gray-300">{record.item || "-"}</td>
										<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
											{record.quantity || "-"}
										</td>
										<td className="text-muted-foreground max-w-[160px] truncate px-3 py-2 text-xs dark:text-gray-400">
											{record.description || "-"}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
											{record.recordOfSales || "-"}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
											{record.officialReceiptNo || "-"}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap dark:text-gray-400">
											{formatDate(record.saleDate) || "-"}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap dark:text-gray-400">
											{record.amount ? formatCurrency(record.amount) : "-"}
										</td>
										<td className="px-3 py-2">
											<span
												className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusClassName(record.status)}`}
											>
												{record.status}
											</span>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs dark:text-gray-400">
											<p>{formatDateTime(record.updatedAt)}</p>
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
												onView={target => openEditModal(target)}
												onEdit={target => openEditModal(target)}
												onDelete={target => deleteRecord(target.id)}
												customActions={[
													...(record.status === "Draft"
														? [
																{
																	label: "Submit",
																	onClick: (target: WmrRecord) => {
																		void updateStatus(target.id, "Submitted")
																	},
																},
															]
														: []),
													{
														label: "Approve",
														onClick: (target: WmrRecord) => {
															void updateStatus(target.id, "Approved")
														},
													},
													{
														label: "Close",
														onClick: (target: WmrRecord) => {
															void updateStatus(target.id, "Closed")
														},
													},
													{
														label: "Return",
														onClick: (target: WmrRecord) => {
															void updateStatus(target.id, "Returned")
														},
													},
													{
														label: "Cancel",
														onClick: (target: WmrRecord) => {
															void updateStatus(target.id, "Cancelled")
														},
													},
													{
														label: "Download PDF",
														onClick: (target: WmrRecord) => {
															void downloadRecordFile(target.id, "pdf", target.wmrNo)
														},
													},
													{
														label: "Download Excel",
														onClick: (target: WmrRecord) => {
															void downloadRecordFile(target.id, "xlsx", target.wmrNo)
														},
													},
												]}
											/>
										</td>
									</tr>
								))}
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

			{/* ── Create / Edit modal ── */}
			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title={editingId ? "Edit Waste Material Report" : "Add Waste Material Report (WMR)"}
				description="Left side is form entry, right side is live document preview."
				createLabel={editingId ? "Save and Submit" : "Create and Submit WMR"}
				onReset={resetForm}
				error={formError}
				onSaveDraft={async () => {
					if (await saveRecord("Draft")) setIsCreateOpen(false)
				}}
				onCreate={async () => {
					if (await saveRecord("Submitted")) setIsCreateOpen(false)
				}}
				form={
					<WastematerialReportWmrCreateForm
						wmrNo={wmrNo}
						onRefreshWmrNo={() => {
							const rand = Math.floor(Math.random() * 9000) + 1000
							setWmrNo(`REPORTS-WMR-${rand}`)
						}}
						form={form}
						onFieldChange={handleFieldChange}
						requestReferenceOptions={pendingWmrRequestOptions}
						selectedRequestReferenceId={selectedIssuedRequestId}
						onSelectRequestReference={selectIssuedRequestReference}
					/>
				}
				preview={
					<div>
						<div className="mb-3 flex items-center justify-end gap-2">
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={!editingId || isDownloading}
								onClick={() => editingId && downloadRecordFile(editingId, "pdf", wmrNo)}
							>
								Download PDF
							</Button>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={!editingId || isDownloading}
								onClick={() => editingId && downloadRecordFile(editingId, "xlsx", wmrNo)}
							>
								Download Excel
							</Button>
						</div>
						<WastematerialReportWmrDocumentPreview wmrNo={wmrNo} form={form} />
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
