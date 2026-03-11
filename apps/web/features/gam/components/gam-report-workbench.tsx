"use client"

import { useEffect, useMemo, useState } from "react"
import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TaskDone01Icon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
	ModuleSection,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

export type GamFieldType = "text" | "number" | "date" | "textarea" | "select"

export type GamField = {
	id: string
	label: string
	type: GamFieldType
	required?: boolean
	placeholder?: string
	options?: string[]
}

export type GamStatus = "Draft" | "Submitted" | "Approved" | "Closed" | "Returned" | "Cancelled"

export type GamInitialRow = {
	values: Record<string, string>
	status?: GamStatus
	note?: string
}

type GamRow = {
	id: string
	values: Record<string, string>
	status: GamStatus
	note?: string
	updatedAt: string
	updatedBy: string
}

type ExportLog = {
	id: string
	format: "PDF" | "XLSX"
	edAt: string
	filter: string
}

export type GamReportWorkbenchProps = {
	title: string
	description: string
	reportCode: string
	moduleKey?: string
	regulatoryBasis: string
	story: string
	acceptanceChecks: string[]
	fields: GamField[]
	initialRows?: GamInitialRow[]
}

function buildRecordId(reportCode: string, index: number) {
	return `${reportCode}-2026-${String(index).padStart(4, "0")}`
}

function buildInitialForm(fields: GamField[]) {
	return fields.reduce<Record<string, string>>((acc, field) => {
		if (field.type === "select" && field.options && field.options.length > 0) {
			const firstOption = field.options[0]
			acc[field.id] = firstOption ?? ""
			return acc
		}
		acc[field.id] = ""
		return acc
	}, {})
}

