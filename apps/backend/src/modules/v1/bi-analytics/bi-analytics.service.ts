import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	backupJobs,
	biAnnotations,
	biDashboardWidgets,
	biKpiDefinitions,
	billingCollections,
	billingRecords,
	birReportRuns,
	branches,
	customers,
	expenditureReportLineItems,
	expenditureReportRecords,
	fundReleaseLineItems,
	fundReleaseRecords,
	glJournalEntries,
	posTerminals,
	productsServices,
	reconciliationSessions,
	refundTransactions,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	setupChecklist,
	treasuryBankAccounts,
	treasuryBankTransactions,
	users,
	zReadings,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type BiDashboardOutput = V1Outputs["biDashboard"]["get"]
type BiWidgetOutput = V1Outputs["biDashboardWidgets"]["list"][number]
type BiKpiOutput = V1Outputs["biKpis"]["list"][number]
type BiAnnotationOutput = V1Outputs["biAnnotations"]["list"][number]

type BiDashboardInput = NonNullable<V1Inputs["biDashboard"]["get"]>
type BiDashboardExportInput = V1Inputs["biDashboard"]["export"]
type BiWidgetListInput = NonNullable<V1Inputs["biDashboardWidgets"]["list"]>
type BiWidgetCreateInput = V1Inputs["biDashboardWidgets"]["create"]
type BiWidgetUpdateInput = V1Inputs["biDashboardWidgets"]["update"]
type BiKpiListInput = NonNullable<V1Inputs["biKpis"]["list"]>
type BiKpiCreateInput = V1Inputs["biKpis"]["create"]
type BiKpiUpdateInput = V1Inputs["biKpis"]["update"]
type BiAnnotationListInput = NonNullable<V1Inputs["biAnnotations"]["list"]>
type BiAnnotationCreateInput = V1Inputs["biAnnotations"]["create"]
type BiAnnotationUpdateInput = V1Inputs["biAnnotations"]["update"]

type BiWidgetRow = typeof biDashboardWidgets.$inferSelect
type BiKpiRow = typeof biKpiDefinitions.$inferSelect
type BiAnnotationRow = typeof biAnnotations.$inferSelect
type FinanceRecordRow = typeof expenditureReportRecords.$inferSelect
type FundReleaseLineRow = typeof fundReleaseLineItems.$inferSelect
type ExpenditureLineRow = typeof expenditureReportLineItems.$inferSelect
type UserRow = typeof users.$inferSelect
type BranchRow = typeof branches.$inferSelect
type PosTerminalRow = typeof posTerminals.$inferSelect
type CustomerRow = typeof customers.$inferSelect
type ProductServiceRow = typeof productsServices.$inferSelect
type SalesInvoiceRow = typeof salesInvoices.$inferSelect

type KpiMetricType = BiKpiOutput["metricType"]
type KpiStatus = BiKpiOutput["status"]
type WidgetType = BiWidgetOutput["widgetType"]
type HealthStatus = BiDashboardOutput["financialHealth"]["status"]
type ForecastConfidence = BiDashboardOutput["forecast"]["confidence"]
type DashboardFilterEcho = BiDashboardOutput["filters"]
type ExecutiveMetricOutput = BiDashboardOutput["executiveMetrics"][number]
type DrillDownOutput = ExecutiveMetricOutput["drillDown"]

type MonthlyTrendPoint = {
	month: string
	label: string
	revenueAmount: number
	expenditureAmount: number
	collectionAmount: number
	netCashAmount: number
	salesAmount: number
	vatAmount: number
	refundAmount: number
	discountAmount: number
	paymentAmount: number
	cashVarianceAmount: number
}

type ForecastPoint = {
	month: string
	label: string
	projectedRevenue: number
	projectedExpenditure: number
	projectedCollections: number
	projectedNetCash: number
}

type AnalyticsSnapshot = {
	generatedAt: string
	fiscalYear: string
	totals: {
		approvedBudget: number
		releasedFunds: number
		utilizedFunds: number
		revenueCollected: number
		billedAmount: number
		collectedAmount: number
		totalBankBalance: number
		availableBalance: number
		transactionCount: number
		averageSale: number
		taxAmount: number
		marginAmount: number
		arExposure: number
		apExposure: number
		refundAmount: number
		discountAmount: number
		complianceRate: number
	}
	indicators: {
		budgetUtilizationRate: number
		releaseUtilizationRate: number
		collectionEfficiencyRate: number
		revenueCoverageRate: number
		bankReconciliationRate: number
		cashRunwayMonths: number
	}
	executiveMetrics: ExecutiveMetricOutput[]
	monthlyTrend: MonthlyTrendPoint[]
	departmentPerformance: Array<{
		departmentName: string
		budgetAmount: number
		actualAmount: number
		varianceAmount: number
		utilizationRate: number
	}>
	fundSourceBreakdown: Array<{
		fundSource: string
		releasedAmount: number
		utilizedAmount: number
		availableAmount: number
	}>
	financialHealth: {
		score: number
		status: HealthStatus
		summary: string
		signals: BiDashboardOutput["financialHealth"]["signals"]
	}
	forecast: {
		horizonMonths: number
		projectedRevenue: number
		projectedExpenditure: number
		projectedCollections: number
		projectedEndingCash: number
		confidence: ForecastConfidence
		isAvailable: boolean
		insufficientReason: string | null
		assumptions: string[]
		monthlyProjection: ForecastPoint[]
	}
}

type AnalyticsFilters = DashboardFilterEcho

type UserNameRow = Pick<
	UserRow,
	"id" | "fullname" | "name" | "firstname" | "lastname" | "username" | "email"
>

type DefaultWidgetTemplate = {
	widgetType: WidgetType
	title: string
	config: Record<string, string | number | boolean | null>
	positionOrder: number
}

type DefaultKpiTemplate = {
	name: string
	metricType: KpiMetricType
	targetValue: string
	unit: string
	description: string
}

const APPROVED_FINANCE_STATUSES = new Set(["Approved", "Released", "Audited"])
const PENDING_RELEASE_STATUSES = new Set(["Draft", "For Review", "Approved"])
const ACTIVE_BANK_ACCOUNT_STATUS = "Active"
const DEFAULT_FORECAST_HORIZON = 3

const DEFAULT_WIDGETS: DefaultWidgetTemplate[] = [
	{
		widgetType: "summary",
		title: "Approved Budget",
		config: { metricKey: "approvedBudget" },
		positionOrder: 1,
	},
	{
		widgetType: "summary",
		title: "Collection Efficiency",
		config: { metricKey: "collectionEfficiencyRate" },
		positionOrder: 2,
	},
	{
		widgetType: "health",
		title: "Financial Health Score",
		config: { metricKey: "healthScore" },
		positionOrder: 3,
	},
	{
		widgetType: "forecast",
		title: "Projected Ending Cash",
		config: { metricKey: "projectedEndingCash" },
		positionOrder: 4,
	},
	{
		widgetType: "kpi-monitor",
		title: "KPI Monitor",
		config: { metricKey: "onTrackKpis" },
		positionOrder: 5,
	},
]

const DEFAULT_KPIS: DefaultKpiTemplate[] = [
	{
		name: "Budget Utilization",
		metricType: "budget-utilization",
		targetValue: "85",
		unit: "%",
		description: "Tracks utilized expenditure against the approved budget envelope.",
	},
	{
		name: "Release Utilization",
		metricType: "release-utilization",
		targetValue: "85",
		unit: "%",
		description: "Measures how much of released funds are already utilized.",
	},
	{
		name: "Collection Efficiency",
		metricType: "collection-efficiency",
		targetValue: "90",
		unit: "%",
		description: "Compares billed amounts against realized collections.",
	},
	{
		name: "Revenue Coverage",
		metricType: "revenue-coverage",
		targetValue: "100",
		unit: "%",
		description: "Checks whether recognized revenue covers actual expenditure.",
	},
	{
		name: "Bank Reconciliation",
		metricType: "bank-reconciliation",
		targetValue: "95",
		unit: "%",
		description: "Monitors how much of the treasury movement set is already reconciled.",
	},
	{
		name: "Cash Runway",
		metricType: "cash-runway",
		targetValue: "3",
		unit: "months",
		description: "Projects how many months current available cash can cover average expenditure.",
	},
]

function resolveFiscalYear(fiscalYear?: string | null) {
	const trimmed = fiscalYear?.trim()
	return trimmed && trimmed.length > 0 ? trimmed : String(new Date().getFullYear())
}

function normalizeDashboardFilters(input: BiDashboardInput): AnalyticsFilters {
	return {
		fiscalYear: resolveFiscalYear(input.fiscalYear),
		dateFrom: input.dateFrom?.trim() || null,
		dateTo: input.dateTo?.trim() || null,
		branch: input.branch?.trim() || null,
		branchId: input.branchId ?? null,
		terminal: input.terminal?.trim() || null,
		terminalId: input.terminalId ?? null,
		customerType: input.customerType?.trim() || null,
		productCategory: input.productCategory?.trim() || null,
		paymentMethod: input.paymentMethod?.trim() || null,
	}
}

