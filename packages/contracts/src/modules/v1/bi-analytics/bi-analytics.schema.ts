import { z } from "zod"

const MonthKeySchema = z.string().regex(/^\d{4}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const WidgetConfigValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()])
const WidgetConfigSchema = z.record(z.string(), WidgetConfigValueSchema)

function isValidMoneyString(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed) && parsed >= 0
}

const NonNegativeMoneyStringSchema = MoneyStringSchema.refine(isValidMoneyString, {
	message: "Amount must be a valid non-negative number.",
})

export const biWidgetTypes = [
	"summary",
	"trend",
	"health",
	"forecast",
	"kpi-monitor",
	"annotation-feed",
] as const
export const BiWidgetTypeSchema = z.enum(biWidgetTypes)

export const biKpiMetricTypes = [
	"budget-utilization",
	"release-utilization",
	"collection-efficiency",
	"revenue-coverage",
	"bank-reconciliation",
	"cash-runway",
] as const
export const BiKpiMetricTypeSchema = z.enum(biKpiMetricTypes)

export const biKpiStatuses = ["On Track", "Watch", "Off Track"] as const
export const BiKpiStatusSchema = z.enum(biKpiStatuses)

export const biFinancialHealthStatuses = ["Healthy", "Watch", "Critical"] as const
export const BiFinancialHealthStatusSchema = z.enum(biFinancialHealthStatuses)

export const biSignalStatuses = ["good", "warning", "critical"] as const
export const BiSignalStatusSchema = z.enum(biSignalStatuses)

