import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"

import type { RsmiRecord, RsmiStatus } from "../hooks/use-rsmi"
import { formatDate } from "./rsmi-utils"

type RsmiSummary = {
	total: number
	draft: number
	submitted: number
	approved: number
}

type RsmiRecordsPanelProps = {
	summary: RsmiSummary
	statusFilter: RsmiStatus | "All"
	setStatusFilter: (status: RsmiStatus | "All") => void
	search: string
	setSearch: (value: string) => void
	paginatedRecords: RsmiRecord[]
	handleView: (record: RsmiRecord) => void
	handleEdit: (record: RsmiRecord) => void
	handleDelete: (record: RsmiRecord) => void
	handleSubmit: (record: RsmiRecord | null) => void
	handleApprove: (record: RsmiRecord | null) => void
	handleExport: (record: RsmiRecord | null) => void
	handleExportXlsx: (record: RsmiRecord | null) => void
	page: number
	setPage: (page: number) => void
	pageSize: number
	filteredRecordsLength: number
}

export function RsmiRecordsPanel({
	summary,
	statusFilter,
	setStatusFilter,
	search,
	setSearch,
	paginatedRecords,
	handleView,
	handleEdit,
	handleDelete,
	handleSubmit,
	handleApprove,
	handleExport,
	handleExportXlsx,
	page,
	setPage,
	pageSize,
	filteredRecordsLength,
}: RsmiRecordsPanelProps) {
	return (
		<div className="space-y-4">
			<div className="grid gap-3 md:grid-cols-4">
				<ModuleMetricCard
					label="Total Records"
					value={summary.total}
					icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					onClick={() => setStatusFilter("All")}
					active={statusFilter === "All"}
				/>
				<ModuleMetricCard
					label="Draft"
					value={summary.draft}
					icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					onClick={() => setStatusFilter("Draft")}
					active={statusFilter === "Draft"}
				/>
				<ModuleMetricCard
					label="Submitted"
					value={summary.submitted}
					icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					onClick={() => setStatusFilter("Submitted")}
					active={statusFilter === "Submitted"}
				/>
				<ModuleMetricCard
					label="Approved"
					value={summary.approved}
					icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					onClick={() => setStatusFilter("Approved")}
					active={statusFilter === "Approved"}
				/>
			</div>

			<div className="rounded-md border bg-white">
				<div className="border-b p-4">
					<input
						placeholder="Search RSMI Number or Entity..."
						className="h-9 w-full max-w-[420px] rounded-md border px-3 text-sm focus:outline-none focus:ring-1 focus:ring-slate-400"
						value={search}
						onChange={e => setSearch(e.target.value)}
					/>
					<div className="mt-3">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as RsmiStatus | "All")}
							items={[
								{ value: "All", label: "All", count: summary.total },
								{ value: "Draft", label: "Draft", count: summary.draft },
								{ value: "Submitted", label: "Submitted", count: summary.submitted },
								{ value: "Approved", label: "Approved", count: summary.approved },
							]}
						/>
					</div>
				</div>
				<div className="overflow-x-auto">
					<table className="w-full text-left text-sm">
						<thead className="bg-slate-50 text-xs font-medium uppercase text-slate-500">
							<tr>
								<th className="px-4 py-3">RIS Number</th>
								<th className="px-4 py-3">Entity Name</th>
								<th className="px-4 py-3">Fund Cluster</th>
								<th className="px-4 py-3">Serial Number</th>
								<th className="px-4 py-3">Date</th>
								<th className="px-4 py-3">Status</th>
								<th className="px-4 py-3 text-right">Action</th>
							</tr>
						</thead>
						<tbody className="divide-y">
							{paginatedRecords.map(record => (
								<tr
									key={record.id}
									className="cursor-pointer hover:bg-slate-50"
									onClick={() => handleView(record)}
								>
									<td className="px-4 py-3 font-medium">{record.rsmiNo}</td>
									<td className="px-4 py-3">{record.entityName}</td>
									<td className="px-4 py-3">{record.fundCluster}</td>
									<td className="px-4 py-3">{record.serialNo}</td>
									<td className="px-4 py-3">{formatDate(record.reportDate)}</td>
									<td className="px-4 py-3">
										<span
											className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${
												record.status === "Approved"
													? "bg-emerald-100 text-emerald-700"
													: record.status === "Submitted"
														? "bg-blue-100 text-blue-700"
														: "bg-slate-100 text-slate-700"
											}`}
										>
											{record.status}
										</span>
									</td>
									<td
										className="px-4 py-3 text-right"
										onClick={e => e.stopPropagation()}
									>
										<DataTableRowActions
											row={record}
											onView={handleView}
											onEdit={handleEdit}
											onDelete={handleDelete}
											customActions={[
												...(record.status === "Draft"
													? [{ label: "Submit", onClick: handleSubmit }]
													: []),
												...(record.status === "Submitted"
													? [{ label: "Approve", onClick: handleApprove }]
													: []),
												{ label: "Export PDF", onClick: handleExport },
												{ label: "Export XLSX", onClick: handleExportXlsx },
											]}
										/>
									</td>
								</tr>
							))}
							{paginatedRecords.length === 0 && (
								<tr>
									<td colSpan={7} className="px-4 py-8 text-center italic text-slate-500">No records found.</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>
				<div className="border-t p-4">
					<ModulePagination
						page={page}
						totalPages={Math.ceil(filteredRecordsLength / pageSize)}
						pageSize={pageSize}
						onPageChange={setPage}
					/>
				</div>
			</div>
		</div>
	)
}
