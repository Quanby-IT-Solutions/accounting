"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import type { Route } from "next"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Textarea } from "@/core/components/ui/textarea"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { authClient } from "@/services/better-auth/auth-client"

import type { AccountingModuleDefinition, AccountingModuleRecord } from "../accounting-modules"

type AccountingStatusFilter =
	| "All"
	| "Draft"
	| "Execution"
	| "Review"
	| "Approved"
	| "Closed"

type AccountingRecordDraft = {
	workItem: string
	owner: string
	period: string
	status: string
	impact: string
	notes: string
}

function createEmptyDraft(module: AccountingModuleDefinition): AccountingRecordDraft {
	return {
		workItem: `${module.shortTitle} work item`,
		owner: "Accounting Team",
		period: "Q2 2026",
		status: "Draft",
		impact: "TBD",
		notes: "",
	}
}

function formatCoverageLabel(coverage: AccountingModuleDefinition["coverage"]) {
	if (coverage === "linked") return "Linked Existing Coverage"
	if (coverage === "hybrid") return "Hybrid Workspace"
	return "New FMIS Workspace"
}

function createReferenceNo(module: AccountingModuleDefinition, rows: AccountingModuleRecord[]) {
	const highestSuffix = rows.reduce((currentMax, row) => {
		const suffix = Number(row.referenceNo.split("-").pop() ?? "0")
		return Number.isFinite(suffix) && suffix > currentMax ? suffix : currentMax
	}, 0)

	return `${module.prefix}-2026-${String(highestSuffix + 1).padStart(4, "0")}`
}

function getStatusChipClass(status: string) {
	const normalized = status.toLowerCase()

	if (["approved", "posted", "integrated"].includes(normalized)) {
		return "bg-primary/10 text-primary"
	}
	if (["completed", "closed"].includes(normalized)) {
		return "bg-slate-100 text-slate-700"
	}
	if (["pending review", "for approval"].includes(normalized)) {
		return "bg-amber-100 text-amber-700"
	}
	if (["in progress", "open"].includes(normalized)) {
		return "bg-sky-100 text-sky-700"
	}

	return "bg-slate-100 text-slate-700"
}

function matchesStatusFilter(status: string, filter: AccountingStatusFilter) {
	const normalized = status.toLowerCase()

	if (filter === "All") return true
	if (filter === "Draft") return normalized === "draft" || normalized === "open"
	if (filter === "Execution") return normalized === "in progress"
	if (filter === "Review") return normalized === "pending review" || normalized === "for approval"
	if (filter === "Approved") {
		return normalized === "approved" || normalized === "posted" || normalized === "integrated"
	}
	if (filter === "Closed") return normalized === "completed" || normalized === "closed"
	return false
}

function getStatusCount(rows: AccountingModuleRecord[], filter: AccountingStatusFilter) {
	if (filter === "All") return rows.length
	return rows.filter(row => matchesStatusFilter(row.status, filter)).length
}

function getNextStatusAction(status: string) {
	const normalized = status.toLowerCase()

	if (normalized === "draft") return { label: "Open Queue", nextStatus: "Open" }
	if (normalized === "open") return { label: "Start Work", nextStatus: "In Progress" }
	if (normalized === "in progress") return { label: "Send for Review", nextStatus: "Pending Review" }
	if (normalized === "pending review") return { label: "Forward for Approval", nextStatus: "For Approval" }
	if (normalized === "for approval") return { label: "Approve", nextStatus: "Approved" }
	if (normalized === "approved") return { label: "Post Record", nextStatus: "Posted" }
	if (normalized === "posted") return { label: "Close Item", nextStatus: "Closed" }

	return null
}

function buildModuleStory(module: AccountingModuleDefinition) {
	return `As the assigned finance owner, I want to manage ${module.shortTitle.toLowerCase()} activities in one queue so controls, approvals, and connected operational pages stay aligned.`
}

