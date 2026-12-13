"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage as getErrorMessage } from "@/core/lib/api-error"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModuleSearchFilterRow,
} from "@/features/gam/components/module-primitives"
import {
	useAutoMatchReconciliationMutation,
	useCompleteReconciliationSessionMutation,
	useCreateReconciliationSessionMutation,
	useExportReconciliationSessionMutation,
	useImportReconciliationStatementMutation,
	useManualMatchReconciliationMutation,
	useReconciliationAuditQuery,
	useReconciliationItemsQuery,
	useReconciliationSessionsQuery,
	useReopenReconciliationSessionMutation,
	useResolveReconciliationExceptionMutation,
	useUnmatchReconciliationMutation,
	type ReconciliationItem,
	type ReconciliationSession,
} from "@/features/reconciliation/api/use-reconciliation"
import { useTreasuryBankAccountsQuery } from "@/features/treasury/api/use-treasury"

import { RecordModal } from "./components/record-modal"

type ReconciliationTab = "sessions" | "matching" | "exceptions" | "audit" | "history"

const EXCEPTION_TYPES = [
	"None",
	"Bank Charge",
	"Interest",
	"Duplicate",
	"Timing Difference",
	"Missing Book Entry",
	"Missing Statement Entry",
	"Correction",
] as const
type ExceptionType = (typeof EXCEPTION_TYPES)[number]

type CreateSessionFormState = {
	bankAccountId: string
	period: string
	openingBalance: string
	statementBalance: string
	tolerance: string
	notes: string
}

type ImportFormState = {
	fileName: string
	csvContent: string
	manualRows: ManualRowState[]
}

type ManualRowState = {
	transactionDate: string
	amount: string
	reference: string
	description: string
}

type ResolutionFormState = {
	exceptionType: ExceptionType
	resolutionNotes: string
}

type ManualMatchFormState = {
	bookItemId: string
}

const ALL_FILTER_VALUE = "__all"

