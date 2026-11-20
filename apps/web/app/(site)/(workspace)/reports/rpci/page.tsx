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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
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
import { RpciPreview } from "@/features/gam/components/rpci-preview"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useCreateRpciReportMutation,
	useDeleteRpciReportMutation,
	useRpciReportsQuery,
	useUpdateRpciReportMutation,
} from "@/features/gam/rpci-reports/api/use-rpci-reports"
import {
	linkIssuedReportToWorkflowCollections,
	type IssuedWorkflowCollectionRow,
	type WorkflowNotification,
} from "@/features/gam/workflows/report-linking"

type RpciStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type LineRow = {
	id: string
	article: string
	description: string
	stockNo: string
	unitOfMeasure: string
	balancePerCard: string
	unitValue: string
	onHandPerCount: string
	shortageOverage: string
	remarks: string
}

const EMPTY_BASIC_FORM = {
	typeOfInventory: "",
	asAtDate: "",
	fundCluster: "",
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
	stockNo: "",
	unitOfMeasure: "",
	balancePerCard: "0",
	unitValue: "0",
	onHandPerCount: "0",
	shortageOverage: "0",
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
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const query = useRpciReportsQuery()
	const createMutation = useCreateRpciReportMutation()
	const updateMutation = useUpdateRpciReportMutation()
	const deleteMutation = useDeleteRpciReportMutation()
	const { setValue: setSupplyIssuedRows } = useGamCollectionState<IssuedWorkflowCollectionRow[]>({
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
	const [statusFilter, setStatusFilter] = useState<RpciStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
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

	const launchPayload = useMemo(() => {
		if (searchParams.get("openCreate") !== "1") return null
		const get = (key: string) => (searchParams.get(key) ?? "").trim()
		const launchId = get("launchId") || searchParams.toString()
		const reportDate = get("reportDate") || new Date().toISOString().slice(0, 10)
		const lineArticle = get("lineArticle") || get("category")
		const lineDescription = get("lineDescription") || get("description")
		const lineStockNo = get("lineStockNo") || get("stockNo")
		const lineUnitOfMeasure = get("lineUnitOfMeasure") || get("unit")
		const lineBalancePerCard = get("lineBalancePerCard") || get("quantity") || "0"
		const lineUnitValue = get("lineUnitValue") || "0"
		const lineOnHandPerCount = get("lineOnHandPerCount") || lineBalancePerCard
		const lineShortageOverage = get("lineShortageOverage") || "0"
		const lineRemarks = get("lineRemarks")
		return {
			launchId,
			issuedItemId: get("issuedItemId"),
			reportDate,
			entityName: get("entityName"),
			fundCluster: get("fundCluster"),
			typeOfInventory: get("category"),
			accountableOfficer: get("requestedByName"),
			issuedBy: get("issuedBy"),
			line: {
				article: lineArticle,
				description: lineDescription,
				stockNo: lineStockNo,
				unitOfMeasure: lineUnitOfMeasure,
				balancePerCard: lineBalancePerCard,
				unitValue: lineUnitValue,
				onHandPerCount: lineOnHandPerCount,
				shortageOverage: lineShortageOverage,
				remarks: lineRemarks,
			},
		}
	}, [searchParams])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text =
				`${record.rpciNo} ${record.entityName ?? ""} ${record.nameOfAccountableOfficer ?? ""} ${record.typeOfInventory ?? ""}`.toLowerCase()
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
			typeOfInventory: launchPayload.typeOfInventory,
			asAtDate: launchPayload.reportDate,
			fundCluster: launchPayload.fundCluster,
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
				article: launchPayload.line.article,
				description: launchPayload.line.description,
				stockNo: launchPayload.line.stockNo,
				unitOfMeasure: launchPayload.line.unitOfMeasure,
				balancePerCard: launchPayload.line.balancePerCard,
				unitValue: launchPayload.line.unitValue,
				onHandPerCount: launchPayload.line.onHandPerCount,
				shortageOverage: launchPayload.line.shortageOverage,
				remarks: launchPayload.line.remarks,
			},
		])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsCreateOpen(true)
		handledLaunchRef.current = launchPayload.launchId
	}, [launchPayload])

	function openCreateModal() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setLines([])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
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
			typeOfInventory: record.typeOfInventory ?? "",
			asAtDate: record.asAtDate ? record.asAtDate.slice(0, 10) : "",
			fundCluster: record.fundCluster ?? "",
			nameOfAccountableOfficer: record.nameOfAccountableOfficer ?? "",
			officialDesignation: record.officialDesignation ?? "",
			entityName: record.entityName ?? "",
			dateOfAssumption: record.dateOfAssumption ?? "",
			certifiedCorrectBy: record.certifiedCorrectBy ?? "",
			approvedBy: record.approvedBy ?? "",
			verifiedBy: record.verifiedBy ?? "",
		})
		setLines(
			record.lines.map((line, i) => ({
				id: `LINE-${String(i + 1).padStart(3, "0")}`,
				article: line.article ?? "",
				description: line.description ?? "",
				stockNo: line.stockNo ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				balancePerCard: line.balancePerCard ?? "0",
				unitValue: line.unitValue ?? "0",
				onHandPerCount: line.onHandPerCount ?? "0",
				shortageOverage: line.shortageOverage ?? "0",
				remarks: line.remarks ?? "",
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
		setLines(prev => prev.filter(line => line.id !== id))
	}

	async function createRecord() {
		setFormError(null)
		if (!basicForm.entityName.trim() || !basicForm.fundCluster.trim()) {
			setFormError("Entity Name and Fund Cluster are required.")
			setActiveTab("basic")
			return false
		}
		if (lines.length === 0) {
			setFormError("Add at least one inventory line before saving.")
			setActiveTab("lines")
			return false
		}
		try {
			const created = await createMutation.mutateAsync({
				typeOfInventory: basicForm.typeOfInventory.trim() || undefined,
				asAtDate: basicForm.asAtDate || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				officialDesignation: basicForm.officialDesignation.trim() || undefined,
				entityName: basicForm.entityName.trim() || undefined,
				dateOfAssumption: basicForm.dateOfAssumption.trim() || undefined,
				certifiedCorrectBy: basicForm.certifiedCorrectBy.trim() || undefined,
				approvedBy: basicForm.approvedBy.trim() || undefined,
				verifiedBy: basicForm.verifiedBy.trim() || undefined,
				lines: lines.map(line => ({
					article: line.article || undefined,
					description: line.description || undefined,
					stockNo: line.stockNo || undefined,
					unitOfMeasure: line.unitOfMeasure || undefined,
					balancePerCard: line.balancePerCard,
					unitValue: line.unitValue,
					onHandPerCount: line.onHandPerCount,
					shortageOverage: line.shortageOverage,
					remarks: line.remarks || undefined,
				})),
			})
			if (launchPayload?.issuedItemId) {
				const reportNo =
					(typeof created === "object" && created && "rpciNo" in created
						? String((created as { rpciNo?: unknown }).rpciNo ?? "")
						: "") || `RPCI-${new Date().toISOString().slice(0, 10)}`
				linkIssuedReportToWorkflowCollections({
					issuedItemId: launchPayload.issuedItemId,
					reportCode: "RPCI",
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
		if (lines.length === 0) {
			setFormError("Add at least one inventory line before saving.")
			setActiveTab("lines")
			return false
		}
		try {
			await updateMutation.mutateAsync({
				id: selectedRecord.rpciNo,
				typeOfInventory: basicForm.typeOfInventory.trim() || undefined,
				asAtDate: basicForm.asAtDate || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				nameOfAccountableOfficer: basicForm.nameOfAccountableOfficer.trim() || undefined,
				officialDesignation: basicForm.officialDesignation.trim() || undefined,
				entityName: basicForm.entityName.trim() || undefined,
				dateOfAssumption: basicForm.dateOfAssumption.trim() || undefined,
				certifiedCorrectBy: basicForm.certifiedCorrectBy.trim() || undefined,
				approvedBy: basicForm.approvedBy.trim() || undefined,
				verifiedBy: basicForm.verifiedBy.trim() || undefined,
				lines: lines.map(line => ({
					article: line.article || undefined,
					description: line.description || undefined,
					stockNo: line.stockNo || undefined,
					unitOfMeasure: line.unitOfMeasure || undefined,
					balancePerCard: line.balancePerCard,
					unitValue: line.unitValue,
					onHandPerCount: line.onHandPerCount,
					shortageOverage: line.shortageOverage,
					remarks: line.remarks || undefined,
				})),
			})
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(rpciNo: string, status: RpciStatus) {
		try {
			await updateMutation.mutateAsync({ id: rpciNo, status })
		} catch {
			/* silent */
		}
	}

	async function deleteRecord(rpciNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: rpciNo })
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
				<TabsTrigger value="lines">Inventory Lines</TabsTrigger>
			</TabsList>

			{/* ── Tab 1: Basic Info ── */}
			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">RPCI Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.rpciNo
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

				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Type of Inventory</label>
						<input
							value={basicForm.typeOfInventory}
							onChange={e => setBasicForm(p => ({ ...p, typeOfInventory: e.target.value }))}
							placeholder="e.g. Office Supplies"
							className={inputCls}
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">As at Date</label>
						<input
							type="date"
							value={basicForm.asAtDate}
							onChange={e => setBasicForm(p => ({ ...p, asAtDate: e.target.value }))}
							className={inputCls}
						/>
					</div>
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
							value={basicForm.dateOfAssumption}
							onChange={e => setBasicForm(p => ({ ...p, dateOfAssumption: e.target.value }))}
							placeholder="Date of assumption"
							className={inputSmCls}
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
								placeholder="Name"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Approved by</label>
							<input
								value={basicForm.approvedBy}
								onChange={e => setBasicForm(p => ({ ...p, approvedBy: e.target.value }))}
								placeholder="Name"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Verified by</label>
							<input
								value={basicForm.verifiedBy}
								onChange={e => setBasicForm(p => ({ ...p, verifiedBy: e.target.value }))}
								placeholder="Name"
								className={inputSmCls}
							/>
						</div>
					</div>
				</div>
			</TabsContent>

			{/* ── Tab 2: Inventory Lines ── */}
			<TabsContent value="lines" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">Article</th>
								<th className="border p-1 text-left">Description</th>
								<th className="border p-1 text-left">Stock No.</th>
								<th className="border p-1 text-left">Unit</th>
								<th className="border p-1 text-right">Unit Value</th>
								<th className="border p-1 text-right">Bal./Card</th>
								<th className="border p-1 text-right">On Hand</th>
								<th className="border p-1 text-right">Short./Over.</th>
								<th className="border p-1 text-left">Remarks</th>
								<th className="border p-1 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{lines.map(line => (
								<tr key={line.id}>
									<td className="border p-1">{line.article}</td>
									<td className="border p-1">{line.description}</td>
									<td className="border p-1">{line.stockNo}</td>
									<td className="border p-1">{line.unitOfMeasure}</td>
									<td className="border p-1 text-right">
										{Number(line.unitValue).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1 text-right">
										{Number(line.balancePerCard).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.onHandPerCount).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.shortageOverage).toLocaleString("en-PH", {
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
									<td className="text-muted-foreground border p-3 text-center" colSpan={10}>
										No lines added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Line</p>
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
							<label className="text-muted-foreground mb-0.5 block text-xs">Stock No.</label>
							<input
								value={lineDraft.stockNo}
								onChange={e => setLineDraft(p => ({ ...p, stockNo: e.target.value }))}
								placeholder="Stock No."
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
								placeholder="pc, box..."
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
							<label className="text-muted-foreground mb-0.5 block text-xs">Balance Per Card</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={lineDraft.balancePerCard}
								onChange={e => setLineDraft(p => ({ ...p, balancePerCard: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								On Hand Per Count
							</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={lineDraft.onHandPerCount}
								onChange={e => setLineDraft(p => ({ ...p, onHandPerCount: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Shortage/Overage</label>
							<input
								type="number"
								step="0.01"
								value={lineDraft.shortageOverage}
								onChange={e => setLineDraft(p => ({ ...p, shortageOverage: e.target.value }))}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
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

	const previewForForm = (
		<RpciPreview
			rpciNo={modalMode === "edit" && selectedRecord ? selectedRecord.rpciNo : "Auto-generated"}
			typeOfInventory={basicForm.typeOfInventory}
			asAtDate={basicForm.asAtDate}
			fundCluster={basicForm.fundCluster}
			nameOfAccountableOfficer={basicForm.nameOfAccountableOfficer}
			officialDesignation={basicForm.officialDesignation}
			entityName={basicForm.entityName}
			dateOfAssumption={basicForm.dateOfAssumption}
			certifiedCorrectBy={basicForm.certifiedCorrectBy}
			approvedBy={basicForm.approvedBy}
			verifiedBy={basicForm.verifiedBy}
			lines={[...lines, lineDraft].map(line => ({
				article: line.article,
				description: line.description,
				stockNo: line.stockNo,
				unitOfMeasure: line.unitOfMeasure,
				balancePerCard: line.balancePerCard,
				unitValue: line.unitValue,
				onHandPerCount: line.onHandPerCount,
				shortageOverage: line.shortageOverage,
				remarks: line.remarks,
			}))}
		/>
	)

	const previewForView = selectedRecord ? (
		<RpciPreview
			rpciNo={selectedRecord.rpciNo}
			typeOfInventory={selectedRecord.typeOfInventory ?? ""}
			asAtDate={selectedRecord.asAtDate ?? ""}
			fundCluster={selectedRecord.fundCluster ?? ""}
			nameOfAccountableOfficer={selectedRecord.nameOfAccountableOfficer ?? ""}
			officialDesignation={selectedRecord.officialDesignation ?? ""}
			entityName={selectedRecord.entityName ?? ""}
			dateOfAssumption={selectedRecord.dateOfAssumption ?? ""}
			certifiedCorrectBy={selectedRecord.certifiedCorrectBy ?? ""}
			approvedBy={selectedRecord.approvedBy ?? ""}
			verifiedBy={selectedRecord.verifiedBy ?? ""}
			lines={selectedRecord.lines.map(line => ({
				article: line.article ?? "",
				description: line.description ?? "",
				stockNo: line.stockNo ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				balancePerCard: line.balancePerCard ?? "0",
				unitValue: line.unitValue ?? "0",
				onHandPerCount: line.onHandPerCount ?? "0",
				shortageOverage: line.shortageOverage ?? "0",
				remarks: line.remarks ?? "",
			}))}
		/>
	) : null

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create RPCI"
			onCreate={openCreateModal}
			storyTitle="Report on the Physical Count of Inventories"
			story="As a Supply Officer, I want to document the physical count of inventories by recording each inventory item's balance per stock card versus the actual count on hand, including any shortage or overage."
			regulatoryBasis="COA GAM Appendix 66 — prescribed RPCI form for reporting physical count of inventories."
			schemaTables={[
				{
					name: "rpci_reports",
					columns: [
						"id",
						"rpciNo",
						"typeOfInventory",
						"asAtDate",
						"fundCluster",
						"nameOfAccountableOfficer",
						"officialDesignation",
						"entityName",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rpci_report_lines",
					columns: [
						"id",
						"rpciReportId",
						"lineNo",
						"article",
						"description",
						"stockNo",
						"unitOfMeasure",
						"unitValue",
						"balancePerCard",
						"onHandPerCount",
						"shortageOverage",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"RPCI captures all header fields (entity, fund cluster, type of inventory, as-at date, accountable officer).",
				"Inventory lines include article, description, stock no., unit, unit value, balance per card, on hand per count, shortage/overage, and remarks.",
				"Shortage/Overage Value is auto-calculated in the preview as Quantity × Unit Value.",
				"Signatory section (Certified Correct by / Approved by / Verified by) is captured.",
				"Document preview matches the official Appendix 66 landscape form layout.",
				"Records persist to database on save.",
			]}
		/>
	)

	if (query.isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Report on the Physical Count of Inventories (RPCI)"
				description="Document the physical count of inventories against stock card balances."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/reports/rpci")) {
		return (
			<PsmsModulePage
				title="Report on the Physical Count of Inventories (RPCI)"
				description="Track and manage physical inventory count reports."
				headerChildren={headerContent}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property, inspection, and system-admin accounts can create RPCI reports.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Report on the Physical Count of Inventories (RPCI)"
			description="Document the physical count of inventories against stock card balances."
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
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as RpciStatus | "All")}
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
							placeholder="Search RPCI No., entity, officer..."
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RPCI No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund Cluster</th>
									<th className="px-3 py-2 text-left">Type of Inventory</th>
									<th className="px-3 py-2 text-left">Accountable Officer</th>
									<th className="px-3 py-2 text-right">Lines</th>
									<th className="px-3 py-2 text-left">As at</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.rpciNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.entityName}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{record.typeOfInventory}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.nameOfAccountableOfficer}</p>
											<p>{record.officialDesignation}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.lines.length}</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{record.asAtDate ? record.asAtDate.slice(0, 10) : ""}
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
													void deleteRecord(target.rpciNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.rpciNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.rpciNo, "Approved")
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
											No RPCI records found.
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
						? "Add RPCI Record"
						: modalMode === "edit"
							? "Edit RPCI Record"
							: "View RPCI Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Fill in basic info and inventory lines. Live preview updates on the right."
				}
				createLabel={
					modalMode === "create" ? "Create RPCI" : modalMode === "edit" ? "Update RPCI" : "Close"
				}
				onReset={modalMode !== "view" ? resetCreateForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.rpciNo, "Approved")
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
