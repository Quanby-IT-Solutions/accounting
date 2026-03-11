"use client"

import { useEffect, useMemo, useState } from "react"
import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type IcsClassification = "Semi-Expendable" | "Expendable" | "PPE"
type IcsStatus = "Draft" | "Submitted" | "Approved" | "Returned" | "Cancelled"

type IcsRecord = {
	id: string
	itemCode: string
	itemName: string
	custodian: string
	office: string
	quantity: number
	unitCost: number
	custodyDate: string
	classification: IcsClassification
	sourceAcquisition: string
	registryRef: string
	status: IcsStatus
	linkedFrom?: string
	actionReason?: string
	updatedAt: string
	updatedBy: string
}

type ExportLog = {
	id: string
	format: "PDF" | "XLSX"
	edAt: string
	filters: string
}

const INITIAL_ICS_RECORDS: IcsRecord[] = [
	{
		id: "ICS-2026-0001",
		itemCode: "SE-IT-0002",
		itemName: "Barcode Scanner",
		custodian: "Ramon P. Garcia",
		office: "IT Division",
		quantity: 2,
		unitCost: 3800,
		custodyDate: "2026-01-16",
		classification: "Semi-Expendable",
		sourceAcquisition: "PO-2026-0041",
		registryRef: "RegSPI-2026-011",
		status: "Approved",
		updatedAt: "2026-01-16T10:40:00",
		updatedBy: "supply.officer",
	},
	{
		id: "ICS-2026-0002",
		itemCode: "SE-FN-0003",
		itemName: "Office Chair",
		custodian: "Jennifer A. Fernandez",
		office: "HR Division",
		quantity: 1,
		unitCost: 5400,
		custodyDate: "2026-02-03",
		classification: "Semi-Expendable",
		sourceAcquisition: "PO-2026-0069",
		registryRef: "RegSPI-2026-024",
		status: "Submitted",
		updatedAt: "2026-02-03T09:18:00",
		updatedBy: "supply.officer",
	},
	{
		id: "ICS-2026-0003",
		itemCode: "SE-OFF-0012",
		itemName: "External SSD",
		custodian: "Eric M. Cabrera",
		office: "Marketing",
		quantity: 1,
		unitCost: 3200,
		custodyDate: "2026-02-07",
		classification: "Semi-Expendable",
		sourceAcquisition: "PO-2026-0075",
		registryRef: "RegSPI-2026-031",
		status: "Draft",
		updatedAt: "2026-02-07T15:02:00",
		updatedBy: "supply.officer",
	},
]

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

function buildIcsId(index: number) {
	return `ICS-2026-${String(index).padStart(4, "0")}`
}

