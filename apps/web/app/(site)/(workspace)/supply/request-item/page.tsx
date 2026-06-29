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
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { UserStoryModal } from "@/features/gam/components/user-story-modal"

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
	if (status === "Issued") return "bg-emerald-100 text-emerald-700"
	if (status === "Approved") return "bg-amber-100 text-amber-700"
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

	const [search, setSearch] = useState("")
	const [filter, setFilter] = useState<RequestStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [issueDraftById, setIssueDraftById] = useState<Record<string, string>>({})
	const [approvalPreviewRow, setApprovalPreviewRow] = useState<RequestItemRow | null>(null)
	const [error, setError] = useState<string | null>(null)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchedFilter = filter === "All" || row.status === filter
			const text =
				`${row.id} ${row.department} ${row.requestedBy} ${row.itemDescription}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedFilter && matchedSearch
		})
	}, [rows, search, filter])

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

	function approveRequisition(id: string) {
		setRows(prev =>
			prev.map(row =>
				row.id === id
					? {
							...row,
							status: "Approved",
							approvedAt: new Date().toISOString(),
						}
					: row
			)
		)
	}

	function issueRequisition(id: string) {
		setError(null)
		const target = rows.find(row => row.id === id)
		if (!target) {
			setError("Requisition not found.")
			return
		}

		const requestedQty = target.requestedQty ?? target.quantity
		const rawQty = issueDraftById[id] ?? String(requestedQty)
		const issuedQty = Number(rawQty)

		if (!Number.isFinite(issuedQty) || issuedQty <= 0) {
			setError("Issued quantity must be greater than zero.")
			return
		}

		if (issuedQty > requestedQty) {
			setError("Issued quantity cannot exceed requested quantity.")
			return
		}

		setRows(prev =>
			prev.map(row =>
				row.id === id
					? {
							...row,
							status: "Issued",
							issuedQty,
							issuedAt: new Date().toISOString(),
						}
					: row
			)
		)

		setIssueDraftById(prev => {
			const next = { ...prev }
			delete next[id]
			return next
		})
	}

	function confirmApprove() {
		if (!approvalPreviewRow) return
		approveRequisition(approvalPreviewRow.id)
		setApprovalPreviewRow(null)
	}

	return (
		<PsmsModulePage
			title="Issue Slip"
			description="Supply-side issuance of end-user requisitions."
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2 md:gap-2.5">
					<UserStoryModal
						title="Issue Slip User Stories"
						story="As a Supply Officer, I want to see all end-user requisitions and issue submitted requests so stock release is controlled and traceable."
						regulatoryBasis="GAM Volume II prescribed Requisition and Issue Slip (RIS) issuance workflow."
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
							"Supply page shows all requisitions created by End User.",
							"Submitted requisitions are approved first before issuing.",
							"Supply enters issued quantity and system validates it against requested quantity.",
							"Status changes are reflected back on End User requisition page.",
						]}
					/>
				</div>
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
							placeholder="Search requisitions"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

					<div
						key={`${filter}-${search}-${currentPage}`}
						className="animate-in fade-in-0 slide-in-from-bottom-1 mt-4 overflow-x-auto duration-200"
					>
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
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
											<div className="flex gap-2">
												{row.status === "Submitted" && (
													<Button
														size="sm"
														className="h-7 px-2 text-xs"
														onClick={() => {
															setError(null)
															setApprovalPreviewRow(row)
														}}
													>
														Approve
													</Button>
												)}
												{row.status === "Approved" && (
													<>
														<input
															type="number"
															min={1}
															max={row.requestedQty ?? row.quantity}
															value={
																issueDraftById[row.id] ?? String(row.requestedQty ?? row.quantity)
															}
															onChange={event =>
																setIssueDraftById(prev => ({
																	...prev,
																	[row.id]: event.target.value,
																}))
															}
															className="h-7 w-20 rounded border px-2 text-xs"
														/>
														<Button
															size="sm"
															className="h-7 px-2 text-xs"
															onClick={() => issueRequisition(row.id)}
														>
															Issue Slip
														</Button>
													</>
												)}
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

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

			<Dialog
				open={!!approvalPreviewRow}
				onOpenChange={open => !open && setApprovalPreviewRow(null)}
			>
				<DialogContent className="w-[min(900px,calc(100vw-2rem))] !max-w-none p-0 sm:!max-w-none">
					<DialogHeader className="border-b px-6 pt-6 pb-4">
						<DialogTitle>Approve Requisition</DialogTitle>
						<DialogDescription>
							Review the requisition document preview before approval.
						</DialogDescription>
					</DialogHeader>
					<div className="px-6 py-4">
						{approvalPreviewRow ? (
							<div className="bg-background rounded-md border p-6">
								<h4 className="text-center text-2xl font-semibold tracking-wide">
									REQUISITION AND ISSUE SLIP
								</h4>
								<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
									<p>
										<span className="font-semibold">RIS No:</span> {approvalPreviewRow.id}
									</p>
									<p>
										<span className="font-semibold">Required Date:</span>{" "}
										{approvalPreviewRow.requiredDate}
									</p>
									<p>
										<span className="font-semibold">Department:</span>{" "}
										{approvalPreviewRow.department}
									</p>
									<p>
										<span className="font-semibold">Requested By:</span>{" "}
										{approvalPreviewRow.requestedBy}
									</p>
									<p className="md:col-span-2">
										<span className="font-semibold">Item:</span>{" "}
										{approvalPreviewRow.itemDescription}
									</p>
									<p>
										<span className="font-semibold">Quantity:</span>{" "}
										{approvalPreviewRow.requestedQty ?? approvalPreviewRow.quantity}
									</p>
									<p>
										<span className="font-semibold">Created:</span>{" "}
										{formatDateTime(approvalPreviewRow.createdAt)}
									</p>
								</div>
							</div>
						) : null}
					</div>
					<div className="flex justify-end gap-2 border-t px-6 py-4">
						<Button type="button" variant="outline" onClick={() => setApprovalPreviewRow(null)}>
							Close
						</Button>
						<Button type="button" onClick={confirmApprove}>
							Confirm Approve
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
