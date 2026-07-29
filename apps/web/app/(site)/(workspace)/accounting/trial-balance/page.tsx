"use client"

import { useEffect, useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
	type AccountingColumnFormat,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"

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
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const visibleRows = useMemo(() => {
		if (!accountingModule) return []
		const query = search.trim().toLowerCase()
		return accountingModule.defaultRows.filter(row => {
			const matchesSearch =
				query.length === 0 || Object.values(row).join(" ").toLowerCase().includes(query)
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			return matchesSearch && matchesStatus
		})
	}, [search, statusFilter])
	const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize))
	const pageRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return visibleRows.slice(start, start + pageSize)
	}, [page, pageSize, visibleRows])

	useEffect(() => {
		setPage(1)
	}, [search, statusFilter])

	useEffect(() => {
		setPage(current => Math.min(current, totalPages))
	}, [totalPages])

	const metricValues = useMemo(() => {
		if (!accountingModule) return []
		return accountingModule.metrics.slice(0, 4).map(metric => {
			if (metric.kind === "sum" && metric.field) {
				const field = metric.field
				const value = accountingModule.defaultRows.reduce(
					(total, row) => total + parseNumeric(row[field]),
					0
				)
				return { ...metric, value }
			}

			if (metric.kind === "status" && metric.statuses) {
				const allowed = new Set(metric.statuses.map(status => status.toLowerCase()))
				const value = accountingModule.defaultRows.filter(row =>
					allowed.has(row.status.toLowerCase())
				).length
				return { ...metric, value }
			}

			return { ...metric, value: accountingModule.defaultRows.length }
		})
	}, [])

	const breadcrumbs = accountingModule
		? [
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{
					label: accountingModule.category,
					href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
				},
				{ label: accountingModule.shortTitle },
			]
		: []

	if (!accountingModule) {
		return null
	}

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

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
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
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{accountingModule.category}</Badge>
					<Badge variant="outline">{accountingModule.defaultRows.length} sample records</Badge>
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
									icon={
										index === 0
											? File01Icon
											: index === 1
												? CheckmarkCircle02Icon
												: TimeQuarterPassIcon
									}
									className="size-5"
								/>
							}
						/>
					))}
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
						<div className="flex flex-wrap gap-2" aria-label="Trial balance status filters">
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
						<div className="w-full space-y-2 md:max-w-sm">
							<label
								htmlFor="trial-balance-search"
								className="text-muted-foreground text-xs font-medium"
							>
								Search records
							</label>
							<div className="relative">
								<HugeiconsIcon
									icon={Search01Icon}
									className="text-muted-foreground absolute top-2.5 left-3 size-4"
								/>
								<Input
									id="trial-balance-search"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder={`Search ${accountingModule.shortTitle.toLowerCase()} records`}
									className="pl-9"
								/>
							</div>
						</div>
					</div>

					<div className="mt-5 overflow-x-auto rounded-lg border">
						<table className="w-full min-w-[880px] text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									{accountingModule.columns.map(column => (
										<th key={column.key} className="px-3 py-2 font-semibold">
											{column.label}
										</th>
									))}
									<th className="px-3 py-2 font-semibold">Status</th>
								</tr>
							</thead>
							<tbody>
								{pageRows.map(row => (
									<tr key={row.id} className="border-b last:border-0">
										{accountingModule.columns.map(column => (
											<td key={column.key} className="px-3 py-3 align-top">
												<div className="font-medium">
													{formatCellValue(row[column.key], column.format)}
												</div>
												{column.subKey ? (
													<div className="text-muted-foreground text-xs">
														{formatCellValue(row[column.subKey])}
													</div>
												) : null}
											</td>
										))}
										<td className="px-3 py-3 align-top">
											<span
												className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}
											>
												{row.status}
											</span>
										</td>
									</tr>
								))}
								{visibleRows.length === 0 ? (
									<tr>
										<td
											className="text-muted-foreground px-3 py-8 text-center"
											colSpan={accountingModule.columns.length + 1}
										>
											No records match the current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
					<ModulePagination
						page={Math.min(page, totalPages)}
						totalPages={totalPages}
						totalItems={visibleRows.length}
						onPageChange={setPage}
						pageSize={pageSize}
						onPageSizeChange={size => {
							setPageSize(size)
							setPage(1)
						}}
					/>
				</div>

				{accountingModule.linkedPages.length > 0 ? (
					<div className="bg-background rounded-lg border p-4">
						<h3 className="text-sm font-semibold">Linked Pages</h3>
						<div className="mt-3 grid gap-2 md:grid-cols-2">
							{accountingModule.linkedPages.map(link => (
								<Link
									key={link.href}
									href={link.href as Route}
									className="hover:bg-muted/60 rounded-md border p-3 text-sm transition"
								>
									<div className="font-medium">{link.label}</div>
									{link.note ? (
										<div className="text-muted-foreground mt-1 text-xs">{link.note}</div>
									) : null}
								</Link>
							))}
						</div>
					</div>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
