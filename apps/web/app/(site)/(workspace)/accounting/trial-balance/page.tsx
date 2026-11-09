"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
	CheckmarkCircle02Icon,
	Download04Icon,
	File01Icon,
	Search01Icon,
	ViewIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useGlPeriodsQuery } from "@/features/general-ledger/api/use-general-ledger"
import {
	useExportTrialBalanceMutation,
	useGenerateTrialBalanceMutation,
	useReviewTrialBalanceMutation,
	useTrialBalanceRunQuery,
	useTrialBalanceRunsQuery,
} from "@/features/trial-balance/api/use-trial-balance"
import { reportMoney } from "@/features/trial-balance/components/report-money"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "trial-balance")!
const statusOptions = ["all", "generated", "variance", "reviewed", "final"] as const

const money = (value: string | number) => reportMoney(String(value))

function statusClass(status: string) {
	if (status === "final" || status === "reviewed")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "variance")
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
}

function downloadExport(result: {
	fileName: string
	mimeType: string
	encoding: "utf8" | "base64"
	content: string
}) {
	const bytes =
		result.encoding === "base64"
			? Uint8Array.from(atob(result.content), character => character.charCodeAt(0))
			: result.content
	const blob = new Blob([bytes], { type: result.mimeType })
	const url = URL.createObjectURL(blob)
	const anchor = document.createElement("a")
	anchor.href = url
	anchor.download = result.fileName
	anchor.click()
	URL.revokeObjectURL(url)
}

