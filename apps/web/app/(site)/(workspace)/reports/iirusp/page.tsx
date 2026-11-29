"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { IiruspPreview } from "@/features/gam/components/iirusp-preview"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useCreateIiruspReportMutation,
	useDeleteIiruspReportMutation,
	useIiruspReportsQuery,
	useUpdateIiruspReportMutation,
} from "@/features/gam/iirusp-reports/api/use-iirusp-reports"
import {
	ensureIssuedItemWorkflow,
	isSemiExpendableCategory,
} from "@/features/gam/workflows/issued-item-workflow"
import {
	linkIssuedReportToWorkflowCollections,
	type IssuedWorkflowCollectionRow,
	type WorkflowNotification,
} from "@/features/gam/workflows/report-linking"

type IiruspStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type ItemRow = {
	id: string
	inventory: string
	dateAcquired: string
	particularsArticles: string
	propertyNo: string
	qty: string
	unitCost: string
	totalCost: string
	accumulatedDepreciation: string
	accumulatedImpairmentLosses: string
	carryingAmount: string
	remarks: string
}

type InspectionPendingRow = IssuedWorkflowCollectionRow & {
	risNo?: string
	stockNo?: string
	description?: string
	unit?: string
	issuedQty?: number
	issuedAt?: string
	issuedBy?: string
	requestedByName?: string
	officeName?: string
	fundCluster?: string
}

const EMPTY_BASIC_FORM = {
	entityName: "",
	nameOfAccountableOfficer: "",
	designation: "",
	station: "",
	fundCluster: "",
	disposal: "",
	sale: "",
	transfer: "",
	destruction: "",
	others: "",
	total: "0",
	appraisedValue: "0",
	recordOfSalesOrNo: "",
	recordOfSalesAmount: "0",
}

const EMPTY_ITEM_DRAFT = {
	inventory: "",
	dateAcquired: "",
	particularsArticles: "",
	propertyNo: "",
	qty: "0",
	unitCost: "0",
	totalCost: "0",
	accumulatedDepreciation: "0",
	accumulatedImpairmentLosses: "0",
	carryingAmount: "0",
	remarks: "",
}

