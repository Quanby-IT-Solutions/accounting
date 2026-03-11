"use client"

import { useEffect, useMemo, useState } from "react"
import { CheckmarkCircle02Icon, File01Icon, ShippingCenterIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type ParStatus = "Draft" | "Submitted" | "Approved" | "Transferred" | "Renewed"

type ParRecord = {
	id: string
	propertyNo: string
	description: string
	accountableOfficer: string
	issuingOffice: string
	quantity: number
	availableQty: number
	issuedDate: string
	sourceDoc: string
	linkedPar?: string
	status: ParStatus
	updatedAt: string
	updatedBy: string
	note?: string
}

const INITIAL_PAR: ParRecord[] = [
	{
		id: "PAR-2026-0014",
		propertyNo: "PPE-OE-2024-001",
		description: "Air Conditioner - Split Type",
		accountableOfficer: "Ricardo B. Santos",
		issuingOffice: "General Services",
		quantity: 1,
		availableQty: 1,
		issuedDate: "2026-01-15",
		sourceDoc: "IAR-2026-0007",
		status: "Approved",
		updatedAt: "2026-01-15T09:30:00",
		updatedBy: "property.custodian",
	},
	{
		id: "PAR-2026-0019",
		propertyNo: "PPE-IT-2024-017",
		description: "Laptop Computer",
		accountableOfficer: "Jennifer A. Fernandez",
		issuingOffice: "IT Division",
		quantity: 1,
		availableQty: 2,
		issuedDate: "2026-02-03",
		sourceDoc: "IAR-2026-0012",
		status: "Submitted",
		updatedAt: "2026-02-03T14:12:00",
		updatedBy: "property.custodian",
	},
]

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function buildParId(index: number) {
	return `PAR-2026-${String(index).padStart(4, "0")}`
}

function statusClassName(status: ParStatus) {
	if (status === "Approved") return "bg-emerald-100 text-emerald-700"
	if (status === "Submitted") return "bg-blue-100 text-blue-700"
	if (status === "Transferred") return "bg-violet-100 text-violet-700"
	if (status === "Renewed") return "bg-amber-100 text-amber-700"
	return "bg-slate-100 text-slate-700"
}

export default function Page() {
	const { value: records, setValue: setRecords } = useGamCollectionState<ParRecord[]>({
		moduleKey: "reports-par",
		collectionKey: "records",
		initialValue: INITIAL_PAR,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<ParStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [transferTo, setTransferTo] = useState("")
	const [transferReason, setTransferReason] = useState("")
	const [form, setForm] = useState({
		propertyNo: "",
		description: "",
		accountableOfficer: "",
		issuingOffice: "",
		quantity: "1",
		availableQty: "1",
		issuedDate: "",
		sourceDoc: "",
	})

	const filtered = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.id} ${record.propertyNo} ${record.description} ${record.accountableOfficer}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const totals = useMemo(() => {
		return {
			total: records.length,
			submitted: records.filter(record => record.status === "Submitted").length,
			approved: records.filter(record => record.status === "Approved").length,
			transferred: records.filter(record => record.status === "Transferred").length,
		}
	}, [records])
	const pageSize = 8
	const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
	const paginated = useMemo(() => {
		const start = (page - 1) * pageSize
		return filtered.slice(start, start + pageSize)
	}, [filtered, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function resetForm() {
		setForm({
			propertyNo: "",
			description: "",
			accountableOfficer: "",
			issuingOffice: "",
			quantity: "1",
			availableQty: "1",
			issuedDate: "",
			sourceDoc: "",
		})
	}

	function createDraft() {
		setError(null)
		if (
			form.propertyNo.trim().length === 0 ||
			form.description.trim().length === 0 ||
			form.accountableOfficer.trim().length === 0 ||
			form.issuingOffice.trim().length === 0 ||
			form.issuedDate.trim().length === 0 ||
			form.sourceDoc.trim().length === 0
		) {
			setError("Complete all required PAR fields.")
			return false
		}

		const quantity = Number(form.quantity)
		const availableQty = Number(form.availableQty)
		if (!Number.isFinite(quantity) || !Number.isFinite(availableQty) || quantity <= 0 || availableQty <= 0) {
			setError("Quantity and available quantity must be greater than zero.")
			return false
		}

		if (quantity > availableQty) {
			setError("Issued quantity cannot exceed available quantity.")
			return false
		}

		const nextId = buildParId(records.length + 1)
		setRecords(prev => [
			{
				id: nextId,
				propertyNo: form.propertyNo.trim(),
				description: form.description.trim(),
				accountableOfficer: form.accountableOfficer.trim(),
				issuingOffice: form.issuingOffice.trim(),
				quantity,
				availableQty,
				issuedDate: form.issuedDate,
				sourceDoc: form.sourceDoc.trim(),
				status: "Draft",
				updatedAt: new Date().toISOString(),
				updatedBy: "property.custodian",
			},
			...prev,
		])

		resetForm()
		return true
	}

	function updateStatus(id: string, nextStatus: ParStatus) {
		setError(null)
		setRecords(prev =>
			prev.map(record => {
				if (record.id !== id) return record
				return {
					...record,
					status: nextStatus,
					updatedAt: new Date().toISOString(),
					updatedBy: "property.approver",
				}
			}),
		)
	}

	function transferRecord(id: string) {
		setError(null)
		if (transferTo.trim().length === 0 || transferReason.trim().length < 5) {
			setError("Transfer requires destination accountable officer and reason.")
			return
		}

		setRecords(prev =>
			prev.map(record => {
				if (record.id !== id) return record
				if (record.status !== "Approved") return record
				return {
					...record,
					accountableOfficer: transferTo.trim(),
					status: "Transferred",
					note: transferReason.trim(),
					updatedAt: new Date().toISOString(),
					updatedBy: "property.custodian",
				}
			}),
		)
	}

	function renewRecord(id: string) {
		setError(null)
		const source = records.find(record => record.id === id)
		if (!source) return

		const nextId = buildParId(records.length + 1)
		setRecords(prev => [
			{
				...source,
				id: nextId,
				linkedPar: source.id,
				status: "Renewed",
				note: "Renewed due to custodianship update",
				updatedAt: new Date().toISOString(),
				updatedBy: "property.custodian",
			},
			...prev,
		])
	}

	return (
		<PsmsModulePage
			title="PAR"
			description="Property Acknowledgement Receipt workflow with quantity validation, transfer handling, and accountability trace linkage."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create PAR"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="PAR User Stories"
					story="As a Property Custodian, I want to issue PAR records so that PPE accountability transfer is formally documented and traceable."
					regulatoryBasis="GAM Volume II prescribed Property Acknowledgement Receipt (PAR)."
					acceptanceChecks={[
						"Search and status filter are shown before the PAR table.",
						"Table includes accountability and source-trace fields.",
						"Create action is handled via modal form with preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
						<ModuleMetricCard
							label="Total PAR"
							value={totals.total}
							icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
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
						<ModuleMetricCard
							label="Transferred"
							value={totals.transferred}
							icon={<HugeiconsIcon icon={ShippingCenterIcon} className="size-5" />}
						/>
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search PAR, property, officer"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
						<select
							value={statusFilter}
							onChange={event => setStatusFilter(event.target.value as ParStatus | "All")}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All statuses</option>
							<option value="Draft">Draft</option>
							<option value="Submitted">Submitted</option>
							<option value="Approved">Approved</option>
							<option value="Transferred">Transferred</option>
							<option value="Renewed">Renewed</option>
						</select>
						<input
							value={transferTo}
							onChange={event => setTransferTo(event.target.value)}
							placeholder="Transfer to officer"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={transferReason}
							onChange={event => setTransferReason(event.target.value)}
							placeholder="Transfer reason"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
					</div>

					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">PAR No.</th>
									<th className="px-3 py-2 text-left">Property</th>
									<th className="px-3 py-2 text-left">Officer/Office</th>
									<th className="px-3 py-2 text-right">Qty</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Trace</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginated.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">{record.id}</td>
										<td className="px-3 py-2">
											<p>{record.description}</p>
											<p className="text-xs text-muted-foreground">{record.propertyNo}</p>
										</td>
										<td className="px-3 py-2">
											<p>{record.accountableOfficer}</p>
											<p className="text-xs text-muted-foreground">{record.issuingOffice}</p>
										</td>
										<td className="px-3 py-2 text-right">
											<p>{record.quantity}</p>
											<p className="text-xs text-muted-foreground">Available: {record.availableQty}</p>
										</td>
										<td className="px-3 py-2">
											<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(record.status)}`}>
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>Source: {record.sourceDoc}</p>
											{record.linkedPar && <p>Linked PAR: {record.linkedPar}</p>}
											<p>{formatDateTime(record.updatedAt)}</p>
											<p>{record.updatedBy}</p>
											{record.note && <p>Note: {record.note}</p>}
										</td>
										<td className="px-3 py-2">
											<div className="flex flex-wrap gap-1">
												{record.status === "Draft" && (
													<button
														onClick={() => updateStatus(record.id, "Submitted")}
														className="rounded border px-2 py-1 text-xs"
													>
														Submit
													</button>
												)}
												{record.status === "Submitted" && (
													<button
														onClick={() => updateStatus(record.id, "Approved")}
														className="rounded border px-2 py-1 text-xs"
													>
														Approve
													</button>
												)}
												{record.status === "Approved" && (
													<button onClick={() => transferRecord(record.id)} className="rounded border px-2 py-1 text-xs">
														Transfer
													</button>
												)}
												{(record.status === "Approved" || record.status === "Transferred") && (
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

			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create PAR Draft"
				description="Left side is PAR form, right side is document preview."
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
							value={form.propertyNo}
							onChange={event => setForm(prev => ({ ...prev, propertyNo: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Property number"
						/>
						<input
							value={form.description}
							onChange={event => setForm(prev => ({ ...prev, description: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Description"
						/>
						<input
							value={form.accountableOfficer}
							onChange={event => setForm(prev => ({ ...prev, accountableOfficer: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Accountable officer"
						/>
						<input
							value={form.issuingOffice}
							onChange={event => setForm(prev => ({ ...prev, issuingOffice: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Issuing office"
						/>
						<input
							type="number"
							min={1}
							value={form.quantity}
							onChange={event => setForm(prev => ({ ...prev, quantity: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Issued qty"
						/>
						<input
							type="number"
							min={1}
							value={form.availableQty}
							onChange={event => setForm(prev => ({ ...prev, availableQty: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Available qty"
						/>
						<input
							type="date"
							value={form.issuedDate}
							onChange={event => setForm(prev => ({ ...prev, issuedDate: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={form.sourceDoc}
							onChange={event => setForm(prev => ({ ...prev, sourceDoc: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Source doc (IAR/PO)"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">PROPERTY ACKNOWLEDGEMENT RECEIPT</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">PAR No:</span> {buildParId(records.length + 1)}
							</p>
							<p>
								<span className="font-semibold">Issued Date:</span> {form.issuedDate || "-"}
							</p>
							<p>
								<span className="font-semibold">Property No:</span> {form.propertyNo || "-"}
							</p>
							<p>
								<span className="font-semibold">Description:</span> {form.description || "-"}
							</p>
							<p>
								<span className="font-semibold">Officer:</span> {form.accountableOfficer || "-"}
							</p>
							<p>
								<span className="font-semibold">Office:</span> {form.issuingOffice || "-"}
							</p>
							<p>
								<span className="font-semibold">Qty Issued:</span> {form.quantity || "0"}
							</p>
							<p>
								<span className="font-semibold">Source Doc:</span> {form.sourceDoc || "-"}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
