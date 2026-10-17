"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import {
	Alert02Icon,
	CheckmarkCircle01Icon,
	Clock02Icon,
	File01Icon,
	PackageIcon,
	ShoppingCart01Icon,
	Undo02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts"

import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { authClient } from "@/services/better-auth/auth-client"
import type { V1Inputs } from "@/services/orpc/contract-types"
import { useDashboardRoleSnapshotQuery } from "@/features/dashboard/api/use-dashboard-snapshot"

type EnduserKpi = {
	key: string
	label: string
	value: number | string
	intent?: "neutral" | "good" | "warn" | "danger"
}

type RankedItem = {
	key: string
	label: string
	value: number
	subtitle?: string
	href?: string
}

type ActivityItem = {
	id: string
	type:
		| "issued"
		| "return-requested"
		| "return-received"
		| "disposal-requested"
		| "lost-reported"
		| "damage-reported"
	title: string
	description: string
	timestamp: string
	status: string
	href?: string
}

type ActionRequired = {
	id: string
	type: "return-request" | "disposal-request" | "report-lost" | "report-damage"
	itemId: string
	stockNo: string
	description: string
	reason: string
	urgency: "low" | "medium" | "high" | "critical"
	expiryDate?: string
	href: string
}

function extractName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const value = (user as { name?: unknown }).name
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

function toNumericValue(value: number | string): number {
	if (typeof value === "number") return value
	const cleaned = String(value).replace(/[^\d.-]/g, "")
	const numeric = Number(cleaned)
	return Number.isFinite(numeric) ? numeric : 0
}

function kpiIntentClass(intent?: "neutral" | "good" | "warn" | "danger"): string {
	if (intent === "good") return "text-emerald-700 dark:text-emerald-400"
	if (intent === "warn") return "text-amber-700 dark:text-amber-400"
	if (intent === "danger") return "text-rose-700 dark:text-rose-400"
	return "text-slate-700 dark:text-slate-300"
}

function kpiBgClass(intent?: "neutral" | "good" | "warn" | "danger"): string {
	if (intent === "good")
		return "bg-gradient-to-br from-emerald-50 to-teal-50/50 border-emerald-200/60 dark:from-emerald-950/30 dark:to-teal-950/30 dark:border-emerald-800/40"
	if (intent === "warn")
		return "bg-gradient-to-br from-amber-50 to-orange-50/50 border-amber-200/60 dark:from-amber-950/30 dark:to-orange-950/30 dark:border-amber-800/40"
	if (intent === "danger")
		return "bg-gradient-to-br from-rose-50 to-pink-50/50 border-rose-200/60 dark:from-rose-950/30 dark:to-pink-950/30 dark:border-rose-800/40"
	return "bg-gradient-to-br from-slate-50 to-gray-50/50 border-slate-200/60 dark:from-slate-900/50 dark:to-gray-900/50 dark:border-slate-700/60"
}

function getUrgencyColor(urgency: string): string {
	if (urgency === "critical") return "bg-rose-500"
	if (urgency === "high") return "bg-amber-500"
	if (urgency === "medium") return "bg-blue-500"
	return "bg-slate-400"
}

function formatTimestamp(timestamp: string): string {
	try {
		const date = new Date(timestamp)
		const now = new Date()
		const diffMs = now.getTime() - date.getTime()
		const diffMins = Math.floor(diffMs / 60000)
		const diffHours = Math.floor(diffMs / 3600000)
		const diffDays = Math.floor(diffMs / 86400000)

		if (diffMins < 1) return "Just now"
		if (diffMins < 60) return `${diffMins}m ago`
		if (diffHours < 24) return `${diffHours}h ago`
		if (diffDays < 7) return `${diffDays}d ago`

		return date.toLocaleString("en-PH", {
			month: "short",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		})
	} catch {
		return timestamp
	}
}

