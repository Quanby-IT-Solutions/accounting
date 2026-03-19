"use client"

import { useMemo, useState, useEffect } from "react"
import dynamic from "next/dynamic"
import "apexcharts/dist/apexcharts.css"
import {
	PackageIcon,
	TrendingUp,
	Alert02Icon,
	TimeQuarterPassIcon,
	UserIcon,
	Activity02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { cn } from "@/core/lib/utils"

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false })

const CHART_COLORS = {
	emerald: "#10b981",
	amber: "#f59e0b",
	rose: "#ef4444",
	blue: "#3b82f6",
	indigo: "#6366f1",
	purple: "#8b5cf6",
}

type StockStatus = "In Stock" | "Low Stock" | "Out of Stock"
type LifecycleStatus = "Active" | "Unserviceable" | "Lost" | "Damaged" | "Transferred" | "Disposed"
type BatchStatus = "Healthy" | "Near Expiry" | "Expired"

type InventoryItem = {
	id: string
	itemCode: string
	description: string
	category: "Supplies/Materials" | "Semi-Expendable" | "PPE"
	uom: string
	unitCost: number
	quantity: number
	minStock: number
	stockStatus: StockStatus
	lifecycleStatus: LifecycleStatus
	createdAt: string
	updatedAt: string
}

type BatchRow = {
	id: string
	itemCode: string
	itemName: string
	category: string
	batchNo: string
	mfgDate: string
	expiryDate: string
	onHand: number
	warehouse: string
	status: BatchStatus
}

type StockMovement = {
	id: string
	date: string
	documentType: "IAR" | "RIS" | "ICS" | "PAR" | "Adjustment"
	adjustmentMode?: "Increase" | "Decrease"
	quantity: number
	referenceNo: string
	itemName: string
	user: string
}

type AuditLog = {
	id: string
	timestamp: string
	user: string
	action: string
	module: string
	details: string
	ipAddress: string
}

const SEED_ITEMS: InventoryItem[] = [
	{ id: "ITEM-0001", itemCode: "SUP-BP-A4", description: "Bond Paper, A4, 80gsm", category: "Supplies/Materials", uom: "ream", unitCost: 280, quantity: 100, minStock: 20, stockStatus: "In Stock", lifecycleStatus: "Active", createdAt: "2026-01-10", updatedAt: "2026-03-01" },
	{ id: "ITEM-0002", itemCode: "SUP-INK-HP", description: "Printer Ink Cartridge, HP 680, Black", category: "Supplies/Materials", uom: "piece", unitCost: 450, quantity: 3, minStock: 5, stockStatus: "Low Stock", lifecycleStatus: "Active", createdAt: "2026-01-15", updatedAt: "2026-02-20" },
	{ id: "ITEM-0003", itemCode: "SUP-BP-BIC", description: "Ballpen, BIC, Blue, Fine Tip", category: "Supplies/Materials", uom: "piece", unitCost: 12, quantity: 0, minStock: 50, stockStatus: "Out of Stock", lifecycleStatus: "Active", createdAt: "2026-01-10", updatedAt: "2026-03-05" },
	{ id: "ITEM-0004", itemCode: "SEP-LAP-HP", description: "Laptop Computer, HP ProBook 450 G9", category: "Semi-Expendable", uom: "unit", unitCost: 45000, quantity: 5, minStock: 2, stockStatus: "In Stock", lifecycleStatus: "Active", createdAt: "2026-01-20", updatedAt: "2026-02-10" },
	{ id: "ITEM-0005", itemCode: "SEP-CALC-CAS", description: "Calculator, Casio MX-120B", category: "Semi-Expendable", uom: "unit", unitCost: 850, quantity: 2, minStock: 3, stockStatus: "Low Stock", lifecycleStatus: "Active", createdAt: "2026-01-22", updatedAt: "2026-02-18" },
	{ id: "ITEM-0006", itemCode: "PPE-CHAIR-OFF", description: "Office Chair, Ergonomic, Black Mesh", category: "PPE", uom: "unit", unitCost: 8500, quantity: 12, minStock: 5, stockStatus: "In Stock", lifecycleStatus: "Active", createdAt: "2026-01-25", updatedAt: "2026-02-15" },
	{ id: "ITEM-0007", itemCode: "PPE-CAB-STEEL", description: "Filing Cabinet, 4-Drawer, Steel", category: "PPE", uom: "unit", unitCost: 12000, quantity: 4, minStock: 5, stockStatus: "Low Stock", lifecycleStatus: "Active", createdAt: "2026-01-28", updatedAt: "2026-03-01" },
	{ id: "ITEM-0008", itemCode: "SUP-MARK-WB", description: "Whiteboard Marker, Assorted", category: "Supplies/Materials", uom: "set", unitCost: 95, quantity: 15, minStock: 5, stockStatus: "In Stock", lifecycleStatus: "Active", createdAt: "2026-02-01", updatedAt: "2026-02-25" },
	{ id: "ITEM-0009", itemCode: "SUP-ENV-A4", description: "Envelope, Long, White", category: "Supplies/Materials", uom: "piece", unitCost: 5, quantity: 500, minStock: 100, stockStatus: "In Stock", lifecycleStatus: "Active", createdAt: "2026-01-05", updatedAt: "2026-02-01" },
	{ id: "ITEM-0010", itemCode: "SEP-PRN-HP", description: "Printer, HP LaserJet Pro", category: "Semi-Expendable", uom: "unit", unitCost: 15000, quantity: 8, minStock: 3, stockStatus: "In Stock", lifecycleStatus: "Active", createdAt: "2026-01-12", updatedAt: "2026-02-05" },
	{ id: "ITEM-0011", itemCode: "PPE-DESK-OAK", description: "Office Desk, 120x60cm, Oak", category: "PPE", uom: "unit", unitCost: 8500, quantity: 0, minStock: 2, stockStatus: "Out of Stock", lifecycleStatus: "Active", createdAt: "2026-01-15", updatedAt: "2026-03-10" },
	{ id: "ITEM-0012", itemCode: "SUP-TONER-SAM", description: "Toner Cartridge, Samsung", category: "Supplies/Materials", uom: "piece", unitCost: 1200, quantity: 6, minStock: 10, stockStatus: "Low Stock", lifecycleStatus: "Active", createdAt: "2026-01-08", updatedAt: "2026-02-28" },
]

