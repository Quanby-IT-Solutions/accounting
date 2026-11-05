import { z } from "zod"

export const companyBiVisualizations = ["metric", "bar", "line", "area", "donut", "table"] as const
export const CompanyBiVisualizationSchema = z.enum(companyBiVisualizations)
export type CompanyBiVisualization = z.infer<typeof CompanyBiVisualizationSchema>

export const companyBiDatasetKeys = [
	"revenue",
	"expenses",
	"profit",
	"collections",
	"receivables",
	"payables",
	"profitability-trend",
	"collections-trend",
	"expenses-by-account",
	"revenue-by-customer",
	"revenue-by-branch",
] as const
export const CompanyBiDatasetKeySchema = z.enum(companyBiDatasetKeys)
export type CompanyBiDatasetKey = z.infer<typeof CompanyBiDatasetKeySchema>

export const COMPANY_BI_DATASETS: readonly {
	key: CompanyBiDatasetKey
	label: string
	description: string
	visualizations: readonly CompanyBiVisualization[]
	current: boolean
}[] = [
	{
		key: "revenue",
		label: "Revenue",
		description: "Ledger income and contra-income, net of posted adjustments.",
		visualizations: ["metric", "table"],
		current: false,
	},
	{
		key: "expenses",
		label: "Expenses",
		description: "Ledger expenses, including posted cost of sales.",
		visualizations: ["metric", "table"],
		current: false,
	},
	{
		key: "profit",
		label: "Net profit",
		description: "Ledger revenue less expenses for the selected period.",
		visualizations: ["metric", "table"],
		current: false,
	},
	{
		key: "collections",
		label: "Customer collections",
		description: "Receipts net of payment reversals, by receipt date.",
		visualizations: ["metric", "table"],
		current: false,
	},
	{
		key: "receivables",
		label: "Current net receivables",
		description: "Current ledger account 1100 balance. The transaction date range does not apply.",
		visualizations: ["metric", "table"],
		current: true,
	},
	{
		key: "payables",
		label: "Current net payables",
		description:
			"Current ledger balances for payable control accounts 2000 and 2110. The transaction date range does not apply.",
		visualizations: ["metric", "table"],
		current: true,
	},
	{
		key: "profitability-trend",
		label: "Revenue, expenses & profit",
		description: "Compare posted ledger movements over time.",
		visualizations: ["bar", "line", "area", "table"],
		current: false,
	},
	{
		key: "collections-trend",
		label: "Collections over time",
		description: "Follow customer receipts and signed payment reversals.",
		visualizations: ["line", "bar", "area", "table"],
		current: false,
	},
	{
		key: "expenses-by-account",
		label: "Expenses by account",
		description: "Understand where recognized expenses are concentrated.",
		visualizations: ["donut", "bar", "table"],
		current: false,
	},
	{
		key: "revenue-by-customer",
		label: "Revenue by customer",
		description: "Compare ledger revenue by customer, including unassigned postings.",
		visualizations: ["bar", "table"],
		current: false,
	},
	{
		key: "revenue-by-branch",
		label: "Revenue by branch",
		description: "Compare ledger revenue across company branches.",
		visualizations: ["bar", "table"],
		current: false,
	},
]

export function getCompanyBiDataset(key: CompanyBiDatasetKey) {
	return COMPANY_BI_DATASETS.find(dataset => dataset.key === key)!
}

export const CompanyBiWidgetSchema = z
	.object({
		id: z.string().uuid(),
		title: z.string().trim().min(1).max(100),
		datasetKey: CompanyBiDatasetKeySchema,
		visualization: CompanyBiVisualizationSchema,
	})
	.strict()
	.superRefine((widget, context) => {
		if (!getCompanyBiDataset(widget.datasetKey).visualizations.includes(widget.visualization)) {
			context.addIssue({
				code: "custom",
				path: ["visualization"],
				message: "This visualization is not supported by the selected dataset.",
			})
		}
	})
export type CompanyBiWidget = z.infer<typeof CompanyBiWidgetSchema>