function AccountingModuleForm({
	module,
	draft,
	setDraft,
}: {
	module: AccountingModuleDefinition
	draft: AccountingRecordDraft
	setDraft: React.Dispatch<React.SetStateAction<AccountingRecordDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
				<p className="text-xs font-medium text-muted-foreground">Reference Number</p>
				<p className="text-sm text-slate-600 italic">Auto-generated on save</p>
			</div>

			<div className="space-y-2">
				<label className="text-sm font-medium">Work Item</label>
				<Input
					value={draft.workItem}
					onChange={event => setDraft(current => ({ ...current, workItem: event.target.value }))}
					placeholder={`${module.shortTitle} work item`}
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-2">
					<label className="text-sm font-medium">Owner</label>
					<Input
						value={draft.owner}
						onChange={event => setDraft(current => ({ ...current, owner: event.target.value }))}
						placeholder="Responsible team or person"
					/>
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Period</label>
					<Input
						value={draft.period}
						onChange={event => setDraft(current => ({ ...current, period: event.target.value }))}
						placeholder="Apr 2026 / Q2 2026"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-2">
					<label className="text-sm font-medium">Status</label>
					<select
						value={draft.status}
						onChange={event => setDraft(current => ({ ...current, status: event.target.value }))}
						className="h-10 w-full rounded-md border bg-background px-3 text-sm"
					>
						{[
							"Draft",
							"Open",
							"In Progress",
							"Pending Review",
							"For Approval",
							"Approved",
							"Posted",
							"Integrated",
							"Completed",
							"Closed",
						].map(option => (
							<option key={option} value={option}>
								{option}
							</option>
						))}
					</select>
				</div>
				<div className="space-y-2">
					<label className="text-sm font-medium">Impact</label>
					<Input
						value={draft.impact}
						onChange={event => setDraft(current => ({ ...current, impact: event.target.value }))}
						placeholder="PHP amount, volume, or count"
					/>
				</div>
			</div>

			<div className="space-y-2">
				<label className="text-sm font-medium">Notes</label>
				<Textarea
					value={draft.notes}
					onChange={event => setDraft(current => ({ ...current, notes: event.target.value }))}
					rows={5}
					placeholder="Add approval context, reconciliation notes, dependencies, or blockers."
				/>
			</div>
		</div>
	)
}