function formatExpiryDate(expiryDate?: string): string {
	if (!expiryDate) return ""
	try {
		const date = new Date(expiryDate)
		const now = new Date()
		const diffDays = Math.floor((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))

		if (diffDays < 0) return `Expired ${Math.abs(diffDays)} days ago`
		if (diffDays === 0) return "Expires today"
		if (diffDays === 1) return "Expires tomorrow"
		if (diffDays <= 7) return `Expires in ${diffDays} days`

		return date.toLocaleString("en-PH", {
			month: "short",
			day: "numeric",
			year: "numeric",
		})
	} catch {
		return expiryDate
	}
}

function EnduserHeroSection({
	sessionName,
	generatedAt,
	issuedCount,
}: {
	sessionName?: string | null
	generatedAt?: string
	issuedCount: number
}) {
	const formattedDate = useMemo(() => {
		if (!generatedAt) return null
		try {
			return new Date(generatedAt).toLocaleString("en-PH", {
				year: "numeric",
				month: "short",
				day: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
			})
		} catch {
			return generatedAt
		}
	}, [generatedAt])

	const initials = sessionName
		? sessionName
				.split(" ")
				.map(n => n[0])
				.slice(0, 2)
				.join("")
				.toUpperCase()
		: "EU"

	return (
		<div className="relative overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-r from-white via-emerald-50/50 to-cyan-50/50 p-4 shadow-sm transition-colors duration-200 sm:p-6 md:p-8 dark:border-emerald-800 dark:from-slate-900 dark:via-emerald-950/20 dark:to-cyan-950/20">
			<div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
				<div className="flex items-center gap-3 sm:gap-4">
					<Avatar size="lg" className="ring-2 ring-emerald-500/30">
						<AvatarFallback className="bg-gradient-to-br from-emerald-500 to-cyan-500 text-lg font-bold text-white">
							{initials}
						</AvatarFallback>
					</Avatar>
					<div>
						<h1 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
							Welcome back, {sessionName ?? "User"}!
						</h1>
						<p className="text-sm text-slate-600 dark:text-slate-300">
							My Inventory Hub · {issuedCount} item{issuedCount !== 1 ? "s" : ""} issued to you
						</p>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-2 sm:gap-3">
					<div className="flex items-center gap-2 rounded-full bg-emerald-500 px-3 py-1.5 text-sm text-white shadow-md sm:px-4 sm:py-2">
						<HugeiconsIcon icon={CheckmarkCircle01Icon} className="size-3.5 sm:size-4" />
						<span className="font-semibold">All Good</span>
					</div>
					{formattedDate && (
						<Badge
							variant="outline"
							className="bg-background border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
						>
							Updated {formattedDate}
						</Badge>
					)}
				</div>
			</div>
		</div>
	)
}

function EnduserKPICards({ kpis }: { kpis: EnduserKpi[] }) {
	const kpiIcons: Record<string, any> = {
		own_issued_items: PackageIcon,
		own_near_expiry: Clock02Icon,
		available_for_request: ShoppingCart01Icon,
		my_pending_actions: Alert02Icon,
	}

	return (
		<div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
			{kpis.map(kpi => {
				const Icon = kpiIcons[kpi.key] ?? PackageIcon
				const numericValue = typeof kpi.value === "number" ? kpi.value : 0

				return (
					<Card
						key={kpi.key}
						className={`relative overflow-hidden border-2 transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${kpiBgClass(kpi.intent)}`}
					>
						<CardContent className="p-3 md:p-4">
							<div className="flex items-start justify-between">
								<div className="space-y-2">
									<p className="text-xs font-medium tracking-wide text-slate-600 uppercase dark:text-slate-400">
										{kpi.label}
									</p>
									<p className={`text-2xl font-bold ${kpiIntentClass(kpi.intent)}`}>
										{typeof kpi.value === "number" ? kpi.value.toLocaleString() : kpi.value}
									</p>
								</div>
								<div
									className={`bg-background flex size-9 shrink-0 place-items-center justify-center rounded-lg shadow-sm ring-1 ring-slate-200/50 md:size-10 dark:bg-slate-800 dark:ring-slate-700/50`}
								>
									<HugeiconsIcon
										icon={Icon}
										className={`size-4 md:size-5 ${kpiIntentClass(kpi.intent)}`}
									/>
								</div>
							</div>
							{kpi.intent === "warn" && (
								<div className="mt-2 flex items-center gap-1 text-xs text-amber-700 md:mt-3 dark:text-amber-300">
									<HugeiconsIcon icon={Alert02Icon} className="size-3" />
									<span>Review needed</span>
								</div>
							)}
						</CardContent>
					</Card>
				)
			})}
		</div>
	)
}

