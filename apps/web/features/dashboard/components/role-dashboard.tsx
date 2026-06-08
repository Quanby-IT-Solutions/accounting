"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import {
	Alert02Icon,
	Building,
	ChartLineData01Icon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
	UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis } from "recharts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig,
} from "@/core/components/ui/chart"
import { canAccessAnyCapability, extractAppRole, getAppRoleLabel } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import type { V1Inputs } from "@/services/orpc/contract-types"
import { ACCOUNTING_MODULES, getAccountingModulesByCategory } from "@/features/accounting-fmis/accounting-modules"
import { useDashboardRoleSnapshotQuery } from "@/features/dashboard/api/use-dashboard-snapshot"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { QUANBY_APP_ROLES, toLegacyAccessRole, type QuanbyAppRole } from "@repo/contracts"

import { EnduserDashboard } from "./enduser-dashboard"
import { SupplyDashboard } from "./supply-dashboard"

type DashboardRole = NonNullable<V1Inputs["dashboard"]["roleSnapshot"]["role"]>

const roleDescriptionMap: Record<DashboardRole, string> = {
	super_administrator: "Review Quanby system health, users, compliance controls, and cross-module activity.",
	business_owner: "Monitor sales, BIR reports, financial performance, and compliance readiness.",
	branch_manager: "Monitor branch sales, cashier readings, voids, refunds, and terminal activity.",
	cashier: "Create POS sales, record payments, apply discounts, and generate X Reading.",
	accountant: "Review journals, ledgers, trial balance, financial statements, and BIR reports.",
	auditor: "Review audit trail, BIR reports, readings, and sensitive transaction activity.",
	it_administrator: "Manage terminals, users, backups, restore tests, and technical controls.",
	department_user: "Track requests, issued items, and item lifecycle actions for your office.",
	supply_property_officer: "Monitor requisitions, issuance workload, returns, and stock risk.",
	procurement_bac_officer: "Track procurement workloads, supplier coordination, and approval backlogs.",
	inspection_officer: "Manage inspection queues, acceptance reviews, and disposal decisions.",
	accounting_officer: "Review depreciation, reconciliation, and period-close readiness.",
	budget_officer: "Track budget proposals, allocation readiness, and fund release movement.",
	treasury_collections_officer: "Monitor collections, treasury status, and release utilization.",
	internal_auditor: "Review audit visibility, BI outputs, and control exceptions.",
	system_admin: "Review operational health, approval bottlenecks, and cross-module activity volume.",
}

function isQuanbyDashboardRole(role: DashboardRole): role is QuanbyAppRole {
	return QUANBY_APP_ROLES.includes(role as QuanbyAppRole)
}

function extractName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const value = (user as { name?: unknown }).name
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

function roleIcon(role: DashboardRole) {
	if (role === "department_user") return <HugeiconsIcon icon={UserIcon} className="size-5" />
	if (role === "supply_property_officer" || role === "procurement_bac_officer") {
		return <HugeiconsIcon icon={Building} className="size-5" />
	}
	if (role === "inspection_officer") return <HugeiconsIcon icon={TaskDone01Icon} className="size-5" />
	if (
		role === "accounting_officer" ||
		role === "budget_officer" ||
		role === "treasury_collections_officer" ||
		role === "internal_auditor"
	) {
		return <HugeiconsIcon icon={ChartLineData01Icon} className="size-5" />
	}
	return <HugeiconsIcon icon={Alert02Icon} className="size-5" />
}

function metricIntentClass(intent?: "neutral" | "good" | "warn" | "danger") {
	if (intent === "good") return "text-emerald-700 dark:text-emerald-300"
	if (intent === "warn") return "text-amber-700 dark:text-amber-300"
	if (intent === "danger") return "text-rose-700 dark:text-rose-300"
	return ""
}

function toNumericValue(value: number | string) {
	if (typeof value === "number") return value
	const cleaned = String(value).replace(/[^\d.-]/g, "")
	const numeric = Number(cleaned)
	return Number.isFinite(numeric) ? numeric : 0
}

function initials(label: string) {
	return label
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map(part => part[0]?.toUpperCase() ?? "")
		.join("")
}

