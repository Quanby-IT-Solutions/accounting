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
import { Input } from "@/core/components/ui/input"
import { Textarea } from "@/core/components/ui/textarea"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type ObligationRequestStatus = "Draft" | "Submitted" | "Approved" | "Closed"

type ObligationRequestRow = {
	id: string
	obligationNo: string
	prNo: string
	department: string
	purpose: string
	amount: string
	requiredDate: string
	status: ObligationRequestStatus
}

const INITIAL_ROWS: ObligationRequestRow[] = []

function buildEmptyRow(): ObligationRequestRow {
	return {
		id: crypto.randomUUID(),
		obligationNo: `OBR-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
		prNo: "",
		department: "",
		purpose: "",
		amount: "0.00",
		requiredDate: new Date().toISOString().slice(0, 10),
		status: "Draft",
	}
}

function formatCurrency(value: string) {
	const numericValue = Number(value || 0)
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(numericValue)
}

function ObligationRequestForm({
	form,
	setForm,
}: {
	form: ObligationRequestRow
	setForm: React.Dispatch<React.SetStateAction<ObligationRequestRow>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
				<p className="text-xs font-medium text-muted-foreground">Obligation Number</p>
				<p className="text-sm font-semibold text-slate-700">{form.obligationNo}</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.prNo}
					onChange={event => setForm(prev => ({ ...prev, prNo: event.target.value }))}
					placeholder="Purchase Request No."
				/>
				<Input
					value={form.department}
					onChange={event => setForm(prev => ({ ...prev, department: event.target.value }))}
					placeholder="Department"
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.amount}
					onChange={event => setForm(prev => ({ ...prev, amount: event.target.value }))}
					placeholder="Amount"
				/>
				<Input
					type="date"
					value={form.requiredDate}
					onChange={event => setForm(prev => ({ ...prev, requiredDate: event.target.value }))}
				/>
			</div>

			<select
				value={form.status}
				onChange={event => setForm(prev => ({ ...prev, status: event.target.value as ObligationRequestStatus }))}
				className="h-10 w-full rounded-md border bg-background px-3 text-sm"
			>
				<option value="Draft">Draft</option>
				<option value="Submitted">Submitted</option>
				<option value="Approved">Approved</option>
				<option value="Closed">Closed</option>
			</select>

			<Textarea
				value={form.purpose}
				onChange={event => setForm(prev => ({ ...prev, purpose: event.target.value }))}
				rows={5}
				placeholder="Purpose / justification"
			/>
		</div>
	)
}

function ObligationRequestPreview({ form }: { form: ObligationRequestRow }) {
	return (
		<div className="rounded-md border bg-white p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">OBLIGATION REQUEST</h4>
			<p className="mb-4 text-center text-[11px] text-muted-foreground">
				End-user funding request aligned to procurement references
			</p>

			<div className="space-y-1">
				<p>
					<span className="font-semibold">OBR NO.:</span> {form.obligationNo}
				</p>
				<p>
					<span className="font-semibold">PR NO.:</span> {form.prNo || "___"}
				</p>
				<p>
					<span className="font-semibold">DEPARTMENT:</span> {form.department || "___"}
				</p>
				<p>
					<span className="font-semibold">REQUIRED DATE:</span> {form.requiredDate || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {form.status}
				</p>
			</div>

			<div className="mt-4 rounded-md border bg-slate-50 p-3">
				<p className="mb-2 font-semibold">Purpose</p>
				<p className="text-[11px] leading-5 text-slate-700">{form.purpose || "No purpose provided."}</p>
			</div>

			<div className="mt-4 rounded-md border bg-slate-50 p-3">
				<p className="mb-2 font-semibold">Requested Amount</p>
				<p className="text-sm font-semibold text-slate-800">{formatCurrency(form.amount)}</p>
			</div>
		</div>
	)
}

export default function Page() {
	const { value: rows, setValue: setRows, isHydrating, error } = useGamCollectionState({
		moduleKey: "enduser-obligation-requests",
		collectionKey: "rows",
		initialValue: INITIAL_ROWS,
	})
	const [form, setForm] = useState<ObligationRequestRow>(buildEmptyRow())
	const [editForm, setEditForm] = useState<ObligationRequestRow>(buildEmptyRow())
	const [editingId, setEditingId] = useState<string | null>(null)
	const [viewRecord, setViewRecord] = useState<ObligationRequestRow | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<ObligationRequestStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			const needle =
				`${row.obligationNo} ${row.prNo} ${row.department} ${row.purpose}`.toLowerCase()
			const matchesSearch = !search.trim() || needle.includes(search.toLowerCase())
			return matchesStatus && matchesSearch
		})
	}, [rows, search, statusFilter])

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function validateForm(current: ObligationRequestRow) {
		if (!current.department.trim()) return "Department is required."
		if (!current.purpose.trim()) return "Purpose is required."
		return null
	}

	function handleCreate() {
		const validationError = validateForm(form)
		if (validationError) {
			setFormError(validationError)
			return
		}

		setRows(prev => [form, ...prev])
		setForm(buildEmptyRow())
		setFormError(null)
		setIsCreateOpen(false)
	}

	function handleEdit() {
		if (!editingId) return
		const validationError = validateForm(editForm)
		if (validationError) {
			setFormError(validationError)
			return
		}

		setRows(prev => prev.map(row => (row.id === editingId ? editForm : row)))
		setEditingId(null)
		setEditForm(buildEmptyRow())
		setFormError(null)
		setIsEditOpen(false)
	}

	function openEdit(row: ObligationRequestRow) {
		setEditingId(row.id)
		setEditForm(row)
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleDelete(row: ObligationRequestRow) {
		if (!window.confirm(`Delete ${row.obligationNo}?`)) return
		setRows(prev => prev.filter(existing => existing.id !== row.id))
	}

	function updateStatus(row: ObligationRequestRow, status: ObligationRequestStatus) {
		setRows(prev => prev.map(existing => (existing.id === row.id ? { ...existing, status } : existing)))
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Obligation Request"
			onCreate={() => {
				setForm(buildEmptyRow())
				setFormError(null)
				setIsCreateOpen(true)
			}}
			storyTitle="Obligation Request User Stories"
			story="As an End User, I want to prepare and track obligation requests so funding approvals stay linked to purchase requests and upcoming disbursements."
			regulatoryBasis="TOR operational control for procurement-to-finance obligation alignment."
			schemaReference="gam_page_collections (enduser-obligation-requests / rows)"
			schemaColumns={[
				"id",
				"obligationNo",
				"prNo",
				"department",
				"purpose",
				"amount",
				"requiredDate",
				"status",
			]}
			acceptanceChecks={[
				"Metric cards, status tabs, and search appear above the obligation table.",
				"Create and edit actions open a document-style modal with preview.",
				"Rows can advance from draft to submitted to approved from the actions menu.",
			]}
		/>
	)

	return (
		<PsmsModulePage
			title="Obligation Requests"
			description="Prepare and persist obligation requests tied to purchase requests and fund releases."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Requests"
						value={rows.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={rows.filter(row => row.status === "Draft").length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={rows.filter(row => row.status === "Submitted").length}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={rows.filter(row => row.status === "Approved").length}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as ObligationRequestStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: rows.length },
								{ value: "Draft", label: "Draft", count: rows.filter(row => row.status === "Draft").length },
								{ value: "Submitted", label: "Submitted", count: rows.filter(row => row.status === "Submitted").length },
								{ value: "Approved", label: "Approved", count: rows.filter(row => row.status === "Approved").length },
								{ value: "Closed", label: "Closed", count: rows.filter(row => row.status === "Closed").length },
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search obligation number, PR number, department, or purpose"
						/>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">OBR No.</th>
									<th className="px-3 py-2 text-left">PR No.</th>
									<th className="px-3 py-2 text-left">Department / Purpose</th>
									<th className="px-3 py-2 text-right">Amount</th>
									<th className="px-3 py-2 text-left">Required Date</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isHydrating && rows.length === 0 ? (
									<tr>
										<td colSpan={7} className="px-3 py-6 text-center text-sm text-muted-foreground">
											Loading obligation requests...
										</td>
									</tr>
								) : paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={7} className="px-3 py-6 text-center text-sm text-muted-foreground">
											No obligation requests found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.obligationNo}</td>
											<td className="px-3 py-2">{row.prNo || "—"}</td>
											<td className="px-3 py-2">
												<div>{row.department}</div>
												<div className="text-xs text-muted-foreground">{row.purpose}</div>
											</td>
											<td className="px-3 py-2 text-right">{formatCurrency(row.amount)}</td>
											<td className="px-3 py-2">{row.requiredDate}</td>
											<td className="px-3 py-2">
												<span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
													{row.status}
												</span>
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={row}
													onView={setViewRecord}
													onEdit={openEdit}
													onDelete={handleDelete}
													customActions={[
														...(row.status === "Draft"
															? [
																	{
																		label: "Submit",
																		onClick: (target: ObligationRequestRow) =>
																			updateStatus(target, "Submitted"),
																	},
															  ]
															: []),
														...(row.status === "Submitted"
															? [
																	{
																		label: "Approve",
																		onClick: (target: ObligationRequestRow) =>
																			updateStatus(target, "Approved"),
																	},
															  ]
															: []),
														...(row.status === "Approved"
															? [
																	{
																		label: "Close",
																		onClick: (target: ObligationRequestRow) =>
																			updateStatus(target, "Closed"),
																	},
															  ]
															: []),
													]}
												/>
											</td>
										</tr>
									))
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

				{error ? <p className="text-sm text-rose-600">{error}</p> : null}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Obligation Request"
				description="Left is the obligation request form, right is the live document preview."
				createLabel="Create Obligation Request"
				form={<ObligationRequestForm form={form} setForm={setForm} />}
				preview={<ObligationRequestPreview form={form} />}
				onCreate={handleCreate}
				onSaveDraft={handleCreate}
				onReset={() => {
					setForm(buildEmptyRow())
					setFormError(null)
				}}
				error={formError}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={open => {
					setIsEditOpen(open)
					if (!open) {
						setEditingId(null)
						setFormError(null)
					}
				}}
				title="Edit Obligation Request"
				description="Update request details while keeping the document preview in sync."
				createLabel="Save Changes"
				form={<ObligationRequestForm form={editForm} setForm={setEditForm} />}
				preview={<ObligationRequestPreview form={editForm} />}
				onCreate={handleEdit}
				error={formError}
			/>

			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={viewRecord.obligationNo}
					description="Read-only view of the selected obligation request."
					createLabel="Close"
					form={null}
					preview={<ObligationRequestPreview form={viewRecord} />}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