export const CompanyBiGridItemSchema = z
	.object({
		i: z.string().uuid(),
		x: z.number().int().min(0).max(11),
		y: z.number().int().min(0).max(200),
		w: z.number().int().min(1).max(12),
		h: z.number().int().min(2).max(12),
	})
	.strict()
export type CompanyBiGridItem = z.infer<typeof CompanyBiGridItemSchema>

export const CompanyBiDefinitionSchema = z
	.object({
		widgets: z.array(CompanyBiWidgetSchema).max(24),
		layouts: z
			.object({
				lg: z.array(CompanyBiGridItemSchema).max(24),
				md: z.array(CompanyBiGridItemSchema).max(24).optional(),
				sm: z.array(CompanyBiGridItemSchema).max(24).optional(),
			})
			.strict(),
	})
	.strict()
	.superRefine((definition, context) => {
		const widgetIds = new Set(definition.widgets.map(widget => widget.id))
		if (widgetIds.size !== definition.widgets.length) {
			context.addIssue({ code: "custom", path: ["widgets"], message: "Widget IDs must be unique." })
		}
		for (const [breakpoint, cols] of [
			["lg", 12],
			["md", 6],
			["sm", 1],
		] as const) {
			const layout = definition.layouts[breakpoint]
			if (!layout) continue
			const ids = new Set(layout.map(item => item.i))
			if (
				ids.size !== layout.length ||
				ids.size !== widgetIds.size ||
				[...ids].some(id => !widgetIds.has(id))
			) {
				context.addIssue({
					code: "custom",
					path: ["layouts", breakpoint],
					message: "Every widget must appear exactly once in each saved layout.",
				})
			}
			if (layout.some(item => item.x + item.w > cols || item.y + item.h > 212)) {
				context.addIssue({
					code: "custom",
					path: ["layouts", breakpoint],
					message: "Widget geometry exceeds the grid bounds.",
				})
			}
			for (let index = 0; index < layout.length; index++) {
				const item = layout[index]!
				if (
					layout
						.slice(index + 1)
						.some(
							other =>
								item.x < other.x + other.w &&
								item.x + item.w > other.x &&
								item.y < other.y + other.h &&
								item.y + item.h > other.y
						)
				) {
					context.addIssue({
						code: "custom",
						path: ["layouts", breakpoint],
						message: "Widgets cannot overlap.",
					})
					break
				}
			}
		}
	})
export type CompanyBiDefinition = z.infer<typeof CompanyBiDefinitionSchema>

const DEFAULT_WIDGETS: readonly [CompanyBiDatasetKey, CompanyBiVisualization][] = [
	["revenue", "metric"],
	["expenses", "metric"],
	["profit", "metric"],
	["collections", "metric"],
	["receivables", "metric"],
	["payables", "metric"],
	["profitability-trend", "bar"],
	["collections-trend", "line"],
	["expenses-by-account", "donut"],
	["revenue-by-customer", "bar"],
]

/** A read-only virtual preset; callers receive a fresh object, never shared state. */
export function createDefaultCompanyBiDefinition(): CompanyBiDefinition {
	const widgets = DEFAULT_WIDGETS.map(([datasetKey, visualization], index) => ({
		id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
		title: getCompanyBiDataset(datasetKey).label,
		datasetKey,
		visualization,
	}))
	return {
		widgets,
		layouts: {
			lg: widgets.map((widget, index) =>
				index < 6
					? { i: widget.id, x: (index % 3) * 4, y: Math.floor(index / 3) * 2, w: 4, h: 2 }
					: {
							i: widget.id,
							x: ((index - 6) % 2) * 6,
							y: 4 + Math.floor((index - 6) / 2) * 5,
							w: 6,
							h: 5,
						}
			),
		},
	}
}

const IsoDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(
		value => {
			const date = new Date(`${value}T00:00:00.000Z`)
			return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
		},
		{ message: "Enter a valid calendar date." }
	)
const SignedMoneySchema = z.string().regex(/^-?\d+(?:\.\d+)?$/)

