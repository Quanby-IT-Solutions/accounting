"use client"

import { useId } from "react"
import {
	Building,
	ChartLineData01Icon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"

import type { QuanbyAppRole } from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig,
} from "@/core/components/ui/chart"
import { canAccessAnyCapability } from "@/core/lib/app-access"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import type { CompanyDashboard } from "@/features/dashboard/api/use-company-dashboard"

import styles from "./company-dashboard-view.module.css"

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
	const chartId = useId().replace(/:/g, "")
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
	const currentYear = today.getFullYear()
	const currentMonth = today.getMonth()
	const todayDate = today.getDate()
	const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay()
	const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate()
	const calendarCells = Array.from(
		{ length: Math.ceil((firstDayOfMonth + daysInMonth) / 7) * 7 },
		(_, index) => {
			const day = index - firstDayOfMonth + 1
			return day > 0 && day <= daysInMonth ? day : null
		}
	)
	const dashboardChartConfig = {
		sales: {
			label: "Sales",
			color: "var(--primary)",
		},
		collections: {
			label: "Collections",
			color: "var(--dashboard-collections)",
		},
	} satisfies ChartConfig
	const number = (value: number) =>
		Number(value).toLocaleString("en-PH", {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		})
	const money = (value: number) => `PHP ${number(value)}`
	const dashboardChartData = data.chart
	const chartTotals = dashboardChartData.reduce(
		(totals, month) => ({
			sales: totals.sales + month.sales,
			collections: totals.collections + month.collections,
		}),
		{ sales: 0, collections: 0 }
	)
	const analyticsCards = [
		{
			label: "Total sales",
			value: number(data.totalSales),
			currency: true,
			helper: "All-time posted invoices, excluding drafts, voids and refunds.",
			icon: ChartLineData01Icon,
		},
		{
			label: "Outstanding balance",
			value: number(data.outstandingBalance),
			currency: true,
			helper: "Unpaid balances on posted company invoices.",
			icon: TimeQuarterPassIcon,
		},
		{
			label: "Setup coverage",
			value: `${data.setupCompleted} / 5`,
			currency: false,
			helper: "Required company setup steps completed.",
			icon: TaskDone01Icon,
		},
		{
			label: "Available modules",
			value: String(visibleModules.length),
			currency: false,
			helper: `${salesModules} sales · ${booksModules} books · ${optionalModules} optional`,
			icon: Building,
		},
	]
	const clientSummaries = [
		{ label: "Active clients", value: data.activeClients },
		{ label: "New this month", value: data.newClients },
		{ label: "With a balance", value: data.clientsWithBalance },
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
		<PsmsModulePage
			title={roleLabel}
			description={roleDescription.replace(
				/^Welcome to Quanby Computerized Accounting System\.\s*/,
				""
			)}
		>
			<div className={`dashboard-login-enter ${styles.dashboard}`}>
				<div className={styles.metrics} aria-label="Company overview">
					{analyticsCards.map((card, index) => (
						<section
							key={card.label}
							className={`dashboard-login-card ${styles.metric}`}
							style={{ animationDelay: `${index * 60}ms` }}
						>
							<div className={styles.metricHeading}>
								<h2>{card.label}</h2>
								<span className={styles.metricIcon} aria-hidden="true">
									<HugeiconsIcon icon={card.icon} />
								</span>
							</div>
							<p
								className={styles.metricValue}
								title={`${card.currency ? "PHP " : ""}${card.value}`}
							>
								{card.currency && <span>PHP</span>}
								{card.value}
							</p>
							<p className={styles.metricHelper}>{card.helper}</p>
						</section>
					))}
				</div>

				<div className={styles.analyticsGrid}>
					<section className={styles.panel} aria-label="Sales analytics">
						<div className={styles.panelHeading}>
							<div>
								<h2>Sales & collections</h2>
								<p>Last six months of posted activity, in PHP.</p>
							</div>
							<span className={styles.period}>{periodLabel}</span>
						</div>
						<div className={styles.chartSummary}>
							<div>
								<span className={styles.legendLabel}>
									<i className={styles.salesDot} /> Sales
								</span>
								<strong>{money(chartTotals.sales)}</strong>
							</div>
							<div>
								<span className={styles.legendLabel}>
									<i className={styles.collectionsDot} /> Collections
								</span>
								<strong>{money(chartTotals.collections)}</strong>
							</div>
						</div>
						{dashboardChartData.every(month => month.sales === 0 && month.collections === 0) && (
							<p className={styles.chartEmpty}>No posted sales or collections in this period.</p>
						)}
						<ChartContainer config={dashboardChartConfig} className={styles.chart}>
							<AreaChart
								accessibilityLayer
								data={dashboardChartData}
								margin={{ left: 0, right: 8, top: 14, bottom: 2 }}
							>
								<CartesianGrid vertical={false} strokeDasharray="3 4" />
								<XAxis
									dataKey="month"
									tickLine={false}
									axisLine={false}
									tickMargin={12}
									minTickGap={18}
								/>
								<YAxis
									tickLine={false}
									axisLine={false}
									width={44}
									tickCount={4}
									tickFormatter={(value: number) =>
										Intl.NumberFormat("en", {
											notation: "compact",
											maximumFractionDigits: 1,
										}).format(value)
									}
								/>
								<ChartTooltip
									cursor={false}
									content={
										<ChartTooltipContent
											indicator="dot"
											formatter={(value, name) => (
												<div className={styles.tooltipRow}>
													<span>{name === "sales" ? "Sales" : "Collections"}</span>
													<strong>{money(Number(value))}</strong>
												</div>
											)}
										/>
									}
								/>
								<defs>
									<linearGradient id={`${chartId}-sales`} x1="0" y1="0" x2="0" y2="1">
										<stop offset="0%" stopColor="var(--primary)" stopOpacity={0.2} />
										<stop offset="100%" stopColor="var(--primary)" stopOpacity={0.01} />
									</linearGradient>
									<linearGradient id={`${chartId}-collections`} x1="0" y1="0" x2="0" y2="1">
										<stop offset="0%" stopColor="var(--dashboard-collections)" stopOpacity={0.12} />
										<stop
											offset="100%"
											stopColor="var(--dashboard-collections)"
											stopOpacity={0.01}
										/>
									</linearGradient>
								</defs>
								<Area
									dataKey="sales"
									type="monotone"
									fill={`url(#${chartId}-sales)`}
									fillOpacity={1}
									stroke="var(--color-sales)"
									strokeWidth={2.5}
									activeDot={{ r: 4, strokeWidth: 3, stroke: "var(--card)" }}
								/>
								<Area
									dataKey="collections"
									type="monotone"
									fill={`url(#${chartId}-collections)`}
									fillOpacity={1}
									stroke="var(--color-collections)"
									strokeWidth={2}
									activeDot={{ r: 4, strokeWidth: 3, stroke: "var(--card)" }}
								/>
							</AreaChart>
						</ChartContainer>
					</section>

					<section
						className={`${styles.panel} ${styles.calendar}`}
						aria-label="Accounting calendar"
					>
						<div className={styles.panelHeading}>
							<div>
								<h2>Accounting calendar</h2>
								<p>Your current date and period.</p>
							</div>
							<HugeiconsIcon
								icon={TimeQuarterPassIcon}
								className={styles.calendarIcon}
								aria-hidden="true"
							/>
						</div>
						<div className={styles.calendarMonth}>{periodLabel}</div>
						<div className={styles.calendarGrid} aria-label={periodLabel}>
							{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => (
								<div key={day} className={styles.weekday}>
									{day}
								</div>
							))}
							{calendarCells.map((day, index) => (
								<div
									key={`${day ?? "blank"}-${index}`}
									className={`${styles.day} ${day === todayDate ? styles.today : ""}`}
									aria-current={day === todayDate ? "date" : undefined}
									aria-hidden={!day || undefined}
								>
									{day}
								</div>
							))}
						</div>
						<div className={styles.todaySummary}>
							<span>Today</span>
							<p>{todayLabel}</p>
						</div>
					</section>
				</div>

				<div className={styles.detailsGrid}>
					<section className={styles.panel} aria-label="Client summary">
						<div className={styles.panelHeading}>
							<div>
								<h2>Clients</h2>
								<p>Customer account snapshot.</p>
							</div>
						</div>
						<dl className={styles.clientList}>
							{clientSummaries.map(item => (
								<div key={item.label}>
									<dt>{item.label}</dt>
									<dd>{item.value.toLocaleString("en-PH")}</dd>
								</div>
							))}
						</dl>
					</section>

					<section className={`${styles.panel} ${styles.recent}`} aria-label="Recent sales">
						<div className={styles.panelHeading}>
							<div>
								<h2>Recent sales</h2>
								<p>Latest posted and paid invoices.</p>
							</div>
						</div>
						{recentSales.length === 0 ? (
							<p className={styles.empty}>No posted sales yet.</p>
						) : (
							<div
								className={styles.tableScroll}
								role="region"
								aria-label="Recent sales invoice list"
								tabIndex={0}
							>
								<table data-app-table="" className={styles.salesTable}>
									<caption className="sr-only">Latest posted and paid company invoices</caption>
									<thead>
										<tr>
											<th scope="col">Invoice / customer</th>
											<th scope="col">Amount</th>
											<th scope="col">Status</th>
										</tr>
									</thead>
									<tbody>
										{recentSales.map(sale => (
											<tr key={sale.id}>
												<td>
													<strong>{sale.invoice}</strong>
													<span>{sale.customer}</span>
												</td>
												<td>{sale.amount}</td>
												<td>
													<span
														className={`${styles.status} ${sale.status === "Paid" ? styles.paid : ""}`}
													>
														{sale.status}
													</span>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
					</section>

					<section
						className={`${styles.panel} ${styles.outstanding}`}
						aria-label="Outstanding invoices"
					>
						<div className={styles.panelHeading}>
							<div>
								<h2>To collect</h2>
								<p>Outstanding invoice balances.</p>
							</div>
						</div>
						<div className={styles.outstandingList}>
							{outstandingInvoices.length === 0 && (
								<p className={styles.empty}>No outstanding invoices.</p>
							)}
							{outstandingInvoices.map(invoice => (
								<div key={invoice.id} className={styles.outstandingItem}>
									<div>
										<strong>{invoice.invoice}</strong>
										<p>{invoice.customer}</p>
									</div>
									<span>{invoice.balance}</span>
								</div>
							))}
						</div>
					</section>
				</div>
			</div>
		</PsmsModulePage>
	)
}
