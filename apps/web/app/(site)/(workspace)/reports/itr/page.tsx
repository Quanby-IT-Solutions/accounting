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
import { ItrPreview } from "@/features/gam/components/itr-preview"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useCreateItrReportMutation,
	useDeleteItrReportMutation,
	useItrReportsQuery,
	useUpdateItrReportMutation,
} from "@/features/gam/itr-reports/api/use-itr-reports"
import {
	linkIssuedReportToWorkflowCollections,
	type IssuedWorkflowCollectionRow,
	type WorkflowNotification,
} from "@/features/gam/workflows/report-linking"

type ItrStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type ItemRow = {
	id: string
	dateAcquired: string
	itemNo: string
	icsNo: string
	icsDate: string
	description: string
	amount: string
	conditionOfInventory: string
}

const TRANSFER_TYPES = ["Donation", "Reassignment", "Relocate", "Others"]

const EMPTY_BASIC_FORM = {
	entityName: "",
	fundCluster: "",
	fromAccountableOfficer: "",
	toAccountableOfficer: "",
	transferDate: "",
	transferType: "",
}

const EMPTY_ITEM_DRAFT = {
	dateAcquired: "",
	itemNo: "",
	icsNo: "",
	icsDate: "",
	description: "",
	amount: "0",
	conditionOfInventory: "",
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
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const query = useItrReportsQuery()
	const createMutation = useCreateItrReportMutation()
	const updateMutation = useUpdateItrReportMutation()
	const deleteMutation = useDeleteItrReportMutation()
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
	const [statusFilter, setStatusFilter] = useState<ItrStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [modalMode, setModalMode] = useState<ModalMode>("create")
	const [selectedRecord, setSelectedRecord] = useState<RecordItem | null>(null)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<ItemRow[]>([])
	const [itemDraft, setItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const [pageSize, setPageSize] = useState(10)
	const handledLaunchRef = useRef<string | null>(null)

	const launchPayload = useMemo(() => {
		if (searchParams.get("openCreate") !== "1") return null
		const get = (key: string) => (searchParams.get(key) ?? "").trim()
		const launchId = get("launchId") || searchParams.toString()
		const reportDate = get("reportDate") || new Date().toISOString().slice(0, 10)
		return {
			launchId,
			issuedItemId: get("issuedItemId"),
			reportDate,
			entityName: get("entityName"),
			fundCluster: get("fundCluster"),
			fromOfficer: get("requestedByName"),
			toOfficer: get("issuedBy"),
			transferType: get("transferType") || "Reassignment",
			itemNo: get("stockNo"),
			icsNo: get("icsNo"),
			description: get("description"),
			amount: get("amount") || "0",
		}
	}, [searchParams])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.itrNo} ${record.entityName} ${record.fundCluster}`.toLowerCase()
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
			entityName: launchPayload.entityName,
			fundCluster: launchPayload.fundCluster,
			fromAccountableOfficer: launchPayload.fromOfficer,
			toAccountableOfficer: launchPayload.toOfficer,
			transferDate: launchPayload.reportDate,
			transferType: launchPayload.transferType,
		})
		setItems([
			{
				id: "ITEM-001",
				dateAcquired: launchPayload.reportDate,
				itemNo: launchPayload.itemNo,
				icsNo: launchPayload.icsNo,
				icsDate: launchPayload.reportDate,
				description: launchPayload.description,
				amount: launchPayload.amount,
				conditionOfInventory: "Serviceable",
			},
		])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setSelectedRecord(null)
		setModalMode("create")
		setIsCreateOpen(true)
		handledLaunchRef.current = launchPayload.launchId
	}, [launchPayload])

	function openCreateModal() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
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
			fundCluster: record.fundCluster ?? "",
			fromAccountableOfficer: record.fromAccountableOfficer ?? "",
			toAccountableOfficer: record.toAccountableOfficer ?? "",
			transferDate: record.transferDate ? record.transferDate.slice(0, 10) : "",
			transferType: record.transferType ?? "",
		})
		setItems(
			record.items.map((item, i) => ({
				id: `ITEM-${String(i + 1).padStart(3, "0")}`,
				dateAcquired: item.dateAcquired ? item.dateAcquired.slice(0, 10) : "",
				itemNo: item.itemNo ?? "",
				icsNo: item.icsNo ?? "",
				icsDate: item.icsDate ? item.icsDate.slice(0, 10) : "",
				description: item.description ?? "",
				amount: item.amount ?? "0",
				conditionOfInventory: item.conditionOfInventory ?? "",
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
		setItems(prev => prev.filter(i => i.id !== id))
	}

	async function createRecord() {
		setFormError(null)
		if (
			basicForm.entityName.trim().length === 0 ||
			basicForm.fundCluster.trim().length === 0 ||
			basicForm.fromAccountableOfficer.trim().length === 0 ||
			basicForm.toAccountableOfficer.trim().length === 0
		) {
			setFormError("Entity Name, Fund Cluster, From Officer, and To Officer are required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before saving.")
			setActiveTab("items")
			return false
		}

		try {
			const created = await createMutation.mutateAsync({
				entityName: basicForm.entityName.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				fromAccountableOfficer: basicForm.fromAccountableOfficer.trim() || undefined,
				toAccountableOfficer: basicForm.toAccountableOfficer.trim() || undefined,
				transferDate: basicForm.transferDate || undefined,
				transferType: basicForm.transferType || undefined,
				items: items.map(item => ({
					dateAcquired: item.dateAcquired || undefined,
					itemNo: item.itemNo || undefined,
					icsNo: item.icsNo || undefined,
					icsDate: item.icsDate || undefined,
					description: item.description || undefined,
					amount: item.amount,
					conditionOfInventory: item.conditionOfInventory || undefined,
				})),
			})
			if (launchPayload?.issuedItemId) {
				const reportNo =
					(typeof created === "object" && created && "itrNo" in created
						? String((created as { itrNo?: unknown }).itrNo ?? "")
						: "") || `ITR-${new Date().toISOString().slice(0, 10)}`
				linkIssuedReportToWorkflowCollections({
					issuedItemId: launchPayload.issuedItemId,
					reportCode: "ITR",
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
		if (
			basicForm.entityName.trim().length === 0 ||
			basicForm.fundCluster.trim().length === 0 ||
			basicForm.fromAccountableOfficer.trim().length === 0 ||
			basicForm.toAccountableOfficer.trim().length === 0
		) {
			setFormError("Entity Name, Fund Cluster, From Officer, and To Officer are required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before saving.")
			setActiveTab("items")
			return false
		}

		try {
			await updateMutation.mutateAsync({
				id: selectedRecord.itrNo,
				entityName: basicForm.entityName.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				fromAccountableOfficer: basicForm.fromAccountableOfficer.trim() || undefined,
				toAccountableOfficer: basicForm.toAccountableOfficer.trim() || undefined,
				transferDate: basicForm.transferDate || undefined,
				transferType: basicForm.transferType || undefined,
				items: items.map(item => ({
					dateAcquired: item.dateAcquired || undefined,
					itemNo: item.itemNo || undefined,
					icsNo: item.icsNo || undefined,
					icsDate: item.icsDate || undefined,
					description: item.description || undefined,
					amount: item.amount,
					conditionOfInventory: item.conditionOfInventory || undefined,
				})),
			})
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(itrNo: string, status: ItrStatus) {
		try {
			await updateMutation.mutateAsync({ id: itrNo, status })
		} catch {
			// silently fail
		}
	}

	async function deleteRecord(itrNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: itrNo })
		} catch {
			// silently fail
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create ITR"
			onCreate={openCreateModal}
			storyTitle="Inventory Transfer Report"
			story="As a Warehouse Officer, I want ITR records so transfers are documented and auditable."
			regulatoryBasis="Transfer reporting requirement under GAM/COA inventory controls."
			schemaTables={[
				{
					name: "itr_reports",
					columns: [
						"id",
						"itrNo",
						"entityName",
						"fundCluster",
						"fromAccountableOfficerAgencyFundCluster",
						"toAccountableOfficerAgencyFundCluster",
						"transferDate",
						"transferType",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "itr_report_items",
					columns: [
						"id",
						"itrReportId",
						"lineNo",
						"dateAcquired",
						"itemNo",
						"icsNo",
						"icsDate",
						"description",
						"amount",
						"conditionOfInventory",
					],
				},
			]}
			acceptanceChecks={[
				"ITR captures all required transfer header fields.",
				"Document preview matches official ITR form layout.",
				"Records are persisted to database on save.",
			]}
		/>
	)

	if (query.isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Inventory Transfer Report (ITR)"
				description="Track and manage inventory transfer records."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/reports/itr")) {
		return (
			<PsmsModulePage
				title="Inventory Transfer Report (ITR)"
				description="Track and manage inventory transfer records."
				headerChildren={headerContent}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property and system-admin accounts can create ITR reports.
				</div>
			</PsmsModulePage>
		)
	}

	const formPane = (
		<Tabs value={activeTab} onValueChange={setActiveTab}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="items">Items</TabsTrigger>
			</TabsList>

			{/* ── Basic Info Tab ── */}
			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">ITR Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.itrNo
							: "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<StepperTabs
						value={statusFilter}
						onValueChange={value => setStatusFilter(value as ItrStatus | "All")}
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
				<div>
					<input
						value={basicForm.fromAccountableOfficer}
						onChange={e => setBasicForm(p => ({ ...p, fromAccountableOfficer: e.target.value }))}
						placeholder="From Accountable Officer / Agency / Fund Cluster *"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div>
					<input
						value={basicForm.toAccountableOfficer}
						onChange={e => setBasicForm(p => ({ ...p, toAccountableOfficer: e.target.value }))}
						placeholder="To Accountable Officer / Agency / Fund Cluster *"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Date</label>
						<input
							type="date"
							value={basicForm.transferDate}
							onChange={e => setBasicForm(p => ({ ...p, transferDate: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Transfer Type</label>
						<select
							value={basicForm.transferType}
							onChange={e => setBasicForm(p => ({ ...p, transferType: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						>
							<option value="">Select transfer type</option>
							{TRANSFER_TYPES.map(t => (
								<option key={t}>{t}</option>
							))}
						</select>
					</div>
				</div>
			</TabsContent>

			{/* ── Items Tab ── */}
			<TabsContent value="items" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">Date Acquired</th>
								<th className="border p-1 text-left">Item No.</th>
								<th className="border p-1 text-left">ICS No./Date</th>
								<th className="border p-1 text-left">Description</th>
								<th className="border p-1 text-right">Amount</th>
								<th className="border p-1 text-left">Condition</th>
								<th className="border p-1 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{items.map(item => (
								<tr key={item.id}>
									<td className="border p-1">
										{item.dateAcquired
											? new Date(item.dateAcquired).toLocaleDateString("en-PH")
											: ""}
									</td>
									<td className="border p-1">{item.itemNo}</td>
									<td className="border p-1">
										{[
											item.icsNo,
											item.icsDate ? new Date(item.icsDate).toLocaleDateString("en-PH") : "",
										]
											.filter(Boolean)
											.join(" / ")}
									</td>
									<td className="border p-1">{item.description}</td>
									<td className="border p-1 text-right">
										{Number(item.amount).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1">{item.conditionOfInventory}</td>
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
									<td className="text-muted-foreground border p-3 text-center" colSpan={7}>
										No items added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Item Row</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date Acquired</label>
							<input
								type="date"
								value={itemDraft.dateAcquired}
								onChange={e => setItemDraft(p => ({ ...p, dateAcquired: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Item No.</label>
							<input
								value={itemDraft.itemNo}
								onChange={e => setItemDraft(p => ({ ...p, itemNo: e.target.value }))}
								placeholder="Item No."
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">ICS No.</label>
							<input
								value={itemDraft.icsNo}
								onChange={e => setItemDraft(p => ({ ...p, icsNo: e.target.value }))}
								placeholder="ICS No."
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">ICS Date</label>
							<input
								type="date"
								value={itemDraft.icsDate}
								onChange={e => setItemDraft(p => ({ ...p, icsDate: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div className="md:col-span-2">
							<label className="text-muted-foreground mb-0.5 block text-xs">Description</label>
							<input
								value={itemDraft.description}
								onChange={e => setItemDraft(p => ({ ...p, description: e.target.value }))}
								placeholder="Description"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Amount</label>
							<input
								type="number"
								min={0}
								value={itemDraft.amount}
								onChange={e => setItemDraft(p => ({ ...p, amount: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Condition of Inventory
							</label>
							<input
								value={itemDraft.conditionOfInventory}
								onChange={e => setItemDraft(p => ({ ...p, conditionOfInventory: e.target.value }))}
								placeholder="e.g. Good, Fair, Poor"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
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
		<ItrPreview
			entityName={basicForm.entityName}
			fundCluster={basicForm.fundCluster}
			fromAccountableOfficer={basicForm.fromAccountableOfficer}
			toAccountableOfficer={basicForm.toAccountableOfficer}
			itrNo={modalMode === "edit" && selectedRecord ? selectedRecord.itrNo : "Auto-generated"}
			transferDate={basicForm.transferDate}
			transferType={basicForm.transferType}
			items={[...items, itemDraft].map(i => ({
				dateAcquired: i.dateAcquired,
				itemNo: i.itemNo,
				icsNo: i.icsNo,
				icsDate: i.icsDate,
				description: i.description,
				amount: i.amount,
				conditionOfInventory: i.conditionOfInventory,
			}))}
		/>
	)

	const previewForView = selectedRecord ? (
		<ItrPreview
			entityName={selectedRecord.entityName}
			fundCluster={selectedRecord.fundCluster}
			fromAccountableOfficer={selectedRecord.fromAccountableOfficer ?? ""}
			toAccountableOfficer={selectedRecord.toAccountableOfficer ?? ""}
			itrNo={selectedRecord.itrNo}
			transferDate={selectedRecord.transferDate ?? ""}
			transferType={selectedRecord.transferType ?? ""}
			items={selectedRecord.items.map(i => ({
				dateAcquired: i.dateAcquired ?? "",
				itemNo: i.itemNo ?? "",
				icsNo: i.icsNo ?? "",
				icsDate: i.icsDate ?? "",
				description: i.description ?? "",
				amount: i.amount ?? "0",
				conditionOfInventory: i.conditionOfInventory ?? "",
			}))}
		/>
	) : null

	return (
		<PsmsModulePage
			title="Inventory Transfer Report (ITR)"
			description="Track and manage inventory transfer records."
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
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search ITR No., entity, fund"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">ITR No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund</th>
									<th className="px-3 py-2 text-left">Transfer Type</th>
									<th className="px-3 py-2 text-right">Items</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.itrNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.entityName}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{record.transferType}
										</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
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
													void deleteRecord(target.itrNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.itrNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.itrNo, "Approved")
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
											No ITR records found.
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
						? "Add ITR Record"
						: modalMode === "edit"
							? "Edit ITR Record"
							: "View ITR Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Left is form input, right is live document preview."
				}
				createLabel={
					modalMode === "create" ? "Create ITR" : modalMode === "edit" ? "Update ITR" : "Close"
				}
				onReset={modalMode !== "view" ? resetCreateForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.itrNo, "Approved")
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
