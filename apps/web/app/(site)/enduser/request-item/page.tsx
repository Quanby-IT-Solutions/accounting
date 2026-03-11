"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type RequestStatus = "Draft" | "Submitted" | "Issued" | "Cancelled"

type RequestItemRow = {
	id: string
	department: string
	requestedBy: string
	itemDescription: string
	quantity: number
	requiredDate: string
	status: RequestStatus
	createdAt: string
}

const INITIAL_ROWS: RequestItemRow[] = [
	{
		id: "RIS-2026-0005",
		department: "Finance",
		requestedBy: "Test User",
		itemDescription: "Bond Paper A4",
		quantity: 20,
		requiredDate: "2026-03-25",
		status: "Submitted",
		createdAt: "2026-03-10T09:30:00",
	},
	{
		id: "RIS-2026-0004",
		department: "IT",
		requestedBy: "Juan Dela Cruz",
		itemDescription: "Printer Ink",
		quantity: 4,
		requiredDate: "2026-03-18",
		status: "Issued",
		createdAt: "2026-03-09T14:22:00",
	},
]

function statusClassName(status: RequestStatus) {
	if (status === "Issued") return "bg-emerald-100 text-emerald-700"
	if (status === "Submitted") return "bg-blue-100 text-blue-700"
	if (status === "Cancelled") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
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
	const { value: rows, setValue: setRows } = useGamCollectionState<RequestItemRow[]>({
		moduleKey: "enduser-request-item",
		collectionKey: "rows",
		initialValue: INITIAL_ROWS,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [filter, setFilter] = useState<RequestStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [form, setForm] = useState({
		department: "",
		requestedBy: "",
		itemDescription: "",
		quantity: "1",
		requiredDate: "",
		purpose: "",
	})

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchedFilter = filter === "All" || row.status === filter
			const text = `${row.id} ${row.department} ${row.requestedBy} ${row.itemDescription}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedFilter && matchedSearch
		})
	}, [rows, search, filter])
	const pageSize = 8
	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function createRequest() {
		setError(null)
		if (
			form.department.trim().length === 0 ||
			form.requestedBy.trim().length === 0 ||
			form.itemDescription.trim().length === 0 ||
			form.requiredDate.trim().length === 0 ||
			form.purpose.trim().length < 5
		) {
			setError("Complete all required fields. Purpose must be at least 5 characters.")
			return false
		}

		const quantity = Number(form.quantity)
		if (!Number.isFinite(quantity) || quantity <= 0) {
			setError("Quantity must be greater than zero.")
			return false
		}

		setRows(prev => [
			{
				id: `RIS-2026-${String(prev.length + 1).padStart(4, "0")}`,
				department: form.department.trim(),
				requestedBy: form.requestedBy.trim(),
				itemDescription: form.itemDescription.trim(),
				quantity,
				requiredDate: form.requiredDate,
				status: "Draft",
				createdAt: new Date().toISOString(),
			},
			...prev,
		])

		setForm({
			department: "",
			requestedBy: "",
			itemDescription: "",
			quantity: "1",
			requiredDate: "",
			purpose: "",
		})

		return true
	}

	return (
		<PsmsModulePage
			title="Request Item"
			description="Create and monitor RIS request items."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Request Item"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Request Item User Stories"
					story="As an End User, I want to create and track request items so that supply issuance can be processed through RIS with full audit trail."
					regulatoryBasis="GAM Volume II prescribed Requisition and Issue Slip (RIS) controls."
					acceptanceChecks={[
						"Search and status filter are available above the table.",
						"Request records are listed in tabular format with lifecycle status.",
						"Create action uses modal form with document preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search requests"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
						<select
							value={filter}
							onChange={event => setFilter(event.target.value as RequestStatus | "All")}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All statuses</option>
							<option value="Draft">Draft</option>
							<option value="Submitted">Submitted</option>
							<option value="Issued">Issued</option>
							<option value="Cancelled">Cancelled</option>
						</select>
					</div>
					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RIS No.</th>
									<th className="px-3 py-2 text-left">Department</th>
									<th className="px-3 py-2 text-left">Requested By</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-right">Qty</th>
									<th className="px-3 py-2 text-left">Required Date</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Created</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.map(row => (
									<tr key={row.id} className="border-b">
										<td className="px-3 py-2 font-medium">{row.id}</td>
										<td className="px-3 py-2">{row.department}</td>
										<td className="px-3 py-2">{row.requestedBy}</td>
										<td className="px-3 py-2">{row.itemDescription}</td>
										<td className="px-3 py-2 text-right">{row.quantity}</td>
										<td className="px-3 py-2">{row.requiredDate}</td>
										<td className="px-3 py-2">
											<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(row.status)}`}>
												{row.status}
											</span>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">{formatDateTime(row.createdAt)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} />
				</div>

			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Request Item"
				description="Left side is request form, right side is RIS document preview."
				createLabel="Create Request"
				error={error}
				onCreate={() => {
					if (createRequest()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={form.department}
							onChange={event => setForm(prev => ({ ...prev, department: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Department"
						/>
						<input
							value={form.requestedBy}
							onChange={event => setForm(prev => ({ ...prev, requestedBy: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Requested by"
						/>
						<input
							value={form.itemDescription}
							onChange={event => setForm(prev => ({ ...prev, itemDescription: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Item description"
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
							type="date"
							value={form.requiredDate}
							onChange={event => setForm(prev => ({ ...prev, requiredDate: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<textarea
							value={form.purpose}
							onChange={event => setForm(prev => ({ ...prev, purpose: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							rows={3}
							placeholder="Purpose"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">REQUISITION AND ISSUE SLIP</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">RIS No:</span> RIS-2026-{String(rows.length + 1).padStart(4, "0")}
							</p>
							<p>
								<span className="font-semibold">Required Date:</span> {form.requiredDate || "-"}
							</p>
							<p>
								<span className="font-semibold">Department:</span> {form.department || "-"}
							</p>
							<p>
								<span className="font-semibold">Requested By:</span> {form.requestedBy || "-"}
							</p>
							<p className="md:col-span-2">
								<span className="font-semibold">Item:</span> {form.itemDescription || "-"}
							</p>
							<p>
								<span className="font-semibold">Quantity:</span> {form.quantity || "0"}
							</p>
						</div>
						<div className="mt-3 border p-3 text-xs">
							<p className="font-semibold">Purpose</p>
							<p className="text-muted-foreground">{form.purpose || "-"}</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