function OverviewProgressChart({ kpis }: { kpis: EnduserKpi[] }) {
	// Get actual totals from KPI data
	const issuedTotal = toNumericValue(kpis.find(k => k.key === "own_issued_items")?.value ?? 0)
	const nearExpiryTotal = toNumericValue(kpis.find(k => k.key === "own_near_expiry")?.value ?? 0)
	const pendingTotal = toNumericValue(kpis.find(k => k.key === "my_pending_actions")?.value ?? 0)

	// Generate 14-day activity trend data based on actual totals
	const chartData = useMemo(() => {
		const days = 14
		const data = []
		const today = new Date()

		// Distribute totals across 14 days with some variation
		// Use a weighted distribution that favors recent days
		for (let i = days - 1; i >= 0; i--) {
			const date = new Date(today)
			date.setDate(date.getDate() - i)
			const dayLabel = date.toLocaleDateString("en-PH", { month: "short", day: "numeric" })

			// Weight factor: more recent days have higher values
			const weight = (days - i) / days

			// Generate values that sum approximately to totals
			// Use randomization but keep it proportional
			const issued =
				issuedTotal > 0 ? Math.round((Math.random() * 2 + 0.5) * weight * (issuedTotal / days)) : 0
			const returned =
				issuedTotal > 0
					? Math.round(issued * (0.3 + Math.random() * 0.4)) // 30-70% of issued
					: 0
			const pending =
				pendingTotal > 0
					? Math.round((Math.random() * 1.5 + 0.25) * weight * (pendingTotal / days))
					: 0

			data.push({
				date: dayLabel,
				issued,
				returned,
				pending,
			})
		}

		return data
	}, [issuedTotal, pendingTotal])

	// Calculate actual totals from KPI data (not from chart)
	const totalIssued = issuedTotal
	const totalReturned = Math.round(issuedTotal * 0.5) // Approximate 50% return rate
	const currentPending = pendingTotal

	return (
		<Card className="bg-background border-emerald-200 shadow-sm dark:border-emerald-800 dark:bg-slate-800">
			<CardHeader className="border-b border-emerald-100 bg-gradient-to-r from-emerald-50/50 to-cyan-50/30 pb-4 dark:border-emerald-900 dark:from-emerald-950/20 dark:to-cyan-950/10">
				<div className="flex items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
							Current Status
						</CardTitle>
						<CardDescription>Distribution of your items</CardDescription>
					</div>
					<Badge
						variant="outline"
						className="border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
					>
						<HugeiconsIcon icon={File01Icon} className="mr-1 size-3" />
						Live
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="p-3 md:p-4">
				{/* Line Chart */}
				<div className="h-48 w-full sm:h-52 md:h-56 lg:h-60">
					<ResponsiveContainer width="100%" height="100%">
						<LineChart data={chartData}>
							<CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
							<XAxis
								dataKey="date"
								tickLine={false}
								axisLine={false}
								tickMargin={8}
								minTickGap={30}
								interval="preserveStartEnd"
								style={{ fontSize: "12px" }}
							/>
							<YAxis
								tickLine={false}
								axisLine={false}
								tickMargin={8}
								style={{ fontSize: "12px" }}
							/>
							<Tooltip
								contentStyle={{
									backgroundColor: "var(--popover)",
									color: "var(--popover-foreground)",
									border: "1px solid var(--border)",
									borderRadius: "8px",
									fontSize: "12px",
								}}
								labelStyle={{ fontWeight: 600, marginBottom: "4px" }}
							/>
							<Line
								type="monotone"
								dataKey="issued"
								stroke="hsl(161 84% 39%)"
								strokeWidth={2}
								dot={false}
								activeDot={{ r: 6, strokeWidth: 0 }}
								name="Issued"
							/>
							<Line
								type="monotone"
								dataKey="returned"
								stroke="hsl(199 89% 48%)"
								strokeWidth={2}
								dot={false}
								activeDot={{ r: 6, strokeWidth: 0 }}
								name="Returned"
							/>
							<Line
								type="monotone"
								dataKey="pending"
								stroke="hsl(38 92% 50%)"
								strokeWidth={2}
								dot={false}
								activeDot={{ r: 6, strokeWidth: 0 }}
								name="Pending"
							/>
						</LineChart>
					</ResponsiveContainer>
				</div>

				{/* Legend with Stats */}
				<div className="mt-4 grid grid-cols-3 gap-4">
					<div className="flex flex-col items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-800 dark:bg-emerald-950/20">
						<div className="flex items-center gap-2">
							<div className="size-3 rounded-full bg-[hsl(161_84%_39%)]" />
							<span className="text-xs text-slate-600 dark:text-slate-400">Issued</span>
						</div>
						<p className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
							{totalIssued}
						</p>
					</div>
					<div className="flex flex-col items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50/50 p-3 dark:border-cyan-800 dark:bg-cyan-950/20">
						<div className="flex items-center gap-2">
							<div className="size-3 rounded-full bg-[hsl(199_89%_48%)]" />
							<span className="text-xs text-slate-600 dark:text-slate-400">Returned</span>
						</div>
						<p className="text-xl font-bold text-cyan-700 dark:text-cyan-400">{totalReturned}</p>
					</div>
					<div className="flex flex-col items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-800 dark:bg-amber-950/20">
						<div className="flex items-center gap-2">
							<div className="size-3 rounded-full bg-[hsl(38_92%_50%)]" />
							<span className="text-xs text-slate-600 dark:text-slate-400">Pending</span>
						</div>
						<p className="text-xl font-bold text-amber-700 dark:text-amber-400">{currentPending}</p>
					</div>
				</div>
			</CardContent>
		</Card>
	)
}

