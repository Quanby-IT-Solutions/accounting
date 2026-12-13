"use client"

import { useMemo, useState } from "react"
import {
	Alert02Icon,
	CheckmarkCircle02Icon,
	Download01Icon,
	File01Icon,
	Search01Icon,
	TimeQuarterPassIcon,
	ViewIcon,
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
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { useAuth } from "@/services/better-auth/context/auth-provider"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import {
	useApproveFinancialStatementMutation,
	useArchiveFinancialStatementMutation,
	useExportFinancialStatementMutation,
	useFinancialStatementRunQuery,
	useFinancialStatementRunsQuery,
	useGenerateFinancialStatementMutation,
	usePreviewFinancialStatementExportMutation,
	useReviewFinancialStatementMutation,
	type FinancialStatementRun,
} from "@/features/financial-statements/api/use-financial-statements"
import { GenerateStatementDialog } from "@/features/financial-statements/components/generate-statement-dialog"
import { StatementDocumentPreview } from "@/features/financial-statements/components/statement-document-preview"
import {
	FINANCIAL_STATEMENT_TYPE_LABEL,
	FINANCIAL_STATEMENT_TYPE_OPTIONS,
	type FinancialStatementTypeValue,
} from "@/features/financial-statements/lib/generate-statement-form"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useGlPeriodsQuery } from "@/features/general-ledger/api/use-general-ledger"

import { AccountingRecordLoadError } from "../components/accounting-record-load-error"
import { TableSkeletonRows } from "../components/table-skeleton-rows"

const moduleSlug = "financial-statements"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)

type StatementStatus = FinancialStatementRun["status"]
type StatusFilter = "all" | StatementStatus
type TypeFilter = "all" | FinancialStatementTypeValue

