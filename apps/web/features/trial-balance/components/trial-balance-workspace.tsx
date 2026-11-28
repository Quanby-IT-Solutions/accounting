"use client"

import { useEffect, useState } from "react"
import type { Route } from "next"
import { useRouter, useSearchParams } from "next/navigation"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useGlPeriodsQuery } from "@/features/general-ledger/api/use-general-ledger"

import {
	useExportTrialBalanceMutation,
	useGenerateTrialBalanceMutation,
	useReviewTrialBalanceMutation,
	useTrialBalanceRunQuery,
	useTrialBalanceRunsQuery,
	type TrialBalanceExport,
	type TrialBalanceRun,
} from "../api/use-trial-balance"
import {
	readTrialBalanceState,
	trialBalanceGenerationInput,
	trialBalanceHref,
	validFiscalYear,
} from "../lib/workspace-state"
import { AnnualTrialBalanceReport } from "./annual-trial-balance-report"
import { reportMoney } from "./report-money"
import { TrialBalanceLedgerPanel } from "./trial-balance-ledger-panel"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "trial-balance")!
const statusOptions = ["all", "generated", "variance", "reviewed", "final"] as const

function downloadExport(result: TrialBalanceExport) {
	const bytes =
		result.encoding === "base64"
			? Uint8Array.from(atob(result.content), character => character.charCodeAt(0))
			: result.content
	const url = URL.createObjectURL(new Blob([bytes], { type: result.mimeType }))
	const anchor = document.createElement("a")
	anchor.href = url
	anchor.download = result.fileName
	document.body.appendChild(anchor)
	anchor.click()
	anchor.remove()
	URL.revokeObjectURL(url)
}