export const BiDashboardWidgetSchema = z.object({
	id: z.number().int().positive(),
	userId: z.string(),
	widgetType: BiWidgetTypeSchema,
	title: z.string(),
	config: WidgetConfigSchema,
	positionOrder: z.number().int(),
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListBiDashboardWidgetsSchema = z.object({
	includeInactive: z.boolean().optional(),
})

export const CreateBiDashboardWidgetSchema = z.object({
	widgetType: BiWidgetTypeSchema,
	title: z.string().min(1),
	config: WidgetConfigSchema.optional(),
	positionOrder: z.number().int().optional(),
	isActive: z.boolean().optional(),
})

export const UpdateBiDashboardWidgetSchema = CreateBiDashboardWidgetSchema.extend({
	id: z.number().int().positive(),
})

export const BiDashboardWidgetIdSchema = z.object({
	id: z.number().int().positive(),
})

export const BiKpiSnapshotSchema = z.object({
	id: z.number().int().positive(),
	name: z.string(),
	metricType: BiKpiMetricTypeSchema,
	targetValue: z.number().nonnegative(),
	currentValue: z.number().nonnegative(),
	varianceValue: z.number(),
	attainmentRate: z.number().nonnegative(),
	unit: z.string().nullable(),
	description: z.string().nullable(),
	status: BiKpiStatusSchema,
	insight: z.string(),
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListBiKpisSchema = z.object({
	fiscalYear: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const CreateBiKpiSchema = z.object({
	name: z.string().min(1),
	metricType: BiKpiMetricTypeSchema,
	targetValue: NonNegativeMoneyStringSchema,
	unit: z.string().optional(),
	description: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const UpdateBiKpiSchema = CreateBiKpiSchema.extend({
	id: z.number().int().positive(),
})

export const BiKpiIdSchema = z.object({
	id: z.number().int().positive(),
})

export const BiAnnotationSchema = z.object({
	id: z.number().int().positive(),
	widgetId: z.number().int().positive().nullable(),
	widgetTitle: z.string().nullable(),
	kpiId: z.number().int().positive().nullable(),
	kpiName: z.string().nullable(),
	userId: z.string(),
	authorName: z.string(),
	comment: z.string(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListBiAnnotationsSchema = z.object({
	widgetId: z.number().int().positive().optional(),
	kpiId: z.number().int().positive().optional(),
	limit: z.number().int().positive().max(100).optional(),
})

export const CreateBiAnnotationSchema = z.object({
	widgetId: z.number().int().positive().optional(),
	kpiId: z.number().int().positive().optional(),
	comment: z.string().min(1),
})

export const UpdateBiAnnotationSchema = CreateBiAnnotationSchema.extend({
	id: z.number().int().positive(),
})

export const BiAnnotationIdSchema = z.object({
	id: z.number().int().positive(),
})

export const GetBiDashboardSchema = z.object({
	fiscalYear: z.string().optional(),
	dateFrom: z.string().optional(),
	dateTo: z.string().optional(),
	branch: z.string().optional(),
	branchId: z.number().int().positive().optional(),
	terminal: z.string().optional(),
	terminalId: z.number().int().positive().optional(),
	customerType: z.string().optional(),
	productCategory: z.string().optional(),
	paymentMethod: z.string().optional(),
})

export const ExportBiDashboardSchema = GetBiDashboardSchema.extend({
	format: z.enum(["pdf", "xlsx"]),
})

export const BiDashboardFilterEchoSchema = z.object({
	fiscalYear: z.string(),
	dateFrom: z.string().nullable(),
	dateTo: z.string().nullable(),
	branch: z.string().nullable(),
	branchId: z.number().int().positive().nullable(),
	terminal: z.string().nullable(),
	terminalId: z.number().int().positive().nullable(),
	customerType: z.string().nullable(),
	productCategory: z.string().nullable(),
	paymentMethod: z.string().nullable(),
})

export const BiDrillDownSchema = z.object({
	href: z.string(),
	label: z.string(),
	sourceModule: z.string(),
	filters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
})

export const BiExecutiveMetricSchema = z.object({
	key: z.string(),
	label: z.string(),
	value: MoneyStringSchema,
	displayValue: z.string(),
	unit: z.string().nullable(),
	status: z.enum(["live", "pending-source", "insufficient-data"]),
	detail: z.string(),
	drillDown: BiDrillDownSchema,
})

export const BiDashboardTotalsSchema = z.object({
	approvedBudget: MoneyStringSchema,
	releasedFunds: MoneyStringSchema,
	utilizedFunds: MoneyStringSchema,
	revenueCollected: MoneyStringSchema,
	billedAmount: MoneyStringSchema,
	collectedAmount: MoneyStringSchema,
	totalBankBalance: MoneyStringSchema,
	availableBalance: MoneyStringSchema,
	transactionCount: z.number().int().nonnegative(),
	averageSale: MoneyStringSchema,
	taxAmount: MoneyStringSchema,
	marginAmount: MoneyStringSchema,
	arExposure: MoneyStringSchema,
	apExposure: MoneyStringSchema,
	refundAmount: MoneyStringSchema,
	discountAmount: MoneyStringSchema,
	complianceRate: z.number().nonnegative(),
})

export const BiDashboardIndicatorsSchema = z.object({
	budgetUtilizationRate: z.number().nonnegative(),
	releaseUtilizationRate: z.number().nonnegative(),
	collectionEfficiencyRate: z.number().nonnegative(),
	revenueCoverageRate: z.number().nonnegative(),
	bankReconciliationRate: z.number().nonnegative(),
	cashRunwayMonths: z.number().nonnegative(),
})

export const BiMonthlyTrendPointSchema = z.object({
	month: MonthKeySchema,
	label: z.string(),
	revenueAmount: MoneyStringSchema,
	expenditureAmount: MoneyStringSchema,
	collectionAmount: MoneyStringSchema,
	netCashAmount: MoneyStringSchema,
	salesAmount: MoneyStringSchema,
	vatAmount: MoneyStringSchema,
	refundAmount: MoneyStringSchema,
	discountAmount: MoneyStringSchema,
	paymentAmount: MoneyStringSchema,
	cashVarianceAmount: MoneyStringSchema,
})

export const BiDepartmentPerformanceSchema = z.object({
	departmentName: z.string(),
	budgetAmount: MoneyStringSchema,
	actualAmount: MoneyStringSchema,
	varianceAmount: MoneyStringSchema,
	utilizationRate: z.number(),
})

export const BiFundSourceBreakdownSchema = z.object({
	fundSource: z.string(),
	releasedAmount: MoneyStringSchema,
	utilizedAmount: MoneyStringSchema,
	availableAmount: MoneyStringSchema,
})

export const BiHealthSignalSchema = z.object({
	label: z.string(),
	value: z.string(),
	status: BiSignalStatusSchema,
	detail: z.string(),
	drillDown: BiDrillDownSchema,
})

export const BiFinancialHealthSchema = z.object({
	score: z.number().min(0).max(100),
	status: BiFinancialHealthStatusSchema,
	summary: z.string(),
	signals: z.array(BiHealthSignalSchema),
})

export const BiForecastPointSchema = z.object({
	month: MonthKeySchema,
	label: z.string(),
	projectedRevenue: MoneyStringSchema,
	projectedExpenditure: MoneyStringSchema,
	projectedCollections: MoneyStringSchema,
	projectedNetCash: MoneyStringSchema,
})

export const BiForecastConfidenceSchema = z.enum(["Low", "Medium", "High"])

export const BiForecastSchema = z.object({
	horizonMonths: z.number().int().positive(),
	projectedRevenue: MoneyStringSchema,
	projectedExpenditure: MoneyStringSchema,
	projectedCollections: MoneyStringSchema,
	projectedEndingCash: MoneyStringSchema,
	confidence: BiForecastConfidenceSchema,
	isAvailable: z.boolean(),
	insufficientReason: z.string().nullable(),
	assumptions: z.array(z.string()),
	monthlyProjection: z.array(BiForecastPointSchema),
})

export const BiDashboardSchema = z.object({
	generatedAt: DateTimeStringSchema,
	fiscalYear: z.string(),
	filters: BiDashboardFilterEchoSchema,
	totals: BiDashboardTotalsSchema,
	indicators: BiDashboardIndicatorsSchema,
	executiveMetrics: z.array(BiExecutiveMetricSchema),
	monthlyTrend: z.array(BiMonthlyTrendPointSchema),
	departmentPerformance: z.array(BiDepartmentPerformanceSchema),
	fundSourceBreakdown: z.array(BiFundSourceBreakdownSchema),
	financialHealth: BiFinancialHealthSchema,
	forecast: BiForecastSchema,
	widgets: z.array(BiDashboardWidgetSchema),
	kpiSnapshots: z.array(BiKpiSnapshotSchema),
	recentAnnotations: z.array(BiAnnotationSchema),
})

export const BiDashboardExportSchema = z.object({
	ok: z.boolean(),
	format: z.enum(["pdf", "xlsx"]),
	fiscalYear: z.string(),
	generatedAt: DateTimeStringSchema,
	rowCount: z.number().int().nonnegative(),
	filters: BiDashboardFilterEchoSchema,
	auditEntityId: z.string(),
})

export const BiDeleteResponseSchema = z.object({
	ok: z.boolean(),
	id: z.number().int().positive(),
})

export type BiDashboard = z.infer<typeof BiDashboardSchema>
export type BiDashboardWidget = z.infer<typeof BiDashboardWidgetSchema>
export type BiKpiSnapshot = z.infer<typeof BiKpiSnapshotSchema>
export type BiAnnotation = z.infer<typeof BiAnnotationSchema>