function AccountingModulePreview({
	module,
	record,
}: {
	module: AccountingModuleDefinition
	record: AccountingRecordDraft & { referenceNo?: string }
}) {
	return (
		<div className="rounded-md border bg-white p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">FINANCIAL MANAGEMENT INFORMATION SYSTEM</h4>
			<p className="mb-1 text-center text-sm font-semibold">{module.title.toUpperCase()}</p>
			<p className="mb-4 text-center text-[11px] text-muted-foreground">{formatCoverageLabel(module.coverage)}</p>

			<div className="mb-4 space-y-1">
				<p>
					<span className="font-semibold">REFERENCE NO.:</span>{" "}
					{record.referenceNo ? (
						record.referenceNo
					) : (
						<span className="italic text-slate-600">Auto-generated on save</span>
					)}
				</p>
				<p>
					<span className="font-semibold">WORK ITEM:</span> {record.workItem || "___"}
				</p>
				<p>
					<span className="font-semibold">OWNER:</span> {record.owner || "___"}
				</p>
				<p>
					<span className="font-semibold">PERIOD:</span> {record.period || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {record.status || "___"}
				</p>
				<p>
					<span className="font-semibold">IMPACT:</span> {record.impact || "___"}
				</p>
			</div>

			<div className="mb-4 rounded-md border bg-slate-50 p-3">
				<p className="mb-2 font-semibold">Capability Coverage</p>
				<ul className="space-y-1">
					{module.capabilities.map(capability => (
						<li key={capability}>• {capability}</li>
					))}
				</ul>
			</div>

			<div className="rounded-md border bg-slate-50 p-3">
				<p className="mb-2 font-semibold">Notes</p>
				<p className="text-[11px] leading-5 text-slate-700">{record.notes || "No notes provided."}</p>
			</div>

			{module.linkedPages.length > 0 ? (
				<div className="mt-4 rounded-md border bg-slate-50 p-3">
					<p className="mb-2 font-semibold">Connected Pages</p>
					<ul className="space-y-1">
						{module.linkedPages.map(link => (
							<li key={link.href}>
								• {link.label}
								{link.note ? ` — ${link.note}` : ""}
							</li>
						))}
					</ul>
				</div>
			) : null}
		</div>
	)
}

export function AccountingModuleWorkbench({ module }: { module: AccountingModuleDefinition }) {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<AccountingStatusFilter>("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [viewRecord, setViewRecord] = useState<AccountingModuleRecord | null>(null)
	const [editingRecord, setEditingRecord] = useState<AccountingModuleRecord | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	const [draft, setDraft] = useState<AccountingRecordDraft>(() => createEmptyDraft(module))
	const [editDraft, setEditDraft] = useState<AccountingRecordDraft>(() => createEmptyDraft(module))
	const hasSeededDefaults = useRef(false)
	const {
		value: rows,
		setValue: setRows,
		isHydrating,
		error,
		reset,
	} = useGamCollectionState<AccountingModuleRecord[]>({
		moduleKey: `accounting-${module.slug}`,
		collectionKey: "rows",
		initialValue: module.defaultRows,
	})

	const filteredRows = useMemo(() => {
		const trimmedSearch = search.trim().toLowerCase()

		return rows.filter(row => {
			const matchesSearch =
				trimmedSearch.length === 0 ||
				[
					row.referenceNo,
					row.workItem,
					row.owner,
					row.period,
					row.status,
					row.impact,
					row.notes,
				]
					.join(" ")
					.toLowerCase()
					.includes(trimmedSearch)

			return matchesSearch && matchesStatusFilter(row.status, statusFilter)
		})
	}, [rows, search, statusFilter])

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page, pageSize])

	const metrics = useMemo(
		() => ({
			total: rows.length,
			openQueue: rows.filter(row =>
				["draft", "open", "in progress"].includes(row.status.toLowerCase())
			).length,
			pendingApproval: rows.filter(row =>
				["pending review", "for approval"].includes(row.status.toLowerCase())
			).length,
			connectedPages: module.linkedPages.length,
		}),
		[rows, module.linkedPages.length],
	)

	if (isSessionLoading) {
		return (
			<PsmsModulePage title={module.title} description={module.description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [`module.accounting.${module.slug}` as AppCapability])) {
		return (
			<PsmsModulePage title={module.title} description={module.description}>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					You do not have access to this accounting module.
				</div>
			</PsmsModulePage>
		)
	}

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	useEffect(() => {
		if (hasSeededDefaults.current || isHydrating || rows.length > 0) return
		hasSeededDefaults.current = true
		setRows(module.defaultRows)
	}, [isHydrating, module.defaultRows, rows.length, setRows])

	function validateDraft(record: AccountingRecordDraft) {
		if (!record.workItem.trim()) return "Work item is required."
		if (!record.owner.trim()) return "Owner is required."
		return null
	}

	function openCreateModal() {
		setDraft(createEmptyDraft(module))
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(record: AccountingModuleRecord) {
		setEditingRecord(record)
		setEditDraft({
			workItem: record.workItem,
			owner: record.owner,
			period: record.period,
			status: record.status,
			impact: record.impact,
			notes: record.notes,
		})
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleCreate() {
		const validationError = validateDraft(draft)
		if (validationError) {
			setFormError(validationError)
			return
		}

		const nextRecord: AccountingModuleRecord = {
			id: crypto.randomUUID(),
			referenceNo: createReferenceNo(module, rows),
			workItem: draft.workItem.trim(),
			owner: draft.owner.trim(),
			period: draft.period.trim() || "Current Period",
			status: draft.status,
			impact: draft.impact.trim() || "TBD",
			notes: draft.notes.trim(),
		}

		setRows(previous => [nextRecord, ...previous])
		setIsCreateOpen(false)
		setDraft(createEmptyDraft(module))
		setFormError(null)
	}

	function handleEdit() {
		if (!editingRecord) return

		const validationError = validateDraft(editDraft)
		if (validationError) {
			setFormError(validationError)
			return
		}

		setRows(previous =>
			previous.map(row =>
				row.id === editingRecord.id
					? {
							...row,
							workItem: editDraft.workItem.trim(),
							owner: editDraft.owner.trim(),
							period: editDraft.period.trim() || "Current Period",
							status: editDraft.status,
							impact: editDraft.impact.trim() || "TBD",
							notes: editDraft.notes.trim(),
						}
					: row
			)
		)
		setIsEditOpen(false)
		setEditingRecord(null)
		setFormError(null)
	}

	function handleDelete(record: AccountingModuleRecord) {
		if (!window.confirm(`Delete ${record.referenceNo}?`)) return
		setRows(previous => previous.filter(row => row.id !== record.id))
	}

	function handleStatusAdvance(record: AccountingModuleRecord, nextStatus: string) {
		setRows(previous =>
			previous.map(row => (row.id === record.id ? { ...row, status: nextStatus } : row))
		)
	}

	const headerContent = (
		<div className="flex flex-wrap items-center justify-end gap-2">
			<Button variant="outline" onClick={() => setRows(module.defaultRows)}>
				Restore TOR Samples
			</Button>
			<Button
				variant="outline"
				onClick={() => {
					void reset()
				}}
			>
				Clear Workspace
			</Button>
			<ModuleHeaderActions
				createLabel={`Add ${module.shortTitle} Item`}
				onCreate={openCreateModal}
				storyTitle={`${module.shortTitle} User Stories`}
				story={buildModuleStory(module)}
				regulatoryBasis="Financial TOR module alignment and FMIS operating controls."
				schemaReference="gam_page_collections (module-scoped collection state)"
				schemaColumns={[
					"id",
					"referenceNo",
					"workItem",
					"owner",
					"period",
					"status",
					"impact",
					"notes",
				]}
				acceptanceChecks={[
					"Search and status filter appear above the table in a document-style shell.",
					"Records can be created, viewed, edited, and progressed from the actions menu.",
					"Module preview reflects the selected FMIS work item and connected page context.",
				]}
			/>
		</div>
	)

	return (
		<PsmsModulePage title={module.title} description={module.description} headerChildren={headerContent}>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Tracked Items"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Open Queue"
						value={metrics.openQueue}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending Approval"
						value={metrics.pendingApproval}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Connected Pages"
						value={metrics.connectedPages}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="mb-4 flex flex-wrap items-start justify-between gap-3">
						<div className="space-y-2">
							<div className="flex flex-wrap items-center gap-2">
								<Badge variant={module.coverage === "linked" ? "secondary" : "default"}>
									{formatCoverageLabel(module.coverage)}
								</Badge>
								<Badge variant="outline">{module.category}</Badge>
							</div>
							<div className="flex flex-wrap gap-2">
								{module.capabilities.map(capability => (
									<Badge key={capability} variant="outline">
										{capability}
									</Badge>
								))}
							</div>
						</div>
						<div className="flex flex-wrap justify-end gap-2">
							{module.linkedPages.slice(0, 2).map(link => (
								<Button key={link.href} variant="outline" render={<Link href={link.href as Route} />}>
									{link.label}
								</Button>
							))}
						</div>
					</div>

					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as AccountingStatusFilter)
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: getStatusCount(rows, "All") },
								{ value: "Draft", label: "Draft / Open", count: getStatusCount(rows, "Draft") },
								{ value: "Execution", label: "Execution", count: getStatusCount(rows, "Execution") },
								{ value: "Review", label: "Review", count: getStatusCount(rows, "Review") },
								{ value: "Approved", label: "Approved / Posted", count: getStatusCount(rows, "Approved") },
								{ value: "Closed", label: "Closed", count: getStatusCount(rows, "Closed") },
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder={`Search ${module.shortTitle.toLowerCase()} reference, owner, or notes`}
						/>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Reference</th>
									<th className="px-3 py-2 text-left">Work Item</th>
									<th className="px-3 py-2 text-left">Owner / Period</th>
									<th className="px-3 py-2 text-left">Impact</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isHydrating && rows.length === 0 ? (
									<tr>
										<td className="px-3 py-6 text-center text-sm text-muted-foreground" colSpan={6}>
											Loading FMIS workspace...
										</td>
									</tr>
								) : paginatedRows.length === 0 ? (
									<tr>
										<td className="px-3 py-6 text-center text-sm text-muted-foreground" colSpan={6}>
											No module items match the current filters.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => {
										const nextAction = getNextStatusAction(row.status)

										return (
											<tr key={row.id} className="border-b align-top">
												<td className="px-3 py-2 font-medium">
													<p>{row.referenceNo}</p>
													<p className="text-xs text-muted-foreground">{module.shortTitle}</p>
												</td>
												<td className="px-3 py-2">
													<p>{row.workItem}</p>
													<p className="text-xs text-muted-foreground">{row.notes || "No notes provided."}</p>
												</td>
												<td className="px-3 py-2 text-xs text-muted-foreground">
													<p>{row.owner}</p>
													<p>{row.period}</p>
												</td>
												<td className="px-3 py-2">{row.impact}</td>
												<td className="px-3 py-2">
													<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${getStatusChipClass(row.status)}`}>
														{row.status}
													</span>
												</td>
												<td className="px-3 py-2">
													<DataTableRowActions
														row={row}
														onView={setViewRecord}
														onEdit={openEditModal}
														onDelete={handleDelete}
														customActions={
															nextAction
																? [
																		{
																			label: nextAction.label,
																			onClick: target =>
																				handleStatusAdvance(target, nextAction.nextStatus),
																		},
																  ]
																: undefined
														}
													/>
												</td>
											</tr>
										)
									})
								)}
							</tbody>
						</table>
					</div>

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

				{module.linkedPages.length > 0 ? (
					<div className="rounded-lg border bg-white p-4">
						<div className="mb-3 flex items-center justify-between gap-3">
							<div>
								<h3 className="text-sm font-semibold text-foreground">Connected Pages</h3>
								<p className="text-xs text-muted-foreground">
									Existing pages already mapped to this TOR module.
								</p>
							</div>
							<Badge variant="outline">{module.linkedPages.length} linked routes</Badge>
						</div>
						<div className="grid gap-3 lg:grid-cols-2">
							{module.linkedPages.map(link => (
								<Link
									key={link.href}
									href={link.href as Route}
									className="rounded-xl border bg-slate-50 px-4 py-3 transition-colors hover:bg-slate-100"
								>
									<p className="font-medium text-foreground">{link.label}</p>
									{link.note ? <p className="mt-1 text-sm text-muted-foreground">{link.note}</p> : null}
									<p className="mt-2 text-xs text-primary">{link.href}</p>
								</Link>
							))}
						</div>
					</div>
				) : null}

				{error ? <p className="text-sm text-rose-600">{error}</p> : null}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title={`Add ${module.shortTitle} Item`}
				description={`${module.title} workspace with document-style preview and action flow.`}
				createLabel={`Create ${module.shortTitle} Item`}
				form={<AccountingModuleForm module={module} draft={draft} setDraft={setDraft} />}
				preview={<AccountingModulePreview module={module} record={draft} />}
				onCreate={handleCreate}
				onSaveDraft={handleCreate}
				onReset={() => {
					setDraft(createEmptyDraft(module))
					setFormError(null)
				}}
				error={formError}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={open => {
					setIsEditOpen(open)
					if (!open) {
						setEditingRecord(null)
						setFormError(null)
					}
				}}
				title={`Edit ${module.shortTitle} Item`}
				description={`Update ${module.shortTitle.toLowerCase()} ownership, timing, and workflow status.`}
				createLabel="Save Changes"
				form={<AccountingModuleForm module={module} draft={editDraft} setDraft={setEditDraft} />}
				preview={
					<AccountingModulePreview
						module={module}
						record={{ ...editDraft, referenceNo: editingRecord?.referenceNo }}
					/>
				}
				onCreate={handleEdit}
				error={formError}
			/>

			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={viewRecord.referenceNo}
					description={module.description}
					createLabel="Close"
					form={null}
					preview={
						<AccountingModulePreview
							module={module}
							record={{
								referenceNo: viewRecord.referenceNo,
								workItem: viewRecord.workItem,
								owner: viewRecord.owner,
								period: viewRecord.period,
								status: viewRecord.status,
								impact: viewRecord.impact,
								notes: viewRecord.notes,
							}}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