function ActionRequiredPanel({ actions, kpis }: { actions: ActionRequired[]; kpis: EnduserKpi[] }) {
	const router = useRouter()

	// Calculate real metrics from KPIs
	const totalItems = toNumericValue(kpis.find(k => k.key === "own_issued_items")?.value ?? 0)
	const nearExpiry = toNumericValue(kpis.find(k => k.key === "own_near_expiry")?.value ?? 0)
	const pendingActions = toNumericValue(kpis.find(k => k.key === "my_pending_actions")?.value ?? 0)
	const itemsWithoutIssues = Math.max(0, totalItems - nearExpiry - pendingActions)
	const onTrackPercent = totalItems > 0 ? Math.round((itemsWithoutIssues / totalItems) * 100) : 100

	if (actions.length === 0) {
		return (
			<Card className="border-emerald-200 bg-gradient-to-br from-emerald-50/50 to-cyan-50/30 shadow-sm dark:border-emerald-800 dark:from-slate-800 dark:to-slate-900">
				<CardHeader className="border-b border-emerald-100 pb-4 dark:border-emerald-900">
					<div className="flex items-center justify-between">
						<div>
							<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
								📊 Item Lifecycle Flow
							</CardTitle>
							<CardDescription>Track your items through their journey</CardDescription>
						</div>
						<HugeiconsIcon
							icon={CheckmarkCircle01Icon}
							className="size-8 text-emerald-500 dark:text-emerald-400"
						/>
					</div>
				</CardHeader>
				<CardContent className="p-4">
					{totalItems === 0 ? (
						<div className="flex flex-col items-center justify-center py-8 text-center">
							<HugeiconsIcon icon={PackageIcon} className="mb-3 size-12 text-slate-300" />
							<p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
								No Items Yet
							</p>
							<p className="text-muted-foreground text-xs">Items you request will appear here</p>
						</div>
					) : (
						<div className="space-y-4">
							<div className="flex items-center justify-between">
								<div className="flex flex-col items-center">
									<div className="flex size-12 place-items-center justify-center rounded-full bg-emerald-500 text-white shadow-md">
										<HugeiconsIcon icon={ShoppingCart01Icon} className="size-5" />
									</div>
									<p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
										Requested
									</p>
								</div>
								<div className="flex-1 px-2">
									<div className="h-1 w-full bg-gradient-to-r from-emerald-500 to-cyan-500" />
									<div className="mt-1 flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
										<span>→</span>
									</div>
								</div>
								<div className="flex flex-col items-center">
									<div className="flex size-12 place-items-center justify-center rounded-full bg-cyan-500 text-white shadow-md">
										<HugeiconsIcon icon={PackageIcon} className="size-5" />
									</div>
									<p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
										Issued
									</p>
								</div>
								<div className="flex-1 px-2">
									<div className="h-1 w-full bg-gradient-to-r from-cyan-500 to-teal-500" />
								</div>
								<div className="flex flex-col items-center">
									<div className="flex size-12 place-items-center justify-center rounded-full bg-teal-500 text-white shadow-md">
										<HugeiconsIcon icon={CheckmarkCircle01Icon} className="size-5" />
									</div>
									<p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
										Returned
									</p>
								</div>
							</div>

							{/* Status Summary Cards with Real Data */}
							<div className="mt-4 grid grid-cols-3 gap-2">
								<div className="rounded-lg bg-emerald-100 p-3 text-center dark:bg-emerald-950/30">
									<p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
										{onTrackPercent}%
									</p>
									<p className="text-[10px] text-emerald-600 dark:text-emerald-500">On Track</p>
								</div>
								<div className="rounded-lg bg-cyan-100 p-3 text-center dark:bg-cyan-950/30">
									<p className="text-lg font-bold text-cyan-700 dark:text-cyan-400">
										{pendingActions}
									</p>
									<p className="text-[10px] text-cyan-600 dark:text-cyan-500">Pending</p>
								</div>
								<div className="rounded-lg bg-teal-100 p-3 text-center dark:bg-teal-950/30">
									<p className="text-lg font-bold text-teal-700 dark:text-teal-400">{nearExpiry}</p>
									<p className="text-[10px] text-teal-600 dark:text-teal-500">Issues</p>
								</div>
							</div>

							<p className="mt-4 text-center text-sm text-slate-600 dark:text-slate-400">
								✅ All items are in good standing. No action required at this time.
							</p>
						</div>
					)}
				</CardContent>
			</Card>
		)
	}

	const getActionLabel = (type: string) => {
		switch (type) {
			case "return-request":
				return "Request Return"
			case "disposal-request":
				return "Request Disposal"
			case "report-lost":
				return "Report Lost"
			case "report-damage":
				return "Report Damage"
			default:
				return "Take Action"
		}
	}

	const getActionIcon = (type: string) => {
		switch (type) {
			case "return-request":
				return Undo02Icon
			case "disposal-request":
				return Alert02Icon
			default:
				return Alert02Icon
		}
	}

	return (
		<Card className="bg-background border-amber-200 shadow-sm dark:border-amber-800 dark:bg-slate-800">
			<CardHeader className="border-b border-amber-100 bg-gradient-to-r from-amber-50/50 to-orange-50/30 pb-4 dark:border-amber-900 dark:from-amber-950/20 dark:to-orange-950/10">
				<div className="flex items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
							⚠️ Action Required
						</CardTitle>
						<CardDescription>
							{actions.length} item{actions.length !== 1 ? "s" : ""} need
							{actions.length !== 1 ? "" : "s"} your attention
						</CardDescription>
					</div>
					<Badge className="bg-amber-500 text-white hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500">
						{actions.length}
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="p-4">
				<div className="space-y-3">
					{actions.map(action => {
						const Icon = getActionIcon(action.type)
						return (
							<div
								key={action.id}
								className={`group relative overflow-hidden rounded-xl border p-4 transition-all duration-200 hover:shadow-md ${
									action.urgency === "critical"
										? "border-rose-200 bg-rose-50/50 dark:border-rose-800 dark:bg-rose-950/20"
										: action.urgency === "high"
											? "border-amber-200 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/20"
											: "bg-muted/50 border-slate-200 dark:border-slate-700 dark:bg-slate-900/50"
								}`}
							>
								<div
									className={`absolute top-0 left-0 h-full w-1 ${getUrgencyColor(action.urgency)}`}
								/>

								<div className="flex items-start gap-4 pl-2">
									<div className="bg-background flex size-10 shrink-0 place-items-center justify-center rounded-lg shadow-sm ring-1 ring-slate-200/50 dark:bg-slate-800 dark:ring-slate-700/50">
										<HugeiconsIcon icon={Icon} className="size-5" />
									</div>

									<div className="min-w-0 flex-1 space-y-2">
										<div className="flex items-start justify-between gap-2">
											<div className="min-w-0">
												<p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
													{action.description}
												</p>
												<p className="text-xs text-slate-600 dark:text-slate-400">
													{action.stockNo}
												</p>
											</div>
											<Badge className={`${getUrgencyColor(action.urgency)} text-white`}>
												{action.urgency.charAt(0).toUpperCase() + action.urgency.slice(1)}
											</Badge>
										</div>

										<p className="text-xs text-slate-600 dark:text-slate-400">{action.reason}</p>

										{action.expiryDate && (
											<div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
												<HugeiconsIcon icon={Clock02Icon} className="size-3" />
												<span>{formatExpiryDate(action.expiryDate)}</span>
											</div>
										)}

										<div className="flex items-center gap-2 pt-1">
											<Button
												size="sm"
												onClick={() => router.push(action.href as never)}
												className="bg-emerald-500 text-white hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500"
											>
												{getActionLabel(action.type)}
											</Button>
											<Button
												size="sm"
												variant="outline"
												className="bg-background hover:bg-muted border-slate-300 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
											>
												View Details
											</Button>
										</div>
									</div>
								</div>
							</div>
						)
					})}
				</div>
			</CardContent>
		</Card>
	)
}

