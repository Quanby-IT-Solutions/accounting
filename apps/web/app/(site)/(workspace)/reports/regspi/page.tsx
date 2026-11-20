"use client"

import { useEffect, useMemo, useState } from "react"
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
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { RegSpiPreview } from "@/features/gam/components/reg-spi-preview"
import {
	useCreateRegSpiReportMutation,
	useDeleteRegSpiReportMutation,
	useRegSpiReportsQuery,
	useUpdateRegSpiReportMutation,
} from "@/features/gam/reg-spi-reports/api/use-reg-spi-reports"

type RegSpiStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type EntryRow = {
	id: string
	entryDate: string
	reference: string
	iicRrspNo: string
	semiExpendablePropertyNo: string
	itemDescription: string
	estimatedUsefulLife: string
	issuedQty: string
	issuedOfficeOfficer: string
	returnedQty: string
	returnedOfficeOfficer: string
	reissuedQty: string
	reissuedOfficeOfficer: string
	disposedQty: string
	balance: string
	amount: string
	remarks: string
}

const EMPTY_BASIC_FORM = {
	entityName: "",
	semiExpendableProperty: "",
	fundCluster: "",
	sheetNumber: "",
}

const EMPTY_ENTRY_DRAFT = {
	entryDate: "",
	reference: "",
	iicRrspNo: "",
	semiExpendablePropertyNo: "",
	itemDescription: "",
	estimatedUsefulLife: "",
	issuedQty: "0",
	issuedOfficeOfficer: "",
	returnedQty: "0",
	returnedOfficeOfficer: "",
	reissuedQty: "0",
	reissuedOfficeOfficer: "",
	disposedQty: "0",
	balance: "0",
	amount: "0",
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

function fmtQtyShort(value: string) {
	const n = Number(value)
	return Number.isNaN(n) || n === 0 ? "-" : n.toString()
}

export default function Page() {
	const query = useRegSpiReportsQuery()
	const createMutation = useCreateRegSpiReportMutation()
	const updateMutation = useUpdateRegSpiReportMutation()
	const deleteMutation = useDeleteRegSpiReportMutation()

	const records = query.data ?? []

	type RecordItem = (typeof records)[number]

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RegSpiStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [modalMode, setModalMode] = useState<ModalMode>("create")
	const [selectedRecord, setSelectedRecord] = useState<RecordItem | null>(null)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [entries, setEntries] = useState<EntryRow[]>([])
	const [entryDraft, setEntryDraft] = useState({ ...EMPTY_ENTRY_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const [pageSize, setPageSize] = useState(10)

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.regSpiNo} ${record.entityName} ${record.fundCluster}`.toLowerCase()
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

	function openCreateModal() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setEntries([])
		setEntryDraft({ ...EMPTY_ENTRY_DRAFT })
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
			semiExpendableProperty: record.semiExpendableProperty ?? "",
			fundCluster: record.fundCluster ?? "",
			sheetNumber: record.sheetNumber ?? "",
		})
		setEntries(
			record.entries.map((e, i) => ({
				id: `ENTRY-${String(i + 1).padStart(3, "0")}`,
				entryDate: e.entryDate ?? "",
				reference: e.reference ?? "",
				iicRrspNo: e.iicRrspNo ?? "",
				semiExpendablePropertyNo: e.semiExpendablePropertyNo ?? "",
				itemDescription: e.itemDescription ?? "",
				estimatedUsefulLife: e.estimatedUsefulLife ?? "",
				issuedQty: e.issuedQty ?? "0",
				issuedOfficeOfficer: e.issuedOfficeOfficer ?? "",
				returnedQty: e.returnedQty ?? "0",
				returnedOfficeOfficer: e.returnedOfficeOfficer ?? "",
				reissuedQty: e.reissuedQty ?? "0",
				reissuedOfficeOfficer: e.reissuedOfficeOfficer ?? "",
				disposedQty: e.disposedQty ?? "0",
				balance: e.balance ?? "0",
				amount: e.amount ?? "0",
				remarks: e.remarks ?? "",
			}))
		)
		setEntryDraft({ ...EMPTY_ENTRY_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setModalMode("edit")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setEntries([])
		setEntryDraft({ ...EMPTY_ENTRY_DRAFT })
		setFormError(null)
		setActiveTab("basic")
	}

	function addEntry() {
		setFormError(null)
		setEntries(prev => [
			...prev,
			{
				id: `ENTRY-${String(prev.length + 1).padStart(3, "0")}`,
				...entryDraft,
			},
		])
		setEntryDraft({ ...EMPTY_ENTRY_DRAFT })
	}

	function removeEntry(id: string) {
		setEntries(prev => prev.filter(e => e.id !== id))
	}

	async function createRecord() {
		setFormError(null)
		if (basicForm.entityName.trim().length === 0 || basicForm.fundCluster.trim().length === 0) {
			setFormError("Entity Name and Fund Cluster are required.")
			setActiveTab("basic")
			return false
		}
		if (entries.length === 0) {
			setFormError("Add at least one entry row before saving.")
			setActiveTab("entries")
			return false
		}

		try {
			await createMutation.mutateAsync({
				entityName: basicForm.entityName.trim() || undefined,
				semiExpendableProperty: basicForm.semiExpendableProperty.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				sheetNumber: basicForm.sheetNumber.trim() || undefined,
				entries: entries.map(entry => ({
					entryDate: entry.entryDate || undefined,
					reference: entry.reference || undefined,
					iicRrspNo: entry.iicRrspNo || undefined,
					semiExpendablePropertyNo: entry.semiExpendablePropertyNo || undefined,
					itemDescription: entry.itemDescription || undefined,
					estimatedUsefulLife: entry.estimatedUsefulLife || undefined,
					issuedQty: entry.issuedQty,
					issuedOfficeOfficer: entry.issuedOfficeOfficer || undefined,
					returnedQty: entry.returnedQty,
					returnedOfficeOfficer: entry.returnedOfficeOfficer || undefined,
					reissuedQty: entry.reissuedQty,
					reissuedOfficeOfficer: entry.reissuedOfficeOfficer || undefined,
					disposedQty: entry.disposedQty,
					balance: entry.balance,
					amount: entry.amount,
					remarks: entry.remarks || undefined,
				})),
			})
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
		if (entries.length === 0) {
			setFormError("Add at least one entry row before saving.")
			setActiveTab("entries")
			return false
		}

		try {
			await updateMutation.mutateAsync({
				id: selectedRecord.regSpiNo,
				entityName: basicForm.entityName.trim() || undefined,
				semiExpendableProperty: basicForm.semiExpendableProperty.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				sheetNumber: basicForm.sheetNumber.trim() || undefined,
				entries: entries.map(entry => ({
					entryDate: entry.entryDate || undefined,
					reference: entry.reference || undefined,
					iicRrspNo: entry.iicRrspNo || undefined,
					semiExpendablePropertyNo: entry.semiExpendablePropertyNo || undefined,
					itemDescription: entry.itemDescription || undefined,
					estimatedUsefulLife: entry.estimatedUsefulLife || undefined,
					issuedQty: entry.issuedQty,
					issuedOfficeOfficer: entry.issuedOfficeOfficer || undefined,
					returnedQty: entry.returnedQty,
					returnedOfficeOfficer: entry.returnedOfficeOfficer || undefined,
					reissuedQty: entry.reissuedQty,
					reissuedOfficeOfficer: entry.reissuedOfficeOfficer || undefined,
					disposedQty: entry.disposedQty,
					balance: entry.balance,
					amount: entry.amount,
					remarks: entry.remarks || undefined,
				})),
			})
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(regSpiNo: string, status: RegSpiStatus) {
		try {
			await updateMutation.mutateAsync({ id: regSpiNo, status })
		} catch {
			// silently fail
		}
	}

	async function deleteRecord(regSpiNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: regSpiNo })
		} catch {
			// silently fail
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create RegSPI"
			onCreate={openCreateModal}
			storyTitle="Registry of Semi-Expendable Property Issued"
			story="As a Supply Officer, I want to register all semi-expendable property issuances so the registry is complete and auditable."
			regulatoryBasis="COA Circular No. 2022-004 prescribed RegSPI report."
			schemaTables={[
				{
					name: "reg_spi_reports",
					columns: [
						"id",
						"regSpiNo",
						"entityName",
						"semiExpendableProperty",
						"fundCluster",
						"sheetNumber",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "reg_spi_entries",
					columns: [
						"id",
						"regSpiId",
						"lineNo",
						"entryDate",
						"reference",
						"iicRrspNo",
						"semiExpendablePropertyNo",
						"itemDescription",
						"estimatedUsefulLife",
						"issuedQty",
						"issuedOfficeOfficer",
						"returnedQty",
						"returnedOfficeOfficer",
						"reissuedQty",
						"reissuedOfficeOfficer",
						"disposedQty",
						"balance",
						"amount",
						"remarks",
					],
				},
			]}
			acceptanceChecks={[
				"Registry entries capture all required issuance transaction fields.",
				"Document preview matches official RegSPI form layout.",
				"Records are persisted to database on save.",
			]}
		/>
	)

	if (query.isLoading) {
		return (
			<PsmsModulePage
				title="Registry of Semi-Expendable Property Issued (RegSPI)"
				description="Track and manage semi-expendable property issuances."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	const formPane = (
		<Tabs value={activeTab} onValueChange={setActiveTab}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="entries">Entries</TabsTrigger>
			</TabsList>

			{/* ── Basic Info Tab ── */}
			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">RegSPI Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.regSpiNo
							: "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<StepperTabs
						value={statusFilter}
						onValueChange={value => setStatusFilter(value as RegSpiStatus | "All")}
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
					<input
						value={basicForm.semiExpendableProperty}
						onChange={e => setBasicForm(p => ({ ...p, semiExpendableProperty: e.target.value }))}
						placeholder="Semi-Expendable Property"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={basicForm.sheetNumber}
						onChange={e => setBasicForm(p => ({ ...p, sheetNumber: e.target.value }))}
						placeholder="Sheet Number"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
			</TabsContent>

			{/* ── Entries Tab ── */}
			<TabsContent value="entries" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">Date</th>
								<th className="border p-1 text-left">Reference</th>
								<th className="border p-1 text-left">IIC/RRSP</th>
								<th className="border p-1 text-left">Item Desc.</th>
								<th className="border p-1 text-center">Issued</th>
								<th className="border p-1 text-center">Returned</th>
								<th className="border p-1 text-center">Reissued</th>
								<th className="border p-1 text-center">Disposed</th>
								<th className="border p-1 text-center">Balance</th>
								<th className="border p-1 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{entries.map(entry => (
								<tr key={entry.id}>
									<td className="border p-1">
										{entry.entryDate ? new Date(entry.entryDate).toLocaleDateString("en-PH") : ""}
									</td>
									<td className="border p-1">{entry.reference}</td>
									<td className="border p-1">{entry.iicRrspNo}</td>
									<td className="border p-1">{entry.itemDescription}</td>
									<td className="border p-1 text-center">{fmtQtyShort(entry.issuedQty)}</td>
									<td className="border p-1 text-center">{fmtQtyShort(entry.returnedQty)}</td>
									<td className="border p-1 text-center">{fmtQtyShort(entry.reissuedQty)}</td>
									<td className="border p-1 text-center">{fmtQtyShort(entry.disposedQty)}</td>
									<td className="border p-1 text-center">{fmtQtyShort(entry.balance)}</td>
									<td className="border p-1">
										<button
											onClick={() => removeEntry(entry.id)}
											className="rounded border px-2 py-0.5 text-xs"
										>
											Remove
										</button>
									</td>
								</tr>
							))}
							{entries.length === 0 && (
								<tr>
									<td className="text-muted-foreground border p-3 text-center" colSpan={10}>
										No entries added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="bg-muted space-y-2 rounded-md border p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Entry Row</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date</label>
							<input
								type="date"
								value={entryDraft.entryDate}
								onChange={e => setEntryDraft(p => ({ ...p, entryDate: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Reference</label>
							<input
								value={entryDraft.reference}
								onChange={e => setEntryDraft(p => ({ ...p, reference: e.target.value }))}
								placeholder="Reference"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">IIC / RRSP No.</label>
							<input
								value={entryDraft.iicRrspNo}
								onChange={e => setEntryDraft(p => ({ ...p, iicRrspNo: e.target.value }))}
								placeholder="IIC / RRSP No."
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Semi-Exp. Property No.
							</label>
							<input
								value={entryDraft.semiExpendablePropertyNo}
								onChange={e =>
									setEntryDraft(p => ({ ...p, semiExpendablePropertyNo: e.target.value }))
								}
								placeholder="Property No."
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Item Description</label>
							<input
								value={entryDraft.itemDescription}
								onChange={e => setEntryDraft(p => ({ ...p, itemDescription: e.target.value }))}
								placeholder="Item Description"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Est. Useful Life</label>
							<input
								value={entryDraft.estimatedUsefulLife}
								onChange={e => setEntryDraft(p => ({ ...p, estimatedUsefulLife: e.target.value }))}
								placeholder="e.g. 3 years"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Issued Qty.</label>
							<input
								type="number"
								min={0}
								value={entryDraft.issuedQty}
								onChange={e => setEntryDraft(p => ({ ...p, issuedQty: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Issued Office / Officer
							</label>
							<input
								value={entryDraft.issuedOfficeOfficer}
								onChange={e => setEntryDraft(p => ({ ...p, issuedOfficeOfficer: e.target.value }))}
								placeholder="Office / Officer"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Returned Qty.</label>
							<input
								type="number"
								min={0}
								value={entryDraft.returnedQty}
								onChange={e => setEntryDraft(p => ({ ...p, returnedQty: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Returned Office / Officer
							</label>
							<input
								value={entryDraft.returnedOfficeOfficer}
								onChange={e =>
									setEntryDraft(p => ({ ...p, returnedOfficeOfficer: e.target.value }))
								}
								placeholder="Office / Officer"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Reissued Qty.</label>
							<input
								type="number"
								min={0}
								value={entryDraft.reissuedQty}
								onChange={e => setEntryDraft(p => ({ ...p, reissuedQty: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Reissued Office / Officer
							</label>
							<input
								value={entryDraft.reissuedOfficeOfficer}
								onChange={e =>
									setEntryDraft(p => ({ ...p, reissuedOfficeOfficer: e.target.value }))
								}
								placeholder="Office / Officer"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-4">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Disposed (Qty.)</label>
							<input
								type="number"
								min={0}
								value={entryDraft.disposedQty}
								onChange={e => setEntryDraft(p => ({ ...p, disposedQty: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Balance</label>
							<input
								type="number"
								min={0}
								value={entryDraft.balance}
								onChange={e => setEntryDraft(p => ({ ...p, balance: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Amount</label>
							<input
								type="number"
								min={0}
								value={entryDraft.amount}
								onChange={e => setEntryDraft(p => ({ ...p, amount: e.target.value }))}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Remarks</label>
							<input
								value={entryDraft.remarks}
								onChange={e => setEntryDraft(p => ({ ...p, remarks: e.target.value }))}
								placeholder="Remarks"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<button onClick={addEntry} className="bg-primary rounded-md px-3 py-2 text-sm text-white">
						Add Entry
					</button>
				</div>
			</TabsContent>
		</Tabs>
	)

	const previewForForm = (
		<RegSpiPreview
			entityName={basicForm.entityName}
			semiExpendableProperty={basicForm.semiExpendableProperty}
			fundCluster={basicForm.fundCluster}
			sheetNumber={basicForm.sheetNumber}
			regSpiNo={modalMode === "edit" && selectedRecord ? selectedRecord.regSpiNo : "Auto-generated"}
			entries={[...entries, entryDraft].map(e => ({
				entryDate: e.entryDate,
				reference: e.reference,
				iicRrspNo: e.iicRrspNo,
				semiExpendablePropertyNo: e.semiExpendablePropertyNo,
				itemDescription: e.itemDescription,
				estimatedUsefulLife: e.estimatedUsefulLife,
				issuedQty: e.issuedQty,
				issuedOfficeOfficer: e.issuedOfficeOfficer,
				returnedQty: e.returnedQty,
				returnedOfficeOfficer: e.returnedOfficeOfficer,
				reissuedQty: e.reissuedQty,
				reissuedOfficeOfficer: e.reissuedOfficeOfficer,
				disposedQty: e.disposedQty,
				balance: e.balance,
				amount: e.amount,
				remarks: e.remarks,
			}))}
		/>
	)

	const previewForView = selectedRecord ? (
		<RegSpiPreview
			entityName={selectedRecord.entityName ?? ""}
			semiExpendableProperty={selectedRecord.semiExpendableProperty ?? ""}
			fundCluster={selectedRecord.fundCluster ?? ""}
			sheetNumber={selectedRecord.sheetNumber ?? ""}
			regSpiNo={selectedRecord.regSpiNo}
			entries={selectedRecord.entries.map(e => ({
				entryDate: e.entryDate ?? "",
				reference: e.reference ?? "",
				iicRrspNo: e.iicRrspNo ?? "",
				semiExpendablePropertyNo: e.semiExpendablePropertyNo ?? "",
				itemDescription: e.itemDescription ?? "",
				estimatedUsefulLife: e.estimatedUsefulLife ?? "",
				issuedQty: e.issuedQty ?? "0",
				issuedOfficeOfficer: e.issuedOfficeOfficer ?? "",
				returnedQty: e.returnedQty ?? "0",
				returnedOfficeOfficer: e.returnedOfficeOfficer ?? "",
				reissuedQty: e.reissuedQty ?? "0",
				reissuedOfficeOfficer: e.reissuedOfficeOfficer ?? "",
				disposedQty: e.disposedQty ?? "0",
				balance: e.balance ?? "0",
				amount: e.amount ?? "0",
				remarks: e.remarks ?? "",
			}))}
		/>
	) : null

	return (
		<PsmsModulePage
			title="Registry of Semi-Expendable Property Issued (RegSPI)"
			description="Track and manage semi-expendable property issuances."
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
							placeholder="Search RegSPI No., entity, fund"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RegSPI No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund</th>
									<th className="px-3 py-2 text-right">Entries</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.regSpiNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.entityName}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.entries.length}</td>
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
													void deleteRecord(target.regSpiNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.regSpiNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.regSpiNo, "Approved")
														},
													},
												]}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={5}>
											No RegSPI records found.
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
						? "Add RegSPI Record"
						: modalMode === "edit"
							? "Edit RegSPI Record"
							: "View RegSPI Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Left is form input, right is live document preview."
				}
				createLabel={
					modalMode === "create"
						? "Create RegSPI"
						: modalMode === "edit"
							? "Update RegSPI"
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
								void updateStatus(selectedRecord.regSpiNo, "Approved")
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
