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
import { RpcspPreview } from "@/features/gam/components/rpcsp-preview"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useCreateRpcspReportMutation,
	useDeleteRpcspReportMutation,
	useRpcspReportsQuery,
	useUpdateRpcspReportMutation,
} from "@/features/gam/rpcsp-reports/api/use-rpcsp-reports"
import {
	ensureIssuedItemWorkflow,
	isSemiExpendableCategory,
} from "@/features/gam/workflows/issued-item-workflow"
import {
	applyInspectionDecisionToWorkflowCollections,
	linkIssuedReportToWorkflowCollections,
	type IssuedWorkflowCollectionRow,
	type WorkflowNotification,
} from "@/features/gam/workflows/report-linking"

type RpcspStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type LineRow = {
	id: string
	article: string
	description: string
	semiExpendablePropertyNo: string
	unitOfMeasure: string
	unitValue: string
	balancePerCardQty: string
	onHandPerCardQty: string
	shortageOverageQty: string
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
	fundCluster: "",
	forWhich: "",
	nameOfAccountableOfficer: "",
	officialDesignation: "",
	entityName: "",
	dateOfAssumption: "",
	certifiedCorrectBy: "",
	approvedBy: "",
	verifiedBy: "",
}

const EMPTY_LINE_DRAFT = {
	article: "",
	description: "",
	semiExpendablePropertyNo: "",
	unitOfMeasure: "",
	unitValue: "0",
	balancePerCardQty: "0",
	onHandPerCardQty: "0",
	shortageOverageQty: "0",
	shortageOverageValue: "0",
	remarks: "",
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

export default function Page() {
	const router = useRouter()
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const query = useRpcspReportsQuery()
	const createMutation = useCreateRpcspReportMutation()
	const updateMutation = useUpdateRpcspReportMutation()
	const deleteMutation = useDeleteRpcspReportMutation()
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
	const [statusFilter, setStatusFilter] = useState<RpcspStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [modalMode, setModalMode] = useState<ModalMode>("create")
	const [selectedRecord, setSelectedRecord] = useState<RecordItem | null>(null)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [lines, setLines] = useState<LineRow[]>([])
	const [lineDraft, setLineDraft] = useState({ ...EMPTY_LINE_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const [pageSize, setPageSize] = useState(10)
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
			entityName: get("entityName"),
			fundCluster: get("fundCluster"),
			forWhich: get("category"),
			accountableOfficer: get("requestedByName"),
			issuedBy: get("issuedBy"),
			article: get("lineArticle") || get("category"),
			description: get("lineDescription") || get("description"),
			propertyNo: get("lineStockNo") || get("stockNo"),
			unitOfMeasure: get("lineUnitOfMeasure") || get("unit"),
			unitValue: get("lineUnitValue") || "0",
			balancePerCardQty: get("lineBalancePerCard") || String(Math.max(quantity, 0)),
			onHandPerCardQty: onHandQty,
			shortageOverageQty: shortageQty,
			shortageOverageValue: "0",
			remarks: get("lineRemarks") || "Generated from supply issued-item flow.",
		}
	}, [searchParams])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text =
				`${record.rpcspNo} ${record.entityName} ${record.fundCluster} ${record.nameOfAccountableOfficer}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const pendingIssuedRows = useMemo(
		() =>
			issuedRows
				.map(row => ensureIssuedItemWorkflow(row))
				.filter(row => isSemiExpendableCategory(row.category))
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
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	useEffect(() => {
		if (!launchPayload) return
		if (handledLaunchRef.current === launchPayload.launchId) return
		setBasicForm({
			fundCluster: launchPayload.fundCluster,
			forWhich: launchPayload.forWhich,
			nameOfAccountableOfficer: launchPayload.accountableOfficer,
			officialDesignation: "End User",
			entityName: launchPayload.entityName,
			dateOfAssumption: launchPayload.reportDate,
			certifiedCorrectBy: launchPayload.issuedBy,
			approvedBy: launchPayload.issuedBy,
			verifiedBy: launchPayload.issuedBy,
		})
		setLines([
			{
				id: "LINE-001",
				article: launchPayload.article,
				description: launchPayload.description,
				semiExpendablePropertyNo: launchPayload.propertyNo,
				unitOfMeasure: launchPayload.unitOfMeasure,
				unitValue: launchPayload.unitValue,
				balancePerCardQty: launchPayload.balancePerCardQty,
				onHandPerCardQty: launchPayload.onHandPerCardQty,
				shortageOverageQty: launchPayload.shortageOverageQty,
				shortageOverageValue: launchPayload.shortageOverageValue,
				remarks: launchPayload.remarks,
			},
		])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsCreateOpen(true)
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
		setIsCreateOpen(true)
	}

	function openCreateFromIssuedRow(row: InspectionPendingRow) {
		const reportDate = new Date().toISOString().slice(0, 10)
		const issuedQty = Number(row.issuedQty ?? 0)
		setBasicForm({
			fundCluster: row.fundCluster ?? "",
			forWhich: row.category ?? "Semi-Expendable",
			nameOfAccountableOfficer: row.requestedByName ?? "",
			officialDesignation: "End User",
			entityName: row.officeName ?? "",
			dateOfAssumption: reportDate,
			certifiedCorrectBy: row.issuedBy ?? "",
			approvedBy: row.issuedBy ?? "",
			verifiedBy: row.issuedBy ?? "",
		})
		setLines([
			{
				id: "LINE-001",
				article: row.category ?? "Semi-Expendable",
				description: row.description ?? row.stockNo ?? "",
				semiExpendablePropertyNo: row.stockNo ?? "",
				unitOfMeasure: row.unit ?? "unit",
				unitValue: "0",
				balancePerCardQty: String(Math.max(issuedQty, 0)),
				onHandPerCardQty: String(Math.max(issuedQty, 0)),
				shortageOverageQty: "0",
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
			fundCluster: record.fundCluster ?? "",
			forWhich: record.forWhich ?? "",
			nameOfAccountableOfficer: record.nameOfAccountableOfficer ?? "",
			officialDesignation: record.officialDesignation ?? "",
			entityName: record.entityName ?? "",
			dateOfAssumption: record.dateOfAssumption ? record.dateOfAssumption.slice(0, 10) : "",
			certifiedCorrectBy: record.certifiedCorrectBy ?? "",
			approvedBy: record.approvedBy ?? "",
			verifiedBy: record.verifiedBy ?? "",
		})
		setLines(
			record.lines.map((l, i) => ({
				id: `LINE-${String(i + 1).padStart(3, "0")}`,
				article: l.article ?? "",
				description: l.description ?? "",
				semiExpendablePropertyNo: l.semiExpendablePropertyNo ?? "",
				unitOfMeasure: l.unitOfMeasure ?? "",
				unitValue: l.unitValue ?? "0",
				balancePerCardQty: l.balancePerCardQty ?? "0",
				onHandPerCardQty: l.onHandPerCardQty ?? "0",
				shortageOverageQty: l.shortageOverageQty ?? "0",
				shortageOverageValue: l.shortageOverageValue ?? "0",
				remarks: l.remarks ?? "",
			}))
		)
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setModalMode("edit")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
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
			{
				id: `LINE-${String(prev.length + 1).padStart(3, "0")}`,
				...lineDraft,
			},
		])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
	}

	function removeLine(id: string) {
		setLines(prev => prev.filter(l => l.id !== id))
	}

	async function createRecord() {
		setFormError(null)
		if (basicForm.entityName.trim().length === 0 || basicForm.fundCluster.trim().length === 0) {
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
				fundCluster: basicForm.fundCluster.trim() || undefined,
				forWhich: basicForm.forWhich.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				officialDesignation: basicForm.officialDesignation.trim() || undefined,
				entityName: basicForm.entityName.trim() || undefined,
				dateOfAssumption: basicForm.dateOfAssumption || undefined,
				certifiedCorrectBy: basicForm.certifiedCorrectBy.trim() || undefined,
				approvedBy: basicForm.approvedBy.trim() || undefined,
				verifiedBy: basicForm.verifiedBy.trim() || undefined,
				lines: lines.map(l => ({
					article: l.article || undefined,
					description: l.description || undefined,
					semiExpendablePropertyNo: l.semiExpendablePropertyNo || undefined,
					unitOfMeasure: l.unitOfMeasure || undefined,
					unitValue: l.unitValue,
					balancePerCardQty: l.balancePerCardQty,
					onHandPerCardQty: l.onHandPerCardQty,
					shortageOverageQty: l.shortageOverageQty,
					shortageOverageValue: l.shortageOverageValue,
					remarks: l.remarks || undefined,
				})),
			})
			const workflowIssuedItemId = launchIssuedItemId || launchPayload?.issuedItemId || ""
			if (workflowIssuedItemId) {
				const reportNo =
					(typeof created === "object" && created && "rpcspNo" in created
						? String((created as { rpcspNo?: unknown }).rpcspNo ?? "")
						: "") || `RPCSP-${new Date().toISOString().slice(0, 10)}`
				linkIssuedReportToWorkflowCollections({
					issuedItemId: workflowIssuedItemId,
					reportCode: "RPCSP",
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
		if (basicForm.entityName.trim().length === 0 || basicForm.fundCluster.trim().length === 0) {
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
				id: selectedRecord.rpcspNo,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				forWhich: basicForm.forWhich.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				officialDesignation: basicForm.officialDesignation.trim() || undefined,
				entityName: basicForm.entityName.trim() || undefined,
				dateOfAssumption: basicForm.dateOfAssumption || undefined,
				certifiedCorrectBy: basicForm.certifiedCorrectBy.trim() || undefined,
				approvedBy: basicForm.approvedBy.trim() || undefined,
				verifiedBy: basicForm.verifiedBy.trim() || undefined,
				lines: lines.map(l => ({
					article: l.article || undefined,
					description: l.description || undefined,
					semiExpendablePropertyNo: l.semiExpendablePropertyNo || undefined,
					unitOfMeasure: l.unitOfMeasure || undefined,
					unitValue: l.unitValue,
					balancePerCardQty: l.balancePerCardQty,
					onHandPerCardQty: l.onHandPerCardQty,
					shortageOverageQty: l.shortageOverageQty,
					shortageOverageValue: l.shortageOverageValue,
					remarks: l.remarks || undefined,
				})),
			})
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(rpcspNo: string, status: RpcspStatus) {
		try {
			await updateMutation.mutateAsync({ id: rpcspNo, status })
		} catch {
			// silently fail
		}
	}

	async function deleteRecord(rpcspNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: rpcspNo })
		} catch {
			// silently fail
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
			const params = new URLSearchParams({
				openCreate: "1",
				launchId: `launch-${Date.now()}`,
				issuedItemId: targetRow.id,
				flowType: "semi-expendable",
				actionType: "disposal",
				reportDate: new Date().toISOString().slice(0, 10),
				risNo: targetRow.risNo ?? "",
				stockNo: targetRow.stockNo ?? "",
				description: targetRow.description ?? "",
				category: targetRow.category,
				unit: targetRow.unit ?? "unit",
				quantity: String(targetRow.issuedQty ?? 1),
				entityName: targetRow.officeName ?? "",
				fundCluster: targetRow.fundCluster ?? "",
				requestedByName: targetRow.requestedByName ?? "",
				issuedBy: targetRow.issuedBy ?? "",
			})
			router.push(`/reports/iirusp?${params.toString()}`)
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create RPCSP"
			onCreate={openCreateModal}
			storyTitle="Report on the Physical Count of Semi-Expendable Property"
			story="As a Supply Officer, I want to report the physical count of semi-expendable property per accountable officer for inventory and audit purposes."
			regulatoryBasis="COA GAM prescribed RPCSP report for semi-expendable property physical count."
			schemaTables={[
				{
					name: "rpcsp_reports",
					columns: [
						"id",
						"rpcspNo",
						"fundCluster",
						"forWhich",
						"nameOfAccountableOfficer",
						"officialDesignation",
						"entityName",
						"dateOfAssumption",
						"certifiedCorrectBy",
						"approvedBy",
						"verifiedBy",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rpcsp_lines",
					columns: [
						"id",
						"rpcspId",
						"lineNo",
						"article",
						"description",
						"semiExpendablePropertyNo",
						"unitOfMeasure",
						"unitValue",
						"balancePerCardQty",
						"onHandPerCardQty",
						"shortageOverageQty",
						"shortageOverageValue",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"RPCSP captures all required header fields (entity, fund, accountable officer, designation).",
				"Line items include all required property count and accounting fields.",
				"Document preview matches official RPCSP form layout with signatory section.",
				"Records are persisted to database on save.",
			]}
		/>
	)

	if (query.isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Report on the Physical Count of Semi-Expendable Property (RPCSP)"
				description="Track and manage reports on the physical count of semi-expendable property."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/reports/rpcsp")) {
		return (
			<PsmsModulePage
				title="Report on the Physical Count of Semi-Expendable Property (RPCSP)"
				description="Track and manage reports on the physical count of semi-expendable property."
				headerChildren={headerContent}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only inspection and system-admin accounts can create RPCSP reports.
				</div>
			</PsmsModulePage>
		)
	}

	const formPane = (
		<Tabs value={activeTab} onValueChange={setActiveTab}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="lines">Line Items</TabsTrigger>
			</TabsList>

			{/* ── Basic Info Tab ── */}
			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">RPCSP Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.rpcspNo
							: "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<StepperTabs
						value={statusFilter}
						onValueChange={value => setStatusFilter(value as RpcspStatus | "All")}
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
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={basicForm.fundCluster}
						onChange={e => setBasicForm(p => ({ ...p, fundCluster: e.target.value }))}
						placeholder="Fund Cluster *"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">For which</label>
						<input
							value={basicForm.forWhich}
							onChange={e => setBasicForm(p => ({ ...p, forWhich: e.target.value }))}
							placeholder="For which"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Date of Assumption</label>
						<input
							type="date"
							value={basicForm.dateOfAssumption}
							onChange={e => setBasicForm(p => ({ ...p, dateOfAssumption: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				</div>
				<div className="grid gap-2 md:grid-cols-2">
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
							className="w-full rounded-md border px-3 py-2 text-sm"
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
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Signatories</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Certified Correct by
							</label>
							<input
								value={basicForm.certifiedCorrectBy}
								onChange={e => setBasicForm(p => ({ ...p, certifiedCorrectBy: e.target.value }))}
								placeholder="Accountable Officer"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Approved by</label>
							<input
								value={basicForm.approvedBy}
								onChange={e => setBasicForm(p => ({ ...p, approvedBy: e.target.value }))}
								placeholder="Head of Agency"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Verified by</label>
							<input
								value={basicForm.verifiedBy}
								onChange={e => setBasicForm(p => ({ ...p, verifiedBy: e.target.value }))}
								placeholder="Auditor"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
					</div>
				</div>
			</TabsContent>

			{/* ── Line Items Tab ── */}
			<TabsContent value="lines" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">Article</th>
								<th className="border p-1 text-left">Description</th>
								<th className="border p-1 text-left">SEP No.</th>
								<th className="border p-1 text-center">Unit</th>
								<th className="border p-1 text-right">Unit Value</th>
								<th className="border p-1 text-right">Bal/Card Qty</th>
								<th className="border p-1 text-right">On Hand Qty</th>
								<th className="border p-1 text-right">S/O Qty</th>
								<th className="border p-1 text-right">S/O Value</th>
								<th className="border p-1 text-left">Remarks</th>
								<th className="border p-1 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{lines.map(line => (
								<tr key={line.id}>
									<td className="border p-1">{line.article}</td>
									<td className="border p-1">{line.description}</td>
									<td className="border p-1">{line.semiExpendablePropertyNo}</td>
									<td className="border p-1 text-center">{line.unitOfMeasure}</td>
									<td className="border p-1 text-right">
										{Number(line.unitValue).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1 text-right">
										{Number(line.balancePerCardQty).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.onHandPerCardQty).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.shortageOverageQty).toLocaleString("en-PH", {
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
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Article</label>
							<input
								value={lineDraft.article}
								onChange={e => setLineDraft(p => ({ ...p, article: e.target.value }))}
								placeholder="Article"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Description</label>
							<input
								value={lineDraft.description}
								onChange={e => setLineDraft(p => ({ ...p, description: e.target.value }))}
								placeholder="Description"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Semi-expendable Property No.
							</label>
							<input
								value={lineDraft.semiExpendablePropertyNo}
								onChange={e =>
									setLineDraft(p => ({ ...p, semiExpendablePropertyNo: e.target.value }))
								}
								placeholder="SEP No."
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Unit of Measure</label>
							<input
								value={lineDraft.unitOfMeasure}
								onChange={e => setLineDraft(p => ({ ...p, unitOfMeasure: e.target.value }))}
								placeholder="e.g. pc, set, unit"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Unit Value</label>
							<input
								type="number"
								min={0}
								value={lineDraft.unitValue}
								onChange={e => setLineDraft(p => ({ ...p, unitValue: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Balance per Card Qty
							</label>
							<input
								type="number"
								min={0}
								value={lineDraft.balancePerCardQty}
								onChange={e => setLineDraft(p => ({ ...p, balancePerCardQty: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								On Hand per Card Qty
							</label>
							<input
								type="number"
								min={0}
								value={lineDraft.onHandPerCardQty}
								onChange={e => setLineDraft(p => ({ ...p, onHandPerCardQty: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Shortage/Overage Qty
							</label>
							<input
								type="number"
								value={lineDraft.shortageOverageQty}
								onChange={e => setLineDraft(p => ({ ...p, shortageOverageQty: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Shortage/Overage Value
							</label>
							<input
								type="number"
								value={lineDraft.shortageOverageValue}
								onChange={e => setLineDraft(p => ({ ...p, shortageOverageValue: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Remarks</label>
						<input
							value={lineDraft.remarks}
							onChange={e => setLineDraft(p => ({ ...p, remarks: e.target.value }))}
							placeholder="Remarks"
							className="w-full rounded-md border px-3 py-1.5 text-sm"
						/>
					</div>
					<button onClick={addLine} className="bg-primary rounded-md px-3 py-2 text-sm text-white">
						Add Line
					</button>
				</div>
			</TabsContent>
		</Tabs>
	)

	const previewForForm = (
		<RpcspPreview
			fundCluster={basicForm.fundCluster}
			forWhich={basicForm.forWhich}
			nameOfAccountableOfficer={basicForm.nameOfAccountableOfficer}
			officialDesignation={basicForm.officialDesignation}
			entityName={basicForm.entityName}
			dateOfAssumption={basicForm.dateOfAssumption}
			certifiedCorrectBy={basicForm.certifiedCorrectBy}
			approvedBy={basicForm.approvedBy}
			verifiedBy={basicForm.verifiedBy}
			rpcspNo={modalMode === "edit" && selectedRecord ? selectedRecord.rpcspNo : "Auto-generated"}
			lines={[...lines, lineDraft].map(l => ({
				article: l.article,
				description: l.description,
				semiExpendablePropertyNo: l.semiExpendablePropertyNo,
				unitOfMeasure: l.unitOfMeasure,
				unitValue: l.unitValue,
				balancePerCardQty: l.balancePerCardQty,
				onHandPerCardQty: l.onHandPerCardQty,
				shortageOverageQty: l.shortageOverageQty,
				shortageOverageValue: l.shortageOverageValue,
				remarks: l.remarks,
			}))}
		/>
	)

	const previewForView = selectedRecord ? (
		<RpcspPreview
			fundCluster={selectedRecord.fundCluster ?? ""}
			forWhich={selectedRecord.forWhich ?? ""}
			nameOfAccountableOfficer={selectedRecord.nameOfAccountableOfficer ?? ""}
			officialDesignation={selectedRecord.officialDesignation ?? ""}
			entityName={selectedRecord.entityName ?? ""}
			dateOfAssumption={selectedRecord.dateOfAssumption ?? ""}
			certifiedCorrectBy={selectedRecord.certifiedCorrectBy ?? ""}
			approvedBy={selectedRecord.approvedBy ?? ""}
			verifiedBy={selectedRecord.verifiedBy ?? ""}
			rpcspNo={selectedRecord.rpcspNo}
			lines={selectedRecord.lines.map(l => ({
				article: l.article ?? "",
				description: l.description ?? "",
				semiExpendablePropertyNo: l.semiExpendablePropertyNo ?? "",
				unitOfMeasure: l.unitOfMeasure ?? "",
				unitValue: l.unitValue ?? "0",
				balancePerCardQty: l.balancePerCardQty ?? "0",
				onHandPerCardQty: l.onHandPerCardQty ?? "0",
				shortageOverageQty: l.shortageOverageQty ?? "0",
				shortageOverageValue: l.shortageOverageValue ?? "0",
				remarks: l.remarks ?? "",
			}))}
		/>
	) : null

	return (
		<PsmsModulePage
			title="Report on the Physical Count of Semi-Expendable Property (RPCSP)"
			description="Track and manage reports on the physical count of semi-expendable property."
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
							Semi-expendable rows waiting for Inspection physical count (RPCSP).
						</p>
					</div>
					{pendingIssuedRows.length === 0 ? (
						<div className="text-muted-foreground rounded-md border border-dashed px-3 py-3 text-sm">
							No pending issued-item workflows for RPCSP.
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
										<tr key={`rpcsp-pending-${row.id}`} className="border-b align-top">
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
														Create RPCSP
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
							placeholder="Search RPCSP No., entity, officer"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RPCSP No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund</th>
									<th className="px-3 py-2 text-left">Accountable Officer</th>
									<th className="px-3 py-2 text-right">Lines</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.rpcspNo}</p>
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
											<p>{record.officialDesignation}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.lines.length}</td>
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
													void deleteRecord(target.rpcspNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.rpcspNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.rpcspNo, "Approved")
														},
													},
												]}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={6}>
											No RPCSP records found.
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
						? "Add RPCSP Record"
						: modalMode === "edit"
							? "Edit RPCSP Record"
							: "View RPCSP Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Left is form input, right is live document preview."
				}
				createLabel={
					modalMode === "create" ? "Create RPCSP" : modalMode === "edit" ? "Update RPCSP" : "Close"
				}
				onReset={modalMode !== "view" ? resetCreateForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.rpcspNo, "Approved")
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
							RPCSP has been saved. Choose the next lifecycle decision for issued item{" "}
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
