import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	biAnnotations,
	biDashboardWidgets,
	biKpiDefinitions,
	billingCollections,
	billingRecords,
	budgetAllocationRecords,
	budgetProposalRecords,
	expenditureReportLineItems,
	expenditureReportRecords,
	fundReleaseLineItems,
	fundReleaseRecords,
	revenueCollectionRecords,
	treasuryBankAccounts,
	treasuryBankTransactions,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type BiDashboardOutput = V1Outputs["biDashboard"]["get"]
type BiWidgetOutput = V1Outputs["biDashboardWidgets"]["list"][number]
type BiKpiOutput = V1Outputs["biKpis"]["list"][number]
type BiAnnotationOutput = V1Outputs["biAnnotations"]["list"][number]

type BiDashboardInput = NonNullable<V1Inputs["biDashboard"]["get"]>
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
type BudgetAllocationRow = typeof budgetAllocationRecords.$inferSelect
type BudgetProposalRow = typeof budgetProposalRecords.$inferSelect
type FundReleaseRow = typeof fundReleaseRecords.$inferSelect
type FundReleaseLineRow = typeof fundReleaseLineItems.$inferSelect
type RevenueCollectionRow = typeof revenueCollectionRecords.$inferSelect
type ExpenditureRow = typeof expenditureReportRecords.$inferSelect
type ExpenditureLineRow = typeof expenditureReportLineItems.$inferSelect
type BillingRecordRow = typeof billingRecords.$inferSelect
type BillingCollectionRow = typeof billingCollections.$inferSelect
type TreasuryBankAccountRow = typeof treasuryBankAccounts.$inferSelect
type TreasuryBankTransactionRow = typeof treasuryBankTransactions.$inferSelect
type UserRow = typeof users.$inferSelect

type KpiMetricType = BiKpiOutput["metricType"]
type KpiStatus = BiKpiOutput["status"]
type WidgetType = BiWidgetOutput["widgetType"]
type HealthStatus = BiDashboardOutput["financialHealth"]["status"]
type SignalStatus = BiDashboardOutput["financialHealth"]["signals"][number]["status"]
type ForecastConfidence = BiDashboardOutput["forecast"]["confidence"]