function formatDateTime(value: string) {
	if (!value) return ""
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function calcTotalCost(qty: string, unitCost: string) {
	const q = Number(qty)
	const u = Number(unitCost)
	if (Number.isNaN(q) || Number.isNaN(u)) return "0"
	return String(q * u)
}

function calcCarryingAmount(totalCost: string, accDepr: string, accImpair: string) {
	const t = Number(totalCost)
	const d = Number(accDepr)
	const i = Number(accImpair)
	if (Number.isNaN(t) || Number.isNaN(d) || Number.isNaN(i)) return "0"
	return String(t - d - i)
}

export default function Page() {
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const query = useIiruspReportsQuery()
	const createMutation = useCreateIiruspReportMutation()
	const updateMutation = useUpdateIiruspReportMutation()
	const deleteMutation = useDeleteIiruspReportMutation()
	const { value: issuedRows = [], setValue: setSupplyIssuedRows } = useGamCollectionState<
		InspectionPendingRow[]
	>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setEnduserIssuedRows } = useGamCollectionState<IssuedWorkflowCollectionRow[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<WorkflowNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})

	const records = query.data ?? []
	type RecordItem = (typeof records)[number]

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<IiruspStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [modalMode, setModalMode] = useState<ModalMode>("create")
	const [selectedRecord, setSelectedRecord] = useState<RecordItem | null>(null)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<ItemRow[]>([])
	const [itemDraft, setItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const handledLaunchRef = useRef<string | null>(null)
	const [launchIssuedItemId, setLaunchIssuedItemId] = useState("")

	const launchPayload = useMemo(() => {
		if (searchParams.get("openCreate") !== "1") return null
		const get = (key: string) => (searchParams.get(key) ?? "").trim()
		const launchId = get("launchId") || searchParams.toString()
		const reportDate = get("reportDate") || new Date().toISOString().slice(0, 10)
		const quantity = get("quantity") || "1"
		const unitCost = get("unitCost") || "0"
		const totalCost = calcTotalCost(quantity, unitCost)
		const carryingAmount = calcCarryingAmount(totalCost, "0", "0")
		return {
			launchId,
			issuedItemId: get("issuedItemId"),
			reportDate,
			entityName: get("entityName"),
			accountableOfficer: get("requestedByName"),
			station: get("departmentOffice") || get("entityName"),
			fundCluster: get("fundCluster"),
			actionType: get("actionType"),
			item: {
				inventory: get("category") || "Semi-Expendable",
				dateAcquired: get("issuedDate") || reportDate,
				particularsArticles: get("description"),
				propertyNo: get("stockNo"),
				qty: quantity,
				unitCost,
				totalCost,
				accumulatedDepreciation: "0",
				accumulatedImpairmentLosses: "0",
				carryingAmount,
				remarks: get("lineRemarks") || "Generated from supply issued-item flow.",
			},
		}
	}, [searchParams])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text =
				`${record.iiruspNo} ${record.entityName} ${record.nameOfAccountableOfficer} ${record.station}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const pendingIssuedRows = useMemo(
		() =>
			issuedRows
				.map(row => ensureIssuedItemWorkflow(row))
				.filter(row => isSemiExpendableCategory(row.category))
				.filter(row => row.workflow.stage === "inspection_disposal_required"),
		[issuedRows]
	)

	const metrics = useMemo(
		() => ({
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			submitted: records.filter(r => r.status === "Submitted").length,
			approved: records.filter(r => r.status === "Approved").length,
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

	useEffect(() => {
		if (!launchPayload) return
		if (handledLaunchRef.current === launchPayload.launchId) return
		setBasicForm({
			entityName: launchPayload.entityName,
			nameOfAccountableOfficer: launchPayload.accountableOfficer,
			designation: "End User",
			station: launchPayload.station,
			fundCluster: launchPayload.fundCluster,
			disposal: launchPayload.actionType === "disposal" ? "1" : "0",
			sale: "0",
			transfer: launchPayload.actionType === "return" ? "1" : "0",
			destruction: launchPayload.actionType === "damaged" ? "1" : "0",
			others: launchPayload.actionType === "lost" ? "Lost item incident" : "",
			total: "0",
			appraisedValue: "0",
			recordOfSalesOrNo: "",
			recordOfSalesAmount: "0",
		})
		setItems([
			{
				id: "ITEM-001",
				inventory: launchPayload.item.inventory,
				dateAcquired: launchPayload.item.dateAcquired,
				particularsArticles: launchPayload.item.particularsArticles,
				propertyNo: launchPayload.item.propertyNo,
				qty: launchPayload.item.qty,
				unitCost: launchPayload.item.unitCost,
				totalCost: launchPayload.item.totalCost,
				accumulatedDepreciation: launchPayload.item.accumulatedDepreciation,
				accumulatedImpairmentLosses: launchPayload.item.accumulatedImpairmentLosses,
				carryingAmount: launchPayload.item.carryingAmount,
				remarks: launchPayload.item.remarks,
			},
		])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsCreateOpen(true)
		setLaunchIssuedItemId(launchPayload.issuedItemId)
		handledLaunchRef.current = launchPayload.launchId
	}, [launchPayload])

	// Auto-calc totalCost and carryingAmount from draft
	useEffect(() => {
		const tc = calcTotalCost(itemDraft.qty, itemDraft.unitCost)
		const ca = calcCarryingAmount(
			tc,
			itemDraft.accumulatedDepreciation,
			itemDraft.accumulatedImpairmentLosses
		)
		setItemDraft(prev => ({ ...prev, totalCost: tc, carryingAmount: ca }))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		itemDraft.qty,
		itemDraft.unitCost,
		itemDraft.accumulatedDepreciation,
		itemDraft.accumulatedImpairmentLosses,
	])

	function openCreateModal() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setLaunchIssuedItemId("")
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsCreateOpen(true)
	}

	function openCreateFromIssuedRow(row: InspectionPendingRow) {
		const reportDate = new Date().toISOString().slice(0, 10)
		const quantity = String(row.issuedQty ?? 1)
		const unitCost = "0"
		const totalCost = calcTotalCost(quantity, unitCost)
		const carryingAmount = calcCarryingAmount(totalCost, "0", "0")
		setBasicForm({
			entityName: row.officeName ?? "",
			nameOfAccountableOfficer: row.requestedByName ?? "",
			designation: "End User",
			station: row.officeName ?? "",
			fundCluster: row.fundCluster ?? "",
			disposal: "1",
			sale: "0",
			transfer: "0",
			destruction: "0",
			others: "",
			total: "0",
			appraisedValue: "0",
			recordOfSalesOrNo: "",
			recordOfSalesAmount: "0",
		})
		setItems([
			{
				id: "ITEM-001",
				inventory: row.category ?? "Semi-Expendable",
				dateAcquired: (row.issuedAt ?? reportDate).slice(0, 10),
				particularsArticles: row.description ?? row.stockNo ?? "",
				propertyNo: row.stockNo ?? "",
				qty: quantity,
				unitCost,
				totalCost,
				accumulatedDepreciation: "0",
				accumulatedImpairmentLosses: "0",
				carryingAmount,
				remarks: "Generated from inspection disposal queue.",
			},
		])
		setLaunchIssuedItemId(row.id)
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsCreateOpen(true)
	}

	function openViewModal(record: RecordItem) {
		setSelectedRecord(record)
		setModalMode("view")
		setIsCreateOpen(true)
	}

	function openEditModal(record: RecordItem) {
		setSelectedRecord(record)
		setBasicForm({
			entityName: record.entityName ?? "",
			nameOfAccountableOfficer: record.nameOfAccountableOfficer ?? "",
			designation: record.designation ?? "",
			station: record.station ?? "",
			fundCluster: record.fundCluster ?? "",
			disposal: record.disposal ?? "",
			sale: record.sale ?? "",
			transfer: record.transfer ?? "",
			destruction: record.destruction ?? "",
			others: record.others ?? "",
			total: record.total ?? "0",
			appraisedValue: record.appraisedValue ?? "0",
			recordOfSalesOrNo: record.recordOfSalesOrNo ?? "",
			recordOfSalesAmount: record.recordOfSalesAmount ?? "0",
		})
		setItems(
			record.items.map((item, i) => ({
				id: `ITEM-${String(i + 1).padStart(3, "0")}`,
				inventory: item.inventory ?? "",
				dateAcquired: item.dateAcquired ? item.dateAcquired.slice(0, 10) : "",
				particularsArticles: item.particularsArticles ?? "",
				propertyNo: item.propertyNo ?? "",
				qty: item.qty ?? "0",
				unitCost: item.unitCost ?? "0",
				totalCost: item.totalCost ?? "0",
				accumulatedDepreciation: item.accumulatedDepreciation ?? "0",
				accumulatedImpairmentLosses: item.accumulatedImpairmentLosses ?? "0",
				carryingAmount: item.carryingAmount ?? "0",
				remarks: item.remarks ?? "",
			}))
		)
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setModalMode("edit")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
	}

	function addItem() {
		setFormError(null)
		setItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				...itemDraft,
			},
		])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(item => item.id !== id))
	}

	async function createRecord() {
		setFormError(null)
		if (!basicForm.entityName.trim() || !basicForm.fundCluster.trim()) {
			setFormError("Entity Name and Fund Cluster are required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one inventory item before saving.")
			setActiveTab("items")
			return false
		}
		try {
			const created = await createMutation.mutateAsync({
				entityName: basicForm.entityName.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				designation: basicForm.designation.trim() || undefined,
				station: basicForm.station.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				disposal: basicForm.disposal.trim() || undefined,
				sale: basicForm.sale.trim() || undefined,
				transfer: basicForm.transfer.trim() || undefined,
				destruction: basicForm.destruction.trim() || undefined,
				others: basicForm.others.trim() || undefined,
				total: basicForm.total || undefined,
				appraisedValue: basicForm.appraisedValue || undefined,
				recordOfSalesOrNo: basicForm.recordOfSalesOrNo.trim() || undefined,
				recordOfSalesAmount: basicForm.recordOfSalesAmount || undefined,
				items: items.map(item => ({
					inventory: item.inventory || undefined,
					dateAcquired: item.dateAcquired || undefined,
					particularsArticles: item.particularsArticles || undefined,
					propertyNo: item.propertyNo || undefined,
					qty: item.qty,
					unitCost: item.unitCost,
					totalCost: item.totalCost,
					accumulatedDepreciation: item.accumulatedDepreciation,
					accumulatedImpairmentLosses: item.accumulatedImpairmentLosses,
					carryingAmount: item.carryingAmount,
					remarks: item.remarks || undefined,
				})),
			})
			const workflowIssuedItemId = launchIssuedItemId || launchPayload?.issuedItemId || ""
			if (workflowIssuedItemId) {
				const reportNo =
					(typeof created === "object" && created && "iiruspNo" in created
						? String((created as { iiruspNo?: unknown }).iiruspNo ?? "")
						: "") || `IIRUSP-${new Date().toISOString().slice(0, 10)}`
				linkIssuedReportToWorkflowCollections({
					issuedItemId: workflowIssuedItemId,
					reportCode: "IIRUSP",
					reportNo,
					setSupplyIssuedRows,
					setEnduserIssuedRows,
					setNotifications,
				})
			}
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to save. Please try again."))
			return false
		}
	}

	async function updateRecord() {
		if (!selectedRecord) return false
		setFormError(null)
		if (!basicForm.entityName.trim() || !basicForm.fundCluster.trim()) {
			setFormError("Entity Name and Fund Cluster are required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one inventory item before saving.")
			setActiveTab("items")
			return false
		}
		try {
			await updateMutation.mutateAsync({
				id: selectedRecord.iiruspNo,
				entityName: basicForm.entityName.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				designation: basicForm.designation.trim() || undefined,
				station: basicForm.station.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				disposal: basicForm.disposal.trim() || undefined,
				sale: basicForm.sale.trim() || undefined,
				transfer: basicForm.transfer.trim() || undefined,
				destruction: basicForm.destruction.trim() || undefined,
				others: basicForm.others.trim() || undefined,
				total: basicForm.total || undefined,
				appraisedValue: basicForm.appraisedValue || undefined,
				recordOfSalesOrNo: basicForm.recordOfSalesOrNo.trim() || undefined,
				recordOfSalesAmount: basicForm.recordOfSalesAmount || undefined,
				items: items.map(item => ({
					inventory: item.inventory || undefined,
					dateAcquired: item.dateAcquired || undefined,
					particularsArticles: item.particularsArticles || undefined,
					propertyNo: item.propertyNo || undefined,
					qty: item.qty,
					unitCost: item.unitCost,
					totalCost: item.totalCost,
					accumulatedDepreciation: item.accumulatedDepreciation,
					accumulatedImpairmentLosses: item.accumulatedImpairmentLosses,
					carryingAmount: item.carryingAmount,
					remarks: item.remarks || undefined,
				})),
			})
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(iiruspNo: string, status: IiruspStatus) {
		try {
			await updateMutation.mutateAsync({ id: iiruspNo, status })
		} catch {
			/* silent */
		}
	}

	async function deleteRecord(iiruspNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: iiruspNo })
		} catch {
			/* silent */
		}
	}

	const inputCls = "w-full rounded-md border px-3 py-2 text-sm"
	const inputSmCls = "w-full rounded-md border px-3 py-1.5 text-sm"

	const formPane = (
		<Tabs value={activeTab} onValueChange={setActiveTab}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="items">Inventory Items</TabsTrigger>
			</TabsList>

			{/* ── Tab 1: Basic Info ── */}
			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">IIRUSP Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.iiruspNo
							: "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<StepperTabs
						value={statusFilter}
						onValueChange={value => setStatusFilter(value as IiruspStatus | "All")}
						items={[
							{ value: "All", label: "All", count: metrics.total },
							{ value: "Draft", label: "Draft", count: metrics.draft },
							{ value: "Submitted", label: "Submitted", count: metrics.submitted },
							{ value: "Approved", label: "Approved", count: metrics.approved },
						]}
					/>
					<input
						value={basicForm.entityName}
						onChange={e => setBasicForm(p => ({ ...p, entityName: e.target.value }))}
						placeholder="Entity Name *"
						className={inputCls}
					/>
					<input
						value={basicForm.fundCluster}
						onChange={e => setBasicForm(p => ({ ...p, fundCluster: e.target.value }))}
						placeholder="Fund Cluster *"
						className={inputCls}
					/>
				</div>
				<div className="grid gap-2 md:grid-cols-3">
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">
							Name of Accountable Officer
						</label>
						<input
							value={basicForm.nameOfAccountableOfficer}
							onChange={e =>
								setBasicForm(p => ({ ...p, nameOfAccountableOfficer: e.target.value }))
							}
							placeholder="Full name"
							className={inputSmCls}
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Designation</label>
						<input
							value={basicForm.designation}
							onChange={e => setBasicForm(p => ({ ...p, designation: e.target.value }))}
							placeholder="Designation"
							className={inputSmCls}
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Station</label>
						<input
							value={basicForm.station}
							onChange={e => setBasicForm(p => ({ ...p, station: e.target.value }))}
							placeholder="Station"
							className={inputSmCls}
						/>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Inspection and Disposal
					</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Disposal</label>
							<input
								value={basicForm.disposal}
								onChange={e => setBasicForm(p => ({ ...p, disposal: e.target.value }))}
								placeholder="Disposal"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Sale</label>
							<input
								value={basicForm.sale}
								onChange={e => setBasicForm(p => ({ ...p, sale: e.target.value }))}
								placeholder="Sale"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Transfer</label>
							<input
								value={basicForm.transfer}
								onChange={e => setBasicForm(p => ({ ...p, transfer: e.target.value }))}
								placeholder="Transfer"
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Destruction</label>
							<input
								value={basicForm.destruction}
								onChange={e => setBasicForm(p => ({ ...p, destruction: e.target.value }))}
								placeholder="Destruction"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Others</label>
							<input
								value={basicForm.others}
								onChange={e => setBasicForm(p => ({ ...p, others: e.target.value }))}
								placeholder="Others"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Total</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={basicForm.total}
								onChange={e => setBasicForm(p => ({ ...p, total: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Appraised Value</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={basicForm.appraisedValue}
								onChange={e => setBasicForm(p => ({ ...p, appraisedValue: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Record of Sales — OR No.
							</label>
							<input
								value={basicForm.recordOfSalesOrNo}
								onChange={e => setBasicForm(p => ({ ...p, recordOfSalesOrNo: e.target.value }))}
								placeholder="OR No."
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Record of Sales — Amount
							</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={basicForm.recordOfSalesAmount}
								onChange={e => setBasicForm(p => ({ ...p, recordOfSalesAmount: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
					</div>
				</div>
			</TabsContent>

			{/* ── Tab 2: Inventory Items ── */}
			<TabsContent value="items" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">Inventory</th>
								<th className="border p-1 text-left">Date Acquired</th>
								<th className="border p-1 text-left">Particulars/Articles</th>
								<th className="border p-1 text-left">Property No.</th>
								<th className="border p-1 text-right">Qty</th>
								<th className="border p-1 text-right">Unit Cost</th>
								<th className="border p-1 text-right">Total Cost</th>
								<th className="border p-1 text-right">Acc. Depr.</th>
								<th className="border p-1 text-right">Acc. Impair.</th>
								<th className="border p-1 text-right">Carrying Amt.</th>
								<th className="border p-1 text-left">Remarks</th>
								<th className="border p-1 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{items.map(item => (
								<tr key={item.id}>
									<td className="border p-1">{item.inventory}</td>
									<td className="border p-1">{item.dateAcquired}</td>
									<td className="border p-1">{item.particularsArticles}</td>
									<td className="border p-1">{item.propertyNo}</td>
									<td className="border p-1 text-right">
										{Number(item.qty).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1 text-right">
										{Number(item.unitCost).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1 text-right">
										{Number(item.totalCost).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1 text-right">
										{Number(item.accumulatedDepreciation).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(item.accumulatedImpairmentLosses).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(item.carryingAmount).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1">{item.remarks}</td>
									<td className="border p-1">
										<button
											onClick={() => removeItem(item.id)}
											className="rounded border px-2 py-0.5 text-xs"
										>
											Remove
										</button>
									</td>
								</tr>
							))}
							{items.length === 0 && (
								<tr>
									<td className="text-muted-foreground border p-3 text-center" colSpan={12}>
										No items added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Item</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Inventory</label>
							<input
								value={itemDraft.inventory}
								onChange={e => setItemDraft(p => ({ ...p, inventory: e.target.value }))}
								placeholder="Inventory type"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date Acquired</label>
							<input
								type="date"
								value={itemDraft.dateAcquired}
								onChange={e => setItemDraft(p => ({ ...p, dateAcquired: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Particulars/Articles
							</label>
							<input
								value={itemDraft.particularsArticles}
								onChange={e => setItemDraft(p => ({ ...p, particularsArticles: e.target.value }))}
								placeholder="Description"
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Property No.</label>
							<input
								value={itemDraft.propertyNo}
								onChange={e => setItemDraft(p => ({ ...p, propertyNo: e.target.value }))}
								placeholder="Property No."
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Qty.</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={itemDraft.qty}
								onChange={e => setItemDraft(p => ({ ...p, qty: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Unit Cost</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={itemDraft.unitCost}
								onChange={e => setItemDraft(p => ({ ...p, unitCost: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Total Cost (auto)
							</label>
							<input
								readOnly
								value={Number(itemDraft.totalCost).toLocaleString("en-PH", {
									minimumFractionDigits: 2,
								})}
								className={`${inputSmCls} dark:bg-muted/35 bg-gray-50`}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Accumulated Depreciation
							</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={itemDraft.accumulatedDepreciation}
								onChange={e =>
									setItemDraft(p => ({ ...p, accumulatedDepreciation: e.target.value }))
								}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Accumulated Impairment Losses
							</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={itemDraft.accumulatedImpairmentLosses}
								onChange={e =>
									setItemDraft(p => ({ ...p, accumulatedImpairmentLosses: e.target.value }))
								}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Carrying Amount (auto)
							</label>
							<input
								readOnly
								value={Number(itemDraft.carryingAmount).toLocaleString("en-PH", {
									minimumFractionDigits: 2,
								})}
								className={`${inputSmCls} dark:bg-muted/35 bg-gray-50`}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Remarks</label>
							<input
								value={itemDraft.remarks}
								onChange={e => setItemDraft(p => ({ ...p, remarks: e.target.value }))}
								placeholder="Remarks"
								className={inputSmCls}
							/>
						</div>
					</div>
					<button onClick={addItem} className="bg-primary rounded-md px-3 py-2 text-sm text-white">
						Add Item
					</button>
				</div>
			</TabsContent>
		</Tabs>
	)

	const previewForForm = (
		<IiruspPreview
			iiruspNo={modalMode === "edit" && selectedRecord ? selectedRecord.iiruspNo : "Auto-generated"}
			entityName={basicForm.entityName}
			nameOfAccountableOfficer={basicForm.nameOfAccountableOfficer}
			designation={basicForm.designation}
			station={basicForm.station}
			fundCluster={basicForm.fundCluster}
			disposal={basicForm.disposal}
			sale={basicForm.sale}
			transfer={basicForm.transfer}
			destruction={basicForm.destruction}
			others={basicForm.others}
			total={basicForm.total}
			appraisedValue={basicForm.appraisedValue}
			recordOfSalesOrNo={basicForm.recordOfSalesOrNo}
			recordOfSalesAmount={basicForm.recordOfSalesAmount}
			items={[...items, itemDraft].map(item => ({
				inventory: item.inventory,
				dateAcquired: item.dateAcquired,
				particularsArticles: item.particularsArticles,
				propertyNo: item.propertyNo,
				qty: item.qty,
				unitCost: item.unitCost,
				totalCost: item.totalCost,
				accumulatedDepreciation: item.accumulatedDepreciation,
				accumulatedImpairmentLosses: item.accumulatedImpairmentLosses,
				carryingAmount: item.carryingAmount,
				remarks: item.remarks,
			}))}
		/>
	)

	const previewForView = selectedRecord ? (
		<IiruspPreview
			iiruspNo={selectedRecord.iiruspNo}
			entityName={selectedRecord.entityName ?? ""}
			nameOfAccountableOfficer={selectedRecord.nameOfAccountableOfficer ?? ""}
			designation={selectedRecord.designation ?? ""}
			station={selectedRecord.station ?? ""}
			fundCluster={selectedRecord.fundCluster ?? ""}
			disposal={selectedRecord.disposal ?? ""}
			sale={selectedRecord.sale ?? ""}
			transfer={selectedRecord.transfer ?? ""}
			destruction={selectedRecord.destruction ?? ""}
			others={selectedRecord.others ?? ""}
			total={selectedRecord.total ?? "0"}
			appraisedValue={selectedRecord.appraisedValue ?? "0"}
			recordOfSalesOrNo={selectedRecord.recordOfSalesOrNo ?? ""}
			recordOfSalesAmount={selectedRecord.recordOfSalesAmount ?? "0"}
			items={selectedRecord.items.map(item => ({
				inventory: item.inventory ?? "",
				dateAcquired: item.dateAcquired ?? "",
				particularsArticles: item.particularsArticles ?? "",
				propertyNo: item.propertyNo ?? "",
				qty: item.qty ?? "0",
				unitCost: item.unitCost ?? "0",
				totalCost: item.totalCost ?? "0",
				accumulatedDepreciation: item.accumulatedDepreciation ?? "0",
				accumulatedImpairmentLosses: item.accumulatedImpairmentLosses ?? "0",
				carryingAmount: item.carryingAmount ?? "0",
				remarks: item.remarks ?? "",
			}))}
		/>
	) : null

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create IIRUSP"
			onCreate={openCreateModal}
			storyTitle="Inventory and Inspection Report of Unserviceable Semi-Expendable Property"
			story="As a Supply Officer, I want to document unserviceable semi-expendable property by listing inventory items with their depreciation and carrying amounts, along with disposal recommendations."
			regulatoryBasis="COA GAM prescribed IIRUSP form for reporting unserviceable semi-expendable property."
			schemaTables={[
				{
					name: "iirusp_reports",
					columns: [
						"id",
						"iiruspNo",
						"entityName",
						"nameOfAccountableOfficer",
						"designation",
						"station",
						"fundCluster",
						"disposal",
						"sale",
						"transfer",
						"destruction",
						"others",
						"total",
						"appraisedValue",
						"recordOfSalesOrNo",
						"recordOfSalesAmount",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "iirusp_report_items",
					columns: [
						"id",
						"iiruspReportId",
						"lineNo",
						"inventory",
						"dateAcquired",
						"particularsArticles",
						"propertyNo",
						"qty",
						"unitCost",
						"totalCost",
						"accumulatedDepreciation",
						"accumulatedImpairmentLosses",
						"carryingAmount",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"IIRUSP captures all header fields (entity, accountable officer, designation, station, fund cluster).",
				"Inventory items include all accounting fields (qty, unit cost, total cost, accumulated depreciation, impairment losses, carrying amount).",
				"Total Cost auto-calculates from Qty × Unit Cost; Carrying Amount auto-calculates from Total Cost − Depreciation − Impairment.",
				"Inspection and Disposal section (Disposal/Sale/Transfer/Destruction/Others/Total/Appraised Value/Record of Sales) is captured.",
				"Document preview matches the official IIRUSP form layout.",
				"Records persist to database on save.",
			]}
		/>
	)

	if (query.isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Inventory and Inspection Report of Unserviceable Semi-Expendable Property (IIRUSP)"
				description="Document unserviceable semi-expendable property for inspection and disposal."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/reports/iirusp")) {
		return (
			<PsmsModulePage
				title="Inventory and Inspection Report of Unserviceable Semi-Expendable Property (IIRUSP)"
				description="Document unserviceable semi-expendable property for inspection and disposal."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only inspection and system-admin accounts can create IIRUSP reports.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Inventory and Inspection Report of Unserviceable Semi-Expendable Property (IIRUSP)"
			description="Document unserviceable semi-expendable property for inspection and disposal."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={metrics.submitted}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={metrics.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="mb-3">
						<h3 className="text-sm font-semibold">Pending Disposal from Issued Items</h3>
						<p className="text-muted-foreground text-xs">
							Semi-expendable rows marked for disposal after RPCSP inspection decision.
						</p>
					</div>
					{pendingIssuedRows.length === 0 ? (
						<div className="text-muted-foreground rounded-md border border-dashed px-3 py-3 text-sm">
							No pending issued-item workflows for IIRUSP disposal.
						</div>
					) : (
						<RecordTableViewport className="">
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">RIS</th>
										<th className="px-3 py-2 text-left">Item</th>
										<th className="px-3 py-2 text-left">Accountable Officer</th>
										<th className="px-3 py-2 text-left">Stage</th>
										<th className="px-3 py-2 text-left">Action</th>
									</tr>
								</thead>
								<tbody>
									{pendingIssuedRows.map(row => (
										<tr key={`iirusp-pending-${row.id}`} className="border-b align-top">
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{row.risNo ?? "—"}
											</td>
											<td className="px-3 py-2">
												<p className="font-medium">{row.description ?? row.stockNo ?? row.id}</p>
												<p className="text-muted-foreground text-xs">{row.stockNo ?? "—"}</p>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{row.requestedByName ?? "—"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{row.workflow?.stage ?? "inspection_disposal_required"}
											</td>
											<td className="px-3 py-2">
												<RowActionsMenu label={`Actions for ${row.risNo ?? row.id}`}>
													<Button
														size="sm"
														type="button"
														onClick={() => openCreateFromIssuedRow(row)}
													>
														Create IIRUSP
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					)}
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search IIRUSP No., entity, officer..."
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">IIRUSP No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund Cluster</th>
									<th className="px-3 py-2 text-left">Accountable Officer</th>
									<th className="px-3 py-2 text-right">Items</th>
									<th className="px-3 py-2 text-right">Total</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.iiruspNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.entityName}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.nameOfAccountableOfficer}</p>
											<p>{record.designation}</p>
											<p>{record.station}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
										<td className="px-3 py-2 text-right text-xs">
											{Number(record.total ?? "0").toLocaleString("en-PH", {
												minimumFractionDigits: 2,
											})}
										</td>
										<td className="px-3 py-2">
											<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={target => openViewModal(target)}
												onEdit={target => openEditModal(target)}
												onDelete={target => {
													void deleteRecord(target.iiruspNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.iiruspNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.iiruspNo, "Approved")
														},
													},
												]}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={7}>
											No IIRUSP records found.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</RecordTableViewport>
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
				title={
					modalMode === "create"
						? "Add IIRUSP Record"
						: modalMode === "edit"
							? "Edit IIRUSP Record"
							: "View IIRUSP Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Fill in basic info and inventory items. Live preview updates on the right."
				}
				createLabel={
					modalMode === "create"
						? "Create IIRUSP"
						: modalMode === "edit"
							? "Update IIRUSP"
							: "Close"
				}
				onReset={modalMode !== "view" ? resetCreateForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.iiruspNo, "Approved")
							}
						: undefined
				}
				onCreate={async () => {
					if (modalMode === "view") {
						setIsCreateOpen(false)
						return
					}
					if (modalMode === "edit") {
						const ok = await updateRecord()
						if (ok) setIsCreateOpen(false)
						return
					}
					const ok = await createRecord()
					if (ok) setIsCreateOpen(false)
				}}
				form={formPane}
				preview={modalMode === "view" ? previewForView : previewForForm}
			/>
		</PsmsModulePage>
	)
}
