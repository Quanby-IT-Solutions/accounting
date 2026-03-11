"use client"

import { useEffect, useMemo, useState } from "react"
import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { Button } from "@/core/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type PrStatus = "Draft" | "Submitted" | "Approved"

type PrItem = {
	id: string
	stockNo: string
	unit: string
	description: string
	quantity: number
	unitCost: number
}

type PrRecord = {
	id: string
	prNo: string
	projectTitle: string
	purpose: string
	entityName: string
	fundCluster: string
	fundSource: string
	fundType: string
	officeSection: string
	responsibilityCenterCode: string
	requestedBy: string
	designation: string
	approvedBy: string
	items: PrItem[]
	status: PrStatus
	createdAt: string
}

function generatePrNo(index: number) {
	return `PR-2026-03-${String(index).padStart(3, "0")}`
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

const INITIAL_RECORDS: PrRecord[] = []

const EMPTY_BASIC_FORM = {
	projectTitle: "",
	purpose: "",
	entityName: "",
	fundCluster: "",
	fundSource: "",
	fundType: "",
	officeSection: "General Services",
	responsibilityCenterCode: "",
	requestedBy: "END USER",
	designation: "Admin Aide II",
	approvedBy: "",
}

export default function Page() {
	const { value: records, setValue: setRecords, isHydrating } = useGamCollectionState<PrRecord[]>({
		moduleKey: "reports-pr",
		collectionKey: "records",
		initialValue: INITIAL_RECORDS,
	})
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<PrStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [prNo, setPrNo] = useState(generatePrNo(INITIAL_RECORDS.length + 1))
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<PrItem[]>([])
	const [itemDraft, setItemDraft] = useState({
		stockNo: "",
		unit: "",
		description: "",
		quantity: "1",
		unitCost: "0",
	})
	const [formError, setFormError] = useState<string | null>(null)

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.prNo} ${record.projectTitle} ${record.officeSection} ${record.fundCluster}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const metrics = useMemo(() => {
		return {
			total: records.length,
			draft: records.filter(record => record.status === "Draft").length,
			submitted: records.filter(record => record.status === "Submitted").length,
			approved: records.filter(record => record.status === "Approved").length,
		}
	}, [records])
	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	const totalCost = useMemo(() => {
		return items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)
	}, [items])

	function openCreateModal() {
		setPrNo(generatePrNo(records.length + 1))
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ stockNo: "", unit: "", description: "", quantity: "1", unitCost: "0" })
		setFormError(null)
		setActiveTab("basic")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ stockNo: "", unit: "", description: "", quantity: "1", unitCost: "0" })
		setFormError(null)
		setActiveTab("basic")
	}

	function refreshPrNo() {
		const random = Math.floor(Math.random() * 900) + 100
		setPrNo(`PR-2026-03-${random}`)
	}

	function addItem() {
		setFormError(null)
		if (
			itemDraft.stockNo.trim().length === 0 ||
			itemDraft.unit.trim().length === 0 ||
			itemDraft.description.trim().length === 0
		) {
			setFormError("Complete item fields before adding.")
			return
		}

		const quantity = Number(itemDraft.quantity)
		const unitCost = Number(itemDraft.unitCost)
		if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) {
			setFormError("Item quantity and unit cost must be greater than zero.")
			return
		}

		setItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				stockNo: itemDraft.stockNo.trim(),
				unit: itemDraft.unit.trim(),
				description: itemDraft.description.trim(),
				quantity,
				unitCost,
			},
		])

		setItemDraft({ stockNo: "", unit: "", description: "", quantity: "1", unitCost: "0" })
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(item => item.id !== id))
	}

	function createPurchaseRequest() {
		setFormError(null)
		if (
			basicForm.projectTitle.trim().length === 0 ||
			basicForm.purpose.trim().length === 0 ||
			basicForm.entityName.trim().length === 0 ||
			basicForm.fundCluster.trim().length === 0 ||
			basicForm.fundSource.trim().length === 0 ||
			basicForm.fundType.trim().length === 0 ||
			basicForm.officeSection.trim().length === 0 ||
			basicForm.responsibilityCenterCode.trim().length === 0
		) {
			setFormError("Complete all required basic information fields.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before creating the purchase request.")
			setActiveTab("items")
			return false
		}

		setRecords(prev => [
			{
				id: String(prev.length + 1),
				prNo,
				projectTitle: basicForm.projectTitle.trim(),
				purpose: basicForm.purpose.trim(),
				entityName: basicForm.entityName.trim(),
				fundCluster: basicForm.fundCluster.trim(),
				fundSource: basicForm.fundSource.trim(),
				fundType: basicForm.fundType.trim(),
				officeSection: basicForm.officeSection.trim(),
				responsibilityCenterCode: basicForm.responsibilityCenterCode.trim(),
				requestedBy: basicForm.requestedBy.trim() || "END USER",
				designation: basicForm.designation.trim() || "Admin Aide II",
				approvedBy: basicForm.approvedBy.trim(),
				items,
				status: "Draft",
				createdAt: new Date().toISOString(),
			},
			...prev,
		])

		return true
	}

	function updateStatus(id: string, status: PrStatus) {
		setRecords(prev => prev.map(record => (record.id === id ? { ...record, status } : record)))
	}

	function deleteRecord(id: string) {
		setRecords(prev => prev.filter(record => record.id !== id))
	}

	if (isHydrating) {
		return (
			<PsmsModulePage
				title="Purchase Request (PR)"
				description="Purchase Request (PR) management with modal creation workflow and live document preview."
				headerChildren={
					<ModuleHeaderActions
						createLabel="Create Purchase Request"
						onCreate={openCreateModal}
						storyTitle="Purchase Request User Stories"
						story="As an End User, I want to create and track Purchase Requests so procurement can process needed items with complete controls and approvals."
						regulatoryBasis="GAM Volume II prescribed Purchase Request (PR) form."
						schemaTables={[
							{
								name: "purchase_requests",
								columns: ["id", "prNo", "projectTitle", "purpose", "entityName", "fundCluster", "fundSource", "fundType", "officeSection", "responsibilityCenterCode", "status", "requestedById", "approvedById", "officeId", "remarks", "createdAt", "updatedAt"],
							},
							{
								name: "purchase_request_items",
								columns: ["id", "purchaseRequestId", "lineNo", "stockNo", "unit", "itemDescription", "quantity", "unitCost", "totalCost", "remarks", "createdAt", "updatedAt"],
							},
						]}
						acceptanceChecks={[
							"Search and status filter are positioned above the PR table.",
							"PR records are listed with item totals and workflow status.",
							"Create action is available in the header and opens modal with document preview.",
						]}
					/>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Purchase Request (PR)"
			description="Purchase Request (PR) management with modal creation workflow and live document preview."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Purchase Request"
					onCreate={openCreateModal}
					storyTitle="Purchase Request User Stories"
					story="As an End User, I want to create and track Purchase Requests so procurement can process needed items with complete controls and approvals."
					regulatoryBasis="GAM Volume II prescribed Purchase Request (PR) form."
					schemaTables={[
						{
							name: "purchase_requests",
							columns: ["id", "prNo", "projectTitle", "purpose", "entityName", "fundCluster", "fundSource", "fundType", "officeSection", "responsibilityCenterCode", "status", "requestedById", "approvedById", "officeId", "remarks", "createdAt", "updatedAt"],
						},
						{
							name: "purchase_request_items",
							columns: ["id", "purchaseRequestId", "lineNo", "stockNo", "unit", "itemDescription", "quantity", "unitCost", "totalCost", "remarks", "createdAt", "updatedAt"],
						},
					]}
					acceptanceChecks={[
						"Search and status filter are positioned above the PR table.",
						"PR records are listed with item totals and workflow status.",
						"Create action is available in the header and opens modal with document preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total PR"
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

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search PR number, project, office" className="rounded-md border px-3 py-2 text-sm md:col-span-2" />
						<select value={statusFilter} onChange={event => setStatusFilter(event.target.value as PrStatus | "All")} className="rounded-md border px-3 py-2 text-sm">
							<option value="All">All Status</option>
							<option value="Draft">Draft</option>
							<option value="Submitted">Submitted</option>
							<option value="Approved">Approved</option>
						</select>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">PR No.</th>
									<th className="px-3 py-2 text-left">Project / Purpose</th>
									<th className="px-3 py-2 text-left">Office / Fund</th>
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
											<p>{record.prNo}</p>
											<p className="text-xs text-muted-foreground">{formatDateTime(record.createdAt)}</p>
										</td>
										<td className="px-3 py-2">
											<p>{record.projectTitle}</p>
											<p className="text-xs text-muted-foreground">{record.purpose}</p>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{record.officeSection}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
										<td className="px-3 py-2 text-right">
											{formatCurrency(record.items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0))}
										</td>
										<td className="px-3 py-2">
											<span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{record.status}</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={target => setSearch(target.prNo)}
												onEdit={target => setSearch(target.prNo)}
												onDelete={target => deleteRecord(target.id)}
												customActions={[
													{ label: "Submit", onClick: target => updateStatus(target.id, "Submitted") },
													{ label: "Approve", onClick: target => updateStatus(target.id, "Approved") },
												]}
											/>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} pageSize={pageSize} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
				</div>

			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Add Purchase Request"
				description="Left is form input, right is live document preview."
				createLabel="Create Purchase Request"
				onReset={resetCreateForm}
				error={formError}
				onCreate={() => {
					if (createPurchaseRequest()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<Tabs value={activeTab} onValueChange={setActiveTab}>
						<TabsList className="grid w-full grid-cols-2">
							<TabsTrigger value="basic">Basic Info</TabsTrigger>
							<TabsTrigger value="items">Items</TabsTrigger>
						</TabsList>

						<TabsContent value="basic" className="mt-4 space-y-3">
							<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
								<div className="flex items-center justify-between">
									<div>
										<p className="text-xs font-medium text-muted-foreground">Auto-Generated PR Number</p>
										<p className="text-3xl font-semibold text-slate-700">{prNo}</p>
									</div>
									<button onClick={refreshPrNo} className="rounded-md border bg-white px-3 py-1 text-xs">Refresh</button>
								</div>
							</div>

							<input value={basicForm.projectTitle} onChange={event => setBasicForm(prev => ({ ...prev, projectTitle: event.target.value }))} placeholder="Project Title" className="w-full rounded-md border px-3 py-2 text-sm" />
							<textarea value={basicForm.purpose} onChange={event => setBasicForm(prev => ({ ...prev, purpose: event.target.value }))} placeholder="Purpose" className="w-full rounded-md border px-3 py-2 text-sm" rows={3} />
							<input value={basicForm.entityName} onChange={event => setBasicForm(prev => ({ ...prev, entityName: event.target.value }))} placeholder="Entity Name" className="w-full rounded-md border px-3 py-2 text-sm" />
							<select value={basicForm.fundCluster} onChange={event => setBasicForm(prev => ({ ...prev, fundCluster: event.target.value }))} className="w-full rounded-md border px-3 py-2 text-sm">
								<option value="">Select fund cluster (required)</option>
								<option>Regular Agency Fund</option>
								<option>Trust Fund</option>
								<option>Special Account</option>
							</select>
							<div className="grid gap-2 md:grid-cols-2">
								<select value={basicForm.fundSource} onChange={event => setBasicForm(prev => ({ ...prev, fundSource: event.target.value }))} className="w-full rounded-md border px-3 py-2 text-sm">
									<option value="">Select fund source (required)</option>
									<option>MOOE</option>
									<option>Capital Outlay</option>
								</select>
								<select value={basicForm.fundType} onChange={event => setBasicForm(prev => ({ ...prev, fundType: event.target.value }))} className="w-full rounded-md border px-3 py-2 text-sm">
									<option value="">Select fund type (required)</option>
									<option>General Fund</option>
									<option>Special Purpose Fund</option>
								</select>
							</div>
							<div className="grid gap-2 md:grid-cols-2">
								<input value={basicForm.officeSection} onChange={event => setBasicForm(prev => ({ ...prev, officeSection: event.target.value }))} placeholder="Office/Section" className="w-full rounded-md border px-3 py-2 text-sm" />
								<input value={basicForm.responsibilityCenterCode} onChange={event => setBasicForm(prev => ({ ...prev, responsibilityCenterCode: event.target.value }))} placeholder="Responsibility Center Code" className="w-full rounded-md border px-3 py-2 text-sm" />
							</div>
							<div className="grid gap-2 md:grid-cols-2">
								<input value={basicForm.requestedBy} onChange={event => setBasicForm(prev => ({ ...prev, requestedBy: event.target.value }))} placeholder="Requested By" className="w-full rounded-md border px-3 py-2 text-sm" />
								<input value={basicForm.designation} onChange={event => setBasicForm(prev => ({ ...prev, designation: event.target.value }))} placeholder="Designation" className="w-full rounded-md border px-3 py-2 text-sm" />
							</div>
							<input value={basicForm.approvedBy} onChange={event => setBasicForm(prev => ({ ...prev, approvedBy: event.target.value }))} placeholder="Approved By" className="w-full rounded-md border px-3 py-2 text-sm" />
						</TabsContent>

						<TabsContent value="items" className="mt-4 space-y-3">
							<div className="overflow-x-auto rounded-md border">
								<table className="min-w-full border-collapse text-xs">
									<thead className="bg-gray-50">
										<tr>
											<th className="border p-2 text-left">Stock/Property No.</th>
											<th className="border p-2 text-left">Unit</th>
											<th className="border p-2 text-left">Description</th>
											<th className="border p-2 text-right">Qty</th>
											<th className="border p-2 text-right">Unit Cost</th>
											<th className="border p-2 text-right">Total</th>
											<th className="border p-2 text-left">Action</th>
										</tr>
									</thead>
									<tbody>
										{items.map(item => (
											<tr key={item.id}>
												<td className="border p-2">{item.stockNo}</td>
												<td className="border p-2">{item.unit}</td>
												<td className="border p-2">{item.description}</td>
												<td className="border p-2 text-right">{item.quantity}</td>
												<td className="border p-2 text-right">{formatCurrency(item.unitCost)}</td>
												<td className="border p-2 text-right">{formatCurrency(item.quantity * item.unitCost)}</td>
												<td className="border p-2"><button onClick={() => removeItem(item.id)} className="rounded border px-2 py-1 text-xs">Remove</button></td>
											</tr>
										))}
										{items.length === 0 && (
											<tr>
												<td className="border p-3 text-center text-muted-foreground" colSpan={7}>No items added yet.</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>

							<div className="grid gap-2 md:grid-cols-5">
								<input value={itemDraft.stockNo} onChange={event => setItemDraft(prev => ({ ...prev, stockNo: event.target.value }))} placeholder="Stock/Property No." className="rounded-md border px-3 py-2 text-sm" />
								<input value={itemDraft.unit} onChange={event => setItemDraft(prev => ({ ...prev, unit: event.target.value }))} placeholder="Unit" className="rounded-md border px-3 py-2 text-sm" />
								<input value={itemDraft.description} onChange={event => setItemDraft(prev => ({ ...prev, description: event.target.value }))} placeholder="Description" className="rounded-md border px-3 py-2 text-sm" />
								<input type="number" min={1} value={itemDraft.quantity} onChange={event => setItemDraft(prev => ({ ...prev, quantity: event.target.value }))} placeholder="Qty" className="rounded-md border px-3 py-2 text-sm" />
								<input type="number" min={0} value={itemDraft.unitCost} onChange={event => setItemDraft(prev => ({ ...prev, unitCost: event.target.value }))} placeholder="Unit Cost" className="rounded-md border px-3 py-2 text-sm" />
							</div>
							<button onClick={addItem} className="rounded-md bg-primary px-3 py-2 text-sm text-white">Add Item</button>
						</TabsContent>
					</Tabs>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="mb-4 text-center text-4xl font-semibold tracking-wide">PURCHASE REQUEST</h4>
						<div className="mb-2 grid grid-cols-2 gap-2 text-xs">
							<p>Entity Name: {basicForm.entityName || "-"}</p>
							<p>Fund Cluster: {basicForm.fundCluster || "-"}</p>
						</div>
						<table className="mb-3 min-w-full border-collapse text-xs">
							<tbody>
								<tr>
									<td className="border p-2">Office/Section: {basicForm.officeSection || "-"}</td>
									<td className="border p-2">PR No.: {prNo}</td>
									<td className="border p-2">Date: {new Date().toLocaleDateString("en-PH")}</td>
								</tr>
								<tr>
									<td className="border p-2" colSpan={2}>Responsibility Center Code: {basicForm.responsibilityCenterCode || "-"}</td>
									<td className="border p-2">Fund Type: {basicForm.fundType || "-"}</td>
								</tr>
							</tbody>
						</table>

						<table className="mb-3 min-w-full border-collapse text-xs">
							<thead>
								<tr>
									<th className="border p-2">Stock/Property No.</th>
									<th className="border p-2">Unit</th>
									<th className="border p-2">Item Description</th>
									<th className="border p-2">Quantity</th>
									<th className="border p-2">Unit Cost</th>
									<th className="border p-2">Total Cost</th>
								</tr>
							</thead>
							<tbody>
								{items.map(item => (
									<tr key={`preview-${item.id}`}>
										<td className="border p-2">{item.stockNo}</td>
										<td className="border p-2">{item.unit}</td>
										<td className="border p-2">{item.description}</td>
										<td className="border p-2 text-right">{item.quantity}</td>
										<td className="border p-2 text-right">{formatCurrency(item.unitCost)}</td>
										<td className="border p-2 text-right">{formatCurrency(item.quantity * item.unitCost)}</td>
									</tr>
								))}
								<tr>
									<td className="border p-2 text-right font-semibold" colSpan={5}>TOTAL</td>
									<td className="border p-2 text-right font-semibold">{formatCurrency(totalCost)}</td>
								</tr>
							</tbody>
						</table>

						<p className="mb-1 text-xs">Purpose: {basicForm.purpose || "-"}</p>
						<p className="mb-3 text-xs">Project Title: {basicForm.projectTitle || "-"}</p>

						<table className="min-w-full border-collapse text-xs">
							<tbody>
								<tr>
									<td className="border p-2" style={{ width: "33%" }}>
										<p>Signature:</p>
										<p className="mt-3">Printed Name:</p>
										<p>Designation:</p>
									</td>
									<td className="border p-2" style={{ width: "33%" }}>
										<p>Requested by:</p>
										<p className="mt-2 font-semibold">{basicForm.requestedBy || "END USER"}</p>
										<p>{basicForm.designation || "Admin Aide II"}</p>
									</td>
									<td className="border p-2" style={{ width: "33%" }}>
										<p>Approved by:</p>
										<p className="mt-2 font-semibold">{basicForm.approvedBy || "-"}</p>
									</td>
								</tr>
							</tbody>
						</table>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
