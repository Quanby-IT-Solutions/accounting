"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import {
	Alert02Icon,
	ChartLineData01Icon,
	Clock02Icon,
	PackageIcon,
	ShoppingCart01Icon,
	TaskDone01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis } from "recharts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig,
} from "@/core/components/ui/chart"
import { Progress } from "@/core/components/ui/progress"
import { authClient } from "@/services/better-auth/auth-client"
import type { V1Inputs } from "@/services/orpc/contract-types"
import { useDashboardRoleSnapshotQuery } from "@/features/dashboard/api/use-dashboard-snapshot"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

type DashboardRole = V1Inputs["dashboard"]["roleSnapshot"]["role"]

interface SupplyDashboardProps {
	sessionName?: string | null
}

type SupplyQueue = {
	key: string
	title: string
	count: number
	href: string
	description?: string
}

type SupplyKpi = {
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

function initials(label: string): string {
	return label
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map(part => part[0]?.toUpperCase() ?? "")
		.join("")
}

function kpiIntentClass(intent?: "neutral" | "good" | "warn" | "danger"): string {
	if (intent === "good") return "text-emerald-700 dark:text-emerald-400"
	if (intent === "warn") return "text-amber-700 dark:text-amber-400"
	if (intent === "danger") return "text-rose-700 dark:text-rose-400"
	return "text-slate-700 dark:text-slate-300"
}

function kpiBgClass(intent?: "neutral" | "good" | "warn" | "danger"): string {
	if (intent === "good")
		return "bg-linear-to-br from-emerald-50 to-teal-50/50 border-emerald-200/60 dark:from-emerald-950/30 dark:to-teal-950/30 dark:border-emerald-800/40"
	if (intent === "warn")
		return "bg-linear-to-br from-amber-50 to-orange-50/50 border-amber-200/60 dark:from-amber-950/30 dark:to-orange-950/30 dark:border-amber-800/40"
	if (intent === "danger")
		return "bg-linear-to-br from-rose-50 to-pink-50/50 border-rose-200/60 dark:from-rose-950/30 dark:to-pink-950/30 dark:border-rose-800/40"
	return "bg-linear-to-br from-slate-50 to-gray-50/50 border-slate-200/60 dark:from-slate-900/50 dark:to-gray-900/50 dark:border-slate-700/60"
}
function getRankEmoji(index: number): string {
	if (index === 0) return "🥇"
	if (index === 1) return "🥈"
	if (index === 2) return "🥉"
	return `#${index + 1}`
}

function SupplyHeroSection({
	sessionName,
	generatedAt,
	queueTotal,
}: {
	sessionName?: string | null
	generatedAt?: string
	queueTotal: number
}) {
	const statusColor =
		queueTotal > 5
			? "from-rose-500 to-orange-500"
			: queueTotal > 2
				? "from-amber-500 to-yellow-500"
				: "from-emerald-500 to-teal-500"
	const statusText =
		queueTotal > 5
			? "Attention Needed"
			: queueTotal > 2
				? "Moderate Activity"
				: "Operating Normally"
	const statusIcon = queueTotal > 5 ? Alert02Icon : queueTotal > 2 ? Clock02Icon : TaskDone01Icon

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

	return (
		<div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-linear-to-r from-white via-slate-50 to-emerald-50/50 p-6 shadow-sm transition-colors duration-200 dark:border-slate-700 dark:from-slate-900 dark:via-slate-800 dark:to-slate-900">
			<div className="absolute inset-0 bg-[url('/grid-pattern.svg')] opacity-[0.03] dark:opacity-[0.05]" />
			<div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
				<div className="space-y-2">
					<div className="flex items-center gap-3">
						<div className="flex size-12 shrink-0 place-items-center justify-center rounded-xl bg-linear-to-br from-emerald-500 to-cyan-500 shadow-lg ring-1 ring-white/20 dark:ring-white/10">
							<HugeiconsIcon icon={PackageIcon} className="size-6 text-white drop-shadow-sm" />
						</div>
						<div>
							<h1 className="text-xl font-bold text-slate-900 dark:text-white">
								Welcome back, {sessionName ?? "Supply Manager"}!
							</h1>
							<p className="text-sm text-slate-600 dark:text-slate-300">
								Supply Chain Command Center
							</p>
						</div>
					</div>
				</div>

				<div className="flex items-center gap-4">
					<div
						className={`flex items-center gap-2 rounded-full ${statusColor} px-4 py-2 text-slate-900 shadow-md dark:text-white`}
					>
						<HugeiconsIcon icon={statusIcon} className="size-4" />
						<span className="text-sm font-semibold">{statusText}</span>
					</div>
					{formattedDate && (
						<Badge
							variant="outline"
							className="bg-background border-slate-300 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
						>
							Updated {formattedDate}
						</Badge>
					)}
				</div>
			</div>
		</div>
	)
}

function SupplyKPICards({ kpis }: { kpis: SupplyKpi[] }) {
	const kpiIcons: Record<string, any> = {
		near_expiry_items: Alert02Icon,
		issued_items: PackageIcon,
		most_purchase_items: ShoppingCart01Icon,
		most_available_items: ChartLineData01Icon,
	}

	return (
		<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			{kpis.map((kpi, index) => {
				const Icon = kpiIcons[kpi.key] ?? PackageIcon
				const numericValue = toNumericValue(kpi.value)

				return (
					<Card
						key={kpi.key}
						className={`relative overflow-hidden border-2 transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${kpiBgClass(kpi.intent)}`}
					>
						<CardContent className="p-4">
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
									className={`bg-background flex size-10 shrink-0 place-items-center justify-center rounded-lg shadow-sm ring-1 ring-slate-200/50 dark:bg-slate-800 dark:ring-slate-700/50`}
								>
									<HugeiconsIcon icon={Icon} className={`size-5 ${kpiIntentClass(kpi.intent)}`} />
								</div>
							</div>
							{index === 0 && kpi.intent === "warn" && (
								<div className="mt-3 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
									<HugeiconsIcon icon={Alert02Icon} className="size-3" />
									<span>Requires attention</span>
								</div>
							)}
						</CardContent>
					</Card>
				)
			})}
		</div>
	)
}

function InventoryIntelligencePanel({
	mostPurchasedItems,
	mostAvailableItems,
}: {
	mostPurchasedItems: RankedItem[]
	mostAvailableItems: RankedItem[]
}) {
	const chartConfig = {
		value: {
			label: "Purchase Volume",
			color: "hsl(161 84% 39%)",
		},
	} satisfies ChartConfig

	const chartData = useMemo(() => {
		return mostPurchasedItems.slice(0, 10).map(item => ({
			label: item.label.slice(0, 15),
			value: Number(item.value) || 0,
		}))
	}, [mostPurchasedItems])

	return (
		<Card className="bg-background border-slate-200 shadow-sm dark:border-slate-700 dark:bg-slate-800">
			<CardHeader className="border-b border-slate-100 bg-linear-to-r from-slate-50 to-white pb-4 dark:border-slate-700 dark:from-slate-800 dark:to-slate-700/50">
				<div className="flex items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
							Inventory Intelligence
						</CardTitle>
						<p className="text-muted-foreground text-xs">Purchase trends and top movers</p>
					</div>
					<Badge
						variant="outline"
						className="border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
					>
						<HugeiconsIcon icon={ChartLineData01Icon} className="mr-1 size-3" />
						Live Data
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="p-4">
				<div className="bg-muted mb-6 rounded-xl border p-3 dark:border-slate-700 dark:bg-slate-900">
					<ChartContainer config={chartConfig} className="h-48 w-full">
						<AreaChart data={chartData}>
							<CartesianGrid vertical={false} strokeDasharray="3 3" />
							<XAxis
								dataKey="label"
								tickLine={false}
								axisLine={false}
								tickMargin={8}
								minTickGap={15}
								interval="preserveStartEnd"
							/>
							<ChartTooltip cursor={false} content={<ChartTooltipContent />} />
							<Area
								dataKey="value"
								type="natural"
								fill="var(--color-value)"
								fillOpacity={0.3}
								stroke="var(--color-value)"
								strokeWidth={2.5}
							/>
						</AreaChart>
					</ChartContainer>
				</div>

				<div>
					<h4 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
						🏆 Top Purchased Items (Last 90 Days)
					</h4>
					<div className="space-y-2">
						{mostPurchasedItems.slice(0, 6).map((item, index) => (
							<div
								key={item.key}
								className="group bg-background flex items-center justify-between rounded-lg border border-slate-200 p-3 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/30 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/30"
							>
								<div className="flex min-w-0 items-center gap-3">
									<span className="flex size-8 shrink-0 place-items-center justify-center rounded-full bg-linear-to-br from-amber-100 to-orange-100 text-sm font-bold text-amber-700 dark:from-amber-900/50 dark:to-orange-900/50 dark:text-amber-400">
										{getRankEmoji(index)}
									</span>
									<div className="min-w-0">
										<p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
											{item.label}
										</p>
										{item.subtitle && (
											<p className="text-muted-foreground text-xs">{item.subtitle}</p>
										)}
									</div>
								</div>
								<Badge className="bg-slate-100 text-slate-700 group-hover:bg-emerald-100 group-hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-emerald-900 dark:group-hover:text-emerald-400">
									{item.value.toLocaleString()}
								</Badge>
							</div>
						))}
						{mostPurchasedItems.length === 0 && (
							<p className="text-muted-foreground rounded-md border border-dashed p-4 text-center text-xs">
								No purchase activity in the last 90 days
							</p>
						)}
					</div>
				</div>
			</CardContent>
		</Card>
	)
}

function ActionQueuePanel({ queues, kpis }: { queues: SupplyQueue[]; kpis: SupplyKpi[] }) {
	const router = useRouter()
	const queueIcons: Record<string, any> = {
		ris_queue: ShoppingCart01Icon,
		delivery_queue: PackageIcon,
		issued_tracker: TaskDone01Icon,
	}

	// Calculate Supply Chain Health Score
	const healthScore = useMemo(() => {
		const nearExpiryKpi = kpis.find(k => k.key === "near_expiry_items")
		const nearExpiryCount = nearExpiryKpi ? toNumericValue(nearExpiryKpi.value) : 0
		const issuedKpi = kpis.find(k => k.key === "issued_items")
		const issuedCount = issuedKpi ? toNumericValue(issuedKpi.value) : 0
		const totalQueueLoad = queues.reduce((sum, q) => sum + q.count, 0)

		// Health score calculation (0-100)
		let score = 100
		// Deduct for near expiry items
		score -= Math.min(30, nearExpiryCount * 5)
		// Deduct for queue backlog
		score -= Math.min(40, totalQueueLoad * 8)
		// Bonus for active issued items (shows movement)
		score += Math.min(10, issuedCount > 0 ? 5 : 0)

		return Math.max(0, Math.min(100, score))
	}, [kpis, queues])

	const healthStatus =
		healthScore >= 80
			? "Excellent"
			: healthScore >= 60
				? "Good"
				: healthScore >= 40
					? "Fair"
					: "Critical"
	const healthColor =
		healthScore >= 80
			? "from-emerald-500 to-teal-500"
			: healthScore >= 60
				? "from-amber-500 to-orange-500"
				: "from-rose-500 to-red-500"
	const healthBgColor = healthScore >= 80 ? "#10b981" : healthScore >= 60 ? "#f59e0b" : "#f43f5e"

	return (
		<div className="space-y-4">
			<Card className="bg-background border-slate-200 shadow-sm dark:border-slate-700 dark:bg-slate-800">
				<CardHeader className="border-b border-slate-100 bg-linear-to-r from-slate-50 to-white pb-4 dark:border-slate-700 dark:from-slate-800 dark:to-slate-700/50">
					<div className="flex items-center justify-between">
						<div>
							<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
								Action Required
							</CardTitle>
							<p className="text-muted-foreground text-xs">Priority queues needing attention</p>
						</div>
						<Badge className="dark:bg-slate-700 dark:text-slate-300">{queues.length}</Badge>
					</div>
				</CardHeader>
				<CardContent className="p-4">
					<div className="space-y-3">
						{queues.map((queue, index) => {
							const Icon = queueIcons[queue.key] ?? PackageIcon
							const hasItems = queue.count > 0

							return (
								<div
									key={queue.key}
									className={`group relative overflow-hidden rounded-xl border p-4 transition-all duration-200 ${
										hasItems
											? "border-amber-200 bg-linear-to-br from-amber-50/50 to-orange-50/30 hover:border-amber-300 hover:shadow-md dark:border-amber-800 dark:from-amber-950/30 dark:to-orange-950/20 dark:hover:border-amber-700"
											: "bg-muted/50 border-slate-200 hover:border-slate-300 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-slate-600"
									}`}
								>
									{hasItems && (
										<div className="absolute -top-2 -right-2 flex size-8 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white shadow-lg">
											{index + 1}
										</div>
									)}
									<div className="flex items-start justify-between gap-3">
										<div className="flex flex-1 items-start gap-3">
											<div
												className={`flex size-10 shrink-0 place-items-center justify-center rounded-lg shadow-sm ring-1 ${
													hasItems
														? "bg-amber-100 ring-amber-200/50 dark:bg-amber-900/40 dark:ring-amber-800/30"
														: "bg-background ring-slate-200/50 dark:bg-slate-800 dark:ring-slate-700/50"
												}`}
											>
												<HugeiconsIcon
													icon={Icon}
													className={`size-5 ${hasItems ? "text-amber-700 dark:text-amber-400" : "text-slate-600 dark:text-slate-300"}`}
												/>
											</div>
											<div className="min-w-0 flex-1">
												<p className="font-semibold text-slate-800 dark:text-slate-100">
													{queue.title}
												</p>
												<p className="text-muted-foreground mt-1 text-xs">
													{queue.description ?? "No description"}
												</p>
											</div>
										</div>
										<div className="flex flex-col items-end gap-2">
											<Badge
												variant={hasItems ? "default" : "outline"}
												className={
													hasItems
														? "bg-amber-500 text-white hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500"
														: "dark:border-slate-600 dark:text-slate-300"
												}
											>
												{queue.count}
											</Badge>
											<Button
												size="sm"
												variant={hasItems ? "default" : "outline"}
												className={
													hasItems
														? "bg-amber-500 hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500"
														: "dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
												}
												onClick={() => router.push(queue.href as never)}
											>
												Process
											</Button>
										</div>
									</div>
								</div>
							)
						})}
						{queues.length === 0 && (
							<div className="flex flex-col items-center justify-center py-8 text-center">
								<HugeiconsIcon
									icon={TaskDone01Icon}
									className="mb-3 size-12 text-emerald-500 dark:text-emerald-400"
								/>
								<p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
									All Caught Up!
								</p>
								<p className="text-muted-foreground text-xs">No pending actions</p>
							</div>
						)}
					</div>
				</CardContent>
			</Card>

			{/* Supply Chain Health Score Card */}
			<Card className="border-slate-200 bg-linear-to-br from-slate-50 to-white shadow-sm dark:border-slate-700 dark:from-slate-800 dark:to-slate-900">
				<CardHeader className="border-b border-slate-100 pb-3 dark:border-slate-700">
					<div className="flex items-center justify-between">
						<div>
							<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
								Supply Health
							</CardTitle>
							<p className="text-muted-foreground text-xs">Overall operational status</p>
						</div>
						<Badge className={`${healthColor} border-0 text-white`}>{healthStatus}</Badge>
					</div>
				</CardHeader>
				<CardContent className="p-4">
					<div className="flex items-center gap-4">
						<div className="relative flex size-24 shrink-0 place-items-center justify-center">
							<div
								className="absolute inset-0 rounded-full"
								style={{
									background: `conic-gradient(${healthBgColor} ${healthScore}%, var(--muted) ${healthScore}% 100%)`,
								}}
							/>
							<div className="bg-background relative grid size-20 place-items-center rounded-full shadow-inner dark:bg-slate-800">
								<div className="text-center">
									<p
										className={`text-xl font-bold ${healthScore >= 80 ? "text-emerald-600 dark:text-emerald-400" : healthScore >= 60 ? "text-amber-600 dark:text-amber-400" : "text-rose-600 dark:text-rose-400"}`}
									>
										{healthScore}
									</p>
									<p className="text-muted-foreground text-[9px]">score</p>
								</div>
							</div>
						</div>
						<div className="flex-1 space-y-2">
							<div className="grid grid-cols-2 gap-2">
								<div className="rounded-lg bg-emerald-50 p-2 text-center dark:bg-emerald-950/30">
									<p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
										Stock
									</p>
									<p className="text-[10px] text-emerald-600 dark:text-emerald-500">Monitored</p>
								</div>
								<div className="rounded-lg bg-blue-50 p-2 text-center dark:bg-blue-950/30">
									<p className="text-xs font-semibold text-blue-700 dark:text-blue-400">Flow</p>
									<p className="text-[10px] text-blue-600 dark:text-blue-500">Active</p>
								</div>
							</div>
							<p className="text-muted-foreground text-xs">
								{healthScore >= 80
									? "Operations running smoothly"
									: healthScore >= 60
										? "Some attention needed"
										: "Immediate action required"}
							</p>
						</div>
					</div>
				</CardContent>
			</Card>
		</div>
	)
}

function ExpiryWatchSection({ nearExpiryCount }: { nearExpiryCount: number }) {
	const expiryPercent = Math.min(
		100,
		Math.round((nearExpiryCount / Math.max(1, nearExpiryCount + 10)) * 100)
	)
	const expiryColor =
		nearExpiryCount > 10
			? "text-rose-500 dark:text-rose-400"
			: nearExpiryCount > 5
				? "text-amber-500 dark:text-amber-400"
				: "text-emerald-500 dark:text-emerald-400"
	const expiryBgColor =
		nearExpiryCount > 10 ? "#f43f5e" : nearExpiryCount > 5 ? "#f59e0b" : "#10b981"

	return (
		<Card className="bg-background border-slate-200 shadow-sm dark:border-slate-700 dark:bg-slate-800">
			<CardHeader className="border-b border-slate-100 bg-linear-to-r from-slate-50 to-white pb-4 dark:border-slate-700 dark:from-slate-800 dark:to-slate-700/50">
				<div className="flex items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
							Expiry Watch
						</CardTitle>
						<p className="text-muted-foreground text-xs">Items approaching expiration</p>
					</div>
					<Badge
						variant={nearExpiryCount > 0 ? "default" : "outline"}
						className={
							nearExpiryCount > 0
								? "bg-amber-500 dark:bg-amber-600"
								: "dark:border-slate-600 dark:text-slate-300"
						}
					>
						<HugeiconsIcon icon={Clock02Icon} className="mr-1 size-3" />
						{nearExpiryCount} items
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="p-4">
				<div className="flex items-center gap-6">
					<div className="relative flex size-32 shrink-0 place-items-center justify-center">
						<div
							className="absolute inset-0 rounded-full"
							style={{
								background: `conic-gradient(${expiryBgColor} ${expiryPercent}%, var(--muted) ${expiryPercent}% 100%)`,
							}}
						/>
						<div className="bg-background relative grid size-24 place-items-center rounded-full dark:bg-slate-800">
							<div className="text-center">
								<p className={`text-2xl font-bold ${expiryColor} dark:text-emerald-400`}>
									{expiryPercent}%
								</p>
								<p className="text-muted-foreground text-[10px]">at risk</p>
							</div>
						</div>
					</div>
					<div className="flex-1 space-y-2">
						<div className="space-y-1">
							<div className="flex items-center justify-between text-xs">
								<span className="text-slate-600 dark:text-slate-400">
									Near Expiry (&lt;30 days)
								</span>
								<span className={`font-semibold ${expiryColor} dark:text-emerald-400`}>
									{nearExpiryCount}
								</span>
							</div>
							<Progress value={expiryPercent} className="h-2" />
						</div>
						<p className="text-muted-foreground text-xs">
							{nearExpiryCount > 0
								? "Review batches expiring soon and consider redistribution or disposal."
								: "All inventory is within safe expiry ranges."}
						</p>
					</div>
				</div>
			</CardContent>
		</Card>
	)
}

function QuickActionsGrid({ queues }: { queues: SupplyQueue[] }) {
	const router = useRouter()
	const queueByHref = Object.fromEntries(queues.map(queue => [queue.href, queue]))

	return (
		<Card className="bg-background border-slate-200 shadow-sm dark:border-slate-700 dark:bg-slate-800">
			<CardHeader className="border-b border-slate-100 bg-linear-to-r from-slate-50 to-white pb-4 dark:border-slate-700 dark:from-slate-800 dark:to-slate-700/50">
				<div className="flex items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
							Quick Actions
						</CardTitle>
						<p className="text-muted-foreground text-xs">Navigate to key workflows</p>
					</div>
					<Badge variant="outline" className="dark:border-slate-600 dark:text-slate-300">
						Quick Open
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="p-4">
				<div className="grid gap-3 sm:grid-cols-2">
					{queues.map(queue => (
						<div
							key={queue.key}
							className="group bg-muted flex items-center justify-between rounded-lg border border-slate-200 p-3 transition-all duration-200 hover:border-cyan-200 hover:bg-cyan-50/30 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:hover:border-cyan-800 dark:hover:bg-cyan-950/30"
						>
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
									{queue.title}
								</p>
								<p className="text-muted-foreground truncate text-xs">
									{queue.description ?? "Open queue details"}
								</p>
							</div>
							<div className="ml-2 flex shrink-0 items-center gap-2">
								<Badge
									variant={queue.count > 0 ? "default" : "outline"}
									className="shrink-0 dark:bg-slate-700 dark:text-slate-300"
								>
									{queue.count}
								</Badge>
								<Button
									size="sm"
									variant="outline"
									className="shrink-0 group-hover:border-cyan-500 group-hover:bg-cyan-500 group-hover:text-white dark:border-slate-600 dark:text-slate-300 dark:group-hover:bg-cyan-600 dark:group-hover:text-white"
									onClick={() =>
										router.push((queueByHref[queue.href]?.href ?? "/dashboard") as never)
									}
								>
									Open
								</Button>
							</div>
						</div>
					))}
					{queues.length === 0 && (
						<p className="text-muted-foreground col-span-full rounded-md border border-dashed p-4 text-center text-xs">
							No quick actions available
						</p>
					)}
				</div>
			</CardContent>
		</Card>
	)
}

export function SupplyDashboard({ sessionName }: SupplyDashboardProps) {
	const snapshotQuery = useDashboardRoleSnapshotQuery("supply_property_officer", true)

	if (snapshotQuery.isLoading) {
		return (
			<PsmsModulePage title="Supply Dashboard" description="Loading supply chain command center...">
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (snapshotQuery.error) {
		return (
			<PsmsModulePage title="Supply Dashboard" description="Error loading supply snapshot">
				<div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
					Failed to load supply dashboard: {snapshotQuery.error.message}
				</div>
			</PsmsModulePage>
		)
	}

	const snapshot = snapshotQuery.data
	const kpis = snapshot?.kpis ?? []
	const queues = snapshot?.queues ?? []
	const rankings = snapshot?.rankings
	const mostPurchasedItems = rankings?.mostPurchasedItems ?? []
	const mostAvailableItems = rankings?.mostAvailableItems ?? []
	const nearExpiryKpi = kpis.find(k => k.key === "near_expiry_items")
	const nearExpiryCount = nearExpiryKpi ? toNumericValue(nearExpiryKpi.value) : 0
	const queueTotal = queues.reduce((sum, q) => sum + q.count, 0)

	return (
		<PsmsModulePage
			title="Supply Chain Command Center"
			description="Monitor requisitions, issuance workload, returns, and stock risk in real-time."
		>
			<div className="space-y-6">
				{/* Hero Section */}
				<SupplyHeroSection
					sessionName={sessionName}
					generatedAt={snapshot?.generatedAt}
					queueTotal={queueTotal}
				/>

				{/* KPI Cards */}
				<SupplyKPICards kpis={kpis} />

				{/* Main Content Grid - Asymmetric Layout */}
				<div className="grid gap-6 lg:grid-cols-12">
					{/* Left Panel - Inventory Intelligence (60%) */}
					<div className="lg:col-span-7">
						<InventoryIntelligencePanel
							mostPurchasedItems={mostPurchasedItems}
							mostAvailableItems={mostAvailableItems}
						/>
					</div>

					{/* Right Panel - Action Required (40%) */}
					<div className="lg:col-span-5">
						<ActionQueuePanel queues={queues} kpis={kpis} />
					</div>
				</div>

				{/* Bottom Section */}
				<div className="grid gap-6 lg:grid-cols-2">
					{/* Expiry Watch */}
					<ExpiryWatchSection nearExpiryCount={nearExpiryCount} />

					{/* Quick Actions */}
					<QuickActionsGrid queues={queues} />
				</div>

				{/* Additional Rankings - Most Available Items */}
				{mostAvailableItems.length > 0 && (
					<Card className="bg-background border-slate-200 shadow-sm dark:border-slate-700 dark:bg-slate-800">
						<CardHeader className="border-b border-slate-100 bg-linear-to-r from-slate-50 to-white pb-4 dark:border-slate-700 dark:from-slate-800 dark:to-slate-700/50">
							<div className="flex items-center justify-between">
								<div>
									<CardTitle className="text-base font-semibold text-slate-800 dark:text-slate-100">
										📦 Stock Availability - Top Items
									</CardTitle>
									<p className="text-muted-foreground text-xs">
										Items with highest available quantity
									</p>
								</div>
								<Badge
									variant="outline"
									className="border-cyan-300 bg-cyan-50 text-cyan-700 dark:border-cyan-700 dark:bg-cyan-950 dark:text-cyan-400"
								>
									{mostAvailableItems.length} items
								</Badge>
							</div>
						</CardHeader>
						<CardContent className="p-4">
							<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
								{mostAvailableItems.slice(0, 8).map((item, index) => (
									<div
										key={item.key}
										className="group rounded-lg border border-slate-200 bg-linear-to-br from-cyan-50/50 to-blue-50/30 p-3 transition-all duration-200 hover:border-cyan-300 hover:shadow-md dark:border-slate-700 dark:from-cyan-950/20 dark:to-blue-950/20 dark:hover:border-cyan-700"
									>
										<div className="mb-2 flex items-center justify-between">
											<span className="flex size-6 place-items-center justify-center rounded-full bg-cyan-500 text-xs font-bold text-white">
												{index + 1}
											</span>
											<Badge
												variant="outline"
												className="text-xs dark:border-slate-600 dark:text-slate-300"
											>
												In Stock
											</Badge>
										</div>
										<p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
											{item.label}
										</p>
										{item.subtitle && (
											<p className="text-muted-foreground mt-1 truncate text-xs">{item.subtitle}</p>
										)}
										<p className="mt-2 text-xs text-cyan-700 dark:text-cyan-400">
											Available: <span className="font-bold">{item.value.toLocaleString()}</span>
										</p>
									</div>
								))}
							</div>
						</CardContent>
					</Card>
				)}
			</div>
		</PsmsModulePage>
	)
}