export default function TrialBalancePage() {
	const { data: session, isPending: isSessionPending } = authClient.useSession()
	const role = extractAppRoleOrDefault(session?.user)
	const canAccess = canAccessAnyCapability(role, [accountingModule.accessCapability])
	const fiscalYear = String(new Date().getFullYear())
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState<(typeof statusOptions)[number]>("all")
	const [periodId, setPeriodId] = useState("")
	const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)

	const periodsQuery = useGlPeriodsQuery({ fiscalYear }, canAccess)
	const runsQuery = useTrialBalanceRunsQuery(
		{
			search: search.trim() || undefined,
			fiscalYear,
			status: status === "all" ? undefined : status,
		},
		canAccess
	)
	const detailQuery = useTrialBalanceRunQuery(selectedRunId)
	const generateMutation = useGenerateTrialBalanceMutation()
	const reviewMutation = useReviewTrialBalanceMutation()
	const exportMutation = useExportTrialBalanceMutation()

	const periods = periodsQuery.data ?? []
	const runs = runsQuery.data ?? []
	useEffect(() => {
		if (!periodId && periods.length > 0) {
			setPeriodId(
				String(periods.find(period => period.status === "Open")?.id ?? periods[0]?.id ?? "")
			)
		}
	}, [periodId, periods])

	const metrics = useMemo(() => {
		const latest = runs[0]
		return [
			{ label: "Generated Runs", value: String(runs.length), icon: File01Icon },
			{
				label: "Balanced Runs",
				value: String(runs.filter(run => run.isBalanced).length),
				icon: CheckmarkCircle02Icon,
			},
			{ label: "Latest Debit", value: money(latest?.totalDebit ?? 0), icon: File01Icon },
			{
				label: "Variance Runs",
				value: String(runs.filter(run => !run.isBalanced).length),
				icon: CheckmarkCircle02Icon,
			},
		]
	}, [runs])

	async function generateRun() {
		setActionError(null)
		try {
			if (!periodId) throw new Error("Select an accounting period.")
			const result = await generateMutation.mutateAsync({
				periodId: Number(periodId),
				mode: "draft",
			})
			setSelectedRunId(result.id)
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to generate trial balance.")
		}
	}

	async function reviewRun(id: number) {
		setActionError(null)
		try {
			await reviewMutation.mutateAsync({ id, annotation: "Reviewed from Trial Balance workspace." })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to review trial balance.")
		}
	}

	async function exportRun(id: number, format: "csv" | "pdf") {
		setActionError(null)
		try {
			const result = await exportMutation.mutateAsync({ id, format, final: false })
			downloadExport(result)
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to export trial balance.")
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

	if (isSessionPending) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccess) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="Generate a live trial balance from posted General Journal entries."
			breadcrumbs={breadcrumbs}
		>
			<div className="space-y-4">
				<FinanceSummaryStrip items={metrics} />

				<div className="space-y-4">
					<div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
						<div className="flex flex-wrap gap-2">
							<Select value={periodId} onValueChange={value => setPeriodId(value ?? "")}>
								<SelectTrigger className="w-60" aria-label="Accounting period">
									<SelectValue placeholder="Select accounting period" />
								</SelectTrigger>
								<SelectContent>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} · {period.status}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<Button onClick={generateRun} disabled={!periodId || generateMutation.isPending}>
								Generate Trial Balance
							</Button>
						</div>
						<div className="flex flex-wrap gap-2">
							<Select value={status} onValueChange={value => setStatus(value as typeof status)}>
								<SelectTrigger className="w-40" aria-label="Status filter">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{statusOptions.map(option => (
										<SelectItem key={option} value={option}>
											{option === "all" ? "All statuses" : option}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<div className="relative">
								<HugeiconsIcon
									icon={Search01Icon}
									className="text-muted-foreground absolute top-2.5 left-3 size-4"
								/>
								<Input
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search runs"
									className="w-60 pl-9"
								/>
							</div>
						</div>
					</div>

					{actionError ? (
						<p role="alert" className="text-destructive mt-3 text-sm">
							{actionError}
						</p>
					) : null}
					{runsQuery.error || periodsQuery.error ? (
						<p role="alert" className="text-destructive">
							{runsQuery.error?.message ?? periodsQuery.error?.message}
						</p>
					) : null}
					{runsQuery.isLoading ? (
						<p role="status" className="text-muted-foreground">
							Loading Trial Balance runs…
						</p>
					) : null}
					<div className="mt-4 overflow-x-auto rounded-lg border">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Run</TableHead>
									<TableHead>Period</TableHead>
									<TableHead className="text-right">Debit</TableHead>
									<TableHead className="text-right">Credit</TableHead>
									<TableHead className="text-right">Variance</TableHead>
									<TableHead>Status</TableHead>
									<TableHead className="text-right">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{runs.map(run => (
									<TableRow key={run.id}>
										<TableCell>
											<div className="font-medium">{run.runNo}</div>
											<div className="text-muted-foreground text-xs">
												{run.sourceEntryCount} journal entries
											</div>
										</TableCell>
										<TableCell>{run.periodLabel}</TableCell>
										<TableCell className="text-right tabular-nums">
											{money(run.totalDebit)}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{money(run.totalCredit)}
										</TableCell>
										<TableCell className="text-right tabular-nums">{money(run.variance)}</TableCell>
										<TableCell>
											<span
												className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${statusClass(run.status)}`}
											>
												{run.status}
											</span>
										</TableCell>
										<TableCell>
											<div className="flex justify-end gap-1">
												<Button
													size="icon"
													variant="ghost"
													aria-label={`View ${run.runNo}`}
													onClick={() => setSelectedRunId(run.id)}
												>
													<HugeiconsIcon icon={ViewIcon} className="size-4" />
												</Button>
												{run.status === "generated" && run.isBalanced ? (
													<Button size="sm" variant="outline" onClick={() => reviewRun(run.id)}>
														Review
													</Button>
												) : null}
												<Button
													size="icon"
													variant="ghost"
													aria-label={`Export ${run.runNo} CSV`}
													onClick={() => exportRun(run.id, "csv")}
												>
													<HugeiconsIcon icon={Download04Icon} className="size-4" />
												</Button>
											</div>
										</TableCell>
									</TableRow>
								))}
								{!runsQuery.isLoading && runs.length === 0 ? (
									<TableRow>
										<TableCell colSpan={7} className="text-muted-foreground py-10 text-center">
											No trial balance runs yet. Select a period and generate one.
										</TableCell>
									</TableRow>
								) : null}
							</TableBody>
						</Table>
					</div>
				</div>
			</div>

			<Dialog open={selectedRunId !== null} onOpenChange={open => !open && setSelectedRunId(null)}>
				<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-5xl">
					<DialogHeader>
						<DialogTitle>{detailQuery.data?.runNo ?? "Trial Balance"}</DialogTitle>
						<DialogDescription>
							All company GL accounts, including zero balances and posted opening/prior-year entries
							through the selected cutoff. Trial Balance equality does not certify supporting
							schedules; review account schedules before final reporting.
						</DialogDescription>
					</DialogHeader>
					{detailQuery.isLoading ? <p role="status">Loading Trial Balance…</p> : null}
					{detailQuery.error ? (
						<p role="alert" className="text-destructive">
							{detailQuery.error.message}
						</p>
					) : null}
					{detailQuery.data ? (
						<div
							role={detailQuery.data.isBalanced ? "status" : "alert"}
							className={
								detailQuery.data.isBalanced
									? "bg-muted rounded-lg p-3 text-sm"
									: "border-destructive text-destructive rounded-lg border p-3 text-sm"
							}
						>
							<p className="font-semibold">
								{detailQuery.data.isBalanced
									? "Debits equal credits"
									: "Trial Balance is out of balance"}
							</p>
							<p>
								Debit {money(detailQuery.data.totalDebit)} · Credit{" "}
								{money(detailQuery.data.totalCredit)} · Difference{" "}
								{money(detailQuery.data.variance)}
							</p>
							<p className="text-muted-foreground text-xs">
								{detailQuery.data.periodStart} to {detailQuery.data.periodEnd} (Asia/Manila).
								Beginning balances show their recorded debit/credit side.
							</p>
						</div>
					) : null}
					<div className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain rounded-lg border">
						<Table sizing="natural">
							<TableHeader>
								<TableRow>
									<TableHead>Account</TableHead>
									<TableHead className="text-right">Beginning</TableHead>
									<TableHead className="text-right">Period Debit</TableHead>
									<TableHead className="text-right">Period Credit</TableHead>
									<TableHead className="text-right">Ending Debit</TableHead>
									<TableHead className="text-right">Ending Credit</TableHead>
									<TableHead>Supporting schedule / invoices</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{detailQuery.data?.lines.map(line => (
									<TableRow key={line.id}>
										<TableCell>
											<div className="font-medium">{line.accountCode}</div>
											<div className="text-muted-foreground text-xs">{line.accountName}</div>
										</TableCell>
										<TableCell className="text-right">
											{money(line.beginningBalance)}{" "}
											<span className="text-muted-foreground text-xs">
												{line.beginningBalanceSide === "zero"
													? ""
													: line.beginningBalanceSide === "credit"
														? "Cr"
														: "Dr"}
											</span>
										</TableCell>
										<TableCell className="text-right">{money(line.periodDebit)}</TableCell>
										<TableCell className="text-right">{money(line.periodCredit)}</TableCell>
										<TableCell className="text-right">{money(line.endingDebit)}</TableCell>
										<TableCell className="text-right">{money(line.endingCredit)}</TableCell>
										<TableCell>
											<Link
												className="text-primary text-sm font-medium underline underline-offset-4"
												href={{
													pathname: "/accounting/schedules",
													query: { runId: detailQuery.data!.id, lineId: line.id },
												}}
												aria-label={`View supporting schedule and invoices for ${line.accountCode}`}
											>
												View schedule &amp; invoices
											</Link>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => selectedRunId && exportRun(selectedRunId, "csv")}
						>
							Export CSV
						</Button>
						<Button
							variant="outline"
							onClick={() => selectedRunId && exportRun(selectedRunId, "pdf")}
						>
							Export PDF
						</Button>
						<Button onClick={() => setSelectedRunId(null)}>Close</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