function QuanbyDashboard({
	activeRole,
	roleLabel,
	roleDescription,
}: {
	activeRole: QuanbyAppRole
	roleLabel: string
	roleDescription: string
}) {
	const router = useRouter()
	const visibleModules = ACCOUNTING_MODULES.filter(module =>
		canAccessAnyCapability(activeRole, [module.accessCapability])
	)
	const groupedModules = Array.from(getAccountingModulesByCategory())
		.map(([category, modules]) => ({
			category,
			modules: modules.filter(module => visibleModules.includes(module)),
		}))
		.filter(group => group.modules.length > 0)
	const setupModules = visibleModules.filter(module => module.category === "Setup").length
	const salesModules = visibleModules.filter(module => module.category === "Sales").length
	const complianceModules = visibleModules.filter(
		module => module.category === "Reports" || module.category === "Audit and Compliance"
	).length

	return (
		<PsmsModulePage title={roleLabel} description={roleDescription}>
			<div className="space-y-5">
				<div className="grid gap-3 md:grid-cols-3">
					<div className="rounded-lg border bg-card p-4">
						<div className="text-muted-foreground text-sm">Available Pages</div>
						<div className="mt-2 text-3xl font-semibold">{visibleModules.length}</div>
						<div className="text-muted-foreground mt-1 text-xs">
							{activeRole === "super_administrator" ? "Full Quanby module access" : getAppRoleLabel(activeRole)}
						</div>
					</div>
					<div className="rounded-lg border bg-card p-4">
						<div className="text-muted-foreground text-sm">Setup Coverage</div>
						<div className="mt-2 text-3xl font-semibold">{setupModules}</div>
						<div className="text-muted-foreground mt-1 text-xs">Company, branches, terminals, users, tax, products, customers</div>
					</div>
					<div className="rounded-lg border bg-card p-4">
						<div className="text-muted-foreground text-sm">Sales and Compliance</div>
						<div className="mt-2 text-3xl font-semibold">{salesModules + complianceModules}</div>
						<div className="text-muted-foreground mt-1 text-xs">POS sales, readings, BIR reports, audit, backup and recovery</div>
					</div>
				</div>

				<div className="rounded-lg border bg-card">
					<div className="border-b p-4">
						<div className="font-semibold">Quanby Workspace</div>
						<div className="text-muted-foreground text-sm">
							Open the required BIR POS and accounting pages from the list below.
						</div>
					</div>
					<div className="divide-y">
						{groupedModules.map(group => (
							<div key={group.category} className="p-4">
								<div className="mb-3 flex items-center justify-between gap-3">
									<div className="text-sm font-semibold">{group.category}</div>
									<Badge variant="secondary">{group.modules.length} pages</Badge>
								</div>
								<div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
									{group.modules.map(module => (
										<button
											key={module.slug}
											type="button"
											onClick={() => router.push(`/accounting/${module.slug}`)}
											className="hover:bg-accent focus-visible:ring-ring rounded-md border p-3 text-left transition focus-visible:ring-2 focus-visible:outline-none"
										>
											<div className="flex items-center justify-between gap-2">
												<div className="font-medium">{module.shortTitle}</div>
												<Badge variant="outline">{module.prefix}</Badge>
											</div>
											<div className="text-muted-foreground mt-1 line-clamp-2 text-xs">
												{module.description}
											</div>
										</button>
									))}
								</div>
							</div>
						))}
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}

export function RoleDashboard({ forcedRole }: { forcedRole?: DashboardRole }) {
	const router = useRouter()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const sessionRole = extractAppRole(session?.user)
	const sessionName = extractName(session?.user)
	const activeRole = forcedRole ?? sessionRole ?? "department_user"
	const isQuanbyRole = isQuanbyDashboardRole(activeRole)
	const legacyRoleBucket = toLegacyAccessRole(activeRole) ?? "enduser"
	const snapshotRole = isQuanbyRole ? "system_admin" : activeRole
	const snapshotQuery = useDashboardRoleSnapshotQuery(snapshotRole, !isSessionLoading && !isQuanbyRole)

	const roleLabel = `Welcome back ${sessionName ?? "User"}!`
	const roleDescription = `Welcome to Quanby POS + Accounting. ${roleDescriptionMap[activeRole]}`
	const generatedLabel = useMemo(() => {
		const value = snapshotQuery.data?.generatedAt
		if (!value) return null
		try {
			return new Date(value).toLocaleString("en-PH", {
				year: "numeric",
				month: "short",
				day: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
			})
		} catch {
			return value
		}
	}, [snapshotQuery.data?.generatedAt])

	const snapshot = snapshotQuery.data
	const kpis = snapshot?.kpis ?? []
	const queues = snapshot?.queues ?? []
	const kpiNumericValues = kpis.map(kpi => toNumericValue(kpi.value))
	const highestKpiValue = Math.max(1, ...kpiNumericValues)
	const queueRanking = [...queues].sort((a, b) => b.count - a.count)
	const openQueueTotal = queues.reduce((sum, queue) => sum + Math.max(0, queue.count), 0)
	const completionPercent = Math.max(5, Math.min(95, 100 - Math.min(85, openQueueTotal * 3)))
	const reminderItems = queueRanking.slice(0, 4)
	const activityItems = kpis.slice(0, 4).map(kpi => ({
		...kpi,
		percent: Math.min(100, Math.round((toNumericValue(kpi.value) / highestKpiValue) * 100)),
	}))
	const heroKpis = kpis.slice(0, 3)
	const queueByHref = Object.fromEntries(queues.map(queue => [queue.href, queue]))
	const mostPurchasedItems = snapshot?.rankings?.mostPurchasedItems ?? []
	const mostAvailableItems = snapshot?.rankings?.mostAvailableItems ?? []
	const depreciationMonthly = snapshot?.depreciationMonthly ?? []
	const roleSections = snapshot?.roleSections ?? []
	const chartConfig = {
		value: {
			label: "Value",
			color: "hsl(161 84% 39%)",
		},
		count: {
			label: "Count",
			color: "hsl(198 93% 60%)",
		},
	} satisfies ChartConfig
	const trendChartData =
		(legacyRoleBucket === "accounting" || activeRole === "system_admin") && depreciationMonthly.length > 0
			? depreciationMonthly.slice(-12).map(point => ({
					label: point.month,
					value: Number(point.value) || 0,
					count: Number(point.itemCount) || 0,
				}))
			: legacyRoleBucket === "supply" && mostPurchasedItems.length > 0
				? mostPurchasedItems.slice(0, 10).map(point => ({
						label: point.subtitle ?? point.label.slice(0, 12),
						value: Number(point.value) || 0,
						count: Number(point.value) || 0,
					}))
				: legacyRoleBucket === "enduser" && mostAvailableItems.length > 0
					? mostAvailableItems.slice(0, 10).map(point => ({
							label: point.subtitle ?? point.label.slice(0, 12),
							value: Number(point.value) || 0,
							count: Number(point.value) || 0,
						}))
					: queueRanking.length > 0
						? queueRanking.slice(0, 10).map(point => ({
								label: point.title.slice(0, 14),
								value: Number(point.count) || 0,
								count: Number(point.count) || 0,
							}))
						: kpis.slice(0, 10).map(point => ({
								label: point.label.slice(0, 14),
								value: Number(toNumericValue(point.value)) || 0,
								count: Number(toNumericValue(point.value)) || 0,
							}))

	if (isSessionLoading || snapshotQuery.isLoading) {
		return (
			<PsmsModulePage title={roleLabel} description={roleDescription}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (isQuanbyRole) {
		return (
			<QuanbyDashboard
				activeRole={activeRole}
				roleLabel={roleLabel}
				roleDescription={roleDescription}
			/>
		)
	}

	if (snapshotQuery.error) {
		return (
			<PsmsModulePage title={roleLabel} description={roleDescription}>
				<div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
					Failed to load dashboard snapshot: {snapshotQuery.error.message}
				</div>
			</PsmsModulePage>
		)
	}

	// Delegate to specialized Supply Dashboard
	if (legacyRoleBucket === "supply") {
		return <SupplyDashboard sessionName={sessionName} />
	}

	// Delegate to specialized End User Dashboard
	if (legacyRoleBucket === "enduser") {
		return <EnduserDashboard />
	}

	return (
		<PsmsModulePage title={roleLabel} description={roleDescription}>
			<div className="space-y-4">
				<div
					data-page-enter-item=""
					data-page-enter-role="card"
					className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-gradient-to-r from-white via-emerald-50/30 to-cyan-50/40 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
				>
					<div className="text-muted-foreground flex items-center gap-2 text-sm">
						{roleIcon(activeRole)}
						<span className="font-medium text-slate-700">Role: {getAppRoleLabel(activeRole)}</span>
						<Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-700">
							Realtime
						</Badge>
					</div>
					{generatedLabel && (
						<Badge variant="outline" className="text-xs">
							Updated {generatedLabel}
						</Badge>
					)}
				</div>

				<div className="grid gap-4 xl:grid-cols-12">
					<div className="xl:col-span-8">
						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-4 flex items-center justify-between gap-3">
								<div>
									<p className="text-base font-semibold text-slate-800">Operational Progress</p>
									<p className="text-muted-foreground text-xs">
										7-point trend from current KPI and queue signals.
									</p>
								</div>
								<Badge className="bg-slate-100 text-slate-700">
									<HugeiconsIcon icon={TimeQuarterPassIcon} className="mr-1 size-3.5" />
									Live
								</Badge>
							</div>

							<div className="rounded-xl border bg-gradient-to-b from-slate-50 to-white p-3">
								<ChartContainer config={chartConfig} className="h-44 w-full">
									<AreaChart data={trendChartData}>
										<CartesianGrid vertical={false} />
										<XAxis
											dataKey="label"
											tickLine={false}
											axisLine={false}
											tickMargin={8}
											minTickGap={20}
										/>
										<ChartTooltip cursor={false} content={<ChartTooltipContent />} />
										<Area
											dataKey="value"
											type="natural"
											fill="var(--color-value)"
											fillOpacity={0.25}
											stroke="var(--color-value)"
											strokeWidth={2.5}
										/>
									</AreaChart>
								</ChartContainer>
							</div>

							<div className="mt-4 grid gap-2 md:grid-cols-3">
								{heroKpis.map(kpi => (
									<div
										key={kpi.key}
										className="rounded-xl border bg-white p-3 transition-all duration-200 hover:border-emerald-200 hover:shadow-sm"
									>
										<p className="text-muted-foreground text-[11px] tracking-wide uppercase">
											{kpi.label}
										</p>
										<p className={`mt-1 text-lg font-semibold ${metricIntentClass(kpi.intent)}`}>
											{String(kpi.value)}
										</p>
									</div>
								))}
							</div>
						</div>
					</div>

					<div className="space-y-4 xl:col-span-4">
						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-3 flex items-center justify-between">
								<p className="text-sm font-semibold text-slate-800">Weekly Activity</p>
								<Badge variant="outline" className="text-xs">
									Auto
								</Badge>
							</div>
							<div className="space-y-3">
								{activityItems.length === 0 ? (
									<p className="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
										No KPI activity yet.
									</p>
								) : (
									activityItems.map(item => (
										<div key={item.key}>
											<div className="mb-1 flex items-center justify-between text-xs">
												<span className="text-slate-700">{item.label}</span>
												<span className={`font-semibold ${metricIntentClass(item.intent)}`}>
													{String(item.value)}
												</span>
											</div>
											<div className="h-2 rounded-full bg-slate-100">
												<div
													className="h-2 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-500"
													style={{ width: `${Math.max(6, item.percent)}%` }}
												/>
											</div>
										</div>
									))
								)}
							</div>
						</div>

						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-2 flex items-center justify-between">
								<p className="text-sm font-semibold text-slate-800">Queue Scoreboard</p>
								<Badge>{queues.length}</Badge>
							</div>
							<div className="space-y-2">
								{queueRanking.slice(0, 4).map((queue, index) => (
									<div
										key={queue.key}
										className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-cyan-200 hover:bg-cyan-50/40"
									>
										<div className="flex min-w-0 items-center gap-2">
											<Avatar size="sm">
												<AvatarFallback>{initials(queue.title)}</AvatarFallback>
											</Avatar>
											<div className="min-w-0">
												<p className="truncate text-xs font-semibold text-slate-800">
													{queue.title}
												</p>
												<p className="text-muted-foreground text-[11px]">Rank #{index + 1}</p>
											</div>
										</div>
										<Badge variant={queue.count > 0 ? "default" : "outline"}>{queue.count}</Badge>
									</div>
								))}
								{queueRanking.length === 0 && (
									<p className="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
										No active queues.
									</p>
								)}
							</div>
						</div>
					</div>
				</div>

				<div className="grid gap-4 xl:grid-cols-12">
					<div className="xl:col-span-3">
						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<p className="mb-3 text-sm font-semibold text-slate-800">Completion Pulse</p>
							<div className="flex items-center justify-center py-2">
								<div
									className="grid size-36 place-items-center rounded-full"
									style={{
										background: `conic-gradient(#10b981 ${completionPercent}%, #e2e8f0 ${completionPercent}% 100%)`,
									}}
								>
									<div className="grid size-28 place-items-center rounded-full bg-white">
										<p className="text-2xl font-bold text-slate-800">{completionPercent}%</p>
										<p className="text-muted-foreground text-[11px]">completion</p>
									</div>
								</div>
							</div>
							<p className="text-muted-foreground mt-3 text-xs">
								Computed from current open queue load and workflow pressure.
							</p>
						</div>
					</div>

					<div className="xl:col-span-5">
						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-3 flex items-center justify-between">
								<p className="text-sm font-semibold text-slate-800">Priority Reminders</p>
								<p className="text-muted-foreground text-xs">{queues.length} queue(s)</p>
							</div>
							<div className="space-y-2">
								{reminderItems.length === 0 ? (
									<p className="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
										No reminders. You&apos;re all caught up.
									</p>
								) : (
									reminderItems.map(queue => (
										<div
											key={queue.key}
											className="rounded-xl border bg-slate-50 p-3 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/30"
										>
											<div className="mb-1 flex items-center justify-between">
												<p className="text-sm font-semibold text-slate-800">{queue.title}</p>
												<Badge variant={queue.count > 0 ? "default" : "outline"}>
													{queue.count}
												</Badge>
											</div>
											<p className="text-muted-foreground text-xs">
												{queue.description ?? "Open this queue for details."}
											</p>
										</div>
									))
								)}
							</div>
						</div>
					</div>

					<div className="xl:col-span-4">
						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-3 flex items-center justify-between">
								<p className="text-sm font-semibold text-slate-800">Action Board</p>
								<Badge variant="outline">Quick Open</Badge>
							</div>
							<div className="space-y-2">
								{queueRanking.length === 0 ? (
									<p className="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
										No queue actions available.
									</p>
								) : (
									queueRanking.map(queue => (
										<div
											key={queue.key}
											className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-cyan-200 hover:bg-cyan-50/30"
										>
											<div className="min-w-0">
												<p className="truncate text-xs font-semibold text-slate-800">
													{queue.title}
												</p>
												<p className="text-muted-foreground text-[11px]">
													{queue.description ?? "Open queue details."}
												</p>
											</div>
											<div className="ml-2 flex items-center gap-2">
												<Badge variant={queue.count > 0 ? "default" : "outline"}>
													{queue.count}
												</Badge>
												<Button
													size="sm"
													variant="outline"
													onClick={() => {
														const href = queueByHref[queue.href]?.href ?? "/dashboard"
														router.push(href as never)
													}}
												>
													Open
												</Button>
											</div>
										</div>
									))
								)}
							</div>
						</div>
					</div>
				</div>

				{queues.length > 0 && (
					<div
						data-page-enter-item=""
						data-page-enter-role="card"
						className="rounded-2xl border bg-white p-4 shadow-sm"
					>
						<div className="mb-3 flex items-center justify-between">
							<h3 className="text-sm font-semibold">Queue Navigator</h3>
							<p className="text-muted-foreground text-xs">{queues.length} active queue(s)</p>
						</div>
						<div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
							{queues.map(queue => (
								<div
									key={queue.key}
									className="flex items-center justify-between rounded-lg border p-3 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/20"
								>
									<div className="min-w-0">
										<p className="truncate text-sm font-semibold text-slate-800">{queue.title}</p>
										<p className="text-muted-foreground truncate text-xs">
											{queue.description ?? "Open queue details."}
										</p>
									</div>
									<div className="flex items-center gap-2">
										<Badge>{queue.count}</Badge>
										<Button
											size="sm"
											variant="outline"
											onClick={() => router.push(queue.href as never)}
										>
											Open
										</Button>
									</div>
								</div>
							))}
						</div>
					</div>
				)}

				{/* Note: Supply role is handled by dedicated SupplyDashboard component above */}
				{(activeRole === "system_admin" || legacyRoleBucket === "accounting") && (
					<div className="grid gap-4 xl:grid-cols-2">
						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-3 flex items-center justify-between">
								<h3 className="text-sm font-semibold">Most Purchased Items (Last 90 Days)</h3>
								<Badge>{mostPurchasedItems.length}</Badge>
							</div>
							<div className="space-y-2">
								{mostPurchasedItems.length === 0 ? (
									<p className="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
										No purchase activity in the selected window.
									</p>
								) : (
									mostPurchasedItems.map((item, index) => (
										<div
											key={item.key}
											className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/20"
										>
											<div className="min-w-0">
												<p className="truncate text-sm font-semibold text-slate-800">
													#{index + 1} {item.label}
												</p>
												{item.subtitle && (
													<p className="text-muted-foreground text-xs">{item.subtitle}</p>
												)}
											</div>
											<Badge>{item.value}</Badge>
										</div>
									))
								)}
							</div>
						</div>

						<div
							data-page-enter-item=""
							data-page-enter-role="card"
							className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-3 flex items-center justify-between">
								<h3 className="text-sm font-semibold">Most Available Items</h3>
								<Badge>{mostAvailableItems.length}</Badge>
							</div>
							<div className="space-y-2">
								{mostAvailableItems.length === 0 ? (
									<p className="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
										No available inventory items.
									</p>
								) : (
									mostAvailableItems.map((item, index) => (
										<div
											key={item.key}
											className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-cyan-200 hover:bg-cyan-50/20"
										>
											<div className="min-w-0">
												<p className="truncate text-sm font-semibold text-slate-800">
													#{index + 1} {item.label}
												</p>
												{item.subtitle && (
													<p className="text-muted-foreground text-xs">{item.subtitle}</p>
												)}
											</div>
											<Badge>{item.value}</Badge>
										</div>
									))
								)}
							</div>
						</div>
					</div>
				)}

				{(legacyRoleBucket === "accounting" || activeRole === "system_admin") && (
					<div
						data-page-enter-item=""
						data-page-enter-role="card"
						className="rounded-2xl border bg-white p-4 shadow-sm"
					>
						<div className="mb-3 flex items-center justify-between">
							<h3 className="text-sm font-semibold">Monthly Depreciation</h3>
							<Badge>{depreciationMonthly.length} months</Badge>
						</div>
						<div className="mb-4 rounded-xl border bg-slate-50/70 p-2">
							<ChartContainer config={chartConfig} className="h-52 w-full">
								<BarChart
									data={depreciationMonthly.slice(-12).map(point => ({
										label: point.month,
										value: point.value,
										count: point.itemCount,
									}))}
								>
									<CartesianGrid vertical={false} />
									<XAxis
										dataKey="label"
										tickLine={false}
										axisLine={false}
										tickMargin={8}
										minTickGap={18}
									/>
									<ChartTooltip cursor={false} content={<ChartTooltipContent />} />
									<Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} />
								</BarChart>
							</ChartContainer>
						</div>
						<div className="overflow-x-auto">
							<table className="min-w-full text-xs">
								<thead>
									<tr className="border-b text-left text-slate-500">
										<th className="px-2 py-2">Month</th>
										<th className="px-2 py-2 text-right">Item Count</th>
										<th className="px-2 py-2 text-right">Depreciation Value</th>
									</tr>
								</thead>
								<tbody>
									{depreciationMonthly.length === 0 ? (
										<tr>
											<td colSpan={3} className="text-muted-foreground px-2 py-4 text-center">
												No depreciation history available.
											</td>
										</tr>
									) : (
										depreciationMonthly.map(point => (
											<tr key={point.month} className="border-b">
												<td className="px-2 py-2 font-medium">{point.month}</td>
												<td className="px-2 py-2 text-right">{point.itemCount}</td>
												<td className="px-2 py-2 text-right">
													{point.value.toLocaleString("en-PH", {
														minimumFractionDigits: 2,
														maximumFractionDigits: 2,
													})}
												</td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</div>
					</div>
				)}

				{activeRole === "system_admin" && roleSections.length > 0 && (
					<div
						data-page-enter-item=""
						data-page-enter-role="card"
						className="rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
					>
						<div className="mb-3 flex items-center justify-between">
							<h3 className="text-sm font-semibold">Role Sections (All)</h3>
							<Badge>{roleSections.length} roles</Badge>
						</div>
						<div className="grid gap-3 xl:grid-cols-2">
							{roleSections.map(section => (
								<div
									key={section.role}
									className="rounded-lg border p-3 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/10"
								>
									<div className="mb-2 flex items-center justify-between">
										<p className="text-sm font-semibold text-slate-800">{section.title}</p>
										<Badge variant="outline">{section.role}</Badge>
									</div>
									<div className="mb-2 grid gap-1 sm:grid-cols-2">
										{section.kpis.slice(0, 4).map(kpi => (
											<div key={kpi.key} className="rounded-md border px-2 py-1">
												<p className="text-muted-foreground truncate text-[11px]">{kpi.label}</p>
												<p className={`text-sm font-semibold ${metricIntentClass(kpi.intent)}`}>
													{String(kpi.value)}
												</p>
											</div>
										))}
									</div>
									<div className="space-y-1">
										{section.queues.slice(0, 3).map(queue => (
											<div
												key={queue.key}
												className="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs"
											>
												<span className="truncate pr-2">{queue.title}</span>
												<Badge variant="outline">{queue.count}</Badge>
											</div>
										))}
									</div>
								</div>
							))}
						</div>
					</div>
				)}
			</div>
		</PsmsModulePage>
	)
}
