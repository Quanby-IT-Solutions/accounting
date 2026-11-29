"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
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
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { RpcppePreview } from "@/features/gam/components/rpcppe-preview"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useCreateRpcppeReportMutation,
	useDeleteRpcppeReportMutation,
	useRpcppeReportsQuery,
	useUpdateRpcppeReportMutation,
} from "@/features/gam/rpcppe-reports/api/use-rpcppe-reports"
import {
	ensureIssuedItemWorkflow,
	isPpeCategory,
} from "@/features/gam/workflows/issued-item-workflow"
import {
	applyInspectionDecisionToWorkflowCollections,
	linkIssuedReportToWorkflowCollections,
	type IssuedWorkflowCollectionRow,
	type WorkflowNotification,
} from "@/features/gam/workflows/report-linking"

type RpcppeStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type LineRow = {
	id: string
	article: string
	description: string
	propertyNumber: string
	unitOfMeasure: string
	unitValue: string
	quantityPerPropertyCard: string
	quantityPerPhysicalCount: string
	shortageOverageQuantity: string
	shortageOverageValue: string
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
	typeOfPropertyPlantEquipment: "",
	fundCluster: "",
	nameOfAccountableOfficer: "",
	officialDesignation: "",
	entityName: "",
	dateOfAssumption: "",
	inventoryCommitteeSignature: "",
	headOfAgencySignature: "",
	coaRepresentativeSignature: "",
}

