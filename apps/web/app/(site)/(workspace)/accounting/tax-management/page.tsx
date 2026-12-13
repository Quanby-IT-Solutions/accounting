"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
	Calendar03Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage as getErrorMessage } from "@/core/lib/api-error"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useAmendTaxComputationMutation,
	useCreateTaxComputationMutation,
	useExportTaxComputationsMutation,
	useSetTaxComputationStatusMutation,
	useTaxComputationsQuery,
	useTaxTemplatesQuery,
	useTaxTypesQuery,
	type TaxComputationRecord,
} from "@/features/tax-management/api/use-tax-management"
import { CanonicalTaxSourceLines } from "@/features/tax-management/components/canonical-tax-source-lines"

// ─── Types ──────────────────────────────────────────────────────────────────

type ActiveTab = "records" | "templates" | "calendar"

type TaxStatus = TaxComputationRecord["status"]

const STATUS_FILTERS: Array<TaxStatus | "All"> = [
	"All",
	"Draft",
	"For Review",
	"Filed",
	"Paid",
	"Amended",
	"Archived",
]

type ComputeDraft = {
	period: string
	taxTypeId: string
	adjustments: string
	dueDate: string
	notes: string
}

type ReferenceMode = "Filed" | "Paid"

const PAGE_SIZE = 10

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatCurrency(value: string | number | null | undefined) {
	const parsed = typeof value === "number" ? value : Number(value ?? 0)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
}

function formatDate(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" })
}

function getStatusBadgeClass(status: string) {
	switch (status) {
		case "Paid":
			return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
		case "Filed":
			return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
		case "For Review":
			return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
		case "Draft":
			return "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300"
		case "Amended":
			return "bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300"
		case "Archived":
			return "bg-slate-200 dark:bg-muted text-slate-500 dark:text-slate-400"
		default:
			return "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300"
	}
}

