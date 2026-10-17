"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { useDepartmentsQuery } from "@/features/departments/api/departments.hooks"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useCreateObligationRequestMutation,
	useDeleteObligationRequestMutation,
	useObligationRequestsQuery,
	useSetObligationRequestStatusMutation,
	useUpdateObligationRequestMutation,
} from "@/features/gam/obligation-requests/api/use-obligation-requests"
import { usePurchaseRequestsQuery } from "@/features/gam/purchase-request/api/use-purchase-request"

type ObligationRequestStatus = "Draft" | "Submitted" | "Approved" | "Closed"

type ObligationRequestRow = {
	id: string
	obrNo: string
	prReference: string
	departmentId: string
	department: string
	purpose: string
	amount: string
	requiredDate: string
	status: ObligationRequestStatus
	fiscalYear: string
	createdAt: string
	updatedAt: string
}

type ObligationRequestForm = {
	prReference: string
	departmentId: string
	purpose: string
	amount: string
	requiredDate: string
	status: ObligationRequestStatus
	fiscalYear: string
}

const OBLIGATION_REQUEST_STATUSES: ObligationRequestStatus[] = [
	"Draft",
	"Submitted",
	"Approved",
	"Closed",
]

const EMPTY_FORM: ObligationRequestForm = {
	prReference: "",
	departmentId: "",
	purpose: "",
	amount: "0.00",
	requiredDate: new Date().toISOString().slice(0, 10),
	status: "Draft",
	fiscalYear: String(new Date().getFullYear()),
}

function formatCurrency(value: string) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
		Number(value || 0)
	)
}

function sumPurchaseRequestItems(items: Array<{ quantity: string; unitCost: string }>) {
	return items.reduce(
		(sum, item) => sum + Number(item.quantity || 0) * Number(item.unitCost || 0),
		0
	)
}

function ObligationRequestFormPanel({
	form,
	setForm,
	purchaseRequests,
	departments,
	onSelectPurchaseRequest,
}: {
	form: ObligationRequestForm
	setForm: React.Dispatch<React.SetStateAction<ObligationRequestForm>>
	purchaseRequests: Array<{
		prNo: string
		projectTitle: string
		purpose: string
		items: Array<{ quantity: string; unitCost: string }>
	}>
	departments: Array<{ id: string; name: string }>
	onSelectPurchaseRequest: (prNo: string) => void
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
				<p className="text-muted-foreground text-xs font-medium">Obligation Reference</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<select
					value={form.prReference}
					onChange={event => onSelectPurchaseRequest(event.target.value)}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					<option value="">Select purchase request *</option>
					{purchaseRequests.map(request => (
						<option key={request.prNo} value={request.prNo}>
							{request.prNo} — {request.projectTitle}
						</option>
					))}
				</select>
				<select
					value={form.departmentId}
					onChange={event => setForm(prev => ({ ...prev, departmentId: event.target.value }))}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					<option value="">Select department *</option>
					{departments.map(department => (
						<option key={department.id} value={department.id}>
							{department.name}
						</option>
					))}
				</select>
			</div>

			<div className="grid gap-3 md:grid-cols-3">
				<Input
					type="number"
					step="0.01"
					value={form.amount}
					onChange={event => setForm(prev => ({ ...prev, amount: event.target.value }))}
					placeholder="Amount *"
				/>
				<Input
					type="date"
					value={form.requiredDate}
					onChange={event => setForm(prev => ({ ...prev, requiredDate: event.target.value }))}
				/>
				<Input
					value={form.fiscalYear}
					onChange={event => setForm(prev => ({ ...prev, fiscalYear: event.target.value }))}
					placeholder="Fiscal Year"
				/>
			</div>

			<select
				value={form.status}
				onChange={event =>
					setForm(prev => ({ ...prev, status: event.target.value as ObligationRequestStatus }))
				}
				className="bg-background h-10 w-full rounded-md border px-3 text-sm"
			>
				{OBLIGATION_REQUEST_STATUSES.map(status => (
					<option key={status} value={status}>
						{status}
					</option>
				))}
			</select>

			<Textarea
				value={form.purpose}
				onChange={event => setForm(prev => ({ ...prev, purpose: event.target.value }))}
				rows={5}
				placeholder="Purpose / justification *"
			/>
		</div>
	)
}

