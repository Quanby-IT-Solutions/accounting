"use client"

import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModuleSearchFilterRow,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import {
	useCompleteReconciliationSessionMutation,
	useCreateReconciliationSessionMutation,
	useReconciliationItemsQuery,
	useReconciliationSessionsQuery,
	useUpdateReconciliationItemMatchStatusMutation,
	type ReconciliationItem,
	type ReconciliationSession,
} from "@/features/reconciliation/api/use-reconciliation"

import { RecordModal } from "./components/record-modal"

type ReconciliationTab = "sessions" | "import" | "matching" | "exceptions" | "history"

type CreateSessionFormState = {
	period: string
	dataSource: "Bank Statement" | "GL Extract" | "Treasury Data" | "Manual Entry"
	entryMode: "csv" | "manual"
	fileName: string
	csvContent: string
	manualItems: ManualItemFormState[]
}

type ManualItemFormState = {
	transactionDate: string
	amount: string
	externalRef: string
	description: string
}

type ResolutionFormState = {
	matchStatus: "Matched" | "Flagged"
	internalRef: string
	internalSource: "GL" | "Treasury" | "Manual"
	internalDate: string
	resolutionNotes: string
}

const ALL_FILTER_VALUE = "__all"
const DATA_SOURCE_OPTIONS = [
	"Bank Statement",
	"GL Extract",
	"Treasury Data",
	"Manual Entry",
] as const
const INTERNAL_SOURCE_OPTIONS = ["GL", "Treasury", "Manual"] as const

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

function formatSessionStatus(status: ReconciliationSession["status"]) {
	return status === "InProgress" ? "In Progress" : status
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return fallback
}

function getStatusBadgeClass(status: string) {
	const normalized = status.toLowerCase()
	if (["completed", "matched"].includes(normalized)) {
		return "bg-emerald-100 text-emerald-700"
	}
	if (["inprogress", "in progress", "partial"].includes(normalized)) {
		return "bg-sky-100 text-sky-700"
	}
	if (["flagged"].includes(normalized)) {
		return "bg-violet-100 text-violet-700"
	}
	if (["unmatched"].includes(normalized)) {
		return "bg-amber-100 text-amber-800"
	}
	return "bg-slate-100 text-slate-700"
}

function getConfidenceBadgeClass(confidence: ReconciliationItem["confidence"]) {
	if (confidence === "High") return "bg-emerald-100 text-emerald-700"
	if (confidence === "Medium") return "bg-sky-100 text-sky-700"
	if (confidence === "Low") return "bg-amber-100 text-amber-800"
	return "bg-slate-100 text-slate-700"
}

function buildEmptyManualItem(): ManualItemFormState {
	return {
		transactionDate: new Date().toISOString().slice(0, 10),
		amount: "0.00",
		externalRef: "",
		description: "",
	}
}

function buildEmptyCreateForm(): CreateSessionFormState {
	return {
		period: new Date().toISOString().slice(0, 7),
		dataSource: "Bank Statement",
		entryMode: "csv",
		fileName: "",
		csvContent: "",
		manualItems: [buildEmptyManualItem()],
	}
}