const SEED_BATCHES: BatchRow[] = [
	{ id: "B-0001", itemCode: "SUP-BP-A4", itemName: "Bond Paper, A4, 80gsm", category: "Supplies/Materials", batchNo: "LOT-2026-001", mfgDate: "2026-01-01", expiryDate: "2027-01-01", onHand: 50, warehouse: "WH-A", status: "Healthy" },
	{ id: "B-0002", itemCode: "SUP-BP-A4", itemName: "Bond Paper, A4, 80gsm", category: "Supplies/Materials", batchNo: "LOT-2026-002", mfgDate: "2026-01-15", expiryDate: "2026-04-15", onHand: 30, warehouse: "WH-A", status: "Near Expiry" },
	{ id: "B-0003", itemCode: "SUP-INK-HP", itemName: "Printer Ink Cartridge, HP 680", category: "Supplies/Materials", batchNo: "LOT-2026-003", mfgDate: "2025-06-01", expiryDate: "2026-03-25", onHand: 3, warehouse: "WH-B", status: "Near Expiry" },
	{ id: "B-0004", itemCode: "SUP-MARK-WB", itemName: "Whiteboard Marker, Assorted", category: "Supplies/Materials", batchNo: "LOT-2025-004", mfgDate: "2025-11-01", expiryDate: "2026-02-01", onHand: 8, warehouse: "WH-A", status: "Expired" },
	{ id: "B-0005", itemCode: "SUP-BP-BIC", itemName: "Ballpen, BIC, Blue, Fine Tip", category: "Supplies/Materials", batchNo: "LOT-2025-005", mfgDate: "2025-08-01", expiryDate: "2026-08-01", onHand: 0, warehouse: "WH-A", status: "Healthy" },
	{ id: "B-0006", itemCode: "SUP-ENV-A4", itemName: "Envelope, Long, White", category: "Supplies/Materials", batchNo: "LOT-2026-006", mfgDate: "2026-02-01", expiryDate: "2027-02-01", onHand: 300, warehouse: "WH-B", status: "Healthy" },
	{ id: "B-0007", itemCode: "SUP-TONER-SAM", itemName: "Toner Cartridge, Samsung", category: "Supplies/Materials", batchNo: "LOT-2025-007", mfgDate: "2025-12-01", expiryDate: "2026-04-01", onHand: 4, warehouse: "WH-A", status: "Near Expiry" },
	{ id: "B-0008", itemCode: "SEP-LAP-HP", itemName: "Laptop Computer, HP ProBook", category: "Semi-Expendable", batchNo: "LOT-2026-008", mfgDate: "2026-01-10", expiryDate: "2029-01-10", onHand: 5, warehouse: "WH-C", status: "Healthy" },
]

