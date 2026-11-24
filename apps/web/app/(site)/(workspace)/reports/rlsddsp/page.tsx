"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { RlsddspPreview } from "@/features/gam/components/rlsddsp-preview"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useCreateRlsddspReportMutation,
	useDeleteRlsddspReportMutation,
	useRlsddspReportsQuery,
	useUpdateRlsddspReportMutation,
} from "@/features/gam/rlsddsp-reports/api/use-rlsddsp-reports"
import {
	linkIssuedReportToWorkflowCollections,
	type IssuedWorkflowCollectionRow,
	type WorkflowNotification,
} from "@/features/gam/workflows/report-linking"

type RlsddspStatus = "Draft" | "Submitted" | "Approved"
type ModalMode = "create" | "view" | "edit"

const EMPTY_FORM = {
	entityName: "",
	fundCluster: "",
	departmentOffice: "",
	accountableOfficer: "",
	designation: "",
	policeNotified: "No",
	policeStation: "",
	policeNotifiedDate: "",
	rlsddspDate: "",
	icsNo: "",
	icsDate: "",
	statusOfProperty: "",
	propertyNo: "",
	description: "",
	acquisitionCost: "0",
	circumstances: "",
	accountableOfficerSignature: "",
	accountableOfficerDate: "",
	governmentIssuedId: "",
	idNo: "",
	idDateIssued: "",
	immediateSupervisorSignature: "",
	immediateSupervisorDate: "",
	swornDate: "",
	docNo: "",
	pageNo: "",
	bookNo: "",
	seriesOf: "",
	notaryPublic: "",
}

type FormState = typeof EMPTY_FORM

