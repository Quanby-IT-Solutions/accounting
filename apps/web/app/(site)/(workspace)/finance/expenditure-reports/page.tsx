"use client"

import { useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	Search01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useFinanceModuleRecordsQuery } from "@/features/finance-core/api/use-finance-module"
import { FINANCE_MODULES, FINANCE_STATUSES } from "@/features/finance-core/finance-config"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

const moduleSlug = "expenditure-reports"
const financeModule = FINANCE_MODULES.find(module => module.slug === moduleSlug)

type StatusFilter = (typeof FINANCE_STATUSES)[number]

function formatCurrency(value: number | string | null | undefined) {
	const amount = Number(value ?? 0) || 0
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount)
}

function formatDateTime(value: string | null | undefined) {
	if (!value) return "-"
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function getStatusChipClass(status: string) {
	const normalized = status.trim().toLowerCase()
	if (["approved", "released", "audited"].includes(normalized)) return "bg-primary/10 text-primary"
	if (["for review"].includes(normalized))
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (["draft"].includes(normalized))
		return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
	return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
}

export default function ExpenditureReportsPage() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("All")

	const canOpenModule = financeModule
		? canAccessAnyCapability(currentRole, [
				`module.finance_core.${financeModule.slug}`,
				"workspace.finance_core",
			])
		: false
	const recordsQuery = useFinanceModuleRecordsQuery(
		financeModule?.contractKey ?? "budgetProposals",
		statusFilter === "All" ? {} : { status: statusFilter },
		Boolean(financeModule) && canOpenModule && !isSessionLoading
	)
	const records = recordsQuery.data ?? []

	const filteredRecords = useMemo(() => {
		const query = search.trim().toLowerCase()
		return records.filter(record => {
			if (!query) return true
			return [
				record.referenceNo,
				record.title,
				record.department,
				record.status,
				record.sourceDocumentNo,
				record.sourceDocumentType,
			]
				.filter(Boolean)
				.join(" ")
				.toLowerCase()
				.includes(query)
		})
	}, [records, search])

	const totalAmount = useMemo(
		() => records.reduce((sum, record) => sum + Number(record.totalAmount ?? 0), 0),
		[records]
	)
	const reviewCount = records.filter(record => record.status === "For Review").length
	const approvedCount = records.filter(record =>
		["Approved", "Released", "Audited"].includes(record.status)
	).length

	const breadcrumbs = financeModule
		? [
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Financial Management", href: "/finance" },
				{ label: financeModule.title },
			]
		: []

	if (!financeModule) return null

	if (isSessionLoading) {
		return (
			<PsmsModulePage
				title={financeModule.title}
				description={financeModule.description}
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canOpenModule) {
		return (
			<PsmsModulePage
				title={financeModule.title}
				description={financeModule.description}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this finance page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={financeModule.title}
			description={financeModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{financeModule.prefix}</Badge>
					<Badge variant="outline">{financeModule.sourceDocumentTypes.join(" / ")}</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Records"
						value={records.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="For Review"
						value={reviewCount}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved+"
						value={approvedCount}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Total Amount"
						value={formatCurrency(totalAmount)}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
						<div className="flex flex-wrap gap-2">
							{FINANCE_STATUSES.map(status => (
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
							<HugeiconsIcon
								icon={Search01Icon}
								className="text-muted-foreground absolute top-2.5 left-3 size-4"
							/>
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${financeModule.title.toLowerCase()}`}
								className="pl-9"
							/>
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="w-full min-w-[980px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Reference</th>
									<th className="px-3 py-2 font-semibold">Title</th>
									<th className="px-3 py-2 font-semibold">Department</th>
									<th className="px-3 py-2 font-semibold">Source</th>
									<th className="px-3 py-2 font-semibold">Amount</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Updated</th>
								</tr>
							</thead>
							<tbody>
								{recordsQuery.isLoading ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={7}>
											Loading records...
										</td>
									</tr>
								) : filteredRecords.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={7}>
											No records match the current filters.
										</td>
									</tr>
								) : (
									filteredRecords.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-3 py-3 align-top font-medium">{record.referenceNo}</td>
											<td className="px-3 py-3 align-top">{record.title}</td>
											<td className="px-3 py-3 align-top">{record.department}</td>
											<td className="px-3 py-3 align-top">
												<div>{record.sourceDocumentType ?? "-"}</div>
												<div className="text-muted-foreground text-xs">
													{record.sourceDocumentNo ?? "No source reference"}
												</div>
											</td>
											<td className="px-3 py-3 align-top">{formatCurrency(record.totalAmount)}</td>
											<td className="px-3 py-3 align-top">
												<span
													className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(record.status)}`}
												>
													{record.status}
												</span>
											</td>
											<td className="px-3 py-3 align-top">{formatDateTime(record.updatedAt)}</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>
		</PsmsModulePage>
	)
}