const SEED_MOVEMENTS: StockMovement[] = [
	{ id: "MOV-001", date: "2026-03-15", documentType: "IAR", quantity: 200, referenceNo: "IAR-2026-008", itemName: "Bond Paper, A4, 80gsm", user: "Maria Santos" },
	{ id: "MOV-002", date: "2026-03-14", documentType: "RIS", quantity: 50, referenceNo: "RIS-2026-005", itemName: "Ballpen, BIC, Blue", user: "Jose Reyes" },
	{ id: "MOV-003", date: "2026-03-12", documentType: "IAR", quantity: 150, referenceNo: "IAR-2026-007", itemName: "Printer Ink Cartridge, HP 680", user: "Ana Reyes" },
	{ id: "MOV-004", date: "2026-03-10", documentType: "RIS", quantity: 80, referenceNo: "RIS-2026-004", itemName: "Whiteboard Marker, Assorted", user: "Juan Cruz" },
	{ id: "MOV-005", date: "2026-03-08", documentType: "ICS", quantity: 3, referenceNo: "ICS-2026-002", itemName: "Calculator, Casio MX-120B", user: "Maria Santos" },
	{ id: "MOV-006", date: "2026-03-05", documentType: "IAR", quantity: 300, referenceNo: "IAR-2026-006", itemName: "Envelope, Long, White", user: "Jose Reyes" },
	{ id: "MOV-007", date: "2026-03-03", documentType: "RIS", quantity: 120, referenceNo: "RIS-2026-003", itemName: "Bond Paper, A4, 80gsm", user: "Ana Reyes" },
	{ id: "MOV-008", date: "2026-03-01", documentType: "PAR", quantity: 5, referenceNo: "PAR-2026-001", itemName: "Office Chair, Ergonomic", user: "Juan Cruz" },
	{ id: "MOV-009", date: "2026-02-28", documentType: "Adjustment", adjustmentMode: "Decrease", quantity: 10, referenceNo: "ADJ-2026-003", itemName: "Toner Cartridge, Samsung", user: "Admin User" },
]

const SEED_AUDIT_LOGS: AuditLog[] = [
	{ id: "LOG-001", timestamp: "2026-03-19 09:45:23", user: "Maria Santos", action: "CREATE", module: "Inventory Item", details: "Created item SUP-BP-A4 (Bond Paper, A4, 80gsm)", ipAddress: "192.168.1.101" },
	{ id: "LOG-002", timestamp: "2026-03-19 10:12:05", user: "Jose Reyes", action: "UPDATE", module: "Stock Movement", details: "Posted IAR-2026-005 for 150 units of Printer Ink", ipAddress: "192.168.1.102" },
	{ id: "LOG-003", timestamp: "2026-03-19 11:30:17", user: "Ana Reyes", action: "DELETE", module: "Batch Record", details: "Deleted expired batch LOT-2025-004", ipAddress: "192.168.1.103" },
	{ id: "LOG-004", timestamp: "2026-03-19 13:05:42", user: "Juan Cruz", action: "CREATE", module: "RIS", details: "Created RIS-2026-003 for Finance Division", ipAddress: "192.168.1.104" },
	{ id: "LOG-005", timestamp: "2026-03-19 14:22:18", user: "Maria Santos", action: "UPDATE", module: "Lifecycle", details: "Changed item PPE-CAB-STEEL status to Disposed", ipAddress: "192.168.1.101" },
	{ id: "LOG-006", timestamp: "2026-03-19 15:40:55", user: "Admin User", action: "LOGIN", module: "Authentication", details: "User logged in successfully", ipAddress: "192.168.1.100" },
	{ id: "LOG-007", timestamp: "2026-03-19 16:15:33", user: "Jose Reyes", action: "CREATE", module: "IAR", details: "Approved IAR-2026-004 with 15 units", ipAddress: "192.168.1.102" },
]

