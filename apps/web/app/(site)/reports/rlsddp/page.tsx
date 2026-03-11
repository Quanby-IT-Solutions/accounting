"use client"

import { useEffect, useMemo, useState } from "react"
import { Alert02Icon, CheckmarkCircle02Icon, Shield01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type RlsddpStatus = "Filed" | "Under Evaluation" | "Recommended" | "Closed"
type IncidentType = "Lost" | "Stolen" | "Damaged" | "Destroyed"

type RlsddpRecord = {
	id: string
	incidentType: IncidentType
	propertyNo: string
	propertyName: string
	incidentDate: string
	location: string
	accountableOfficer: string
	narrative: string
	attachments: string[]
	status: RlsddpStatus
	flaggedProperty: boolean
	resolution?: string
	updatedAt: string
	updatedBy: string
}

const INITIAL_RECORDS: RlsddpRecord[] = [
	{
		id: "RLSDDP-2026-0003",
		incidentType: "Damaged",
		propertyNo: "PPE-OE-2024-003",
		propertyName: "Photocopier Machine",
		incidentDate: "2026-02-12",
		location: "Finance Office",
		accountableOfficer: "Ricardo B. Santos",
		narrative: "Paper feeder motor failed during operation.",
		attachments: ["incident-report.pdf", "photo-1.jpg"],
		status: "Under Evaluation",
		flaggedProperty: true,
		updatedAt: "2026-02-13T08:35:00",
		updatedBy: "property.custodian",
	},
	{
		id: "RLSDDP-2026-0002",
		incidentType: "Lost",
		propertyNo: "PPE-IT-2024-017",
		propertyName: "Laptop Computer",
		incidentDate: "2026-01-30",
		location: "Client Site",
		accountableOfficer: "Jennifer A. Fernandez",
		narrative: "Declared missing after site return.",
		attachments: ["incident-report.pdf", "investigation-note.docx"],
		status: "Recommended",
		flaggedProperty: true,
		updatedAt: "2026-02-02T10:10:00",
		updatedBy: "inspection.committee",
	},
]

function buildId(index: number) {
	return `RLSDDP-2026-${String(index).padStart(4, "0")}`
}

function statusClassName(status: RlsddpStatus) {
	if (status === "Closed") return "bg-emerald-100 text-emerald-700"
	if (status === "Recommended") return "bg-violet-100 text-violet-700"
	if (status === "Under Evaluation") return "bg-blue-100 text-blue-700"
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
	const { value: records, setValue: setRecords } = useGamCollectionState<RlsddpRecord[]>({
		moduleKey: "reports-rlsddp",
		collectionKey: "records",
		initialValue: INITIAL_RECORDS,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RlsddpStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [closeResolution, setCloseResolution] = useState("")
	const [form, setForm] = useState({
		incidentType: "Damaged" as IncidentType,
		propertyNo: "",
		propertyName: "",
		incidentDate: "",
		location: "",
		accountableOfficer: "",
		narrative: "",
		attachmentsCsv: "",
	})

	const filtered = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text = `${record.id} ${record.propertyNo} ${record.propertyName} ${record.accountableOfficer} ${record.location}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const metrics = useMemo(() => {
		return {
			open: records.filter(record => record.status !== "Closed").length,
			flagged: records.filter(record => record.flaggedProperty).length,
			closed: records.filter(record => record.status === "Closed").length,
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
			incidentType: "Damaged",
			propertyNo: "",
			propertyName: "",
			incidentDate: "",
			location: "",
			accountableOfficer: "",
			narrative: "",
			attachmentsCsv: "",
		})
	}

	function fileIncident() {
		setError(null)
		if (
			form.propertyNo.trim().length === 0 ||
			form.propertyName.trim().length === 0 ||
			form.incidentDate.trim().length === 0 ||
			form.location.trim().length === 0 ||
			form.accountableOfficer.trim().length === 0 ||
			form.narrative.trim().length < 10
		) {
			setError("Complete all required fields. Narrative must be at least 10 characters.")
			return false
		}

		const attachments = form.attachmentsCsv
			.split(",")
			.map(item => item.trim())
			.filter(Boolean)

		if (attachments.length === 0) {
			setError("At least one attachment reference is required for filing.")
			return false
		}

		setRecords(prev => [
			{
				id: buildId(prev.length + 1),
				incidentType: form.incidentType,
				propertyNo: form.propertyNo.trim(),
				propertyName: form.propertyName.trim(),
				incidentDate: form.incidentDate,
				location: form.location.trim(),
				accountableOfficer: form.accountableOfficer.trim(),
				narrative: form.narrative.trim(),
				attachments,
				status: "Filed",
				flaggedProperty: true,
				updatedAt: new Date().toISOString(),
				updatedBy: "accountable.officer",
			},
			...prev,
		])
		resetForm()

		return true
	}

	function updateStatus(id: string, nextStatus: RlsddpStatus) {
		setError(null)

		if (nextStatus === "Closed" && closeResolution.trim().length < 10) {
			setError("Closing a case requires a resolution note (at least 10 characters).")
			return
		}

		setRecords(prev =>
			prev.map(record => {
				if (record.id !== id) return record
				const closed = nextStatus === "Closed"
				return {
					...record,
					status: nextStatus,
					flaggedProperty: !closed,
					resolution: closed ? closeResolution.trim() : record.resolution,
					updatedAt: new Date().toISOString(),
					updatedBy: closed ? "property.head" : "inspection.committee",
				}
			}),
		)
	}

	return (
		<PsmsModulePage
			title="RLSDDP"
			description="Incident reporting workbench for lost, stolen, damaged, or destroyed property with routing lifecycle and flagged-asset control."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create RLSDDP"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="RLSDDP User Stories"
					story="As an Accountable Officer, I want to file RLSDDP incidents so property cases are routed, tracked, and resolved with complete audit evidence."
					regulatoryBasis="GAM Volume II prescribed RLSDDP report."
					acceptanceChecks={[
						"Search and status filter controls are placed above the incidents table.",
						"Open incidents keep linked properties flagged.",
						"Create flow opens in modal with right-side document preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="psms-stats-grid grid gap-3 md:grid-cols-3">
						<ModuleMetricCard
							label="Open Cases"
							value={metrics.open}
							icon={<HugeiconsIcon icon={Alert02Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Flagged Properties"
							value={metrics.flagged}
							icon={<HugeiconsIcon icon={Shield01Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Closed Cases"
							value={metrics.closed}
							icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						/>
					</div>
					<p className="mt-3 text-xs text-muted-foreground">
						Open RLSDDP incidents keep property records flagged to prevent unauthorized disposal/transfer.
					</p>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Search case, property, officer"
						/>
						<select
							value={statusFilter}
							onChange={event => setStatusFilter(event.target.value as RlsddpStatus | "All")}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All statuses</option>
							<option value="Filed">Filed</option>
							<option value="Under Evaluation">Under Evaluation</option>
							<option value="Recommended">Recommended</option>
							<option value="Closed">Closed</option>
						</select>
						<input
							value={closeResolution}
							onChange={event => setCloseResolution(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Resolution note (for close)"
						/>
					</div>

					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Case No.</th>
									<th className="px-3 py-2 text-left">Property</th>
									<th className="px-3 py-2 text-left">Incident</th>
									<th className="px-3 py-2 text-left">Attachments</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Trail</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginated.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">{record.id}</td>
										<td className="px-3 py-2">
											<p>{record.propertyName}</p>
											<p className="text-xs text-muted-foreground">{record.propertyNo}</p>
											{record.flaggedProperty && (
												<span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-xs text-rose-700">Flagged</span>
											)}
										</td>
										<td className="px-3 py-2">
											<p>{record.incidentType}</p>
											<p className="text-xs text-muted-foreground">{record.incidentDate}</p>
											<p className="text-xs text-muted-foreground">{record.location}</p>
											<p className="text-xs text-muted-foreground">{record.accountableOfficer}</p>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											{record.attachments.map(item => (
												<p key={item}>{item}</p>
											))}
										</td>
										<td className="px-3 py-2">
											<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(record.status)}`}>
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{formatDateTime(record.updatedAt)}</p>
											<p>{record.updatedBy}</p>
											{record.resolution && <p>Resolution: {record.resolution}</p>}
											<p className="mt-1">{record.narrative}</p>
										</td>
										<td className="px-3 py-2">
											<div className="flex flex-wrap gap-1">
												{record.status === "Filed" && (
													<button
														onClick={() => updateStatus(record.id, "Under Evaluation")}
														className="rounded border px-2 py-1 text-xs"
													>
														Evaluate
													</button>
												)}
												{record.status === "Under Evaluation" && (
													<button
														onClick={() => updateStatus(record.id, "Recommended")}
														className="rounded border px-2 py-1 text-xs"
													>
														Recommend
													</button>
												)}
												{record.status === "Recommended" && (
													<button
														onClick={() => updateStatus(record.id, "Closed")}
														className="rounded border px-2 py-1 text-xs"
													>
														Close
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
				title="File New Incident"
				description="Left side is incident form, right side is RLSDDP preview."
				createLabel="File Incident"
				onReset={resetForm}
				error={error}
				onCreate={() => {
					if (fileIncident()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-3 md:grid-cols-2">
						<select
							value={form.incidentType}
							onChange={event => setForm(prev => ({ ...prev, incidentType: event.target.value as IncidentType }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="Lost">Lost</option>
							<option value="Stolen">Stolen</option>
							<option value="Damaged">Damaged</option>
							<option value="Destroyed">Destroyed</option>
						</select>
						<input
							value={form.propertyNo}
							onChange={event => setForm(prev => ({ ...prev, propertyNo: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Property number"
						/>
						<input
							value={form.propertyName}
							onChange={event => setForm(prev => ({ ...prev, propertyName: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Property description"
						/>
						<input
							type="date"
							value={form.incidentDate}
							onChange={event => setForm(prev => ({ ...prev, incidentDate: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={form.location}
							onChange={event => setForm(prev => ({ ...prev, location: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Incident location"
						/>
						<input
							value={form.accountableOfficer}
							onChange={event => setForm(prev => ({ ...prev, accountableOfficer: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Accountable officer"
						/>
						<textarea
							value={form.narrative}
							onChange={event => setForm(prev => ({ ...prev, narrative: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							rows={4}
							placeholder="Incident narrative"
						/>
						<input
							value={form.attachmentsCsv}
							onChange={event => setForm(prev => ({ ...prev, attachmentsCsv: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Attachment references (comma-separated)"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">RLSDDP INCIDENT REPORT</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Case No:</span> {buildId(records.length + 1)}
							</p>
							<p>
								<span className="font-semibold">Incident Date:</span> {form.incidentDate || "-"}
							</p>
							<p>
								<span className="font-semibold">Incident Type:</span> {form.incidentType}
							</p>
							<p>
								<span className="font-semibold">Property No:</span> {form.propertyNo || "-"}
							</p>
							<p>
								<span className="font-semibold">Property:</span> {form.propertyName || "-"}
							</p>
							<p>
								<span className="font-semibold">Location:</span> {form.location || "-"}
							</p>
							<p>
								<span className="font-semibold">Accountable Officer:</span> {form.accountableOfficer || "-"}
							</p>
							<p>
								<span className="font-semibold">Attachments:</span>{" "}
								{form.attachmentsCsv
									.split(",")
									.map(item => item.trim())
									.filter(Boolean).length}
							</p>
						</div>
						<div className="mt-3 border p-3 text-xs">
							<p className="font-semibold">Narrative</p>
							<p className="text-muted-foreground">{form.narrative || "-"}</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
