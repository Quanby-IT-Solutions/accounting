"use client"

import { useMemo, useState } from "react"
import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

import { RisCreateForm } from "./components/ris-create-form"
import { RisDocumentPreview } from "./components/ris-document-preview"
import type { RisItem, RisRecord, RisStatus } from "./components/ris-types"
import { EMPTY_BASIC_FORM, EMPTY_ITEM_DRAFT, formatDateTime, generateRisNo } from "./components/ris-utils"

const INITIAL_RECORDS: RisRecord[] = []

export default function Page() {
	const { value: records, setValue: setRecords, isHydrating } = useGamCollectionState<RisRecord[]>({
		moduleKey: "reports-ris",
		collectionKey: "records",
		initialValue: INITIAL_RECORDS,
	})
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RisStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [risNo, setRisNo] = useState(generateRisNo(INITIAL_RECORDS.length + 1))
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<RisItem[]>([])
	const [itemDraft, setItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.risNo} ${record.office} ${record.division} ${record.purpose}`.toLowerCase()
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
	const safePage = Math.min(page, totalPages)
	const paginatedRecords = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, safePage, pageSize])

	function openCreateModal() {
		setRisNo(generateRisNo(records.length + 1))
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setItems([])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
	}

	function refreshRisNo() {
		const random = Math.floor(Math.random() * 900) + 100
		setRisNo(`RIS-2026-03-${random}`)
	}

	function addItem() {
		setFormError(null)
		if (
			itemDraft.stockNo.trim().length === 0 ||
			itemDraft.unit.trim().length === 0 ||
			itemDraft.description.trim().length === 0
		) {
			setFormError("Complete item fields (Stock No., Unit, Description) before adding.")
			return
		}

		const requestedQty = Number(itemDraft.requestedQty)
		if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
			setFormError("Requested quantity must be greater than zero.")
			return
		}

		const issuedQty = Number(itemDraft.issuedQty)
		if (!Number.isFinite(issuedQty) || issuedQty < 0) {
			setFormError("Issued quantity must be zero or greater.")
			return
		}

		setItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				stockNo: itemDraft.stockNo.trim(),
				unit: itemDraft.unit.trim(),
				description: itemDraft.description.trim(),
				requestedQty,
				stockAvailable: itemDraft.stockAvailable,
				issuedQty,
				remarks: itemDraft.remarks.trim(),
			},
		])

		setItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(item => item.id !== id))
	}

	function createRequisitionAndIssueSlip() {
		setFormError(null)
		if (
			basicForm.entityName.trim().length === 0 ||
			basicForm.fundCluster.trim().length === 0 ||
			basicForm.division.trim().length === 0 ||
			basicForm.office.trim().length === 0
		) {
			setFormError("Complete all required basic information fields.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before creating the RIS.")
			setActiveTab("items")
			return false
		}

		setRecords(prev => [
			{
				id: String(prev.length + 1),
				risNo,
				entityName: basicForm.entityName.trim(),
				fundCluster: basicForm.fundCluster.trim(),
				division: basicForm.division.trim(),
				responsibilityCenterCode: basicForm.responsibilityCenterCode.trim(),
				office: basicForm.office.trim(),
				purpose: basicForm.purpose.trim(),
				requestedBy: basicForm.requestedBy.trim() || "END USER",
				requestedByDesignation: basicForm.requestedByDesignation.trim(),
				approvedBy: basicForm.approvedBy.trim(),
				approvedByDesignation: basicForm.approvedByDesignation.trim(),
				issuedBy: basicForm.issuedBy.trim(),
				issuedByDesignation: basicForm.issuedByDesignation.trim(),
				receivedBy: basicForm.receivedBy.trim(),
				receivedByDesignation: basicForm.receivedByDesignation.trim(),
				items,
				status: "Draft",
				createdAt: new Date().toISOString(),
			},
			...prev,
		])

		return true
	}

	function updateStatus(id: string, status: RisStatus) {
		setRecords(prev => prev.map(record => (record.id === id ? { ...record, status } : record)))
	}

	function deleteRecord(id: string) {
		setRecords(prev => prev.filter(record => record.id !== id))
	}

	const headerActions = (
		<ModuleHeaderActions
			createLabel="Create RIS"
			onCreate={openCreateModal}
			storyTitle="Requisition and Issue Slip User Stories"
			story="As a Supply Officer, I want to create and track Requisition and Issue Slips so that stock releases are controlled with proper approvals and issuance records."
			regulatoryBasis="GAM Volume II prescribed Requisition and Issue Slip (RIS) form — Appendix 63."
			schemaTables={[
				{
					name: "requisition_and_issue_slips",
					columns: ["id", "risNo", "risDate", "entityName", "fundCluster", "division", "office", "responsibilityCenterCode", "purpose", "status", "requestedBy", "approvedBy", "issuedBy", "receivedBy", "officeId", "remarks", "createdAt", "updatedAt"],
				},
			]}
			acceptanceChecks={[
				"Search and status filter are positioned above the RIS table.",
				"RIS records are listed with item counts and workflow status.",
				"Create action is available in the header and opens modal with document preview.",
			]}
		/>
	)

	if (isHydrating) {
		return (
			<PsmsModulePage
				title="Requisition and Issue Slip (RIS)"
				description="Requisition and Issue Slip (RIS) management with modal creation workflow and live document preview."
				headerChildren={headerActions}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Requisition and Issue Slip (RIS)"
			description="Requisition and Issue Slip (RIS) management with modal creation workflow and live document preview."
			headerChildren={headerActions}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total RIS"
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
						<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search RIS number, office, division, purpose" className="rounded-md border px-3 py-2 text-sm md:col-span-2" />
						<select value={statusFilter} onChange={event => setStatusFilter(event.target.value as RisStatus | "All")} className="rounded-md border px-3 py-2 text-sm">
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
									<th className="px-3 py-2 text-left">RIS No.</th>
									<th className="px-3 py-2 text-left">Division / Office</th>
									<th className="px-3 py-2 text-left">Purpose</th>
									<th className="px-3 py-2 text-right">Items</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.risNo}</p>
											<p className="text-xs text-muted-foreground">{formatDateTime(record.createdAt)}</p>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{record.division}</p>
											<p>{record.office}</p>
										</td>
										<td className="px-3 py-2">
											<p className="max-w-xs truncate">{record.purpose || "-"}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
										<td className="px-3 py-2">
											<span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{record.status}</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={target => setSearch(target.risNo)}
												onEdit={target => setSearch(target.risNo)}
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
				title="Add Requisition and Issue Slip"
				description="Left is form input, right is live document preview."
				createLabel="Create RIS"
				onReset={resetCreateForm}
				error={formError}
				onCreate={() => {
					if (createRequisitionAndIssueSlip()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<RisCreateForm
						activeTab={activeTab}
						onActiveTabChange={setActiveTab}
						risNo={risNo}
						onRefreshRisNo={refreshRisNo}
						basicForm={basicForm}
						onBasicFieldChange={(field, value) => setBasicForm(prev => ({ ...prev, [field]: value }))}
						items={items}
						itemDraft={itemDraft}
						onItemDraftFieldChange={(field, value) => setItemDraft(prev => ({ ...prev, [field]: value }))}
						onAddItem={addItem}
						onRemoveItem={removeItem}
					/>
				}
				preview={
					<RisDocumentPreview
						basicForm={basicForm}
						risNo={risNo}
						items={items}
					/>
				}
			/>
		</PsmsModulePage>
	)
}

