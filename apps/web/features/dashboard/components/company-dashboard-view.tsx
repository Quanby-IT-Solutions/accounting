"use client"

import {
	Building,
	ChartLineData01Icon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts"

import type { QuanbyAppRole } from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig,
} from "@/core/components/ui/chart"
import { canAccessAnyCapability } from "@/core/lib/app-access"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import type { CompanyDashboard } from "@/features/dashboard/api/use-company-dashboard"

export type CompanyDashboardViewProps = {
	activeRole: QuanbyAppRole
	roleLabel: string
	roleDescription: string
	data: CompanyDashboard & { setupCompleted: number }
	today?: Date
}

export function CompanyDashboardView({
	activeRole,
	roleLabel,
	roleDescription,
	data,
	today = new Date(),
}: CompanyDashboardViewProps) {
	const visibleModules = ACCOUNTING_MODULES.filter(module =>
		canAccessAnyCapability(activeRole, [module.accessCapability])
	)
	const salesModules = visibleModules.filter(module => module.category === "Sales").length
	const booksModules = visibleModules.filter(
		module => module.category === "Books of Accounts"
	).length
	const optionalModules = visibleModules.filter(module => module.category === "Optional").length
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
									className="text-xl font-semibold tracking-tight tabular-nums 2xl:text-3xl"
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
							<div className="text-muted-foreground text-xs tracking-wide uppercase">Today</div>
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
