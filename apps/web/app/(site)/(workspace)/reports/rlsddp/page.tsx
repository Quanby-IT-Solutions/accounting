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
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { newReportConfigs } from "@/features/gam/config/new-report-config"

const reportCode = "rlsddp"

type ReportInitialRow = {
	values: Record<string, string>
	status?: "Draft" | "Submitted" | "Approved" | "Closed" | "Returned" | "Cancelled"
	note?: string
}

type ReportConfig = {
	title: string
	description: string
	reportCode: string
	regulatoryBasis: string
	story: string
	acceptanceChecks: string[]
	fields: Array<{ id: string; label: string }>
	tableFields?: Array<{ id: string; label: string }>
	initialRows?: ReportInitialRow[]
}

const reportConfig = newReportConfigs[reportCode] as ReportConfig
const statusOptions = [
	"All",
	"Draft",
	"Submitted",
	"Approved",
	"Closed",
	"Returned",
	"Cancelled",
] as const

type StatusFilter = (typeof statusOptions)[number]

function getStatusChipClass(status: string) {
	const normalized = status.trim().toLowerCase()
	if (["approved", "closed"].includes(normalized)) return "bg-primary/10 text-primary"
	if (normalized === "submitted")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (["returned", "cancelled"].includes(normalized))
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function formatUpdatedAt(index: number) {
	const date = new Date(Date.UTC(2026, 5, 10 - index, 2, 30))
	return date.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

export default function RlsddpReportPage() {
	const { data: session, isPending } = authClient.useSession()
	const role = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("All")

	const rows = useMemo(
		() =>
			(reportConfig.initialRows ?? []).map((row, index) => ({
				id: `RLSDDP-2026-${String(index + 1).padStart(4, "0")}`,
				values: row.values,
				status: row.status ?? "Draft",
				note: row.note ?? "",
				updatedAt: formatUpdatedAt(index),
			})),
		[]
	)

	const visibleRows = useMemo(() => {
		const query = search.trim().toLowerCase()
		return rows.filter(row => {
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			const matchesSearch =
				query.length === 0 ||
				Object.values(row.values).join(" ").toLowerCase().includes(query) ||
				row.id.toLowerCase().includes(query)
			return matchesStatus && matchesSearch
		})
	}, [rows, search, statusFilter])

	const submittedCount = rows.filter(row => row.status === "Submitted").length
	const approvedCount = rows.filter(row => ["Approved", "Closed"].includes(row.status)).length

	if (isPending) {
		return (
			<PsmsModulePage title={reportConfig.title} description={reportConfig.description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(role, `/reports/${reportCode}`)) {
		return (
			<PsmsModulePage title={reportConfig.title} description={reportConfig.description}>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only super administrator accounts can open this report page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={reportConfig.title}
			description={reportConfig.description}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{reportConfig.reportCode}</Badge>
					<Badge variant="outline">{reportConfig.fields.length} form fields</Badge>
					{reportConfig.tableFields ? (
						<Badge variant="outline">{reportConfig.tableFields.length} table fields</Badge>
					) : null}
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Sample Records"
						value={rows.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={submittedCount}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved / Closed"
						value={approvedCount}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Acceptance Checks"
						value={reportConfig.acceptanceChecks.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
						<div className="flex flex-wrap gap-2">
							{statusOptions.map(status => (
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
								placeholder={`Search ${reportConfig.reportCode} records`}
								className="pl-9"
							/>
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="w-full min-w-[920px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Reference</th>
									{reportConfig.fields.slice(0, 4).map(field => (
										<th key={field.id} className="px-3 py-2 font-semibold">
											{field.label}
										</th>
									))}
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Updated</th>
								</tr>
							</thead>
							<tbody>
								{visibleRows.length === 0 ? (
									<tr>
										<td
											className="text-muted-foreground px-3 py-8 text-center"
											colSpan={reportConfig.fields.slice(0, 4).length + 3}
										>
											No records match the current filters.
										</td>
									</tr>
								) : (
									visibleRows.map(row => (
										<tr key={row.id} className="border-b last:border-0">
											<td className="px-3 py-3 align-top font-medium">{row.id}</td>
											{reportConfig.fields.slice(0, 4).map(field => (
												<td key={field.id} className="px-3 py-3 align-top">
													{row.values[field.id] || "-"}
												</td>
											))}
											<td className="px-3 py-3 align-top">
												<span
													className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}
												>
													{row.status}
												</span>
											</td>
											<td className="px-3 py-3 align-top">{row.updatedAt}</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="bg-background rounded-lg border p-4">
						<h3 className="text-sm font-semibold">User Story</h3>
						<p className="text-muted-foreground mt-2 text-sm">{reportConfig.story}</p>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<h3 className="text-sm font-semibold">Regulatory Basis</h3>
						<p className="text-muted-foreground mt-2 text-sm">{reportConfig.regulatoryBasis}</p>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
