"use client"

import { useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	Search01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ACCOUNTING_MODULES, getAccountingCategorySlug, type AccountingColumnFormat } from "@/features/accounting-fmis/accounting-modules"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { useGlPeriodsQuery } from "@/features/general-ledger/api/use-general-ledger"
import {
	useGenerateTrialBalanceMutation,
	type TrialBalanceGenerateInput,
} from "@/features/trial-balance/api/use-trial-balance"

const moduleSlug = "trial-balance"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)

function parseNumeric(value: string | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return `PHP ${amount.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

function formatNumber(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return amount.toLocaleString("en-PH")
}

function formatCellValue(value: string | undefined, format: AccountingColumnFormat = "text") {
	if (!value) return "-"
	if (format === "currency") return formatCurrency(value)
	if (format === "number") return formatNumber(value)
	return value
}

function getStatusChipClass(status: string) {
	const normalized = status.trim().toLowerCase()

	if (["active", "paid", "posted", "generated", "completed"].includes(normalized)) {
		return "bg-primary/10 text-primary"
	}
	if (["reviewed", "filed", "exported", "closed"].includes(normalized)) {
		return "bg-emerald-100 text-emerald-700"
	}
	if (["draft", "queued", "scheduled", "for review"].includes(normalized)) {
		return "bg-amber-100 text-amber-700"
	}
	if (["voided", "refunded", "failed", "archived"].includes(normalized)) {
		return "bg-rose-100 text-rose-700"
	}

	return "bg-slate-100 text-slate-700"
}

function formatMetricValue(value: number, format?: "number" | "currency") {
	if (format === "currency") return formatCurrency(value)
	return formatNumber(value)
}

export default function TrialBalancePage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState("All")
	const [isGenerateOpen, setIsGenerateOpen] = useState(false)
	const [generatePeriodId, setGeneratePeriodId] = useState<number | null>(null)
	const [generateMode, setGenerateMode] = useState<TrialBalanceGenerateInput["mode"]>("draft")
	const [generateFormError, setGenerateFormError] = useState<string | null>(null)

	if (!accountingModule) {
		return null
	}

	const hasAccess = canAccessAnyCapability(currentRole, [accountingModule.accessCapability])
	const periodsQuery = useGlPeriodsQuery(undefined, hasAccess)
	const generateMutation = useGenerateTrialBalanceMutation()
	const periods = periodsQuery.data ?? []

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	const visibleRows = useMemo(() => {
		const query = search.trim().toLowerCase()
		return accountingModule.defaultRows.filter(row => {
			const matchesSearch = query.length === 0 || Object.values(row).join(" ").toLowerCase().includes(query)
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			return matchesSearch && matchesStatus
		})
	}, [search, statusFilter])

	const metricValues = useMemo(
		() =>
			accountingModule.metrics.slice(0, 4).map(metric => {
				if (metric.kind === "sum" && metric.field) {
					const field = metric.field
					const value = accountingModule.defaultRows.reduce((total, row) => total + parseNumeric(row[field]), 0)
					return { ...metric, value }
				}

				if (metric.kind === "status" && metric.statuses) {
					const allowed = new Set(metric.statuses.map(status => status.toLowerCase()))
					const value = accountingModule.defaultRows.filter(row => allowed.has(row.status.toLowerCase())).length
					return { ...metric, value }
				}

				return { ...metric, value: accountingModule.defaultRows.length }
			}),
		[]
	)

	async function handleGenerateTrialBalance() {
		if (!generatePeriodId) {
			setGenerateFormError("Select a GL period.")
			return
		}
		try {
			const result = await generateMutation.mutateAsync({
				periodId: generatePeriodId,
				mode: generateMode,
				generatedById: session?.user?.id,
			})
			setIsGenerateOpen(false)
			setGenerateFormError(null)
			toast.success(`Generated trial balance ${result.runNo}.`)
		} catch (error) {
			setGenerateFormError(error instanceof Error ? error.message : "Failed to generate the trial balance.")
		}
	}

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

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{accountingModule.category}</Badge>
					<Badge variant="outline">{accountingModule.defaultRows.length} sample records</Badge>
					<Button
						type="button"
						size="sm"
						onClick={() => {
							setGeneratePeriodId(null)
							setGenerateMode("draft")
							setGenerateFormError(null)
							setIsGenerateOpen(true)
						}}
					>
						Generate Trial Balance
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					{metricValues.map((metric, index) => (
						<ModuleMetricCard
							key={metric.label}
							label={metric.label}
							value={formatMetricValue(metric.value, metric.format)}
							icon={
								<HugeiconsIcon
									icon={index === 0 ? File01Icon : index === 1 ? CheckmarkCircle02Icon : TimeQuarterPassIcon}
									className="size-5"
								/>
							}
						/>
					))}
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
						<div className="flex flex-wrap gap-2">
							{["All", ...accountingModule.statusTabs.map(tab => tab.value)].map(status => (
								<Button
									key={status}
									type="button"
									variant={statusFilter === status ? "default" : "outline"}
									size="sm"
									onClick={() => setStatusFilter(status)}
								>
									{status}
								</Button>
							))}
						</div>
						<div className="relative w-full md:max-w-sm">
							<HugeiconsIcon icon={Search01Icon} className="text-muted-foreground absolute top-2.5 left-3 size-4" />
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${accountingModule.shortTitle.toLowerCase()} records`}
								className="pl-9"
							/>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[880px] text-sm">
							<thead>
								<tr className="border-b bg-muted/60 text-left">
									{accountingModule.columns.map(column => (
										<th key={column.key} className="px-3 py-2 font-semibold">
											{column.label}
										</th>
									))}
									<th className="px-3 py-2 font-semibold">Status</th>
								</tr>
							</thead>
							<tbody>
								{visibleRows.map(row => (
									<tr key={row.id} className="border-b last:border-0">
										{accountingModule.columns.map(column => (
											<td key={column.key} className="px-3 py-3 align-top">
												<div className="font-medium">{formatCellValue(row[column.key], column.format)}</div>
												{column.subKey ? (
													<div className="text-muted-foreground text-xs">{formatCellValue(row[column.subKey])}</div>
												) : null}
											</td>
										))}
										<td className="px-3 py-3 align-top">
											<span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}>
												{row.status}
											</span>
										</td>
									</tr>
								))}
								{visibleRows.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={accountingModule.columns.length + 1}>
											No records match the current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
				</div>

				{accountingModule.linkedPages.length > 0 ? (
					<div className="rounded-lg border bg-white p-4">
						<h3 className="text-sm font-semibold">Linked Pages</h3>
						<div className="mt-3 grid gap-2 md:grid-cols-2">
							{accountingModule.linkedPages.map(link => (
								<Link
									key={link.href}
									href={link.href as Route}
									className="rounded-md border p-3 text-sm transition hover:bg-muted/60"
								>
									<div className="font-medium">{link.label}</div>
									{link.note ? <div className="text-muted-foreground mt-1 text-xs">{link.note}</div> : null}
								</Link>
							))}
						</div>
					</div>
				) : null}
			</div>
			<CreateRecordModal
				open={isGenerateOpen}
				onOpenChange={setIsGenerateOpen}
				title="Generate Trial Balance"
				description="Create a trial balance run from posted GL entries for the selected period."
				createLabel="Generate Run"
				form={
					<div className="space-y-4">
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">GL period</label>
							<Select
								value={generatePeriodId ? String(generatePeriodId) : ""}
								onValueChange={value => setGeneratePeriodId(value ? Number(value) : null)}
							>
								<SelectTrigger>
									<SelectValue>
										{(() => {
											const period = periods.find(p => p.id === generatePeriodId)
											return period ? `${period.label} (${period.fiscalYear})` : "Select a period"
										})()}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{periods.map(period => (
										<SelectItem key={period.id} value={String(period.id)}>
											{period.label} ({period.fiscalYear}) - {period.status}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Run mode</label>
							<Select
								value={generateMode}
								onValueChange={value => setGenerateMode(value as TrialBalanceGenerateInput["mode"])}
							>
								<SelectTrigger>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="draft">Draft</SelectItem>
									<SelectItem value="official">Official</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>
				}
				preview={
					<div className="space-y-3 text-sm">
						<div className="rounded-md border bg-white p-3">
							<div className="text-muted-foreground text-xs">Source</div>
							<div className="font-medium">Posted GL journal entries only</div>
						</div>
						<div className="rounded-md border bg-white p-3">
							<div className="text-muted-foreground text-xs">Selected period</div>
							<div className="font-medium">
								{(() => {
									const period = periods.find(p => p.id === generatePeriodId)
									return period ? `${period.label} (${period.fiscalYear})` : "No period selected"
								})()}
							</div>
							<div className="text-muted-foreground mt-1 text-xs">
								{generateMode === "official" ? "Requires a closed period" : "Draft runs can be generated for open periods"}
							</div>
						</div>
					</div>
				}
				onCreate={handleGenerateTrialBalance}
				error={generateFormError}
				isLoading={generateMutation.isPending}
				disabled={periods.length === 0}
			/>
		</PsmsModulePage>
	)
}