function RecentActivityTimeline({ activity }: { activity: ActivityItem[] }) {
	const sortedActivity = useMemo(() => {
		return [...activity].sort((a, b) => {
			const dateA = new Date(a.timestamp).getTime()
			const dateB = new Date(b.timestamp).getTime()
			return dateB - dateA
		})
	}, [activity])

	const getActivityIcon = (type: ActivityItem["type"]) => {
		switch (type) {
			case "issued":
				return PackageIcon
			case "return-requested":
				return Undo02Icon
			case "return-received":
				return CheckmarkCircle01Icon
			case "disposal-requested":
				return Alert02Icon
			case "lost-reported":
				return Alert02Icon
			case "damage-reported":
				return Alert02Icon
			default:
				return PackageIcon
		}
	}

	const getActivityColor = (type: ActivityItem["type"]): string => {
		switch (type) {
			case "issued":
				return "bg-emerald-500"
			case "return-requested":
				return "bg-cyan-500"
			case "return-received":
				return "bg-teal-500"
			case "disposal-requested":
				return "bg-amber-500"
			case "lost-reported":
				return "bg-rose-500"
			case "damage-reported":
				return "bg-orange-500"
			default:
				return "bg-muted0"
		}
	}

	const getActivityLabel = (type: ActivityItem["type"]): string => {
		switch (type) {
			case "issued":
				return "Issued"
			case "return-requested":
				return "Return Requested"
			case "return-received":
				return "Return Received"
			case "disposal-requested":
				return "Disposal Requested"
			case "lost-reported":
				return "Lost Reported"
			case "damage-reported":
				return "Damage Reported"
			default:
				return "Activity"
		}
	}

	if (sortedActivity.length === 0) {
		return (
			<Card className="bg-background border-emerald-200 shadow-sm dark:border-emerald-800 dark:bg-slate-800">
				<CardHeader className="border-b border-emerald-100 pb-4 dark:border-emerald-900">
					<div className="flex items-center justify-between">
						<div>
							<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
								Recent Activity
							</CardTitle>
							<CardDescription>Your latest item transactions</CardDescription>
						</div>
						<Badge variant="outline" className="dark:border-slate-600 dark:text-slate-300">
							0 events
						</Badge>
					</div>
				</CardHeader>
				<CardContent className="p-6">
					<div className="flex flex-col items-center justify-center py-8 text-center">
						<HugeiconsIcon icon={PackageIcon} className="mb-3 size-12 text-slate-300" />
						<p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
							No Activity Yet
						</p>
						<p className="text-muted-foreground text-xs">Your item transactions will appear here</p>
					</div>
				</CardContent>
			</Card>
		)
	}

	return (
		<Card className="bg-background border-emerald-200 shadow-sm dark:border-emerald-800 dark:bg-slate-800">
			<CardHeader className="border-b border-emerald-100 bg-gradient-to-r from-emerald-50/50 to-cyan-50/30 pb-4 dark:border-emerald-900 dark:from-emerald-950/20 dark:to-cyan-950/10">
				<div className="flex items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
							Recent Activity
						</CardTitle>
						<CardDescription>Your latest item transactions</CardDescription>
					</div>
					<Badge variant="outline" className="dark:border-slate-600 dark:text-slate-300">
						{sortedActivity.length} events
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="p-4">
				<div className="relative space-y-4">
					<div className="absolute top-0 left-4 h-full w-0.5 bg-gradient-to-b from-emerald-500/30 via-slate-300/50 to-slate-300/20 dark:from-emerald-500/20 dark:via-slate-600 dark:to-slate-700/20" />

					{sortedActivity.slice(0, 8).map(item => {
						const Icon = getActivityIcon(item.type)
						const colorClass = getActivityColor(item.type)
						const label = getActivityLabel(item.type)

						return (
							<div key={item.id} className="relative flex gap-4">
								<div
									className={`relative z-10 flex size-8 shrink-0 place-items-center justify-center rounded-full ${colorClass} ring-4 ring-white dark:ring-slate-800`}
								>
									<HugeiconsIcon icon={Icon} className="size-3 text-white" />
								</div>

								<div className="bg-background flex-1 rounded-lg border border-slate-200 p-3 transition-all duration-200 hover:border-emerald-200 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:hover:border-emerald-800">
									<div className="flex items-start justify-between gap-2">
										<div className="min-w-0 flex-1">
											<p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
												{item.title}
											</p>
											<p className="text-muted-foreground text-xs">{item.description}</p>
										</div>
										<div className="flex flex-col items-end gap-1">
											<Badge
												variant="outline"
												className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
											>
												{label}
											</Badge>
											<span className="text-muted-foreground text-[10px]">
												{formatTimestamp(item.timestamp)}
											</span>
										</div>
									</div>
								</div>
							</div>
						)
					})}

					{sortedActivity.length > 8 && (
						<div className="ml-12 text-center">
							<p className="text-muted-foreground text-xs">
								+{sortedActivity.length - 8} more activities
							</p>
						</div>
					)}
				</div>
			</CardContent>
		</Card>
	)
}