export function TrialBalanceWorkspace() {
	const router = useRouter()
	const params = useSearchParams()
	const state = readTrialBalanceState(params)
	const { data: session, isPending: isSessionPending } = authClient.useSession()
	const role = extractAppRoleOrDefault(session?.user)
	const user = session?.user as
		{ isAdmin?: boolean; workspaceRole?: string; isReadOnlyWorkspace?: boolean } | undefined
	const canAccess = Boolean(
		session?.user && canAccessAnyCapability(role, [accountingModule.accessCapability])
	)
	const canWrite = Boolean(
		canAccess &&
		user &&
		!user.isReadOnlyWorkspace &&
		user.workspaceRole !== "viewer" &&
		(user.isAdmin === true || role === "accountant")
	)
	const [yearDraft, setYearDraft] = useState(state.fiscalYear)
	const [actionError, setActionError] = useState<string | null>(null)
	useEffect(() => setYearDraft(state.fiscalYear), [state.fiscalYear])
	const status = statusOptions.find(value => value === params.get("status")) ?? "all"
	const search = params.get("search") ?? ""
	const periodsQuery = useGlPeriodsQuery({ fiscalYear: state.fiscalYear }, canAccess)
	const periods = periodsQuery.data ?? []
	const periodId = periods.some(period => period.id === state.periodId)
		? state.periodId
		: (periods.find(period => period.status === "Open")?.id ?? periods[0]?.id ?? null)
	const runsQuery = useTrialBalanceRunsQuery(
		{
			fiscalYear: state.fiscalYear,
			reportScope: state.reportScope,
			periodId: state.reportScope === "monthly" ? (periodId ?? undefined) : undefined,
			status: status === "all" ? undefined : status,
			search: search.trim() || undefined,
		},
		canAccess
	)
	const runs = runsQuery.data ?? []
	const selectedRunId = state.runId ?? runs[0]?.id ?? null
	const detailQuery = useTrialBalanceRunQuery(selectedRunId, canAccess)
	const detail = detailQuery.data?.id === selectedRunId ? detailQuery.data : undefined
	const lineId = detail?.lines.some(line => line.id === state.lineId)
		? state.lineId
		: (detail?.lines[0]?.id ?? null)
	const generateMutation = useGenerateTrialBalanceMutation()
	const reviewMutation = useReviewTrialBalanceMutation()
	const exportMutation = useExportTrialBalanceMutation()
	const actionPending =
		generateMutation.isPending || reviewMutation.isPending || exportMutation.isPending
	function navigate(changes: Record<string, string | number | null | undefined>) {
		router.replace(
			trialBalanceHref(params.toString(), {
				year: state.fiscalYear,
				scope: state.reportScope,
				...changes,
			}) as Route,
			{ scroll: false }
		)
	}
	function applyYear() {
		if (!validFiscalYear(yearDraft))
			return setActionError("Choose a reporting year from 1900 to 9999.")
		setActionError(null)
		if (yearDraft !== state.fiscalYear)
			navigate({ year: yearDraft, runId: null, periodId: null, lineId: null, month: null })
	}
	function selectRun(run: TrialBalanceRun) {
		setActionError(null)
		navigate({
			year: run.fiscalYear ?? run.periodEnd.slice(0, 4),
			scope: run.reportScope,
			periodId: run.reportScope === "monthly" ? run.periodId : null,
			runId: run.id,
			lineId: null,
			month: null,
		})
	}
	async function generateRun() {
		if (!canWrite) return
		setActionError(null)
		try {
			selectRun(
				await generateMutation.mutateAsync(
					trialBalanceGenerationInput(state.reportScope, state.fiscalYear, periodId)
				)
			)
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to generate Trial Balance.")
		}
	}
	async function reviewRun() {
		if (!canWrite || !detail) return
		setActionError(null)
		try {
			await reviewMutation.mutateAsync({
				id: detail.id,
				annotation: "Reviewed from Trial Balance workspace.",
			})
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to review Trial Balance.")
		}
	}
	async function exportRun(format: "csv" | "pdf" | "xlsx", final = false) {
		if (!canWrite || !detail) return
		setActionError(null)
		try {
			downloadExport(await exportMutation.mutateAsync({ id: detail.id, format, final }))
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to export Trial Balance.")
		}
	}
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]
	if (isSessionPending)
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	if (!canAccess)
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<p className="text-muted-foreground rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</p>
			</PsmsModulePage>
		)
	return (
		<PsmsModulePage
			title="Trial Balance"
			description="Review annual or monthly account balances and their saved ledger detail."
			breadcrumbs={breadcrumbs}
		>
			<div className="space-y-5">
				<form
					className="flex flex-wrap items-end gap-3 rounded-lg border p-4"
					onSubmit={event => {
						event.preventDefault()
						applyYear()
					}}
				>
					<div className="w-32 space-y-2">
						<Label htmlFor="tb-report-year">Reporting year</Label>
						<Input
							id="tb-report-year"
							aria-label="Reporting year"
							type="number"
							min={1900}
							max={9999}
							step={1}
							value={yearDraft}
							onChange={event => setYearDraft(event.target.value)}
							onBlur={applyYear}
						/>
					</div>
					<div className="w-40 space-y-2">
						<Label htmlFor="tb-report-scope">Report scope</Label>
						<Select
							value={state.reportScope}
							onValueChange={value =>
								value && navigate({ scope: value, runId: null, lineId: null, month: null })
							}
						>
							<SelectTrigger id="tb-report-scope" aria-label="Report scope" className="w-full">
								<SelectValue>{state.reportScope === "annual" ? "Annual" : "Monthly"}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="annual">Annual</SelectItem>
								<SelectItem value="monthly">Monthly</SelectItem>
							</SelectContent>
						</Select>
					</div>
					{state.reportScope === "monthly" ? (
						<div className="min-w-48 flex-1 space-y-2">
							<Label htmlFor="tb-accounting-period">Accounting period</Label>
							<Select
								value={periodId ? String(periodId) : ""}
								onValueChange={value =>
									navigate({ periodId: value, runId: null, lineId: null, month: null })
								}
							>
								<SelectTrigger
									id="tb-accounting-period"
									aria-label="Accounting period"
									className="w-full"
								>
									<SelectValue>
										{periods.find(period => period.id === periodId)?.label ??
											(periodsQuery.isLoading ? "Loading periods…" : "Select a period")}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} · {period.status}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					) : (
						<p className="text-muted-foreground flex-1 pb-2 text-sm">
							January 1 – December 31, {state.fiscalYear}
						</p>
					)}
					{canWrite ? (
						<Button
							type="button"
							onClick={generateRun}
							disabled={
								actionPending ||
								!validFiscalYear(yearDraft) ||
								yearDraft !== state.fiscalYear ||
								(state.reportScope === "monthly" && !periodId)
							}
						>
							{generateMutation.isPending ? "Generating…" : "Generate Trial Balance"}
						</Button>
					) : (
						<p className="text-muted-foreground pb-2 text-xs">View access</p>
					)}
				</form>
				{actionError ? (
					<p role="alert" className="text-destructive text-sm">
						{actionError}
					</p>
				) : null}
				{periodsQuery.error && state.reportScope === "monthly" ? (
					<p role="alert" className="text-destructive text-sm">
						{periodsQuery.error.message}
					</p>
				) : null}
				{detailQuery.error ? (
					<div
						role="alert"
						className="border-destructive text-destructive space-y-2 rounded-lg border p-4 text-sm"
					>
						<p>{detailQuery.error.message}</p>
						<Button variant="outline" onClick={() => void detailQuery.refetch()}>
							Retry report
						</Button>
					</div>
				) : null}
				{detailQuery.isLoading ? (
					<p role="status" className="text-muted-foreground rounded-lg border p-6 text-sm">
						Loading saved Trial Balance…
					</p>
				) : null}
				{detail ? (
					<section
						className="overflow-hidden rounded-xl border"
						aria-label="Trial Balance report workspace"
					>
						<div className="bg-muted/20 flex flex-wrap items-center justify-between gap-3 border-b p-4">
							<div>
								<div className="flex items-center gap-2">
									<h2 className="font-semibold">{detail.runNo}</h2>
									<Badge variant={detail.isBalanced ? "secondary" : "destructive"}>
										{detail.status}
									</Badge>
								</div>
								<p className="text-muted-foreground mt-1 text-xs">
									{detail.sourceEntryCount} journal entries · Generated{" "}
									{new Date(detail.generatedAt).toLocaleString("en-PH", {
										timeZone: "Asia/Manila",
									})}{" "}
									(Asia/Manila)
								</p>
							</div>
							{canWrite ? (
								<div className="flex flex-wrap gap-2">
									{detail.status === "generated" && detail.isBalanced ? (
										<Button
											variant="outline"
											size="sm"
											onClick={reviewRun}
											disabled={actionPending}
										>
											Mark reviewed
										</Button>
									) : null}
									<Button
										size="sm"
										variant="outline"
										onClick={() => exportRun("csv")}
										disabled={actionPending}
									>
										CSV
									</Button>
									<Button
										size="sm"
										variant="outline"
										onClick={() => exportRun("pdf")}
										disabled={actionPending}
									>
										PDF
									</Button>
									<Button size="sm" onClick={() => exportRun("xlsx")} disabled={actionPending}>
										{exportMutation.isPending ? "Exporting…" : "Export Excel"}
									</Button>
									{detail.status === "reviewed" && detail.isBalanced ? (
										<Button
											size="sm"
											variant="outline"
											onClick={() => exportRun("xlsx", true)}
											disabled={actionPending}
										>
											Finalize &amp; export Excel
										</Button>
									) : null}
								</div>
							) : null}
						</div>
						<Tabs
							value={state.tab}
							onValueChange={value => navigate({ tab: String(value), runId: detail.id })}
							className="gap-0"
						>
							<div className="overflow-x-auto border-b px-4 py-3">
								<TabsList className="min-w-max">
									<TabsTrigger value="annual">Annual</TabsTrigger>
									<TabsTrigger value="rounded">Annual Rounded</TabsTrigger>
									<TabsTrigger value="ledger">Ledger</TabsTrigger>
								</TabsList>
							</div>
							<div className="p-4 sm:p-6">
								{!detail.isBalanced ? (
									<p
										role="alert"
										className="text-destructive mb-5 rounded-lg border border-current p-3 text-sm"
									>
										Trial Balance is out of balance. Difference:{" "}
										{reportMoney(detail.variance, detail.currencyCode)}.
									</p>
								) : null}
								<TabsContent value="annual">
									<AnnualTrialBalanceReport
										run={detail}
										onOpenLedger={selectedLine =>
											navigate({
												runId: detail.id,
												tab: "ledger",
												lineId: selectedLine,
												month: null,
											})
										}
									/>
								</TabsContent>
								<TabsContent value="rounded">
									<AnnualTrialBalanceReport
										run={detail}
										rounded
										onOpenLedger={selectedLine =>
											navigate({
												runId: detail.id,
												tab: "ledger",
												lineId: selectedLine,
												month: null,
											})
										}
									/>
								</TabsContent>
								<TabsContent value="ledger">
									{state.tab === "ledger" ? (
										<TrialBalanceLedgerPanel
											key={`${detail.id}:${lineId}:${state.month ?? "all"}`}
											run={detail}
											lineId={lineId}
											month={state.month}
											onSelect={(selectedLine, month) =>
												navigate({
													runId: detail.id,
													tab: "ledger",
													lineId: selectedLine,
													month: month ?? null,
												})
											}
										/>
									) : null}
								</TabsContent>
							</div>
						</Tabs>
						{detail.annotations.length ? (
							<details className="border-t p-4 text-sm">
								<summary className="cursor-pointer font-medium">
									Review notes ({detail.annotations.length})
								</summary>
								<div className="mt-3 space-y-3">
									{detail.annotations.map(note => (
										<div key={note.id}>
											<p>{note.comment}</p>
											<p className="text-muted-foreground text-xs">
												{note.authorName ?? "Reviewer"} ·{" "}
												{new Date(note.createdAt).toLocaleString("en-PH", {
													timeZone: "Asia/Manila",
												})}
											</p>
										</div>
									))}
								</div>
							</details>
						) : null}
					</section>
				) : null}
				{!detail &&
				!detailQuery.isLoading &&
				!detailQuery.error &&
				!runsQuery.isLoading &&
				!runsQuery.error ? (
					<div className="text-muted-foreground rounded-lg border p-8 text-center text-sm">
						No saved {state.reportScope} Trial Balance for {state.fiscalYear}.{" "}
						{canWrite
							? "Generate a report from posted journal entries to begin."
							: "An accountant can generate a report for this year."}
					</div>
				) : null}
				<section className="space-y-3" aria-label="Saved Trial Balance runs">
					<div className="flex flex-wrap items-end justify-between gap-3">
						<div>
							<h2 className="font-semibold">Saved reports</h2>
							<p className="text-muted-foreground text-xs">
								{state.fiscalYear} · {state.reportScope} · {runs.length} runs
							</p>
						</div>
						<div className="flex flex-wrap gap-2">
							<Select
								value={status}
								onValueChange={value => navigate({ status: value === "all" ? null : value })}
							>
								<SelectTrigger aria-label="Run status filter" className="w-40">
									<SelectValue>
										{status === "all"
											? "All statuses"
											: status.charAt(0).toUpperCase() + status.slice(1)}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{statusOptions.map(option => (
										<SelectItem key={option} value={option}>
											{option === "all" ? "All statuses" : option}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<Input
								aria-label="Search saved reports"
								value={search}
								onChange={event => navigate({ search: event.target.value || null })}
								placeholder="Search runs"
								className="w-56"
							/>
						</div>
					</div>
					{runsQuery.error ? (
						<div
							role="alert"
							className="text-destructive flex flex-wrap items-center gap-3 text-sm"
						>
							<p>{runsQuery.error.message}</p>
							<Button variant="outline" size="sm" onClick={() => void runsQuery.refetch()}>
								Retry saved reports
							</Button>
						</div>
					) : null}
					{runsQuery.isLoading ? (
						<p role="status" className="text-muted-foreground text-sm">
							Loading saved reports…
						</p>
					) : null}
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Run</TableHead>
								<TableHead>Period</TableHead>
								<TableHead className="text-right">Dr</TableHead>
								<TableHead className="text-right">Cr</TableHead>
								<TableHead>Status</TableHead>
								<TableHead className="text-right">Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{runs.map(run => (
								<TableRow
									key={run.id}
									data-state={run.id === selectedRunId ? "selected" : undefined}
								>
									<TableCell className="font-medium">{run.runNo}</TableCell>
									<TableCell>
										{run.periodLabel ?? `${run.periodStart} – ${run.periodEnd}`}
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{reportMoney(run.totalDebit, run.currencyCode)}
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{reportMoney(run.totalCredit, run.currencyCode)}
									</TableCell>
									<TableCell>
										<Badge variant={run.isBalanced ? "secondary" : "destructive"}>
											{run.status}
										</Badge>
									</TableCell>
									<TableCell className="text-right">
										<RowActionsMenu label={`Actions for ${run.runNo}`}>
											<Button
												size="sm"
												variant="outline"
												onClick={() => selectRun(run)}
												aria-label={`Open ${run.runNo}`}
											>
												{run.id === selectedRunId ? "Selected" : "View"}
											</Button>
										</RowActionsMenu>
									</TableCell>
								</TableRow>
							))}
							{!runs.length && !runsQuery.isLoading && !runsQuery.error ? (
								<TableRow>
									<TableCell colSpan={6} className="text-muted-foreground py-8 text-center">
										No reports match these filters.
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
				</section>
			</div>
		</PsmsModulePage>
	)
}
