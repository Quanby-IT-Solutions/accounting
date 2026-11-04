import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { dashboardGreeting, dashboardPeriod } from "@/features/dashboard/lib/dashboard-greeting"
import { upcomingBaseDeadlines } from "@/features/dashboard/lib/upcoming-bir-deadlines"

import { dashboardPreviewData, dashboardPreviewToday } from "../lib/dashboard-preview-data"
import styles from "./hero-dashboard-shot.module.css"

const previewForms = ["2550Q", "1601-C"]

function money(value: number) {
	return `PHP ${value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function initials(name: string) {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map(part => part[0]?.toUpperCase() ?? "")
		.join("")
}

/** Decorative product shot. It uses the public demo figures, not a live company. */
export function HeroDashboardShot({ frame = "standalone" }: { frame?: "standalone" | "hero" }) {
	const today = dashboardPreviewToday
	const data = dashboardPreviewData
	const period = dashboardPeriod(today)
	const deadlines = upcomingBaseDeadlines(previewForms, today)
	const max = Math.max(...data.chart.map(month => Math.max(month.sales, month.collections)), 1)
	const year = today.getFullYear()
	const month = today.getMonth()
	const firstDay = new Date(year, month, 1).getDay()
	const days = new Date(year, month + 1, 0).getDate()
	const cells = Array.from({ length: Math.ceil((firstDay + days) / 7) * 7 }, (_, index) => {
		const day = index - firstDay + 1
		return day > 0 && day <= days ? day : null
	})
	const deadlineDays = new Set(
		deadlines
			.filter(item => item.due.getFullYear() === year && item.due.getMonth() === month)
			.map(item => item.due.getDate())
	)
	const points = data.chart
		.map((item, index) => {
			const x = (index / Math.max(data.chart.length - 1, 1)) * 100
			const y = 36 - (item.collections / max) * 30
			return `${x},${y}`
		})
		.join(" ")

	return (
		<figure
			className={frame === "hero" ? `${styles.showcase} ${styles.heroFrame}` : styles.showcase}
		>
			<div className={`dark ${styles.stage}`}>
				<div className={styles.canvas} aria-hidden="true">
					<aside className={styles.sidebar}>
						<div className={styles.brand}>
							<span className={styles.logo}>Q</span>
							<span>Quanby Computerized Accounting System</span>
						</div>
						<div className={styles.add}>+ Add source document</div>
						<p className={styles.groupLabel}>Workspace</p>
						<div className={styles.current}>Dashboard</div>
						<p className={styles.groupLabel}>
							Setup <span>5</span>
						</p>
						<div className={styles.item}>Company Profile</div>
						<div className={styles.item}>Chart of Accounts</div>
						<div className={`${styles.item} ${styles.needsSetup}`}>
							Opening Trial Balance <em>Needs setup</em>
						</div>
						<p className={styles.groupLabel}>
							Source documents <span>2</span>
						</p>
						<div className={styles.item}>Invoice</div>
						<div className={styles.item}>Purchase Invoice</div>
						<div className={styles.user}>
							<span>DA</span>
							<strong>Demo accountant</strong>
						</div>
					</aside>
					<div className={styles.main}>
						<div className={styles.topbar}>
							<span>Workspace / Dashboard</span>
							<span className={styles.search}>
								Search pages, records, and more… <kbd>⌘K</kbd>
							</span>
							<span className={styles.online}>Online</span>
							<span>Take a tour</span>
							<span className={styles.bell} />
						</div>
						<div className={styles.body}>
							<h2>{dashboardGreeting(today, "Demo accountant")}</h2>
							<p>{period}</p>
							<div className={styles.metrics}>
								<div>
									<span>Total sales</span>
									<strong>{money(data.totalSales)}</strong>
								</div>
								<div>
									<span>Outstanding balance</span>
									<strong>{money(data.outstandingBalance)}</strong>
								</div>
								<div>
									<span>Setup coverage</span>
									<strong>{data.setupCompleted}/5</strong>
								</div>
								<div>
									<span>Available modules</span>
									<strong>{ACCOUNTING_MODULES.length}</strong>
								</div>
							</div>
							<div className={styles.columns}>
								<div className={styles.panel}>
									<div className={styles.panelHead}>
										<strong>Sales & collections</strong>
										<span>{period}</span>
									</div>
									<div className={styles.chart}>
										{data.chart.map(item => (
											<div key={item.month}>
												<i style={{ height: `${(item.sales / max) * 100}%` }} />
												<em>{item.month.slice(0, 3)}</em>
											</div>
										))}
										<svg viewBox="0 0 100 40" preserveAspectRatio="none">
											<polyline points={points} />
										</svg>
									</div>
								</div>
								<div className={styles.panel}>
									<div className={styles.panelHead}>
										<strong>Accounting calendar</strong>
										<span>{period}</span>
									</div>
									<div className={styles.calendar}>
										{cells.map((day, index) => (
											<span
												key={`${day ?? "blank"}-${index}`}
												className={
													day === today.getDate()
														? styles.today
														: day && deadlineDays.has(day)
															? styles.due
															: undefined
												}
											>
												{day}
											</span>
										))}
									</div>
									<ul className={styles.deadlines}>
										{deadlines.map(item => (
											<li key={item.formNo}>
												<span>{item.dueLabel}</span>
												{item.formNo}
											</li>
										))}
									</ul>
								</div>
							</div>
							<div className={styles.columns}>
								<div className={styles.panel}>
									<strong>Recent sales</strong>
									{data.recentSales.slice(0, 2).map(sale => (
										<div key={sale.id} className={styles.sale}>
											<span>{sale.invoice}</span>
											<span className={styles.avatar}>{initials(sale.customer)}</span>
											<em>{sale.status === "paid" ? "Paid" : "Posted"}</em>
											<span>{money(sale.amount)}</span>
										</div>
									))}
								</div>
								<div className={styles.panel}>
									<strong>To collect</strong>
									{data.outstandingInvoices.slice(0, 2).map(invoice => (
										<div key={invoice.id} className={styles.sale}>
											<span>{invoice.invoice}</span>
											<span>{money(invoice.balance)}</span>
										</div>
									))}
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
			<figcaption className={styles.caption}>
				Demonstration dashboard with fictional company figures, showing sales, collections, the
				accounting calendar, and base BIR dates.
			</figcaption>
		</figure>
	)
}