function formatCurrency(value: string | number | null | undefined) {
	const amount = typeof value === "number" ? value : Number(value ?? 0)
	const safe = Number.isFinite(amount) ? amount : 0
	return `PHP ${safe.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDateTime(value: string | null | undefined) {
	if (!value) return "—"
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return "—"
	return date.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	})
}

function statusBadgeVariant(
	status: StatementStatus
): "default" | "secondary" | "destructive" | "outline" {
	switch (status) {
		case "approved":
		case "exported":
			return "default"
		case "reviewed":
			return "secondary"
		case "archived":
			return "destructive"
		case "draft":
		case "generated":
		default:
			return "outline"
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
	const { session, isLoading: isPending } = useAuth()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const user = session?.user as
		| { isAdmin?: boolean; role?: string; workspaceRole?: string; isReadOnlyWorkspace?: boolean }
		| undefined
	const canWrite = Boolean(
		user &&
		!user.isReadOnlyWorkspace &&
		user.workspaceRole !== "viewer" &&
		(user.isAdmin === true || user.role === "accountant")
	)

	const [search, setSearch] = useState("")
	const [typeFilter, setTypeFilter] = useState<TypeFilter>("all")
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
	const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
	const [isGenerateOpen, setIsGenerateOpen] = useState(false)

	const hasAccess = canAccessAnyCapability(
		currentRole,
		accountingModule ? [accountingModule.accessCapability] : []
	)

	const listInput = useMemo(
		() => ({
			search: search.trim() || undefined,
			statementType: typeFilter === "all" ? undefined : typeFilter,
			status: statusFilter === "all" ? undefined : statusFilter,
		}),
		[search, statusFilter, typeFilter]
	)

	const periodsQuery = useGlPeriodsQuery(undefined, hasAccess)
	const runsQuery = useFinancialStatementRunsQuery(listInput, hasAccess)
	const runQuery = useFinancialStatementRunQuery(selectedRunId, hasAccess)

	const generateMutation = useGenerateFinancialStatementMutation()
	const reviewMutation = useReviewFinancialStatementMutation()
	const approveMutation = useApproveFinancialStatementMutation()
	const archiveMutation = useArchiveFinancialStatementMutation()
	const exportMutation = useExportFinancialStatementMutation()
	const previewExportMutation = usePreviewFinancialStatementExportMutation()

	const runs = runsQuery.data ?? []
	const periods = periodsQuery.data ?? []
	const periodOptions = useMemo(
		() =>
			periods.map(period => ({
				id: period.id,
				label: period.label,
				fiscalYear: period.fiscalYear,
				status: period.status,
			})),
		[periods]
	)
	const detail = runQuery.data?.id === selectedRunId ? runQuery.data : undefined
	const runQueryError =
		runQuery.error instanceof Error
			? runQuery.error.message
			: "The selected run could not be loaded."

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

	async function handleGenerate(payload: {
		statementType: FinancialStatementTypeValue
		periodId: number
		comparativePeriodId?: number
	}) {
		if (!canWrite) return
		const result = await generateMutation.mutateAsync({
			...payload,
			generatedById: session?.user?.id,
		})
		setSelectedRunId(result.id)
		setIsGenerateOpen(false)
		toast.success(`Generated ${result.runNo}.`)
	}

	async function handleReview() {
		if (!detail || !canWrite) return
		try {
			await reviewMutation.mutateAsync({ id: detail.id, reviewedById: session?.user?.id })
			toast.success("Statement marked as reviewed.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to review the statement.")
		}
	}

	async function handleApprove() {
		if (!detail || !canWrite) return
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

	async function handleArchive() {
		if (!detail || !canWrite) return
		try {
			await archiveMutation.mutateAsync({ id: detail.id, userId: session?.user?.id })
			toast.success("Statement archived.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to archive the statement.")
		}
	}

	async function handleExport(format: "csv" | "xlsx" | "pdf") {
		if (!detail) return
		try {
			const result = await (canWrite ? exportMutation : previewExportMutation).mutateAsync({
				id: detail.id,
				format,
				exportedById: session?.user?.id,
			})
			triggerDownload(result.fileName, result.content, result.mimeType, result.encoding)
			toast.success(`Downloaded ${result.fileName}.`)
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Unable to export this statement. Archived runs cannot be exported."
			)
		}
	}

	if (!accountingModule) {
		return null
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
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const canReview = canWrite && (detail?.status === "generated" || detail?.status === "draft")
	const canApprove = canWrite && (detail?.status === "reviewed" || detail?.status === "generated")
	const canModify = canWrite && Boolean(detail && detail.status !== "archived")
	const canExport = Boolean(detail && detail.status !== "archived")

	const periodsError =
		periodsQuery.error instanceof Error
			? periodsQuery.error.message
			: periodsQuery.isError
				? "Accounting periods could not be loaded."
				: null

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						size="sm"
						disabled={!canWrite}
						onClick={() => setIsGenerateOpen(true)}
					>
						Generate Statement
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<FinanceSummaryStrip items={metrics} />

				<div className="bg-card w-full max-w-full min-w-0 overflow-hidden rounded-lg border p-4">
					<div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
						<div>
							<h2 className="text-sm font-medium">Statement runs</h2>
							<p className="text-muted-foreground text-sm">
								Review generated statements, open a run for lines and approvals, or generate a new
								one.
							</p>
						</div>
						<div className="flex flex-wrap gap-2">
							<Select
								value={typeFilter}
								onValueChange={value => setTypeFilter((value as TypeFilter) || "all")}
							>
								<SelectTrigger className="w-48" aria-label="Filter by statement type">
									<SelectValue placeholder="All statement types" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All statement types</SelectItem>
									{FINANCIAL_STATEMENT_TYPE_OPTIONS.map(option => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<Select
								value={statusFilter}
								onValueChange={value => setStatusFilter((value as StatusFilter) || "all")}
							>
								<SelectTrigger className="w-40" aria-label="Filter by status">
									<SelectValue placeholder="All statuses" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All statuses</SelectItem>
									{(
										[
											"draft",
											"generated",
											"reviewed",
											"approved",
											"exported",
											"archived",
										] as StatementStatus[]
									).map(status => (
										<SelectItem key={status} value={status}>
											{status}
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
									placeholder="Search run no. or period"
									className="w-60 pl-9"
									aria-label="Search statement runs"
								/>
							</div>
						</div>
					</div>

					{runsQuery.isError ? (
						<div className="mt-4">
							<AccountingRecordLoadError
								title="financial statement runs"
								error={runsQuery.error}
								isRetrying={runsQuery.isFetching}
								onRetry={() => runsQuery.refetch()}
							/>
						</div>
					) : (
						<>
							<Table
								appearance="source-document"
								sizing="natural"
								className="min-w-[960px]"
								containerClassName="mt-4 w-full max-w-full min-w-0 rounded-lg"
							>
								<TableHeader>
									<TableRow>
										<TableHead>Run</TableHead>
										<TableHead>Statement</TableHead>
										<TableHead>Period</TableHead>
										<TableHead className="text-right">Net Amount</TableHead>
										<TableHead>Trial Balance</TableHead>
										<TableHead>Status</TableHead>
										<TableHead>Generated</TableHead>
										<TableHead className="text-right">Actions</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{runsQuery.isLoading ? (
										<TableSkeletonRows columnCount={8} rowCount={8} />
									) : runs.length === 0 ? (
										<TableRow>
											<TableCell
												colSpan={8}
												className="text-muted-foreground py-10 text-center text-sm"
											>
												No statements match the current filters. Generate one from a posted period.
											</TableCell>
										</TableRow>
									) : (
										runs.map(run => (
											<TableRow key={run.id}>
												<TableCell>
													<div className="font-medium">{run.runNo}</div>
													<div className="text-muted-foreground text-xs">
														{run.sourceEntryCount} source entries
														{run.isComparative && run.comparativePeriodLabel
															? ` · vs ${run.comparativePeriodLabel}`
															: ""}
													</div>
												</TableCell>
												<TableCell>{FINANCIAL_STATEMENT_TYPE_LABEL[run.statementType]}</TableCell>
												<TableCell>{run.periodLabel ?? run.periodStart}</TableCell>
												<TableCell className="text-right font-medium tabular-nums">
													{formatCurrency(run.netAmount)}
												</TableCell>
												<TableCell>
													{run.isTrialBalanceBalanced ? (
														<span className="text-primary inline-flex items-center gap-1 text-xs font-medium">
															<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" />
															Balanced
														</span>
													) : (
														<span className="text-destructive inline-flex items-center gap-1 text-xs font-medium">
															<HugeiconsIcon icon={Alert02Icon} className="size-4" />
															Out of balance
														</span>
													)}
												</TableCell>
												<TableCell>
													<Badge variant={statusBadgeVariant(run.status)} className="capitalize">
														{run.status}
													</Badge>
												</TableCell>
												<TableCell className="text-muted-foreground text-xs">
													{formatDateTime(run.generatedAt)}
												</TableCell>
												<TableCell className="text-right">
													<RowActionsMenu label={`Actions for statement run ${run.id}`}>
														<Button
															type="button"
															variant="outline"
															size="sm"
															onClick={() => setSelectedRunId(run.id)}
														>
															<HugeiconsIcon icon={ViewIcon} className="mr-1 size-4" />
															View
														</Button>
													</RowActionsMenu>
												</TableCell>
											</TableRow>
										))
									)}
								</TableBody>
							</Table>
							<div className="text-muted-foreground mt-3 text-sm">
								{runsQuery.isLoading ? "Loading…" : `${runs.length} statement runs`}
							</div>
						</>
					)}
				</div>

				<GenerateStatementDialog
					open={isGenerateOpen && canWrite}
					onOpenChange={setIsGenerateOpen}
					periods={periodOptions}
					periodsLoading={periodsQuery.isLoading}
					periodsError={periodsError}
					isSubmitting={generateMutation.isPending}
					onSubmit={handleGenerate}
				/>

				<Dialog
					open={selectedRunId !== null}
					onOpenChange={open => !open && setSelectedRunId(null)}
				>
					<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-6xl">
						<DialogHeader>
							<DialogTitle>{detail ? detail.runNo : "Financial Statement"}</DialogTitle>
							<DialogDescription>
								{detail
									? `${FINANCIAL_STATEMENT_TYPE_LABEL[detail.statementType]} · ${detail.periodLabel ?? detail.periodStart}`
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
						) : runQuery.isError && !detail ? (
							<div className="py-16 text-center">
								<div className="text-destructive text-sm">Failed to load the statement.</div>
								<p className="text-muted-foreground mt-1 text-xs">{runQueryError}</p>
								<Button
									type="button"
									variant="outline"
									size="sm"
									className="mt-3"
									onClick={() => void runQuery.refetch()}
								>
									Retry
								</Button>
							</div>
						) : !detail ? (
							<div className="text-muted-foreground py-16 text-center text-sm">
								No statement details are available for this run yet.
							</div>
						) : (
							<div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div>
										<h3 className="text-base font-semibold">
											{FINANCIAL_STATEMENT_TYPE_LABEL[detail.statementType]} · {detail.runNo}
										</h3>
										<p className="text-muted-foreground text-sm">
											{detail.periodLabel ?? detail.periodStart}
											{detail.isComparative && detail.comparativePeriodLabel
												? ` vs ${detail.comparativePeriodLabel}`
												: ""}
										</p>
									</div>
									<Badge variant={statusBadgeVariant(detail.status)} className="capitalize">
										{detail.status}
									</Badge>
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
										onClick={() => void handleExport("xlsx")}
										disabled={!canExport || exportMutation.isPending}
									>
										<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
										Excel
									</Button>
									<Button
										type="button"
										size="sm"
										variant="outline"
										onClick={() => void handleExport("pdf")}
										disabled={!canExport || exportMutation.isPending}
									>
										<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
										PDF
									</Button>
									<Button
										type="button"
										size="sm"
										variant="outline"
										onClick={() => void handleExport("csv")}
										disabled={!canExport || exportMutation.isPending}
									>
										<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
										CSV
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

								<StatementDocumentPreview
									runId={detail.id}
									enabled={Boolean(detail) && canExport}
									onDownload={format => handleExport(format)}
								/>

								<div className="overflow-x-auto rounded-lg border">
									<Table sizing="natural" className="min-w-[640px]">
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
											{detail.lines.length === 0 ? (
												<TableRow>
													<TableCell
														colSpan={detail.isComparative ? 5 : 3}
														className="text-muted-foreground py-8 text-center text-sm"
													>
														No statement lines were produced for this run.
													</TableCell>
												</TableRow>
											) : (
												detail.lines.map(line => (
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
														<TableCell className="text-right tabular-nums">
															{formatCurrency(line.amount)}
														</TableCell>
														{detail.isComparative ? (
															<TableCell className="text-right tabular-nums">
																{formatCurrency(line.comparativeAmount)}
															</TableCell>
														) : null}
														{detail.isComparative ? (
															<TableCell className="text-right tabular-nums">
																{formatCurrency(line.variance)}
															</TableCell>
														) : null}
													</TableRow>
												))
											)}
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
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setSelectedRunId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</div>
		</PsmsModulePage>
	)
}
