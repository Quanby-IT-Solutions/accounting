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

import type {
	CreateRrspReportInput,
	UpdateRrspReportInput,
} from "@repo/contracts/src/modules/v1/rrsp-reports/rrsp-reports.schema"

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
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useCreateRrspReportMutation,
	useDeleteRrspReportMutation,
	useRrspReportsQuery,
	useUpdateRrspReportMutation,
} from "@/features/gam/rrsp-reports/use-rrsp-reports"
import {
	linkReportToIssuedRows,
	type IssuedWorkflow,
} from "@/features/gam/workflows/issued-item-workflow"
import { RrspPreview } from "@/app/(site)/(workspace)/reports/rrsp/components/rrsp-preview"

type RrspStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type ItemRow = {
	id: string
	itemDescription: string
	quantity: string
	icsNo: string
	endUser: string
	remarks: string
}

type IssuedItemRow = {
	id: string
	category: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		"Return Requested" | "Disposal Requested" | "Loss Reported" | "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	workflow?: Partial<IssuedWorkflow> | null
}

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

const EMPTY_BASIC_FORM = {
	entityName: "",
	reportDate: "",
	rrspNo: "",
	returnedBy: "",
	returnedDate: "",
	receivedBy: "",
	receivedDate: "",
}

const EMPTY_ITEM_DRAFT: Omit<ItemRow, "id"> = {
	itemDescription: "",
	quantity: "0",
	icsNo: "",
	endUser: "",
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

function fmtDate(value: string | null | undefined) {
	if (!value) return "—"
	return new Date(value).toLocaleDateString("en-PH")
}

function sliceDate(value: unknown): string {
	if (!value) return ""
	return String(value).slice(0, 10)
}

function toSchemaItems(rows: ItemRow[]) {
	return rows.map(r => ({
		itemDescription: r.itemDescription || undefined,
		quantity: r.quantity,
		icsNo: r.icsNo || undefined,
		endUser: r.endUser || undefined,
		remarks: r.remarks || undefined,
	}))
}

function generateNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export default function Page() {
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const query = useRrspReportsQuery()
	const createMutation = useCreateRrspReportMutation()
	const updateMutation = useUpdateRrspReportMutation()
	const deleteMutation = useDeleteRrspReportMutation()
	const { setValue: setSupplyIssuedRows } = useGamCollectionState<IssuedItemRow[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setEnduserIssuedRows } = useGamCollectionState<IssuedItemRow[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})

	const records = query.data ?? []
	type RecordItem = (typeof records)[number]

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RrspStatus | "All">("All")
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
		const quantity = get("quantity") || "1"
		return {
			launchId,
			issuedItemId: get("issuedItemId"),
			entityName: get("entityName"),
			reportDate,
			returnedBy: get("requestedByName"),
			receivedBy: get("issuedBy"),
			stockNo: get("stockNo"),
			description: get("description"),
			quantity,
			icsNo: get("icsNo"),
			endUser: get("requestedByName"),
			risNo: get("risNo"),
		}
	}, [searchParams])

	function pushNotification(
		title: string,
		message: string,
		audience: AppNotification["audience"] = "all"
	) {
		setNotifications(prev =>
			[
				{
					id: generateNotificationId(),
					title,
					message,
					createdAt: new Date().toISOString(),
					audience,
					readByRoles: [],
				},
				...prev,
			].slice(0, 300)
		)
	}

	useEffect(() => {
		if (!launchPayload) return
		if (handledLaunchRef.current === launchPayload.launchId) return
		setBasicForm({
			entityName: launchPayload.entityName,
			reportDate: launchPayload.reportDate,
			rrspNo: "",
			returnedBy: launchPayload.returnedBy,
			returnedDate: launchPayload.reportDate,
			receivedBy: launchPayload.receivedBy,
			receivedDate: launchPayload.reportDate,
		})
		setItems([
			{
				id: "ITEM-001",
				itemDescription: launchPayload.description || launchPayload.stockNo,
				quantity: launchPayload.quantity,
				icsNo: launchPayload.icsNo,
				endUser: launchPayload.endUser,
				remarks: launchPayload.risNo
					? `Raised from issued item ${launchPayload.risNo}`
					: "Raised from issued item action",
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

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.rrspNo} ${record.entityName ?? ""}`.toLowerCase()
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

	// ── Pagination — no useEffect setState, clamp page inline ─────────────────
	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRecords = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, safePage, pageSize])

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
			reportDate: sliceDate(record.reportDate),
			rrspNo: record.rrspNo,
			returnedBy: record.returnedBy ?? "",
			returnedDate: sliceDate(record.returnedDate),
			receivedBy: record.receivedBy ?? "",
			receivedDate: sliceDate(record.receivedDate),
		})
		const sourceItems: ItemRow[] =
			record.items && record.items.length > 0
				? record.items.map((item, i) => ({
						id: `ITEM-${String(i + 1).padStart(3, "0")}`,
						itemDescription: item.itemDescription ?? "",
						quantity: item.quantity ?? "0",
						icsNo: item.icsNo ?? "",
						endUser: item.endUser ?? "",
						remarks: item.remarks ?? "",
					}))
				: [
						{
							id: "ITEM-001",
							itemDescription: record.itemName ?? record.itemCode,
							quantity: record.quantity ?? "0",
							icsNo: record.icsNo ?? "",
							endUser: record.endUser ?? "",
							remarks: record.remarks ?? "",
						},
					]
		setItems(sourceItems)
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
			{ id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`, ...itemDraft },
		])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(i => i.id !== id))
	}

	async function createRecord(): Promise<boolean> {
		setFormError(null)
		if (!basicForm.entityName.trim()) {
			setFormError("Entity Name is required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before saving.")
			setActiveTab("items")
			return false
		}
		const first = items[0]!
		const itemCode = first.itemDescription.trim() || "N/A"
		const payload: CreateRrspReportInput = {
			entityName: basicForm.entityName.trim() || undefined,
			reportDate: basicForm.reportDate || undefined,
			rrspNo: basicForm.rrspNo.trim() || undefined,
			returnedBy: basicForm.returnedBy.trim() || undefined,
			returnedDate: basicForm.returnedDate || undefined,
			receivedBy: basicForm.receivedBy.trim() || undefined,
			receivedDate: basicForm.receivedDate || undefined,
			itemCode,
			itemName: itemCode,
			itemDescription: first.itemDescription || undefined,
			quantity: first.quantity,
			icsNo: first.icsNo || undefined,
			endUser: first.endUser || undefined,
			remarks: first.remarks || undefined,
			items: toSchemaItems(items),
		}
		try {
			const created = await createMutation.mutateAsync(payload)
			if (launchPayload?.issuedItemId) {
				const reportNo =
					(typeof created === "object" && created && "rrspNo" in created
						? String((created as { rrspNo?: unknown }).rrspNo ?? "")
						: "") ||
					basicForm.rrspNo.trim() ||
					`RRSP-${new Date().toISOString().slice(0, 10)}`
				const linkedAt = new Date().toISOString()
				setSupplyIssuedRows(prev =>
					linkReportToIssuedRows(prev, launchPayload.issuedItemId, {
						reportCode: "RRSP",
						reportNo,
						createdAt: linkedAt,
					})
				)
				setEnduserIssuedRows(prev =>
					linkReportToIssuedRows(prev, launchPayload.issuedItemId, {
						reportCode: "RRSP",
						reportNo,
						createdAt: linkedAt,
					})
				)
				pushNotification(
					"Workflow: RRSP Created",
					`RRSP ${reportNo} linked to issued item ${launchPayload.issuedItemId}.`,
					"all"
				)
			}
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to save. Please try again."))
			return false
		}
	}

	async function updateRecord(): Promise<boolean> {
		if (!selectedRecord) return false
		setFormError(null)
		if (!basicForm.entityName.trim()) {
			setFormError("Entity Name is required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before saving.")
			setActiveTab("items")
			return false
		}
		const first = items[0]!
		const itemCode = first.itemDescription.trim() || selectedRecord.itemCode
		const payload: UpdateRrspReportInput = {
			id: selectedRecord.id,
			entityName: basicForm.entityName.trim() || undefined,
			reportDate: basicForm.reportDate || undefined,
			rrspNo: basicForm.rrspNo.trim() || undefined,
			returnedBy: basicForm.returnedBy.trim() || undefined,
			returnedDate: basicForm.returnedDate || undefined,
			receivedBy: basicForm.receivedBy.trim() || undefined,
			receivedDate: basicForm.receivedDate || undefined,
			itemCode,
			itemName: itemCode,
			itemDescription: first.itemDescription || undefined,
			quantity: first.quantity,
			icsNo: first.icsNo || undefined,
			endUser: first.endUser || undefined,
			remarks: first.remarks || undefined,
			items: toSchemaItems(items),
		}
		try {
			await updateMutation.mutateAsync(payload)
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(id: number, status: RrspStatus) {
		try {
			await updateMutation.mutateAsync({ id, status })
		} catch {
			// silently fail
		}
	}

	async function deleteRecord(id: number) {
		try {
			await deleteMutation.mutateAsync({ id })
		} catch {
			// silently fail
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create RRSP"
			onCreate={openCreateModal}
			storyTitle="Receipt of Returned Semi-Expendable Property"
			story="As a Property Officer, I want RRSP records so returned semi-expendable items are properly documented and acknowledged."
			regulatoryBasis="Return acknowledgement requirement under GAM/COA semi-expendable property controls."
			schemaTables={[
				{
					name: "rrsp_reports",
					columns: [
						"id",
						"rrspNo",
						"entityName",
						"reportDate",
						"returnedBy",
						"returnedDate",
						"receivedBy",
						"receivedDate",
						"itemCode",
						"itemName",
						"itemDescription",
						"quantity",
						"icsNo",
						"endUser",
						"remarks",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rrsp_report_items",
					columns: [
						"id",
						"rrspReportId",
						"lineNo",
						"itemDescription",
						"quantity",
						"icsNo",
						"endUser",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"RRSP captures entity, date, RRSP No., items, and returned/received parties.",
				"Document preview matches official RRSP form layout.",
				"Records are persisted to database on save.",
			]}
		/>
	)

	if (query.isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Receipt of Returned Semi-Expendable Property (RRSP)"
				description="Track and manage receipts for returned semi-expendable property items."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/reports/rrsp")) {
		return (
			<PsmsModulePage
				title="Receipt of Returned Semi-Expendable Property (RRSP)"
				description="Track and manage receipts for returned semi-expendable property items."
				headerChildren={headerContent}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property and system-admin accounts can create RRSP reports.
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

			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">RRSP Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.rrspNo
							: basicForm.rrspNo || "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Entity Name *</label>
						<input
							value={basicForm.entityName}
							onChange={e => setBasicForm(p => ({ ...p, entityName: e.target.value }))}
							placeholder="e.g. Department of Education"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Report Date</label>
						<input
							type="date"
							value={basicForm.reportDate}
							onChange={e => setBasicForm(p => ({ ...p, reportDate: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				</div>

				<div>
					<label className="text-muted-foreground mb-0.5 block text-xs">
						RRSP No. (leave blank to auto-generate)
					</label>
					<input
						value={basicForm.rrspNo}
						onChange={e => setBasicForm(p => ({ ...p, rrspNo: e.target.value }))}
						placeholder="e.g. RRSP-2024-001"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Returned By (End User)
					</p>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Name</label>
							<input
								value={basicForm.returnedBy}
								onChange={e => setBasicForm(p => ({ ...p, returnedBy: e.target.value }))}
								placeholder="Full name of end user"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date Returned</label>
							<input
								type="date"
								value={basicForm.returnedDate}
								onChange={e => setBasicForm(p => ({ ...p, returnedDate: e.target.value }))}
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
					</div>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Received By (Head, Property / Supply Division/Unit)
					</p>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Name</label>
							<input
								value={basicForm.receivedBy}
								onChange={e => setBasicForm(p => ({ ...p, receivedBy: e.target.value }))}
								placeholder="Full name of receiving officer"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date Received</label>
							<input
								type="date"
								value={basicForm.receivedDate}
								onChange={e => setBasicForm(p => ({ ...p, receivedDate: e.target.value }))}
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
					</div>
				</div>
			</TabsContent>

			<TabsContent value="items" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">Item Description</th>
								<th className="border p-1 text-right">Quantity</th>
								<th className="border p-1 text-left">ICS No.</th>
								<th className="border p-1 text-left">End User</th>
								<th className="border p-1 text-left">Remarks</th>
								<th className="border p-1 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{items.map(item => (
								<tr key={item.id}>
									<td className="border p-1">{item.itemDescription}</td>
									<td className="border p-1 text-right">
										{Number(item.quantity).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1">{item.icsNo}</td>
									<td className="border p-1">{item.endUser}</td>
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
									<td className="text-muted-foreground border p-3 text-center" colSpan={6}>
										No items added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Item Row</p>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Item Description</label>
						<input
							value={itemDraft.itemDescription}
							onChange={e => setItemDraft(p => ({ ...p, itemDescription: e.target.value }))}
							placeholder="Item Description"
							className="w-full rounded-md border px-3 py-1.5 text-sm"
						/>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Quantity</label>
							<input
								type="number"
								min={0}
								value={itemDraft.quantity}
								onChange={e => setItemDraft(p => ({ ...p, quantity: e.target.value }))}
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
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">End User</label>
							<input
								value={itemDraft.endUser}
								onChange={e => setItemDraft(p => ({ ...p, endUser: e.target.value }))}
								placeholder="End User"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Remarks</label>
						<input
							value={itemDraft.remarks}
							onChange={e => setItemDraft(p => ({ ...p, remarks: e.target.value }))}
							placeholder="Remarks (optional)"
							className="w-full rounded-md border px-3 py-1.5 text-sm"
						/>
					</div>
					<button onClick={addItem} className="bg-primary rounded-md px-3 py-2 text-sm text-white">
						Add Item
					</button>
				</div>
			</TabsContent>
		</Tabs>
	)

	function buildPreviewItems(rows: ItemRow[], includeDraft = false) {
		const all = includeDraft ? [...rows, { id: "draft", ...itemDraft }] : rows
		return all.map(r => ({
			itemDescription: r.itemDescription,
			quantity: r.quantity,
			icsNo: r.icsNo,
			endUser: r.endUser,
			remarks: r.remarks,
		}))
	}

	function recordToPreviewItems(record: RecordItem) {
		if (record.items && record.items.length > 0) {
			return record.items.map(i => ({
				itemDescription: i.itemDescription ?? "",
				quantity: i.quantity ?? "0",
				icsNo: i.icsNo ?? "",
				endUser: i.endUser ?? "",
				remarks: i.remarks ?? "",
			}))
		}
		return [
			{
				itemDescription: record.itemName ?? record.itemCode,
				quantity: record.quantity ?? "0",
				icsNo: record.icsNo ?? "",
				endUser: record.endUser ?? "",
				remarks: record.remarks ?? "",
			},
		]
	}

	const previewForForm = (
		<RrspPreview
			entityName={basicForm.entityName}
			reportDate={basicForm.reportDate}
			rrspNo={modalMode === "edit" && selectedRecord ? selectedRecord.rrspNo : "Auto-generated"}
			returnedBy={basicForm.returnedBy}
			returnedDate={basicForm.returnedDate}
			receivedBy={basicForm.receivedBy}
			receivedDate={basicForm.receivedDate}
			items={buildPreviewItems(items, true)}
		/>
	)

	const previewForView = selectedRecord ? (
		<RrspPreview
			entityName={selectedRecord.entityName ?? ""}
			reportDate={sliceDate(selectedRecord.reportDate)}
			rrspNo={selectedRecord.rrspNo}
			returnedBy={selectedRecord.returnedBy ?? ""}
			returnedDate={sliceDate(selectedRecord.returnedDate)}
			receivedBy={selectedRecord.receivedBy ?? ""}
			receivedDate={sliceDate(selectedRecord.receivedDate)}
			items={recordToPreviewItems(selectedRecord)}
		/>
	) : null

	return (
		<PsmsModulePage
			title="Receipt of Returned Semi-Expendable Property (RRSP)"
			description="Track and manage receipts for returned semi-expendable property items."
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
							onValueChange={value => setStatusFilter(value as RrspStatus | "All")}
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
							placeholder="Search RRSP No., entity..."
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RRSP No.</th>
									<th className="px-3 py-2 text-left">Entity Name</th>
									<th className="px-3 py-2 text-left">Report Date</th>
									<th className="px-3 py-2 text-left">Returned By</th>
									<th className="px-3 py-2 text-left">Received By</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.rrspNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{record.entityName ?? "—"}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{fmtDate(record.reportDate)}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{record.returnedBy ?? "—"}
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{record.receivedBy ?? "—"}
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
													void deleteRecord(target.id)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.id, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.id, "Approved")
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
											No RRSP records found.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</RecordTableViewport>

					<ModulePagination
						page={safePage}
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
						? "Add RRSP Record"
						: modalMode === "edit"
							? "Edit RRSP Record"
							: "View RRSP Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Left is form input, right is live document preview."
				}
				createLabel={
					modalMode === "create" ? "Create RRSP" : modalMode === "edit" ? "Update RRSP" : "Close"
				}
				onReset={modalMode !== "view" ? resetCreateForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.id, "Approved")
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