function ObligationRequestPreview({
	referenceNumber,
	form,
	departmentName,
}: {
	referenceNumber?: string
	form: ObligationRequestForm
	departmentName: string
}) {
	return (
		<div className="bg-background rounded-md border p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">OBLIGATION REQUEST</h4>
			<p className="text-muted-foreground mb-4 text-center text-[11px]">
				Funding request aligned to a purchase request and departmental need
			</p>

			<div className="space-y-1">
				<p>
					<span className="font-semibold">OBR NO.:</span>{" "}
					{referenceNumber || "Auto-generated on save"}
				</p>
				<p>
					<span className="font-semibold">PR NO.:</span> {form.prReference || "___"}
				</p>
				<p>
					<span className="font-semibold">DEPARTMENT:</span> {departmentName || "___"}
				</p>
				<p>
					<span className="font-semibold">REQUIRED DATE:</span> {form.requiredDate || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {form.status}
				</p>
			</div>

			<div className="bg-muted mt-4 rounded-md border p-3">
				<p className="mb-2 font-semibold">Purpose</p>
				<p className="text-[11px] leading-5 text-slate-700">
					{form.purpose || "No purpose provided."}
				</p>
			</div>

			<div className="bg-muted mt-4 rounded-md border p-3">
				<p className="mb-2 font-semibold">Requested Amount</p>
				<p className="text-sm font-semibold text-slate-800">{formatCurrency(form.amount)}</p>
			</div>
		</div>
	)
}

export default function Page() {
	const query = useObligationRequestsQuery()
	const departmentsQuery = useDepartmentsQuery()
	const purchaseRequestsQuery = usePurchaseRequestsQuery()
	const createMutation = useCreateObligationRequestMutation()
	const updateMutation = useUpdateObligationRequestMutation()
	const deleteMutation = useDeleteObligationRequestMutation()
	const statusMutation = useSetObligationRequestStatusMutation()

	const rows = (query.data ?? []) as ObligationRequestRow[]
	const departments = departmentsQuery.data ?? []
	const purchaseRequests = purchaseRequestsQuery.data ?? []

	const departmentById = useMemo(
		() => new Map(departments.map(department => [department.id, department.name])),
		[departments]
	)

	const purchaseRequestByNo = useMemo(
		() => new Map(purchaseRequests.map(request => [request.prNo, request])),
		[purchaseRequests]
	)

	const [form, setForm] = useState<ObligationRequestForm>(EMPTY_FORM)
	const [editForm, setEditForm] = useState<ObligationRequestForm>(EMPTY_FORM)
	const [editingRecord, setEditingRecord] = useState<ObligationRequestRow | null>(null)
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
			if (statusFilter !== "All" && row.status !== statusFilter) return false
			if (!search.trim()) return true
			const needle = search.toLowerCase()
			const haystack =
				`${row.obrNo} ${row.prReference} ${row.department} ${row.purpose}`.toLowerCase()
			return haystack.includes(needle)
		})
	}, [rows, search, statusFilter])

	const metrics = useMemo(
		() => ({
			total: rows.length,
			draft: rows.filter(row => row.status === "Draft").length,
			submitted: rows.filter(row => row.status === "Submitted").length,
			approved: rows.filter(row => row.status === "Approved").length,
			closed: rows.filter(row => row.status === "Closed").length,
		}),
		[rows]
	)

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function validate(current: ObligationRequestForm) {
		if (!current.prReference.trim()) return "Purchase request reference is required."
		if (!current.departmentId.trim()) return "Department is required."
		if (!current.purpose.trim()) return "Purpose is required."
		if (!Number.isFinite(Number(current.amount)) || Number(current.amount) <= 0) {
			return "Amount must be greater than zero."
		}
		return null
	}

	function resetCreateForm() {
		setForm(EMPTY_FORM)
		setFormError(null)
	}

	function handleSelectPurchaseRequest(
		prNo: string,
		setTarget: React.Dispatch<React.SetStateAction<ObligationRequestForm>>
	) {
		const selected = purchaseRequestByNo.get(prNo)
		setTarget(prev => ({
			...prev,
			prReference: prNo,
			purpose: selected?.purpose ?? prev.purpose,
			amount:
				selected && selected.items.length > 0
					? sumPurchaseRequestItems(selected.items).toFixed(2)
					: prev.amount,
		}))
	}

	async function handleCreate() {
		const validationError = validate(form)
		if (validationError) {
			setFormError(validationError)
			return
		}

		try {
			await createMutation.mutateAsync({
				prReference: form.prReference,
				departmentId: form.departmentId,
				purpose: form.purpose.trim(),
				amount: Number(form.amount).toFixed(2),
				requiredDate: form.requiredDate || undefined,
				status: form.status,
				fiscalYear: form.fiscalYear.trim() || undefined,
			})
			toast.success("Obligation request created.")
			resetCreateForm()
			setIsCreateOpen(false)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create obligation request.")
		}
	}

	function openEdit(record: ObligationRequestRow) {
		setEditingRecord(record)
		setEditForm({
			prReference: record.prReference,
			departmentId: record.departmentId,
			purpose: record.purpose,
			amount: record.amount,
			requiredDate: record.requiredDate,
			status: record.status,
			fiscalYear: record.fiscalYear,
		})
		setFormError(null)
		setIsEditOpen(true)
	}

	async function handleEdit() {
		if (!editingRecord) return
		const validationError = validate(editForm)
		if (validationError) {
			setFormError(validationError)
			return
		}

		try {
			await updateMutation.mutateAsync({
				id: editingRecord.obrNo,
				prReference: editForm.prReference,
				departmentId: editForm.departmentId,
				purpose: editForm.purpose.trim(),
				amount: Number(editForm.amount).toFixed(2),
				requiredDate: editForm.requiredDate || undefined,
				status: editForm.status,
				fiscalYear: editForm.fiscalYear.trim() || undefined,
			})
			toast.success("Obligation request updated.")
			setEditingRecord(null)
			setIsEditOpen(false)
			setFormError(null)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to update obligation request.")
		}
	}

	async function handleDelete(record: ObligationRequestRow) {
		if (!window.confirm(`Delete ${record.obrNo}?`)) return
		try {
			await deleteMutation.mutateAsync({ id: record.obrNo })
			toast.success(`${record.obrNo} deleted.`)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to delete obligation request.")
		}
	}

	async function updateStatus(record: ObligationRequestRow, status: ObligationRequestStatus) {
		try {
			await statusMutation.mutateAsync({ id: record.obrNo, status })
			toast.success(`${record.obrNo} moved to ${status}.`)
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to update obligation request status."
			)
		}
	}

	const isLoading = query.isLoading || departmentsQuery.isLoading || purchaseRequestsQuery.isLoading

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Obligation Request"
			onCreate={() => {
				resetCreateForm()
				setIsCreateOpen(true)
			}}
			storyTitle="Obligation Request User Stories"
			story="As an End User, I want to prepare and track obligation requests so funding approvals stay linked to purchase requests and departmental requirements."
			regulatoryBasis="Procurement Ops T3 requirement for database-backed obligation requests."
			schemaReference="obligation_requests"
			schemaColumns={[
				"obr_no",
				"pr_reference",
				"department_id",
				"purpose",
				"amount",
				"required_date",
				"status",
				"fiscal_year",
			]}
			acceptanceChecks={[
				"Obligation requests load from the database through ORPC hooks.",
				"Create, edit, delete, and lifecycle transitions persist end-to-end.",
				"Department and purchase-request references are selected from shared directories.",
			]}
		/>
	)

	if (isLoading && rows.length === 0) {
		return (
			<PsmsModulePage
				title="Obligation Requests"
				description="Prepare and manage obligation requests tied to purchase requests and departments."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Obligation Requests"
			description="Prepare and manage obligation requests tied to purchase requests and departments."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Requests"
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
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as ObligationRequestStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "Submitted", label: "Submitted", count: metrics.submitted },
								{ value: "Approved", label: "Approved", count: metrics.approved },
								{ value: "Closed", label: "Closed", count: metrics.closed },
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search OBR number, PR number, department, or purpose"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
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
								{paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={7} className="text-muted-foreground px-3 py-6 text-center text-sm">
											No obligation requests found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.obrNo}</td>
											<td className="px-3 py-2">{row.prReference || "—"}</td>
											<td className="px-3 py-2">
												<div>{row.department || "—"}</div>
												<div className="text-muted-foreground text-xs">{row.purpose}</div>
											</td>
											<td className="px-3 py-2 text-right">{formatCurrency(row.amount)}</td>
											<td className="px-3 py-2">{row.requiredDate || "—"}</td>
											<td className="px-3 py-2">
												<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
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
																			void updateStatus(target, "Submitted"),
																	},
																]
															: []),
														...(row.status === "Submitted"
															? [
																	{
																		label: "Approve",
																		onClick: (target: ObligationRequestRow) =>
																			void updateStatus(target, "Approved"),
																	},
																]
															: []),
														...(row.status === "Approved"
															? [
																	{
																		label: "Close",
																		onClick: (target: ObligationRequestRow) =>
																			void updateStatus(target, "Closed"),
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

				{query.error ? (
					<p className="text-sm text-rose-600 dark:text-rose-400">
						Failed to load obligation requests.
					</p>
				) : null}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Obligation Request"
				description="Left is the obligation-request form, right is the live document preview."
				createLabel="Create Obligation Request"
				form={
					<ObligationRequestFormPanel
						form={form}
						setForm={setForm}
						purchaseRequests={purchaseRequests}
						departments={departments}
						onSelectPurchaseRequest={prNo => handleSelectPurchaseRequest(prNo, setForm)}
					/>
				}
				preview={
					<ObligationRequestPreview
						form={form}
						departmentName={departmentById.get(form.departmentId) ?? ""}
					/>
				}
				onCreate={handleCreate}
				onReset={resetCreateForm}
				error={formError}
				isLoading={createMutation.isPending}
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
				title="Edit Obligation Request"
				description="Update request details while keeping the document preview in sync."
				createLabel="Save Changes"
				form={
					<ObligationRequestFormPanel
						form={editForm}
						setForm={setEditForm}
						purchaseRequests={purchaseRequests}
						departments={departments}
						onSelectPurchaseRequest={prNo => handleSelectPurchaseRequest(prNo, setEditForm)}
					/>
				}
				preview={
					<ObligationRequestPreview
						referenceNumber={editingRecord?.obrNo}
						form={editForm}
						departmentName={departmentById.get(editForm.departmentId) ?? ""}
					/>
				}
				onCreate={handleEdit}
				error={formError}
				isLoading={updateMutation.isPending}
			/>

			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={viewRecord.obrNo}
					description="Read-only view of the selected obligation request."
					createLabel="Close"
					form={null}
					preview={
						<ObligationRequestPreview
							referenceNumber={viewRecord.obrNo}
							form={{
								prReference: viewRecord.prReference,
								departmentId: viewRecord.departmentId,
								purpose: viewRecord.purpose,
								amount: viewRecord.amount,
								requiredDate: viewRecord.requiredDate,
								status: viewRecord.status,
								fiscalYear: viewRecord.fiscalYear,
							}}
							departmentName={viewRecord.department}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
