"use client"

import { useEffect, useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { CheckmarkCircle02Icon, File01Icon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { EJournalExportButton } from "@/features/e-journal/components/e-journal-export-button"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useCreateGlJournalEntryMutation,
	useGlChartAccountsQuery,
	useGlJournalEntriesQuery,
	useGlPeriodsQuery,
	usePostGlJournalEntryMutation,
	useReverseGlJournalEntryMutation,
	useReviewGlJournalEntryMutation,
	useUpdateGlJournalEntryMutation,
	type GlJournalEntry,
} from "@/features/general-ledger/api/use-general-ledger"
import {
	isBookJournalSource,
	MANUAL_JOURNAL_SOURCES,
	manualJournalPreset,
	manualJournalSourceLabel,
	manualJournalSourceModule,
	type ManualJournalSource,
} from "@/features/general-ledger/lib/manual-journal-presets"
import {
	useLooseleafBooksQuery,
	type LooseleafSourceDocument,
} from "@/features/looseleaf-books/api/use-looseleaf-books"

type StatusFilter = "All" | GlJournalEntry["status"]

const STATUS_FILTERS: StatusFilter[] = ["All", "Draft", "For Review", "Posted", "Reversed"]

type LineDraft = { accountId: string; debit: string; credit: string; remarks: string }

function emptyLine(): LineDraft {
	return { accountId: "", debit: "0.00", credit: "0.00", remarks: "" }
}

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

function formatSourceModule(value: string | null | undefined) {
	if (!value) return "—"
	if (value === "accounting-engine") return "System Posting"
	const journalSource = (
		{
			"sales-book-journal": "sales_book",
			"cash-receipts-journal": "cash_receipts",
			"purchases-book-journal": "purchases_book",
			"cash-disbursements-journal": "cash_disbursements",
		} as const
	)[value]
	if (journalSource) return manualJournalSourceLabel(journalSource)
	if (value.startsWith("manual-")) {
		const source = value.slice("manual-".length).replace(/-/g, "_") as ManualJournalSource
		return `Manual · ${manualJournalSourceLabel(source)}`
	}
	return value
}

function sourceModuleHref(value: string | null | undefined): Route | null {
	if (value === "sales-invoice") return "/accounting/sales-invoice" as Route
	if (value === "payments") return "/accounting/payments" as Route
	if (value === "accounts-payable") return "/accounting/accounts-payable" as Route
	if (value === "sales-book-journal") return "/accounting/sales-book-journal" as Route
	if (value === "cash-receipts-journal") return "/accounting/cash-receipts-journal" as Route
	if (value === "purchases-book-journal") return "/accounting/purchases-book-journal" as Route
	if (value === "cash-disbursements-journal")
		return "/accounting/cash-disbursements-journal" as Route
	return null
}

function sourceDocumentLabel(record: LooseleafSourceDocument) {
	return [record.invoiceNo ?? record.referenceNo, record.partyName, record.referenceNo]
		.filter((value, index, values) => Boolean(value) && values.indexOf(value) === index)
		.join(" · ")
}

function sourceDocumentAmount(record: LooseleafSourceDocument) {
	const amount = Number(record.grossAmount)
	return Number.isFinite(amount) && amount > 0 ? amount.toFixed(2) : "0.00"
}

function periodIdForDate(date: string, periods: Array<{ id: number; label: string }>) {
	const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`)
	if (Number.isNaN(parsed.getTime())) return null
	const label = `${parsed.toLocaleString("en-US", { month: "long", timeZone: "UTC" })} ${parsed.getUTCFullYear()}`
	return periods.find(period => period.label === label)?.id ?? null
}

function getStatusBadgeClass(status: string) {
	switch (status) {
		case "Posted":
			return "bg-[#204888]/10 text-[#204888]"
		case "For Review":
			return "bg-[#ff4040]/10 text-[#d72f35]"
		case "Draft":
			return "bg-slate-100 text-slate-600"
		case "Reversed":
			return "bg-rose-100 text-rose-700"
		default:
			return "bg-slate-100 text-slate-700"
	}
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return fallback
}

export default function GeneralJournalPage() {
	const { data: session } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const isSuperAdmin = currentRole === "super_administrator"
	const userId = (session?.user as { id?: string } | undefined)?.id

	const [statusFilter, setStatusFilter] = useState<StatusFilter>("All")
	const [search, setSearch] = useState("")
	const [generatedOnly, setGeneratedOnly] = useState(false)
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [reverseReason, setReverseReason] = useState("")

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [formMode, setFormMode] = useState<"create" | "edit">("create")
	const [editingId, setEditingId] = useState<number | null>(null)
	const [createDate, setCreateDate] = useState("")
	const [createPeriodId, setCreatePeriodId] = useState("")
	const [createDescription, setCreateDescription] = useState("")
	const [createNotes, setCreateNotes] = useState("")
	const [createJournalSource, setCreateJournalSource] = useState<ManualJournalSource>("general")
	const [createSourceDocumentId, setCreateSourceDocumentId] = useState("")
	const [createLines, setCreateLines] = useState<LineDraft[]>([emptyLine(), emptyLine()])
	const [createError, setCreateError] = useState<string | null>(null)

	const entriesQuery = useGlJournalEntriesQuery({})
	const periodsQuery = useGlPeriodsQuery({})
	const accountsQuery = useGlChartAccountsQuery({ isActive: true })
	const createMutation = useCreateGlJournalEntryMutation()
	const updateMutation = useUpdateGlJournalEntryMutation()
	const postMutation = usePostGlJournalEntryMutation()
	const reverseMutation = useReverseGlJournalEntryMutation()
	const reviewMutation = useReviewGlJournalEntryMutation()
	const selectedBookJournalKind = isBookJournalSource(createJournalSource)
		? createJournalSource
		: "sales_book"
	const sourceDocumentsQuery = useLooseleafBooksQuery(
		{ journalKind: selectedBookJournalKind },
		isCreateOpen && formMode === "create" && isBookJournalSource(createJournalSource)
	)

	const entries = useMemo(() => entriesQuery.data ?? [], [entriesQuery.data])
	const periods = useMemo(() => periodsQuery.data ?? [], [periodsQuery.data])
	const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data])
	const sourceDocuments = useMemo(
		() =>
			(sourceDocumentsQuery.data?.records ?? []).filter(
				record => record.canonicalJournalEntryId === null
			),
		[sourceDocumentsQuery.data]
	)
	const selectedSourceDocument = useMemo(
		() => sourceDocuments.find(record => String(record.id) === createSourceDocumentId) ?? null,
		[sourceDocuments, createSourceDocumentId]
	)

	const visibleEntries = useMemo(() => {
		const q = search.trim().toLowerCase()
		return entries.filter(entry => {
			const matchesStatus = statusFilter === "All" || entry.status === statusFilter
			const matchesGenerated = !generatedOnly || entry.isManual === false
			const matchesSearch =
				q.length === 0 ||
				[
					entry.referenceNo,
					entry.period,
					entry.description,
					entry.source.sourceModule ?? "",
					entry.source.sourceDocumentId ?? "",
					entry.source.sourceReference ?? "",
				]
					.join(" ")
					.toLowerCase()
					.includes(q)
			return matchesStatus && matchesGenerated && matchesSearch
		})
	}, [entries, search, statusFilter, generatedOnly])
	const totalPages = Math.max(1, Math.ceil(visibleEntries.length / pageSize))
	const pageEntries = useMemo(() => {
		const start = (page - 1) * pageSize
		return visibleEntries.slice(start, start + pageSize)
	}, [page, pageSize, visibleEntries])

	useEffect(() => {
		setPage(1)
	}, [search, statusFilter, generatedOnly])

	useEffect(() => {
		setPage(current => Math.min(current, totalPages))
	}, [totalPages])

	const metrics = useMemo(() => {
		const posted = entries.filter(e => e.status === "Posted").length
		const pending = entries.filter(e => e.status === "Draft" || e.status === "For Review").length
		const reversed = entries.filter(e => e.status === "Reversed").length
		return { total: entries.length, posted, pending, reversed }
	}, [entries])

	const statusCount = (status: StatusFilter) =>
		status === "All" ? entries.length : entries.filter(e => e.status === status).length

	const detail = useMemo(
		() => entries.find(e => e.id === selectedId) ?? null,
		[entries, selectedId]
	)

	// ── Create form helpers ─────────────────────────────────────────────────

	const createTotals = useMemo(() => {
		const debit = createLines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0)
		const credit = createLines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0)
		return { debit, credit, balanced: debit > 0 && Math.abs(debit - credit) < 0.005 }
	}, [createLines])

	function openCreate() {
		setFormMode("create")
		setEditingId(null)
		setCreateDate("")
		setCreatePeriodId(periods.find(p => p.status !== "Closed")?.id?.toString() ?? "")
		setCreateDescription("")
		setCreateNotes("")
		setCreateJournalSource("general")
		setCreateSourceDocumentId("")
		setCreateLines([emptyLine(), emptyLine()])
		setCreateError(null)
		setIsCreateOpen(true)
	}

	function applyJournalSource(source: ManualJournalSource) {
		const preset = manualJournalPreset(source, accounts)
		setCreateJournalSource(source)
		setCreateSourceDocumentId("")
		setCreateDescription(preset.description)
		setCreateLines([
			{ ...emptyLine(), accountId: preset.debitAccountId ? String(preset.debitAccountId) : "" },
			{ ...emptyLine(), accountId: preset.creditAccountId ? String(preset.creditAccountId) : "" },
		])
	}

	function applySourceDocument(record: LooseleafSourceDocument) {
		const preset = manualJournalPreset(createJournalSource, accounts)
		const amount = sourceDocumentAmount(record)
		setCreateSourceDocumentId(String(record.id))
		setCreateDescription(record.description)
		setCreateDate(record.documentDate)
		const matchingPeriodId = periodIdForDate(record.documentDate, periods)
		if (matchingPeriodId) setCreatePeriodId(String(matchingPeriodId))
		setCreateLines([
			{
				...emptyLine(),
				accountId: preset.debitAccountId ? String(preset.debitAccountId) : "",
				debit: amount,
				credit: "0.00",
			},
			{
				...emptyLine(),
				accountId: preset.creditAccountId ? String(preset.creditAccountId) : "",
				debit: "0.00",
				credit: amount,
			},
		])
	}

	function openEdit(entry: GlJournalEntry) {
		setFormMode("edit")
		setEditingId(entry.id)
		setCreateDate(entry.entryDate.slice(0, 10))
		setCreatePeriodId(entry.periodId ? String(entry.periodId) : "")
		setCreateDescription(entry.description)
		setCreateNotes(entry.notes ?? "")
		setCreateLines(
			entry.lines.map(line => ({
				accountId: line.accountId ? String(line.accountId) : "",
				debit: line.debitAmount,
				credit: line.creditAmount,
				remarks: line.remarks ?? "",
			}))
		)
		setCreateError(null)
		setSelectedId(null)
		setIsCreateOpen(true)
	}

	async function handleSubmit() {
		if (!createDate) return setCreateError("Journal date is required.")
		if (!createPeriodId) return setCreateError("Period is required.")
		if (!createDescription.trim()) return setCreateError("Description is required.")
		if (
			formMode === "create" &&
			isBookJournalSource(createJournalSource) &&
			!selectedSourceDocument
		) {
			return setCreateError("Select the specific source record from the chosen journal.")
		}
		if (createLines.length < 2) return setCreateError("At least two journal lines are required.")

		const lines = createLines.map(l => ({
			accountId: Number(l.accountId),
			debitAmount: (Number(l.debit) || 0).toFixed(2),
			creditAmount: (Number(l.credit) || 0).toFixed(2),
			remarks: l.remarks || undefined,
		}))
		for (const line of lines) {
			if (!line.accountId) return setCreateError("Every line needs an account.")
			const d = Number(line.debitAmount)
			const c = Number(line.creditAmount)
			if ((d > 0 && c > 0) || (d <= 0 && c <= 0)) {
				return setCreateError("Each line must have either a debit or a credit amount, not both.")
			}
		}
		if (!createTotals.balanced) return setCreateError("Total debit must equal total credit.")

		try {
			setCreateError(null)
			if (formMode === "edit" && editingId !== null) {
				await updateMutation.mutateAsync({
					id: editingId,
					entryDate: createDate,
					description: createDescription.trim(),
					periodId: Number(createPeriodId),
					lines,
					notes: createNotes || undefined,
					updatedById: userId,
				})
				toast.success("Journal entry updated.")
			} else {
				const sourceModule = manualJournalSourceModule(createJournalSource)
				await createMutation.mutateAsync({
					entryDate: createDate,
					description: createDescription.trim(),
					periodId: Number(createPeriodId),
					lines,
					notes: createNotes || undefined,
					source: sourceModule
						? {
								sourceModule,
								sourceDocumentType: "looseleaf-source-document",
								sourceDocumentId: String(selectedSourceDocument?.id ?? ""),
								sourceReference: selectedSourceDocument
									? sourceDocumentLabel(selectedSourceDocument)
									: undefined,
							}
						: undefined,
					createdById: userId,
				})
				toast.success("Manual journal entry created.")
			}
			setIsCreateOpen(false)
		} catch (error) {
			setCreateError(getErrorMessage(error, "Unable to save the journal entry."))
		}
	}

	async function handlePost(entry: GlJournalEntry) {
		try {
			await postMutation.mutateAsync({ id: entry.id, updatedById: userId })
			toast.success(`${entry.referenceNo} posted.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to post this entry."))
		}
	}

	async function handleReview(entry: GlJournalEntry) {
		try {
			await reviewMutation.mutateAsync({ id: entry.id, reviewedById: userId })
			toast.success(`${entry.referenceNo} submitted for review.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to submit for review."))
		}
	}

	async function handleReverse(entry: GlJournalEntry) {
		try {
			await reverseMutation.mutateAsync({
				id: entry.id,
				reason: reverseReason.trim() || undefined,
				reversedById: userId,
			})
			toast.success(`${entry.referenceNo} reversed.`)
			setReverseReason("")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to reverse this entry."))
		}
	}

	const description = "Review, post, and reverse generated or manual journal entries."

	if (entriesQuery.isLoading) {
		return (
			<PsmsModulePage title="General Journal" description={description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="General Journal"
			description={description}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<EJournalExportButton />
					{isSuperAdmin ? (
						<Button onClick={openCreate} className="bg-[#204888] text-white hover:bg-[#204888]/90">
							New Journal
						</Button>
					) : (
						<span className="text-muted-foreground text-xs">
							Manual journals are restricted to Super Administrator.
						</span>
					)}
				</div>
			}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Entries"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Posted"
						value={metrics.posted}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft / For Review"
						value={metrics.pending}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Reversed"
						value={metrics.reversed}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
				</div>

				<div className="overflow-hidden rounded-lg border border-[#204888]/10 bg-white shadow-[0_18px_50px_rgba(32,72,136,0.08)]">
					<div className="border-b border-[#204888]/10 bg-gradient-to-r from-[#204888]/10 via-white to-[#ff4040]/10 px-4 py-4">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<div>
								<h2 className="text-base font-semibold text-[#204888]">Journal Register</h2>
								<p className="text-muted-foreground mt-1 text-xs">
									Posted accounting entries from the Quanby sales workflow.
								</p>
							</div>
							<div className="rounded-full bg-[#ff4040]/10 px-3 py-1 text-xs font-semibold text-[#d72f35]">
								{visibleEntries.length} visible
							</div>
						</div>
					</div>
					<div className="p-4">
						<div className="mb-4 flex flex-wrap items-center gap-2">
							{STATUS_FILTERS.map(status => (
								<button
									key={status}
									type="button"
									onClick={() => setStatusFilter(status)}
									className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
										statusFilter === status
											? "border-[#d72f35] bg-[#d72f35] text-white shadow-sm"
											: "bg-background border-slate-200 text-slate-600 hover:bg-[#ff4040]/5"
									}`}
								>
									{status} ({statusCount(status)})
								</button>
							))}
							<button
								type="button"
								onClick={() => setGeneratedOnly(v => !v)}
								className={`ml-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
									generatedOnly
										? "border-[#204888] bg-[#204888] text-white shadow-sm"
										: "bg-background border-slate-200 text-slate-600 hover:bg-[#204888]/5"
								}`}
							>
								Generated (engine)
							</button>
						</div>
						<div className="mb-4 space-y-2">
							<label
								htmlFor="general-journal-search"
								className="text-muted-foreground text-xs font-medium"
							>
								Search journal entries
							</label>
							<Input
								id="general-journal-search"
								value={search}
								onChange={e => setSearch(e.target.value)}
								placeholder="Search by reference, period, description, or source…"
								className="border-[#204888]/15 bg-slate-50/70 focus-visible:ring-[#204888]/30"
							/>
						</div>

						<Table
							className="min-w-[1120px] text-xs"
							containerClassName="border-[#204888]/10 shadow-none"
						>
							<TableHeader className="bg-[#204888] text-white">
								<TableRow className="border-[#204888] hover:bg-[#204888]">
									<TableHead className="h-10 px-3 text-white">GL DATE</TableHead>
									<TableHead className="h-10 min-w-72 px-3 text-white">
										BRIEF DESCRIPTION / EXPLANATION
									</TableHead>
									<TableHead className="h-10 px-3 text-white">REFERENCE</TableHead>
									<TableHead className="h-10 min-w-64 px-3 text-white">ACCOUNT TITLE</TableHead>
									<TableHead className="h-10 px-3 text-right text-white">DEBIT</TableHead>
									<TableHead className="h-10 px-3 text-right text-white">CREDIT</TableHead>
									<TableHead className="h-10 px-3 text-white">STATUS</TableHead>
									<TableHead className="h-10 px-3 text-right text-white">ACTIONS</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{visibleEntries.length === 0 ? (
									<TableRow>
										<TableCell colSpan={8} className="text-muted-foreground h-32 text-center">
											No journal entries match the current filters.
										</TableCell>
									</TableRow>
								) : (
									pageEntries.map(entry => (
										<TableRow key={entry.id} className="hover:bg-[#204888]/[0.035]">
											<TableCell className="px-3 align-top font-medium text-slate-600">
												{formatDate(entry.entryDate)}
											</TableCell>
											<TableCell className="min-w-72 whitespace-normal px-3 align-top">
												<div className="font-semibold text-slate-800">{entry.description}</div>
												<div className="mt-1 text-[11px] text-slate-500">
													{entry.period} ·{" "}
													{sourceModuleHref(entry.source.sourceModule) ? (
														<Link
															className="font-medium text-[#204888] hover:underline"
															href={sourceModuleHref(entry.source.sourceModule)!}
														>
															{formatSourceModule(entry.source.sourceModule)}
														</Link>
													) : (
														formatSourceModule(entry.source.sourceModule)
													)}
												</div>
												{entry.source.sourceReference ? (
													<div className="mt-1 text-[11px] font-medium text-slate-500">
														{entry.source.sourceReference}
													</div>
												) : null}
											</TableCell>
											<TableCell className="px-3 align-top font-mono font-semibold text-slate-700">
												{entry.referenceNo}
												<span
													className={`ml-1 rounded-full px-1.5 py-0.5 font-sans text-[10px] font-medium ${entry.isManual ? "bg-slate-100 text-slate-500" : "bg-sky-100 text-sky-700"}`}
												>
													{entry.isManual ? "manual" : "generated"}
												</span>
											</TableCell>
											<TableCell className="min-w-64 whitespace-normal px-3 align-top">
												<div className="space-y-1">
													{entry.lines.map(line => (
														<div key={line.id} className="font-medium text-slate-700">
															{line.accountCode} · {line.accountTitle}
														</div>
													))}
												</div>
											</TableCell>
											<TableCell className="px-3 text-right font-mono font-semibold text-slate-700">
												{formatCurrency(entry.totalDebit)}
											</TableCell>
											<TableCell className="px-3 text-right font-mono font-semibold text-slate-700">
												{formatCurrency(entry.totalCredit)}
											</TableCell>
											<TableCell className="px-3">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(entry.status)}`}
												>
													{entry.status}
												</span>
											</TableCell>
											<TableCell className="px-3 text-right">
												<DataTableRowActions
													row={entry}
													onView={row => {
														setSelectedId(row.id)
														setReverseReason("")
													}}
												/>
											</TableCell>
										</TableRow>
									))
								)}
							</TableBody>
						</Table>
						<ModulePagination
							page={Math.min(page, totalPages)}
							totalPages={totalPages}
							totalItems={visibleEntries.length}
							onPageChange={setPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setPage(1)
							}}
						/>
					</div>
				</div>
			</div>

			{/* ── Detail ── */}
			<Dialog
				open={selectedId !== null}
				onOpenChange={open => {
					if (!open) setSelectedId(null)
				}}
			>
				<DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>{detail ? detail.referenceNo : "Journal Entry"}</DialogTitle>
						<DialogDescription>
							{detail ? `${detail.period} · ${detail.description}` : ""}
						</DialogDescription>
					</DialogHeader>

					{detail ? (
						<div className="space-y-4 text-sm">
							<div className="flex flex-wrap items-center gap-2">
								<span
									className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(detail.status)}`}
								>
									{detail.status}
								</span>
								<span className="text-muted-foreground text-xs">
									{detail.isManual ? "Manual entry" : "Generated entry"}
								</span>
								{detail.reversedEntryId ? (
									<span className="text-xs text-rose-600">
										Reverses entry #{detail.reversedEntryId}
									</span>
								) : null}
							</div>

							{/* Source trace + ledger drill links */}
							<div className="bg-muted rounded-md border p-3 text-xs">
								<p className="mb-1 font-semibold text-slate-600">Source & Ledger Trace</p>
								<p className="text-slate-600">
									Source: {formatSourceModule(detail.source.sourceModule)}
									{detail.source.sourceReference
										? ` · ${detail.source.sourceReference}`
										: detail.source.sourceDocumentId
											? ` · ${detail.source.sourceDocumentId}`
											: ""}
								</p>
								<div className="mt-2 flex flex-wrap gap-2">
									{sourceModuleHref(detail.source.sourceModule) ? (
										<Link
											href={sourceModuleHref(detail.source.sourceModule)!}
											className="text-primary underline"
										>
											Open source module
										</Link>
									) : null}
									<Link
										href={"/accounting/general-ledger" as Route}
										className="text-primary underline"
									>
										View ledger impact
									</Link>
								</div>
							</div>

							{/* Lines */}
							<div>
								<h4 className="mb-1 text-xs font-semibold text-slate-600">Journal Lines</h4>
								<table className="min-w-full text-xs">
									<thead>
										<tr className="border-b text-left text-slate-500">
											<th className="py-1 pr-2">Account</th>
											<th className="py-1 pr-2 text-right">Debit</th>
											<th className="py-1 pr-2 text-right">Credit</th>
											<th className="py-1">Memo</th>
										</tr>
									</thead>
									<tbody>
										{detail.lines.map(line => (
											<tr key={line.id} className="border-b last:border-0">
												<td className="py-1 pr-2 font-mono">
													{line.accountCode} · {line.accountTitle}
												</td>
												<td className="py-1 pr-2 text-right font-mono">
													{formatCurrency(line.debitAmount)}
												</td>
												<td className="py-1 pr-2 text-right font-mono">
													{formatCurrency(line.creditAmount)}
												</td>
												<td className="py-1 text-slate-500">{line.remarks ?? "—"}</td>
											</tr>
										))}
									</tbody>
									<tfoot>
										<tr className="border-t font-semibold">
											<td className="py-1 pr-2 text-right">Totals</td>
											<td className="py-1 pr-2 text-right font-mono">
												{formatCurrency(detail.totalDebit)}
											</td>
											<td className="py-1 pr-2 text-right font-mono">
												{formatCurrency(detail.totalCredit)}
											</td>
											<td />
										</tr>
									</tfoot>
								</table>
							</div>

							{detail.notes ? (
								<div className="rounded-md border bg-amber-50 p-3 text-xs text-amber-700">
									<p className="mb-0.5 font-semibold">Notes</p>
									<p>{detail.notes}</p>
								</div>
							) : null}

							{/* Actions */}
							<div className="flex flex-wrap items-center gap-2 border-t pt-3">
								{isSuperAdmin && detail.status === "Draft" && (
									<Button size="sm" variant="outline" onClick={() => openEdit(detail)}>
										Edit
									</Button>
								)}
								{detail.status === "Draft" && (
									<Button
										size="sm"
										variant="outline"
										onClick={() => handleReview(detail)}
										disabled={reviewMutation.isPending}
									>
										Submit for Review
									</Button>
								)}
								{(detail.status === "Draft" || detail.status === "For Review") && (
									<Button
										size="sm"
										onClick={() => handlePost(detail)}
										disabled={postMutation.isPending}
									>
										Post
									</Button>
								)}
								{detail.status === "Posted" && (
									<div className="flex w-full flex-wrap items-center gap-2">
										<Input
											value={reverseReason}
											onChange={e => setReverseReason(e.target.value)}
											placeholder="Reversal reason (optional)"
											className="h-8 max-w-xs"
										/>
										<Button
											size="sm"
											variant="outline"
											onClick={() => handleReverse(detail)}
											disabled={reverseMutation.isPending}
										>
											Reverse
										</Button>
									</div>
								)}
								{detail.status === "Posted" || detail.status === "Reversed" ? (
									<span className="text-muted-foreground text-xs">
										Posted entries cannot be edited.
									</span>
								) : null}
							</div>
						</div>
					) : null}
				</DialogContent>
			</Dialog>

			{/* ── Create manual journal (Super Administrator) ── */}
			<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
				<DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>
							{formMode === "edit" ? "Edit Journal Entry" : "New Manual Journal"}
						</DialogTitle>
						<DialogDescription>
							Balanced debit and credit lines are required before posting.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-3 text-sm">
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-1.5">
								<label className="text-sm font-medium">GL Date</label>
								<input
									type="date"
									value={createDate}
									onChange={e => setCreateDate(e.target.value)}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								/>
							</div>
							<div className="space-y-1.5">
								<label className="text-sm font-medium">Period</label>
								<select
									value={createPeriodId}
									onChange={e => setCreatePeriodId(e.target.value)}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								>
									<option value="">— Select period —</option>
									{periods.map(period => (
										<option key={period.id} value={period.id}>
											{period.label} ({period.status})
										</option>
									))}
								</select>
							</div>
						</div>
						{formMode === "create" ? (
							<div className="space-y-1.5 rounded-lg border border-[#204888]/15 bg-[#204888]/5 p-3">
								<label className="text-sm font-medium">Manual journal source</label>
								<select
									value={createJournalSource}
									onChange={event => applyJournalSource(event.target.value as ManualJournalSource)}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								>
									{MANUAL_JOURNAL_SOURCES.map(source => (
										<option key={source} value={source}>
											{manualJournalSourceLabel(source)}
										</option>
									))}
								</select>
								<p className="text-xs text-slate-500">
									Selecting a source preselects the usual debit and credit accounts. You can change
									either account below.
								</p>
								{isBookJournalSource(createJournalSource) ? (
									<div className="mt-3 space-y-1.5 border-t border-[#204888]/10 pt-3">
										<label className="text-sm font-medium">Specific journal record</label>
										<select
											value={createSourceDocumentId}
											onChange={event => {
												const record = sourceDocuments.find(
													candidate => String(candidate.id) === event.target.value
												)
												if (record) applySourceDocument(record)
												else setCreateSourceDocumentId("")
											}}
											className="bg-background h-9 w-full rounded-md border px-2 text-sm"
											disabled={sourceDocumentsQuery.isLoading}
										>
											<option value="">
												{sourceDocumentsQuery.isLoading
													? "Loading source records…"
													: "— Select a source record —"}
											</option>
											{sourceDocuments.map(record => (
												<option key={record.id} value={record.id}>
													{sourceDocumentLabel(record)}
												</option>
											))}
										</select>
										{selectedSourceDocument ? (
											<p className="text-xs font-medium text-[#204888]">
												{formatCurrency(sourceDocumentAmount(selectedSourceDocument))} was applied
												to the debit and credit lines.
											</p>
										) : null}
										<p className="text-xs text-slate-500">
											The selected record is linked once; you can still edit the preset accounts and
											amounts.
										</p>
									</div>
								) : null}
							</div>
						) : null}
						<div className="space-y-1.5">
							<label className="text-sm font-medium">Brief Description / Explanation</label>
							<Input
								value={createDescription}
								onChange={e => setCreateDescription(e.target.value)}
								placeholder="e.g. Accrual of December utilities"
							/>
						</div>
						<div className="space-y-1.5">
							<label className="text-sm font-medium">Notes (optional)</label>
							<Input
								value={createNotes}
								onChange={e => setCreateNotes(e.target.value)}
								placeholder="Internal remarks for this entry"
							/>
						</div>

						<div className="space-y-2">
							<div className="flex items-center justify-between">
								<label className="text-sm font-medium">Journal Lines</label>
								<Button
									size="sm"
									variant="outline"
									onClick={() => setCreateLines(prev => [...prev, emptyLine()])}
								>
									Add Line
								</Button>
							</div>
							<div className="grid grid-cols-12 gap-1.5 px-1 text-[10px] font-semibold uppercase text-slate-500">
								<span className="col-span-5">Account Title</span>
								<span className="col-span-3">Debit</span>
								<span className="col-span-3">Credit</span>
							</div>
							{createLines.map((line, index) => (
								<div key={index} className="grid grid-cols-12 items-center gap-1.5">
									<select
										value={line.accountId}
										onChange={e =>
											setCreateLines(prev =>
												prev.map((l, i) => (i === index ? { ...l, accountId: e.target.value } : l))
											)
										}
										className="bg-background col-span-5 h-8 rounded-md border px-1.5 text-xs"
									>
										<option value="">— Account —</option>
										{accounts.map(account => (
											<option key={account.id} value={account.id}>
												{account.accountCode} — {account.title}
											</option>
										))}
									</select>
									<Input
										type="number"
										step="0.01"
										value={line.debit}
										onChange={e =>
											setCreateLines(prev =>
												prev.map((l, i) => (i === index ? { ...l, debit: e.target.value } : l))
											)
										}
										placeholder="Debit"
										className="col-span-3 h-8 text-xs"
									/>
									<Input
										type="number"
										step="0.01"
										value={line.credit}
										onChange={e =>
											setCreateLines(prev =>
												prev.map((l, i) => (i === index ? { ...l, credit: e.target.value } : l))
											)
										}
										placeholder="Credit"
										className="col-span-3 h-8 text-xs"
									/>
									<button
										type="button"
										onClick={() =>
											setCreateLines(prev =>
												prev.length > 2 ? prev.filter((_, i) => i !== index) : prev
											)
										}
										className="col-span-1 text-slate-400 hover:text-rose-600"
										aria-label="Remove line"
									>
										×
									</button>
								</div>
							))}
							<div className="flex justify-end gap-4 text-xs">
								<span>Debit: {formatCurrency(createTotals.debit)}</span>
								<span>Credit: {formatCurrency(createTotals.credit)}</span>
								<span className={createTotals.balanced ? "text-emerald-600" : "text-rose-600"}>
									{createTotals.balanced ? "Balanced" : "Unbalanced"}
								</span>
							</div>
						</div>

						{createError ? <p className="text-xs text-rose-600">{createError}</p> : null}

						<div className="flex justify-end gap-2 border-t pt-3">
							<Button variant="outline" onClick={() => setIsCreateOpen(false)}>
								Cancel
							</Button>
							<Button
								onClick={handleSubmit}
								disabled={createMutation.isPending || updateMutation.isPending}
							>
								{formMode === "edit" ? "Save Changes" : "Create Journal"}
							</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