function MetricCard({ label, value, icon, trend, trendUp }: {
	label: string
	value: string | number
	icon: React.ReactNode
	trend?: string
	trendUp?: boolean
}) {
	return (
		<div className="rounded-xl border bg-card p-4 shadow-sm transition-all hover:shadow-md">
			<div className="flex items-start justify-between">
				<div>
					<p className="text-sm font-medium text-muted-foreground">{label}</p>
					<p className="mt-1.5 text-2xl font-bold tracking-tight">{value}</p>
					{trend && (
						<p className={cn("mt-1 text-xs font-medium flex items-center gap-1", trendUp ? "text-emerald-600" : "text-rose-600")}>
							<span className={trendUp ? "▲" : "▼"} />
							{trend}
						</p>
					)}
				</div>
				<div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary shadow-sm">
					{icon}
				</div>
			</div>
		</div>
	)
}

	function DonutCard({ title, icon, series, labels, colors }: {
		title: string
		icon: React.ReactNode
		series: number[]
		labels: string[]
		colors: string[]
	}) {
		return (
			<Card className="overflow-hidden">
				<CardHeader className="pb-2">
					<CardTitle className="flex items-center gap-2 text-base">
						{icon}
						{title}
					</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="flex items-center gap-4">
						<Chart
							type="donut"
							width={130}
							height={130}
							series={series}
							options={{
								chart: {
									toolbar: { show: false },
									fontFamily: "inherit",
								},
								labels,
								colors,
								plotOptions: {
									pie: {
										donut: {
											size: "75%",
										},
									},
								},
								dataLabels: { enabled: false },
								legend: { show: false },
								tooltip: {
									y: { formatter: (val: number) => `${val}` },
								},
								stroke: { width: 0 },
							}}
						/>
						<div className="flex-1 space-y-2.5">
							{labels.map((label, i) => (
								<div key={label} className="flex items-center justify-between">
									<div className="flex items-center gap-2">
										<div className="h-2.5 w-2.5 rounded-full shadow-sm" style={{ backgroundColor: colors[i] }} />
										<span className="text-sm font-medium">{label}</span>
									</div>
									<span className="text-sm font-bold">{series[i]}</span>
								</div>
							))}
						</div>
					</div>
				</CardContent>
			</Card>
		)
	}

	function getDocTypeBadgeClass(type: string) {
		switch (type) {
			case "IAR": return "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
			case "RIS": return "bg-blue-500/10 text-blue-600 border border-blue-500/20"
			case "ICS": return "bg-amber-500/10 text-amber-600 border border-amber-500/20"
			case "PAR": return "bg-purple-500/10 text-purple-600 border border-purple-500/20"
			case "Adjustment": return "bg-slate-500/10 text-slate-600 border border-slate-500/20"
			default: return "bg-muted text-muted-foreground"
		}
	}

	function RecentTransactionsCard({ transactions }: { transactions: StockMovement[] }) {
		return (
			<Card className="overflow-hidden">
				<CardHeader className="flex flex-row items-center justify-between pb-2">
					<CardTitle className="flex items-center gap-2 text-base">
						<svg className="size-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
						</svg>
						Recent Transactions
					</CardTitle>
					<button className="text-xs font-medium text-primary hover:underline">View All</button>
				</CardHeader>
				<CardContent className="p-0">
					<div className="overflow-x-auto">
						<table className="w-full">
							<thead>
								<tr className="border-b bg-muted/50">
									<th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Date</th>
									<th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Type</th>
									<th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Reference</th>
									<th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Item</th>
									<th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Qty</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{transactions.map((tx) => (
									<tr key={tx.id} className="hover:bg-muted/30 transition-colors">
										<td className="px-4 py-2.5 text-xs">{tx.date}</td>
										<td className="px-4 py-2.5">
											<span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", getDocTypeBadgeClass(tx.documentType))}>
												{tx.documentType}
											</span>
										</td>
										<td className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{tx.referenceNo}</td>
										<td className="px-4 py-2.5 text-xs max-w-[200px] truncate">{tx.itemName}</td>
										<td className="px-4 py-2.5 text-right text-xs font-semibold">{tx.quantity.toLocaleString()}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</CardContent>
			</Card>
		)
	}

	function getActionBadgeClass(action: string) {
	switch (action) {
		case "CREATE": return "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
		case "UPDATE": return "bg-blue-500/10 text-blue-600 border border-blue-500/20"
		case "DELETE": return "bg-rose-500/10 text-rose-600 border border-rose-500/20"
		case "LOGIN": return "bg-purple-500/10 text-purple-600 border border-purple-500/20"
		case "LOGOUT": return "bg-slate-500/10 text-slate-600 border border-slate-500/20"
		default: return "bg-muted text-muted-foreground"
	}
}

export default function SuperadminDashboardPage() {
	const [mounted, setMounted] = useState(false)

	useEffect(() => {
		setMounted(true)
	}, [])

	const items = SEED_ITEMS
	const batches = SEED_BATCHES
	const movements = SEED_MOVEMENTS
	const auditLogs = SEED_AUDIT_LOGS

	const metrics = useMemo(() => {
		const activeItems = items.filter(i => i.lifecycleStatus === "Active")
		const totalValue = activeItems.reduce((sum, i) => sum + i.quantity * i.unitCost, 0)
		const totalItems = items.length
		const lowStock = activeItems.filter(i => i.stockStatus === "Low Stock").length
		const outOfStock = activeItems.filter(i => i.stockStatus === "Out of Stock").length
		const totalBatches = batches.length
		const nearExpiry = batches.filter(b => b.status === "Near Expiry").length
		const expired = batches.filter(b => b.status === "Expired").length
		return { totalValue, totalItems, lowStock, outOfStock, totalBatches, nearExpiry, expired }
	}, [items, batches])

	const movementsData = useMemo(() => {
		const months = [
			{ label: "Jan 2026", num: "01" },
			{ label: "Feb 2026", num: "02" },
			{ label: "Mar 2026", num: "03" },
		]
		return months.map(({ label, num }) => {
			const monthMovs = movements.filter(m => {
				const parts = m.date.split("-")
				const month = parts.length === 3 ? parts[1] : parts[0]
				return month === num
			})
			return {
				month: label,
				receipts: monthMovs.filter(m => ["IAR"].includes(m.documentType)).reduce((sum, m) => sum + m.quantity, 0),
				issues: monthMovs.filter(m => ["RIS", "ICS", "PAR"].includes(m.documentType)).reduce((sum, m) => sum + m.quantity, 0),
				adjustments: monthMovs.filter(m => m.documentType === "Adjustment").reduce((sum, m) => sum + m.quantity, 0),
			}
		})
	}, [movements])

	return (
		<div className="flex flex-1 flex-col gap-5 px-4 pb-6 pt-2 md:px-6 md:pb-7 lg:px-7">
			<div className="flex flex-col gap-1.5">
				<h1 className="text-2xl font-bold tracking-tight">Superadmin Dashboard</h1>
				<p className="text-sm text-muted-foreground">Monitor system-wide inventory metrics and analytics</p>
			</div>

			<div className="grid gap-4 lg:grid-cols-[1fr_340px]">
				<div className="space-y-4">
					<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
						<MetricCard
							label="Total Value"
							value={`₱${metrics.totalValue.toLocaleString("en-PH", { maximumFractionDigits: 0 })}`}
							icon={<HugeiconsIcon icon={TrendingUp} className="size-5" />}
							trend="+12.5%"
							trendUp
						/>
						<MetricCard
							label="Total Items"
							value={metrics.totalItems}
							icon={<HugeiconsIcon icon={PackageIcon} className="size-5" />}
							trend="+8 items"
							trendUp
						/>
						<MetricCard
							label="Low Stock"
							value={metrics.lowStock}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
							trend={metrics.lowStock > 5 ? "Needs attention" : "Under control"}
							trendUp={metrics.lowStock <= 5}
						/>
						<MetricCard
							label="Out of Stock"
							value={metrics.outOfStock}
							icon={<HugeiconsIcon icon={Alert02Icon} className="size-5" />}
							trend={metrics.outOfStock > 0 ? "Requires restocking" : "All stocked"}
							trendUp={metrics.outOfStock === 0}
						/>
					</div>

					<Card className="overflow-hidden">
						<CardHeader className="pb-2">
							<CardTitle className="flex items-center gap-2 text-base">
								<svg className="size-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
									<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
								</svg>
								Stock Movements
							</CardTitle>
						</CardHeader>
						<CardContent>
							<Chart
								type="bar"
								height={280}
								series={[
									{ name: "Receipts (IAR)", data: movementsData.map(m => m.receipts) },
									{ name: "Issues (RIS/ICS/PAR)", data: movementsData.map(m => m.issues) },
									{ name: "Adjustments", data: movementsData.map(m => m.adjustments) },
								]}
								options={{
									chart: {
										toolbar: { show: false },
										zoom: { enabled: false },
										fontFamily: "inherit",
										foreColor: "hsl(var(--muted-foreground))",
									},
									colors: [CHART_COLORS.emerald, CHART_COLORS.rose, CHART_COLORS.amber],
									grid: {
										show: true,
										borderColor: "#e5e7eb",
										strokeDashArray: 4,
										xaxis: { lines: { show: false } },
										yaxis: { lines: { show: true } },
										padding: { top: 0, right: 10, bottom: 0, left: 10 },
									},
									xaxis: {
										axisBorder: { show: false },
										axisTicks: { show: false },
										categories: movementsData.map(m => m.month),
									},
									yaxis: {
										title: { text: "Quantity", style: { fontSize: "12px" } },
										tickAmount: 6,
										labels: { style: { fontSize: "11px" } },
									},
									plotOptions: {
										bar: {
											borderRadius: 4,
											columnWidth: "50%",
										},
									},
									dataLabels: { enabled: false },
									stroke: {
										curve: "smooth",
										width: 2,
									},
									tooltip: {
										theme: "light",
										style: { fontSize: "12px" },
									},
									legend: {
										fontSize: "12px",
										labels: { useSeriesColors: false },
									},
								}}
							/>
						</CardContent>
					</Card>

					<RecentTransactionsCard transactions={movements.slice(0, 6)} />
				</div>

				<div className="space-y-4">
					<DonutCard
						title="Stock Status"
						icon={<HugeiconsIcon icon={PackageIcon} className="size-5 text-primary" />}
						series={[
							items.filter(i => i.stockStatus === "In Stock" && i.lifecycleStatus === "Active").length,
							items.filter(i => i.stockStatus === "Low Stock" && i.lifecycleStatus === "Active").length,
							items.filter(i => i.stockStatus === "Out of Stock" && i.lifecycleStatus === "Active").length,
						]}
						labels={["In Stock", "Low Stock", "Out of Stock"]}
						colors={[CHART_COLORS.emerald, CHART_COLORS.amber, CHART_COLORS.rose]}
					/>

					<DonutCard
						title="Batch Status"
						icon={<HugeiconsIcon icon={Alert02Icon} className="size-5 text-primary" />}
						series={[
							batches.filter(b => b.status === "Healthy").length,
							batches.filter(b => b.status === "Near Expiry").length,
							batches.filter(b => b.status === "Expired").length,
						]}
						labels={["Healthy", "Near Expiry", "Expired"]}
						colors={[CHART_COLORS.emerald, CHART_COLORS.amber, CHART_COLORS.rose]}
					/>

					<Card className="overflow-hidden">
						<CardHeader className="pb-2">
							<CardTitle className="flex items-center gap-2 text-base">
								<HugeiconsIcon icon={Activity02Icon} className="size-5 text-primary" />
								Recent Activity
							</CardTitle>
						</CardHeader>
						<CardContent>
							<div className="space-y-3">
								{auditLogs.slice(0, 6).map(log => (
									<div key={log.id} className="flex items-start gap-3 text-xs">
										<div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
											<HugeiconsIcon icon={UserIcon} className="size-4 text-muted-foreground" />
										</div>
										<div className="min-w-0 flex-1">
											<div className="flex items-center gap-2 flex-wrap">
												<span className={cn("rounded px-1.5 py-0.5 font-semibold text-[10px]", getActionBadgeClass(log.action))}>
													{log.action}
												</span>
												<span className="text-xs font-medium text-muted-foreground">{log.module}</span>
											</div>
											<p className="mt-0.5 truncate text-muted-foreground leading-relaxed">{log.details}</p>
											<p className="mt-0.5 text-[10px] text-muted-foreground">
												{log.user} • {log.timestamp}
											</p>
										</div>
									</div>
								))}
							</div>
						</CardContent>
					</Card>
				</div>
			</div>
		</div>
	)
}
