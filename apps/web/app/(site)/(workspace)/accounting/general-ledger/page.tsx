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
import { ACCOUNTING_MODULES, getAccountingCategorySlug } from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import {
	useExportGlLedgerMutation,
	useGlAccountLedgerQuery,
	useGlChartAccountsQuery,
	useGlPeriodsQuery,
	type GlAccountLedgerInput,
} from "@/features/general-ledger/api/use-general-ledger"

const moduleSlug = "general-ledger"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)

const SOURCE_MODULES = ["sales", "payments", "discounts", "accounts-payable", "accounts-receivable", "treasury"]

function formatCurrency(value: string | number | null | undefined) {
	const amount = typeof value === "number" ? value : Number(value ?? 0)
	const safe = Number.isFinite(amount) ? amount : 0
	return `PHP ${safe.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function triggerCsvDownload(fileName: string, content: string, mimeType: string) {
	const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	document.body.appendChild(link)
	link.click()
	document.body.removeChild(link)
	URL.revokeObjectURL(url)
}

export default function GeneralLedgerPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	const [accountId, setAccountId] = useState<number | null>(null)
	const [periodId, setPeriodId] = useState<number | null>(null)
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [sourceModule, setSourceModule] = useState<string>("all")

	const hasAccess = canAccessAnyCapability(currentRole, accountingModule ? [accountingModule.accessCapability] : [])

	const accountsQuery = useGlChartAccountsQuery({ isActive: true }, hasAccess)
	const periodsQuery = useGlPeriodsQuery(undefined, hasAccess)

	const ledgerInput = useMemo<GlAccountLedgerInput | null>(() => {
		if (!accountId) return null
		return {
			accountId,
			periodId: periodId ?? undefined,
			dateFrom: dateFrom || undefined,
			dateTo: dateTo || undefined,
			sourceModule: sourceModule === "all" ? undefined : sourceModule,
		}
	}, [accountId, periodId, dateFrom, dateTo, sourceModule])

	const ledgerQuery = useGlAccountLedgerQuery(ledgerInput, hasAccess)
	const exportMutation = useExportGlLedgerMutation()

	const ledger = ledgerQuery.data

	const metrics = useMemo(
		() => [
			{ label: "Beginning Balance", value: formatCurrency(ledger?.beginningBalance), icon: File01Icon },
			{ label: "Total Debits", value: formatCurrency(ledger?.totalDebit), icon: TimeQuarterPassIcon },
			{ label: "Total Credits", value: formatCurrency(ledger?.totalCredit), icon: TimeQuarterPassIcon },
			{ label: "Ending Balance", value: formatCurrency(ledger?.endingBalance), icon: CheckmarkCircle02Icon },
		],
		[ledger]
	)

	async function handleExport() {
		if (!accountId) {
			toast.error("Select an account before exporting.")
			return
		}
		try {
			const result = await exportMutation.mutateAsync({
				accountId,
				periodId: periodId ?? undefined,
				dateFrom: dateFrom || undefined,
				dateTo: dateTo || undefined,
				sourceModule: sourceModule === "all" ? undefined : sourceModule,
				exportedById: session?.user?.id,
			})
			if (result.rowCount === 0) {
				toast.message("No posted ledger activity matched the current filters.")
				return
			}
			triggerCsvDownload(result.fileName, result.content, result.mimeType)
			toast.success(`Exported ${result.rowCount} ledger line(s).`)
		} catch {
			toast.error("Failed to export the ledger. Please try again.")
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
			<PsmsModulePage title={accountingModule.title} description={accountingModule.description} breadcrumbs={breadcrumbs}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!hasAccess) {
		return (
			<PsmsModulePage title={accountingModule.title} description={accountingModule.description} breadcrumbs={breadcrumbs}>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const accounts = accountsQuery.data ?? []
	const periods = periodsQuery.data ?? []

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
						variant="outline"
						onClick={handleExport}
						disabled={!accountId || exportMutation.isPending}
					>
						<HugeiconsIcon icon={Download01Icon} className="mr-1 size-4" />
						{exportMutation.isPending ? "Exporting…" : "Export CSV"}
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
							value={ledger ? metric.value : "—"}
							icon={<HugeiconsIcon icon={metric.icon} className="size-5" />}
						/>
					))}
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
						<div className="lg:col-span-2">
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Account</label>
							<Select
								value={accountId ? String(accountId) : ""}
								onValueChange={value => setAccountId(value ? Number(value) : null)}
							>
								<SelectTrigger>
									<SelectValue>
										{(() => {
											const account = accounts.find(a => a.id === accountId)
											return account
												? `${account.accountCode} — ${account.title}`
												: "Select an account"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{accounts.map(account => (
										<SelectItem key={account.id} value={String(account.id)}>
											{account.accountCode} — {account.title}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Period</label>
							<Select
								value={periodId ? String(periodId) : "all"}
								onValueChange={value => setPeriodId(value === "all" ? null : Number(value))}
							>
								<SelectTrigger>
									<SelectValue>
										{(() => {
											const period = periods.find(p => p.id === periodId)
											return period ? `${period.label} (${period.fiscalYear})` : "All periods"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All periods</SelectItem>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} ({period.fiscalYear})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Source module</label>
							<Select value={sourceModule} onValueChange={value => setSourceModule(value ?? "")}>
								<SelectTrigger>
									<SelectValue>{sourceModule === "all" ? "All sources" : sourceModule}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All sources</SelectItem>
									{SOURCE_MODULES.map(source => (
										<SelectItem key={source} value={source}>
											{source}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="grid grid-cols-2 gap-2">
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">From</label>
								<Input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} />
							</div>
							<div>
								<label className="text-muted-foreground mb-1 block text-xs font-medium">To</label>
								<Input type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} />
							</div>
						</div>
					</div>
				</div>

				{ledger?.hasImbalanceWarning ? (
					<Alert variant="destructive">
						<HugeiconsIcon icon={Alert02Icon} className="size-4" />
						<AlertTitle>Ledger imbalance warning</AlertTitle>
						<AlertDescription>
							Posted activity for {ledger.accountCode} nets against its normal balance
							({ledger.normalBalance}). Review the source journals for inconsistent data.
						</AlertDescription>
					</Alert>
				) : null}

				<div className="rounded-lg border bg-white p-4">
					{!accountId ? (
						<div className="text-muted-foreground py-12 text-center text-sm">
							Select an account to view its posted ledger activity and running balance.
						</div>
					) : ledgerQuery.isLoading ? (
						<div className="text-muted-foreground py-12 text-center text-sm">Loading ledger…</div>
					) : ledgerQuery.isError ? (
						<div className="text-destructive py-12 text-center text-sm">
							Failed to load the ledger for this account.
						</div>
					) : ledger && ledger.lines.length > 0 ? (
						<div className="overflow-x-auto">
							<Table className="min-w-[960px]">
								<TableHeader>
									<TableRow>
										<TableHead>Date</TableHead>
										<TableHead>Reference</TableHead>
										<TableHead>Description</TableHead>
										<TableHead>Source</TableHead>
										<TableHead className="text-right">Debit</TableHead>
										<TableHead className="text-right">Credit</TableHead>
										<TableHead className="text-right">Running balance</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									<TableRow className="bg-muted/40">
										<TableCell colSpan={6} className="font-medium">
											Beginning balance
										</TableCell>
										<TableCell className="text-right font-medium">
											{formatCurrency(ledger.beginningBalance)}
										</TableCell>
									</TableRow>
									{ledger.lines.map(line => {
										const sourceLabel = line.source.sourceModule
											? [line.source.sourceModule, line.source.sourceDocumentId]
													.filter(Boolean)
													.join(" #")
											: "—"
										return (
											<TableRow key={line.lineId}>
												<TableCell className="whitespace-nowrap">{line.entryDate}</TableCell>
												<TableCell className="whitespace-nowrap font-medium">{line.referenceNo}</TableCell>
												<TableCell>
													<div>{line.description}</div>
													{line.remarks ? (
														<div className="text-muted-foreground text-xs">{line.remarks}</div>
													) : null}
												</TableCell>
												<TableCell className="text-muted-foreground text-xs">
													<div>{sourceLabel}</div>
													{line.source.branchName ? <div>{line.source.branchName}</div> : null}
													{line.source.customerName ? <div>{line.source.customerName}</div> : null}
													{line.source.supplierName ? <div>{line.source.supplierName}</div> : null}
												</TableCell>
												<TableCell className="text-right">
													{Number(line.debit) > 0 ? formatCurrency(line.debit) : "—"}
												</TableCell>
												<TableCell className="text-right">
													{Number(line.credit) > 0 ? formatCurrency(line.credit) : "—"}
												</TableCell>
												<TableCell className="text-right font-medium">
													{formatCurrency(line.runningBalance)}
												</TableCell>
											</TableRow>
										)
									})}
									<TableRow className="bg-muted/40">
										<TableCell colSpan={4} className="font-semibold">
											Ending balance
										</TableCell>
										<TableCell className="text-right font-semibold">
											{formatCurrency(ledger.totalDebit)}
										</TableCell>
										<TableCell className="text-right font-semibold">
											{formatCurrency(ledger.totalCredit)}
										</TableCell>
										<TableCell className="text-right font-semibold">
											{formatCurrency(ledger.endingBalance)}
										</TableCell>
									</TableRow>
								</TableBody>
							</Table>
						</div>
					) : (
						<div className="text-muted-foreground py-12 text-center text-sm">
							No posted activity for this account in the selected period or date range.
						</div>
					)}
				</div>
			</div>
		</PsmsModulePage>
	)
}
