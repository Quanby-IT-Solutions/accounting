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
import { RspiPreview } from "@/features/gam/components/rspi-preview"
import {
	useCreateRspiReportMutation,
	useDeleteRspiReportMutation,
	useRspiReportsQuery,
	useUpdateRspiReportMutation,
} from "@/features/gam/rspi-reports/api/use-rspi-reports"

type RspiStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

type LineRow = {
	id: string
	icsNo: string
	responsibilityCenterCode: string
	semiExpendablePropertyNo: string
	itemDescription: string
	unit: string
	quantityIssued: string
	unitCost: string
	amount: string
}

const EMPTY_BASIC_FORM = {
	entityName: "",
	fundCluster: "",
	serialNo: "",
	reportDate: "",
	certifiedBy: "",
	postedBy: "",
	certificationDate: "",
}

const EMPTY_LINE_DRAFT = {
	icsNo: "",
	responsibilityCenterCode: "",
	semiExpendablePropertyNo: "",
	itemDescription: "",
	unit: "",
	quantityIssued: "0",
	unitCost: "0",
	amount: "0",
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

function computeAmount(qty: string, unitCost: string) {
	const q = Number(qty) || 0
	const c = Number(unitCost) || 0
	return String(q * c)
}

export default function Page() {
	const query = useRspiReportsQuery()
	const createMutation = useCreateRspiReportMutation()
	const updateMutation = useUpdateRspiReportMutation()
	const deleteMutation = useDeleteRspiReportMutation()

	const records = query.data ?? []

	type RecordItem = (typeof records)[number]

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RspiStatus | "All">("All")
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

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.rspiNo} ${record.entityName} ${record.fundCluster}`.toLowerCase()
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
			entityName: record.entityName ?? "",
			fundCluster: record.fundCluster ?? "",
			serialNo: record.serialNo ?? "",
			reportDate: record.reportDate ? record.reportDate.slice(0, 10) : "",
			certifiedBy: record.certifiedBy ?? "",
			postedBy: record.postedBy ?? "",
			certificationDate: record.certificationDate ? record.certificationDate.slice(0, 10) : "",
		})
		setLines(
			record.lines.map((l, i) => ({
				id: `LINE-${String(i + 1).padStart(3, "0")}`,
				icsNo: l.icsNo ?? "",
				responsibilityCenterCode: l.responsibilityCenterCode ?? "",
				semiExpendablePropertyNo: l.semiExpendablePropertyNo ?? "",
				itemDescription: l.itemDescription ?? "",
				unit: l.unit ?? "",
				quantityIssued: l.quantityIssued ?? "0",
				unitCost: l.unitCost ?? "0",
				amount: l.amount ?? "0",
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

	function updateLineDraftQtyOrCost(field: "quantityIssued" | "unitCost", value: string) {
		setLineDraft(prev => {
			const next = { ...prev, [field]: value }
			next.amount = computeAmount(next.quantityIssued, next.unitCost)
			return next
		})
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
			await createMutation.mutateAsync({
				entityName: basicForm.entityName.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				serialNo: basicForm.serialNo.trim() || undefined,
				reportDate: basicForm.reportDate || undefined,
				certifiedBy: basicForm.certifiedBy.trim() || undefined,
				postedBy: basicForm.postedBy.trim() || undefined,
				certificationDate: basicForm.certificationDate || undefined,
				lines: lines.map(l => ({
					icsNo: l.icsNo || undefined,
					responsibilityCenterCode: l.responsibilityCenterCode || undefined,
					semiExpendablePropertyNo: l.semiExpendablePropertyNo || undefined,
					itemDescription: l.itemDescription || undefined,
					unit: l.unit || undefined,
					quantityIssued: l.quantityIssued,
					unitCost: l.unitCost,
					amount: l.amount,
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
		if (lines.length === 0) {
			setFormError("Add at least one line item before saving.")
			setActiveTab("lines")
			return false
		}

		try {
			await updateMutation.mutateAsync({
				id: selectedRecord.rspiNo,
				entityName: basicForm.entityName.trim() || undefined,
				fundCluster: basicForm.fundCluster.trim() || undefined,
				serialNo: basicForm.serialNo.trim() || undefined,
				reportDate: basicForm.reportDate || undefined,
				certifiedBy: basicForm.certifiedBy.trim() || undefined,
				postedBy: basicForm.postedBy.trim() || undefined,
				certificationDate: basicForm.certificationDate || undefined,
				lines: lines.map(l => ({
					icsNo: l.icsNo || undefined,
					responsibilityCenterCode: l.responsibilityCenterCode || undefined,
					semiExpendablePropertyNo: l.semiExpendablePropertyNo || undefined,
					itemDescription: l.itemDescription || undefined,
					unit: l.unit || undefined,
					quantityIssued: l.quantityIssued,
					unitCost: l.unitCost,
					amount: l.amount,
				})),
			})
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(rspiNo: string, status: RspiStatus) {
		try {
			await updateMutation.mutateAsync({ id: rspiNo, status })
		} catch {
			// silently fail
		}
	}

	async function deleteRecord(rspiNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: rspiNo })
		} catch {
			// silently fail
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create RSPI"
			onCreate={openCreateModal}
			storyTitle="Report of Semi-Expendable Property Issued"
			story="As a Supply Officer, I want to report all semi-expendable property issuances per period for accounting and audit purposes."
			regulatoryBasis="COA GAM prescribed RSPI report for semi-expendable property issuances."
			schemaTables={[
				{
					name: "rspi_reports",
					columns: [
						"id",
						"rspiNo",
						"entityName",
						"fundCluster",
						"serialNo",
						"reportDate",
						"certifiedBy",
						"postedBy",
						"certificationDate",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rspi_lines",
					columns: [
						"id",
						"rspiId",
						"lineNo",
						"icsNo",
						"responsibilityCenterCode",
						"semiExpendablePropertyNo",
						"itemDescription",
						"unit",
						"quantityIssued",
						"unitCost",
						"amount",
					],
				},
			]}
			acceptanceChecks={[
				"RSPI captures all required header fields (entity, fund, serial, date).",
				"Line items include all required property and accounting fields.",
				"Document preview matches official RSPI form layout with signatory section.",
				"Records are persisted to database on save.",
			]}
		/>
	)

	if (query.isLoading) {
		return (
			<PsmsModulePage
				title="Report of Semi-Expendable Property Issued (RSPI)"
				description="Track and manage reports of semi-expendable property issuances."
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
				<TabsTrigger value="lines">Line Items</TabsTrigger>
			</TabsList>

			{/* ── Basic Info Tab ── */}
			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">RSPI Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.rspiNo
							: "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<StepperTabs
						value={statusFilter}
						onValueChange={value => setStatusFilter(value as RspiStatus | "All")}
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
						<label className="text-muted-foreground mb-0.5 block text-xs">Serial No.</label>
						<input
							value={basicForm.serialNo}
							onChange={e => setBasicForm(p => ({ ...p, serialNo: e.target.value }))}
							placeholder="Serial No."
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Date</label>
						<input
							type="date"
							value={basicForm.reportDate}
							onChange={e => setBasicForm(p => ({ ...p, reportDate: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Signatories</p>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Certified by (Admin Officer II / Supply Officer)
							</label>
							<input
								value={basicForm.certifiedBy}
								onChange={e => setBasicForm(p => ({ ...p, certifiedBy: e.target.value }))}
								placeholder="Name"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Posted by (Senior Bookkeeper)
							</label>
							<input
								value={basicForm.postedBy}
								onChange={e => setBasicForm(p => ({ ...p, postedBy: e.target.value }))}
								placeholder="Name"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Date</label>
						<input
							type="date"
							value={basicForm.certificationDate}
							onChange={e => setBasicForm(p => ({ ...p, certificationDate: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm md:w-1/2"
						/>
					</div>
				</div>
			</TabsContent>

			{/* ── Line Items Tab ── */}
			<TabsContent value="lines" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-1 text-left">ICS No.</th>
								<th className="border p-1 text-left">RC Code</th>
								<th className="border p-1 text-left">SEP No.</th>
								<th className="border p-1 text-left">Description</th>
								<th className="border p-1 text-center">Unit</th>
								<th className="border p-1 text-right">Qty</th>
								<th className="border p-1 text-right">Unit Cost</th>
								<th className="border p-1 text-right">Amount</th>
								<th className="border p-1 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{lines.map(line => (
								<tr key={line.id}>
									<td className="border p-1">{line.icsNo}</td>
									<td className="border p-1">{line.responsibilityCenterCode}</td>
									<td className="border p-1">{line.semiExpendablePropertyNo}</td>
									<td className="border p-1">{line.itemDescription}</td>
									<td className="border p-1 text-center">{line.unit}</td>
									<td className="border p-1 text-right">
										{Number(line.quantityIssued).toLocaleString("en-PH", {
											minimumFractionDigits: 2,
										})}
									</td>
									<td className="border p-1 text-right">
										{Number(line.unitCost).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="border p-1 text-right">
										{Number(line.amount).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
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
									<td className="text-muted-foreground border p-3 text-center" colSpan={9}>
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
							<label className="text-muted-foreground mb-0.5 block text-xs">ICS No.</label>
							<input
								value={lineDraft.icsNo}
								onChange={e => setLineDraft(p => ({ ...p, icsNo: e.target.value }))}
								placeholder="ICS No."
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Responsibility Center Code
							</label>
							<input
								value={lineDraft.responsibilityCenterCode}
								onChange={e =>
									setLineDraft(p => ({ ...p, responsibilityCenterCode: e.target.value }))
								}
								placeholder="RC Code"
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
							<label className="text-muted-foreground mb-0.5 block text-xs">Item Description</label>
							<input
								value={lineDraft.itemDescription}
								onChange={e => setLineDraft(p => ({ ...p, itemDescription: e.target.value }))}
								placeholder="Item Description"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Unit</label>
							<input
								value={lineDraft.unit}
								onChange={e => setLineDraft(p => ({ ...p, unit: e.target.value }))}
								placeholder="e.g. pc, set, unit"
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Quantity Issued</label>
							<input
								type="number"
								min={0}
								value={lineDraft.quantityIssued}
								onChange={e => updateLineDraftQtyOrCost("quantityIssued", e.target.value)}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Unit Cost</label>
							<input
								type="number"
								min={0}
								value={lineDraft.unitCost}
								onChange={e => updateLineDraftQtyOrCost("unitCost", e.target.value)}
								className="w-full rounded-md border px-3 py-1.5 text-sm"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Amount (auto)</label>
							<input
								type="number"
								min={0}
								value={lineDraft.amount}
								onChange={e => setLineDraft(p => ({ ...p, amount: e.target.value }))}
								className="dark:bg-muted/65 w-full rounded-md border bg-slate-100 px-3 py-1.5 text-sm"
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
		<RspiPreview
			entityName={basicForm.entityName}
			fundCluster={basicForm.fundCluster}
			serialNo={basicForm.serialNo}
			reportDate={basicForm.reportDate}
			certifiedBy={basicForm.certifiedBy}
			postedBy={basicForm.postedBy}
			certificationDate={basicForm.certificationDate}
			rspiNo={modalMode === "edit" && selectedRecord ? selectedRecord.rspiNo : "Auto-generated"}
			lines={[...lines, lineDraft].map(l => ({
				icsNo: l.icsNo,
				responsibilityCenterCode: l.responsibilityCenterCode,
				semiExpendablePropertyNo: l.semiExpendablePropertyNo,
				itemDescription: l.itemDescription,
				unit: l.unit,
				quantityIssued: l.quantityIssued,
				unitCost: l.unitCost,
				amount: l.amount,
			}))}
		/>
	)

	const previewForView = selectedRecord ? (
		<RspiPreview
			entityName={selectedRecord.entityName ?? ""}
			fundCluster={selectedRecord.fundCluster ?? ""}
			serialNo={selectedRecord.serialNo ?? ""}
			reportDate={selectedRecord.reportDate ?? ""}
			certifiedBy={selectedRecord.certifiedBy ?? ""}
			postedBy={selectedRecord.postedBy ?? ""}
			certificationDate={selectedRecord.certificationDate ?? ""}
			rspiNo={selectedRecord.rspiNo}
			lines={selectedRecord.lines.map(l => ({
				icsNo: l.icsNo ?? "",
				responsibilityCenterCode: l.responsibilityCenterCode ?? "",
				semiExpendablePropertyNo: l.semiExpendablePropertyNo ?? "",
				itemDescription: l.itemDescription ?? "",
				unit: l.unit ?? "",
				quantityIssued: l.quantityIssued ?? "0",
				unitCost: l.unitCost ?? "0",
				amount: l.amount ?? "0",
			}))}
		/>
	) : null

	return (
		<PsmsModulePage
			title="Report of Semi-Expendable Property Issued (RSPI)"
			description="Track and manage reports of semi-expendable property issuances."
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
							placeholder="Search RSPI No., entity, fund"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RSPI No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund</th>
									<th className="px-3 py-2 text-left">Serial No.</th>
									<th className="px-3 py-2 text-right">Lines</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.rspiNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.entityName}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">{record.serialNo}</td>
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
													void deleteRecord(target.rspiNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.rspiNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.rspiNo, "Approved")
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
											No RSPI records found.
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
						? "Add RSPI Record"
						: modalMode === "edit"
							? "Edit RSPI Record"
							: "View RSPI Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Left is form input, right is live document preview."
				}
				createLabel={
					modalMode === "create" ? "Create RSPI" : modalMode === "edit" ? "Update RSPI" : "Close"
				}
				onReset={modalMode !== "view" ? resetCreateForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.rspiNo, "Approved")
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