type MonthlyTrendPoint = {
	month: string
	label: string
	revenueAmount: number
	expenditureAmount: number
	collectionAmount: number
	netCashAmount: number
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
	}
	indicators: {
		budgetUtilizationRate: number
		releaseUtilizationRate: number
		collectionEfficiencyRate: number
		revenueCoverageRate: number
		bankReconciliationRate: number
		cashRunwayMonths: number
	}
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
		assumptions: string[]
		monthlyProjection: ForecastPoint[]
	}
}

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

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function toDateOnly(value: Date | null | undefined) {
	return value ? value.toISOString().slice(0, 10) : null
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

function pickSignalStatus(score: number): SignalStatus {
	if (score >= 80) return "good"
	if (score >= 60) return "warning"
	return "critical"
}

@Injectable()
export class BiAnalyticsService {
	private readonly db = createDBClient()

	async getDashboard(input: BiDashboardInput, userId: string): Promise<BiDashboardOutput> {
		const fiscalYear = resolveFiscalYear(input.fiscalYear)
		const [widgets, kpiSnapshots, recentAnnotations, analytics] = await Promise.all([
			this.listWidgets({ includeInactive: false }, userId),
			this.listKpis({ fiscalYear, isActive: true }),
			this.listAnnotations({ limit: 6 }),
			this.buildAnalyticsSnapshot(fiscalYear),
		])

		return {
			generatedAt: analytics.generatedAt,
			fiscalYear: analytics.fiscalYear,
			totals: {
				approvedBudget: toMoney(analytics.totals.approvedBudget),
				releasedFunds: toMoney(analytics.totals.releasedFunds),
				utilizedFunds: toMoney(analytics.totals.utilizedFunds),
				revenueCollected: toMoney(analytics.totals.revenueCollected),
				billedAmount: toMoney(analytics.totals.billedAmount),
				collectedAmount: toMoney(analytics.totals.collectedAmount),
				totalBankBalance: toMoney(analytics.totals.totalBankBalance),
				availableBalance: toMoney(analytics.totals.availableBalance),
			},
			indicators: analytics.indicators,
			monthlyTrend: analytics.monthlyTrend.map(point => ({
				month: point.month,
				label: point.label,
				revenueAmount: toMoney(point.revenueAmount),
				expenditureAmount: toMoney(point.expenditureAmount),
				collectionAmount: toMoney(point.collectionAmount),
				netCashAmount: toMoney(point.netCashAmount),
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

		return this.mapWidgetRow(updated)
	}

	async deleteWidget(id: number, userId: string) {
		const existing = await this.getOwnedWidgetRow(id, userId)
		await this.db.delete(biDashboardWidgets).where(eq(biDashboardWidgets.id, existing.id))
		return { ok: true, id: existing.id }
	}

	async listKpis(input: BiKpiListInput): Promise<BiKpiOutput[]> {
		const fiscalYear = resolveFiscalYear(input.fiscalYear)
		const [rows, analytics] = await Promise.all([
			this.ensureDefaultKpis(),
			this.buildAnalyticsSnapshot(fiscalYear),
		])
		const filteredRows =
			typeof input.isActive === "boolean"
				? rows.filter(row => row.isActive === input.isActive)
				: rows
		return filteredRows.map(row => this.mapKpiRow(row, analytics))
	}

	async createKpi(input: BiKpiCreateInput): Promise<BiKpiOutput> {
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

		const analytics = await this.buildAnalyticsSnapshot(resolveFiscalYear())
		return this.mapKpiRow(created, analytics)
	}

	async updateKpi(input: BiKpiUpdateInput): Promise<BiKpiOutput> {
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

		const analytics = await this.buildAnalyticsSnapshot(resolveFiscalYear())
		return this.mapKpiRow(updated, analytics)
	}

	async deleteKpi(id: number) {
		await this.getKpiRow(id)
		await this.db.delete(biKpiDefinitions).where(eq(biKpiDefinitions.id, id))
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
		return annotation
	}

	async deleteAnnotation(id: number, userId: string) {
		const existing = await this.getOwnedAnnotationRow(id, userId)
		await this.db.delete(biAnnotations).where(eq(biAnnotations.id, existing.id))
		return { ok: true, id: existing.id }
	}

	private async buildAnalyticsSnapshot(fiscalYear: string): Promise<AnalyticsSnapshot> {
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
		] = await Promise.all([
			this.db
				.select()
				.from(budgetProposalRecords)
				.where(eq(budgetProposalRecords.fiscalYear, fiscalYear)),
			this.db
				.select()
				.from(budgetAllocationRecords)
				.where(eq(budgetAllocationRecords.fiscalYear, fiscalYear)),
			this.db
				.select()
				.from(fundReleaseRecords)
				.where(eq(fundReleaseRecords.fiscalYear, fiscalYear)),
			this.db
				.select()
				.from(revenueCollectionRecords)
				.where(eq(revenueCollectionRecords.fiscalYear, fiscalYear)),
			this.db
				.select()
				.from(expenditureReportRecords)
				.where(eq(expenditureReportRecords.fiscalYear, fiscalYear)),
			this.db.select().from(billingRecords),
			this.db.select().from(billingCollections),
			this.db.select().from(treasuryBankAccounts),
			this.db.select().from(treasuryBankTransactions),
		])

		const approvedBudgetProposalRows = budgetProposalRows.filter(row =>
			APPROVED_FINANCE_STATUSES.has(row.status)
		)
		const approvedBudgetAllocationRows = budgetAllocationRows.filter(row =>
			APPROVED_FINANCE_STATUSES.has(row.status)
		)
		const budgetRows =
			approvedBudgetAllocationRows.length > 0
				? approvedBudgetAllocationRows
				: approvedBudgetProposalRows
		const approvedFundReleaseRows = fundReleaseRows.filter(row =>
			APPROVED_FINANCE_STATUSES.has(row.status)
		)
		const approvedRevenueRows = revenueRows.filter(row => APPROVED_FINANCE_STATUSES.has(row.status))
		const approvedExpenditureRows = expenditureRows.filter(row =>
			APPROVED_FINANCE_STATUSES.has(row.status)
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
			if (row.fiscalYear?.trim()) return row.fiscalYear.trim() === fiscalYear
			return getYearFromDate(row.dueDate ?? row.createdAt) === fiscalYear
		})
		const billingRecordById = new Map(filteredBillingRows.map(row => [row.id, row] as const))
		const filteredCollectionRows = collectionRows.filter(row => {
			const billingRow = billingRecordById.get(row.billingRecordId)
			if (billingRow) return true
			return getYearFromDate(row.collectionDate ?? row.createdAt) === fiscalYear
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
			.filter(row => PENDING_RELEASE_STATUSES.has(row.status))
			.reduce((sum, row) => sum + toNumber(row.totalAmount), 0)
		const availableBalance = Math.max(totalBankBalance - pendingReleaseAmount, 0)

		const fiscalYearTransactions = bankTransactionRows.filter(
			row => getYearFromDate(row.transactionDate) === fiscalYear
		)
		const reconciledTransactionCount = fiscalYearTransactions.filter(row => row.isReconciled).length
		const bankReconciliationRate = toPercent(
			reconciledTransactionCount,
			fiscalYearTransactions.length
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
			},
			indicators: {
				budgetUtilizationRate,
				releaseUtilizationRate,
				collectionEfficiencyRate,
				revenueCoverageRate,
				bankReconciliationRate,
				cashRunwayMonths,
			},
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