function formatDateTime(value: string) {
	if (!value) return ""
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function sliceDate(value?: string) {
	return value ? value.slice(0, 10) : ""
}

export default function Page() {
	const searchParams = useSearchParams()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const query = useRlsddspReportsQuery()
	const createMutation = useCreateRlsddspReportMutation()
	const updateMutation = useUpdateRlsddspReportMutation()
	const deleteMutation = useDeleteRlsddspReportMutation()
	const { setValue: setSupplyIssuedRows } = useGamCollectionState<IssuedWorkflowCollectionRow[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setEnduserIssuedRows } = useGamCollectionState<IssuedWorkflowCollectionRow[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<WorkflowNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})

	const records = query.data ?? []
	type RecordItem = (typeof records)[number]

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RlsddspStatus | "All">("All")
	const [isModalOpen, setIsModalOpen] = useState(false)
	const [modalMode, setModalMode] = useState<ModalMode>("create")
	const [selectedRecord, setSelectedRecord] = useState<RecordItem | null>(null)
	const [activeTab, setActiveTab] = useState("general")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [form, setForm] = useState<FormState>({ ...EMPTY_FORM })
	const [formError, setFormError] = useState<string | null>(null)
	const handledLaunchRef = useRef<string | null>(null)

	const launchPayload = useMemo(() => {
		if (searchParams.get("openCreate") !== "1") return null
		const get = (key: string) => (searchParams.get(key) ?? "").trim()
		const launchId = get("launchId") || searchParams.toString()
		const reportDate = get("reportDate") || new Date().toISOString().slice(0, 10)
		const actionType = get("actionType")
		const statusOfProperty =
			get("statusOfProperty") ||
			(actionType === "lost" ? "Lost" : actionType === "damaged" ? "Damaged" : "")
		return {
			launchId,
			issuedItemId: get("issuedItemId"),
			reportDate,
			entityName: get("entityName"),
			fundCluster: get("fundCluster"),
			departmentOffice: get("departmentOffice"),
			accountableOfficer: get("requestedByName"),
			designation: "End User",
			statusOfProperty,
			propertyNo: get("stockNo"),
			description: get("description"),
			icsNo: get("icsNo"),
			issuedBy: get("issuedBy"),
			risNo: get("risNo"),
		}
	}, [searchParams])

	function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
		setForm(prev => ({ ...prev, [key]: value }))
	}

	useEffect(() => {
		if (!launchPayload) return
		if (handledLaunchRef.current === launchPayload.launchId) return
		setForm({
			...EMPTY_FORM,
			entityName: launchPayload.entityName,
			fundCluster: launchPayload.fundCluster,
			departmentOffice: launchPayload.departmentOffice,
			accountableOfficer: launchPayload.accountableOfficer,
			designation: launchPayload.designation,
			policeNotified: "No",
			policeNotifiedDate: launchPayload.reportDate,
			rlsddspDate: launchPayload.reportDate,
			icsNo: launchPayload.icsNo,
			icsDate: launchPayload.reportDate,
			statusOfProperty: launchPayload.statusOfProperty,
			propertyNo: launchPayload.propertyNo,
			description: launchPayload.description,
			acquisitionCost: "0",
			circumstances: launchPayload.risNo
				? `Raised from issued item ${launchPayload.risNo} (${launchPayload.statusOfProperty || "incident"}).`
				: "Raised from issued item incident.",
			accountableOfficerSignature: launchPayload.accountableOfficer,
			accountableOfficerDate: launchPayload.reportDate,
			immediateSupervisorSignature: launchPayload.issuedBy,
			immediateSupervisorDate: launchPayload.reportDate,
			swornDate: launchPayload.reportDate,
			idDateIssued: launchPayload.reportDate,
		})
		setFormError(null)
		setActiveTab("general")
		setSelectedRecord(null)
		setModalMode("create")
		setIsModalOpen(true)
		handledLaunchRef.current = launchPayload.launchId
	}, [launchPayload])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text =
				`${record.rlsddspNo} ${record.entityName} ${record.accountableOfficer} ${record.departmentOffice}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const metrics = useMemo(
		() => ({
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			submitted: records.filter(r => r.status === "Submitted").length,
			approved: records.filter(r => r.status === "Approved").length,
		}),
		[records]
	)

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function openCreateModal() {
		setForm({ ...EMPTY_FORM })
		setFormError(null)
		setActiveTab("general")
		setSelectedRecord(null)
		setModalMode("create")
		setIsModalOpen(true)
	}

	function openViewModal(record: RecordItem) {
		setSelectedRecord(record)
		setModalMode("view")
		setIsModalOpen(true)
	}

	function openEditModal(record: RecordItem) {
		setSelectedRecord(record)
		setForm({
			entityName: record.entityName ?? "",
			fundCluster: record.fundCluster ?? "",
			departmentOffice: record.departmentOffice ?? "",
			accountableOfficer: record.accountableOfficer ?? "",
			designation: record.designation ?? "",
			policeNotified: record.policeNotified ?? "No",
			policeStation: record.policeStation ?? "",
			policeNotifiedDate: sliceDate(record.policeNotifiedDate),
			rlsddspDate: sliceDate(record.rlsddspDate),
			icsNo: record.icsNo ?? "",
			icsDate: sliceDate(record.icsDate),
			statusOfProperty: record.statusOfProperty ?? "",
			propertyNo: record.propertyNo ?? "",
			description: record.description ?? "",
			acquisitionCost: record.acquisitionCost ?? "0",
			circumstances: record.circumstances ?? "",
			accountableOfficerSignature: record.accountableOfficerSignature ?? "",
			accountableOfficerDate: sliceDate(record.accountableOfficerDate),
			governmentIssuedId: record.governmentIssuedId ?? "",
			idNo: record.idNo ?? "",
			idDateIssued: sliceDate(record.idDateIssued),
			immediateSupervisorSignature: record.immediateSupervisorSignature ?? "",
			immediateSupervisorDate: sliceDate(record.immediateSupervisorDate),
			swornDate: sliceDate(record.swornDate),
			docNo: record.docNo ?? "",
			pageNo: record.pageNo ?? "",
			bookNo: record.bookNo ?? "",
			seriesOf: record.seriesOf ?? "",
			notaryPublic: record.notaryPublic ?? "",
		})
		setFormError(null)
		setActiveTab("general")
		setModalMode("edit")
		setIsModalOpen(true)
	}

	function resetForm() {
		setForm({ ...EMPTY_FORM })
		setFormError(null)
		setActiveTab("general")
	}

	function buildPayload() {
		return {
			entityName: form.entityName.trim() || undefined,
			fundCluster: form.fundCluster.trim() || undefined,
			departmentOffice: form.departmentOffice.trim() || undefined,
			accountableOfficer: form.accountableOfficer.trim() || undefined,
			designation: form.designation.trim() || undefined,
			policeNotified: form.policeNotified || undefined,
			policeStation: form.policeStation.trim() || undefined,
			policeNotifiedDate: form.policeNotifiedDate || undefined,
			rlsddspDate: form.rlsddspDate || undefined,
			icsNo: form.icsNo.trim() || undefined,
			icsDate: form.icsDate || undefined,
			statusOfProperty: form.statusOfProperty || undefined,
			propertyNo: form.propertyNo.trim() || undefined,
			description: form.description.trim() || undefined,
			acquisitionCost: form.acquisitionCost || undefined,
			circumstances: form.circumstances.trim() || undefined,
			accountableOfficerSignature: form.accountableOfficerSignature.trim() || undefined,
			accountableOfficerDate: form.accountableOfficerDate || undefined,
			governmentIssuedId: form.governmentIssuedId.trim() || undefined,
			idNo: form.idNo.trim() || undefined,
			idDateIssued: form.idDateIssued || undefined,
			immediateSupervisorSignature: form.immediateSupervisorSignature.trim() || undefined,
			immediateSupervisorDate: form.immediateSupervisorDate || undefined,
			swornDate: form.swornDate || undefined,
			docNo: form.docNo.trim() || undefined,
			pageNo: form.pageNo.trim() || undefined,
			bookNo: form.bookNo.trim() || undefined,
			seriesOf: form.seriesOf.trim() || undefined,
			notaryPublic: form.notaryPublic.trim() || undefined,
		}
	}

	async function createRecord() {
		setFormError(null)
		if (!form.entityName.trim() || !form.fundCluster.trim()) {
			setFormError("Entity Name and Fund Cluster are required.")
			setActiveTab("general")
			return false
		}
		try {
			const created = await createMutation.mutateAsync(buildPayload())
			if (launchPayload?.issuedItemId) {
				const reportNo =
					(typeof created === "object" && created && "rlsddspNo" in created
						? String((created as { rlsddspNo?: unknown }).rlsddspNo ?? "")
						: "") || `RLSDDSP-${new Date().toISOString().slice(0, 10)}`
				linkIssuedReportToWorkflowCollections({
					issuedItemId: launchPayload.issuedItemId,
					reportCode: "RLSDDSP",
					reportNo,
					setSupplyIssuedRows,
					setEnduserIssuedRows,
					setNotifications,
				})
			}
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to save. Please try again."))
			return false
		}
	}

	async function updateRecord() {
		if (!selectedRecord) return false
		setFormError(null)
		if (!form.entityName.trim() || !form.fundCluster.trim()) {
			setFormError("Entity Name and Fund Cluster are required.")
			setActiveTab("general")
			return false
		}
		try {
			await updateMutation.mutateAsync({ id: selectedRecord.rlsddspNo, ...buildPayload() })
			return true
		} catch (error) {
			setFormError(getApiErrorMessage(error, "Failed to update. Please try again."))
			return false
		}
	}

	async function updateStatus(rlsddspNo: string, status: RlsddspStatus) {
		try {
			await updateMutation.mutateAsync({ id: rlsddspNo, status })
		} catch {
			/* silent */
		}
	}

	async function deleteRecord(rlsddspNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: rlsddspNo })
		} catch {
			/* silent */
		}
	}

	const inputCls = "w-full rounded-md border px-3 py-2 text-sm"
	const inputSmCls = "w-full rounded-md border px-3 py-1.5 text-sm"

	const formPane = (
		<Tabs value={activeTab} onValueChange={setActiveTab}>
			<TabsList className="grid w-full grid-cols-3">
				<TabsTrigger value="general">General Info</TabsTrigger>
				<TabsTrigger value="property">Property</TabsTrigger>
				<TabsTrigger value="certification">Certification</TabsTrigger>
			</TabsList>

			{/* ── Tab 1: General Info ── */}
			<TabsContent value="general" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
					<p className="text-muted-foreground text-xs font-medium">RLSDDSP Number</p>
					<p className="text-sm text-slate-600 italic dark:text-slate-300">
						{modalMode === "edit" && selectedRecord
							? selectedRecord.rlsddspNo
							: "Auto-generated on save"}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<StepperTabs
						value={statusFilter}
						onValueChange={value => setStatusFilter(value as RlsddspStatus | "All")}
						items={[
							{ value: "All", label: "All", count: metrics.total },
							{ value: "Draft", label: "Draft", count: metrics.draft },
							{ value: "Submitted", label: "Submitted", count: metrics.submitted },
							{ value: "Approved", label: "Approved", count: metrics.approved },
						]}
					/>
					<input
						value={form.entityName}
						onChange={e => setField("entityName", e.target.value)}
						placeholder="Entity Name *"
						className={inputCls}
					/>
					<input
						value={form.fundCluster}
						onChange={e => setField("fundCluster", e.target.value)}
						placeholder="Fund Cluster *"
						className={inputCls}
					/>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Section 1 — Identification
					</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Department/Office
							</label>
							<input
								value={form.departmentOffice}
								onChange={e => setField("departmentOffice", e.target.value)}
								placeholder="Department/Office"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Accountable Officer
							</label>
							<input
								value={form.accountableOfficer}
								onChange={e => setField("accountableOfficer", e.target.value)}
								placeholder="Full name"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Designation</label>
							<input
								value={form.designation}
								onChange={e => setField("designation", e.target.value)}
								placeholder="Designation"
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Police Notified</label>
							<select
								value={form.policeNotified}
								onChange={e => setField("policeNotified", e.target.value)}
								className={inputSmCls}
							>
								<option value="Yes">Yes</option>
								<option value="No">No</option>
							</select>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Police Station</label>
							<input
								value={form.policeStation}
								onChange={e => setField("policeStation", e.target.value)}
								placeholder="Police Station"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Date Reported to Police
							</label>
							<input
								type="date"
								value={form.policeNotifiedDate}
								onChange={e => setField("policeNotifiedDate", e.target.value)}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">RLSDDSP Date</label>
							<input
								type="date"
								value={form.rlsddspDate}
								onChange={e => setField("rlsddspDate", e.target.value)}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">ICS No.</label>
							<input
								value={form.icsNo}
								onChange={e => setField("icsNo", e.target.value)}
								placeholder="ICS No."
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">ICS Date</label>
							<input
								type="date"
								value={form.icsDate}
								onChange={e => setField("icsDate", e.target.value)}
								className={inputSmCls}
							/>
						</div>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Section 2 — Status of Property
					</p>
					<div className="flex flex-wrap gap-6">
						{(["Lost", "Stolen", "Damaged", "Destroyed"] as const).map(s => (
							<label key={s} className="flex cursor-pointer items-center gap-2 text-sm">
								<input
									type="radio"
									name="statusOfProperty"
									value={s}
									checked={form.statusOfProperty === s}
									onChange={() => setField("statusOfProperty", s)}
									className="accent-primary"
								/>
								{s}
							</label>
						))}
					</div>
				</div>
			</TabsContent>

			{/* ── Tab 2: Property & Circumstances ── */}
			<TabsContent value="property" className="mt-4 space-y-3">
				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Section 3 — Property Details
					</p>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Property No.</label>
							<input
								value={form.propertyNo}
								onChange={e => setField("propertyNo", e.target.value)}
								placeholder="Property No."
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Acquisition Cost</label>
							<input
								type="number"
								min={0}
								step="0.01"
								value={form.acquisitionCost}
								onChange={e => setField("acquisitionCost", e.target.value)}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div>
						<label className="text-muted-foreground mb-0.5 block text-xs">Description</label>
						<textarea
							value={form.description}
							onChange={e => setField("description", e.target.value)}
							rows={3}
							placeholder="Item description"
							className="w-full resize-none rounded-md border px-3 py-1.5 text-sm"
						/>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Section 4 — Circumstances
					</p>
					<textarea
						value={form.circumstances}
						onChange={e => setField("circumstances", e.target.value)}
						rows={6}
						placeholder="Describe the circumstances of loss, theft, damage, or destruction..."
						className="w-full resize-none rounded-md border px-3 py-1.5 text-sm"
					/>
				</div>
			</TabsContent>

			{/* ── Tab 3: Certification ── */}
			<TabsContent value="certification" className="mt-4 space-y-3">
				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Section 5 — Certify (Accountable Officer)
					</p>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Signature Over Printed Name
							</label>
							<input
								value={form.accountableOfficerSignature}
								onChange={e => setField("accountableOfficerSignature", e.target.value)}
								placeholder="Full name / signature"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date</label>
							<input
								type="date"
								value={form.accountableOfficerDate}
								onChange={e => setField("accountableOfficerDate", e.target.value)}
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Government Issued ID
							</label>
							<input
								value={form.governmentIssuedId}
								onChange={e => setField("governmentIssuedId", e.target.value)}
								placeholder="ID type (e.g. Passport)"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">ID No.</label>
							<input
								value={form.idNo}
								onChange={e => setField("idNo", e.target.value)}
								placeholder="ID number"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date Issued</label>
							<input
								type="date"
								value={form.idDateIssued}
								onChange={e => setField("idDateIssued", e.target.value)}
								className={inputSmCls}
							/>
						</div>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Noted by (Immediate Supervisor)
					</p>
					<div className="grid gap-2 md:grid-cols-2">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">
								Signature Over Printed Name
							</label>
							<input
								value={form.immediateSupervisorSignature}
								onChange={e => setField("immediateSupervisorSignature", e.target.value)}
								placeholder="Full name / signature"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Date</label>
							<input
								type="date"
								value={form.immediateSupervisorDate}
								onChange={e => setField("immediateSupervisorDate", e.target.value)}
								className={inputSmCls}
							/>
						</div>
					</div>
				</div>

				<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
					<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Section 6 — Notarial Details
					</p>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Sworn Date</label>
							<input
								type="date"
								value={form.swornDate}
								onChange={e => setField("swornDate", e.target.value)}
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Doc No.</label>
							<input
								value={form.docNo}
								onChange={e => setField("docNo", e.target.value)}
								placeholder="Doc No."
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Page No.</label>
							<input
								value={form.pageNo}
								onChange={e => setField("pageNo", e.target.value)}
								placeholder="Page No."
								className={inputSmCls}
							/>
						</div>
					</div>
					<div className="grid gap-2 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Book No.</label>
							<input
								value={form.bookNo}
								onChange={e => setField("bookNo", e.target.value)}
								placeholder="Book No."
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Series of</label>
							<input
								value={form.seriesOf}
								onChange={e => setField("seriesOf", e.target.value)}
								placeholder="Series of"
								className={inputSmCls}
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-0.5 block text-xs">Notary Public</label>
							<input
								value={form.notaryPublic}
								onChange={e => setField("notaryPublic", e.target.value)}
								placeholder="Notary Public"
								className={inputSmCls}
							/>
						</div>
					</div>
				</div>
			</TabsContent>
		</Tabs>
	)

	function makePreviewProps(src: FormState | RecordItem) {
		return {
			rlsddspNo: "rlsddspNo" in src ? src.rlsddspNo : "Auto-generated",
			entityName: src.entityName ?? "",
			fundCluster: src.fundCluster ?? "",
			departmentOffice: src.departmentOffice ?? "",
			accountableOfficer: src.accountableOfficer ?? "",
			designation: src.designation ?? "",
			policeNotified: src.policeNotified ?? "",
			policeStation: src.policeStation ?? "",
			policeNotifiedDate: src.policeNotifiedDate ?? "",
			rlsddspDate: src.rlsddspDate ?? "",
			icsNo: src.icsNo ?? "",
			icsDate: src.icsDate ?? "",
			statusOfProperty: src.statusOfProperty ?? "",
			propertyNo: src.propertyNo ?? "",
			description: src.description ?? "",
			acquisitionCost: src.acquisitionCost ?? "0",
			circumstances: src.circumstances ?? "",
			accountableOfficerSignature: src.accountableOfficerSignature ?? "",
			accountableOfficerDate: src.accountableOfficerDate ?? "",
			governmentIssuedId: src.governmentIssuedId ?? "",
			idNo: src.idNo ?? "",
			idDateIssued: src.idDateIssued ?? "",
			immediateSupervisorSignature: src.immediateSupervisorSignature ?? "",
			immediateSupervisorDate: src.immediateSupervisorDate ?? "",
			swornDate: src.swornDate ?? "",
			docNo: src.docNo ?? "",
			pageNo: src.pageNo ?? "",
			bookNo: src.bookNo ?? "",
			seriesOf: src.seriesOf ?? "",
			notaryPublic: src.notaryPublic ?? "",
		}
	}

	const previewForForm = <RlsddspPreview {...makePreviewProps(form)} />
	const previewForView = selectedRecord ? (
		<RlsddspPreview {...makePreviewProps(selectedRecord)} />
	) : null

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create RLSDDSP"
			onCreate={openCreateModal}
			storyTitle="Report of Lost, Stolen, Damaged or Destroyed Semi-Expendable Property"
			story="As an Accountable Officer, I want to file an RLSDDSP when semi-expendable property under my custody is lost, stolen, damaged, or destroyed so that the incident is properly documented and auditable."
			regulatoryBasis="COA GAM prescribed RLSDDSP form for reporting loss/damage of semi-expendable property."
			schemaTables={[
				{
					name: "rlsddsp_reports",
					columns: [
						"id",
						"rlsddspNo",
						"entityName",
						"fundCluster",
						"departmentOffice",
						"accountableOfficer",
						"designation",
						"policeNotified",
						"policeStation",
						"policeNotifiedDate",
						"rlsddspDate",
						"icsNo",
						"icsDate",
						"statusOfProperty",
						"propertyNo",
						"description",
						"acquisitionCost",
						"circumstances",
						"accountableOfficerSignature",
						"accountableOfficerDate",
						"governmentIssuedId",
						"idNo",
						"idDateIssued",
						"immediateSupervisorSignature",
						"immediateSupervisorDate",
						"swornDate",
						"docNo",
						"pageNo",
						"bookNo",
						"seriesOf",
						"notaryPublic",
						"status",
					],
				},
			]}
			acceptanceChecks={[
				"All 6 sections of the RLSDDSP form are captured (Identification, Status, Property, Circumstances, Certification, Notarial).",
				"Status of Property radio selection (Lost/Stolen/Damaged/Destroyed) is persisted and shown on the preview.",
				"Document preview matches official RLSDDSP layout.",
				"Records are persisted to database on save.",
			]}
		/>
	)

	if (query.isLoading || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Report of Lost, Stolen, Damaged or Destroyed Semi-Expendable Property (RLSDDSP)"
				description="Manage RLSDDSP reports for lost, stolen, damaged, or destroyed semi-expendable property."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/reports/rlsddsp")) {
		return (
			<PsmsModulePage
				title="Report on Losses, Damages and Shortages of Semi-Expendable Property (RLSDDSP)"
				description="Capture and certify loss, damage, and shortage incidents for semi-expendable property."
				headerChildren={headerContent}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property and system-admin accounts can create RLSDDSP reports.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Report of Lost, Stolen, Damaged or Destroyed Semi-Expendable Property (RLSDDSP)"
			description="Manage RLSDDSP reports for lost, stolen, damaged, or destroyed semi-expendable property."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total"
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
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search RLSDDSP No., entity, officer..."
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RLSDDSP No.</th>
									<th className="px-3 py-2 text-left">Entity / Fund Cluster</th>
									<th className="px-3 py-2 text-left">Accountable Officer</th>
									<th className="px-3 py-2 text-left">Property Status</th>
									<th className="px-3 py-2 text-right">Acq. Cost</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.rlsddspNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.entityName}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.accountableOfficer}</p>
											<p>{record.designation}</p>
										</td>
										<td className="px-3 py-2">
											{record.statusOfProperty ? (
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
														record.statusOfProperty === "Lost"
															? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300"
															: record.statusOfProperty === "Stolen"
																? "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300"
																: record.statusOfProperty === "Damaged"
																	? "bg-yellow-100 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-300"
																	: "dark:bg-muted/65 bg-gray-100 text-gray-700 dark:text-slate-300"
													}`}
												>
													{record.statusOfProperty}
												</span>
											) : (
												<span className="text-muted-foreground text-xs">—</span>
											)}
										</td>
										<td className="px-3 py-2 text-right text-xs">
											{Number(record.acquisitionCost ?? "0").toLocaleString("en-PH", {
												minimumFractionDigits: 2,
											})}
										</td>
										<td className="px-3 py-2">
											<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={target => openViewModal(target)}
												onEdit={target => openEditModal(target)}
												onDelete={target => {
													void deleteRecord(target.rlsddspNo)
												}}
												customActions={[
													{
														label: "Submit",
														onClick: target => {
															void updateStatus(target.rlsddspNo, "Submitted")
														},
													},
													{
														label: "Approve",
														onClick: target => {
															void updateStatus(target.rlsddspNo, "Approved")
														},
													},
												]}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={7}>
											No RLSDDSP records found.
										</td>
									</tr>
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
			</div>

			<CreateRecordModal
				open={isModalOpen}
				onOpenChange={setIsModalOpen}
				title={
					modalMode === "create"
						? "Add RLSDDSP Record"
						: modalMode === "edit"
							? "Edit RLSDDSP Record"
							: "View RLSDDSP Record"
				}
				description={
					modalMode === "view"
						? "View document details below."
						: "Fill in all sections. Live preview updates on the right."
				}
				createLabel={
					modalMode === "create"
						? "Create RLSDDSP"
						: modalMode === "edit"
							? "Update RLSDDSP"
							: "Close"
				}
				onReset={modalMode !== "view" ? resetForm : undefined}
				error={formError}
				loading={modalMode === "edit" ? updateMutation.isPending : createMutation.isPending}
				viewMode={modalMode === "view"}
				showActions={modalMode === "view"}
				onApprove={
					selectedRecord && modalMode === "view"
						? () => {
								void updateStatus(selectedRecord.rlsddspNo, "Approved")
							}
						: undefined
				}
				onCreate={async () => {
					if (modalMode === "view") {
						setIsModalOpen(false)
						return
					}
					if (modalMode === "edit") {
						const ok = await updateRecord()
						if (ok) setIsModalOpen(false)
						return
					}
					const ok = await createRecord()
					if (ok) setIsModalOpen(false)
				}}
				form={formPane}
				preview={modalMode === "view" ? previewForView : previewForForm}
			/>
		</PsmsModulePage>
	)
}
