"use client"

import { useMemo, useState } from "react"
import {
	Alert02Icon,
	CheckmarkCircle02Icon,
	Download01Icon,
	File01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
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
import {
	useApproveFinancialStatementMutation,
	useArchiveFinancialStatementMutation,
	useExportFinancialStatementMutation,
	useFinancialStatementRunQuery,
	useFinancialStatementRunsQuery,
	useGenerateFinancialStatementMutation,
	useReopenFinancialStatementMutation,
	useReviewFinancialStatementMutation,
	type FinancialStatementGenerateInput,
	type FinancialStatementRun,
} from "@/features/financial-statements/api/use-financial-statements"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { useGlPeriodsQuery } from "@/features/general-ledger/api/use-general-ledger"

const moduleSlug = "financial-statements"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)

type StatementType = FinancialStatementGenerateInput["statementType"]
type StatementStatus = FinancialStatementRun["status"]

const STATEMENT_TYPES: { value: StatementType; label: string }[] = [
	{ value: "income_statement", label: "Income Statement" },
	{ value: "balance_sheet", label: "Balance Sheet" },
	{ value: "cash_flow", label: "Cash Flow Statement" },
	{ value: "retained_earnings", label: "Statement of Retained Earnings" },
]

const STATEMENT_TYPE_LABEL: Record<StatementType, string> = {
	income_statement: "Income Statement",
	balance_sheet: "Balance Sheet",
	cash_flow: "Cash Flow Statement",
	retained_earnings: "Statement of Retained Earnings",
}