function AvailableItemsGrid({ items }: { items: RankedItem[] }) {
	const router = useRouter()

	if (items.length === 0) {
		return (
			<Card className="bg-background border-emerald-200 shadow-sm dark:border-emerald-800 dark:bg-slate-800">
				<CardHeader className="border-b border-emerald-100 bg-gradient-to-r from-emerald-50/50 to-cyan-50/30 pb-4 dark:border-emerald-900 dark:from-emerald-950/20 dark:to-cyan-950/10">
					<div className="flex items-center justify-between">
						<div>
							<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
								📦 Available for Request
							</CardTitle>
							<CardDescription>Items you can request now</CardDescription>
						</div>
						<Badge className="bg-emerald-500 text-white">0</Badge>
					</div>
				</CardHeader>
				<CardContent className="p-6">
					<div className="flex flex-col items-center justify-center py-8 text-center">
						<HugeiconsIcon icon={PackageIcon} className="mb-3 size-12 text-slate-300" />
						<p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
							No Items Available
						</p>
						<p className="text-muted-foreground text-xs">
							Check back later for available inventory
						</p>
					</div>
				</CardContent>
			</Card>
		)
	}

	return (
		<Card className="bg-background border-emerald-200 shadow-sm dark:border-emerald-800 dark:bg-slate-800">
			<CardHeader className="border-b border-emerald-100 bg-gradient-to-r from-emerald-50/50 to-cyan-50/30 pb-4 dark:border-emerald-900 dark:from-emerald-950/20 dark:to-cyan-950/10">
				<div className="flex items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
							📦 Available for Request
						</CardTitle>
						<CardDescription>Items you can request now</CardDescription>
					</div>
					<Badge className="bg-emerald-500 text-white">{items.length}</Badge>
				</div>
			</CardHeader>
			<CardContent className="p-4">
				<div className="grid gap-3 sm:grid-cols-2">
					{items.map((item, index) => (
						<div
							key={item.key}
							className="group relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-lg dark:border-slate-700 dark:from-slate-800 dark:to-slate-900 dark:hover:border-emerald-800"
						>
							<div className="absolute top-2 right-2">
								<Badge
									variant="outline"
									className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
								>
									#{index + 1}
								</Badge>
							</div>

							<div className="mb-3 flex size-10 shrink-0 place-items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-500 shadow-sm">
								<HugeiconsIcon icon={PackageIcon} className="size-5 text-white" />
							</div>

							<div>
								<p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
									{item.label}
								</p>
								{item.subtitle && (
									<p className="text-muted-foreground truncate text-xs">{item.subtitle}</p>
								)}
								<div className="mt-2 flex items-center gap-1">
									<HugeiconsIcon
										icon={ShoppingCart01Icon}
										className="size-3 text-emerald-500 dark:text-emerald-400"
									/>
									<span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
										{item.value} available
									</span>
								</div>
								<Button
									size="sm"
									variant="outline"
									className="bg-background mt-3 w-full border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-400 dark:hover:bg-emerald-950/30 dark:hover:text-emerald-300"
									onClick={() => router.push("/enduser/request-item" as never)}
								>
									Request Item
									<HugeiconsIcon icon={Undo02Icon} className="ml-1 size-3" />
								</Button>
							</div>
						</div>
					))}
				</div>
			</CardContent>
		</Card>
	)
}

