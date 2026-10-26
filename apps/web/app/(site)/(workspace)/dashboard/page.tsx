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

import { toLegacyAccessRole, type AppRole, type QuanbyAppRole } from "@repo/contracts"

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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { canAccessAnyCapability, extractAppRole, getAppRoleLabel } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { useCompanyDashboard } from "@/features/dashboard/api/use-company-dashboard"
import { useDashboardRoleSnapshotQuery } from "@/features/dashboard/api/use-dashboard-snapshot"
import { EnduserDashboard } from "@/features/dashboard/components/enduser-dashboard"
import { SupplyDashboard } from "@/features/dashboard/components/supply-dashboard"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

type DashboardRole = AppRole

const roleDescriptionMap: Record<DashboardRole, string> = {
	super_administrator: "Review your company’s sales, collections, customers, and setup progress.",
	accountant: "Manage your company’s accounting, invoices, collections, and reports.",
	department_user: "Track requests, issued items, and item lifecycle actions for your office.",
	supply_property_officer: "Monitor requisitions, issuance workload, returns, and stock risk.",
	procurement_bac_officer:
		"Track procurement workloads, supplier coordination, and approval backlogs.",
	inspection_officer: "Manage inspection queues, acceptance reviews, and disposal decisions.",
	accounting_officer: "Review depreciation, reconciliation, and period-close readiness.",
	budget_officer: "Track budget proposals, allocation readiness, and fund release movement.",
	treasury_collections_officer: "Monitor collections, treasury status, and release utilization.",
	internal_auditor: "Review audit visibility, BI outputs, and control exceptions.",
	system_admin:
		"Review operational health, approval bottlenecks, and cross-module activity volume.",
}