function formatCurrency(value: string | number | null | undefined) {
	const amount = typeof value === "number" ? value : Number(value ?? 0)
	const safe = Number.isFinite(amount) ? amount : 0
	return `PHP ${safe.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function statusChipClass(status: StatementStatus) {
	switch (status) {
		case "approved":
		case "exported":
			return "bg-emerald-100 text-emerald-700"
		case "reviewed":
			return "bg-primary/10 text-primary"
		case "draft":
			return "bg-amber-100 text-amber-700"
		case "archived":
			return "bg-rose-100 text-rose-700"
		default:
			return "bg-slate-100 text-slate-700"
	}
}

function triggerDownload(
	fileName: string,
	content: string,
	mimeType: string,
	encoding: "utf8" | "base64"
) {
	const blob =
		encoding === "base64"
			? new Blob([Uint8Array.from(atob(content), char => char.charCodeAt(0))], { type: mimeType })
			: new Blob([content], { type: `${mimeType};charset=utf-8;` })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	document.body.appendChild(link)
	link.click()
	document.body.removeChild(link)
	URL.revokeObjectURL(url)
}

export default function FinancialStatementsPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	const [statementType, setStatementType] = useState<StatementType>("income_statement")
	const [periodId, setPeriodId] = useState<number | null>(null)
	const [comparativePeriodId, setComparativePeriodId] = useState<number | null>(null)
	const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
	const [isGenerateOpen, setIsGenerateOpen] = useState(false)
	const [generateFormError, setGenerateFormError] = useState<string | null>(null)

	const hasAccess = canAccessAnyCapability(
		currentRole,
		accountingModule ? [accountingModule.accessCapability] : []
	)

	const periodsQuery = useGlPeriodsQuery(undefined, hasAccess)
	const runsQuery = useFinancialStatementRunsQuery(undefined, hasAccess)
	const runQuery = useFinancialStatementRunQuery(selectedRunId, hasAccess)

	const generateMutation = useGenerateFinancialStatementMutation()
	const reviewMutation = useReviewFinancialStatementMutation()
	const approveMutation = useApproveFinancialStatementMutation()
	const reopenMutation = useReopenFinancialStatementMutation()
	const archiveMutation = useArchiveFinancialStatementMutation()
	const exportMutation = useExportFinancialStatementMutation()

	const runs = runsQuery.data ?? []
	const periods = periodsQuery.data ?? []
	const detail = runQuery.data

	const metrics = useMemo(
		() => [
			{ label: "Statement Runs", value: String(runs.length), icon: File01Icon },
			{
				label: "Approved / Exported",
				value: String(
					runs.filter(run => run.status === "approved" || run.status === "exported").length
				),
				icon: CheckmarkCircle02Icon,
			},
			{
				label: "Awaiting Review",
				value: String(
					runs.filter(run => run.status === "generated" || run.status === "draft").length
				),
				icon: TimeQuarterPassIcon,
			},
			{
				label: "Out of Balance",
				value: String(runs.filter(run => !run.isTrialBalanceBalanced).length),
				icon: Alert02Icon,
			},
		],
		[runs]
	)

	async function handleGenerate() {
		if (!periodId) {
			setGenerateFormError("Select a period before generating a statement.")
			toast.error("Select a period before generating a statement.")
			return
		}
		if (comparativePeriodId && comparativePeriodId === periodId) {
			setGenerateFormError("The comparative period must differ from the statement period.")
			toast.error("The comparative period must differ from the statement period.")
			return
		}
		try {
			const result = await generateMutation.mutateAsync({
				statementType,
				periodId,
				comparativePeriodId: comparativePeriodId ?? undefined,
				generatedById: session?.user?.id,
			})
			setSelectedRunId(result.id)
			setIsGenerateOpen(false)
			setGenerateFormError(null)
			toast.success(`Generated ${result.runNo}.`)
		} catch (error) {
			setGenerateFormError(error instanceof Error ? error.message : "Failed to generate the statement.")
			toast.error(error instanceof Error ? error.message : "Failed to generate the statement.")
		}
	}

	async function handleReview() {
		if (!detail) return
		try {
			await reviewMutation.mutateAsync({ id: detail.id, reviewedById: session?.user?.id })
			toast.success("Statement marked as reviewed.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to review the statement.")
		}
	}

	async function handleApprove() {
		if (!detail) return
		try {
			await approveMutation.mutateAsync({ id: detail.id, approvedById: session?.user?.id })
			toast.success("Statement approved.")
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Approval is blocked while the trial balance is out of balance."
			)
		}
	}

	async function handleReopen(mode: "reopen" | "amend") {
		if (!detail) return
		const reason = window.prompt(`Reason to ${mode} ${detail.runNo}:`)?.trim()
		if (!reason) return
		try {
			await reopenMutation.mutateAsync({ id: detail.id, reason, mode, userId: session?.user?.id })
			toast.success(`Statement ${mode === "amend" ? "amended" : "reopened"}.`)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : `Failed to ${mode} the statement.`)
		}
	}

	async function handleArchive() {
		if (!detail) return
		try {
			await archiveMutation.mutateAsync({ id: detail.id, userId: session?.user?.id })
			toast.success("Statement archived.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to archive the statement.")
		}
	}

	async function handleExport(format: "csv" | "pdf") {
		if (!detail) return
		try {
			const result = await exportMutation.mutateAsync({
				id: detail.id,
				format,
				exportedById: session?.user?.id,
			})
			triggerDownload(result.fileName, result.content, result.mimeType, result.encoding)
			toast.success(`Exported ${result.fileName}.`)
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Only approved statements can be exported."
			)
		}
	}

	if (!accountingModule) {
		return null
	}

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	if (isPending) {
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

	if (!hasAccess) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const canReview = detail?.status === "generated" || detail?.status === "draft"
	const canApprove = detail?.status === "reviewed" || detail?.status === "generated"
	const canExport = detail?.status === "approved" || detail?.status === "exported"
	const canModify = detail ? detail.status !== "archived" : false

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{accountingModule.category}</Badge>
					<Button
						type="button"
						size="sm"
						onClick={() => {
							setGenerateFormError(null)
							setIsGenerateOpen(true)
						}}
					>
						Generate Statement
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					{metrics.map(metric => (
						<ModuleMetricCard
							key={metric.label}
							label={metric.label}
							value={metric.value}
							icon={<HugeiconsIcon icon={metric.icon} className="size-5" />}
						/>
					))}
				</div>

				{/* Generation controls */}
				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">
								Statement type
							</label>
							<Select
								value={statementType}
								onValueChange={value => setStatementType(value as StatementType)}
							>
								<SelectTrigger>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{STATEMENT_TYPES.map(type => (
										<SelectItem key={type.value} value={type.value}>
											{type.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Period</label>
							<Select
								value={periodId ? String(periodId) : ""}
								onValueChange={value => setPeriodId(value ? Number(value) : null)}
							>
								<SelectTrigger>
									<SelectValue>
										{(() => {
											const period = periods.find(p => p.id === periodId)
											return period ? `${period.label} (${period.fiscalYear})` : "Select a period"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} ({period.fiscalYear})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">
								Comparative period (optional)
							</label>
							<Select
								value={comparativePeriodId ? String(comparativePeriodId) : "none"}
								onValueChange={value =>
									setComparativePeriodId(value === "none" ? null : Number(value))
								}
							>
								<SelectTrigger>
									<SelectValue>
										{(() => {
											const period = periods.find(p => p.id === comparativePeriodId)
											return period ? `${period.label} (${period.fiscalYear})` : "No comparison"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="none">No comparison</SelectItem>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} ({period.fiscalYear})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="flex items-end">
							<Button
								type="button"
								className="w-full"
								onClick={handleGenerate}
								disabled={!periodId || generateMutation.isPending}
							>
								{generateMutation.isPending ? "Generating…" : "Generate statement"}
							</Button>
						</div>
					</div>
				</div>

				<div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
					{/* Runs list */}
					<div className="rounded-lg border bg-white p-4">
						<h3 className="mb-3 text-sm font-semibold">Statement runs</h3>
						{runsQuery.isLoading ? (
							<div className="text-muted-foreground py-8 text-center text-sm">Loading runs…</div>
						) : runs.length === 0 ? (
							<div className="text-muted-foreground py-8 text-center text-sm">
								No statements yet. Generate one from a posted period.
							</div>
						) : (
							<div className="space-y-2">
								{runs.map(run => (
									<button
										key={run.id}
										type="button"
										onClick={() => setSelectedRunId(run.id)}
										className={`hover:bg-muted/60 w-full rounded-md border p-3 text-left text-sm transition ${
											selectedRunId === run.id ? "border-primary bg-primary/5" : ""
										}`}
									>
										<div className="flex items-center justify-between gap-2">
											<span className="font-medium">{run.runNo}</span>
											<span
												className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusChipClass(run.status)}`}
											>
												{run.status}
											</span>
										</div>
										<div className="text-muted-foreground mt-1 text-xs">
											{STATEMENT_TYPE_LABEL[run.statementType]} ·{" "}
											{run.periodLabel ?? run.periodStart}
										</div>
										<div className="mt-1 flex items-center justify-between text-xs">
											<span>{formatCurrency(run.netAmount)}</span>
											{!run.isTrialBalanceBalanced ? (
												<span className="text-rose-600">TB out of balance</span>
											) : null}
										</div>
									</button>
								))}
							</div>
						)}
					</div>

					{/* Detail launcher */}
					<div className="rounded-lg border bg-white p-4">
						<div className="text-muted-foreground py-16 text-center text-sm">
							Select a statement run to open its lines, review status, and export options in a
							modal.
						</div>
					</div>

					<Dialog
						open={selectedRunId !== null}
						onOpenChange={open => !open && setSelectedRunId(null)}
					>
						<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
							<DialogHeader>
								<DialogTitle>{detail ? detail.runNo : "Financial Statement"}</DialogTitle>
								<DialogDescription>
									{detail
										? `${STATEMENT_TYPE_LABEL[detail.statementType]} · ${detail.periodLabel ?? detail.periodStart}`
										: "Loading statement details..."}
								</DialogDescription>
							</DialogHeader>
							{!selectedRunId ? (
								<div className="text-muted-foreground py-16 text-center text-sm">
									Select a statement run to view its lines, review status, and export options.
								</div>
							) : runQuery.isLoading ? (
								<div className="text-muted-foreground py-16 text-center text-sm">
									Loading statement…
								</div>
							) : !detail ? (
								<div className="text-destructive py-16 text-center text-sm">
									Failed to load the statement.
								</div>
							) : (
								<div className="space-y-4">
									<div className="flex flex-wrap items-start justify-between gap-3">
										<div>
											<h3 className="text-base font-semibold">
												{STATEMENT_TYPE_LABEL[detail.statementType]} · {detail.runNo}
											</h3>
											<p className="text-muted-foreground text-sm">
												{detail.periodLabel ?? detail.periodStart}
												{detail.isComparative && detail.comparativePeriodLabel
													? ` vs ${detail.comparativePeriodLabel}`
													: ""}
											</p>
										</div>
										<span
											className={`rounded-full px-2 py-1 text-xs font-medium ${statusChipClass(detail.status)}`}
										>
											{detail.status}
										</span>
									</div>

									{!detail.isTrialBalanceBalanced ? (
										<Alert variant="destructive">
											<HugeiconsIcon icon={Alert02Icon} className="size-4" />
											<AlertTitle>Trial balance out of balance</AlertTitle>
											<AlertDescription>
												The source trial balance has a variance of{" "}
												{formatCurrency(detail.trialBalanceVariance)}. Approval is blocked until the
												underlying ledger is balanced.
											</AlertDescription>
										</Alert>
									) : null}

									<div className="flex flex-wrap gap-2">
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={handleReview}
											disabled={!canReview || reviewMutation.isPending}
										>
											Review
										</Button>
										<Button
											type="button"
											size="sm"
											onClick={handleApprove}
											disabled={
												!canApprove || !detail.isTrialBalanceBalanced || approveMutation.isPending
											}
										>
											Approve
										</Button>
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={() => handleReopen("reopen")}
											disabled={!canModify || reopenMutation.isPending}
										>
											Reopen
										</Button>
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={() => handleReopen("amend")}
											disabled={!canModify || reopenMutation.isPending}
										>
											Amend
										</Button>
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={() => handleExport("csv")}
											disabled={!canExport || exportMutation.isPending}
										>
											<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
											CSV
										</Button>
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={() => handleExport("pdf")}
											disabled={!canExport || exportMutation.isPending}
										>
											<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
											PDF
										</Button>
										<Button
											type="button"
											size="sm"
											variant="ghost"
											onClick={handleArchive}
											disabled={!canModify || archiveMutation.isPending}
										>
											Archive
										</Button>
									</div>

									<div className="overflow-x-auto">
										<Table className="min-w-[640px]">
											<TableHeader>
												<TableRow>
													<TableHead>Section</TableHead>
													<TableHead>Line</TableHead>
													<TableHead className="text-right">Amount</TableHead>
													{detail.isComparative ? (
														<TableHead className="text-right">Comparative</TableHead>
													) : null}
													{detail.isComparative ? (
														<TableHead className="text-right">Variance</TableHead>
													) : null}
												</TableRow>
											</TableHeader>
											<TableBody>
												{detail.lines.map(line => (
													<TableRow
														key={line.id}
														className={
															line.isTotal
																? "bg-muted/50 font-semibold"
																: line.isSubtotal
																	? "font-medium"
																	: ""
														}
													>
														<TableCell className="text-muted-foreground text-xs">
															{line.section}
														</TableCell>
														<TableCell>{line.label}</TableCell>
														<TableCell className="text-right">
															{formatCurrency(line.amount)}
														</TableCell>
														{detail.isComparative ? (
															<TableCell className="text-right">
																{formatCurrency(line.comparativeAmount)}
															</TableCell>
														) : null}
														{detail.isComparative ? (
															<TableCell className="text-right">
																{formatCurrency(line.variance)}
															</TableCell>
														) : null}
													</TableRow>
												))}
											</TableBody>
										</Table>
									</div>

									{detail.annotations.length > 0 ? (
										<div>
											<h4 className="mb-2 text-sm font-semibold">Notes & review trail</h4>
											<div className="space-y-2">
												{detail.annotations.map(annotation => (
													<div key={annotation.id} className="rounded-md border p-2 text-sm">
														<div className="text-muted-foreground text-xs">
															{annotation.authorName ?? "System"} ·{" "}
															{new Date(annotation.createdAt).toLocaleString()}
														</div>
														<div>{annotation.comment}</div>
													</div>
												))}
											</div>
										</div>
									) : null}
								</div>
							)}
						</DialogContent>
					</Dialog>
				</div>
			</div>
			<CreateRecordModal
				open={isGenerateOpen}
				onOpenChange={setIsGenerateOpen}
				title="Generate Financial Statement"
				description="Create a financial statement run from the selected GL period."
				createLabel="Generate Statement"
				form={
					<div className="space-y-4">
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Statement type</label>
							<Select value={statementType} onValueChange={value => setStatementType(value as StatementType)}>
								<SelectTrigger>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{STATEMENT_TYPES.map(type => (
										<SelectItem key={type.value} value={type.value}>
											{type.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Period</label>
							<Select
								value={periodId ? String(periodId) : ""}
								onValueChange={value => setPeriodId(value ? Number(value) : null)}
							>
								<SelectTrigger>
									<SelectValue>
										{(() => {
											const period = periods.find(p => p.id === periodId)
											return period ? `${period.label} (${period.fiscalYear})` : "Select a period"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} ({period.fiscalYear})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">
								Comparative period
							</label>
							<Select
								value={comparativePeriodId ? String(comparativePeriodId) : "none"}
								onValueChange={value => setComparativePeriodId(value === "none" ? null : Number(value))}
							>
								<SelectTrigger>
									<SelectValue>
										{(() => {
											const period = periods.find(p => p.id === comparativePeriodId)
											return period ? `${period.label} (${period.fiscalYear})` : "No comparison"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="none">No comparison</SelectItem>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} ({period.fiscalYear})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>
				}
				preview={
					<div className="space-y-3 text-sm">
						<div className="rounded-md border bg-white p-3">
							<div className="text-muted-foreground text-xs">Statement</div>
							<div className="font-medium">{STATEMENT_TYPE_LABEL[statementType]}</div>
						</div>
						<div className="rounded-md border bg-white p-3">
							<div className="text-muted-foreground text-xs">Period</div>
							<div className="font-medium">
								{(() => {
									const period = periods.find(p => p.id === periodId)
									return period ? `${period.label} (${period.fiscalYear})` : "No period selected"
								})()}
							</div>
							<div className="text-muted-foreground mt-1 text-xs">
								{comparativePeriodId ? "Comparative statement will be generated" : "Single-period statement"}
							</div>
						</div>
					</div>
				}
				onCreate={handleGenerate}
				error={generateFormError}
				isLoading={generateMutation.isPending}
				disabled={periods.length === 0}
			/>
		</PsmsModulePage>
	)
}