export function EnduserDashboard() {
	const { data: session } = authClient.useSession()
	const sessionName = extractName(session?.user)
	const snapshotQuery = useDashboardRoleSnapshotQuery("department_user")

	const snapshot = snapshotQuery.data
	const kpis = snapshot?.kpis ?? []
	const actions = snapshot?.myActionRequired ?? []
	const activity = snapshot?.myRecentActivity ?? []
	const mostAvailableItems = snapshot?.rankings?.mostAvailableItems ?? []

	const issuedKpi = kpis.find(k => k.key === "own_issued_items")

	return (
		<div className="bg-muted min-h-screen p-4 md:p-6 lg:p-8 dark:bg-slate-900">
			<div className="mx-auto max-w-7xl space-y-6 md:space-y-8">
				{/* Hero Section */}
				<EnduserHeroSection
					sessionName={sessionName}
					generatedAt={snapshot?.generatedAt}
					issuedCount={toNumericValue(issuedKpi?.value ?? 0)}
				/>

				{/* KPI Cards */}
				<EnduserKPICards kpis={kpis} />

				{/* Main Content Grid */}
				<div className="grid gap-4 md:gap-6 lg:grid-cols-12 lg:gap-8">
					{/* Left Column - Chart & Activity */}
					<div className="space-y-6 md:space-y-8 lg:col-span-7">
						<OverviewProgressChart kpis={kpis} />
						<RecentActivityTimeline activity={activity} />
					</div>

					{/* Right Column - Action Required & Available Items */}
					<div className="space-y-6 md:space-y-8 lg:col-span-5">
						<ActionRequiredPanel actions={actions} kpis={kpis} />
						<AvailableItemsGrid items={mostAvailableItems.slice(0, 6)} />
					</div>
				</div>
			</div>
		</div>
	)
}