export const CompanyBiFiltersSchema = z
	.object({
		dateFrom: IsoDateSchema,
		dateTo: IsoDateSchema,
		branchId: z.number().int().positive().optional(),
		granularity: z.enum(["day", "week", "month"]).default("month"),
	})
	.strict()
	.refine(filters => filters.dateFrom <= filters.dateTo, {
		message: "The start date must not be after the end date.",
		path: ["dateTo"],
	})
export type CompanyBiFilters = z.infer<typeof CompanyBiFiltersSchema>

export const CompanyBiDefinitionResponseSchema = z.object({
	definition: CompanyBiDefinitionSchema,
	revision: z.number().int().nonnegative(),
	updatedAt: z.string().nullable(),
	canEdit: z.boolean(),
})
export type CompanyBiDefinitionResponse = z.infer<typeof CompanyBiDefinitionResponseSchema>
export const SaveCompanyBiDefinitionSchema = z
	.object({
		definition: CompanyBiDefinitionSchema,
		expectedRevision: z.number().int().nonnegative(),
	})
	.strict()
export type SaveCompanyBiDefinition = z.infer<typeof SaveCompanyBiDefinitionSchema>

export const CompanyBiDatasetSchema = z.object({
	key: CompanyBiDatasetKeySchema,
	label: z.string(),
	status: z.enum(["ready", "empty", "unavailable"]),
	detail: z.string(),
	series: z.array(z.object({ key: z.string(), label: z.string() })),
	rows: z.array(
		z.object({
			key: z.string(),
			label: z.string(),
			values: z.record(z.string(), SignedMoneySchema),
		})
	),
	total: SignedMoneySchema.nullable(),
	comparison: z
		.object({
			previous: SignedMoneySchema,
			change: SignedMoneySchema,
			percent: z.number().finite().nullable(),
		})
		.nullable(),
	current: z.boolean(),
})
export type CompanyBiDataset = z.infer<typeof CompanyBiDatasetSchema>
export const CompanyBiSnapshotSchema = z.object({
	generatedAt: z.string(),
	filters: CompanyBiFiltersSchema,
	branches: z.array(z.object({ id: z.number().int().positive(), name: z.string() })),
	datasets: z.array(CompanyBiDatasetSchema),
})
export type CompanyBiSnapshot = z.infer<typeof CompanyBiSnapshotSchema>

export const CompanyBiRecordsQuerySchema = CompanyBiFiltersSchema.safeExtend({
	datasetKey: CompanyBiDatasetKeySchema,
	bucketKey: z.string().max(100).optional(),
	seriesKey: z.string().max(40).optional(),
	page: z.number().int().positive().default(1),
	pageSize: z.number().int().positive().max(100).default(25),
})
export type CompanyBiRecordsQuery = z.infer<typeof CompanyBiRecordsQuerySchema>
export const CompanyBiRecordsResponseSchema = z.object({
	datasetKey: CompanyBiDatasetKeySchema,
	label: z.string(),
	rows: z.array(
		z.object({
			id: z.string(),
			date: z.string(),
			reference: z.string(),
			description: z.string(),
			party: z.string().nullable(),
			amount: SignedMoneySchema,
			sourceHref: z.string().nullable(),
		})
	),
	total: z.number().int().nonnegative(),
	aggregateTotal: SignedMoneySchema,
	page: z.number().int().positive(),
	pageSize: z.number().int().positive(),
})
export type CompanyBiRecordsResponse = z.infer<typeof CompanyBiRecordsResponseSchema>

export const CompanyBiExportInputSchema = CompanyBiFiltersSchema.safeExtend({
	format: z.enum(["pdf", "xlsx"]),
	revision: z.number().int().nonnegative(),
})
export type CompanyBiExportInput = z.infer<typeof CompanyBiExportInputSchema>
export const CompanyBiExportResponseSchema = z.object({
	snapshot: CompanyBiSnapshotSchema,
	definition: CompanyBiDefinitionSchema,
	revision: z.number().int().nonnegative(),
	generatedAt: z.string(),
	auditEntityId: z.string(),
	format: z.enum(["pdf", "xlsx"]),
})
export type CompanyBiExportResponse = z.infer<typeof CompanyBiExportResponseSchema>
