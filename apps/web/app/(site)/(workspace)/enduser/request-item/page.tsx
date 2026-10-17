"use client"

import { useMemo, useState } from "react"
import {
	Cancel01Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type RequestStatus = "Draft" | "Submitted" | "Approved" | "Issued" | "Cancelled"

type RequestItemRow = {
	id: string
	department: string
	requestedBy: string
	itemDescription: string
	quantity: number
	requestedQty?: number
	issuedQty?: number
	requiredDate: string
	status: RequestStatus
	createdAt: string
	approvedAt?: string
	issuedAt?: string
}

const INITIAL_ROWS: RequestItemRow[] = []

function statusClassName(status: RequestStatus) {
	if (status === "Issued")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Approved")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (status === "Submitted")
		return "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
	if (status === "Cancelled")
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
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
			const text =
				`${row.id} ${row.department} ${row.requestedBy} ${row.itemDescription}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedFilter && matchedSearch
		})
	}, [rows, search, filter])
	const [pageSize, setPageSize] = useState(10)
	const summary = useMemo(() => {
		return {
			total: rows.length,
			draft: rows.filter(row => row.status === "Draft").length,
			submitted: rows.filter(row => row.status === "Submitted").length,
			approved: rows.filter(row => row.status === "Approved").length,
			issued: rows.filter(row => row.status === "Issued").length,
			cancelled: rows.filter(row => row.status === "Cancelled").length,
		}
	}, [rows])
	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const currentPage = Math.min(page, totalPages)
	const paginatedRows = useMemo(() => {
		const start = (currentPage - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, currentPage, pageSize])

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
				requestedQty: quantity,
				issuedQty: 0,
				requiredDate: form.requiredDate,
				status: "Submitted",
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
			title="Requisition"
			description="Create and monitor requisitions for supply issuance."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Requisition"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Requisition User Stories"
					story="As an End User, I want to create and track requisitions so Supply can issue requested items with full audit trail."
					regulatoryBasis="GAM Volume II prescribed Requisition and Issue Slip (RIS) controls."
					schemaReference="gam_page_collections (moduleKey=enduser-request-item, collectionKey=rows)"
					schemaColumns={[
						"id",
						"department",
						"requestedBy",
						"itemDescription",
						"quantity",
						"requestedQty",
						"issuedQty",
						"requiredDate",
						"status",
						"createdAt",
						"approvedAt",
						"issuedAt",
					]}
					acceptanceChecks={[
						"Search and status filter are available above the table.",
						"New requests are submitted to the shared queue for supply processing.",
						"Supply-approved requests are reflected here with status Approved.",
						"Supply-issued requests are reflected here with issued quantity.",
						"Create action uses modal form with document preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-6">
					<ModuleMetricCard
						label="Total"
						value={summary.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
						onClick={() => {
							setFilter("All")
							setPage(1)
						}}
						tooltipText="Click to filter All statuses"
						active={filter === "All"}
					/>
					<ModuleMetricCard
						label="Draft"
						value={summary.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						onClick={() => {
							setFilter("Draft")
							setPage(1)
						}}
						tooltipText="Click to filter Draft"
						active={filter === "Draft"}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={summary.submitted}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
						onClick={() => {
							setFilter("Submitted")
							setPage(1)
						}}
						tooltipText="Click to filter Submitted"
						active={filter === "Submitted"}
					/>
					<ModuleMetricCard
						label="Issued"
						value={summary.issued}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						onClick={() => {
							setFilter("Issued")
							setPage(1)
						}}
						tooltipText="Click to filter Issued"
						active={filter === "Issued"}
					/>
					<ModuleMetricCard
						label="Approved"
						value={summary.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						onClick={() => {
							setFilter("Approved")
							setPage(1)
						}}
						tooltipText="Click to filter Approved"
						active={filter === "Approved"}
					/>
					<ModuleMetricCard
						label="Cancelled"
						value={summary.cancelled}
						icon={<HugeiconsIcon icon={Cancel01Icon} className="size-5" />}
						onClick={() => {
							setFilter("Cancelled")
							setPage(1)
						}}
						tooltipText="Click to filter Cancelled"
						active={filter === "Cancelled"}
					/>
				</div>
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={filter}
							onValueChange={value => setFilter(value as RequestStatus | "All")}
							items={[
								{ value: "All", label: "All", count: summary.total },
								{ value: "Draft", label: "Draft", count: summary.draft },
								{ value: "Submitted", label: "Submitted", count: summary.submitted },
								{ value: "Approved", label: "Approved", count: summary.approved },
								{ value: "Issued", label: "Issued", count: summary.issued },
								{ value: "Cancelled", label: "Cancelled", count: summary.cancelled },
							]}
						/>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search requests"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<RecordTableViewport
						key={`${filter}-${search}-${page}`}
						className="animate-in fade-in-0 slide-in-from-bottom-1 mt-4 duration-200"
					>
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Requisition No.</th>
									<th className="px-3 py-2 text-left">Department</th>
									<th className="px-3 py-2 text-left">Requested By</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-right">Requested Qty</th>
									<th className="px-3 py-2 text-right">Issued Qty</th>
									<th className="px-3 py-2 text-left">Required Date</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Created</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.map(row => (
									<tr key={row.id} className="border-b">
										<td className="px-3 py-2 font-medium">{row.id}</td>
										<td className="px-3 py-2">{row.department}</td>
										<td className="px-3 py-2">{row.requestedBy}</td>
										<td className="px-3 py-2">{row.itemDescription}</td>
										<td className="px-3 py-2 text-right">{row.requestedQty ?? row.quantity}</td>
										<td className="px-3 py-2 text-right">{row.issuedQty ?? 0}</td>
										<td className="px-3 py-2">{row.requiredDate}</td>
										<td className="px-3 py-2">
											<span
												className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(row.status)}`}
											>
												{row.status}
											</span>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											{formatDateTime(row.createdAt)}
										</td>
										<td className="px-3 py-2">
											<span className="text-muted-foreground text-xs">Locked</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</RecordTableViewport>
					<ModulePagination
						page={currentPage}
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
				title="Create Requisition"
				description="Left side is requisition form, right side is document preview."
				createLabel="Submit Requisition"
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
							onChange={event =>
								setForm(prev => ({ ...prev, itemDescription: event.target.value }))
							}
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
					<div className="bg-background rounded-md border p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">
							REQUISITION AND ISSUE SLIP
						</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">RIS No:</span> RIS-2026-
								{String(rows.length + 1).padStart(4, "0")}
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