function statusClassName(status: IcsStatus) {
	if (status === "Approved") return "bg-emerald-100 text-emerald-700"
	if (status === "Submitted") return "bg-blue-100 text-blue-700"
	if (status === "Returned") return "bg-amber-100 text-amber-700"
	if (status === "Cancelled") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

export default function Page() {
	const { value: records, setValue: setRecords } = useGamCollectionState<IcsRecord[]>({
		moduleKey: "reports-ics",
		collectionKey: "records",
		initialValue: INITIAL_ICS_RECORDS,
	})
	const { value: exportLogs, setValue: setExportLogs } = useGamCollectionState<ExportLog[]>({
		moduleKey: "reports-ics",
		collectionKey: "export-logs",
		initialValue: [],
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<IcsStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [actionReason, setActionReason] = useState("")
	const [form, setForm] = useState({
		itemCode: "",
		itemName: "",
		custodian: "",
		office: "",
		quantity: "1",
		unitCost: "0",
		custodyDate: "",
		classification: "Semi-Expendable" as IcsClassification,
		sourceAcquisition: "",
		registryRef: "",
	})

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.id} ${record.itemCode} ${record.itemName} ${record.custodian} ${record.office}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const totals = useMemo(() => {
		return {
			total: records.length,
			draft: records.filter(record => record.status === "Draft").length,
			submitted: records.filter(record => record.status === "Submitted").length,
			approved: records.filter(record => record.status === "Approved").length,
		}
	}, [records])
	const pageSize = 8
	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function resetForm() {
		setForm({
			itemCode: "",
			itemName: "",
			custodian: "",
			office: "",
			quantity: "1",
			unitCost: "0",
			custodyDate: "",
			classification: "Semi-Expendable",
			sourceAcquisition: "",
			registryRef: "",
		})
	}

	function createDraft() {
		setError(null)

		if (
			form.itemCode.trim().length === 0 ||
			form.itemName.trim().length === 0 ||
			form.custodian.trim().length === 0 ||
			form.office.trim().length === 0 ||
			form.custodyDate.trim().length === 0 ||
			form.sourceAcquisition.trim().length === 0 ||
			form.registryRef.trim().length === 0
		) {
			setError("Complete all required ICS fields before creating a draft.")
			return false
		}

		if (form.classification !== "Semi-Expendable") {
			setError("ICS creation is only valid for Semi-Expendable items based on current policy.")
			return false
		}

		const quantity = Number(form.quantity)
		const unitCost = Number(form.unitCost)

		if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) {
			setError("Quantity and unit cost must be greater than zero.")
			return false
		}

		const now = new Date().toISOString()
		const nextId = buildIcsId(records.length + 1)

		setRecords(prev => [
			{
				id: nextId,
				itemCode: form.itemCode.trim(),
				itemName: form.itemName.trim(),
				custodian: form.custodian.trim(),
				office: form.office.trim(),
				quantity,
				unitCost,
				custodyDate: form.custodyDate,
				classification: form.classification,
				sourceAcquisition: form.sourceAcquisition.trim(),
				registryRef: form.registryRef.trim(),
				status: "Draft",
				updatedAt: now,
				updatedBy: "supply.officer",
			},
			...prev,
		])
		resetForm()

		return true
	}

	function updateStatus(id: string, nextStatus: IcsStatus) {
		setError(null)

		if ((nextStatus === "Returned" || nextStatus === "Cancelled") && actionReason.trim().length < 5) {
			setError("Provide an action reason (at least 5 characters) for returned or cancelled records.")
			return
		}

		setRecords(prev =>
			prev.map(record => {
				if (record.id !== id) return record
				return {
					...record,
					status: nextStatus,
					actionReason: actionReason.trim() || undefined,
					updatedAt: new Date().toISOString(),
					updatedBy: "supply.approver",
				}
			}),
		)
	}

	function renewRecord(id: string) {
		setError(null)

		const source = records.find(record => record.id === id)
		if (!source) return

		const nextId = buildIcsId(records.length + 1)
		setRecords(prev => [
			{
				...source,
				id: nextId,
				status: "Draft",
				linkedFrom: source.id,
				actionReason: "Renewed from prior approved/cancelled record",
				updatedAt: new Date().toISOString(),
				updatedBy: "supply.officer",
			},
			...prev,
		])
	}

	function logExport(format: "PDF" | "XLSX") {
		setExportLogs(prev => [
			{
				id: `EXP-${prev.length + 1}`,
				format,
				edAt: new Date().toISOString(),
				filters: `status=${statusFilter};search=${search || "none"}`,
			},
			...prev,
		])
	}

	return (
		<PsmsModulePage
			title="ICS"
			description="Inventory Custodian Slip workbench with GAM-required controls: required fields, lifecycle states, traceability, and export audit log."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create ICS"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="ICS User Stories"
					story="As a Property/Supply Custodian, I want to issue and track ICS records so that semi-expendable accountability is formally controlled."
					regulatoryBasis="GAM Volume II ICS form and COA Circular No. 2022-004 controls."
					acceptanceChecks={[
						"Search and status filter are available above the records table.",
						"ICS table displays status and traceability columns.",
						"Create uses modal form with document preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
						<ModuleMetricCard
							label="Total ICS"
							value={totals.total}
							icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Draft"
							value={totals.draft}
							icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Submitted"
							value={totals.submitted}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Approved"
							value={totals.approved}
							icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						/>
					</div>
					<p className="mt-3 text-xs text-muted-foreground">
						Policy check: ICS draft creation is limited to Semi-Expendable items. Returned/Cancelled actions require reason.
					</p>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search ID, item, custodian"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
						<select
							value={statusFilter}
							onChange={event => setStatusFilter(event.target.value as IcsStatus | "All")}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All statuses</option>
							<option value="Draft">Draft</option>
							<option value="Submitted">Submitted</option>
							<option value="Approved">Approved</option>
							<option value="Returned">Returned</option>
							<option value="Cancelled">Cancelled</option>
						</select>
						<input
							value={actionReason}
							onChange={event => setActionReason(event.target.value)}
							placeholder="Reason for return/cancel"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">ICS No.</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Custodian</th>
									<th className="px-3 py-2 text-left">Source/Registry</th>
									<th className="px-3 py-2 text-right">Amount</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Updated</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">{record.id}</td>
										<td className="px-3 py-2">
											<p>{record.itemName}</p>
											<p className="text-xs text-muted-foreground">
												{record.itemCode} • {record.quantity} unit(s)
											</p>
										</td>
										<td className="px-3 py-2">
											<p>{record.custodian}</p>
											<p className="text-xs text-muted-foreground">{record.office}</p>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{record.sourceAcquisition}</p>
											<p>{record.registryRef}</p>
											{record.linkedFrom && <p>Linked from: {record.linkedFrom}</p>}
										</td>
										<td className="px-3 py-2 text-right">{formatCurrency(record.quantity * record.unitCost)}</td>
										<td className="px-3 py-2">
											<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(record.status)}`}>
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{formatDateTime(record.updatedAt)}</p>
											<p>{record.updatedBy}</p>
											{record.actionReason && <p>Reason: {record.actionReason}</p>}
										</td>
										<td className="px-3 py-2">
											<div className="flex flex-wrap gap-1">
												{(record.status === "Draft" || record.status === "Returned") && (
													<button
														onClick={() => updateStatus(record.id, "Submitted")}
														className="rounded border px-2 py-1 text-xs"
													>
														Submit
													</button>
												)}
												{record.status === "Submitted" && (
													<>
														<button
															onClick={() => updateStatus(record.id, "Approved")}
															className="rounded border px-2 py-1 text-xs"
														>
															Approve
														</button>
														<button
															onClick={() => updateStatus(record.id, "Returned")}
															className="rounded border px-2 py-1 text-xs"
														>
															Return
														</button>
													</>
												)}
												{record.status !== "Cancelled" && record.status !== "Approved" && (
													<button
														onClick={() => updateStatus(record.id, "Cancelled")}
														className="rounded border px-2 py-1 text-xs"
													>
														Cancel
													</button>
												)}
												{(record.status === "Approved" || record.status === "Cancelled") && (
													<button onClick={() => renewRecord(record.id)} className="rounded border px-2 py-1 text-xs">
														Renew
													</button>
												)}
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
						<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} />
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 className="text-sm font-semibold">Export & Audit Trail</h2>
							<p className="text-xs text-muted-foreground">All exports are logged with filters for traceability.</p>
						</div>
						<div className="flex gap-2">
							<button onClick={() => logExport("PDF")} className="rounded-md border px-3 py-2 text-sm">
								Export PDF
							</button>
							<button onClick={() => logExport("XLSX")} className="rounded-md border px-3 py-2 text-sm">
								Export XLSX
							</button>
						</div>
					</div>
					<div className="mt-3 space-y-2 text-xs">
						{exportLogs.length === 0 && <p className="text-muted-foreground">No exports yet.</p>}
						{exportLogs.map(log => (
							<div key={log.id} className="rounded-md border p-2">
								<p className="font-medium">
									{log.id} • {log.format}
								</p>
								<p className="text-muted-foreground">{formatDateTime(log.edAt)}</p>
								<p className="text-muted-foreground">Filters: {log.filters}</p>
							</div>
						))}
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create ICS Draft"
				description="Left side is ICS form, right side is document preview."
				createLabel="Create Draft"
				onReset={resetForm}
				error={error}
				onCreate={() => {
					if (createDraft()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-3 md:grid-cols-2">
						<input
							value={form.itemCode}
							onChange={event => setForm(prev => ({ ...prev, itemCode: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Item code"
						/>
						<input
							value={form.itemName}
							onChange={event => setForm(prev => ({ ...prev, itemName: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Item name"
						/>
						<input
							value={form.custodian}
							onChange={event => setForm(prev => ({ ...prev, custodian: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Accountable officer/end-user"
						/>
						<input
							value={form.office}
							onChange={event => setForm(prev => ({ ...prev, office: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Office/responsibility center"
						/>
						<input
							type="number"
							min={1}
							value={form.quantity}
							onChange={event => setForm(prev => ({ ...prev, quantity: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Quantity"
						/>
						<input
							type="number"
							min={0}
							step="0.01"
							value={form.unitCost}
							onChange={event => setForm(prev => ({ ...prev, unitCost: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Unit cost"
						/>
						<input
							type="date"
							value={form.custodyDate}
							onChange={event => setForm(prev => ({ ...prev, custodyDate: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<select
							value={form.classification}
							onChange={event =>
								setForm(prev => ({ ...prev, classification: event.target.value as IcsClassification }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="Semi-Expendable">Semi-Expendable</option>
							<option value="Expendable">Expendable</option>
							<option value="PPE">PPE</option>
						</select>
						<input
							value={form.sourceAcquisition}
							onChange={event => setForm(prev => ({ ...prev, sourceAcquisition: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Source acquisition (PO/DR)"
						/>
						<input
							value={form.registryRef}
							onChange={event => setForm(prev => ({ ...prev, registryRef: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Registry reference"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">INVENTORY CUSTODIAN SLIP</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">ICS No:</span> {buildIcsId(records.length + 1)}
							</p>
							<p>
								<span className="font-semibold">Custody Date:</span> {form.custodyDate || "-"}
							</p>
							<p>
								<span className="font-semibold">Item Code:</span> {form.itemCode || "-"}
							</p>
							<p>
								<span className="font-semibold">Item Name:</span> {form.itemName || "-"}
							</p>
							<p>
								<span className="font-semibold">Custodian:</span> {form.custodian || "-"}
							</p>
							<p>
								<span className="font-semibold">Office:</span> {form.office || "-"}
							</p>
							<p>
								<span className="font-semibold">Classification:</span> {form.classification}
							</p>
							<p>
								<span className="font-semibold">Amount:</span>{" "}
								{formatCurrency((Number(form.quantity) || 0) * (Number(form.unitCost) || 0))}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