function buildInitialRows(reportCode: string, initialRows: GamInitialRow[] = []): GamRow[] {
	return initialRows.map((row, index) => ({
		id: buildRecordId(reportCode, index + 1),
		values: row.values,
		status: row.status ?? "Draft",
		note: row.note,
		updatedAt: new Date(Date.now() - index * 1000 * 60 * 30).toISOString(),
		updatedBy: "reports.user",
	}))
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

function statusClassName(status: GamStatus) {
	if (status === "Approved") return "bg-emerald-100 text-emerald-700"
	if (status === "Submitted") return "bg-blue-100 text-blue-700"
	if (status === "Closed") return "bg-violet-100 text-violet-700"
	if (status === "Returned") return "bg-amber-100 text-amber-700"
	if (status === "Cancelled") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

function renderFieldInput(field: GamField, value: string, onChange: (value: string) => void) {
	if (field.type === "textarea") {
		return (
			<textarea
				value={value}
				onChange={event => onChange(event.target.value)}
				className="w-full rounded-md border px-3 py-2 text-sm"
				rows={3}
				placeholder={field.placeholder ?? field.label}
			/>
		)
	}

	if (field.type === "select") {
		return (
			<select value={value} onChange={event => onChange(event.target.value)} className="w-full rounded-md border px-3 py-2 text-sm">
				{(field.options ?? []).map(option => (
					<option key={option} value={option}>
						{option}
					</option>
				))}
			</select>
		)
	}

	return (
		<input
			type={field.type}
			value={value}
			onChange={event => onChange(event.target.value)}
			min={field.type === "number" ? 0 : undefined}
			step={field.type === "number" ? "0.01" : undefined}
			className="w-full rounded-md border px-3 py-2 text-sm"
			placeholder={field.placeholder ?? field.label}
		/>
	)
}

export function GamReportWorkbench({
	title,
	description,
	reportCode,
	moduleKey,
	regulatoryBasis,
	story,
	acceptanceChecks,
	fields,
	initialRows,
}: GamReportWorkbenchProps) {
	const resolvedModuleKey = moduleKey ?? `reports-${reportCode.toLowerCase()}`
	const { value: rows, setValue: setRows, isHydrating: isHydratingRows } = useGamCollectionState<GamRow[]>({
		moduleKey: resolvedModuleKey,
		collectionKey: "rows",
		initialValue: buildInitialRows(reportCode, initialRows),
	})
	const { value: exportLogs, setValue: setExportLogs } = useGamCollectionState<ExportLog[]>({
		moduleKey: resolvedModuleKey,
		collectionKey: "export-logs",
		initialValue: [],
	})
	const [form, setForm] = useState<Record<string, string>>(() => buildInitialForm(fields))
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [editingRowId, setEditingRowId] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<GamStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [actionReason, setActionReason] = useState("")
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchedStatus = statusFilter === "All" || row.status === statusFilter
			const detailText = `${row.id} ${Object.values(row.values).join(" ")}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || detailText.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [rows, search, statusFilter])

	const summary = useMemo(() => {
		return {
			total: rows.length,
			draft: rows.filter(row => row.status === "Draft").length,
			submitted: rows.filter(row => row.status === "Submitted").length,
			approved: rows.filter(row => row.status === "Approved").length,
			closed: rows.filter(row => row.status === "Closed").length,
		}
	}, [rows])

	const pageSize = 8
	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page])
	useEffect(() => {
		if (page > totalPages) {
			setPage(totalPages)
		}
	}, [page, totalPages])

	const previewFields = useMemo(() => fields.slice(0, 8), [fields])

	function resetForm() {
		setForm(buildInitialForm(fields))
		setEditingRowId(null)
		setFormError(null)
	}

	function openCreateModal() {
		setEditingRowId(null)
		setForm(buildInitialForm(fields))
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(row: GamRow) {
		setEditingRowId(row.id)
		setForm({ ...row.values })
		setFormError(null)
		setIsCreateOpen(true)
	}

	function saveRecord(nextStatus: GamStatus = "Draft") {
		setFormError(null)

		for (const field of fields) {
			const currentValue = form[field.id] ?? ""
			if (field.required && currentValue.trim().length === 0) {
				setFormError(`Field \"${field.label}\" is required.`)
				return false
			}

			if (field.type === "number" && currentValue.length > 0) {
				const numeric = Number(currentValue)
				if (!Number.isFinite(numeric) || numeric < 0) {
					setFormError(`Field \"${field.label}\" must be a valid non-negative number.`)
					return false
				}
			}
		}

		if (editingRowId) {
			setRows(prev =>
				prev.map(row =>
					row.id === editingRowId
						? {
								...row,
								values: { ...form },
								status: nextStatus === "Draft" ? "Draft" : nextStatus,
								updatedAt: new Date().toISOString(),
								updatedBy: "reports.preparer",
						  }
						: row,
				),
			)
		} else {
			setRows(prev => [
				{
					id: buildRecordId(reportCode, prev.length + 1),
					values: { ...form },
					status: nextStatus,
					updatedAt: new Date().toISOString(),
					updatedBy: "reports.preparer",
				},
				...prev,
			])
		}

		resetForm()
		return true
	}

	function updateStatus(id: string, nextStatus: GamStatus) {
		setActionError(null)

		if ((nextStatus === "Returned" || nextStatus === "Cancelled") && actionReason.trim().length < 5) {
			setActionError("Returned/Cancelled action requires a reason (minimum 5 characters).")
			return
		}

		setRows(prev =>
			prev.map(row => {
				if (row.id !== id) return row
				return {
					...row,
					status: nextStatus,
					note: actionReason.trim() || row.note,
					updatedAt: new Date().toISOString(),
					updatedBy: "reports.approver",
				}
			}),
		)
	}

	function logExport(format: "PDF" | "XLSX") {
		setExportLogs(prev => [
			{
				id: `EXP-${String(prev.length + 1).padStart(4, "0")}`,
				format,
				edAt: new Date().toISOString(),
				filter: `status=${statusFilter};search=${search || "none"}`,
			},
			...prev,
		])
	}

	if (isHydratingRows) {
		return (
			<PsmsModulePage
				title={title}
				description={description}
				headerChildren={
					<ModuleHeaderActions
						createLabel={`Create ${reportCode}`}
						onCreate={openCreateModal}
						storyTitle={`${title} User Stories`}
						story={story}
						regulatoryBasis={regulatoryBasis}
						acceptanceChecks={acceptanceChecks}
					/>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				<ModuleHeaderActions
					createLabel={`Create ${reportCode}`}
					onCreate={openCreateModal}
					storyTitle={`${title} User Stories`}
					story={story}
					regulatoryBasis={regulatoryBasis}
					acceptanceChecks={acceptanceChecks}
				/>
			}
		>
			<div className="space-y-4">
				<ModuleSection>
					<div className="psms-stats-grid grid gap-3 md:grid-cols-5">
						<ModuleMetricCard
							label="Total"
							value={summary.total}
							icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("All")
								setPage(1)
							}}
							tooltipText="Click to filter All Statuses"
							active={statusFilter === "All"}
						/>
						<ModuleMetricCard
							label="Draft"
							value={summary.draft}
							icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Draft")
								setPage(1)
							}}
							tooltipText="Click to filter Draft"
							active={statusFilter === "Draft"}
						/>
						<ModuleMetricCard
							label="Submitted"
							value={summary.submitted}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Submitted")
								setPage(1)
							}}
							tooltipText="Click to filter Submitted"
							active={statusFilter === "Submitted"}
						/>
						<ModuleMetricCard
							label="Approved"
							value={summary.approved}
							icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Approved")
								setPage(1)
							}}
							tooltipText="Click to filter Approved"
							active={statusFilter === "Approved"}
						/>
						<ModuleMetricCard
							label="Closed"
							value={summary.closed}
							icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Closed")
								setPage(1)
							}}
							tooltipText="Click to filter Closed"
							active={statusFilter === "Closed"}
						/>
					</div>
				</ModuleSection>

				<ModuleSection>
					<ModuleSearchFilterRow>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search records"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
						<select
							value={statusFilter}
							onChange={event => setStatusFilter(event.target.value as GamStatus | "All")}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All Statuses</option>
							<option value="Draft">Draft</option>
							<option value="Submitted">Submitted</option>
							<option value="Approved">Approved</option>
							<option value="Closed">Closed</option>
							<option value="Returned">Returned</option>
							<option value="Cancelled">Cancelled</option>
						</select>
						<input
							value={actionReason}
							onChange={event => setActionReason(event.target.value)}
							placeholder="Action reason (for return/cancel)"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</ModuleSearchFilterRow>

					{actionError && <p className="mt-2 text-sm text-rose-600">{actionError}</p>}

					<ModuleTableShell>
						{isHydratingRows ? (
							<div className="p-3">
								<DataTableSkeleton columnCount={6} rowCount={10} />
							</div>
						) : (
						<div key={`${statusFilter}-${search}-${page}`} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-200">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">{reportCode} No.</th>
									<th className="px-3 py-2 text-left">Primary Detail</th>
									<th className="px-3 py-2 text-left">Secondary Detail</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Trail</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 && (
									<tr>
										<td colSpan={6} className="px-3 py-8 text-center text-sm text-muted-foreground">
											No records found.
										</td>
									</tr>
								)}
								{paginatedRows.map(row => (
									<tr key={row.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">{row.id}</td>
										<td className="px-3 py-2">
											{fields.slice(0, 3).map(field => (
												<p key={`${row.id}-${field.id}`} className="text-xs text-muted-foreground">
													<span className="font-medium text-foreground">{field.label}:</span> {row.values[field.id] || "-"}
												</p>
											))}
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											{fields.slice(3).map(field => (
												<p key={`${row.id}-${field.id}`}>
													{field.label}: {row.values[field.id] || "-"}
												</p>
											))}
										</td>
										<td className="px-3 py-2">
											<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(row.status)}`}>
												{row.status}
											</span>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{formatDateTime(row.updatedAt)}</p>
											<p>{row.updatedBy}</p>
											{row.note && <p>Note: {row.note}</p>}
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={row}
												onView={target => openEditModal(target)}
												onEdit={target => openEditModal(target)}
												onDelete={target =>
													setRows(prev => prev.filter(current => current.id !== target.id))
												}
												customActions={[
													...(row.status === "Draft"
														? [
																{
																	label: "Submit",
																	onClick: (target: GamRow) => updateStatus(target.id, "Submitted"),
																},
															]
														: []),
													{
														label: "Approve",
														onClick: target => updateStatus(target.id, "Approved"),
													},
													{
														label: "Close",
														onClick: target => updateStatus(target.id, "Closed"),
													},
													{
														label: "Return",
														onClick: target => updateStatus(target.id, "Returned"),
													},
													{
														label: "Cancel",
														onClick: target => updateStatus(target.id, "Cancelled"),
													},
													{
														label: "Export PDF",
														onClick: () => logExport("PDF"),
													},
													{
														label: "Export XLSX",
														onClick: () => logExport("XLSX"),
													},
												]}
											/>
										</td>
									</tr>
								))}
							</tbody>
						</table>
						</div>
						)}
					</ModuleTableShell>
					<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} />
				</ModuleSection>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title={`Add ${title}`}
				description="Left side is form entry, right side is live document preview."
				createLabel={editingRowId ? "Save and Submit" : `Create and Submit ${reportCode}`}
				onReset={resetForm}
				error={formError}
				onSaveDraft={() => {
					if (saveRecord("Draft")) {
						setIsCreateOpen(false)
					}
				}}
				onCreate={() => {
					if (saveRecord("Submitted")) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-3 md:grid-cols-2">
						{fields.map(field => (
							<div key={field.id} className={field.type === "textarea" ? "md:col-span-2" : ""}>
								<label className="mb-1 block text-xs font-medium">
									{field.label}
									{field.required ? " *" : ""}
								</label>
								{renderFieldInput(field, form[field.id] ?? "", value => setForm(prev => ({ ...prev, [field.id]: value })))}
							</div>
						))}
					</div>
				}
				preview={
					<div>
						<div className="mb-3 flex items-center justify-end">
							<Button type="button" variant="outline" size="sm" onClick={() => logExport("PDF")}>
								PDF Preview
							</Button>
						</div>
						<div className="rounded-md border bg-white p-6">
							<h4 className="mb-4 text-center text-3xl font-semibold tracking-wide">{title.toUpperCase()}</h4>
							<div className="grid gap-2 border p-3 text-xs md:grid-cols-2">
								<p>
									<span className="font-semibold">Document No:</span> {buildRecordId(reportCode, rows.length + 1)}
								</p>
								<p>
									<span className="font-semibold">Prepared Date:</span> {new Date().toLocaleDateString("en-PH")}
								</p>
							</div>
							<table className="mt-4 min-w-full border-collapse text-xs">
								<thead>
									<tr>
										<th className="border p-2 text-left">Field</th>
										<th className="border p-2 text-left">Preview Value</th>
									</tr>
								</thead>
								<tbody>
									{previewFields.map(field => (
										<tr key={`preview-${field.id}`}>
											<td className="border p-2 align-top font-medium">{field.label}</td>
											<td className="border p-2 align-top text-muted-foreground">{form[field.id] || "-"}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