function parseFilterDate(value: string | null, endOfDay = false) {
	if (!value) return null
	const parsed = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`)
	return Number.isNaN(parsed.getTime()) ? null : parsed
}

function isWithinDateRange(value: Date | null | undefined, filters: AnalyticsFilters) {
	if (!value) return true
	const start = parseFilterDate(filters.dateFrom)
	const end = parseFilterDate(filters.dateTo, true)
	if (start && value < start) return false
	if (end && value > end) return false
	return true
}

function validateDashboardDateRange(filters: AnalyticsFilters) {
	const startDate = parseFilterDate(filters.dateFrom)
	const endDate = parseFilterDate(filters.dateTo, true)
	if (startDate && endDate && startDate > endDate) {
		throw new BadRequestException("Date range is invalid.")
	}
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoney(value: number) {
	return value.toFixed(2)
}

function toPercent(numerator: number, denominator: number) {
	if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return 0
	return Number(((numerator / denominator) * 100).toFixed(2))
}

function round(value: number, digits = 2) {
	return Number(value.toFixed(digits))
}

function addMonths(date: Date, count: number) {
	const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1))
	return next
}

function getMonthKey(date: Date) {
	return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

function getMonthLabel(monthKey: string) {
	const [year, month] = monthKey.split("-")
	const monthIndex = Number(month ?? 1) - 1
	const date = new Date(Date.UTC(Number(year ?? 1970), monthIndex, 1))
	return date.toLocaleDateString("en-PH", {
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	})
}

function resolveLifecycleDate(row: {
	releasedAt?: Date | null
	approvedAt?: Date | null
	submittedAt?: Date | null
	collectionDate?: Date | null
	dueDate?: Date | null
	transactionDate?: Date | null
	createdAt?: Date | null
}) {
	return (
		row.collectionDate ??
		row.transactionDate ??
		row.releasedAt ??
		row.approvedAt ??
		row.submittedAt ??
		row.dueDate ??
		row.createdAt ??
		null
	)
}

function getYearFromDate(value: Date | null | undefined) {
	return value ? String(value.getUTCFullYear()) : null
}

function formatMetricValue(value: number, unit?: string | null) {
	if (unit === "%") return `${round(value)}%`
	if (unit === "months") return `${round(value)} months`
	return toMoney(value)
}

function displayUserName(user: UserNameRow | undefined) {
	if (!user) return "Unknown user"
	if (user.fullname?.trim()) return user.fullname.trim()
	const fullName = `${user.firstname ?? ""} ${user.lastname ?? ""}`.trim()
	if (fullName) return fullName
	if (user.name?.trim()) return user.name.trim()
	if (user.username?.trim()) return user.username.trim()
	if (user.email?.trim()) return user.email.trim()
	return user.id
}

function toWidgetConfigRecord(
	value: Record<string, unknown> | null | undefined
): BiWidgetOutput["config"] {
	const normalized: BiWidgetOutput["config"] = {}

	if (!value) return normalized

	for (const [key, entry] of Object.entries(value)) {
		if (
			typeof entry === "string" ||
			typeof entry === "number" ||
			typeof entry === "boolean" ||
			entry === null
		) {
			normalized[key] = entry
			continue
		}

		if (typeof entry === "undefined") {
			continue
		}

		normalized[key] = JSON.stringify(entry)
	}

	return normalized
}

function normalizeToken(value: string | null | undefined) {
	return (
		value
			?.trim()
			.toLowerCase()
			.replace(/[\s-]+/g, "_") ?? ""
	)
}

function resolveBranchIds(
	filters: AnalyticsFilters,
	branchRows: BranchRow[],
	terminalRows: PosTerminalRow[]
) {
	const ids = new Set<number>()
	const branch = normalizeToken(filters.branch)
	if (filters.branchId) ids.add(filters.branchId)
	if (filters.terminalId) {
		const terminal = terminalRows.find(row => row.id === filters.terminalId)
		if (terminal) ids.add(terminal.branchId)
	}
	for (const row of branchRows) {
		if (filters.branchId && row.id === filters.branchId) ids.add(row.id)
		if (
			branch &&
			[row.name, row.code, row.branchType ?? ""].some(value => normalizeToken(value) === branch)
		) {
			ids.add(row.id)
		}
	}
	return ids
}

function resolveTerminalIds(
	filters: AnalyticsFilters,
	terminalRows: PosTerminalRow[],
	branchIds: Set<number>
) {
	const ids = new Set<number>()
	const terminal = normalizeToken(filters.terminal)
	if (filters.terminalId) ids.add(filters.terminalId)
	if (!filters.terminalId && branchIds.size > 0) {
		for (const row of terminalRows) {
			if (branchIds.has(row.branchId)) ids.add(row.id)
		}
	}
	if (terminal) {
		for (const row of terminalRows) {
			if (
				[row.terminalCode, row.machineIdentificationNo, row.serialNo].some(
					value => normalizeToken(value) === terminal
				)
			) {
				ids.add(row.id)
			}
		}
	}
	return ids
}

function resolveCustomerIds(filters: AnalyticsFilters, customerRows: CustomerRow[]) {
	const customerType = normalizeToken(filters.customerType)
	if (!customerType) return new Set<number>()
	return new Set(
		customerRows.filter(row => normalizeToken(row.type) === customerType).map(row => row.id)
	)
}

function resolveProductIds(filters: AnalyticsFilters, productRows: ProductServiceRow[]) {
	const category = normalizeToken(filters.productCategory)
	if (!category) return new Set<number>()
	return new Set(
		productRows
			.filter(
				row =>
					normalizeToken(row.type) === category ||
					normalizeToken(row.name).includes(category) ||
					normalizeToken(row.description).includes(category)
			)
			.map(row => row.id)
	)
}

function matchesSalesInvoiceFilters(
	row: SalesInvoiceRow,
	filters: AnalyticsFilters,
	branchIds: Set<number>,
	terminalIds: Set<number>,
	customerIds: Set<number>
) {
	const status = normalizeToken(row.status)
	if (status === "draft" || status === "voided" || status === "cancelled") return false
	if (getYearFromDate(row.transactionDate) !== filters.fiscalYear) return false
	if (!isWithinDateRange(row.transactionDate, filters)) return false
	if (branchIds.size > 0 && (!row.branchId || !branchIds.has(row.branchId))) return false
	if (terminalIds.size > 0 && (!row.terminalId || !terminalIds.has(row.terminalId))) return false
	if (customerIds.size > 0 && (!row.customerId || !customerIds.has(row.customerId))) return false
	return true
}

function buildDrillDown(
	href: string,
	sourceModule: string,
	label: string,
	filters: AnalyticsFilters
): DrillDownOutput {
	const drillFilters: DrillDownOutput["filters"] = {
		fiscalYear: filters.fiscalYear,
		dateFrom: filters.dateFrom,
		dateTo: filters.dateTo,
		branch: filters.branch,
		branchId: filters.branchId,
		terminal: filters.terminal,
		terminalId: filters.terminalId,
		customerType: filters.customerType,
		productCategory: filters.productCategory,
		paymentMethod: filters.paymentMethod,
	}
	const params = new URLSearchParams()
	for (const [key, value] of Object.entries(drillFilters)) {
		if (value === null || typeof value === "undefined" || String(value).trim() === "") continue
		params.set(key, String(value))
	}
	const queryString = params.toString()
	return {
		href: queryString ? `${href}?${queryString}` : href,
		label,
		sourceModule,
		filters: drillFilters,
	}
}

function buildExecutiveMetrics(input: {
	filters: AnalyticsFilters
	totals: {
		revenueCollected: number
		transactionCount: number
		averageSale: number
		taxAmount: number
		marginAmount: number
		arExposure: number
		apExposure: number
		availableBalance: number
		refundAmount: number
		discountAmount: number
		complianceRate: number
	}
}): ExecutiveMetricOutput[] {
	const { filters, totals } = input
	return [
		{
			key: "revenue",
			label: "Revenue",
			value: toMoney(totals.revenueCollected),
			displayValue: toMoney(totals.revenueCollected),
			unit: "PHP",
			status: "live",
			detail: "Recognized revenue collections for the selected reporting context.",
			drillDown: buildDrillDown(
				"/accounting/billing-collections",
				"Billing & Collections",
				"Revenue",
				filters
			),
		},
		{
			key: "transactionCount",
			label: "Transaction Count",
			value: toMoney(totals.transactionCount),
			displayValue: String(totals.transactionCount),
			unit: "count",
			status: "live",
			detail: "Posted POS sales invoices matching the selected operational filters.",
			drillDown: buildDrillDown(
				"/accounting/sales-invoice-official-receipt",
				"Sales Invoice / Official Receipt",
				"Transactions",
				filters
			),
		},
		{
			key: "averageSale",
			label: "Average Sale",
			value: toMoney(totals.averageSale),
			displayValue: toMoney(totals.averageSale),
			unit: "PHP",
			status: totals.transactionCount > 0 ? "live" : "insufficient-data",
			detail: "Average POS net sale per posted transaction.",
			drillDown: buildDrillDown(
				"/accounting/sales-invoice-official-receipt",
				"Sales Invoice / Official Receipt",
				"Average Sale",
				filters
			),
		},
		{
			key: "tax",
			label: "Tax",
			value: toMoney(totals.taxAmount),
			displayValue: toMoney(totals.taxAmount),
			unit: "PHP",
			status: "live",
			detail: "Output VAT from POS invoices in the selected period.",
			drillDown: buildDrillDown("/accounting/tax-management", "Tax Management", "Tax", filters),
		},
		{
			key: "margin",
			label: "Margin",
			value: toMoney(totals.marginAmount),
			displayValue: toMoney(totals.marginAmount),
			unit: "PHP",
			status: "live",
			detail: "Net sales less known product cost, refunds, and discounts.",
			drillDown: buildDrillDown("/accounting/general-ledger", "General Ledger", "Margin", filters),
		},
		{
			key: "ar",
			label: "AR",
			value: toMoney(totals.arExposure),
			displayValue: toMoney(totals.arExposure),
			unit: "PHP",
			status: "live",
			detail: "Billing exposure not yet collected.",
			drillDown: buildDrillDown(
				"/accounting/accounts-receivable",
				"Accounts Receivable",
				"AR",
				filters
			),
		},
		{
			key: "ap",
			label: "AP",
			value: toMoney(totals.apExposure),
			displayValue: toMoney(totals.apExposure),
			unit: "PHP",
			status: "live",
			detail: "Pending expenditure obligations awaiting completion or liquidation.",
			drillDown: buildDrillDown("/accounting/accounts-payable", "Accounts Payable", "AP", filters),
		},
		{
			key: "cash",
			label: "Cash",
			value: toMoney(totals.availableBalance),
			displayValue: toMoney(totals.availableBalance),
			unit: "PHP",
			status: "live",
			detail: "Available treasury balance after pending releases.",
			drillDown: buildDrillDown("/accounting/treasury", "Treasury", "Cash", filters),
		},
		{
			key: "refund",
			label: "Refund",
			value: toMoney(totals.refundAmount),
			displayValue: toMoney(totals.refundAmount),
			unit: "PHP",
			status: "live",
			detail: "Refunds processed against matching POS sales.",
			drillDown: buildDrillDown(
				"/accounting/refund-transactions",
				"Refund Transactions",
				"Refunds",
				filters
			),
		},
		{
			key: "discount",
			label: "Discount",
			value: toMoney(totals.discountAmount),
			displayValue: toMoney(totals.discountAmount),
			unit: "PHP",
			status: "live",
			detail: "Discounts granted against matching POS sales.",
			drillDown: buildDrillDown("/accounting/discounts", "Discounts", "Discounts", filters),
		},
		{
			key: "compliance",
			label: "Compliance",
			value: toMoney(totals.complianceRate),
			displayValue: `${round(totals.complianceRate)}%`,
			unit: "%",
			status: "live",
			detail:
				"Composite completion rate across setup, posting, reconciliation, backup, BIR, and Z Reading controls.",
			drillDown: buildDrillDown("/accounting/audit-trail", "Audit Trail", "Compliance", filters),
		},
	]
}

function apExposureFromExpenditures(
	rows: Array<{ status: string; totalAmount: string | number | null }>
) {
	return rows
		.filter(row => !["Audited", "Released"].includes(row.status))
		.reduce((sum, row) => sum + toNumber(row.totalAmount), 0)
}

function completionScore(done: number, total: number) {
	if (total <= 0) return 100
	return Math.min(100, Math.max(0, (done / total) * 100))
}

function buildComplianceRate(input: {
	setupRows: Array<{ status: string }>
	glJournalRows: Array<{ status: string; fiscalYear: string | null }>
	reconciliationRows: Array<{ status: string; period: string }>
	backupRows: Array<{ status: string; createdAt: Date }>
	zReadingRows: Array<{ status: string; businessDate: Date; branchId: number; terminalId: number }>
	birReportRows: Array<{ status: string; periodStart: Date; branchId: number | null }>
	fiscalYear: string
	filters: AnalyticsFilters
}) {
	const setupScore = completionScore(
		input.setupRows.filter(row => row.status === "complete").length,
		input.setupRows.length
	)
	const fiscalJournals = input.glJournalRows.filter(row => row.fiscalYear === input.fiscalYear)
	const journalScore = completionScore(
		fiscalJournals.filter(row => row.status === "Posted").length,
		fiscalJournals.length
	)
	const reconciliationScore = completionScore(
		input.reconciliationRows.filter(row => row.status === "Closed").length,
		input.reconciliationRows.length
	)
	const fiscalBackups = input.backupRows.filter(
		row =>
			getYearFromDate(row.createdAt) === input.fiscalYear &&
			isWithinDateRange(row.createdAt, input.filters)
	)
	const backupScore = completionScore(
		fiscalBackups.filter(row => row.status === "completed").length,
		fiscalBackups.length
	)
	const fiscalZReadings = input.zReadingRows.filter(
		row =>
			getYearFromDate(row.businessDate) === input.fiscalYear &&
			isWithinDateRange(row.businessDate, input.filters) &&
			(!input.filters.branchId || row.branchId === input.filters.branchId) &&
			(!input.filters.terminalId || row.terminalId === input.filters.terminalId)
	)
	const zReadingScore = completionScore(
		fiscalZReadings.filter(row => ["generated", "submitted"].includes(row.status)).length,
		fiscalZReadings.length
	)
	const fiscalBirReports = input.birReportRows.filter(
		row =>
			getYearFromDate(row.periodStart) === input.fiscalYear &&
			isWithinDateRange(row.periodStart, input.filters) &&
			(!input.filters.branchId || row.branchId === input.filters.branchId)
	)
	const birScore = completionScore(
		fiscalBirReports.filter(row => ["generated", "submitted"].includes(row.status)).length,
		fiscalBirReports.length
	)
	return round(
		(setupScore + journalScore + reconciliationScore + backupScore + zReadingScore + birScore) / 6
	)
}

@Injectable()
export class BiAnalyticsService {
	private readonly db = createDBClient()

	async getDashboard(input: BiDashboardInput, userId: string): Promise<BiDashboardOutput> {
		const filters = normalizeDashboardFilters(input)
		validateDashboardDateRange(filters)
		const fiscalYear = filters.fiscalYear
		const [widgets, kpiSnapshots, recentAnnotations, analytics] = await Promise.all([
			this.listWidgets({ includeInactive: false }, userId),
			this.listKpis({ fiscalYear, isActive: true }),
			this.listAnnotations({ limit: 6 }),
			this.buildAnalyticsSnapshot(filters),
		])

		return {
			generatedAt: analytics.generatedAt,
			fiscalYear: analytics.fiscalYear,
			filters,
			totals: {
				approvedBudget: toMoney(analytics.totals.approvedBudget),
				releasedFunds: toMoney(analytics.totals.releasedFunds),
				utilizedFunds: toMoney(analytics.totals.utilizedFunds),
				revenueCollected: toMoney(analytics.totals.revenueCollected),
				billedAmount: toMoney(analytics.totals.billedAmount),
				collectedAmount: toMoney(analytics.totals.collectedAmount),
				totalBankBalance: toMoney(analytics.totals.totalBankBalance),
				availableBalance: toMoney(analytics.totals.availableBalance),
				transactionCount: analytics.totals.transactionCount,
				averageSale: toMoney(analytics.totals.averageSale),
				taxAmount: toMoney(analytics.totals.taxAmount),
				marginAmount: toMoney(analytics.totals.marginAmount),
				arExposure: toMoney(analytics.totals.arExposure),
				apExposure: toMoney(analytics.totals.apExposure),
				refundAmount: toMoney(analytics.totals.refundAmount),
				discountAmount: toMoney(analytics.totals.discountAmount),
				complianceRate: analytics.totals.complianceRate,
			},
			indicators: analytics.indicators,
			executiveMetrics: analytics.executiveMetrics,
			monthlyTrend: analytics.monthlyTrend.map(point => ({
				month: point.month,
				label: point.label,
				revenueAmount: toMoney(point.revenueAmount),
				expenditureAmount: toMoney(point.expenditureAmount),
				collectionAmount: toMoney(point.collectionAmount),
				netCashAmount: toMoney(point.netCashAmount),
				salesAmount: toMoney(point.salesAmount),
				vatAmount: toMoney(point.vatAmount),
				refundAmount: toMoney(point.refundAmount),
				discountAmount: toMoney(point.discountAmount),
				paymentAmount: toMoney(point.paymentAmount),
				cashVarianceAmount: toMoney(point.cashVarianceAmount),
			})),
			departmentPerformance: analytics.departmentPerformance.map(row => ({
				departmentName: row.departmentName,
				budgetAmount: toMoney(row.budgetAmount),
				actualAmount: toMoney(row.actualAmount),
				varianceAmount: toMoney(row.varianceAmount),
				utilizationRate: row.utilizationRate,
			})),
			fundSourceBreakdown: analytics.fundSourceBreakdown.map(row => ({
				fundSource: row.fundSource,
				releasedAmount: toMoney(row.releasedAmount),
				utilizedAmount: toMoney(row.utilizedAmount),
				availableAmount: toMoney(row.availableAmount),
			})),
			financialHealth: analytics.financialHealth,
			forecast: {
				horizonMonths: analytics.forecast.horizonMonths,
				projectedRevenue: toMoney(analytics.forecast.projectedRevenue),
				projectedExpenditure: toMoney(analytics.forecast.projectedExpenditure),
				projectedCollections: toMoney(analytics.forecast.projectedCollections),
				projectedEndingCash: toMoney(analytics.forecast.projectedEndingCash),
				confidence: analytics.forecast.confidence,
				isAvailable: analytics.forecast.isAvailable,
				insufficientReason: analytics.forecast.insufficientReason,
				assumptions: analytics.forecast.assumptions,
				monthlyProjection: analytics.forecast.monthlyProjection.map(point => ({
					month: point.month,
					label: point.label,
					projectedRevenue: toMoney(point.projectedRevenue),
					projectedExpenditure: toMoney(point.projectedExpenditure),
					projectedCollections: toMoney(point.projectedCollections),
					projectedNetCash: toMoney(point.projectedNetCash),
				})),
			},
			widgets,
			kpiSnapshots,
			recentAnnotations,
		}
	}

	async exportDashboard(input: BiDashboardExportInput, userId: string) {
		const filters = normalizeDashboardFilters(input)
		validateDashboardDateRange(filters)
		const analytics = await this.buildAnalyticsSnapshot(filters)
		const auditEntityId = `bi-dashboard-${filters.fiscalYear}-${input.format}-${Date.now()}`
		const rowCount =
			analytics.executiveMetrics.length +
			analytics.monthlyTrend.length +
			analytics.departmentPerformance.length +
			analytics.fundSourceBreakdown.length +
			analytics.financialHealth.signals.length +
			analytics.forecast.monthlyProjection.length

		await this.recordAudit(userId, "export", "BI Dashboard", auditEntityId, {
			format: input.format,
			filters,
			rowCount,
		})

		return {
			ok: true,
			format: input.format,
			fiscalYear: filters.fiscalYear,
			generatedAt: analytics.generatedAt,
			rowCount,
			filters,
			auditEntityId,
		}
	}

	async listWidgets(input: BiWidgetListInput, userId: string): Promise<BiWidgetOutput[]> {
		const rows = await this.ensureDefaultWidgets(userId)
		const filteredRows = input.includeInactive === false ? rows.filter(row => row.isActive) : rows
		return filteredRows
			.slice()
			.sort((left, right) => left.positionOrder - right.positionOrder || left.id - right.id)
			.map(row => this.mapWidgetRow(row))
	}

	async createWidget(input: BiWidgetCreateInput, userId: string): Promise<BiWidgetOutput> {
		await this.ensureDefaultWidgets(userId)
		const existingRows = await this.db
			.select()
			.from(biDashboardWidgets)
			.where(eq(biDashboardWidgets.userId, userId))
			.orderBy(desc(biDashboardWidgets.positionOrder), desc(biDashboardWidgets.id))
		const nextPosition =
			input.positionOrder ??
			(existingRows[0]?.positionOrder ? existingRows[0].positionOrder + 1 : 1)

		const [created] = await this.db
			.insert(biDashboardWidgets)
			.values({
				userId,
				widgetType: input.widgetType,
				title: input.title.trim(),
				config: input.config ?? {},
				positionOrder: nextPosition,
				isActive: input.isActive ?? true,
			})
			.returning()

		if (!created) {
			throw new BadRequestException("Failed to create BI dashboard widget.")
		}

		await this.recordAudit(userId, "create", "BI Dashboard Widget", String(created.id), {
			title: created.title,
			widgetType: created.widgetType,
		})
		return this.mapWidgetRow(created)
	}

	async updateWidget(input: BiWidgetUpdateInput, userId: string): Promise<BiWidgetOutput> {
		const existing = await this.getOwnedWidgetRow(input.id, userId)
		const [updated] = await this.db
			.update(biDashboardWidgets)
			.set({
				widgetType: input.widgetType,
				title: input.title.trim(),
				config: input.config ?? {},
				positionOrder: input.positionOrder ?? existing.positionOrder,
				isActive: input.isActive ?? existing.isActive,
				updatedAt: new Date(),
			})
			.where(eq(biDashboardWidgets.id, existing.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`BI widget #${input.id} not found.`)
		}

		await this.recordAudit(userId, "update", "BI Dashboard Widget", String(updated.id), {
			title: updated.title,
			widgetType: updated.widgetType,
			isActive: updated.isActive,
		})
		return this.mapWidgetRow(updated)
	}

	async deleteWidget(id: number, userId: string) {
		const existing = await this.getOwnedWidgetRow(id, userId)
		await this.db.delete(biDashboardWidgets).where(eq(biDashboardWidgets.id, existing.id))
		await this.recordAudit(userId, "delete", "BI Dashboard Widget", String(existing.id), {
			title: existing.title,
		})
		return { ok: true, id: existing.id }
	}

	async listKpis(input: BiKpiListInput): Promise<BiKpiOutput[]> {
		const fiscalYear = resolveFiscalYear(input.fiscalYear)
		const [rows, analytics] = await Promise.all([
			this.ensureDefaultKpis(),
			this.buildAnalyticsSnapshot({ ...normalizeDashboardFilters({}), fiscalYear }),
		])
		const filteredRows =
			typeof input.isActive === "boolean"
				? rows.filter(row => row.isActive === input.isActive)
				: rows
		return filteredRows.map(row => this.mapKpiRow(row, analytics))
	}

	async createKpi(input: BiKpiCreateInput, userId?: string): Promise<BiKpiOutput> {
		const name = input.name.trim()
		if (!name) throw new BadRequestException("KPI name is required.")

		const existingRows = await this.db.select().from(biKpiDefinitions)
		if (
			existingRows.some(
				row =>
					row.name.trim().toLowerCase() === name.toLowerCase() &&
					row.metricType === input.metricType
			)
		) {
			throw new BadRequestException("A KPI with the same name and metric type already exists.")
		}

		const [created] = await this.db
			.insert(biKpiDefinitions)
			.values({
				name,
				metricType: input.metricType,
				targetValue: input.targetValue,
				unit: input.unit?.trim() || null,
				description: input.description?.trim() || null,
				isActive: input.isActive ?? true,
			})
			.returning()

		if (!created) {
			throw new BadRequestException("Failed to create BI KPI definition.")
		}

		await this.recordAudit(userId ?? null, "create", "BI KPI Definition", String(created.id), {
			name: created.name,
			metricType: created.metricType,
			targetValue: created.targetValue,
		})
		const analytics = await this.buildAnalyticsSnapshot(normalizeDashboardFilters({}))
		return this.mapKpiRow(created, analytics)
	}

	async updateKpi(input: BiKpiUpdateInput, userId?: string): Promise<BiKpiOutput> {
		const existing = await this.getKpiRow(input.id)
		const name = input.name.trim()
		if (!name) throw new BadRequestException("KPI name is required.")

		const [updated] = await this.db
			.update(biKpiDefinitions)
			.set({
				name,
				metricType: input.metricType,
				targetValue: input.targetValue,
				unit: input.unit?.trim() || null,
				description: input.description?.trim() || null,
				isActive: input.isActive ?? existing.isActive,
				updatedAt: new Date(),
			})
			.where(eq(biKpiDefinitions.id, existing.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`BI KPI #${input.id} not found.`)
		}

		await this.recordAudit(userId ?? null, "update", "BI KPI Definition", String(updated.id), {
			name: updated.name,
			metricType: updated.metricType,
			oldTargetValue: existing.targetValue,
			targetValue: updated.targetValue,
		})
		const analytics = await this.buildAnalyticsSnapshot(normalizeDashboardFilters({}))
		return this.mapKpiRow(updated, analytics)
	}

	async deleteKpi(id: number, userId?: string) {
		const existing = await this.getKpiRow(id)
		await this.db.delete(biKpiDefinitions).where(eq(biKpiDefinitions.id, id))
		await this.recordAudit(userId ?? null, "delete", "BI KPI Definition", String(id), {
			name: existing.name,
			metricType: existing.metricType,
		})
		return { ok: true, id }
	}

	async listAnnotations(input: BiAnnotationListInput): Promise<BiAnnotationOutput[]> {
		const conditions = [
			typeof input.widgetId === "number" ? eq(biAnnotations.widgetId, input.widgetId) : undefined,
			typeof input.kpiId === "number" ? eq(biAnnotations.kpiId, input.kpiId) : undefined,
		].filter(Boolean)

		const rows =
			conditions.length > 0
				? await this.db
						.select()
						.from(biAnnotations)
						.where(and(...conditions))
						.orderBy(desc(biAnnotations.updatedAt), desc(biAnnotations.id))
				: await this.db
						.select()
						.from(biAnnotations)
						.orderBy(desc(biAnnotations.updatedAt), desc(biAnnotations.id))

		const limitedRows = input.limit ? rows.slice(0, input.limit) : rows
		return this.hydrateAnnotations(limitedRows)
	}

	async createAnnotation(
		input: BiAnnotationCreateInput,
		userId: string
	): Promise<BiAnnotationOutput> {
		const comment = input.comment.trim()
		if (!comment) {
			throw new BadRequestException("Annotation comment is required.")
		}

		if (input.widgetId) {
			await this.getWidgetRow(input.widgetId)
		}
		if (input.kpiId) {
			await this.getKpiRow(input.kpiId)
		}

		const [created] = await this.db
			.insert(biAnnotations)
			.values({
				widgetId: input.widgetId ?? null,
				kpiId: input.kpiId ?? null,
				userId,
				comment,
			})
			.returning()

		if (!created) {
			throw new BadRequestException("Failed to create BI annotation.")
		}

		const [annotation] = await this.hydrateAnnotations([created])
		if (!annotation) {
			throw new NotFoundException("Created BI annotation could not be loaded.")
		}
		await this.recordAudit(userId, "create", "BI Annotation", String(created.id), {
			widgetId: created.widgetId,
			kpiId: created.kpiId,
		})
		return annotation
	}

	async updateAnnotation(
		input: BiAnnotationUpdateInput,
		userId: string
	): Promise<BiAnnotationOutput> {
		const existing = await this.getOwnedAnnotationRow(input.id, userId)
		const comment = input.comment.trim()
		if (!comment) {
			throw new BadRequestException("Annotation comment is required.")
		}

		if (input.widgetId) {
			await this.getWidgetRow(input.widgetId)
		}
		if (input.kpiId) {
			await this.getKpiRow(input.kpiId)
		}

		const [updated] = await this.db
			.update(biAnnotations)
			.set({
				widgetId: input.widgetId ?? null,
				kpiId: input.kpiId ?? null,
				comment,
				updatedAt: new Date(),
			})
			.where(eq(biAnnotations.id, existing.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`BI annotation #${input.id} not found.`)
		}

		const [annotation] = await this.hydrateAnnotations([updated])
		if (!annotation) {
			throw new NotFoundException(`BI annotation #${input.id} not found.`)
		}
		await this.recordAudit(userId, "update", "BI Annotation", String(updated.id), {
			widgetId: updated.widgetId,
			kpiId: updated.kpiId,
		})
		return annotation
	}

	async deleteAnnotation(id: number, userId: string) {
		const existing = await this.getOwnedAnnotationRow(id, userId)
		await this.db.delete(biAnnotations).where(eq(biAnnotations.id, existing.id))
		await this.recordAudit(userId, "delete", "BI Annotation", String(existing.id), {
			widgetId: existing.widgetId,
			kpiId: existing.kpiId,
		})
		return { ok: true, id: existing.id }
	}

	private async buildAnalyticsSnapshot(filters: AnalyticsFilters): Promise<AnalyticsSnapshot> {
		const fiscalYear = filters.fiscalYear
		const [
			budgetProposalRows,
			budgetAllocationRows,
			fundReleaseRows,
			revenueRows,
			expenditureRows,
			billingRows,
			collectionRows,
			bankAccountRows,
			bankTransactionRows,
			branchRows,
			terminalRows,
			customerRows,
			productRows,
			salesInvoiceRows,
			salesInvoiceLineRows,
			salesPaymentRows,
			salesDiscountRows,
			refundRows,
			setupRows,
			glJournalRows,
			reconciliationRows,
			backupRows,
			zReadingRows,
			birReportRows,
		] = await Promise.all([
			Promise.resolve([] as FinanceRecordRow[]),
			Promise.resolve([] as FinanceRecordRow[]),
			this.db
				.select()
				.from(fundReleaseRecords)
				.where(eq(fundReleaseRecords.fiscalYear, fiscalYear)),
			Promise.resolve([] as FinanceRecordRow[]),
			this.db
				.select()
				.from(expenditureReportRecords)
				.where(eq(expenditureReportRecords.fiscalYear, fiscalYear)),
			this.db.select().from(billingRecords),
			this.db.select().from(billingCollections),
			this.db.select().from(treasuryBankAccounts),
			this.db.select().from(treasuryBankTransactions),
			this.db.select().from(branches),
			this.db.select().from(posTerminals),
			this.db.select().from(customers),
			this.db.select().from(productsServices),
			this.db.select().from(salesInvoices),
			this.db.select().from(salesInvoiceLines),
			this.db.select().from(salesPayments),
			this.db.select().from(salesDiscounts),
			this.db.select().from(refundTransactions),
			this.db.select().from(setupChecklist),
			this.db.select().from(glJournalEntries),
			this.db.select().from(reconciliationSessions),
			this.db.select().from(backupJobs),
			this.db.select().from(zReadings),
			this.db.select().from(birReportRuns),
		])

		const branchIds = resolveBranchIds(filters, branchRows, terminalRows)
		const terminalIds = resolveTerminalIds(filters, terminalRows, branchIds)
		const customerIds = resolveCustomerIds(filters, customerRows)
		const productIds = resolveProductIds(filters, productRows)
		const paymentMethod = normalizeToken(filters.paymentMethod)

		const salesInvoiceById = new Map(salesInvoiceRows.map(row => [row.id, row] as const))

		const filteredSalesRows = salesInvoiceRows.filter(row =>
			matchesSalesInvoiceFilters(row, filters, branchIds, terminalIds, customerIds)
		)
		const filteredSalesIds = new Set(filteredSalesRows.map(row => row.id))
		const filteredSalesLineRows = salesInvoiceLineRows.filter(row => {
			if (!filteredSalesIds.has(row.salesInvoiceId)) return false
			if (productIds.size === 0) return true
			return typeof row.productServiceId === "number" && productIds.has(row.productServiceId)
		})
		const productScopedSalesIds =
			productIds.size > 0
				? new Set(filteredSalesLineRows.map(row => row.salesInvoiceId))
				: filteredSalesIds
		const scopedSalesRows = filteredSalesRows.filter(row => productScopedSalesIds.has(row.id))
		const scopedSalesIds = new Set(scopedSalesRows.map(row => row.id))
		const filteredSalesPaymentRows = salesPaymentRows.filter(row => {
			if (row.salesInvoiceId === null || !scopedSalesIds.has(row.salesInvoiceId)) return false
			return !paymentMethod || normalizeToken(row.paymentMethod) === paymentMethod
		})
		const paymentScopedSalesIds =
			paymentMethod.length > 0
				? new Set(
						filteredSalesPaymentRows.flatMap(row =>
							row.salesInvoiceId === null ? [] : [row.salesInvoiceId]
						)
					)
				: scopedSalesIds
		const finalSalesRows = scopedSalesRows.filter(row => paymentScopedSalesIds.has(row.id))
		const finalSalesIds = new Set(finalSalesRows.map(row => row.id))
		const finalSalesLineRows = filteredSalesLineRows.filter(row =>
			finalSalesIds.has(row.salesInvoiceId)
		)
		const finalSalesPaymentRows = salesPaymentRows.filter(row => {
			if (row.salesInvoiceId === null || !finalSalesIds.has(row.salesInvoiceId)) return false
			return !paymentMethod || normalizeToken(row.paymentMethod) === paymentMethod
		})
		const finalSalesDiscountRows = salesDiscountRows.filter(row =>
			finalSalesIds.has(row.salesInvoiceId)
		)
		const finalRefundRows = refundRows.filter(row => finalSalesIds.has(row.salesInvoiceId))

		const approvedBudgetProposalRows = budgetProposalRows.filter(
			row =>
				APPROVED_FINANCE_STATUSES.has(row.status) &&
				isWithinDateRange(resolveLifecycleDate(row), filters)
		)
		const approvedBudgetAllocationRows = budgetAllocationRows.filter(
			row =>
				APPROVED_FINANCE_STATUSES.has(row.status) &&
				isWithinDateRange(resolveLifecycleDate(row), filters)
		)
		const budgetRows =
			approvedBudgetAllocationRows.length > 0
				? approvedBudgetAllocationRows
				: approvedBudgetProposalRows
		const approvedFundReleaseRows = fundReleaseRows.filter(
			row =>
				APPROVED_FINANCE_STATUSES.has(row.status) &&
				isWithinDateRange(resolveLifecycleDate(row), filters)
		)
		const approvedRevenueRows = revenueRows.filter(
			row =>
				APPROVED_FINANCE_STATUSES.has(row.status) &&
				isWithinDateRange(resolveLifecycleDate(row), filters)
		)
		const approvedExpenditureRows = expenditureRows.filter(
			row =>
				APPROVED_FINANCE_STATUSES.has(row.status) &&
				isWithinDateRange(resolveLifecycleDate(row), filters)
		)

		const fundReleaseIds = approvedFundReleaseRows.map(row => row.id)
		const expenditureIds = approvedExpenditureRows.map(row => row.id)

		const [fundReleaseLineRows, expenditureLineRows] = await Promise.all([
			fundReleaseIds.length > 0
				? this.db
						.select()
						.from(fundReleaseLineItems)
						.where(inArray(fundReleaseLineItems.recordId, fundReleaseIds))
				: Promise.resolve([] as FundReleaseLineRow[]),
			expenditureIds.length > 0
				? this.db
						.select()
						.from(expenditureReportLineItems)
						.where(inArray(expenditureReportLineItems.recordId, expenditureIds))
				: Promise.resolve([] as ExpenditureLineRow[]),
		])

		const approvedBudget = budgetRows.reduce((sum, row) => sum + toNumber(row.totalAmount), 0)
		const releasedFunds = approvedFundReleaseRows.reduce(
			(sum, row) => sum + toNumber(row.totalAmount),
			0
		)
		const utilizedFunds = approvedExpenditureRows.reduce(
			(sum, row) => sum + toNumber(row.totalAmount),
			0
		)
		const revenueCollected = approvedRevenueRows.reduce(
			(sum, row) => sum + toNumber(row.totalAmount),
			0
		)

		const filteredBillingRows = billingRows.filter(row => {
			if (row.fiscalYear?.trim()) {
				return (
					row.fiscalYear.trim() === fiscalYear &&
					isWithinDateRange(row.dueDate ?? row.createdAt, filters)
				)
			}
			if (getYearFromDate(row.dueDate ?? row.createdAt) !== fiscalYear) return false
			return isWithinDateRange(row.dueDate ?? row.createdAt, filters)
		})
		const billingRecordById = new Map(filteredBillingRows.map(row => [row.id, row] as const))
		const filteredCollectionRows = collectionRows.filter(row => {
			const billingRow = billingRecordById.get(row.billingRecordId)
			if (billingRow) return isWithinDateRange(row.collectionDate ?? row.createdAt, filters)
			return (
				getYearFromDate(row.collectionDate ?? row.createdAt) === fiscalYear &&
				isWithinDateRange(row.collectionDate ?? row.createdAt, filters)
			)
		})
		const billedAmount = filteredBillingRows.reduce(
			(sum, row) => sum + toNumber(row.totalAmount),
			0
		)
		const collectedAmount = filteredCollectionRows.reduce(
			(sum, row) => sum + toNumber(row.amountCollected),
			0
		)

		const activeBankAccounts = bankAccountRows.filter(
			row => row.status === ACTIVE_BANK_ACCOUNT_STATUS
		)
		const totalBankBalance = activeBankAccounts.reduce(
			(sum, row) => sum + toNumber(row.currentBalance),
			0
		)
		const pendingReleaseAmount = fundReleaseRows
			.filter(
				row =>
					PENDING_RELEASE_STATUSES.has(row.status) &&
					isWithinDateRange(resolveLifecycleDate(row), filters)
			)
			.reduce((sum, row) => sum + toNumber(row.totalAmount), 0)
		const availableBalance = Math.max(totalBankBalance - pendingReleaseAmount, 0)

		const fiscalYearTransactions = bankTransactionRows.filter(
			row =>
				getYearFromDate(row.transactionDate) === fiscalYear &&
				isWithinDateRange(row.transactionDate, filters)
		)
		const reconciledTransactionCount = fiscalYearTransactions.filter(row => row.isReconciled).length
		const bankReconciliationRate = toPercent(
			reconciledTransactionCount,
			fiscalYearTransactions.length
		)

		const productById = new Map(productRows.map(row => [row.id, row] as const))
		const transactionCount = finalSalesRows.length
		const salesAmount = finalSalesRows.reduce((sum, row) => sum + toNumber(row.netAmount), 0)
		const taxAmount = finalSalesRows.reduce((sum, row) => sum + toNumber(row.outputVatAmount), 0)
		const paymentAmount = finalSalesPaymentRows.reduce((sum, row) => sum + toNumber(row.amount), 0)
		const discountAmount = finalSalesDiscountRows.reduce(
			(sum, row) => sum + toNumber(row.amount),
			0
		)
		const refundAmount = finalRefundRows.reduce((sum, row) => sum + toNumber(row.refundAmount), 0)
		const averageSale = transactionCount > 0 ? salesAmount / transactionCount : 0
		const productCost = finalSalesLineRows.reduce((sum, row) => {
			const product = row.productServiceId ? productById.get(row.productServiceId) : null
			return sum + toNumber(product?.cost) * toNumber(row.quantity)
		}, 0)
		const marginAmount = salesAmount - productCost - refundAmount - discountAmount
		const arExposure = Math.max(billedAmount - collectedAmount, 0)
		const apExposure = apExposureFromExpenditures(approvedExpenditureRows)
		const cashVarianceAmount = zReadingRows
			.filter(
				row =>
					getYearFromDate(row.businessDate) === fiscalYear &&
					isWithinDateRange(row.businessDate, filters) &&
					(branchIds.size === 0 || branchIds.has(row.branchId)) &&
					(terminalIds.size === 0 || terminalIds.has(row.terminalId))
			)
			.reduce((sum, row) => sum + toNumber(row.cashVariance), 0)
		const complianceRate = buildComplianceRate({
			setupRows,
			glJournalRows,
			reconciliationRows,
			backupRows,
			zReadingRows,
			birReportRows,
			fiscalYear,
			filters,
		})
		const scopedReconciliationRows = reconciliationRows.filter(row =>
			row.period?.includes(fiscalYear)
		)
		const scopedBackupRows = backupRows.filter(
			row =>
				getYearFromDate(row.createdAt) === fiscalYear && isWithinDateRange(row.createdAt, filters)
		)
		const scopedJournalRows = glJournalRows.filter(row => row.fiscalYear === fiscalYear)
		const scopedZReadingRows = zReadingRows.filter(
			row =>
				getYearFromDate(row.businessDate) === fiscalYear &&
				isWithinDateRange(row.businessDate, filters) &&
				(branchIds.size === 0 || branchIds.has(row.branchId)) &&
				(terminalIds.size === 0 || terminalIds.has(row.terminalId))
		)

		const monthlyTrendMap = new Map<string, MonthlyTrendPoint>()
		for (let month = 0; month < 12; month += 1) {
			const key = `${fiscalYear}-${String(month + 1).padStart(2, "0")}`
			monthlyTrendMap.set(key, {
				month: key,
				label: getMonthLabel(key),
				revenueAmount: 0,
				expenditureAmount: 0,
				collectionAmount: 0,
				netCashAmount: 0,
				salesAmount: 0,
				vatAmount: 0,
				refundAmount: 0,
				discountAmount: 0,
				paymentAmount: 0,
				cashVarianceAmount: 0,
			})
		}

		for (const row of approvedRevenueRows) {
			const date = resolveLifecycleDate(row)
			if (!date || getYearFromDate(date) !== fiscalYear) continue
			const month = monthlyTrendMap.get(getMonthKey(date))
			if (!month) continue
			month.revenueAmount += toNumber(row.totalAmount)
		}
		for (const row of approvedExpenditureRows) {
			const date = resolveLifecycleDate(row)
			if (!date || getYearFromDate(date) !== fiscalYear) continue
			const month = monthlyTrendMap.get(getMonthKey(date))
			if (!month) continue
			month.expenditureAmount += toNumber(row.totalAmount)
		}
		for (const row of filteredCollectionRows) {
			const date = resolveLifecycleDate(row)
			if (!date || getYearFromDate(date) !== fiscalYear) continue
			const month = monthlyTrendMap.get(getMonthKey(date))
			if (!month) continue
			month.collectionAmount += toNumber(row.amountCollected)
		}
		for (const row of fiscalYearTransactions) {
			const month = monthlyTrendMap.get(getMonthKey(row.transactionDate))
			if (!month) continue
			month.netCashAmount += toNumber(row.creditAmount) - toNumber(row.debitAmount)
		}
		for (const row of finalSalesRows) {
			const month = monthlyTrendMap.get(getMonthKey(row.transactionDate))
			if (!month) continue
			month.salesAmount += toNumber(row.netAmount)
			month.vatAmount += toNumber(row.outputVatAmount)
		}
		for (const row of finalSalesPaymentRows) {
			if (row.salesInvoiceId === null) continue
			const salesRow = salesInvoiceById.get(row.salesInvoiceId)
			const date = row.receivedAt ?? salesRow?.transactionDate
			if (!date) continue
			const month = monthlyTrendMap.get(getMonthKey(date))
			if (!month) continue
			month.paymentAmount += toNumber(row.amount)
		}
		for (const row of finalSalesDiscountRows) {
			const salesRow = salesInvoiceById.get(row.salesInvoiceId)
			if (!salesRow) continue
			const month = monthlyTrendMap.get(getMonthKey(salesRow.transactionDate))
			if (!month) continue
			month.discountAmount += toNumber(row.amount)
		}
		for (const row of finalRefundRows) {
			const month = monthlyTrendMap.get(getMonthKey(row.refundedAt))
			if (!month) continue
			month.refundAmount += toNumber(row.refundAmount)
		}
		for (const row of zReadingRows) {
			if (
				getYearFromDate(row.businessDate) !== fiscalYear ||
				!isWithinDateRange(row.businessDate, filters) ||
				(branchIds.size > 0 && !branchIds.has(row.branchId)) ||
				(terminalIds.size > 0 && !terminalIds.has(row.terminalId))
			) {
				continue
			}
			const month = monthlyTrendMap.get(getMonthKey(row.businessDate))
			if (!month) continue
			month.cashVarianceAmount += toNumber(row.cashVariance)
		}

		const monthlyTrend = Array.from(monthlyTrendMap.values())
		const monthsWithExpenditure = monthlyTrend.filter(point => point.expenditureAmount > 0).length
		const averageMonthlyExpenditure =
			monthsWithExpenditure > 0 ? utilizedFunds / monthsWithExpenditure : utilizedFunds / 12
		const cashRunwayMonths =
			averageMonthlyExpenditure > 0
				? round(availableBalance / averageMonthlyExpenditure)
				: availableBalance > 0
					? 12
					: 0

		const budgetUtilizationRate = toPercent(utilizedFunds, approvedBudget)
		const releaseUtilizationRate = toPercent(utilizedFunds, releasedFunds)
		const collectionEfficiencyRate = toPercent(collectedAmount, billedAmount)
		const revenueCoverageRate = toPercent(revenueCollected, utilizedFunds)

		const departmentBudgetMap = new Map<string, number>()
		for (const row of budgetRows) {
			departmentBudgetMap.set(
				row.departmentName,
				(departmentBudgetMap.get(row.departmentName) ?? 0) + toNumber(row.totalAmount)
			)
		}
		const departmentActualMap = new Map<string, number>()
		for (const row of approvedExpenditureRows) {
			departmentActualMap.set(
				row.departmentName,
				(departmentActualMap.get(row.departmentName) ?? 0) + toNumber(row.totalAmount)
			)
		}
		const departmentNames = new Set([...departmentBudgetMap.keys(), ...departmentActualMap.keys()])
		const departmentPerformance = Array.from(departmentNames)
			.map(departmentName => {
				const budgetAmount = departmentBudgetMap.get(departmentName) ?? 0
				const actualAmount = departmentActualMap.get(departmentName) ?? 0
				return {
					departmentName,
					budgetAmount,
					actualAmount,
					varianceAmount: budgetAmount - actualAmount,
					utilizationRate: toPercent(actualAmount, budgetAmount),
				}
			})
			.sort((left, right) => right.budgetAmount - left.budgetAmount)
			.slice(0, 8)

		const releaseByFundSource = new Map<string, number>()
		for (const row of fundReleaseLineRows) {
			const key = row.fundSource?.trim() || "Unspecified"
			releaseByFundSource.set(key, (releaseByFundSource.get(key) ?? 0) + toNumber(row.amount))
		}
		const utilizationByFundSource = new Map<string, number>()
		for (const row of expenditureLineRows) {
			const key = row.fundSource?.trim() || "Unspecified"
			utilizationByFundSource.set(
				key,
				(utilizationByFundSource.get(key) ?? 0) + toNumber(row.amount)
			)
		}
		const fundSources = new Set([...releaseByFundSource.keys(), ...utilizationByFundSource.keys()])
		const fundSourceBreakdown = Array.from(fundSources)
			.map(fundSource => {
				const releasedAmount = releaseByFundSource.get(fundSource) ?? 0
				const utilizedAmount = utilizationByFundSource.get(fundSource) ?? 0
				return {
					fundSource,
					releasedAmount,
					utilizedAmount,
					availableAmount: releasedAmount - utilizedAmount,
				}
			})
			.sort((left, right) => right.releasedAmount - left.releasedAmount)
			.slice(0, 8)

		const financialHealth = this.buildFinancialHealth({
			budgetUtilizationRate,
			releaseUtilizationRate,
			collectionEfficiencyRate,
			revenueCoverageRate,
			bankReconciliationRate,
			cashRunwayMonths,
			availableBalance,
			arExposure,
			unresolvedReconciliationCount: scopedReconciliationRows.filter(row => row.status !== "Closed")
				.length,
			failedBackupCount: scopedBackupRows.filter(row => row.status === "failed").length,
			missingSetupCount: setupRows.filter(row => row.status !== "complete").length,
			unpostedJournalCount: scopedJournalRows.filter(row => row.status !== "Posted").length,
			incompleteZReadingCount: scopedZReadingRows.filter(
				row => row.status !== "generated" && row.status !== "submitted"
			).length,
			filters,
		})
		const executiveMetrics = buildExecutiveMetrics({
			filters,
			totals: {
				revenueCollected,
				transactionCount,
				averageSale,
				taxAmount,
				marginAmount,
				arExposure,
				apExposure,
				availableBalance,
				refundAmount,
				discountAmount,
				complianceRate,
			},
		})
		const forecast = this.buildForecast(monthlyTrend, availableBalance)

		return {
			generatedAt: new Date().toISOString(),
			fiscalYear,
			totals: {
				approvedBudget,
				releasedFunds,
				utilizedFunds,
				revenueCollected,
				billedAmount,
				collectedAmount,
				totalBankBalance,
				availableBalance,
				transactionCount,
				averageSale,
				taxAmount,
				marginAmount,
				arExposure,
				apExposure,
				refundAmount,
				discountAmount,
				complianceRate,
			},
			indicators: {
				budgetUtilizationRate,
				releaseUtilizationRate,
				collectionEfficiencyRate,
				revenueCoverageRate,
				bankReconciliationRate,
				cashRunwayMonths,
			},
			executiveMetrics,
			monthlyTrend,
			departmentPerformance,
			fundSourceBreakdown,
			financialHealth,
			forecast,
		}
	}

	private buildFinancialHealth(params: {
		budgetUtilizationRate: number
		releaseUtilizationRate: number
		collectionEfficiencyRate: number
		revenueCoverageRate: number
		bankReconciliationRate: number
		cashRunwayMonths: number
		availableBalance: number
		arExposure: number
		unresolvedReconciliationCount: number
		failedBackupCount: number
		missingSetupCount: number
		unpostedJournalCount: number
		incompleteZReadingCount: number
		filters: AnalyticsFilters
	}): AnalyticsSnapshot["financialHealth"] {
		const signals: BiDashboardOutput["financialHealth"]["signals"] = [
			{
				label: "Budget Utilization",
				value: `${round(params.budgetUtilizationRate)}%`,
				status:
					params.budgetUtilizationRate >= 60 && params.budgetUtilizationRate <= 95
						? "good"
						: params.budgetUtilizationRate >= 45 && params.budgetUtilizationRate <= 110
							? "warning"
							: "critical",
				detail: "Healthy spending usually stays within the approved budget envelope.",
				drillDown: buildDrillDown(
					"/accounting/finance",
					"Finance",
					"Budget and Expenditure",
					params.filters
				),
			},
			{
				label: "Release Utilization",
				value: `${round(params.releaseUtilizationRate)}%`,
				status:
					params.releaseUtilizationRate >= 80
						? "good"
						: params.releaseUtilizationRate >= 60
							? "warning"
							: "critical",
				detail: "Shows how much of released funds are already translating into actual utilization.",
				drillDown: buildDrillDown(
					"/accounting/finance",
					"Finance",
					"Fund Releases",
					params.filters
				),
			},
			{
				label: "Collection Efficiency",
				value: `${round(params.collectionEfficiencyRate)}%`,
				status:
					params.collectionEfficiencyRate >= 90
						? "good"
						: params.collectionEfficiencyRate >= 75
							? "warning"
							: "critical",
				detail:
					"Compares billing exposure against actual collections realized in the same fiscal year.",
				drillDown: buildDrillDown(
					"/accounting/billing-collections",
					"Billing & Collections",
					"Collections",
					params.filters
				),
			},
			{
				label: "Revenue Coverage",
				value: `${round(params.revenueCoverageRate)}%`,
				status:
					params.revenueCoverageRate >= 100
						? "good"
						: params.revenueCoverageRate >= 80
							? "warning"
							: "critical",
				detail: "Indicates whether recognized revenue is covering current expenditure levels.",
				drillDown: buildDrillDown(
					"/accounting/general-ledger",
					"General Ledger",
					"Revenue Coverage",
					params.filters
				),
			},
			{
				label: "Bank Reconciliation",
				value: `${round(params.bankReconciliationRate)}%`,
				status:
					params.bankReconciliationRate >= 90
						? "good"
						: params.bankReconciliationRate >= 75
							? "warning"
							: "critical",
				detail: "Tracks what percentage of treasury movements are already reconciled.",
				drillDown: buildDrillDown(
					"/accounting/reconciliation",
					"Reconciliation",
					"Bank Reconciliation",
					params.filters
				),
			},
			{
				label: "Cash Runway",
				value: `${round(params.cashRunwayMonths)} months`,
				status:
					params.cashRunwayMonths >= 3
						? "good"
						: params.cashRunwayMonths >= 1.5
							? "warning"
							: "critical",
				detail: `Available cash buffer stands at ${toMoney(params.availableBalance)} against average monthly expenditure.`,
				drillDown: buildDrillDown(
					"/accounting/treasury",
					"Treasury",
					"Cash Runway",
					params.filters
				),
			},
			{
				label: "Overdue AR",
				value: toMoney(params.arExposure),
				status:
					params.arExposure <= 0 ? "good" : params.arExposure < 100000 ? "warning" : "critical",
				detail: "Outstanding receivable exposure that should be followed up by billing teams.",
				drillDown: buildDrillDown(
					"/accounting/accounts-receivable",
					"Accounts Receivable",
					"Overdue AR",
					params.filters
				),
			},
			{
				label: "Unresolved Reconciliation",
				value: String(params.unresolvedReconciliationCount),
				status:
					params.unresolvedReconciliationCount === 0
						? "good"
						: params.unresolvedReconciliationCount <= 2
							? "warning"
							: "critical",
				detail: "Open reconciliation sessions still requiring matching, review, or closure.",
				drillDown: buildDrillDown(
					"/accounting/reconciliation",
					"Reconciliation",
					"Unresolved Sessions",
					params.filters
				),
			},
			{
				label: "Failed Backups",
				value: String(params.failedBackupCount),
				status:
					params.failedBackupCount === 0
						? "good"
						: params.failedBackupCount <= 1
							? "warning"
							: "critical",
				detail: "Backup jobs that did not complete successfully.",
				drillDown: buildDrillDown(
					"/accounting/backup-disaster-recovery",
					"Backup & Disaster Recovery",
					"Failed Backups",
					params.filters
				),
			},
			{
				label: "Missing Setup",
				value: String(params.missingSetupCount),
				status:
					params.missingSetupCount === 0
						? "good"
						: params.missingSetupCount <= 1
							? "warning"
							: "critical",
				detail: "Workspace setup records that are not yet complete.",
				drillDown: buildDrillDown(
					"/accounting/company-profile",
					"Company Profile",
					"Setup Completion",
					params.filters
				),
			},
			{
				label: "Unposted Journals",
				value: String(params.unpostedJournalCount),
				status:
					params.unpostedJournalCount === 0
						? "good"
						: params.unpostedJournalCount <= 5
							? "warning"
							: "critical",
				detail: "General ledger journal entries that are not yet posted.",
				drillDown: buildDrillDown(
					"/accounting/general-journal",
					"General Journal",
					"Unposted Journals",
					params.filters
				),
			},
			{
				label: "Incomplete Z Reading",
				value: String(params.incompleteZReadingCount),
				status:
					params.incompleteZReadingCount === 0
						? "good"
						: params.incompleteZReadingCount <= 2
							? "warning"
							: "critical",
				detail: "Z Reading reports that still need review, filing, or correction.",
				drillDown: buildDrillDown(
					"/accounting/z-reading",
					"Z Reading",
					"Incomplete Z Reading",
					params.filters
				),
			},
		]

		const scoreBySignal = signals.map(signal => {
			if (signal.status === "good") return 90
			if (signal.status === "warning") return 65
			return 35
		})
		const score =
			scoreBySignal.length > 0
				? Math.round(scoreBySignal.reduce((sum, value) => sum + value, 0) / scoreBySignal.length)
				: 0
		const status: HealthStatus = score >= 80 ? "Healthy" : score >= 60 ? "Watch" : "Critical"
		const primaryConcern = signals.find(signal => signal.status === "critical")
		const summary =
			status === "Healthy"
				? "Financial controls are broadly on track, with solid budget, cash, and reconciliation coverage."
				: primaryConcern
					? `${primaryConcern.label} needs attention to restore a healthier finance posture.`
					: "Financial indicators are mixed and should be reviewed before the next management cycle."

		return { score, status, summary, signals }
	}

	private buildForecast(
		monthlyTrend: MonthlyTrendPoint[],
		availableBalance: number
	): AnalyticsSnapshot["forecast"] {
		const populatedHistory = monthlyTrend.filter(
			point =>
				point.revenueAmount > 0 ||
				point.expenditureAmount > 0 ||
				point.collectionAmount > 0 ||
				point.netCashAmount !== 0
		)
		const recentHistory = populatedHistory.slice(-Math.min(3, populatedHistory.length))
		const historySource = recentHistory.length > 0 ? recentHistory : monthlyTrend.slice(-3)
		const averageRevenue =
			historySource.reduce((sum, point) => sum + point.revenueAmount, 0) /
			Math.max(historySource.length, 1)
		const averageExpenditure =
			historySource.reduce((sum, point) => sum + point.expenditureAmount, 0) /
			Math.max(historySource.length, 1)
		const averageCollections =
			historySource.reduce((sum, point) => sum + point.collectionAmount, 0) /
			Math.max(historySource.length, 1)

		const lastMonthKey =
			populatedHistory.at(-1)?.month ?? monthlyTrend.at(-1)?.month ?? `${resolveFiscalYear()}-12`
		const lastMonthDate = new Date(`${lastMonthKey}-01T00:00:00.000Z`)
		const monthlyProjection: ForecastPoint[] = []
		let runningCash = availableBalance

		for (let index = 1; index <= DEFAULT_FORECAST_HORIZON; index += 1) {
			const nextDate = addMonths(lastMonthDate, index)
			const projectedRevenue = round(Math.max(averageRevenue, 0))
			const projectedExpenditure = round(Math.max(averageExpenditure, 0))
			const projectedCollections = round(Math.max(averageCollections, 0))
			const projectedNetCash = round(projectedRevenue + projectedCollections - projectedExpenditure)
			runningCash += projectedNetCash
			monthlyProjection.push({
				month: getMonthKey(nextDate),
				label: getMonthLabel(getMonthKey(nextDate)),
				projectedRevenue,
				projectedExpenditure,
				projectedCollections,
				projectedNetCash,
			})
		}

		const confidence: ForecastConfidence =
			populatedHistory.length >= 6 ? "High" : populatedHistory.length >= 3 ? "Medium" : "Low"
		const isAvailable = populatedHistory.length >= 3
		const insufficientReason = isAvailable
			? null
			: "At least three months of populated activity are required before predictive outlook is displayed."

		return {
			horizonMonths: DEFAULT_FORECAST_HORIZON,
			projectedRevenue: round(
				monthlyProjection.reduce((sum, point) => sum + point.projectedRevenue, 0)
			),
			projectedExpenditure: round(
				monthlyProjection.reduce((sum, point) => sum + point.projectedExpenditure, 0)
			),
			projectedCollections: round(
				monthlyProjection.reduce((sum, point) => sum + point.projectedCollections, 0)
			),
			projectedEndingCash: round(runningCash),
			confidence,
			isAvailable,
			insufficientReason,
			assumptions: [
				"Forecast uses the rolling three-month average of revenue, expenditure, and collection activity.",
				"Ending cash begins with currently available treasury balance after pending releases.",
				"Projection does not yet model one-off policy changes, grants, or extraordinary collections.",
			],
			monthlyProjection,
		}
	}

	private async ensureDefaultWidgets(userId: string) {
		const existingRows = await this.db
			.select()
			.from(biDashboardWidgets)
			.where(eq(biDashboardWidgets.userId, userId))
			.orderBy(biDashboardWidgets.positionOrder, biDashboardWidgets.id)
		if (existingRows.length > 0) return existingRows

		const insertedRows = await this.db
			.insert(biDashboardWidgets)
			.values(
				DEFAULT_WIDGETS.map(widget => ({
					userId,
					widgetType: widget.widgetType,
					title: widget.title,
					config: widget.config,
					positionOrder: widget.positionOrder,
					isActive: true,
				}))
			)
			.returning()
		return insertedRows
	}

	private async ensureDefaultKpis() {
		const existingRows = await this.db.select().from(biKpiDefinitions).orderBy(biKpiDefinitions.id)
		if (existingRows.length > 0) return existingRows

		const insertedRows = await this.db
			.insert(biKpiDefinitions)
			.values(
				DEFAULT_KPIS.map(kpi => ({
					name: kpi.name,
					metricType: kpi.metricType,
					targetValue: kpi.targetValue,
					unit: kpi.unit,
					description: kpi.description,
					isActive: true,
				}))
			)
			.returning()
		return insertedRows
	}

	private mapWidgetRow(row: BiWidgetRow): BiWidgetOutput {
		return {
			id: row.id,
			userId: row.userId,
			widgetType: row.widgetType as WidgetType,
			title: row.title,
			config: toWidgetConfigRecord(row.config),
			positionOrder: row.positionOrder,
			isActive: row.isActive,
			createdAt: toTimestamp(row.createdAt),
			updatedAt: toTimestamp(row.updatedAt),
		}
	}

	private mapKpiRow(row: BiKpiRow, analytics: AnalyticsSnapshot): BiKpiOutput {
		const currentValue = this.getCurrentMetricValue(row.metricType as KpiMetricType, analytics)
		const targetValue = toNumber(row.targetValue)
		const varianceValue = round(currentValue - targetValue)
		const attainmentRate = targetValue > 0 ? round((currentValue / targetValue) * 100) : 0
		const status: KpiStatus =
			currentValue >= targetValue
				? "On Track"
				: currentValue >= targetValue * 0.85
					? "Watch"
					: "Off Track"
		const unit = row.unit?.trim() || null
		const insight =
			varianceValue >= 0
				? `${row.name} is ahead of target by ${formatMetricValue(Math.abs(varianceValue), unit)}.`
				: `${row.name} is behind target by ${formatMetricValue(Math.abs(varianceValue), unit)}.`

		return {
			id: row.id,
			name: row.name,
			metricType: row.metricType as KpiMetricType,
			targetValue,
			currentValue: round(currentValue),
			varianceValue,
			attainmentRate,
			unit,
			description: row.description ?? null,
			status,
			insight,
			isActive: row.isActive,
			createdAt: toTimestamp(row.createdAt),
			updatedAt: toTimestamp(row.updatedAt),
		}
	}

	private getCurrentMetricValue(metricType: KpiMetricType, analytics: AnalyticsSnapshot) {
		switch (metricType) {
			case "budget-utilization":
				return analytics.indicators.budgetUtilizationRate
			case "release-utilization":
				return analytics.indicators.releaseUtilizationRate
			case "collection-efficiency":
				return analytics.indicators.collectionEfficiencyRate
			case "revenue-coverage":
				return analytics.indicators.revenueCoverageRate
			case "bank-reconciliation":
				return analytics.indicators.bankReconciliationRate
			case "cash-runway":
				return analytics.indicators.cashRunwayMonths
			default:
				return 0
		}
	}

	private async hydrateAnnotations(rows: BiAnnotationRow[]): Promise<BiAnnotationOutput[]> {
		if (rows.length === 0) return []

		const userIds = Array.from(new Set(rows.map(row => row.userId)))
		const widgetIds = Array.from(
			new Set(rows.flatMap(row => (typeof row.widgetId === "number" ? [row.widgetId] : [])))
		)
		const kpiIds = Array.from(
			new Set(rows.flatMap(row => (typeof row.kpiId === "number" ? [row.kpiId] : [])))
		)

		const [userRows, widgetRows, kpiRows] = await Promise.all([
			userIds.length > 0
				? this.db
						.select({
							id: users.id,
							fullname: users.fullname,
							name: users.name,
							firstname: users.firstname,
							lastname: users.lastname,
							username: users.username,
							email: users.email,
						})
						.from(users)
						.where(inArray(users.id, userIds))
				: Promise.resolve([] as UserNameRow[]),
			widgetIds.length > 0
				? this.db
						.select({ id: biDashboardWidgets.id, title: biDashboardWidgets.title })
						.from(biDashboardWidgets)
						.where(inArray(biDashboardWidgets.id, widgetIds))
				: Promise.resolve([] as Array<{ id: number; title: string }>),
			kpiIds.length > 0
				? this.db
						.select({ id: biKpiDefinitions.id, name: biKpiDefinitions.name })
						.from(biKpiDefinitions)
						.where(inArray(biKpiDefinitions.id, kpiIds))
				: Promise.resolve([] as Array<{ id: number; name: string }>),
		])

		const userById = new Map(userRows.map(user => [user.id, displayUserName(user)] as const))
		const widgetTitleById = new Map(widgetRows.map(widget => [widget.id, widget.title] as const))
		const kpiNameById = new Map(kpiRows.map(kpi => [kpi.id, kpi.name] as const))

		return rows.map(row => ({
			id: row.id,
			widgetId: row.widgetId ?? null,
			widgetTitle: row.widgetId ? (widgetTitleById.get(row.widgetId) ?? null) : null,
			kpiId: row.kpiId ?? null,
			kpiName: row.kpiId ? (kpiNameById.get(row.kpiId) ?? null) : null,
			userId: row.userId,
			authorName: userById.get(row.userId) ?? row.userId,
			comment: row.comment,
			createdAt: toTimestamp(row.createdAt),
			updatedAt: toTimestamp(row.updatedAt),
		}))
	}

	private async recordAudit(
		userId: string | null,
		action: "create" | "update" | "delete" | "export",
		entityName: string,
		entityId: string,
		newValues: Record<string, unknown>
	) {
		await this.db.insert(auditLogs).values({
			userId,
			action,
			module: "bi-analytics",
			entityName,
			entityId,
			activity: `${entityName} ${action}`,
			newValues,
		})
	}

	private async getWidgetRow(id: number) {
		const [row] = await this.db
			.select()
			.from(biDashboardWidgets)
			.where(eq(biDashboardWidgets.id, id))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`BI widget #${id} not found.`)
		}
		return row
	}

	private async getOwnedWidgetRow(id: number, userId: string) {
		const [row] = await this.db
			.select()
			.from(biDashboardWidgets)
			.where(and(eq(biDashboardWidgets.id, id), eq(biDashboardWidgets.userId, userId)))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`BI widget #${id} not found.`)
		}
		return row
	}

	private async getKpiRow(id: number) {
		const [row] = await this.db
			.select()
			.from(biKpiDefinitions)
			.where(eq(biKpiDefinitions.id, id))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`BI KPI #${id} not found.`)
		}
		return row
	}

	private async getOwnedAnnotationRow(id: number, userId: string) {
		const [row] = await this.db
			.select()
			.from(biAnnotations)
			.where(and(eq(biAnnotations.id, id), eq(biAnnotations.userId, userId)))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`BI annotation #${id} not found.`)
		}
		return row
	}
}