function formatCurrency(value: string | number) {
	const parsed = typeof value === "number" ? value : Number(value)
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
	return parsed.toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function formatDateTime(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function formatSessionStatus(status: ReconciliationSession["status"]) {
	if (status === "InReview") return "In Review"
	return status
}

function getStatusBadgeClass(status: string) {
	const normalized = status.toLowerCase()
	if (["closed", "matched", "locked"].includes(normalized)) {
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	}
	if (["inreview", "in review"].includes(normalized)) {
		return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
	}
	if (["open"].includes(normalized)) {
		return "bg-indigo-100 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
	}
	if (["excepted"].includes(normalized)) {
		return "bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300"
	}
	if (["unmatched"].includes(normalized)) {
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
	}
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function buildEmptyManualRow(): ManualRowState {
	return {
		transactionDate: new Date().toISOString().slice(0, 10),
		amount: "0.00",
		reference: "",
		description: "",
	}
}

function buildEmptyImportForm(): ImportFormState {
	return { fileName: "", csvContent: "", manualRows: [buildEmptyManualRow()] }
}

function buildEmptyCreateForm(): CreateSessionFormState {
	const month = new Date().toISOString().slice(0, 7)
	return {
		bankAccountId: "",
		period: month,
		openingBalance: "0.00",
		statementBalance: "0.00",
		tolerance: "0.05",
		notes: "",
	}
}

function EmptyRow({ colSpan, message }: { colSpan: number; message: string }) {
	return (
		<tr>
			<td colSpan={colSpan} className="text-muted-foreground px-4 py-6 text-center text-sm">
				{message}
			</td>
		</tr>
	)
}

export default function ReconciliationPage() {
	const router = useRouter()
	const searchParams = useSearchParams()
	const requestedTab = searchParams.get("tab")
	const activeTab: ReconciliationTab =
		requestedTab === "matching" ||
		requestedTab === "exceptions" ||
		requestedTab === "audit" ||
		requestedTab === "history"
			? requestedTab
			: "sessions"
	function setActiveTab(tab: ReconciliationTab) {
		const query = new URLSearchParams(searchParams.toString())
		if (tab === "sessions") query.delete("tab")
		else query.set("tab", tab)
		router.replace(
			query.size ? `/accounting/reconciliation?${query}` : "/accounting/reconciliation",
			{ scroll: false }
		)
	}
	const [statusFilter, setStatusFilter] = useState<string>(ALL_FILTER_VALUE)
	const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null)
	const [sessionSearch, setSessionSearch] = useState("")
	const [matchingSearch, setMatchingSearch] = useState("")
	const [exceptionSearch, setExceptionSearch] = useState("")
	const [historySearch, setHistorySearch] = useState("")

	const [createOpen, setCreateOpen] = useState(false)
	const [createForm, setCreateForm] = useState<CreateSessionFormState>(buildEmptyCreateForm)
	const [createError, setCreateError] = useState<string | null>(null)

	const [importOpen, setImportOpen] = useState(false)
	const [importForm, setImportForm] = useState<ImportFormState>(buildEmptyImportForm)
	const [importError, setImportError] = useState<string | null>(null)

	const [resolveOpen, setResolveOpen] = useState(false)
	const [resolveItem, setResolveItem] = useState<ReconciliationItem | null>(null)
	const [resolveForm, setResolveForm] = useState<ResolutionFormState>({
		exceptionType: "Bank Charge",
		resolutionNotes: "",
	})
	const [resolveError, setResolveError] = useState<string | null>(null)

	const [manualMatchOpen, setManualMatchOpen] = useState(false)
	const [manualMatchItem, setManualMatchItem] = useState<ReconciliationItem | null>(null)
	const [manualMatchForm, setManualMatchForm] = useState<ManualMatchFormState>({ bookItemId: "" })
	const [manualMatchError, setManualMatchError] = useState<string | null>(null)

	const sessionsQuery = useReconciliationSessionsQuery(undefined, true)
	const sessions = sessionsQuery.data ?? []
	const bankAccountsQuery = useTreasuryBankAccountsQuery(undefined, true)
	const bankAccounts = bankAccountsQuery.data ?? []
	const currentSession = sessions.find(session => session.id === selectedSessionId) ?? null
	const itemsQuery = useReconciliationItemsQuery(
		selectedSessionId ? { sessionId: selectedSessionId } : undefined,
		Boolean(selectedSessionId)
	)
	const auditQuery = useReconciliationAuditQuery(selectedSessionId, activeTab === "audit")
	const currentItems = itemsQuery.data ?? []
	const auditEvents = auditQuery.data ?? []

	const createMutation = useCreateReconciliationSessionMutation()
	const importMutation = useImportReconciliationStatementMutation()
	const autoMatchMutation = useAutoMatchReconciliationMutation()
	const completeMutation = useCompleteReconciliationSessionMutation()
	const reopenMutation = useReopenReconciliationSessionMutation()
	const exportMutation = useExportReconciliationSessionMutation()
	const manualMatchMutation = useManualMatchReconciliationMutation()
	const unmatchMutation = useUnmatchReconciliationMutation()
	const resolveMutation = useResolveReconciliationExceptionMutation()

	useEffect(() => {
		const preferred =
			sessions.find(s => s.status === "InReview") ??
			sessions.find(s => s.status === "Open") ??
			sessions[0] ??
			null
		if (!preferred) {
			if (selectedSessionId !== null) setSelectedSessionId(null)
			return
		}
		if (selectedSessionId === null || !sessions.some(s => s.id === selectedSessionId)) {
			setSelectedSessionId(preferred.id)
		}
	}, [selectedSessionId, sessions])

	const pageError = sessionsQuery.error ?? itemsQuery.error
	const isInitialLoading = sessionsQuery.isLoading && sessions.length === 0

	const summaryMetrics = useMemo(() => {
		const open = sessions.filter(s => s.status === "Open")
		const inReview = sessions.filter(s => s.status === "InReview")
		const closed = sessions.filter(s => s.status === "Closed")
		const variance = sessions.filter(s => !s.withinTolerance && s.status !== "Closed")
		const exceptionHeavy = sessions.filter(s => s.exceptionHeavy)
		return {
			openSessions: open.length,
			inReviewSessions: inReview.length,
			closedSessions: closed.length,
			varianceSessions: variance.length,
			exceptionHeavySessions: exceptionHeavy.length,
			unresolvedItems: sessions.reduce((sum, s) => sum + s.unmatchedItems + s.exceptionItems, 0),
		}
	}, [sessions])

	const filteredSessions = useMemo(() => {
		const search = sessionSearch.trim().toLowerCase()
		return sessions
			.filter(s => {
				if (statusFilter === ALL_FILTER_VALUE) return true
				if (statusFilter === "Variance") return !s.withinTolerance && s.status !== "Closed"
				if (statusFilter === "ExceptionHeavy") return s.exceptionHeavy
				return s.status === statusFilter
			})
			.filter(s => {
				if (!search) return true
				return [s.period, s.bankAccountName, s.bankName ?? "", formatSessionStatus(s.status)]
					.join(" ")
					.toLowerCase()
					.includes(search)
			})
	}, [sessionSearch, sessions, statusFilter])

	const matchedItems = useMemo(() => {
		const rows = currentItems.filter(
			item => item.matchStatus === "Matched" || item.matchStatus === "Locked"
		)
		const search = matchingSearch.trim().toLowerCase()
		if (!search) return rows
		return rows.filter(item =>
			[item.reference ?? "", item.description ?? "", item.sourceRef ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}, [currentItems, matchingSearch])

	const unmatchedBookItems = useMemo(
		() => currentItems.filter(item => item.side === "Book" && item.matchStatus === "Unmatched"),
		[currentItems]
	)

	const exceptionItems = useMemo(() => {
		const rows = currentItems.filter(
			item => item.matchStatus === "Unmatched" || item.matchStatus === "Excepted"
		)
		const search = exceptionSearch.trim().toLowerCase()
		if (!search) return rows
		return rows.filter(item =>
			[item.reference ?? "", item.description ?? "", item.resolutionNotes ?? "", item.exceptionType]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}, [currentItems, exceptionSearch])

	const historySessions = useMemo(() => {
		const rows = sessions.filter(s => s.status === "Closed")
		const search = historySearch.trim().toLowerCase()
		if (!search) return rows
		return rows.filter(s =>
			[s.period, s.bankAccountName, s.closedByName ?? ""].join(" ").toLowerCase().includes(search)
		)
	}, [historySearch, sessions])

	function openCreateModal() {
		setCreateForm(buildEmptyCreateForm())
		setCreateError(null)
		setCreateOpen(true)
	}

	function openImportModal() {
		setImportForm(buildEmptyImportForm())
		setImportError(null)
		setImportOpen(true)
	}

	function openResolveModal(item: ReconciliationItem) {
		setResolveItem(item)
		setResolveForm({
			exceptionType:
				(item.exceptionType === "None" ? "Bank Charge" : (item.exceptionType as ExceptionType)) ??
				"Bank Charge",
			resolutionNotes: item.resolutionNotes ?? "",
		})
		setResolveError(null)
		setResolveOpen(true)
	}

	function openManualMatchModal(item: ReconciliationItem) {
		setManualMatchItem(item)
		setManualMatchForm({ bookItemId: "" })
		setManualMatchError(null)
		setManualMatchOpen(true)
	}

	function updateManualRow(index: number, field: keyof ManualRowState, value: string) {
		setImportForm(prev => ({
			...prev,
			manualRows: prev.manualRows.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
		}))
	}

	function addManualRow() {
		setImportForm(prev => ({ ...prev, manualRows: [...prev.manualRows, buildEmptyManualRow()] }))
	}

	function removeManualRow(index: number) {
		setImportForm(prev => ({
			...prev,
			manualRows:
				prev.manualRows.length === 1
					? [buildEmptyManualRow()]
					: prev.manualRows.filter((_, i) => i !== index),
		}))
	}

	async function handleReadImportFile(file: File) {
		try {
			const csvContent = await file.text()
			setImportForm(prev => ({ ...prev, fileName: file.name, csvContent }))
			setImportError(null)
		} catch (error) {
			setImportError(getErrorMessage(error, "Unable to read the CSV file."))
		}
	}

	function selectSession(session: ReconciliationSession) {
		setSelectedSessionId(session.id)
		setActiveTab(session.status === "Closed" ? "history" : "matching")
	}

	async function handleCreateSession() {
		const bankAccountId = Number(createForm.bankAccountId)
		if (!Number.isFinite(bankAccountId) || bankAccountId <= 0) {
			setCreateError("Select a bank account.")
			return
		}
		if (!/^\d{4}-\d{2}$/.test(createForm.period.trim())) {
			setCreateError("Period must be in YYYY-MM format.")
			return
		}

		try {
			setCreateError(null)
			const created = await createMutation.mutateAsync({
				bankAccountId,
				period: createForm.period.trim(),
				openingBalance: createForm.openingBalance.trim() || undefined,
				statementBalance: createForm.statementBalance.trim() || undefined,
				tolerance: createForm.tolerance.trim() || undefined,
				notes: createForm.notes.trim() || undefined,
			})
			toast.success(
				`Reconciliation session for ${created.bankAccountName} (${created.period}) opened.`
			)
			setSelectedSessionId(created.id)
			setCreateOpen(false)
			setActiveTab("matching")
		} catch (error) {
			setCreateError(getErrorMessage(error, "Unable to open the reconciliation session."))
		}
	}

	async function handleImportStatement() {
		if (!currentSession) {
			setImportError("Select a session first.")
			return
		}
		const manualRows = importForm.manualRows.filter(row =>
			[row.transactionDate, row.amount, row.reference, row.description].some(
				value => value.trim().length > 0
			)
		)

		if (!importForm.csvContent.trim() && manualRows.length === 0) {
			setImportError("Upload a CSV file or enter at least one statement row.")
			return
		}

		try {
			setImportError(null)
			await importMutation.mutateAsync({
				sessionId: currentSession.id,
				fileName: importForm.fileName || undefined,
				csvContent: importForm.csvContent.trim() || undefined,
				items:
					manualRows.length > 0
						? manualRows.map(row => ({
								transactionDate: row.transactionDate,
								amount: Number(row.amount).toFixed(2),
								reference: row.reference.trim() || undefined,
								description: row.description.trim() || undefined,
							}))
						: undefined,
			})
			toast.success("Statement items imported.")
			setImportOpen(false)
		} catch (error) {
			setImportError(getErrorMessage(error, "Unable to import the statement."))
		}
	}

	async function handleAutoMatch() {
		if (!currentSession) return
		try {
			await autoMatchMutation.mutateAsync({ sessionId: currentSession.id })
			toast.success("Auto-match completed.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Auto-match failed."))
		}
	}

	async function handleCompleteSession(session: ReconciliationSession) {
		if (
			!window.confirm(
				`Close reconciliation for ${session.bankAccountName} • ${session.period}? Matched items will be locked.`
			)
		) {
			return
		}
		try {
			await completeMutation.mutateAsync({ id: session.id })
			toast.success(`Session ${session.period} closed and matched items locked.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to close the session."))
		}
	}

	async function handleExport(session: ReconciliationSession) {
		try {
			const result = await exportMutation.mutateAsync({ id: session.id })
			const blob = new Blob([result.content], { type: result.contentType })
			const url = URL.createObjectURL(blob)
			const link = document.createElement("a")
			link.href = url
			link.download = result.fileName
			document.body.appendChild(link)
			link.click()
			document.body.removeChild(link)
			URL.revokeObjectURL(url)
			toast.success(`Exported ${result.fileName}.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to export the session."))
		}
	}

	async function handleReopen(session: ReconciliationSession) {
		if (!window.confirm(`Reopen ${session.period}? Locked items will be returned to matched.`)) {
			return
		}
		try {
			await reopenMutation.mutateAsync({ id: session.id })
			toast.success(`Session ${session.period} reopened.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to reopen the session."))
		}
	}

	async function handleManualMatch() {
		if (!currentSession || !manualMatchItem) return
		const bookItemId = Number(manualMatchForm.bookItemId)
		if (!Number.isFinite(bookItemId) || bookItemId <= 0) {
			setManualMatchError("Pick a book-side item to match against.")
			return
		}

		try {
			setManualMatchError(null)
			await manualMatchMutation.mutateAsync({
				sessionId: currentSession.id,
				statementItemId: manualMatchItem.id,
				bookItemId,
			})
			toast.success("Items matched manually.")
			setManualMatchOpen(false)
			setManualMatchItem(null)
		} catch (error) {
			setManualMatchError(getErrorMessage(error, "Unable to match the items."))
		}
	}

	async function handleUnmatch(item: ReconciliationItem) {
		try {
			await unmatchMutation.mutateAsync({ itemId: item.id })
			toast.success("Items unmatched.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to unmatch the item."))
		}
	}

	async function handleResolveException() {
		if (!resolveItem) return
		if (!resolveForm.resolutionNotes.trim()) {
			setResolveError("Resolution notes are required.")
			return
		}
		try {
			setResolveError(null)
			await resolveMutation.mutateAsync({
				itemId: resolveItem.id,
				exceptionType: resolveForm.exceptionType,
				resolutionNotes: resolveForm.resolutionNotes.trim(),
			})
			toast.success(
				resolveForm.exceptionType === "None"
					? "Exception cleared."
					: `Exception recorded as ${resolveForm.exceptionType}.`
			)
			setResolveOpen(false)
			setResolveItem(null)
		} catch (error) {
			setResolveError(getErrorMessage(error, "Unable to record the exception."))
		}
	}

	if (isInitialLoading) {
		return (
			<PsmsModulePage
				title="Reconciliation"
				description="Match bank statements to book transactions, resolve exceptions, and close reconciliation sessions."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Reconciliation"
			description="Match bank statements to book transactions, resolve exceptions, and close reconciliation sessions."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button variant="outline" onClick={() => setActiveTab("sessions")}>
						View Sessions
					</Button>
					<Button onClick={openCreateModal}>New Session</Button>
					{currentSession && currentSession.status !== "Closed" ? (
						<>
							<Button variant="outline" onClick={openImportModal}>
								Import Statement
							</Button>
							<Button variant="outline" onClick={handleAutoMatch}>
								Refresh Book &amp; Auto-Match
							</Button>
							<Button onClick={() => handleCompleteSession(currentSession)}>
								Validate &amp; Close
							</Button>
						</>
					) : null}
					{currentSession?.status === "Closed" ? (
						<Button variant="outline" onClick={() => handleReopen(currentSession)}>
							Reopen Session
						</Button>
					) : null}
					{currentSession ? (
						<Button variant="outline" onClick={() => handleExport(currentSession)}>
							Export CSV
						</Button>
					) : null}
				</div>
			}
		>
			<div className="space-y-5">
				{pageError ? (
					<div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
						{getErrorMessage(pageError, "Unable to load reconciliation data.")}
					</div>
				) : null}

				<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
					<ModuleMetricCard label="Open" value={summaryMetrics.openSessions} />
					<ModuleMetricCard label="In Review" value={summaryMetrics.inReviewSessions} />
					<ModuleMetricCard label="Closed" value={summaryMetrics.closedSessions} />
					<ModuleMetricCard label="Variance" value={summaryMetrics.varianceSessions} />
					<ModuleMetricCard label="Exception-Heavy" value={summaryMetrics.exceptionHeavySessions} />
					<ModuleMetricCard label="Open Exceptions" value={summaryMetrics.unresolvedItems} />
				</div>

				{currentSession ? (
					<div className="bg-card rounded-xl border p-4">
						<div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
							<div>
								<h3 className="text-base font-semibold">
									{currentSession.bankAccountName} • {currentSession.period}
								</h3>
								<p className="text-muted-foreground mt-1 text-sm">
									{currentSession.bankName ?? "—"} • Tolerance{" "}
									{formatCurrency(currentSession.tolerance)}
								</p>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								<span
									className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(currentSession.status)}`}
								>
									{formatSessionStatus(currentSession.status)}
								</span>
								{!currentSession.withinTolerance && currentSession.status !== "Closed" ? (
									<span className="rounded-full bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
										Variance &gt; Tolerance
									</span>
								) : null}
								{currentSession.exceptionHeavy ? (
									<span className="rounded-full bg-violet-100 px-2 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">
										Exception-Heavy
									</span>
								) : null}
							</div>
						</div>
						<div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
							<ModuleMetricCard
								label="Opening Balance"
								value={formatCurrency(currentSession.openingBalance)}
							/>
							<ModuleMetricCard
								label="Statement Balance"
								value={formatCurrency(currentSession.statementBalance)}
							/>
							<ModuleMetricCard
								label="Book Balance"
								value={formatCurrency(currentSession.bookBalance)}
							/>
							<ModuleMetricCard
								label="Matched Amount"
								value={formatCurrency(currentSession.matchedAmount)}
							/>
							<ModuleMetricCard
								label="Unreconciled"
								value={formatCurrency(currentSession.unreconciledAmount)}
							/>
							<ModuleMetricCard label="Variance" value={formatCurrency(currentSession.variance)} />
						</div>
					</div>
				) : null}

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as ReconciliationTab)}>
					<TabsList className="border-border/70 bg-muted/30 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						<TabsTrigger value="sessions">Sessions</TabsTrigger>
						<TabsTrigger value="matching">Matching</TabsTrigger>
						<TabsTrigger value="exceptions">Exceptions</TabsTrigger>
						<TabsTrigger value="audit">Audit Trail</TabsTrigger>
						<TabsTrigger value="history">History</TabsTrigger>
					</TabsList>

					<TabsContent value="sessions" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={sessionSearch}
									onChange={event => setSessionSearch(event.target.value)}
									placeholder="Search reconciliation sessions"
									className="md:col-span-2"
								/>
								<Select
									value={statusFilter}
									items={{
										[ALL_FILTER_VALUE]: "All Statuses",
										Open: "Open",
										InReview: "In Review",
										Closed: "Closed",
										Variance: "Variance",
										ExceptionHeavy: "Exception-Heavy",
									}}
									onValueChange={value => setStatusFilter(value ?? ALL_FILTER_VALUE)}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={ALL_FILTER_VALUE}>All Statuses</SelectItem>
										<SelectItem value="Open">Open</SelectItem>
										<SelectItem value="InReview">In Review</SelectItem>
										<SelectItem value="Closed">Closed</SelectItem>
										<SelectItem value="Variance">Variance</SelectItem>
										<SelectItem value="ExceptionHeavy">Exception-Heavy</SelectItem>
									</SelectContent>
								</Select>
								<Button onClick={openCreateModal}>Open New Session</Button>
							</ModuleSearchFilterRow>

							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Reconciliation sessions"
								className="mt-5"
							>
								<table className="w-full min-w-240 border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Bank Account</th>
											<th className="px-4 py-3 wrap-normal">Period</th>
											<th className="px-4 py-3 wrap-normal">Status</th>
											<th className="px-4 py-3 text-right wrap-normal">Variance</th>
											<th className="px-4 py-3 wrap-normal">Matched</th>
											<th className="px-4 py-3 wrap-normal">Exceptions</th>
											<th className="px-4 py-3 text-right wrap-normal">Actions</th>
										</tr>
									</thead>
									<tbody>
										{filteredSessions.length === 0 ? (
											<EmptyRow
												colSpan={7}
												message="No reconciliation sessions match the current filters."
											/>
										) : (
											filteredSessions.map(session => (
												<tr key={session.id} className="border-t">
													<td className="px-4 py-3">
														<div className="font-medium">{session.bankAccountName}</div>
														<div className="text-muted-foreground text-xs">
															{session.bankName ?? "—"}
														</div>
													</td>
													<td className="px-4 py-3 font-medium">{session.period}</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(session.status)}`}
														>
															{formatSessionStatus(session.status)}
														</span>
													</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(session.variance)}
													</td>
													<td className="px-4 py-3">
														{session.matchedItems}/{session.totalItems}
													</td>
													<td className="px-4 py-3">{session.exceptionItems}</td>
													<td className="px-4 py-3 text-right">
														<RowActionsMenu
															label={`Actions for ${session.bankAccountName} ${session.period}`}
														>
															<Button variant="outline" onClick={() => selectSession(session)}>
																Open
															</Button>
															{session.status !== "Closed" ? (
																<Button onClick={() => handleCompleteSession(session)}>
																	Close
																</Button>
															) : null}
														</RowActionsMenu>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>
						</div>
					</TabsContent>

					<TabsContent value="matching" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={matchingSearch}
									onChange={event => setMatchingSearch(event.target.value)}
									placeholder="Search matched or pending items"
									className="md:col-span-2"
								/>
								{currentSession && currentSession.status !== "Closed" ? (
									<>
										<Button variant="outline" onClick={openImportModal}>
											Import Statement
										</Button>
										<Button onClick={handleAutoMatch}>Refresh Book &amp; Auto-Match</Button>
									</>
								) : null}
							</ModuleSearchFilterRow>

							<div className="grid gap-4 lg:grid-cols-2">
								<div className="min-w-0">
									<div className="px-4 py-2 text-xs font-semibold tracking-wide uppercase">
										Statement Items
									</div>
									<RecordTableViewport
										appearance="source-document"
										sizing="natural"
										label="Bank statement items"
									>
										<table className="w-full min-w-112 border-collapse text-sm">
											<thead>
												<tr className="text-left">
													<th className="px-4 py-3 wrap-normal">Date</th>
													<th className="px-4 py-3 wrap-normal">Ref</th>
													<th className="px-4 py-3 text-right wrap-normal">Amount</th>
													<th className="px-4 py-3 wrap-normal">Status</th>
													<th className="px-4 py-3 text-right wrap-normal">Action</th>
												</tr>
											</thead>
											<tbody>
												{!currentSession ? (
													<EmptyRow colSpan={5} message="Select or create a session first." />
												) : currentItems.filter(i => i.side === "Statement").length === 0 ? (
													<EmptyRow colSpan={5} message="No statement items imported yet." />
												) : (
													currentItems
														.filter(i => i.side === "Statement")
														.map(item => (
															<tr key={item.id} className="border-t">
																<td className="px-4 py-3">{formatDate(item.transactionDate)}</td>
																<td className="px-4 py-3 font-mono text-xs">
																	{item.reference ?? "—"}
																</td>
																<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
																	{formatCurrency(item.amount)}
																</td>
																<td className="px-4 py-3">
																	<span
																		className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(item.matchStatus)}`}
																	>
																		{item.matchStatus}
																	</span>
																</td>
																<td className="px-4 py-3 text-right">
																	{item.matchStatus === "Unmatched" &&
																	currentSession.status !== "Closed" ? (
																		<RowActionsMenu
																			label={`Actions for statement ${item.reference || item.id}`}
																		>
																			<Button
																				variant="outline"
																				onClick={() => openManualMatchModal(item)}
																			>
																				Match
																			</Button>
																		</RowActionsMenu>
																	) : item.matchStatus === "Matched" &&
																	  currentSession.status !== "Closed" ? (
																		<RowActionsMenu
																			label={`Actions for statement ${item.reference || item.id}`}
																		>
																			<Button variant="outline" onClick={() => handleUnmatch(item)}>
																				Unmatch
																			</Button>
																		</RowActionsMenu>
																	) : item.matchStatus === "Locked" ? (
																		<span className="text-muted-foreground text-xs">Locked</span>
																	) : null}
																</td>
															</tr>
														))
												)}
											</tbody>
										</table>
									</RecordTableViewport>
								</div>

								<div className="min-w-0">
									<div className="px-4 py-2 text-xs font-semibold tracking-wide uppercase">
										Book Items
									</div>
									<RecordTableViewport
										appearance="source-document"
										sizing="natural"
										label="Reconciliation book items"
									>
										<table className="w-full min-w-112 border-collapse text-sm">
											<thead>
												<tr className="text-left">
													<th className="px-4 py-3 wrap-normal">Date</th>
													<th className="px-4 py-3 wrap-normal">Source</th>
													<th className="px-4 py-3 text-right wrap-normal">Amount</th>
													<th className="px-4 py-3 wrap-normal">Status</th>
												</tr>
											</thead>
											<tbody>
												{!currentSession ? (
													<EmptyRow colSpan={4} message="Select or create a session first." />
												) : currentItems.filter(i => i.side === "Book").length === 0 ? (
													<EmptyRow colSpan={4} message="No book-side items loaded." />
												) : (
													currentItems
														.filter(i => i.side === "Book")
														.map(item => (
															<tr key={item.id} className="border-t">
																<td className="px-4 py-3">{formatDate(item.transactionDate)}</td>
																<td className="px-4 py-3">
																	<div className="font-medium">{item.sourceModule}</div>
																	<div className="text-muted-foreground text-xs">
																		{item.sourceRef ?? "—"}
																	</div>
																</td>
																<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
																	{formatCurrency(item.amount)}
																</td>
																<td className="px-4 py-3">
																	<span
																		className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(item.matchStatus)}`}
																	>
																		{item.matchStatus}
																	</span>
																</td>
															</tr>
														))
												)}
											</tbody>
										</table>
									</RecordTableViewport>
								</div>
							</div>

							<div className="mt-4">
								<h4 className="mb-2 text-sm font-semibold">Matched Pairs</h4>
								<RecordTableViewport
									appearance="source-document"
									sizing="natural"
									label="Matched reconciliation pairs"
									className="mt-5"
								>
									<table className="w-full min-w-112 border-collapse text-sm">
										<thead>
											<tr className="text-left">
												<th className="px-4 py-3 wrap-normal">Statement</th>
												<th className="px-4 py-3 wrap-normal">Book</th>
												<th className="px-4 py-3 text-right wrap-normal">Amount</th>
												<th className="px-4 py-3 wrap-normal">Status</th>
											</tr>
										</thead>
										<tbody>
											{matchedItems.length === 0 ? (
												<EmptyRow colSpan={4} message="No matched pairs yet." />
											) : (
												matchedItems
													.filter(i => i.side === "Statement")
													.map(item => {
														const partner = currentItems.find(
															other => other.id === item.matchedItemId
														)
														return (
															<tr key={item.id} className="border-t">
																<td className="px-4 py-3">
																	<div className="font-medium">{item.reference ?? "—"}</div>
																	<div className="text-muted-foreground text-xs">
																		{formatDate(item.transactionDate)}
																	</div>
																</td>
																<td className="px-4 py-3">
																	<div className="font-medium">{partner?.sourceModule ?? "—"}</div>
																	<div className="text-muted-foreground text-xs">
																		{partner?.sourceRef ?? partner?.reference ?? "—"}
																	</div>
																</td>
																<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
																	{formatCurrency(item.amount)}
																</td>
																<td className="px-4 py-3">
																	<span
																		className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(item.matchStatus)}`}
																	>
																		{item.matchStatus}
																	</span>
																</td>
															</tr>
														)
													})
											)}
										</tbody>
									</table>
								</RecordTableViewport>
							</div>
						</div>
					</TabsContent>

					<TabsContent value="exceptions" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={exceptionSearch}
									onChange={event => setExceptionSearch(event.target.value)}
									placeholder="Search unresolved or excepted items"
									className="md:col-span-3"
								/>
							</ModuleSearchFilterRow>

							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Reconciliation exceptions"
								className="mt-5"
							>
								<table className="w-full min-w-240 border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Side</th>
											<th className="px-4 py-3 wrap-normal">Date</th>
											<th className="px-4 py-3 wrap-normal">Reference</th>
											<th className="px-4 py-3 text-right wrap-normal">Amount</th>
											<th className="px-4 py-3 wrap-normal">Status</th>
											<th className="px-4 py-3 wrap-normal">Exception</th>
											<th className="px-4 py-3 wrap-normal">Notes</th>
											<th className="px-4 py-3 text-right wrap-normal">Action</th>
										</tr>
									</thead>
									<tbody>
										{!currentSession ? (
											<EmptyRow
												colSpan={8}
												message="Select or create a reconciliation session first."
											/>
										) : exceptionItems.length === 0 ? (
											<EmptyRow colSpan={8} message="No unresolved or excepted items." />
										) : (
											exceptionItems.map(item => (
												<tr key={item.id} className="border-t">
													<td className="px-4 py-3">{item.side}</td>
													<td className="px-4 py-3">{formatDate(item.transactionDate)}</td>
													<td className="px-4 py-3 font-mono text-xs">
														{item.reference ?? item.sourceRef ?? "—"}
													</td>
													<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
														{formatCurrency(item.amount)}
													</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${getStatusBadgeClass(item.matchStatus)}`}
														>
															{item.matchStatus}
														</span>
													</td>
													<td className="px-4 py-3 text-xs">{item.exceptionType}</td>
													<td className="px-4 py-3 text-sm">{item.resolutionNotes ?? "—"}</td>
													<td className="px-4 py-3 text-right">
														<RowActionsMenu
															label={`Actions for exception ${item.reference || item.id}`}
														>
															<Button
																variant="outline"
																onClick={() => openResolveModal(item)}
																disabled={currentSession.status === "Closed"}
															>
																Resolve
															</Button>
														</RowActionsMenu>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>
						</div>
					</TabsContent>

					<TabsContent value="audit" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Reconciliation audit trail"
								className="mt-5"
							>
								<table className="w-full border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Timestamp</th>
											<th className="px-4 py-3 wrap-normal">Action</th>
											<th className="px-4 py-3 wrap-normal">Actor</th>
											<th className="px-4 py-3 wrap-normal">Payload</th>
										</tr>
									</thead>
									<tbody>
										{!currentSession ? (
											<EmptyRow colSpan={4} message="Select a session to view audit events." />
										) : auditEvents.length === 0 ? (
											<EmptyRow colSpan={4} message="No audit events recorded yet." />
										) : (
											auditEvents.map(event => (
												<tr key={event.id} className="border-t">
													<td className="px-4 py-3 text-xs">{formatDateTime(event.createdAt)}</td>
													<td className="px-4 py-3 font-mono text-xs">{event.action}</td>
													<td className="px-4 py-3 text-xs">
														{event.actorName ?? event.actorId ?? "system"}
													</td>
													<td className="text-muted-foreground px-4 py-3 font-mono text-xs">
														{event.payload ? JSON.stringify(event.payload) : "—"}
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>
						</div>
					</TabsContent>

					<TabsContent value="history" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={historySearch}
									onChange={event => setHistorySearch(event.target.value)}
									placeholder="Search closed reconciliation sessions"
									className="md:col-span-4"
								/>
							</ModuleSearchFilterRow>

							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								label="Closed reconciliation sessions"
								className="mt-5"
							>
								<table className="w-full min-w-220 border-collapse text-sm">
									<thead>
										<tr className="text-left">
											<th className="px-4 py-3 wrap-normal">Bank Account</th>
											<th className="px-4 py-3 wrap-normal">Period</th>
											<th className="px-4 py-3 wrap-normal">Closed</th>
											<th className="px-4 py-3 wrap-normal">Closed By</th>
											<th className="px-4 py-3 wrap-normal">Matched</th>
											<th className="px-4 py-3 text-right wrap-normal">Variance</th>
											<th className="px-4 py-3 text-right wrap-normal">Actions</th>
										</tr>
									</thead>
									<tbody>
										{historySessions.length === 0 ? (
											<EmptyRow colSpan={7} message="No closed reconciliation sessions yet." />
										) : (
											historySessions.map(session => (
												<tr key={session.id} className="border-t">
													<td className="px-4 py-3 font-medium">{session.bankAccountName}</td>
													<td className="px-4 py-3">{session.period}</td>
													<td className="px-4 py-3">{formatDateTime(session.closedAt)}</td>
													<td className="px-4 py-3">{session.closedByName ?? "—"}</td>
													<td className="px-4 py-3">
														{session.matchedItems}/{session.totalItems}
													</td>
													<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
														{formatCurrency(session.variance)}
													</td>
													<td className="px-4 py-3 text-right">
														<RowActionsMenu
															label={`Actions for ${session.bankAccountName} ${session.period}`}
														>
															<Button variant="outline" onClick={() => handleExport(session)}>
																Export
															</Button>
															<Button variant="outline" onClick={() => handleReopen(session)}>
																Reopen
															</Button>
														</RowActionsMenu>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>
						</div>
					</TabsContent>
				</Tabs>
			</div>

			<RecordModal
				open={createOpen}
				onOpenChange={setCreateOpen}
				title="Open Reconciliation Session"
				description="Open a new reconciliation session for a bank account and period. Book-side items in the period will be loaded automatically."
				saveLabel="Open Session"
				form={
					<div className="space-y-4">
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-1.5">
								<Label>Bank Account</Label>
								<Select
									value={createForm.bankAccountId}
									onValueChange={value =>
										setCreateForm(prev => ({ ...prev, bankAccountId: value ?? "" }))
									}
								>
									<SelectTrigger>
										<SelectValue>
											{createForm.bankAccountId
												? (bankAccounts.find(a => String(a.id) === createForm.bankAccountId)
														?.accountName ?? "Select a bank account")
												: "Select a bank account"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{bankAccounts
											.filter(account => account.status === "Active")
											.map(account => (
												<SelectItem key={account.id} value={String(account.id)}>
													{account.accountName} • {account.bankName}
												</SelectItem>
											))}
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-1.5">
								<Label>Period</Label>
								<Input
									value={createForm.period}
									onChange={event =>
										setCreateForm(prev => ({ ...prev, period: event.target.value }))
									}
									placeholder="2026-05"
								/>
							</div>
						</div>
						<div className="grid gap-3 md:grid-cols-3">
							<div className="space-y-1.5">
								<Label>Opening Balance</Label>
								<Input
									type="number"
									step="0.01"
									value={createForm.openingBalance}
									onChange={event =>
										setCreateForm(prev => ({
											...prev,
											openingBalance: event.target.value,
										}))
									}
								/>
							</div>
							<div className="space-y-1.5">
								<Label>Statement Balance</Label>
								<Input
									type="number"
									step="0.01"
									value={createForm.statementBalance}
									onChange={event =>
										setCreateForm(prev => ({
											...prev,
											statementBalance: event.target.value,
										}))
									}
								/>
							</div>
							<div className="space-y-1.5">
								<Label>Tolerance</Label>
								<Input
									type="number"
									step="0.01"
									value={createForm.tolerance}
									onChange={event =>
										setCreateForm(prev => ({ ...prev, tolerance: event.target.value }))
									}
								/>
							</div>
						</div>
						<div className="space-y-1.5">
							<Label>Notes</Label>
							<Textarea
								rows={3}
								value={createForm.notes}
								onChange={event => setCreateForm(prev => ({ ...prev, notes: event.target.value }))}
								placeholder="Optional reconciliation notes."
							/>
						</div>
					</div>
				}
				onSave={handleCreateSession}
				error={createError}
			/>

			<RecordModal
				open={importOpen}
				onOpenChange={setImportOpen}
				title="Import Bank Statement"
				description="Upload a CSV statement or enter rows manually. Imported lines land as Unmatched on the Statement side."
				saveLabel="Import"
				form={
					<div className="space-y-4">
						<div className="space-y-1.5">
							<Label>CSV File</Label>
							<Input
								type="file"
								accept=".csv,text/csv"
								onChange={async event => {
									const file = event.target.files?.[0]
									if (!file) return
									await handleReadImportFile(file)
								}}
							/>
							<p className="text-muted-foreground text-xs">
								{importForm.fileName
									? `Loaded ${importForm.fileName}.`
									: "Optional — leave blank to enter rows manually."}
							</p>
						</div>
						<div className="space-y-3 rounded-xl border border-dashed p-4">
							<div className="flex items-center justify-between">
								<h4 className="font-medium">Manual Rows</h4>
								<Button variant="outline" onClick={addManualRow}>
									Add Row
								</Button>
							</div>
							{importForm.manualRows.map((row, index) => (
								<div key={`${index}-${row.transactionDate}`} className="grid gap-3 md:grid-cols-4">
									<div className="space-y-1.5">
										<Label>Date</Label>
										<Input
											type="date"
											value={row.transactionDate}
											onChange={event =>
												updateManualRow(index, "transactionDate", event.target.value)
											}
										/>
									</div>
									<div className="space-y-1.5">
										<Label>Amount</Label>
										<Input
											type="number"
											step="0.01"
											value={row.amount}
											onChange={event => updateManualRow(index, "amount", event.target.value)}
										/>
									</div>
									<div className="space-y-1.5">
										<Label>Reference</Label>
										<Input
											value={row.reference}
											onChange={event => updateManualRow(index, "reference", event.target.value)}
											placeholder="CHK-1042"
										/>
									</div>
									<div className="space-y-1.5">
										<Label>Description</Label>
										<div className="flex gap-2">
											<Input
												value={row.description}
												onChange={event =>
													updateManualRow(index, "description", event.target.value)
												}
												placeholder="Deposit in transit"
											/>
											<Button variant="outline" onClick={() => removeManualRow(index)}>
												Remove
											</Button>
										</div>
									</div>
								</div>
							))}
						</div>
					</div>
				}
				onSave={handleImportStatement}
				error={importError}
			/>

			<RecordModal
				open={manualMatchOpen}
				onOpenChange={setManualMatchOpen}
				title={
					manualMatchItem
						? `Manually match ${manualMatchItem.reference ?? `#${manualMatchItem.id}`}`
						: "Manual Match"
				}
				description="Pick a book-side item to pair with this statement line."
				saveLabel="Match"
				form={
					manualMatchItem ? (
						<div className="space-y-4">
							<div className="bg-muted/30 rounded-md border px-3 py-2 text-sm">
								<div className="font-semibold">{formatCurrency(manualMatchItem.amount)}</div>
								<div className="text-muted-foreground text-xs">
									{formatDate(manualMatchItem.transactionDate)} •{" "}
									{manualMatchItem.description ?? "—"}
								</div>
							</div>
							<div className="space-y-1.5">
								<Label>Book Item</Label>
								<Select
									value={manualMatchForm.bookItemId}
									onValueChange={value =>
										setManualMatchForm(prev => ({ ...prev, bookItemId: value ?? "" }))
									}
								>
									<SelectTrigger>
										<SelectValue>
											{manualMatchForm.bookItemId
												? (unmatchedBookItems.find(i => String(i.id) === manualMatchForm.bookItemId)
														?.sourceModule ?? "Pick a book-side item")
												: "Pick a book-side item"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{unmatchedBookItems.map(item => (
											<SelectItem key={item.id} value={String(item.id)}>
												{formatDate(item.transactionDate)} • {item.sourceModule} •{" "}
												{formatCurrency(item.amount)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{unmatchedBookItems.length === 0 ? (
									<p className="text-muted-foreground text-xs">
										No unmatched book items available.
									</p>
								) : null}
							</div>
						</div>
					) : null
				}
				onSave={handleManualMatch}
				error={manualMatchError}
			/>

			<RecordModal
				open={resolveOpen}
				onOpenChange={setResolveOpen}
				title={
					resolveItem
						? `Resolve ${resolveItem.reference ?? `item #${resolveItem.id}`}`
						: "Resolve Exception"
				}
				description="Tag the exception type that explains why this item can't be matched, or clear the exception with type None."
				saveLabel="Save Resolution"
				form={
					resolveItem ? (
						<div className="space-y-4">
							<div className="bg-muted/30 rounded-md border px-3 py-2 text-sm">
								<div className="font-semibold">{formatCurrency(resolveItem.amount)}</div>
								<div className="text-muted-foreground text-xs">
									{resolveItem.side} • {formatDate(resolveItem.transactionDate)} •{" "}
									{resolveItem.description ?? "—"}
								</div>
							</div>
							<div className="space-y-1.5">
								<Label>Exception Type</Label>
								<Select
									value={resolveForm.exceptionType}
									onValueChange={value =>
										setResolveForm(prev => ({
											...prev,
											exceptionType:
												((value ?? prev.exceptionType) as ExceptionType) ?? prev.exceptionType,
										}))
									}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{EXCEPTION_TYPES.map(type => (
											<SelectItem key={type} value={type}>
												{type}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-1.5">
								<Label>Resolution Notes</Label>
								<Textarea
									rows={4}
									value={resolveForm.resolutionNotes}
									onChange={event =>
										setResolveForm(prev => ({
											...prev,
											resolutionNotes: event.target.value,
										}))
									}
									placeholder="Explain the exception, supporting document, or GL adjustment."
								/>
							</div>
						</div>
					) : null
				}
				onSave={handleResolveException}
				error={resolveError}
			/>
		</PsmsModulePage>
	)
}