function buildResolutionForm(item: ReconciliationItem): ResolutionFormState {
	return {
		matchStatus: item.matchStatus === "Flagged" ? "Flagged" : "Matched",
		internalRef: item.internalRef ?? "",
		internalSource: item.internalSource ?? "Manual",
		internalDate:
			item.internalDate ?? item.transactionDate ?? new Date().toISOString().slice(0, 10),
		resolutionNotes: item.resolutionNotes ?? "",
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
	const [activeTab, setActiveTab] = useState<ReconciliationTab>("sessions")
	const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null)
	const [sessionSearch, setSessionSearch] = useState("")
	const [matchingSearch, setMatchingSearch] = useState("")
	const [exceptionSearch, setExceptionSearch] = useState("")
	const [historySearch, setHistorySearch] = useState("")
	const [createForm, setCreateForm] = useState<CreateSessionFormState>(() => buildEmptyCreateForm())
	const [createError, setCreateError] = useState<string | null>(null)
	const [resolveModalOpen, setResolveModalOpen] = useState(false)
	const [selectedItem, setSelectedItem] = useState<ReconciliationItem | null>(null)
	const [resolutionForm, setResolutionForm] = useState<ResolutionFormState | null>(null)
	const [resolutionError, setResolutionError] = useState<string | null>(null)

	const sessionsQuery = useReconciliationSessionsQuery(undefined, true)
	const sessions = sessionsQuery.data ?? []
	const currentSession = sessions.find(session => session.id === selectedSessionId) ?? null
	const itemsQuery = useReconciliationItemsQuery(
		selectedSessionId ? { sessionId: selectedSessionId } : undefined,
		Boolean(selectedSessionId)
	)
	const currentItems = itemsQuery.data ?? []

	const createSessionMutation = useCreateReconciliationSessionMutation()
	const completeSessionMutation = useCompleteReconciliationSessionMutation()
	const updateItemMutation = useUpdateReconciliationItemMatchStatusMutation()

	useEffect(() => {
		const preferredSession =
			sessions.find(session => session.status === "InProgress") ?? sessions[0] ?? null
		if (!preferredSession) {
			if (selectedSessionId !== null) {
				setSelectedSessionId(null)
			}
			return
		}
		if (selectedSessionId === null || !sessions.some(session => session.id === selectedSessionId)) {
			setSelectedSessionId(preferredSession.id)
		}
	}, [selectedSessionId, sessions])

	const pageError = sessionsQuery.error ?? itemsQuery.error
	const isInitialLoading = sessionsQuery.isLoading && sessions.length === 0

	const summaryMetrics = useMemo(() => {
		const inProgressSessions = sessions.filter(session => session.status === "InProgress")
		const completedSessions = sessions.filter(session => session.status === "Completed")
		return {
			inProgressSessions: inProgressSessions.length,
			completedSessions: completedSessions.length,
			unresolvedItems: inProgressSessions.reduce(
				(sum, session) => sum + session.unmatchedItems + session.partialItems,
				0
			),
			flaggedItems: sessions.reduce((sum, session) => sum + session.flaggedItems, 0),
		}
	}, [sessions])

	const currentSessionMetrics = useMemo(() => {
		if (!currentSession) {
			return {
				totalItems: 0,
				resolvedItems: 0,
				exceptionItems: 0,
				completionRate: 0,
			}
		}
		return {
			totalItems: currentSession.totalItems,
			resolvedItems: currentSession.resolvedItems,
			exceptionItems: currentSession.unmatchedItems + currentSession.partialItems,
			completionRate: currentSession.completionRate,
		}
	}, [currentSession])

	const filteredSessions = useMemo(() => {
		const search = sessionSearch.trim().toLowerCase()
		if (!search) return sessions
		return sessions.filter(session =>
			[
				session.period,
				session.dataSource,
				formatSessionStatus(session.status),
				session.completedByName ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}, [sessionSearch, sessions])

	const matchedItems = useMemo(() => {
		const rows = currentItems.filter(item => item.internalRef && item.matchStatus !== "Unmatched")
		const search = matchingSearch.trim().toLowerCase()
		if (!search) return rows
		return rows.filter(item =>
			[
				item.externalRef ?? "",
				item.internalRef ?? "",
				item.description ?? "",
				item.confidence ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}, [currentItems, matchingSearch])

	const exceptionItems = useMemo(() => {
		const rows = currentItems.filter(
			item =>
				item.matchStatus === "Unmatched" ||
				item.matchStatus === "Partial" ||
				item.matchStatus === "Flagged"
		)
		const search = exceptionSearch.trim().toLowerCase()
		if (!search) return rows
		return rows.filter(item =>
			[
				item.externalRef ?? "",
				item.internalRef ?? "",
				item.description ?? "",
				item.resolutionNotes ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}, [currentItems, exceptionSearch])

	const historySessions = useMemo(() => {
		const rows = sessions.filter(session => session.status === "Completed")
		const search = historySearch.trim().toLowerCase()
		if (!search) return rows
		return rows.filter(session =>
			[session.period, session.dataSource, session.completedByName ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}, [historySearch, sessions])

	function selectSession(session: ReconciliationSession) {
		setSelectedSessionId(session.id)
		if (session.status === "Completed") {
			setActiveTab("history")
			return
		}
		setActiveTab("matching")
	}

	function openResolveItemModal(item: ReconciliationItem) {
		setSelectedItem(item)
		setResolutionForm(buildResolutionForm(item))
		setResolutionError(null)
		setResolveModalOpen(true)
	}

	function updateManualItem(index: number, field: keyof ManualItemFormState, value: string) {
		setCreateForm(prev => ({
			...prev,
			manualItems: prev.manualItems.map((item, itemIndex) =>
				itemIndex === index ? { ...item, [field]: value } : item
			),
		}))
	}

	function addManualItemRow() {
		setCreateForm(prev => ({ ...prev, manualItems: [...prev.manualItems, buildEmptyManualItem()] }))
	}

	function removeManualItemRow(index: number) {
		setCreateForm(prev => ({
			...prev,
			manualItems:
				prev.manualItems.length === 1
					? [buildEmptyManualItem()]
					: prev.manualItems.filter((_, itemIndex) => itemIndex !== index),
		}))
	}

	async function handleReadImportFile(file: File) {
		try {
			const csvContent = await file.text()
			setCreateForm(prev => ({
				...prev,
				entryMode: "csv",
				fileName: file.name,
				csvContent,
			}))
			setCreateError(null)
		} catch (error) {
			setCreateError(getErrorMessage(error, "Unable to read the selected CSV file."))
		}
	}

	async function handleCreateSession() {
		if (!createForm.period.trim()) {
			setCreateError("Set the reconciliation period before creating the session.")
			return
		}

		const manualItems = createForm.manualItems.filter(item =>
			[item.transactionDate, item.amount, item.externalRef, item.description].some(
				value => value.trim().length > 0
			)
		)

		if (createForm.entryMode === "csv" && !createForm.csvContent.trim()) {
			setCreateError("Upload a CSV extract to start a file-based reconciliation session.")
			return
		}

		if (createForm.entryMode === "manual") {
			if (manualItems.length === 0) {
				setCreateError("Add at least one manual reconciliation item.")
				return
			}
			if (
				manualItems.some(
					item =>
						!item.transactionDate ||
						!Number.isFinite(Number(item.amount)) ||
						Number(item.amount) <= 0
				)
			) {
				setCreateError("Each manual row needs a valid transaction date and amount.")
				return
			}
		}

		try {
			setCreateError(null)
			const session = await createSessionMutation.mutateAsync({
				period: createForm.period.trim(),
				dataSource: createForm.dataSource,
				entryMode: createForm.entryMode,
				fileName: createForm.entryMode === "csv" ? createForm.fileName || undefined : undefined,
				csvContent:
					createForm.entryMode === "csv" ? createForm.csvContent.trim() || undefined : undefined,
				manualItems:
					createForm.entryMode === "manual"
						? manualItems.map(item => ({
								transactionDate: item.transactionDate,
								amount: Number(item.amount).toFixed(2),
								externalRef: item.externalRef.trim() || undefined,
								description: item.description.trim() || undefined,
							}))
						: undefined,
			})
			toast.success(`Reconciliation session for ${session.period} created.`)
			setCreateForm(buildEmptyCreateForm())
			setSelectedSessionId(session.id)
			setActiveTab("matching")
		} catch (error) {
			setCreateError(getErrorMessage(error, "Unable to create the reconciliation session."))
		}
	}

	async function handleCompleteSession(session: ReconciliationSession) {
		if (!window.confirm(`Complete reconciliation session for ${session.period}?`)) return

		try {
			await completeSessionMutation.mutateAsync({ id: session.id })
			toast.success(`Reconciliation session ${session.period} marked complete.`)
			setActiveTab("history")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to complete the reconciliation session."))
		}
	}

	async function handleResolveItem() {
		if (!selectedItem || !resolutionForm) return
		if (resolutionForm.matchStatus === "Matched" && !resolutionForm.internalRef.trim()) {
			setResolutionError("Provide the internal record reference for the manual match.")
			return
		}
		if (resolutionForm.matchStatus === "Flagged" && !resolutionForm.resolutionNotes.trim()) {
			setResolutionError("Document the exception or GL adjustment note before flagging the item.")
			return
		}

		try {
			setResolutionError(null)
			await updateItemMutation.mutateAsync({
				id: selectedItem.id,
				matchStatus: resolutionForm.matchStatus,
				internalRef: resolutionForm.internalRef.trim() || undefined,
				internalSource: resolutionForm.internalSource,
				internalDate: resolutionForm.internalDate || undefined,
				resolutionNotes: resolutionForm.resolutionNotes.trim() || undefined,
			})
			toast.success(
				resolutionForm.matchStatus === "Matched"
					? "Reconciliation item resolved and matched."
					: "Reconciliation item flagged for follow-up."
			)
			setResolveModalOpen(false)
			setSelectedItem(null)
			setResolutionForm(null)
		} catch (error) {
			setResolutionError(getErrorMessage(error, "Unable to update the reconciliation item."))
		}
	}

	if (isInitialLoading) {
		return (
			<PsmsModulePage
				title="Reconciliation"
				description="Import external datasets, auto-match records, clear exceptions, and complete month-end reconciliation sessions."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Reconciliation"
			description="Import external datasets, auto-match records, clear exceptions, and complete month-end reconciliation sessions."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button variant="outline" onClick={() => setActiveTab("sessions")}>
						View Sessions
					</Button>
					<Button onClick={() => setActiveTab("import")}>New Session</Button>
					{currentSession?.status === "InProgress" ? (
						<Button variant="outline" onClick={() => handleCompleteSession(currentSession)}>
							Validate &amp; Complete
						</Button>
					) : null}
				</div>
			}
		>
			<div className="space-y-5">
				{pageError ? (
					<div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
						{getErrorMessage(pageError, "Unable to load reconciliation data.")}
					</div>
				) : null}

				<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
					<ModuleMetricCard
						label="In Progress Sessions"
						value={summaryMetrics.inProgressSessions}
					/>
					<ModuleMetricCard label="Completed Sessions" value={summaryMetrics.completedSessions} />
					<ModuleMetricCard label="Open Exceptions" value={summaryMetrics.unresolvedItems} />
					<ModuleMetricCard label="Flagged Items" value={summaryMetrics.flaggedItems} />
				</div>

				{currentSession ? (
					<div className="bg-card rounded-xl border p-4">
						<div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
							<div>
								<h3 className="text-base font-semibold">
									Current Session • {currentSession.period}
								</h3>
								<p className="text-muted-foreground mt-1 text-sm">
									{currentSession.dataSource} imported on {formatDate(currentSession.importDate)}.
								</p>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								<span
									className={`rounded-full px-2 py-1 text-xs font-semibold ${getStatusBadgeClass(currentSession.status)}`}
								>
									{formatSessionStatus(currentSession.status)}
								</span>
								<span className="text-muted-foreground text-sm">
									{currentSession.resolvedItems}/{currentSession.totalItems} resolved
								</span>
							</div>
						</div>
						<div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard label="Session Items" value={currentSessionMetrics.totalItems} />
							<ModuleMetricCard label="Resolved" value={currentSessionMetrics.resolvedItems} />
							<ModuleMetricCard label="Exceptions" value={currentSessionMetrics.exceptionItems} />
							<ModuleMetricCard
								label="Completion Rate"
								value={`${currentSessionMetrics.completionRate.toFixed(2)}%`}
							/>
						</div>
					</div>
				) : null}

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as ReconciliationTab)}>
					<TabsList className="border-border/70 bg-muted/30 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						<TabsTrigger value="sessions">Sessions</TabsTrigger>
						<TabsTrigger value="import">Import</TabsTrigger>
						<TabsTrigger value="matching">Matching</TabsTrigger>
						<TabsTrigger value="exceptions">Exceptions</TabsTrigger>
						<TabsTrigger value="history">History</TabsTrigger>
					</TabsList>

					<TabsContent value="sessions" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={sessionSearch}
									onChange={event => setSessionSearch(event.target.value)}
									placeholder="Search reconciliation sessions"
									className="md:col-span-3"
								/>
								<Button onClick={() => setActiveTab("import")}>Start New Session</Button>
							</ModuleSearchFilterRow>

							<ModuleTableShell>
								<table className="w-full min-w-210 border-collapse text-sm">
									<thead>
										<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
											<th className="px-4 py-3">Period</th>
											<th className="px-4 py-3">Data Source</th>
											<th className="px-4 py-3">Imported</th>
											<th className="px-4 py-3">Status</th>
											<th className="px-4 py-3">Resolved</th>
											<th className="px-4 py-3">Exceptions</th>
											<th className="px-4 py-3 text-right">Actions</th>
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
													<td className="px-4 py-3 font-medium">{session.period}</td>
													<td className="px-4 py-3">{session.dataSource}</td>
													<td className="px-4 py-3">{formatDate(session.importDate)}</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold ${getStatusBadgeClass(session.status)}`}
														>
															{formatSessionStatus(session.status)}
														</span>
													</td>
													<td className="px-4 py-3">
														{session.resolvedItems}/{session.totalItems}
													</td>
													<td className="px-4 py-3">
														{session.unmatchedItems + session.partialItems}
													</td>
													<td className="px-4 py-3 text-right">
														<div className="flex justify-end gap-2">
															<Button variant="outline" onClick={() => selectSession(session)}>
																Open
															</Button>
															{session.status === "InProgress" ? (
																<Button onClick={() => handleCompleteSession(session)}>
																	Complete
																</Button>
															) : null}
														</div>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</ModuleTableShell>
						</div>
					</TabsContent>

					<TabsContent value="import" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<div className="mb-4">
								<h3 className="text-base font-semibold">Start Reconciliation Session</h3>
								<p className="text-muted-foreground mt-1 text-sm">
									Create a new reconciliation batch using a CSV extract or manual line entry.
								</p>
							</div>
							<div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
								<div className="space-y-4">
									<div className="grid gap-3 md:grid-cols-2">
										<div className="space-y-1.5">
											<Label>Period</Label>
											<Input
												value={createForm.period}
												onChange={event =>
													setCreateForm(prev => ({ ...prev, period: event.target.value }))
												}
												placeholder="2026-04"
											/>
										</div>
										<div className="space-y-1.5">
											<Label>Data Source</Label>
											<Select
												value={createForm.dataSource}
												onValueChange={value =>
													setCreateForm(prev => ({
														...prev,
														dataSource:
															(value as CreateSessionFormState["dataSource"]) ?? prev.dataSource,
													}))
												}
											>
												<SelectTrigger>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{DATA_SOURCE_OPTIONS.map(option => (
														<SelectItem key={option} value={option}>
															{option}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
									</div>

									<div className="space-y-1.5">
										<Label>Entry Mode</Label>
										<Select
											value={createForm.entryMode}
											onValueChange={value =>
												setCreateForm(prev => ({
													...prev,
													entryMode:
														(value as CreateSessionFormState["entryMode"]) ?? prev.entryMode,
												}))
											}
										>
											<SelectTrigger>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="csv">CSV Import</SelectItem>
												<SelectItem value="manual">Manual Entry</SelectItem>
											</SelectContent>
										</Select>
									</div>

									{createForm.entryMode === "csv" ? (
										<div className="space-y-3 rounded-xl border border-dashed p-4">
											<div className="space-y-1.5">
												<Label>CSV Extract</Label>
												<Input
													type="file"
													accept=".csv,text/csv"
													onChange={async event => {
														const file = event.target.files?.[0]
														if (!file) return
														await handleReadImportFile(file)
													}}
												/>
											</div>
											<p className="text-muted-foreground text-sm">
												{createForm.fileName
													? `Loaded ${createForm.fileName}. The service will parse date, description, amount, and reference columns.`
													: "Upload a CSV bank statement, GL extract, or treasury file."}
											</p>
										</div>
									) : (
										<div className="space-y-3 rounded-xl border border-dashed p-4">
											<div className="flex items-center justify-between">
												<div>
													<h4 className="font-medium">Manual Reconciliation Lines</h4>
													<p className="text-muted-foreground text-sm">
														Capture the external date, amount, and reference when no file is
														available.
													</p>
												</div>
												<Button variant="outline" onClick={addManualItemRow}>
													Add Row
												</Button>
											</div>
											<div className="space-y-4">
												{createForm.manualItems.map((item, index) => (
													<div
														key={`${index}-${item.transactionDate}`}
														className="grid gap-3 md:grid-cols-4"
													>
														<div className="space-y-1.5">
															<Label>Date</Label>
															<Input
																type="date"
																value={item.transactionDate}
																onChange={event =>
																	updateManualItem(index, "transactionDate", event.target.value)
																}
															/>
														</div>
														<div className="space-y-1.5">
															<Label>Amount</Label>
															<Input
																type="number"
																step="0.01"
																value={item.amount}
																onChange={event =>
																	updateManualItem(index, "amount", event.target.value)
																}
															/>
														</div>
														<div className="space-y-1.5">
															<Label>Reference</Label>
															<Input
																value={item.externalRef}
																onChange={event =>
																	updateManualItem(index, "externalRef", event.target.value)
																}
																placeholder="CHK-1042"
															/>
														</div>
														<div className="space-y-1.5">
															<Label>Description</Label>
															<div className="flex gap-2">
																<Input
																	value={item.description}
																	onChange={event =>
																		updateManualItem(index, "description", event.target.value)
																	}
																	placeholder="Deposit in transit"
																/>
																<Button
																	variant="outline"
																	onClick={() => removeManualItemRow(index)}
																>
																	Remove
																</Button>
															</div>
														</div>
													</div>
												))}
											</div>
										</div>
									)}
								</div>

								<div className="space-y-4 rounded-xl border p-4">
									<h4 className="font-medium">Implementation Notes</h4>
									<ul className="text-muted-foreground list-disc space-y-2 pl-5 text-sm">
										<li>
											Auto-matching compares amount, transaction date, and normalized reference.
										</li>
										<li>Exact matches land as Matched; partial signal overlap lands as Partial.</li>
										<li>Validation blocks completion until every item is Matched or Flagged.</li>
									</ul>
									<Button className="w-full" onClick={handleCreateSession}>
										Create Reconciliation Session
									</Button>
								</div>
							</div>

							{createError ? (
								<div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
									{createError}
								</div>
							) : null}
						</div>
					</TabsContent>

					<TabsContent value="matching" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={matchingSearch}
									onChange={event => setMatchingSearch(event.target.value)}
									placeholder="Search matched or partial items"
									className="md:col-span-3"
								/>
								{currentSession?.status === "InProgress" ? (
									<Button variant="outline" onClick={() => handleCompleteSession(currentSession)}>
										Validate &amp; Complete
									</Button>
								) : null}
							</ModuleSearchFilterRow>

							<ModuleTableShell>
								<table className="w-full min-w-240 border-collapse text-sm">
									<thead>
										<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
											<th className="px-4 py-3">External Ref</th>
											<th className="px-4 py-3">Date</th>
											<th className="px-4 py-3">Description</th>
											<th className="px-4 py-3">Amount</th>
											<th className="px-4 py-3">Internal Match</th>
											<th className="px-4 py-3">Confidence</th>
											<th className="px-4 py-3">Status</th>
										</tr>
									</thead>
									<tbody>
										{!currentSession ? (
											<EmptyRow
												colSpan={7}
												message="Select or create a reconciliation session first."
											/>
										) : matchedItems.length === 0 ? (
											<EmptyRow colSpan={7} message="No matched pairs or partial candidates yet." />
										) : (
											matchedItems.map(item => (
												<tr key={item.id} className="border-t">
													<td className="px-4 py-3 font-mono text-xs">{item.externalRef ?? "—"}</td>
													<td className="px-4 py-3">{formatDate(item.transactionDate)}</td>
													<td className="px-4 py-3">{item.description ?? "—"}</td>
													<td className="px-4 py-3 font-semibold">{formatCurrency(item.amount)}</td>
													<td className="px-4 py-3">
														<div className="font-medium">{item.internalRef ?? "—"}</div>
														<div className="text-muted-foreground text-xs">
															{item.internalSource ?? "—"} • {formatDate(item.internalDate)}
														</div>
													</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold ${getConfidenceBadgeClass(item.confidence)}`}
														>
															{item.confidence ?? "Pending Review"}
														</span>
													</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold ${getStatusBadgeClass(item.matchStatus)}`}
														>
															{item.matchStatus}
														</span>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</ModuleTableShell>
						</div>
					</TabsContent>

					<TabsContent value="exceptions" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={exceptionSearch}
									onChange={event => setExceptionSearch(event.target.value)}
									placeholder="Search unresolved or flagged items"
									className="md:col-span-3"
								/>
								<Select
									value={currentSession?.status ?? ALL_FILTER_VALUE}
									onValueChange={() => undefined}
								>
									<SelectTrigger disabled>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={ALL_FILTER_VALUE}>No session selected</SelectItem>
										<SelectItem value="InProgress">In Progress</SelectItem>
										<SelectItem value="Completed">Completed</SelectItem>
									</SelectContent>
								</Select>
							</ModuleSearchFilterRow>

							<ModuleTableShell>
								<table className="w-full min-w-250 border-collapse text-sm">
									<thead>
										<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
											<th className="px-4 py-3">External Ref</th>
											<th className="px-4 py-3">Date</th>
											<th className="px-4 py-3">Description</th>
											<th className="px-4 py-3">Amount</th>
											<th className="px-4 py-3">Status</th>
											<th className="px-4 py-3">Notes</th>
											<th className="px-4 py-3 text-right">Action</th>
										</tr>
									</thead>
									<tbody>
										{!currentSession ? (
											<EmptyRow
												colSpan={7}
												message="Select or create a reconciliation session first."
											/>
										) : exceptionItems.length === 0 ? (
											<EmptyRow
												colSpan={7}
												message="No exception items for the selected session."
											/>
										) : (
											exceptionItems.map(item => (
												<tr key={item.id} className="border-t">
													<td className="px-4 py-3 font-mono text-xs">{item.externalRef ?? "—"}</td>
													<td className="px-4 py-3">{formatDate(item.transactionDate)}</td>
													<td className="px-4 py-3">{item.description ?? "—"}</td>
													<td className="px-4 py-3 font-semibold">{formatCurrency(item.amount)}</td>
													<td className="px-4 py-3">
														<span
															className={`rounded-full px-2 py-1 text-xs font-semibold ${getStatusBadgeClass(item.matchStatus)}`}
														>
															{item.matchStatus}
														</span>
													</td>
													<td className="px-4 py-3 text-sm">{item.resolutionNotes ?? "—"}</td>
													<td className="px-4 py-3 text-right">
														<Button
															variant="outline"
															onClick={() => openResolveItemModal(item)}
															disabled={currentSession.status !== "InProgress"}
														>
															Resolve
														</Button>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</ModuleTableShell>
						</div>
					</TabsContent>

					<TabsContent value="history" className="space-y-4 pt-3">
						<div className="bg-card rounded-xl border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={historySearch}
									onChange={event => setHistorySearch(event.target.value)}
									placeholder="Search completed reconciliation periods"
									className="md:col-span-4"
								/>
							</ModuleSearchFilterRow>

							<ModuleTableShell>
								<table className="w-full min-w-220 border-collapse text-sm">
									<thead>
										<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
											<th className="px-4 py-3">Period</th>
											<th className="px-4 py-3">Data Source</th>
											<th className="px-4 py-3">Imported</th>
											<th className="px-4 py-3">Completed By</th>
											<th className="px-4 py-3">Resolved</th>
											<th className="px-4 py-3">Flagged</th>
										</tr>
									</thead>
									<tbody>
										{historySessions.length === 0 ? (
											<EmptyRow colSpan={6} message="No completed reconciliation sessions yet." />
										) : (
											historySessions.map(session => (
												<tr key={session.id} className="border-t">
													<td className="px-4 py-3 font-medium">{session.period}</td>
													<td className="px-4 py-3">{session.dataSource}</td>
													<td className="px-4 py-3">{formatDate(session.importDate)}</td>
													<td className="px-4 py-3">{session.completedByName ?? "—"}</td>
													<td className="px-4 py-3">
														{session.resolvedItems}/{session.totalItems}
													</td>
													<td className="px-4 py-3">{session.flaggedItems}</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</ModuleTableShell>
						</div>
					</TabsContent>
				</Tabs>
			</div>

			<RecordModal
				open={resolveModalOpen}
				onOpenChange={setResolveModalOpen}
				title={
					selectedItem
						? `Resolve ${selectedItem.externalRef ?? `item #${selectedItem.id}`}`
						: "Resolve Item"
				}
				description="Confirm a manual match, capture the internal reference, or flag the item with an exception / GL adjustment note."
				saveLabel="Save Resolution"
				form={
					selectedItem && resolutionForm ? (
						<div className="space-y-4">
							<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
								Review the imported line, then either confirm the internal record link or flag it
								for follow-up.
							</div>
							<div className="grid gap-3 md:grid-cols-2">
								<div className="space-y-1.5">
									<Label>External Reference</Label>
									<Input value={selectedItem.externalRef ?? ""} disabled />
								</div>
								<div className="space-y-1.5">
									<Label>Amount</Label>
									<Input value={formatCurrency(selectedItem.amount)} disabled />
								</div>
							</div>
							<div className="grid gap-3 md:grid-cols-2">
								<div className="space-y-1.5">
									<Label>Resolution</Label>
									<Select
										value={resolutionForm.matchStatus}
										onValueChange={value =>
											setResolutionForm(prev =>
												prev
													? {
															...prev,
															matchStatus:
																(value as ResolutionFormState["matchStatus"]) ?? prev.matchStatus,
														}
													: prev
											)
										}
									>
										<SelectTrigger>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="Matched">Matched</SelectItem>
											<SelectItem value="Flagged">Flagged</SelectItem>
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-1.5">
									<Label>Internal Source</Label>
									<Select
										value={resolutionForm.internalSource}
										onValueChange={value =>
											setResolutionForm(prev =>
												prev
													? {
															...prev,
															internalSource:
																(value as ResolutionFormState["internalSource"]) ??
																prev.internalSource,
														}
													: prev
											)
										}
									>
										<SelectTrigger>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{INTERNAL_SOURCE_OPTIONS.map(option => (
												<SelectItem key={option} value={option}>
													{option}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							</div>
							<div className="grid gap-3 md:grid-cols-2">
								<div className="space-y-1.5">
									<Label>Internal Reference</Label>
									<Input
										value={resolutionForm.internalRef}
										onChange={event =>
											setResolutionForm(prev =>
												prev ? { ...prev, internalRef: event.target.value } : prev
											)
										}
										placeholder="JE-2026-0007 / TRX-441"
									/>
								</div>
								<div className="space-y-1.5">
									<Label>Internal Date</Label>
									<Input
										type="date"
										value={resolutionForm.internalDate}
										onChange={event =>
											setResolutionForm(prev =>
												prev ? { ...prev, internalDate: event.target.value } : prev
											)
										}
									/>
								</div>
							</div>
							<div className="space-y-1.5">
								<Label>Resolution / GL Adjustment Note</Label>
								<Textarea
									value={resolutionForm.resolutionNotes}
									onChange={event =>
										setResolutionForm(prev =>
											prev ? { ...prev, resolutionNotes: event.target.value } : prev
										)
									}
									placeholder="Explain the exception, note the supporting document, or record the GL adjustment requested."
									rows={5}
								/>
							</div>
						</div>
					) : null
				}
				onSave={handleResolveItem}
				error={resolutionError}
			/>
		</PsmsModulePage>
	)
}