function emptyComputeDraft(): ComputeDraft {
	return { period: "", taxTypeId: "", adjustments: "0", dueDate: "", notes: "" }
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function TaxManagementPage() {
	const searchParams = useSearchParams()
	if (searchParams.get("tab") === "source-lines") {
		return (
			<PsmsModulePage
				title="Tax Reconciliation"
				description="Review posted purchases and sales, reconcile tax sources and export supporting schedules."
			>
				<CanonicalTaxSourceLines />
			</PsmsModulePage>
		)
	}
	return <TaxManagementWorkspace />
}

function TaxManagementWorkspace() {
	const [activeTab, setActiveTab] = useState<ActiveTab>("records")
	const [statusFilter, setStatusFilter] = useState<TaxStatus | "All">("All")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)

	const [isComputeOpen, setIsComputeOpen] = useState(false)
	const [computeDraft, setComputeDraft] = useState<ComputeDraft>(emptyComputeDraft)
	const [computeError, setComputeError] = useState<string | null>(null)

	const [referenceMode, setReferenceMode] = useState<ReferenceMode | null>(null)
	const [referenceRecord, setReferenceRecord] = useState<TaxComputationRecord | null>(null)
	const [referenceValue, setReferenceValue] = useState("")
	const [referenceError, setReferenceError] = useState<string | null>(null)

	const computationsQuery = useTaxComputationsQuery({})
	const typesQuery = useTaxTypesQuery({ isActive: true })
	const templatesQuery = useTaxTemplatesQuery({})

	const createMutation = useCreateTaxComputationMutation()
	const setStatusMutation = useSetTaxComputationStatusMutation()
	const amendMutation = useAmendTaxComputationMutation()
	const exportMutation = useExportTaxComputationsMutation()

	const records = useMemo(() => computationsQuery.data ?? [], [computationsQuery.data])
	const taxTypes = useMemo(() => typesQuery.data ?? [], [typesQuery.data])
	const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data])

	// Backend rejects Payroll computation; only offer AP/AR/All types.
	const computableTypes = useMemo(
		() => taxTypes.filter(type => type.applicability !== "Payroll"),
		[taxTypes]
	)

	const filteredRecords = useMemo(() => {
		const q = search.trim().toLowerCase()
		return records.filter(record => {
			const matchesStatus = statusFilter === "All" || record.status === statusFilter
			const matchesSearch =
				q.length === 0 ||
				[record.referenceNo, record.period, record.taxTypeCode, record.taxTypeName, record.status]
					.join(" ")
					.toLowerCase()
					.includes(q)
			return matchesStatus && matchesSearch
		})
	}, [records, search, statusFilter])

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE))
	const pagedRecords = useMemo(
		() => filteredRecords.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
		[filteredRecords, page]
	)

	const metrics = useMemo(() => {
		const filed = records.filter(r => r.status === "Filed" || r.status === "Paid").length
		const pending = records.filter(r => r.status === "Draft" || r.status === "For Review").length
		const payable = records.reduce((sum, r) => sum + Number(r.payableAmount ?? 0), 0)
		return { total: records.length, filed, pending, payable }
	}, [records])

	const statusCount = (status: TaxStatus | "All") =>
		status === "All" ? records.length : records.filter(r => r.status === status).length

	// Filing calendar: templates (recurring) + records with a due date that is not
	// yet settled, ordered by date.
	const calendarItems = useMemo(() => {
		const fromTemplates = templates
			.filter(t => t.nextDueDate)
			.map(t => ({
				key: `tpl-${t.id}`,
				date: t.nextDueDate as string,
				label: `${t.name} (${t.frequency ?? "Recurring"})`,
				type: t.taxTypeCode,
				status: t.isActive ? "Scheduled" : "Inactive",
			}))
		const fromRecords = records
			.filter(r => r.dueDate && r.status !== "Paid" && r.status !== "Archived")
			.map(r => ({
				key: `rec-${r.id}`,
				date: r.dueDate as string,
				label: `${r.referenceNo} — ${r.period}`,
				type: r.taxTypeCode,
				status: r.status,
			}))
		return [...fromTemplates, ...fromRecords].sort(
			(a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
		)
	}, [templates, records])

	// ── Handlers ──────────────────────────────────────────────────────────────

	function openCompute() {
		setComputeDraft({ ...emptyComputeDraft(), taxTypeId: computableTypes[0]?.id?.toString() ?? "" })
		setComputeError(null)
		setIsComputeOpen(true)
	}

	async function handleCompute() {
		if (!/^\d{4}-\d{2}$/.test(computeDraft.period)) {
			setComputeError("Period is required in YYYY-MM format.")
			return
		}
		const taxTypeId = Number(computeDraft.taxTypeId)
		if (!Number.isFinite(taxTypeId) || taxTypeId <= 0) {
			setComputeError("Select a tax type.")
			return
		}
		try {
			setComputeError(null)
			const result = await createMutation.mutateAsync({
				period: computeDraft.period,
				taxTypeId,
				adjustments: computeDraft.adjustments || "0",
				dueDate: computeDraft.dueDate || undefined,
				notes: computeDraft.notes || undefined,
			})
			toast.success(
				`Computed ${result.record.taxTypeCode} for ${result.record.period}: ${formatCurrency(
					result.record.finalTax
				)} (${result.matchedLineCount} source line(s)${
					result.validationIssues.length ? `, ${result.validationIssues.length} exception(s)` : ""
				}).`
			)
			setIsComputeOpen(false)
		} catch (error) {
			setComputeError(getErrorMessage(error, "Unable to compute tax for this period."))
		}
	}

	async function advance(record: TaxComputationRecord, status: TaxStatus) {
		try {
			await setStatusMutation.mutateAsync({ id: record.id, status })
			toast.success(`${record.referenceNo} moved to ${status}.`)
		} catch (error) {
			toast.error(getErrorMessage(error, `Unable to move ${record.referenceNo} to ${status}.`))
		}
	}

	function openReference(record: TaxComputationRecord, mode: ReferenceMode) {
		setReferenceRecord(record)
		setReferenceMode(mode)
		setReferenceValue("")
		setReferenceError(null)
	}

	async function handleReference() {
		if (!referenceRecord || !referenceMode) return
		const value = referenceValue.trim()
		if (!value) {
			setReferenceError(
				referenceMode === "Filed"
					? "A filing reference is required before marking Filed."
					: "A payment reference is required before marking Paid."
			)
			return
		}
		try {
			setReferenceError(null)
			await setStatusMutation.mutateAsync(
				referenceMode === "Filed"
					? { id: referenceRecord.id, status: "Filed", filingReference: value }
					: { id: referenceRecord.id, status: "Paid", paymentReference: value }
			)
			toast.success(`${referenceRecord.referenceNo} marked ${referenceMode}.`)
			setReferenceMode(null)
			setReferenceRecord(null)
		} catch (error) {
			setReferenceError(getErrorMessage(error, "Unable to update the tax record."))
		}
	}

	async function handleAmend(record: TaxComputationRecord) {
		try {
			const amended = await amendMutation.mutateAsync({ id: record.id })
			toast.success(`Amendment draft ${amended.referenceNo} created from ${record.referenceNo}.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to amend this tax record."))
		}
	}

	async function handleExport() {
		try {
			const result = await exportMutation.mutateAsync({})
			const blob = new Blob([result.csv], { type: "text/csv" })
			const url = URL.createObjectURL(blob)
			const link = document.createElement("a")
			link.href = url
			link.download = result.filename
			document.body.appendChild(link)
			link.click()
			document.body.removeChild(link)
			URL.revokeObjectURL(url)
			toast.success(`Exported ${result.rowCount} tax record(s).`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to export tax records."))
		}
	}

	const isLoading = computationsQuery.isLoading || typesQuery.isLoading || templatesQuery.isLoading
	const description =
		"Review invoice source lines, compute tax, and track filing and settlement for your company."

	if (isLoading) {
		return (
			<PsmsModulePage title="Tax Management" description={description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}
	if (computationsQuery.isError || typesQuery.isError || templatesQuery.isError) {
		return (
			<PsmsModulePage title="Tax Management" description={description}>
				<div
					role="alert"
					className="border-destructive/30 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm"
				>
					<p>
						Tax records or filing configuration could not be loaded. Reload them before computing or
						changing a filing.
					</p>
					<Button
						variant="outline"
						onClick={() =>
							void Promise.all([
								computationsQuery.refetch(),
								typesQuery.refetch(),
								templatesQuery.refetch(),
							])
						}
					>
						Retry tax records
					</Button>
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Tax Management"
			description={description}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Button
						variant="outline"
						nativeButton={false}
						render={<Link href="/accounting/tax-management?tab=source-lines" />}
					>
						Source Lines
					</Button>
					<Button variant="outline" onClick={handleExport} disabled={exportMutation.isPending}>
						Export CSV
					</Button>
					<Button onClick={openCompute}>Compute Tax</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{/* Metrics */}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Records"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Filed / Paid"
						value={metrics.filed}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending / Review"
						value={metrics.pending}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Total Payable"
						value={formatCurrency(metrics.payable)}
						icon={<HugeiconsIcon icon={Calendar03Icon} className="size-5" />}
					/>
				</div>

				{/* Tab switcher */}
				<div className="flex gap-2 border-b">
					{(
						[
							["records", "Tax Records"],
							["templates", "Schedule Templates"],
							["calendar", "Filing Calendar"],
						] as Array<[ActiveTab, string]>
					).map(([tab, label]) => (
						<button
							key={tab}
							type="button"
							onClick={() => setActiveTab(tab)}
							className={`-mb-px border-b-2 px-4 pb-2 text-sm font-medium transition-colors ${
								activeTab === tab
									? "border-green-700 text-green-700 dark:text-green-300"
									: "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300"
							}`}
						>
							{label}
						</button>
					))}
				</div>

				{/* ── Records ── */}
				{activeTab === "records" && (
					<div className="bg-background rounded-lg border p-4">
						<div className="mb-3 flex flex-wrap gap-2">
							{STATUS_FILTERS.map(status => (
								<button
									key={status}
									type="button"
									onClick={() => {
										setStatusFilter(status)
										setPage(1)
									}}
									className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
										statusFilter === status
											? "border-green-600 bg-green-700 text-white"
											: "bg-background hover:bg-muted dark:border-border border-slate-200 text-slate-600 dark:text-slate-300"
									}`}
								>
									{status} ({statusCount(status)})
								</button>
							))}
						</div>
						<Input
							value={search}
							onChange={e => {
								setSearch(e.target.value)
								setPage(1)
							}}
							placeholder="Search by reference, period, or tax type…"
							className="mb-3"
						/>

						<RecordTableViewport appearance="source-document" sizing="natural">
							<table className="min-w-full text-xs">
								<thead>
									<tr className="border-b bg-green-700 text-white">
										<th className="px-3 py-2 text-left font-semibold">Reference No.</th>
										<th className="px-3 py-2 text-left font-semibold">Tax Type</th>
										<th className="px-3 py-2 text-left font-semibold">Period</th>
										<th className="px-3 py-2 text-right font-semibold">Taxable</th>
										<th className="px-3 py-2 text-right font-semibold">Final Tax</th>
										<th className="px-3 py-2 text-left font-semibold">Due Date</th>
										<th className="px-3 py-2 text-left font-semibold">Status</th>
										<th className="px-3 py-2 text-left font-semibold">Filing / Payment Ref.</th>
										<th className="px-3 py-2 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{pagedRecords.length === 0 ? (
										<tr>
											<td colSpan={9} className="text-muted-foreground px-3 py-6 text-center">
												No tax records found.
											</td>
										</tr>
									) : (
										pagedRecords.map(record => (
											<tr key={record.id} className="hover:bg-muted border-b last:border-0">
												<td className="px-3 py-2 font-mono font-medium">
													{record.referenceNo}
													{record.amendedFromId ? (
														<span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">
															amends #{record.amendedFromId}
														</span>
													) : null}
												</td>
												<td className="px-3 py-2">{record.taxTypeCode}</td>
												<td className="px-3 py-2">{record.period}</td>
												<td className="px-3 py-2 text-right font-mono">
													{formatCurrency(record.taxableAmount)}
												</td>
												<td className="px-3 py-2 text-right font-mono font-medium text-emerald-700 dark:text-emerald-300">
													{formatCurrency(record.finalTax)}
												</td>
												<td className="px-3 py-2 text-slate-500 dark:text-slate-400">
													{formatDate(record.dueDate)}
												</td>
												<td className="px-3 py-2">
													<span
														className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(record.status)}`}
													>
														{record.status}
													</span>
												</td>
												<td className="px-3 py-2 font-mono text-slate-500 dark:text-slate-400">
													{record.paymentReference || record.filingReference || "—"}
												</td>
												<td className="px-3 py-2">
													<RowActionsMenu
														label={`Actions for ${record.referenceNo}`}
														disabled={record.status === "Archived" || record.status === "Amended"}
													>
														{record.status === "Draft" && (
															<Button
																size="sm"
																variant="outline"
																onClick={() => advance(record, "For Review")}
															>
																Submit
															</Button>
														)}
														{record.status === "For Review" && (
															<>
																<Button
																	size="sm"
																	variant="outline"
																	onClick={() => openReference(record, "Filed")}
																>
																	File
																</Button>
																<Button
																	size="sm"
																	variant="ghost"
																	onClick={() => advance(record, "Draft")}
																>
																	Return
																</Button>
															</>
														)}
														{record.status === "Filed" && (
															<Button
																size="sm"
																variant="outline"
																onClick={() => openReference(record, "Paid")}
															>
																Pay
															</Button>
														)}
														{(record.status === "Filed" || record.status === "Paid") && (
															<Button size="sm" variant="ghost" onClick={() => handleAmend(record)}>
																Amend
															</Button>
														)}
														{record.status !== "Archived" && record.status !== "Amended" && (
															<Button
																size="sm"
																variant="ghost"
																onClick={() => advance(record, "Archived")}
															>
																Archive
															</Button>
														)}
													</RowActionsMenu>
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
							pageSize={PAGE_SIZE}
							onPageChange={setPage}
						/>
					</div>
				)}

				{/* ── Templates ── */}
				{activeTab === "templates" && (
					<div className="bg-background rounded-lg border p-4">
						<RecordTableViewport appearance="source-document" sizing="natural">
							<table className="min-w-full text-xs">
								<thead>
									<tr className="border-b bg-green-700 text-white">
										<th className="px-3 py-2 text-left font-semibold">Template</th>
										<th className="px-3 py-2 text-left font-semibold">Tax Type</th>
										<th className="px-3 py-2 text-right font-semibold">Rate</th>
										<th className="px-3 py-2 text-left font-semibold">Frequency</th>
										<th className="px-3 py-2 text-left font-semibold">Next Due</th>
										<th className="px-3 py-2 text-left font-semibold">Accounts</th>
										<th className="px-3 py-2 text-left font-semibold">Status</th>
									</tr>
								</thead>
								<tbody>
									{templates.length === 0 ? (
										<tr>
											<td colSpan={7} className="text-muted-foreground px-3 py-6 text-center">
												No tax templates configured.
											</td>
										</tr>
									) : (
										templates.map(tpl => (
											<tr key={tpl.id} className="hover:bg-muted border-b last:border-0">
												<td className="px-3 py-2 font-medium">{tpl.name}</td>
												<td className="px-3 py-2">
													{tpl.taxTypeCode} — {tpl.taxTypeName}
												</td>
												<td className="px-3 py-2 text-right font-mono">{tpl.taxRate}%</td>
												<td className="px-3 py-2">{tpl.frequency ?? "—"}</td>
												<td className="px-3 py-2 text-slate-500 dark:text-slate-400">
													{formatDate(tpl.nextDueDate)}
												</td>
												<td className="px-3 py-2">
													<div className="flex flex-wrap gap-1">
														{tpl.applicableAccountCodes.map(code => (
															<span
																key={code}
																className="dark:bg-muted/65 rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-600 dark:text-slate-300"
															>
																{code}
															</span>
														))}
													</div>
												</td>
												<td className="px-3 py-2">
													<span
														className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tpl.isActive ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "dark:bg-muted bg-slate-200 text-slate-500 dark:text-slate-400"}`}
													>
														{tpl.isActive ? "Active" : "Inactive"}
													</span>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</RecordTableViewport>
					</div>
				)}

				{/* ── Filing Calendar ── */}
				{activeTab === "calendar" && (
					<div className="bg-background rounded-lg border p-4">
						<h3 className="mb-3 text-sm font-semibold">Upcoming Filing Schedule</h3>
						<RecordTableViewport appearance="source-document" sizing="natural">
							<table className="min-w-full text-xs">
								<thead>
									<tr className="border-b bg-green-700 text-white">
										<th className="px-3 py-2 text-left font-semibold">Due Date</th>
										<th className="px-3 py-2 text-left font-semibold">Obligation</th>
										<th className="px-3 py-2 text-left font-semibold">Tax Type</th>
										<th className="px-3 py-2 text-left font-semibold">Status</th>
									</tr>
								</thead>
								<tbody>
									{calendarItems.length === 0 ? (
										<tr>
											<td colSpan={4} className="text-muted-foreground px-3 py-6 text-center">
												No scheduled filings.
											</td>
										</tr>
									) : (
										calendarItems.map(item => (
											<tr key={item.key} className="hover:bg-muted border-b last:border-0">
												<td className="px-3 py-2 font-medium">{formatDate(item.date)}</td>
												<td className="px-3 py-2">{item.label}</td>
												<td className="px-3 py-2">{item.type}</td>
												<td className="px-3 py-2">
													<span
														className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(item.status)}`}
													>
														{item.status}
													</span>
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</RecordTableViewport>
					</div>
				)}
			</div>

			{/* ── Compute Tax modal ── */}
			<CreateRecordModal
				open={isComputeOpen}
				onOpenChange={setIsComputeOpen}
				title="Compute Tax for Period"
				description="Pull taxable source lines from AP/AR and compute the tax due for a period."
				createLabel="Compute"
				disabled={createMutation.isPending}
				error={computeError}
				onCreate={handleCompute}
				form={
					<div className="space-y-4">
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-1.5">
								<label className="text-sm font-medium">Period (YYYY-MM)</label>
								<input
									type="month"
									value={computeDraft.period}
									onChange={e => setComputeDraft(prev => ({ ...prev, period: e.target.value }))}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								/>
							</div>
							<div className="space-y-1.5">
								<label className="text-sm font-medium">Tax Type</label>
								<select
									value={computeDraft.taxTypeId}
									onChange={e => setComputeDraft(prev => ({ ...prev, taxTypeId: e.target.value }))}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								>
									<option value="">— Select tax type —</option>
									{computableTypes.map(type => (
										<option key={type.id} value={type.id}>
											{type.code} — {type.name} ({type.rate}%)
										</option>
									))}
								</select>
							</div>
						</div>
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-1.5">
								<label className="text-sm font-medium">Adjustments</label>
								<Input
									type="number"
									step="0.01"
									value={computeDraft.adjustments}
									onChange={e =>
										setComputeDraft(prev => ({ ...prev, adjustments: e.target.value }))
									}
								/>
							</div>
							<div className="space-y-1.5">
								<label className="text-sm font-medium">Due Date</label>
								<input
									type="date"
									value={computeDraft.dueDate}
									onChange={e => setComputeDraft(prev => ({ ...prev, dueDate: e.target.value }))}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								/>
							</div>
						</div>
						<div className="space-y-1.5">
							<label className="text-sm font-medium">Notes</label>
							<Textarea
								rows={2}
								value={computeDraft.notes}
								onChange={e => setComputeDraft(prev => ({ ...prev, notes: e.target.value }))}
							/>
						</div>
					</div>
				}
				preview={
					<div className="space-y-2 text-sm">
						<div className="bg-background rounded-md border p-4">
							<h3 className="mb-2 text-xs font-semibold tracking-widest text-green-700 uppercase dark:text-green-300">
								Computation
							</h3>
							<dl className="space-y-1">
								<div className="flex justify-between">
									<dt className="text-muted-foreground">Period</dt>
									<dd className="font-medium">{computeDraft.period || "—"}</dd>
								</div>
								<div className="flex justify-between">
									<dt className="text-muted-foreground">Tax Type</dt>
									<dd className="font-medium">
										{computableTypes.find(t => String(t.id) === computeDraft.taxTypeId)?.code ??
											"—"}
									</dd>
								</div>
							</dl>
						</div>
					</div>
				}
			/>

			{/* ── Filing / Payment reference modal ── */}
			<CreateRecordModal
				open={referenceMode !== null}
				onOpenChange={open => {
					if (!open) {
						setReferenceMode(null)
						setReferenceRecord(null)
					}
				}}
				title={referenceMode === "Paid" ? "Record Payment" : "File Tax Return"}
				description={
					referenceMode === "Paid"
						? "A payment reference is required before a record can be marked Paid."
						: "A filing reference is required before a record can be marked Filed."
				}
				createLabel={referenceMode === "Paid" ? "Mark Paid" : "Mark Filed"}
				disabled={setStatusMutation.isPending}
				error={referenceError}
				onCreate={handleReference}
				form={
					<div className="space-y-1.5">
						<label className="text-sm font-medium">
							{referenceMode === "Paid" ? "Payment Reference" : "Filing Reference"}
						</label>
						<Input
							value={referenceValue}
							onChange={e => setReferenceValue(e.target.value)}
							placeholder={
								referenceMode === "Paid" ? "e.g. EFPS-2026-0001" : "e.g. BIR-2550M-2026-03"
							}
						/>
					</div>
				}
				preview={
					<div className="bg-background rounded-md border p-4 text-sm">
						<p className="text-muted-foreground">
							{referenceRecord?.referenceNo} · {referenceRecord?.period}
						</p>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