function isQuanbyDashboardRole(role: DashboardRole): role is QuanbyAppRole {
	return role === "super_administrator" || role === "accountant"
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
	if (role === "inspection_officer")
		return <HugeiconsIcon icon={TaskDone01Icon} className="size-5" />
	if (
		role === "accountant" ||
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
	const visibleModules = ACCOUNTING_MODULES.filter(module =>
		canAccessAnyCapability(activeRole, [module.accessCapability])
	)
	const salesModules = visibleModules.filter(module => module.category === "Sales").length
	const booksModules = visibleModules.filter(
		module => module.category === "Books of Accounts"
	).length
	const optionalModules = visibleModules.filter(module => module.category === "Optional").length
	const today = new Date()
	const todayLabel = new Intl.DateTimeFormat("en-PH", {
		weekday: "long",
		month: "long",
		day: "2-digit",
		year: "numeric",
	}).format(today)
	const periodLabel = new Intl.DateTimeFormat("en-PH", {
		month: "long",
		year: "numeric",
	}).format(today)
	const calendarMonthLabel = new Intl.DateTimeFormat("en-PH", {
		month: "long",
	}).format(today)
	const currentYear = today.getFullYear()
	const currentMonth = today.getMonth()
	const todayDate = today.getDate()
	const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay()
	const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate()
	const calendarCells = Array.from({ length: 42 }, (_, index) => {
		const day = index - firstDayOfMonth + 1
		return day > 0 && day <= daysInMonth ? day : null
	})
	const dashboardChartConfig = {
		sales: {
			label: "Sales",
			color: "#ff4040",
		},
		collections: {
			label: "Collections",
			color: "#204888",
		},
	} satisfies ChartConfig
	const dashboardQuery = useCompanyDashboard()
	if (dashboardQuery.isPending)
		return (
			<PsmsModulePage title={roleLabel} description={roleDescription}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	if (dashboardQuery.isError || !dashboardQuery.data)
		return (
			<PsmsModulePage title={roleLabel} description={roleDescription}>
				<div role="alert" className="rounded-lg border p-6">
					<p>Unable to load your company dashboard.</p>
					<Button className="mt-3" onClick={() => dashboardQuery.refetch()}>
						Retry
					</Button>
				</div>
			</PsmsModulePage>
		)
	const data = dashboardQuery.data
	const money = (value: number) =>
		`PHP ${Number(value).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
	const dashboardChartData = data.chart
	const analyticsCards = [
		{
			label: "Total Sales",
			value: money(data.totalSales),
			helper: "All-time posted invoice totals; excludes drafts, voids and refunds",
			icon: ChartLineData01Icon,
		},
		{
			label: "Outstanding Balance",
			value: money(data.outstandingBalance),
			helper: "Unpaid balances on posted company invoices",
			icon: TimeQuarterPassIcon,
		},
		{
			label: "Setup Coverage",
			value: `${data.setupCompleted}/5`,
			helper: "Completed required company setup steps",
			icon: TaskDone01Icon,
		},
		{
			label: "Available Modules",
			value: String(visibleModules.length),
			helper: `${salesModules} sales, ${booksModules} books, ${optionalModules} optional`,
			icon: Building,
		},
	]
	const clientSummaries = [
		{ label: "Active Clients", value: data.activeClients },
		{ label: "New This Month", value: data.newClients },
		{ label: "With Balance", value: data.clientsWithBalance },
	]
	const recentSales = data.recentSales.map(sale => ({
		...sale,
		amount: money(sale.amount),
		status: sale.status
			.split("_")
			.map(word => word[0]?.toUpperCase() + word.slice(1))
			.join(" "),
	}))
	const outstandingInvoices = data.outstandingInvoices.map(invoice => ({
		...invoice,
		balance: money(invoice.balance),
	}))

	return (
		<PsmsModulePage title={roleLabel} description={roleDescription}>
			<div className="dashboard-login-enter space-y-5">
				<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
					{analyticsCards.map((card, index) => (
						<div
							key={card.label}
							className="dashboard-login-card border-border/80 bg-card dark:from-card dark:via-card dark:to-muted/30 rounded-xl border bg-gradient-to-br from-white via-white to-slate-50/80 p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
							style={{ animationDelay: `${index * 70}ms` }}
						>
							<div className="flex min-h-32 flex-col justify-between gap-5">
								<div className="flex items-start justify-between gap-3">
									<div className="min-w-0">
										<div className="text-muted-foreground text-sm font-medium">{card.label}</div>
									</div>
									<div className="border-primary/15 bg-primary/[0.08] text-primary rounded-xl border p-2.5">
										<HugeiconsIcon icon={card.icon} className="size-5" />
									</div>
								</div>
								<div
									className="text-xl font-semibold tabular-nums tracking-tight 2xl:text-3xl"
									title={card.value}
								>
									{card.value}
								</div>
								<div>
									<div className="text-muted-foreground mt-1 text-sm">{card.helper}</div>
								</div>
							</div>
						</div>
					))}
				</div>

				<div className="grid items-stretch gap-4 xl:grid-cols-3">
					<div className="border-border/80 bg-card dark:from-card dark:via-card dark:to-muted/30 flex min-h-[520px] flex-col rounded-xl border bg-gradient-to-br from-white via-white to-slate-50/80 p-6 shadow-sm xl:col-span-2">
						<div className="flex flex-wrap items-start justify-between gap-3">
							<div>
								<div className="text-lg font-semibold">Sales Analytics</div>
								<div className="text-muted-foreground text-sm">
									Last six months of posted sales and collections, in PHP.
								</div>
							</div>
							<Badge variant="secondary">{periodLabel}</Badge>
						</div>
						{dashboardChartData.every(month => month.sales === 0 && month.collections === 0) && (
							<p className="text-muted-foreground mt-4 text-sm">
								No posted sales or collections in this period.
							</p>
						)}
						<ChartContainer config={dashboardChartConfig} className="mt-6 min-h-0 w-full flex-1">
							<AreaChart
								accessibilityLayer
								data={dashboardChartData}
								margin={{ left: 12, right: 12, top: 18, bottom: 8 }}
							>
								<CartesianGrid vertical={false} />
								<XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
								<ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
								<defs>
									<linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
										<stop offset="5%" stopColor="#ff4040" stopOpacity={0.34} />
										<stop offset="95%" stopColor="#ff4040" stopOpacity={0.04} />
									</linearGradient>
									<linearGradient id="collectionsGradient" x1="0" y1="0" x2="0" y2="1">
										<stop offset="5%" stopColor="#204888" stopOpacity={0.34} />
										<stop offset="95%" stopColor="#204888" stopOpacity={0.05} />
									</linearGradient>
								</defs>
								<Area
									dataKey="sales"
									type="natural"
									fill="url(#salesGradient)"
									fillOpacity={1}
									stroke="var(--color-sales)"
									strokeWidth={2.5}
								/>
								<Area
									dataKey="collections"
									type="natural"
									fill="url(#collectionsGradient)"
									fillOpacity={1}
									stroke="var(--color-collections)"
									strokeWidth={2.5}
								/>
							</AreaChart>
						</ChartContainer>
					</div>

					<div className="border-border/80 from-card to-muted/30 rounded-xl border bg-gradient-to-br p-4 shadow-sm">
						<div className="flex items-start justify-between gap-3">
							<div>
								<div className="font-semibold">Date & Period</div>
								<div className="text-muted-foreground text-sm">Accounting calendar view.</div>
							</div>
							<div className="bg-primary/10 text-primary rounded-md p-2">
								<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />
							</div>
						</div>
						<div className="mt-4 rounded-lg border p-4">
							<div className="flex items-center justify-between gap-3">
								<div>
									<div className="text-lg font-semibold">{calendarMonthLabel}</div>
									<div className="text-muted-foreground text-sm">{currentYear}</div>
								</div>
								<Badge variant="secondary">{periodLabel}</Badge>
							</div>
							<div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs">
								{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => (
									<div key={day} className="text-muted-foreground py-1 font-medium">
										{day}
									</div>
								))}
								{calendarCells.map((day, index) => (
									<div
										key={`${day ?? "blank"}-${index}`}
										className={
											day === todayDate
												? "bg-primary text-primary-foreground flex aspect-square items-center justify-center rounded-md text-sm font-semibold"
												: day
													? "bg-muted/40 text-foreground flex aspect-square items-center justify-center rounded-md text-sm"
													: "aspect-square"
										}
									>
										{day}
									</div>
								))}
							</div>
						</div>
						<div className="bg-muted/40 mt-4 rounded-lg border p-3">
							<div className="text-muted-foreground text-xs uppercase tracking-wide">Today</div>
							<div className="mt-1 text-sm font-medium">{todayLabel}</div>
						</div>
					</div>
				</div>

				<div className="grid gap-4 xl:grid-cols-4">
					<div className="border-border/80 bg-card rounded-lg border p-4 shadow-sm">
						<div className="flex items-start justify-between gap-3">
							<div>
								<div className="font-semibold">Clients</div>
								<div className="text-muted-foreground text-sm">Customer account snapshot.</div>
							</div>
							<Badge variant="secondary">CRM</Badge>
						</div>
						<div className="mt-4 space-y-3">
							{clientSummaries.map(item => (
								<div key={item.label} className="flex items-center justify-between gap-3">
									<div className="text-muted-foreground text-sm">{item.label}</div>
									<div className="font-semibold">{item.value}</div>
								</div>
							))}
						</div>
					</div>

					<div className="border-border/80 bg-card rounded-lg border p-4 shadow-sm xl:col-span-2">
						<div className="flex items-start justify-between gap-3">
							<div>
								<div className="font-semibold">Recent Sales</div>
								<div className="text-muted-foreground text-sm">
									Latest posted and paid company invoices.
								</div>
							</div>
							<Badge variant="secondary">Invoices</Badge>
						</div>
						<div className="mt-4 divide-y rounded-lg border">
							{recentSales.length === 0 && (
								<p className="text-muted-foreground p-4 text-sm">No posted sales yet.</p>
							)}
							{recentSales.map(sale => (
								<div
									key={sale.id}
									className="grid gap-3 p-3 text-sm md:grid-cols-[1.2fr_1fr_auto_auto]"
								>
									<div className="font-medium">{sale.invoice}</div>
									<div className="text-muted-foreground">{sale.customer}</div>
									<div className="font-medium">{sale.amount}</div>
									<Badge variant={sale.status === "Paid" ? "secondary" : "outline"}>
										{sale.status}
									</Badge>
								</div>
							))}
						</div>
					</div>

					<div className="border-border/80 bg-card rounded-lg border p-4 shadow-sm">
						<div className="flex items-start justify-between gap-3">
							<div>
								<div className="font-semibold">Outstanding</div>
								<div className="text-muted-foreground text-sm">Invoices needing collection.</div>
							</div>
							<Badge variant="secondary">AR</Badge>
						</div>
						<div className="mt-4 space-y-3">
							{outstandingInvoices.length === 0 && (
								<p className="text-muted-foreground text-sm">No outstanding invoices.</p>
							)}
							{outstandingInvoices.map(invoice => (
								<div key={invoice.id} className="rounded-lg border p-3">
									<div className="text-sm font-medium">{invoice.invoice}</div>
									<div className="text-muted-foreground mt-1 text-xs">{invoice.customer}</div>
									<div className="mt-2 font-semibold">{invoice.balance}</div>
								</div>
							))}
						</div>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}

function RoleDashboard({ forcedRole }: { forcedRole?: DashboardRole }) {
	const router = useRouter()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const sessionRole = extractAppRole(session?.user)
	const sessionName = extractName(session?.user)
	const activeRole = forcedRole ?? sessionRole ?? "super_administrator"
	const isQuanbyRole = isQuanbyDashboardRole(activeRole)
	const legacyRoleBucket = toLegacyAccessRole(activeRole) ?? "enduser"
	const snapshotQuery = useDashboardRoleSnapshotQuery(
		"super_administrator",
		!isSessionLoading && !isQuanbyRole
	)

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
	const queueRanking = [...queues].sort((a, b) => b.count - a.count)
	const openQueueTotal = queues.reduce((sum, queue) => sum + Math.max(0, queue.count), 0)
	const completionPercent = Math.max(5, Math.min(95, 100 - Math.min(85, openQueueTotal * 3)))
	const reminderItems = queueRanking.slice(0, 4)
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
		(legacyRoleBucket === "accounting" || activeRole === "system_admin") &&
		depreciationMonthly.length > 0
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
				<div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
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
					className="dark:from-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-gradient-to-r from-white via-emerald-50/30 to-cyan-50/40 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:via-emerald-950/30 dark:to-cyan-950/40"
				>
					<div className="text-muted-foreground flex items-center gap-2 text-sm">
						{roleIcon(activeRole)}
						<span className="font-medium text-slate-700 dark:text-slate-300">
							Role: {getAppRoleLabel(activeRole)}
						</span>
						<Badge
							variant="outline"
							className="border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
						>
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
							className="bg-background rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-4 flex items-center justify-between gap-3">
								<div>
									<p className="dark:text-foreground text-base font-semibold text-slate-800">
										Operational Progress
									</p>
									<p className="text-muted-foreground text-xs">
										7-point trend from current KPI and queue signals.
									</p>
								</div>
								<Badge className="dark:bg-muted/65 bg-slate-100 text-slate-700 dark:text-slate-300">
									<HugeiconsIcon icon={TimeQuarterPassIcon} className="mr-1 size-3.5" />
									Live
								</Badge>
							</div>

							<div className="dark:from-muted/35 dark:to-card rounded-xl border bg-gradient-to-b from-slate-50 to-white p-3">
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
										className="bg-background rounded-xl border p-3 transition-all duration-200 hover:border-emerald-200 hover:shadow-sm dark:hover:border-emerald-800"
									>
										<p className="text-muted-foreground text-[11px] uppercase tracking-wide">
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
							className="bg-background rounded-lg border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-2 flex items-center justify-between">
								<p className="dark:text-foreground text-sm font-semibold text-slate-800">
									Queue Scoreboard
								</p>
								<Badge>{queues.length}</Badge>
							</div>
							<div className="space-y-2">
								{queueRanking.slice(0, 4).map((queue, index) => (
									<div
										key={queue.key}
										className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-cyan-200 hover:bg-cyan-50/40 dark:hover:border-cyan-800 dark:hover:bg-cyan-950/40"
									>
										<div className="flex min-w-0 items-center gap-2">
											<Avatar size="sm">
												<AvatarFallback>{initials(queue.title)}</AvatarFallback>
											</Avatar>
											<div className="min-w-0">
												<p className="dark:text-foreground truncate text-xs font-semibold text-slate-800">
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
							className="bg-background rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<p className="dark:text-foreground mb-3 text-sm font-semibold text-slate-800">
								Completion Pulse
							</p>
							<div className="flex items-center justify-center py-2">
								<div
									className="grid size-36 place-items-center rounded-full"
									style={{
										background: `conic-gradient(#10b981 ${completionPercent}%, #e2e8f0 ${completionPercent}% 100%)`,
									}}
								>
									<div className="bg-background grid size-28 place-items-center rounded-full">
										<p className="dark:text-foreground text-2xl font-bold text-slate-800">
											{completionPercent}%
										</p>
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
							className="bg-background rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-3 flex items-center justify-between">
								<p className="dark:text-foreground text-sm font-semibold text-slate-800">
									Priority Reminders
								</p>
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
											className="bg-muted rounded-xl border p-3 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/30 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/30"
										>
											<div className="mb-1 flex items-center justify-between">
												<p className="dark:text-foreground text-sm font-semibold text-slate-800">
													{queue.title}
												</p>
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
							className="bg-background rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
						>
							<div className="mb-3 flex items-center justify-between">
								<p className="dark:text-foreground text-sm font-semibold text-slate-800">
									Action Board
								</p>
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
											className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-cyan-200 hover:bg-cyan-50/30 dark:hover:border-cyan-800 dark:hover:bg-cyan-950/30"
										>
											<div className="min-w-0">
												<p className="dark:text-foreground truncate text-xs font-semibold text-slate-800">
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
						className="bg-background rounded-2xl border p-4 shadow-sm"
					>
						<div className="mb-3 flex items-center justify-between">
							<h3 className="text-sm font-semibold">Queue Navigator</h3>
							<p className="text-muted-foreground text-xs">{queues.length} active queue(s)</p>
						</div>
						<div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
							{queues.map(queue => (
								<div
									key={queue.key}
									className="flex items-center justify-between rounded-lg border p-3 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/20 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/20"
								>
									<div className="min-w-0">
										<p className="dark:text-foreground truncate text-sm font-semibold text-slate-800">
											{queue.title}
										</p>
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
							className="bg-background rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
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
											className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/20 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/20"
										>
											<div className="min-w-0">
												<p className="dark:text-foreground truncate text-sm font-semibold text-slate-800">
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
							className="bg-background rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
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
											className="flex items-center justify-between rounded-lg border p-2.5 transition-all duration-200 hover:border-cyan-200 hover:bg-cyan-50/20 dark:hover:border-cyan-800 dark:hover:bg-cyan-950/20"
										>
											<div className="min-w-0">
												<p className="dark:text-foreground truncate text-sm font-semibold text-slate-800">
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
						className="bg-background rounded-2xl border p-4 shadow-sm"
					>
						<div className="mb-3 flex items-center justify-between">
							<h3 className="text-sm font-semibold">Monthly Depreciation</h3>
							<Badge>{depreciationMonthly.length} months</Badge>
						</div>
						<div className="bg-muted/70 mb-4 rounded-xl border p-2">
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
						<RecordTableViewport className="">
							<table className="min-w-full text-xs">
								<thead>
									<tr className="border-b text-left text-slate-500 dark:text-slate-400">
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
						</RecordTableViewport>
					</div>
				)}

				{activeRole === "system_admin" && roleSections.length > 0 && (
					<div
						data-page-enter-item=""
						data-page-enter-role="card"
						className="bg-background rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
					>
						<div className="mb-3 flex items-center justify-between">
							<h3 className="text-sm font-semibold">Role Sections (All)</h3>
							<Badge>{roleSections.length} roles</Badge>
						</div>
						<div className="grid gap-3 xl:grid-cols-2">
							{roleSections.map(section => (
								<div
									key={section.role}
									className="rounded-lg border p-3 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/10 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/10"
								>
									<div className="mb-2 flex items-center justify-between">
										<p className="dark:text-foreground text-sm font-semibold text-slate-800">
											{section.title}
										</p>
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

export default function DashboardPage() {
	return <RoleDashboard />
}