const EMPTY_LINE_DRAFT = {
	article: "",
	description: "",
	propertyNumber: "",
	unitOfMeasure: "",
	unitValue: "0",
	quantityPerPropertyCard: "0",
	quantityPerPhysicalCount: "0",
	shortageOverageQuantity: "0",
	shortageOverageValue: "0",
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

export default function Page() {
	const router = useRouter()
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const query = useRpcppeReportsQuery()
	const createMutation = useCreateRpcppeReportMutation()
	const updateMutation = useUpdateRpcppeReportMutation()
	const deleteMutation = useDeleteRpcppeReportMutation()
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
	const [statusFilter, setStatusFilter] = useState<RpcppeStatus | "All">("All")
	const [isModalOpen, setIsModalOpen] = useState(false)
	const [modalMode, setModalMode] = useState<ModalMode>("create")
	const [selectedRecord, setSelectedRecord] = useState<RecordItem | null>(null)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [lines, setLines] = useState<LineRow[]>([])
	const [lineDraft, setLineDraft] = useState({ ...EMPTY_LINE_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const handledLaunchRef = useRef<string | null>(null)
	const [launchIssuedItemId, setLaunchIssuedItemId] = useState("")
	const [decisionTarget, setDecisionTarget] = useState<{
		issuedItemId: string
		reportNo: string
	} | null>(null)

	const launchPayload = useMemo(() => {
		if (searchParams.get("openCreate") !== "1") return null
		const get = (key: string) => (searchParams.get(key) ?? "").trim()
		const launchId = get("launchId") || searchParams.toString()
		const reportDate = get("reportDate") || new Date().toISOString().slice(0, 10)
		const quantity = Number(get("quantity") || "0")
		const onHand = get("lineOnHandPerCount")
		const shortage = get("lineShortageOverage")
		const onHandQty = onHand || (quantity > 0 ? String(quantity) : "0")
		const shortageQty = shortage || "0"
		return {
			launchId,
			issuedItemId: get("issuedItemId"),
			reportDate,
			typeOfPropertyPlantEquipment: get("category") || "PPE",
			fundCluster: get("fundCluster"),
			accountableOfficer: get("requestedByName"),
			entityName: get("entityName"),
			issuedBy: get("issuedBy"),
			article: get("lineArticle") || get("category"),
			description: get("lineDescription") || get("description"),
			propertyNumber: get("lineStockNo") || get("stockNo"),
			unitOfMeasure: get("lineUnitOfMeasure") || get("unit"),
			unitValue: get("lineUnitValue") || "0",
			quantityPerPropertyCard: get("lineBalancePerCard") || String(Math.max(quantity, 0)),
			quantityPerPhysicalCount: onHandQty,
			shortageOverageQuantity: shortageQty,
			shortageOverageValue: "0",
			remarks: get("lineRemarks") || "Generated from supply issued-item flow.",
		}
	}, [searchParams])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text =
				`${record.rpcppeNo} ${record.entityName ?? ""} ${record.nameOfAccountableOfficer ?? ""} ${record.typeOfPropertyPlantEquipment ?? ""}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const pendingIssuedRows = useMemo(
		() =>
			issuedRows
				.map(row => ensureIssuedItemWorkflow(row))
				.filter(row => isPpeCategory(row.category))
				.filter(row => row.workflow.stage === "for_inspection"),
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
		const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
		if (page > totalPages) setPage(totalPages)
	}, [filteredRecords.length, page, pageSize])

	useEffect(() => {
		if (!launchPayload) return
		if (handledLaunchRef.current === launchPayload.launchId) return
		setBasicForm({
			typeOfPropertyPlantEquipment: launchPayload.typeOfPropertyPlantEquipment,
			fundCluster: launchPayload.fundCluster,
			nameOfAccountableOfficer: launchPayload.accountableOfficer,
			officialDesignation: "End User",
			entityName: launchPayload.entityName,
			dateOfAssumption: launchPayload.reportDate,
			inventoryCommitteeSignature: launchPayload.issuedBy,
			headOfAgencySignature: launchPayload.issuedBy,
			coaRepresentativeSignature: launchPayload.issuedBy,
		})
		setLines([
			{
				id: "LINE-001",
				article: launchPayload.article,
				description: launchPayload.description,
				propertyNumber: launchPayload.propertyNumber,
				unitOfMeasure: launchPayload.unitOfMeasure,
				unitValue: launchPayload.unitValue,
				quantityPerPropertyCard: launchPayload.quantityPerPropertyCard,
				quantityPerPhysicalCount: launchPayload.quantityPerPhysicalCount,
				shortageOverageQuantity: launchPayload.shortageOverageQuantity,
				shortageOverageValue: launchPayload.shortageOverageValue,
				remarks: launchPayload.remarks,
			},
		])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsModalOpen(true)
		setLaunchIssuedItemId(launchPayload.issuedItemId)
		handledLaunchRef.current = launchPayload.launchId
	}, [launchPayload])

	function openCreateModal() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setLines([])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setFormError(null)
		setLaunchIssuedItemId("")
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsModalOpen(true)
	}

	function openCreateFromIssuedRow(row: InspectionPendingRow) {
		const reportDate = new Date().toISOString().slice(0, 10)
		const issuedQty = Number(row.issuedQty ?? 0)
		setBasicForm({
			typeOfPropertyPlantEquipment: row.category ?? "PPE",
			fundCluster: row.fundCluster ?? "",
			nameOfAccountableOfficer: row.requestedByName ?? "",
			officialDesignation: "End User",
			entityName: row.officeName ?? "",
			dateOfAssumption: reportDate,
			inventoryCommitteeSignature: row.issuedBy ?? "",
			headOfAgencySignature: row.issuedBy ?? "",
			coaRepresentativeSignature: row.issuedBy ?? "",
		})
		setLines([
			{
				id: "LINE-001",
				article: row.category ?? "PPE",
				description: row.description ?? row.stockNo ?? "",
				propertyNumber: row.stockNo ?? "",
				unitOfMeasure: row.unit ?? "unit",
				unitValue: "0",
				quantityPerPropertyCard: String(Math.max(issuedQty, 0)),
				quantityPerPhysicalCount: String(Math.max(issuedQty, 0)),
				shortageOverageQuantity: "0",
				shortageOverageValue: "0",
				remarks: "Generated from pending issued-item inspection queue.",
			},
		])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setLaunchIssuedItemId(row.id)
		setFormError(null)
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsModalOpen(true)
	}

	function openViewModal(record: RecordItem) {
		setSelectedRecord(record)
		setModalMode("view")
		setIsModalOpen(true)
	}

	function openEditModal(record: RecordItem) {
		setSelectedRecord(record)
		setBasicForm({
			typeOfPropertyPlantEquipment: record.typeOfPropertyPlantEquipment ?? "",
			fundCluster: record.fundCluster ?? "",
			nameOfAccountableOfficer: record.nameOfAccountableOfficer ?? "",
			officialDesignation: record.officialDesignation ?? "",
			entityName: record.entityName ?? "",
			dateOfAssumption: record.dateOfAssumption ? record.dateOfAssumption.slice(0, 10) : "",
			inventoryCommitteeSignature: record.inventoryCommitteeSignature ?? "",
			headOfAgencySignature: record.headOfAgencySignature ?? "",
			coaRepresentativeSignature: record.coaRepresentativeSignature ?? "",
		})
		setLines(
			record.lines.map((line, i) => ({
				id: `LINE-${String(i + 1).padStart(3, "0")}`,
				article: line.article ?? "",
				description: line.description ?? "",
				propertyNumber: line.propertyNumber ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				unitValue: line.unitValue ?? "0",
				quantityPerPropertyCard: line.quantityPerPropertyCard ?? "0",
				quantityPerPhysicalCount: line.quantityPerPhysicalCount ?? "0",
				shortageOverageQuantity: line.shortageOverageQuantity ?? "0",
				shortageOverageValue: line.shortageOverageValue ?? "0",
				remarks: line.remarks ?? "",
			}))
		)
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setModalMode("edit")
		setIsModalOpen(true)
	}

	function resetForm() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setLines([])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setFormError(null)
		setActiveTab("basic")
	}

	function addLine() {
		setFormError(null)
		setLines(prev => [
			...prev,
			{ id: `LINE-${String(prev.length + 1).padStart(3, "0")}`, ...lineDraft },
		])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
	}

	function removeLine(id: string) {
		setLines(prev => prev.filter(l => l.id !== id))
	}

	async function createRecord() {
		setFormError(null)
		if (!basicForm.entityName.trim() || !basicForm.fundCluster.trim()) {
			setFormError("Entity Name and Fund Cluster are required.")
			setActiveTab("basic")
			return false
		}
		if (lines.length === 0) {
			setFormError("Add at least one line item before saving.")
			setActiveTab("lines")
			return false
		}
		try {
			const created = await createMutation.mutateAsync({
				typeOfPropertyPlantEquipment: basicForm.typeOfPropertyPlantEquipment.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				officialDesignation: basicForm.officialDesignation.trim() || undefined,
				entityName: basicForm.entityName.trim() || undefined,
				dateOfAssumption: basicForm.dateOfAssumption || undefined,
				inventoryCommitteeSignature: basicForm.inventoryCommitteeSignature.trim() || undefined,
				headOfAgencySignature: basicForm.headOfAgencySignature.trim() || undefined,
				coaRepresentativeSignature: basicForm.coaRepresentativeSignature.trim() || undefined,
				lines: lines.map(line => ({
					article: line.article || undefined,
					description: line.description || undefined,
					propertyNumber: line.propertyNumber || undefined,
					unitOfMeasure: line.unitOfMeasure || undefined,
					unitValue: line.unitValue,
					quantityPerPropertyCard: line.quantityPerPropertyCard,
					quantityPerPhysicalCount: line.quantityPerPhysicalCount,
					shortageOverageQuantity: line.shortageOverageQuantity,
					shortageOverageValue: line.shortageOverageValue,
					remarks: line.remarks || undefined,
				})),
			})
			const workflowIssuedItemId = launchIssuedItemId || launchPayload?.issuedItemId || ""
			if (workflowIssuedItemId) {
				const reportNo =
					(typeof created === "object" && created && "rpcppeNo" in created
						? String((created as { rpcppeNo?: unknown }).rpcppeNo ?? "")
						: "") || `RPCPPE-${new Date().toISOString().slice(0, 10)}`
				linkIssuedReportToWorkflowCollections({
					issuedItemId: workflowIssuedItemId,
					reportCode: "RPCPPE",
					reportNo,
					setSupplyIssuedRows,
					setEnduserIssuedRows,
					setNotifications,
				})
				setDecisionTarget({
					issuedItemId: workflowIssuedItemId,
					reportNo,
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
		if (lines.length === 0) {
			setFormError("Add at least one line item before saving.")
			setActiveTab("lines")
			return false
		}
		try {
			await updateMutation.mutateAsync({
				id: selectedRecord.rpcppeNo,
				typeOfPropertyPlantEquipment: basicForm.typeOfPropertyPlantEquipment.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				officialDesignation: basicForm.officialDesignation.trim() || undefined,
				entityName: basicForm.entityName.trim() || undefined,
				dateOfAssumption: basicForm.dateOfAssumption || undefined,
				inventoryCommitteeSignature: basicForm.inventoryCommitteeSignature.trim() || undefined,
				headOfAgencySignature: basicForm.headOfAgencySignature.trim() || undefined,
				coaRepresentativeSignature: basicForm.coaRepresentativeSignature.trim() || undefined,
				lines: lines.map(line => ({
					article: line.article || undefined,
					description: line.description || undefined,
					propertyNumber: line.propertyNumber || undefined,
					unitOfMeasure: line.unitOfMeasure || undefined,
					unitValue: line.unitValue,
					quantityPerPropertyCard: line.quantityPerPropertyCard,
					quantityPerPhysicalCount: line.quantityPerPhysicalCount,
					shortageOverageQuantity: line.shortageOverageQuantity,
					shortageOverageValue: line.shortageOverageValue,
					remarks: line.remarks || undefined,
				})),
			})
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(rpcppeNo: string, status: RpcppeStatus) {
		try {
			await updateMutation.mutateAsync({ id: rpcppeNo, status })
		} catch {
			/* silent */
		}
	}

	async function deleteRecord(rpcppeNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: rpcppeNo })
		} catch {
			/* silent */
		}
	}

	function applyInspectionDecision(decision: "Still Active" | "For Disposal") {
		if (!decisionTarget) return
		applyInspectionDecisionToWorkflowCollections({
			issuedItemId: decisionTarget.issuedItemId,
			decision,
			setSupplyIssuedRows,
			setEnduserIssuedRows,
			setNotifications,
		})
		const targetRow = issuedRows.find(row => row.id === decisionTarget.issuedItemId)
		setDecisionTarget(null)
		setLaunchIssuedItemId("")
		if (decision === "For Disposal" && targetRow) {
			const reportDate = new Date().toISOString().slice(0, 10)
			const params = new URLSearchParams({
				openCreate: "1",
				launchId: `launch-${Date.now()}`,
				issuedItemId: targetRow.id,
				flowType: "ppe",
				actionType: "disposal",
				f_asAt: reportDate,
				f_entityName: targetRow.officeName ?? "",
				f_fundCluster: targetRow.fundCluster ?? "",
				f_nameOfAccountableOfficer: targetRow.requestedByName ?? "",
				f_designation: "End User",
				f_station: targetRow.officeName ?? "",
				f_inventory: targetRow.category ?? "PPE",
				f_dateAcquired: (targetRow.issuedAt ?? reportDate).slice(0, 10),
				f_particularsArticles: targetRow.description ?? "",
				f_propertyNo: targetRow.stockNo ?? "",
				f_qty: String(targetRow.issuedQty ?? 1),
				f_unitCost: "0",
				f_totalCost: "0",
				f_accumulatedDepreciation: "0",
				f_carryingAmount: "0",
				f_remarks: "Generated from RPCPPE inspection decision.",
				f_disposal: "For Disposal",
				f_sale: "0",
				f_transfer: "0",
				f_destruction: "0",
				f_othersSpecify: "",
				f_total: "0",
				f_appraisedValue: "0",
				f_recordOfSalesOrNo: "",
				f_recordOfSalesAmount: "0",
				f_accountableOfficerSignatory: targetRow.requestedByName ?? "",
				f_authorizedOfficialSignatory: targetRow.issuedBy ?? "",
				f_accountableOfficerDesignationFooter: "End User",
				f_authorizedOfficialDesignation: "Supply Officer",
				f_inspectionOfficerSignatory: "Inspection Officer",
				f_witnessSignatory: "Witness",
				f_witnessDispositionDay: String(new Date().getDate()),
				f_witnessDispositionMonth: new Date().toLocaleDateString("en-PH", { month: "long" }),
			})
			router.push(`/reports/iirup?${params.toString()}`)
		}
	}

	const inputCls = "w-full rounded-md border px-3 py-2 text-sm"
	const inputSmCls = "w-full rounded-md border px-3 py-1.5 text-sm"

	const formPane = (
		<Tabs value={activeTab} onValueChange={setActiveTab}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="lines">Line Items</TabsTrigger>
			</TabsList>

			{/* ── Tab 1: Basic Info ── */}
			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">RPCPPE Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.rpcppeNo
							: "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Entity Name *</label>
						<input
							value={basicForm.entityName}
							onChange={e => setBasicForm(p => ({ ...p, entityName: e.target.value }))}
							placeholder="Entity Name"
							className={inputCls}
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Fund Cluster *</label>
						<input
							value={basicForm.fundCluster}
							onChange={e => setBasicForm(p => ({ ...p, fundCluster: e.target.value }))}
							placeholder="Fund Cluster"
							className={inputCls}
						/>
					</div>
				</div>

				<div>
					<label className="text-muted-foreground mb-0.5 block text-xs">
						Type of Property, Plant and Equipment
					</label>
					<input
						value={basicForm.typeOfPropertyPlantEquipment}
						onChange={e =>
							setBasicForm(p => ({ ...p, typeOfPropertyPlantEquipment: e.target.value }))
						}
						placeholder="e.g. Office Equipment, Motor Vehicle"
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
						<label className="text-muted-foreground mb-0.5 block text-xs">
							Official Designation
						</label>
						<input
							value={basicForm.officialDesignation}
							onChange={e => setBasicForm(p => ({ ...p, officialDesignation: e.target.value }))}
							placeholder="Designation"
							className={inputSmCls}
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Date of Assumption</label>
						<input
							type="date"
							value={basicForm.dateOfAssumption}
							onChange={e => setBasicForm(p => ({ ...p, dateOfAssumption: e.target.value }))}
							className={inputSmCls}
						/>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Signatories</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Inventory Committee Chair
							</label>
							<input
								value={basicForm.inventoryCommitteeSignature}
								onChange={e =>
									setBasicForm(p => ({ ...p, inventoryCommitteeSignature: e.target.value }))
								}
								placeholder="Name"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Head of Agency / Authorized Rep.
							</label>
							<input
								value={basicForm.headOfAgencySignature}
								onChange={e => setBasicForm(p => ({ ...p, headOfAgencySignature: e.target.value }))}
								placeholder="Name"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								COA Representative
							</label>
							<input
								value={basicForm.coaRepresentativeSignature}
								onChange={e =>
									setBasicForm(p => ({ ...p, coaRepresentativeSignature: e.target.value }))
								}
								placeholder="Name"
								className={inputSmCls}
							/>
						</div>
					</div>
				</div>
			</TabsContent>

			{/* ── Tab 2: Line Items ── */}
			<TabsContent value="lines" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">Article</th>
								<th className="border p-1 text-left">Description</th>
								<th className="border p-1 text-left">Prop. No.</th>
								<th className="border p-1 text-left">Unit</th>
								<th className="border p-1 text-right">Unit Value</th>
								<th className="border p-1 text-right">Qty/Card</th>
								<th className="border p-1 text-right">Qty/Count</th>
								<th className="border p-1 text-right">S/O Qty</th>
								<th className="border p-1 text-right">S/O Value</th>
								<th className="border p-1 text-left">Remarks</th>
								<th className="border p-1">Action</th>
							</tr>
						</thead>
						<tbody>
							{lines.map(line => (
								<tr key={line.id}>
									<td className="border p-1">{line.article}</td>
									<td className="border p-1">{line.description}</td>
									<td className="border p-1">{line.propertyNumber}</td>
									<td className="border p-1">{line.unitOfMeasure}</td>
									<td className="border p-1 text-right">
										{Number(line.unitValue).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1 text-right">
										{Number(line.quantityPerPropertyCard).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.quantityPerPhysicalCount).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.shortageOverageQuantity).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.shortageOverageValue).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1">{line.remarks}</td>
									<td className="border p-1">
										<button
											onClick={() => removeLine(line.id)}
											className="rounded border px-2 py-0.5 text-xs"
										>
											Remove
										</button>
									</td>
								</tr>
							))}
							{lines.length === 0 && (
								<tr>
									<td className="text-muted-foreground border p-3 text-center" colSpan={11}>
										No line items added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Line Item</p>
					<div className="grid gap-2 md:grid-cols-4">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Article</label>
							<input
								value={lineDraft.article}
								onChange={e => setLineDraft(p => ({ ...p, article: e.target.value }))}
								placeholder="Article"
								className={inputSmCls}
							/>
						</div>
						<div className="md:col-span-2">
							<label className="text-muted-foreground mb-0.5 block text-xs">Description</label>
							<input
								value={lineDraft.description}
								onChange={e => setLineDraft(p => ({ ...p, description: e.target.value }))}
								placeholder="Description"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Property Number</label>
							<input
								value={lineDraft.propertyNumber}
								onChange={e => setLineDraft(p => ({ ...p, propertyNumber: e.target.value }))}
								placeholder="Property No."
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-5">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Unit of Measure</label>
							<input
								value={lineDraft.unitOfMeasure}
								onChange={e => setLineDraft(p => ({ ...p, unitOfMeasure: e.target.value }))}
								placeholder="pc, set..."
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Unit Value</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={lineDraft.unitValue}
								onChange={e => setLineDraft(p => ({ ...p, unitValue: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Qty per Property Card
							</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={lineDraft.quantityPerPropertyCard}
								onChange={e =>
									setLineDraft(p => ({ ...p, quantityPerPropertyCard: e.target.value }))
								}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Qty per Physical Count
							</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={lineDraft.quantityPerPhysicalCount}
								onChange={e =>
									setLineDraft(p => ({ ...p, quantityPerPhysicalCount: e.target.value }))
								}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Shortage/Overage Qty
							</label>
							<input
								type="number"
								step="0.01"
								value={lineDraft.shortageOverageQuantity}
								onChange={e =>
									setLineDraft(p => ({ ...p, shortageOverageQuantity: e.target.value }))
								}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Shortage/Overage Value
							</label>
							<input
								type="number"
								step="0.01"
								value={lineDraft.shortageOverageValue}
								onChange={e => setLineDraft(p => ({ ...p, shortageOverageValue: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Remarks</label>
							<input
								value={lineDraft.remarks}
								onChange={e => setLineDraft(p => ({ ...p, remarks: e.target.value }))}
								placeholder="Remarks"
								className={inputSmCls}
							/>
						</div>
					</div>
					<button onClick={addLine} className="bg-primary rounded-md px-3 py-2 text-sm text-white">
						Add Line
					</button>
				</div>
			</TabsContent>
		</Tabs>
	)

	const previewProps = (mode: "form" | "view") => {
		const src = mode === "view" && selectedRecord ? selectedRecord : null
		return {
			rpcppeNo: src ? src.rpcppeNo : "Auto-generated",
			typeOfPropertyPlantEquipment: src
				? (src.typeOfPropertyPlantEquipment ?? "")
				: basicForm.typeOfPropertyPlantEquipment,
			fundCluster: src ? (src.fundCluster ?? "") : basicForm.fundCluster,
			nameOfAccountableOfficer: src
				? (src.nameOfAccountableOfficer ?? "")
				: basicForm.nameOfAccountableOfficer,
			officialDesignation: src ? (src.officialDesignation ?? "") : basicForm.officialDesignation,
			entityName: src ? (src.entityName ?? "") : basicForm.entityName,
			dateOfAssumption: src ? (src.dateOfAssumption ?? "") : basicForm.dateOfAssumption,
			inventoryCommitteeSignature: src
				? (src.inventoryCommitteeSignature ?? "")
				: basicForm.inventoryCommitteeSignature,
			headOfAgencySignature: src
				? (src.headOfAgencySignature ?? "")
				: basicForm.headOfAgencySignature,
			coaRepresentativeSignature: src
				? (src.coaRepresentativeSignature ?? "")
				: basicForm.coaRepresentativeSignature,
			lines: src
				? src.lines.map(l => ({
						article: l.article ?? "",
						description: l.description ?? "",
						propertyNumber: l.propertyNumber ?? "",
						unitOfMeasure: l.unitOfMeasure ?? "",
						unitValue: l.unitValue ?? "0",
						quantityPerPropertyCard: l.quantityPerPropertyCard ?? "0",
						quantityPerPhysicalCount: l.quantityPerPhysicalCount ?? "0",
						shortageOverageQuantity: l.shortageOverageQuantity ?? "0",
						shortageOverageValue: l.shortageOverageValue ?? "0",
						remarks: l.remarks ?? "",
					}))
				: [...lines, lineDraft].map(l => ({
						article: l.article,
						description: l.description,
						propertyNumber: l.propertyNumber,
						unitOfMeasure: l.unitOfMeasure,
						unitValue: l.unitValue,
						quantityPerPropertyCard: l.quantityPerPropertyCard,
						quantityPerPhysicalCount: l.quantityPerPhysicalCount,
						shortageOverageQuantity: l.shortageOverageQuantity,
						shortageOverageValue: l.shortageOverageValue,
						remarks: l.remarks,
					})),
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create RPCPPE"
			onCreate={openCreateModal}
			storyTitle="Report on the Physical Count of Property, Plant and Equipment"
			story="As an Inventory Committee member, I want to document the physical count of PPE by comparing quantities per property card against the actual physical count, capturing any shortage or overage."
			regulatoryBasis="COA GAM Appendix 73 — prescribed RPCPPE form for reporting physical count of PPE."
			schemaTables={[
				{
					name: "rpcppe_reports",
					columns: [
						"id",
						"rpcppeNo",
						"typeOfPropertyPlantEquipment",
						"fundCluster",
						"nameOfAccountableOfficer",
						"officialDesignation",
						"entityName",
						"dateOfAssumption",
						"inventoryCommitteeSignature",
						"headOfAgencySignature",
						"coaRepresentativeSignature",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rpcppe_lines",
					columns: [
						"id",
						"rpcppeId",
						"lineNo",
						"article",
						"description",
						"propertyNumber",
						"unitOfMeasure",
						"unitValue",
						"quantityPerPropertyCard",
						"quantityPerPhysicalCount",
						"shortageOverageQuantity",
						"shortageOverageValue",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"RPCPPE captures all header fields (entity, fund cluster, type of PPE, accountable officer, designation, date of assumption).",
				"Line items include article, description, property number, unit, unit value, quantity per property card, quantity per physical count, shortage/overage (qty & value), and remarks.",
				"Signatory section (Inventory Committee Chair / Head of Agency / COA Representative) is captured.",
				"Document preview matches the official Appendix 73 landscape form layout.",
				"Records persist to database on save.",
			]}
		/>
	)

	if (query.isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Report on the Physical Count of Property, Plant and Equipment (RPCPPE)"
				description="Document physical count of PPE against property card quantities."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/reports/rpcppe")) {
		return (
			<PsmsModulePage
				title="Report on the Physical Count of Property, Plant and Equipment (RPCPPE)"
				description="Document physical count of PPE against property card quantities."
				headerChildren={headerContent}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only inspection and system-admin accounts can create RPCPPE reports.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Report on the Physical Count of Property, Plant and Equipment (RPCPPE)"
			description="Document physical count of PPE against property card quantities."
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
						<h3 className="text-sm font-semibold">Pending from Issued Items</h3>
						<p className="text-muted-foreground text-xs">
							PPE rows waiting for Inspection physical count (RPCPPE).
						</p>
					</div>
					{pendingIssuedRows.length === 0 ? (
						<div className="text-muted-foreground rounded-md border border-dashed px-3 py-3 text-sm">
							No pending issued-item workflows for RPCPPE.
						</div>
					) : (
						<RecordTableViewport className="">
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">RIS</th>
										<th className="px-3 py-2 text-left">Item</th>
										<th className="px-3 py-2 text-left">Assigned To</th>
										<th className="px-3 py-2 text-left">Stage</th>
										<th className="px-3 py-2 text-left">Action</th>
									</tr>
								</thead>
								<tbody>
									{pendingIssuedRows.map(row => (
										<tr key={`rpcppe-pending-${row.id}`} className="border-b align-top">
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{row.risNo ?? "—"}
											</td>
											<td className="px-3 py-2">
												<p className="font-medium">{row.description ?? row.stockNo ?? row.id}</p>
												<p className="text-muted-foreground text-xs">{row.stockNo ?? "—"}</p>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{row.workflow?.assignment?.assignedToName ?? row.requestedByName ?? "—"}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{row.workflow?.stage ?? "for_inspection"}
											</td>
											<td className="px-3 py-2">
												<RowActionsMenu label={`Actions for ${row.risNo ?? row.id}`}>
													<Button
														size="sm"
														type="button"
														onClick={() => openCreateFromIssuedRow(row)}
													>
														Create RPCPPE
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
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as RpcppeStatus | "All")}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "Submitted", label: "Submitted", count: metrics.submitted },
								{ value: "Approved", label: "Approved", count: metrics.approved },
							]}
						/>
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search RPCPPE No., entity, officer..."
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RPCPPE No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund Cluster</th>
									<th className="px-3 py-2 text-left">Type of PPE</th>
									<th className="px-3 py-2 text-left">Accountable Officer</th>
									<th className="px-3 py-2 text-right">Lines</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Created</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">{record.rpcppeNo}</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.entityName}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{record.typeOfPropertyPlantEquipment}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.nameOfAccountableOfficer}</p>
											<p>{record.officialDesignation}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.lines.length}</td>
										<td className="px-3 py-2">
											<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
												{record.status}
											</span>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{formatDateTime(record.createdAt)}
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={r => openViewModal(r)}
												onEdit={r => openEditModal(r)}
												onDelete={r => {
													void deleteRecord(r.rpcppeNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: r => {
															void updateStatus(r.rpcppeNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: r => {
															void updateStatus(r.rpcppeNo, "Approved")
														},
													},
												]}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={8}>
											No RPCPPE records found.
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
				open={isModalOpen}
				onOpenChange={setIsModalOpen}
				title={
					modalMode === "create"
						? "Add RPCPPE Record"
						: modalMode === "edit"
							? "Edit RPCPPE Record"
							: "View RPCPPE Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Fill in basic info and line items. Live preview updates on the right."
				}
				createLabel={
					modalMode === "create"
						? "Create RPCPPE"
						: modalMode === "edit"
							? "Update RPCPPE"
							: "Close"
				}
				onReset={modalMode !== "view" ? resetForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.rpcppeNo, "Approved")
							}
						: undefined
				}
				onCreate={async () => {
					if (modalMode === "view") {
						setIsModalOpen(false)
						return
					}
					if (modalMode === "edit") {
						const ok = await updateRecord()
						if (ok) setIsModalOpen(false)
						return
					}
					const ok = await createRecord()
					if (ok) setIsModalOpen(false)
				}}
				form={formPane}
				preview={<RpcppePreview {...previewProps(modalMode === "view" ? "view" : "form")} />}
			/>

			<Dialog
				open={Boolean(decisionTarget)}
				onOpenChange={open => {
					if (!open) setDecisionTarget(null)
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Inspection Decision Required</DialogTitle>
						<DialogDescription>
							RPCPPE has been saved. Choose the next lifecycle decision for issued item{" "}
							{decisionTarget?.issuedItemId}.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter className="gap-2 sm:justify-start">
						<Button
							type="button"
							variant="outline"
							onClick={() => applyInspectionDecision("Still Active")}
						>
							Still Active
						</Button>
						<Button type="button" onClick={() => applyInspectionDecision("For Disposal")}>
							For Disposal
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
