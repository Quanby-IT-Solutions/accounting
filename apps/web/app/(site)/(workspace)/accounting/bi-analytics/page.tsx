"use client"

import { useMemo, useState } from "react"
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig,
} from "@/core/components/ui/chart"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useBiAnnotationsQuery,
	useBiDashboardQuery,
	useBiDashboardWidgetsQuery,
	useBiKpisQuery,
	useCreateBiAnnotationMutation,
	useCreateBiDashboardWidgetMutation,
	useCreateBiKpiMutation,
	useDeleteBiAnnotationMutation,
	useDeleteBiDashboardWidgetMutation,
	useDeleteBiKpiMutation,
	useUpdateBiAnnotationMutation,
	useUpdateBiDashboardWidgetMutation,
	useUpdateBiKpiMutation,
	type BiAnnotation,
	type BiDashboard,
	type BiDashboardWidget,
	type BiKpiSnapshot,
} from "@/features/bi-analytics/api/use-bi-analytics"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModuleSearchFilterRow,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"

type BiTab = "dashboard" | "kpis" | "predictive" | "financial-health"

type WidgetFormState = {
	title: string
	widgetType: BiDashboardWidget["widgetType"]
	metricKey: string
	positionOrder: string
	isActive: boolean
}

type KpiFormState = {
	name: string
	metricType: BiKpiSnapshot["metricType"]
	targetValue: string
	unit: string
	description: string
	isActive: boolean
}

type AnnotationFormState = {
	widgetId: string
	kpiId: string
	comment: string
}

const NO_LINK_VALUE = "__none"

const WIDGET_TYPE_OPTIONS: Array<{ value: BiDashboardWidget["widgetType"]; label: string }> = [
	{ value: "summary", label: "Summary Card" },
	{ value: "trend", label: "Trend Watch" },
	{ value: "health", label: "Health Score" },
	{ value: "forecast", label: "Forecast" },
	{ value: "kpi-monitor", label: "KPI Monitor" },
	{ value: "annotation-feed", label: "Annotation Feed" },
]

const KPI_METRIC_OPTIONS: Array<{
	value: BiKpiSnapshot["metricType"]
	label: string
	unit: string
}> = [
	{ value: "budget-utilization", label: "Budget Utilization", unit: "%" },
	{ value: "release-utilization", label: "Release Utilization", unit: "%" },
	{ value: "collection-efficiency", label: "Collection Efficiency", unit: "%" },
	{ value: "revenue-coverage", label: "Revenue Coverage", unit: "%" },
	{ value: "bank-reconciliation", label: "Bank Reconciliation", unit: "%" },
	{ value: "cash-runway", label: "Cash Runway", unit: "months" },
]

const WIDGET_METRIC_OPTIONS = [
	{ value: "approvedBudget", label: "Approved Budget" },
	{ value: "releasedFunds", label: "Released Funds" },
	{ value: "utilizedFunds", label: "Utilized Funds" },
	{ value: "revenueCollected", label: "Revenue Collected" },
	{ value: "billedAmount", label: "Billed Amount" },
	{ value: "collectedAmount", label: "Collected Amount" },
	{ value: "totalBankBalance", label: "Total Bank Balance" },
	{ value: "availableBalance", label: "Available Balance" },
	{ value: "budgetUtilizationRate", label: "Budget Utilization Rate" },
	{ value: "releaseUtilizationRate", label: "Release Utilization Rate" },
	{ value: "collectionEfficiencyRate", label: "Collection Efficiency Rate" },
	{ value: "revenueCoverageRate", label: "Revenue Coverage Rate" },
	{ value: "bankReconciliationRate", label: "Bank Reconciliation Rate" },
	{ value: "cashRunwayMonths", label: "Cash Runway" },
	{ value: "healthScore", label: "Financial Health Score" },
	{ value: "projectedEndingCash", label: "Projected Ending Cash" },
	{ value: "onTrackKpis", label: "On-Track KPI Count" },
	{ value: "annotationCount", label: "Annotation Count" },
] as const

const dashboardChartConfig = {
	revenueAmount: { label: "Revenue", color: "#0ea5e9" },
	expenditureAmount: { label: "Expenditure", color: "#ef4444" },
	collectionAmount: { label: "Collections", color: "#10b981" },
	netCashAmount: { label: "Net Cash", color: "#8b5cf6" },
} satisfies ChartConfig

const forecastChartConfig = {
	projectedRevenue: { label: "Projected Revenue", color: "#0ea5e9" },
	projectedExpenditure: { label: "Projected Expenditure", color: "#ef4444" },
	projectedCollections: { label: "Projected Collections", color: "#10b981" },
} satisfies ChartConfig

const fundSourceChartConfig = {
	releasedAmount: { label: "Released", color: "#0ea5e9" },
	utilizedAmount: { label: "Utilized", color: "#f97316" },
} satisfies ChartConfig

function buildEmptyWidgetForm(nextPosition = 1): WidgetFormState {
	return {
		title: "",
		widgetType: "summary",
		metricKey: "approvedBudget",
		positionOrder: String(nextPosition),
		isActive: true,
	}
}

function buildEmptyKpiForm(): KpiFormState {
	return {
		name: "",
		metricType: "budget-utilization",
		targetValue: "85",
		unit: "%",
		description: "",
		isActive: true,
	}
}

function buildEmptyAnnotationForm(): AnnotationFormState {
	return {
		widgetId: NO_LINK_VALUE,
		kpiId: NO_LINK_VALUE,
		comment: "",
	}
}

function extractMetricKey(widget: BiDashboardWidget) {
	const value = widget.config?.metricKey
	return typeof value === "string" && value.trim().length > 0 ? value : "approvedBudget"
}

function formatCurrency(value: string | number) {
	const parsed = typeof value === "number" ? value : Number(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
}

function formatCompactCurrency(value: number) {
	return new Intl.NumberFormat("en-PH", {
		notation: "compact",
		maximumFractionDigits: 1,
	}).format(Number.isFinite(value) ? value : 0)
}

function formatPercent(value: number) {
	return `${value.toFixed(2)}%`
}

function formatDateTime(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function formatAnnotationDate(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function formatKpiValue(kpi: BiKpiSnapshot) {
	if (kpi.unit === "%") return formatPercent(kpi.currentValue)
	if (kpi.unit === "months") return `${kpi.currentValue.toFixed(2)} months`
	return formatCurrency(kpi.currentValue)
}

function formatKpiTarget(kpi: BiKpiSnapshot) {
	if (kpi.unit === "%") return formatPercent(kpi.targetValue)
	if (kpi.unit === "months") return `${kpi.targetValue.toFixed(2)} months`
	return formatCurrency(kpi.targetValue)
}

function getKpiStatusClass(status: BiKpiSnapshot["status"]) {
	if (status === "On Track") return "bg-emerald-100 text-emerald-700"
	if (status === "Watch") return "bg-amber-100 text-amber-800"
	return "bg-rose-100 text-rose-700"
}

function getHealthStatusClass(status: BiDashboard["financialHealth"]["status"]) {
	if (status === "Healthy") return "bg-emerald-100 text-emerald-700"
	if (status === "Watch") return "bg-amber-100 text-amber-800"
	return "bg-rose-100 text-rose-700"
}

function getSignalStatusClass(status: BiDashboard["financialHealth"]["signals"][number]["status"]) {
	if (status === "good") return "border-emerald-200 bg-emerald-50 text-emerald-700"
	if (status === "warning") return "border-amber-200 bg-amber-50 text-amber-800"
	return "border-rose-200 bg-rose-50 text-rose-700"
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim()) return error.message
	return fallback
}

function getWidgetDisplayValue(
	widget: BiDashboardWidget,
	dashboard: BiDashboard,
	kpis: BiKpiSnapshot[],
	annotations: BiAnnotation[]
): { value: string; helper: string } {
	const metricKey = extractMetricKey(widget)
	const onTrackKpis = kpis.filter(kpi => kpi.status === "On Track").length
	const metricMap: Record<string, { value: string; helper: string }> = {
		approvedBudget: {
			value: formatCurrency(dashboard.totals.approvedBudget),
			helper: "Approved budget envelope for the selected fiscal year.",
		},
		releasedFunds: {
			value: formatCurrency(dashboard.totals.releasedFunds),
			helper: "Total fund releases already cleared into the treasury picture.",
		},
		utilizedFunds: {
			value: formatCurrency(dashboard.totals.utilizedFunds),
			helper: "Actual expenditure already recognized in reports.",
		},
		revenueCollected: {
			value: formatCurrency(dashboard.totals.revenueCollected),
			helper: "Revenue collections recognized across approved finance records.",
		},
		billedAmount: {
			value: formatCurrency(dashboard.totals.billedAmount),
			helper: "Total billing exposure tracked in Billing & Collections.",
		},
		collectedAmount: {
			value: formatCurrency(dashboard.totals.collectedAmount),
			helper: "Actual billing collections realized against issued bills.",
		},
		totalBankBalance: {
			value: formatCurrency(dashboard.totals.totalBankBalance),
			helper: "Latest active treasury bank balance snapshot.",
		},
		availableBalance: {
			value: formatCurrency(dashboard.totals.availableBalance),
			helper: "Bank balance after accounting for pending releases.",
		},
		budgetUtilizationRate: {
			value: formatPercent(dashboard.indicators.budgetUtilizationRate),
			helper: "Spending against approved budget ceiling.",
		},
		releaseUtilizationRate: {
			value: formatPercent(dashboard.indicators.releaseUtilizationRate),
			helper: "Utilization against already released funds.",
		},
		collectionEfficiencyRate: {
			value: formatPercent(dashboard.indicators.collectionEfficiencyRate),
			helper: "Collections recovered against billed obligations.",
		},
		revenueCoverageRate: {
			value: formatPercent(dashboard.indicators.revenueCoverageRate),
			helper: "Revenue coverage versus actual expenditure.",
		},
		bankReconciliationRate: {
			value: formatPercent(dashboard.indicators.bankReconciliationRate),
			helper: "Treasury bank transactions already reconciled.",
		},
		cashRunwayMonths: {
			value: `${dashboard.indicators.cashRunwayMonths.toFixed(2)} months`,
			helper: "Estimated cash runway from current available balance.",
		},
		healthScore: {
			value: `${dashboard.financialHealth.score}/100`,
			helper: dashboard.financialHealth.summary,
		},
		projectedEndingCash: {
			value: formatCurrency(dashboard.forecast.projectedEndingCash),
			helper: `${dashboard.forecast.confidence} confidence forecast for the next ${dashboard.forecast.horizonMonths} months.`,
		},
		onTrackKpis: {
			value: `${onTrackKpis} / ${kpis.length}`,
			helper: "KPIs currently meeting or exceeding target.",
		},
		annotationCount: {
			value: `${annotations.length}`,
			helper: "Active collaboration notes across dashboards and KPI reviews.",
		},
	}

	const defaultDisplay = metricMap.approvedBudget ?? {
		value: "—",
		helper: "Metric unavailable.",
	}
	const fallback = metricMap[metricKey] ?? defaultDisplay
	if (widget.widgetType === "health") return metricMap.healthScore ?? defaultDisplay
	if (widget.widgetType === "forecast") return metricMap.projectedEndingCash ?? defaultDisplay
	if (widget.widgetType === "kpi-monitor") return metricMap.onTrackKpis ?? defaultDisplay
	if (widget.widgetType === "annotation-feed") return metricMap.annotationCount ?? defaultDisplay
	return fallback
}

function EmptyTableRow({ colSpan, message }: { colSpan: number; message: string }) {
	return (
		<tr>
			<td colSpan={colSpan} className="text-muted-foreground px-4 py-8 text-center text-sm">
				{message}
			</td>
		</tr>
	)
}

export default function BiAnalyticsPage() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const isEnabled = !isSessionLoading && Boolean(session?.user)
	const currentYear = new Date().getFullYear()
	const fiscalYearOptions = useMemo(
		() => [String(currentYear - 1), String(currentYear), String(currentYear + 1)],
		[currentYear]
	)

	const [activeTab, setActiveTab] = useState<BiTab>("dashboard")
	const [fiscalYear, setFiscalYear] = useState(String(currentYear))
	const [widgetSearch, setWidgetSearch] = useState("")
	const [kpiSearch, setKpiSearch] = useState("")
	const [annotationSearch, setAnnotationSearch] = useState("")
	const [editingWidget, setEditingWidget] = useState<BiDashboardWidget | null>(null)
	const [editingKpi, setEditingKpi] = useState<BiKpiSnapshot | null>(null)
	const [editingAnnotation, setEditingAnnotation] = useState<BiAnnotation | null>(null)

	const dashboardQuery = useBiDashboardQuery({ fiscalYear }, isEnabled)
	const widgetsQuery = useBiDashboardWidgetsQuery(undefined, isEnabled)
	const kpisQuery = useBiKpisQuery({ fiscalYear }, isEnabled)
	const annotationsQuery = useBiAnnotationsQuery(undefined, isEnabled)

	const createWidgetMutation = useCreateBiDashboardWidgetMutation()
	const updateWidgetMutation = useUpdateBiDashboardWidgetMutation()
	const deleteWidgetMutation = useDeleteBiDashboardWidgetMutation()
	const createKpiMutation = useCreateBiKpiMutation()
	const updateKpiMutation = useUpdateBiKpiMutation()
	const deleteKpiMutation = useDeleteBiKpiMutation()
	const createAnnotationMutation = useCreateBiAnnotationMutation()
	const updateAnnotationMutation = useUpdateBiAnnotationMutation()
	const deleteAnnotationMutation = useDeleteBiAnnotationMutation()

	const widgets = widgetsQuery.data ?? []
	const kpis = kpisQuery.data ?? []
	const annotations = annotationsQuery.data ?? []
	const dashboard = dashboardQuery.data

	const [widgetForm, setWidgetForm] = useState<WidgetFormState>(buildEmptyWidgetForm())
	const [kpiForm, setKpiForm] = useState<KpiFormState>(buildEmptyKpiForm())
	const [annotationForm, setAnnotationForm] = useState<AnnotationFormState>(
		buildEmptyAnnotationForm()
	)

	const pageError =
		dashboardQuery.error ?? widgetsQuery.error ?? kpisQuery.error ?? annotationsQuery.error
	const isInitialLoading =
		(dashboardQuery.isLoading ||
			widgetsQuery.isLoading ||
			kpisQuery.isLoading ||
			annotationsQuery.isLoading) &&
		!dashboard &&
		widgets.length === 0 &&
		kpis.length === 0 &&
		annotations.length === 0

	const filteredWidgets = useMemo(() => {
		const needle = widgetSearch.trim().toLowerCase()
		if (!needle) return widgets
		return widgets.filter(widget =>
			[widget.title, widget.widgetType, extractMetricKey(widget)]
				.join(" ")
				.toLowerCase()
				.includes(needle)
		)
	}, [widgetSearch, widgets])

	const filteredKpis = useMemo(() => {
		const needle = kpiSearch.trim().toLowerCase()
		if (!needle) return kpis
		return kpis.filter(kpi =>
			[kpi.name, kpi.metricType, kpi.description ?? "", kpi.insight]
				.join(" ")
				.toLowerCase()
				.includes(needle)
		)
	}, [kpiSearch, kpis])

	const filteredAnnotations = useMemo(() => {
		const needle = annotationSearch.trim().toLowerCase()
		if (!needle) return annotations
		return annotations.filter(annotation =>
			[
				annotation.authorName,
				annotation.comment,
				annotation.widgetTitle ?? "",
				annotation.kpiName ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(needle)
		)
	}, [annotationSearch, annotations])

	const activeWidgets = useMemo(
		() =>
			(dashboard?.widgets ?? [])
				.slice()
				.sort((left, right) => left.positionOrder - right.positionOrder),
		[dashboard?.widgets]
	)
	const activeKpis = useMemo(() => kpis.filter(kpi => kpi.isActive), [kpis])

	const kpiSummary = useMemo(() => {
		const onTrack = activeKpis.filter(kpi => kpi.status === "On Track").length
		const watch = activeKpis.filter(kpi => kpi.status === "Watch").length
		const offTrack = activeKpis.filter(kpi => kpi.status === "Off Track").length
		return { onTrack, watch, offTrack }
	}, [activeKpis])

	const monthlyTrendChartData = useMemo(
		() =>
			(dashboard?.monthlyTrend ?? []).map(point => ({
				label: point.label,
				revenueAmount: Number(point.revenueAmount),
				expenditureAmount: Number(point.expenditureAmount),
				collectionAmount: Number(point.collectionAmount),
				netCashAmount: Number(point.netCashAmount),
			})),
		[dashboard?.monthlyTrend]
	)

	const fundSourceChartData = useMemo(
		() =>
			(dashboard?.fundSourceBreakdown ?? []).map(row => ({
				fundSource: row.fundSource,
				releasedAmount: Number(row.releasedAmount),
				utilizedAmount: Number(row.utilizedAmount),
			})),
		[dashboard?.fundSourceBreakdown]
	)

	const forecastChartData = useMemo(
		() =>
			(dashboard?.forecast.monthlyProjection ?? []).map(point => ({
				label: point.label,
				projectedRevenue: Number(point.projectedRevenue),
				projectedExpenditure: Number(point.projectedExpenditure),
				projectedCollections: Number(point.projectedCollections),
			})),
		[dashboard?.forecast.monthlyProjection]
	)

	function resetWidgetForm(nextPosition = widgets.length + 1) {
		setEditingWidget(null)
		setWidgetForm(buildEmptyWidgetForm(nextPosition))
	}

	function resetKpiForm() {
		setEditingKpi(null)
		setKpiForm(buildEmptyKpiForm())
	}

	function resetAnnotationForm() {
		setEditingAnnotation(null)
		setAnnotationForm(buildEmptyAnnotationForm())
	}

	function editWidget(widget: BiDashboardWidget) {
		setEditingWidget(widget)
		setWidgetForm({
			title: widget.title,
			widgetType: widget.widgetType,
			metricKey: extractMetricKey(widget),
			positionOrder: String(widget.positionOrder),
			isActive: widget.isActive,
		})
	}

	function editKpi(kpi: BiKpiSnapshot) {
		setEditingKpi(kpi)
		setKpiForm({
			name: kpi.name,
			metricType: kpi.metricType,
			targetValue: String(kpi.targetValue),
			unit: kpi.unit ?? "",
			description: kpi.description ?? "",
			isActive: kpi.isActive,
		})
	}

	function editAnnotation(annotation: BiAnnotation) {
		setEditingAnnotation(annotation)
		setAnnotationForm({
			widgetId: annotation.widgetId ? String(annotation.widgetId) : NO_LINK_VALUE,
			kpiId: annotation.kpiId ? String(annotation.kpiId) : NO_LINK_VALUE,
			comment: annotation.comment,
		})
	}

	async function handleSaveWidget() {
		if (!widgetForm.title.trim()) {
			toast.error("Widget title is required.")
			return
		}

		const payload = {
			title: widgetForm.title.trim(),
			widgetType: widgetForm.widgetType,
			config: { metricKey: widgetForm.metricKey || "approvedBudget" },
			positionOrder: Number(widgetForm.positionOrder || 0) || undefined,
			isActive: widgetForm.isActive,
		}

		try {
			if (editingWidget) {
				await updateWidgetMutation.mutateAsync({ id: editingWidget.id, ...payload })
				toast.success(`${editingWidget.title} updated.`)
			} else {
				await createWidgetMutation.mutateAsync(payload)
				toast.success("Dashboard widget created.")
			}
			resetWidgetForm(widgets.length + 1)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to save dashboard widget."))
		}
	}

	async function handleDeleteWidget(widget: BiDashboardWidget) {
		if (!window.confirm(`Delete ${widget.title}?`)) return
		try {
			await deleteWidgetMutation.mutateAsync({ id: widget.id })
			toast.success(`${widget.title} deleted.`)
			if (editingWidget?.id === widget.id) resetWidgetForm(widgets.length + 1)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete dashboard widget."))
		}
	}

	async function handleSaveKpi() {
		if (!kpiForm.name.trim()) {
			toast.error("KPI name is required.")
			return
		}
		if (Number(kpiForm.targetValue || 0) < 0) {
			toast.error("Target value must be non-negative.")
			return
		}

		const payload = {
			name: kpiForm.name.trim(),
			metricType: kpiForm.metricType,
			targetValue: Number(kpiForm.targetValue || 0).toFixed(2),
			unit: kpiForm.unit.trim() || undefined,
			description: kpiForm.description.trim() || undefined,
			isActive: kpiForm.isActive,
		}

		try {
			if (editingKpi) {
				await updateKpiMutation.mutateAsync({ id: editingKpi.id, ...payload })
				toast.success(`${editingKpi.name} updated.`)
			} else {
				await createKpiMutation.mutateAsync(payload)
				toast.success("KPI definition created.")
			}
			resetKpiForm()
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to save KPI definition."))
		}
	}

	async function handleDeleteKpi(kpi: BiKpiSnapshot) {
		if (!window.confirm(`Delete ${kpi.name}?`)) return
		try {
			await deleteKpiMutation.mutateAsync({ id: kpi.id })
			toast.success(`${kpi.name} deleted.`)
			if (editingKpi?.id === kpi.id) resetKpiForm()
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete KPI definition."))
		}
	}

	async function handleSaveAnnotation() {
		if (!annotationForm.comment.trim()) {
			toast.error("Annotation comment is required.")
			return
		}

		const payload = {
			widgetId:
				annotationForm.widgetId !== NO_LINK_VALUE ? Number(annotationForm.widgetId) : undefined,
			kpiId: annotationForm.kpiId !== NO_LINK_VALUE ? Number(annotationForm.kpiId) : undefined,
			comment: annotationForm.comment.trim(),
		}

		try {
			if (editingAnnotation) {
				await updateAnnotationMutation.mutateAsync({ id: editingAnnotation.id, ...payload })
				toast.success("Annotation updated.")
			} else {
				await createAnnotationMutation.mutateAsync(payload)
				toast.success("Annotation added.")
			}
			resetAnnotationForm()
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to save annotation."))
		}
	}

	async function handleDeleteAnnotation(annotation: BiAnnotation) {
		if (!window.confirm("Delete this annotation?")) return
		try {
			await deleteAnnotationMutation.mutateAsync({ id: annotation.id })
			toast.success("Annotation deleted.")
			if (editingAnnotation?.id === annotation.id) resetAnnotationForm()
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete annotation."))
		}
	}

	async function handleExportPdf() {
		if (!dashboard) return
		try {
			const [{ default: JsPdf }, { default: autoTable }] = await Promise.all([
				import("jspdf"),
				import("jspdf-autotable"),
			])
			const doc = new JsPdf({ orientation: "landscape", unit: "mm", format: "a4" })
			doc.setFontSize(16)
			doc.text("Business Intelligence & Analytics", 14, 14)
			doc.setFontSize(10)
			doc.text(
				`Fiscal Year ${dashboard.fiscalYear} • Generated ${formatDateTime(dashboard.generatedAt)}`,
				14,
				20
			)

			autoTable(doc, {
				startY: 26,
				head: [["Metric", "Value"]],
				body: [
					["Approved Budget", formatCurrency(dashboard.totals.approvedBudget)],
					["Released Funds", formatCurrency(dashboard.totals.releasedFunds)],
					["Utilized Funds", formatCurrency(dashboard.totals.utilizedFunds)],
					["Revenue Collected", formatCurrency(dashboard.totals.revenueCollected)],
					["Collection Efficiency", formatPercent(dashboard.indicators.collectionEfficiencyRate)],
					[
						"Health Score",
						`${dashboard.financialHealth.score}/100 (${dashboard.financialHealth.status})`,
					],
				],
			})

			autoTable(doc, {
				startY:
					((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
						26) + 8,
				head: [["KPI", "Target", "Current", "Status"]],
				body: filteredKpis
					.slice(0, 8)
					.map(kpi => [kpi.name, formatKpiTarget(kpi), formatKpiValue(kpi), kpi.status]),
			})

			autoTable(doc, {
				startY:
					((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
						60) + 8,
				head: [["Annotation", "Author", "Linked To", "Updated"]],
				body: filteredAnnotations
					.slice(0, 8)
					.map(annotation => [
						annotation.comment,
						annotation.authorName,
						annotation.widgetTitle ?? annotation.kpiName ?? "General Note",
						formatAnnotationDate(annotation.updatedAt),
					]),
			})

			doc.save(`bi-analytics-${dashboard.fiscalYear}.pdf`)
			toast.success("BI dashboard exported to PDF.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to export BI dashboard PDF."))
		}
	}

	async function handleExportXlsx() {
		if (!dashboard) return
		try {
			const XLSX = await import("xlsx")
			const workbook = XLSX.utils.book_new()

			const overviewSheet = XLSX.utils.aoa_to_sheet([
				["Business Intelligence & Analytics"],
				[`Fiscal Year ${dashboard.fiscalYear}`],
				["Generated", formatDateTime(dashboard.generatedAt)],
				[],
				["Metric", "Value"],
				["Approved Budget", dashboard.totals.approvedBudget],
				["Released Funds", dashboard.totals.releasedFunds],
				["Utilized Funds", dashboard.totals.utilizedFunds],
				["Revenue Collected", dashboard.totals.revenueCollected],
				["Billed Amount", dashboard.totals.billedAmount],
				["Collected Amount", dashboard.totals.collectedAmount],
				["Available Balance", dashboard.totals.availableBalance],
				["Health Score", dashboard.financialHealth.score],
			])
			XLSX.utils.book_append_sheet(workbook, overviewSheet, "Overview")

			const trendSheet = XLSX.utils.json_to_sheet(
				(dashboard.monthlyTrend ?? []).map(point => ({
					Month: point.label,
					Revenue: point.revenueAmount,
					Expenditure: point.expenditureAmount,
					Collections: point.collectionAmount,
					NetCash: point.netCashAmount,
				}))
			)
			XLSX.utils.book_append_sheet(workbook, trendSheet, "Trend")

			const kpiSheet = XLSX.utils.json_to_sheet(
				filteredKpis.map(kpi => ({
					KPI: kpi.name,
					MetricType: kpi.metricType,
					Target: kpi.targetValue,
					Current: kpi.currentValue,
					Variance: kpi.varianceValue,
					Status: kpi.status,
					Insight: kpi.insight,
				}))
			)
			XLSX.utils.book_append_sheet(workbook, kpiSheet, "KPI Monitor")

			const healthSheet = XLSX.utils.json_to_sheet(
				(dashboard.departmentPerformance ?? []).map(row => ({
					Department: row.departmentName,
					Budget: row.budgetAmount,
					Actual: row.actualAmount,
					Variance: row.varianceAmount,
					UtilizationRate: row.utilizationRate,
				}))
			)
			XLSX.utils.book_append_sheet(workbook, healthSheet, "Dept Health")

			const annotationSheet = XLSX.utils.json_to_sheet(
				filteredAnnotations.map(annotation => ({
					Author: annotation.authorName,
					Widget: annotation.widgetTitle ?? "",
					KPI: annotation.kpiName ?? "",
					Comment: annotation.comment,
					UpdatedAt: annotation.updatedAt,
				}))
			)
			XLSX.utils.book_append_sheet(workbook, annotationSheet, "Annotations")

			XLSX.writeFile(workbook, `bi-analytics-${dashboard.fiscalYear}.xlsx`)
			toast.success("BI dashboard exported to XLSX.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to export BI dashboard XLSX."))
		}
	}

	if (isSessionLoading || isInitialLoading) {
		return (
			<PsmsModulePage
				title="Business Intelligence & Analytics"
				description="Monitor financial performance, KPI attainment, predictive outlooks, and collaborative annotations in one executive workspace."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!session?.user) {
		return (
			<PsmsModulePage
				title="Business Intelligence & Analytics"
				description="Monitor financial performance, KPI attainment, predictive outlooks, and collaborative annotations in one executive workspace."
			>
				<div className="text-muted-foreground rounded-lg border bg-white p-8 text-sm">
					Sign in to access the BI and Analytics workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Business Intelligence & Analytics"
			description="Real-time monitoring, KPI management, predictive analytics, financial health evaluation, and collaborative annotations for management decision-making."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Select
						value={fiscalYear}
						onValueChange={value => setFiscalYear(value ?? String(currentYear))}
					>
						<SelectTrigger className="w-35 bg-white">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{fiscalYearOptions.map(option => (
								<SelectItem key={option} value={option}>
									FY {option}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Button variant="outline" onClick={() => void handleExportPdf()} disabled={!dashboard}>
						Export PDF
					</Button>
					<Button onClick={() => void handleExportXlsx()} disabled={!dashboard}>
						Export XLSX
					</Button>
				</div>
			}
		>
			<div className="space-y-5">
				{pageError ? (
					<div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
						{getErrorMessage(pageError, "Failed to load BI analytics data.")}
					</div>
				) : null}

				<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
					<ModuleMetricCard
						label="Available Balance"
						value={dashboard ? formatCurrency(dashboard.totals.availableBalance) : "₱0.00"}
					/>
					<ModuleMetricCard
						label="Budget Utilization"
						value={dashboard ? formatPercent(dashboard.indicators.budgetUtilizationRate) : "0.00%"}
					/>
					<ModuleMetricCard
						label="Health Score"
						value={dashboard ? `${dashboard.financialHealth.score}/100` : "0/100"}
					/>
					<ModuleMetricCard
						label="On-Track KPIs"
						value={`${kpiSummary.onTrack} / ${activeKpis.length}`}
					/>
				</div>

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as BiTab)}>
					<TabsList className="border-border/70 bg-muted/30 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						<TabsTrigger value="dashboard">Dashboard</TabsTrigger>
						<TabsTrigger value="kpis">KPI Monitor</TabsTrigger>
						<TabsTrigger value="predictive">Predictive Analytics</TabsTrigger>
						<TabsTrigger value="financial-health">Financial Health</TabsTrigger>
					</TabsList>

					<TabsContent value="dashboard" className="space-y-4 pt-3">
						<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
							{activeWidgets.length === 0 ? (
								<Card className="md:col-span-2 xl:col-span-3">
									<CardContent className="text-muted-foreground p-6 text-sm">
										No active dashboard widgets yet. Add one below to personalize the executive
										view.
									</CardContent>
								</Card>
							) : (
								activeWidgets.map(widget => {
									const widgetDisplay = dashboard
										? getWidgetDisplayValue(widget, dashboard, kpis, annotations)
										: { value: "—", helper: "Waiting for analytics data." }
									return (
										<Card key={widget.id} className="border-border/70">
											<CardHeader className="space-y-2">
												<div className="flex items-center justify-between gap-3">
													<CardTitle className="text-base">{widget.title}</CardTitle>
													<Badge variant="outline">{widget.widgetType}</Badge>
												</div>
												<CardDescription>{widgetDisplay.helper}</CardDescription>
											</CardHeader>
											<CardContent>
												<div className="text-2xl font-semibold tracking-tight">
													{widgetDisplay.value}
												</div>
											</CardContent>
										</Card>
									)
								})
							)}
						</div>

						<div className="grid gap-4 xl:grid-cols-2">
							<Card>
								<CardHeader>
									<CardTitle>Performance Trend</CardTitle>
									<CardDescription>
										Revenue, expenditure, collections, and net cash movement across the fiscal year.
									</CardDescription>
								</CardHeader>
								<CardContent>
									<ChartContainer config={dashboardChartConfig} className="h-72 w-full">
										<LineChart data={monthlyTrendChartData}>
											<CartesianGrid vertical={false} />
											<XAxis dataKey="label" tickLine={false} axisLine={false} />
											<YAxis
												tickFormatter={value => formatCompactCurrency(Number(value))}
												tickLine={false}
												axisLine={false}
											/>
											<ChartTooltip content={<ChartTooltipContent />} />
											<Line
												dataKey="revenueAmount"
												type="monotone"
												stroke="var(--color-revenueAmount)"
												strokeWidth={2}
												dot={false}
											/>
											<Line
												dataKey="expenditureAmount"
												type="monotone"
												stroke="var(--color-expenditureAmount)"
												strokeWidth={2}
												dot={false}
											/>
											<Line
												dataKey="collectionAmount"
												type="monotone"
												stroke="var(--color-collectionAmount)"
												strokeWidth={2}
												dot={false}
											/>
											<Line
												dataKey="netCashAmount"
												type="monotone"
												stroke="var(--color-netCashAmount)"
												strokeWidth={2}
												dot={false}
											/>
										</LineChart>
									</ChartContainer>
								</CardContent>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle>Fund Source Utilization</CardTitle>
									<CardDescription>
										Released versus utilized fund buckets using real release and expenditure lines.
									</CardDescription>
								</CardHeader>
								<CardContent>
									<ChartContainer config={fundSourceChartConfig} className="h-72 w-full">
										<BarChart data={fundSourceChartData}>
											<CartesianGrid vertical={false} />
											<XAxis dataKey="fundSource" tickLine={false} axisLine={false} />
											<YAxis
												tickFormatter={value => formatCompactCurrency(Number(value))}
												tickLine={false}
												axisLine={false}
											/>
											<ChartTooltip content={<ChartTooltipContent />} />
											<Bar
												dataKey="releasedAmount"
												fill="var(--color-releasedAmount)"
												radius={[4, 4, 0, 0]}
											/>
											<Bar
												dataKey="utilizedAmount"
												fill="var(--color-utilizedAmount)"
												radius={[4, 4, 0, 0]}
											/>
										</BarChart>
									</ChartContainer>
								</CardContent>
							</Card>
						</div>

						<div className="grid gap-4 xl:grid-cols-[1.3fr_0.7fr]">
							<Card>
								<CardHeader>
									<CardTitle>Dashboard Widget Settings</CardTitle>
									<CardDescription>
										Customize executive cards by metric, title, order, and activation state.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-4">
									<ModuleSearchFilterRow>
										<Input
											value={widgetSearch}
											onChange={event => setWidgetSearch(event.target.value)}
											placeholder="Search widgets"
											className="md:col-span-3"
										/>
										<Button variant="outline" onClick={() => resetWidgetForm(widgets.length + 1)}>
											New Widget
										</Button>
									</ModuleSearchFilterRow>

									<ModuleTableShell className="mt-0">
										<table className="w-full min-w-180 border-collapse text-sm">
											<thead>
												<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
													<th className="px-4 py-3">Title</th>
													<th className="px-4 py-3">Type</th>
													<th className="px-4 py-3">Metric</th>
													<th className="px-4 py-3">Order</th>
													<th className="px-4 py-3">State</th>
													<th className="px-4 py-3 text-right">Actions</th>
												</tr>
											</thead>
											<tbody>
												{filteredWidgets.length === 0 ? (
													<EmptyTableRow
														colSpan={6}
														message="No widgets match the current search."
													/>
												) : (
													filteredWidgets.map(widget => (
														<tr key={widget.id} className="border-t">
															<td className="px-4 py-3 font-medium">{widget.title}</td>
															<td className="px-4 py-3">{widget.widgetType}</td>
															<td className="px-4 py-3">{extractMetricKey(widget)}</td>
															<td className="px-4 py-3">{widget.positionOrder}</td>
															<td className="px-4 py-3">
																{widget.isActive ? "Active" : "Inactive"}
															</td>
															<td className="px-4 py-3 text-right">
																<div className="flex justify-end gap-2">
																	<Button
																		variant="outline"
																		className="h-8"
																		onClick={() => editWidget(widget)}
																	>
																		Edit
																	</Button>
																	<Button
																		className="h-8 bg-rose-600 text-white hover:bg-rose-700"
																		onClick={() => void handleDeleteWidget(widget)}
																	>
																		Delete
																	</Button>
																</div>
															</td>
														</tr>
													))
												)}
											</tbody>
										</table>
									</ModuleTableShell>
								</CardContent>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle>{editingWidget ? "Edit Widget" : "Add Widget"}</CardTitle>
									<CardDescription>
										Saved widgets shape the personalized dashboard cards shown to the current user.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-4">
									<div className="space-y-1.5">
										<Label>Widget Title</Label>
										<Input
											value={widgetForm.title}
											onChange={event =>
												setWidgetForm(prev => ({ ...prev, title: event.target.value }))
											}
											placeholder="Cash runway watch"
										/>
									</div>
									<div className="grid gap-3 md:grid-cols-2">
										<div className="space-y-1.5">
											<Label>Widget Type</Label>
											<Select
												value={widgetForm.widgetType}
												onValueChange={value =>
													setWidgetForm(prev =>
														value
															? {
																	...prev,
																	widgetType: value as WidgetFormState["widgetType"],
																}
															: prev
													)
												}
											>
												<SelectTrigger>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{WIDGET_TYPE_OPTIONS.map(option => (
														<SelectItem key={option.value} value={option.value}>
															{option.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
										<div className="space-y-1.5">
											<Label>Metric Source</Label>
											<Select
												value={widgetForm.metricKey}
												onValueChange={value =>
													setWidgetForm(prev => ({
														...prev,
														metricKey: value ?? prev.metricKey,
													}))
												}
											>
												<SelectTrigger>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{WIDGET_METRIC_OPTIONS.map(option => (
														<SelectItem key={option.value} value={option.value}>
															{option.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
									</div>
									<div className="grid gap-3 md:grid-cols-2">
										<div className="space-y-1.5">
											<Label>Position Order</Label>
											<Input
												type="number"
												value={widgetForm.positionOrder}
												onChange={event =>
													setWidgetForm(prev => ({ ...prev, positionOrder: event.target.value }))
												}
											/>
										</div>
										<label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
											<input
												type="checkbox"
												checked={widgetForm.isActive}
												onChange={event =>
													setWidgetForm(prev => ({ ...prev, isActive: event.target.checked }))
												}
											/>
											<span>Widget is active on the dashboard</span>
										</label>
									</div>
									<div className="flex gap-2">
										<Button onClick={() => void handleSaveWidget()}>
											{editingWidget ? "Save Widget" : "Create Widget"}
										</Button>
										<Button variant="outline" onClick={() => resetWidgetForm(widgets.length + 1)}>
											Clear
										</Button>
									</div>
								</CardContent>
							</Card>
						</div>
					</TabsContent>

					<TabsContent value="kpis" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
							<ModuleMetricCard label="Active KPIs" value={activeKpis.length} />
							<ModuleMetricCard label="On Track" value={kpiSummary.onTrack} />
							<ModuleMetricCard label="Watch" value={kpiSummary.watch} />
							<ModuleMetricCard label="Off Track" value={kpiSummary.offTrack} />
						</div>

						<div className="grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
							<Card>
								<CardHeader>
									<CardTitle>KPI Monitor</CardTitle>
									<CardDescription>
										Track target attainment and tune the KPI catalogue used by executive reviews.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-4">
									<ModuleSearchFilterRow>
										<Input
											value={kpiSearch}
											onChange={event => setKpiSearch(event.target.value)}
											placeholder="Search KPI name, description, or insight"
											className="md:col-span-3"
										/>
										<Button variant="outline" onClick={resetKpiForm}>
											New KPI
										</Button>
									</ModuleSearchFilterRow>

									<ModuleTableShell className="mt-0">
										<table className="w-full min-w-240 border-collapse text-sm">
											<thead>
												<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
													<th className="px-4 py-3">KPI</th>
													<th className="px-4 py-3">Target</th>
													<th className="px-4 py-3">Current</th>
													<th className="px-4 py-3">Attainment</th>
													<th className="px-4 py-3">Status</th>
													<th className="px-4 py-3">Insight</th>
													<th className="px-4 py-3 text-right">Actions</th>
												</tr>
											</thead>
											<tbody>
												{filteredKpis.length === 0 ? (
													<EmptyTableRow colSpan={7} message="No KPIs match the current search." />
												) : (
													filteredKpis.map(kpi => (
														<tr key={kpi.id} className="border-t align-top">
															<td className="px-4 py-3">
																<div className="font-medium">{kpi.name}</div>
																<div className="text-muted-foreground mt-1 text-xs">
																	{kpi.metricType}
																</div>
															</td>
															<td className="px-4 py-3">{formatKpiTarget(kpi)}</td>
															<td className="px-4 py-3 font-semibold">{formatKpiValue(kpi)}</td>
															<td className="px-4 py-3">{formatPercent(kpi.attainmentRate)}</td>
															<td className="px-4 py-3">
																<span
																	className={`rounded-full px-2 py-1 text-xs font-semibold ${getKpiStatusClass(kpi.status)}`}
																>
																	{kpi.status}
																</span>
															</td>
															<td className="text-muted-foreground px-4 py-3">{kpi.insight}</td>
															<td className="px-4 py-3 text-right">
																<div className="flex justify-end gap-2">
																	<Button
																		variant="outline"
																		className="h-8"
																		onClick={() => editKpi(kpi)}
																	>
																		Edit
																	</Button>
																	<Button
																		className="h-8 bg-rose-600 text-white hover:bg-rose-700"
																		onClick={() => void handleDeleteKpi(kpi)}
																	>
																		Delete
																	</Button>
																</div>
															</td>
														</tr>
													))
												)}
											</tbody>
										</table>
									</ModuleTableShell>
								</CardContent>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle>{editingKpi ? "Edit KPI" : "Add KPI"}</CardTitle>
									<CardDescription>
										Define monitor targets for dashboard oversight and management reviews.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-4">
									<div className="space-y-1.5">
										<Label>KPI Name</Label>
										<Input
											value={kpiForm.name}
											onChange={event =>
												setKpiForm(prev => ({ ...prev, name: event.target.value }))
											}
											placeholder="Collection Efficiency"
										/>
									</div>
									<div className="grid gap-3 md:grid-cols-2">
										<div className="space-y-1.5">
											<Label>Metric Type</Label>
											<Select
												value={kpiForm.metricType}
												onValueChange={value => {
													if (!value) return
													const selectedOption = KPI_METRIC_OPTIONS.find(
														option => option.value === value
													)
													setKpiForm(prev => ({
														...prev,
														metricType: value as KpiFormState["metricType"],
														unit: selectedOption?.unit ?? prev.unit,
													}))
												}}
											>
												<SelectTrigger>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{KPI_METRIC_OPTIONS.map(option => (
														<SelectItem key={option.value} value={option.value}>
															{option.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
										<div className="space-y-1.5">
											<Label>Target Value</Label>
											<Input
												type="number"
												step="0.01"
												value={kpiForm.targetValue}
												onChange={event =>
													setKpiForm(prev => ({ ...prev, targetValue: event.target.value }))
												}
											/>
										</div>
									</div>
									<div className="grid gap-3 md:grid-cols-2">
										<div className="space-y-1.5">
											<Label>Unit</Label>
											<Input
												value={kpiForm.unit}
												onChange={event =>
													setKpiForm(prev => ({ ...prev, unit: event.target.value }))
												}
												placeholder="%"
											/>
										</div>
										<label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
											<input
												type="checkbox"
												checked={kpiForm.isActive}
												onChange={event =>
													setKpiForm(prev => ({ ...prev, isActive: event.target.checked }))
												}
											/>
											<span>Include this KPI in monitoring</span>
										</label>
									</div>
									<div className="space-y-1.5">
										<Label>Description</Label>
										<textarea
											value={kpiForm.description}
											onChange={event =>
												setKpiForm(prev => ({ ...prev, description: event.target.value }))
											}
											rows={4}
											placeholder="Short monitoring rationale or executive note"
											className="w-full rounded-md border px-3 py-2 text-sm"
										/>
									</div>
									<div className="flex gap-2">
										<Button onClick={() => void handleSaveKpi()}>
											{editingKpi ? "Save KPI" : "Create KPI"}
										</Button>
										<Button variant="outline" onClick={resetKpiForm}>
											Clear
										</Button>
									</div>
								</CardContent>
							</Card>
						</div>
					</TabsContent>

					<TabsContent value="predictive" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard
								label="Projected Revenue"
								value={dashboard ? formatCurrency(dashboard.forecast.projectedRevenue) : "₱0.00"}
							/>
							<ModuleMetricCard
								label="Projected Expenditure"
								value={
									dashboard ? formatCurrency(dashboard.forecast.projectedExpenditure) : "₱0.00"
								}
							/>
							<ModuleMetricCard
								label="Projected Collections"
								value={
									dashboard ? formatCurrency(dashboard.forecast.projectedCollections) : "₱0.00"
								}
							/>
							<ModuleMetricCard
								label="Projected Ending Cash"
								value={dashboard ? formatCurrency(dashboard.forecast.projectedEndingCash) : "₱0.00"}
							/>
						</div>

						<div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
							<Card>
								<CardHeader>
									<div className="flex items-center justify-between gap-3">
										<div>
											<CardTitle>Projected Financial Outlook</CardTitle>
											<CardDescription>
												Rolling three-month forecast built from recent finance activity.
											</CardDescription>
										</div>
										{dashboard ? (
											<Badge variant="outline">{dashboard.forecast.confidence} confidence</Badge>
										) : null}
									</div>
								</CardHeader>
								<CardContent>
									<ChartContainer config={forecastChartConfig} className="h-72 w-full">
										<LineChart data={forecastChartData}>
											<CartesianGrid vertical={false} />
											<XAxis dataKey="label" tickLine={false} axisLine={false} />
											<YAxis
												tickFormatter={value => formatCompactCurrency(Number(value))}
												tickLine={false}
												axisLine={false}
											/>
											<ChartTooltip content={<ChartTooltipContent />} />
											<Line
												dataKey="projectedRevenue"
												type="monotone"
												stroke="var(--color-projectedRevenue)"
												strokeWidth={2}
												dot={false}
											/>
											<Line
												dataKey="projectedExpenditure"
												type="monotone"
												stroke="var(--color-projectedExpenditure)"
												strokeWidth={2}
												dot={false}
											/>
											<Line
												dataKey="projectedCollections"
												type="monotone"
												stroke="var(--color-projectedCollections)"
												strokeWidth={2}
												dot={false}
											/>
										</LineChart>
									</ChartContainer>
								</CardContent>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle>Forecast Assumptions</CardTitle>
									<CardDescription>
										Transparent assumptions keep the predictive layer reviewable and explainable.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-3 text-sm">
									{dashboard?.forecast.assumptions.map(assumption => (
										<div key={assumption} className="bg-muted/20 rounded-lg border px-3 py-2">
											{assumption}
										</div>
									))}
								</CardContent>
							</Card>
						</div>

						<Card>
							<CardHeader>
								<CardTitle>Historical Trend Reference</CardTitle>
								<CardDescription>
									Recent actuals that inform the forward-looking forecast.
								</CardDescription>
							</CardHeader>
							<CardContent>
								<ModuleTableShell className="mt-0">
									<table className="w-full min-w-220 border-collapse text-sm">
										<thead>
											<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
												<th className="px-4 py-3">Month</th>
												<th className="px-4 py-3 text-right">Revenue</th>
												<th className="px-4 py-3 text-right">Expenditure</th>
												<th className="px-4 py-3 text-right">Collections</th>
												<th className="px-4 py-3 text-right">Net Cash</th>
											</tr>
										</thead>
										<tbody>
											{dashboard?.monthlyTrend.length ? (
												dashboard.monthlyTrend.map(point => (
													<tr key={point.month} className="border-t">
														<td className="px-4 py-3">{point.label}</td>
														<td className="px-4 py-3 text-right">
															{formatCurrency(point.revenueAmount)}
														</td>
														<td className="px-4 py-3 text-right">
															{formatCurrency(point.expenditureAmount)}
														</td>
														<td className="px-4 py-3 text-right">
															{formatCurrency(point.collectionAmount)}
														</td>
														<td className="px-4 py-3 text-right">
															{formatCurrency(point.netCashAmount)}
														</td>
													</tr>
												))
											) : (
												<EmptyTableRow
													colSpan={5}
													message="No trend data is available yet for the selected fiscal year."
												/>
											)}
										</tbody>
									</table>
								</ModuleTableShell>
							</CardContent>
						</Card>
					</TabsContent>

					<TabsContent value="financial-health" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard
								label="Health Score"
								value={dashboard ? `${dashboard.financialHealth.score}/100` : "0/100"}
							/>
							<ModuleMetricCard
								label="Health Status"
								value={dashboard?.financialHealth.status ?? "Watch"}
							/>
							<ModuleMetricCard
								label="Cash Runway"
								value={
									dashboard
										? `${dashboard.indicators.cashRunwayMonths.toFixed(2)} months`
										: "0.00 months"
								}
							/>
							<ModuleMetricCard
								label="Bank Reconciliation"
								value={
									dashboard ? formatPercent(dashboard.indicators.bankReconciliationRate) : "0.00%"
								}
							/>
						</div>

						<div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
							<div className="space-y-4">
								<Card>
									<CardHeader>
										<div className="flex items-center justify-between gap-3">
											<div>
												<CardTitle>Financial Health Signals</CardTitle>
												<CardDescription>
													Composite health reading built from budget, revenue, collections, cash,
													and reconciliation indicators.
												</CardDescription>
											</div>
											{dashboard ? (
												<Badge className={getHealthStatusClass(dashboard.financialHealth.status)}>
													{dashboard.financialHealth.status}
												</Badge>
											) : null}
										</div>
									</CardHeader>
									<CardContent className="space-y-4">
										{dashboard ? (
											<div className="border-border/70 bg-muted/10 rounded-xl border p-4">
												<p className="text-3xl font-semibold tracking-tight">
													{dashboard.financialHealth.score}/100
												</p>
												<p className="text-muted-foreground mt-2 text-sm">
													{dashboard.financialHealth.summary}
												</p>
											</div>
										) : null}
										<div className="grid gap-3 md:grid-cols-2">
											{dashboard?.financialHealth.signals.map(signal => (
												<div
													key={signal.label}
													className={`rounded-xl border p-4 ${getSignalStatusClass(signal.status)}`}
												>
													<div className="flex items-center justify-between gap-3">
														<p className="font-semibold">{signal.label}</p>
														<span className="text-sm font-medium">{signal.value}</span>
													</div>
													<p className="mt-2 text-sm">{signal.detail}</p>
												</div>
											))}
										</div>
									</CardContent>
								</Card>

								<Card>
									<CardHeader>
										<CardTitle>Department Variance Watchlist</CardTitle>
										<CardDescription>
											Compares department budget envelopes against actual expenditure drawdown.
										</CardDescription>
									</CardHeader>
									<CardContent>
										<ModuleTableShell className="mt-0">
											<table className="w-full min-w-220 border-collapse text-sm">
												<thead>
													<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
														<th className="px-4 py-3">Department</th>
														<th className="px-4 py-3 text-right">Budget</th>
														<th className="px-4 py-3 text-right">Actual</th>
														<th className="px-4 py-3 text-right">Variance</th>
														<th className="px-4 py-3 text-right">Utilization</th>
													</tr>
												</thead>
												<tbody>
													{dashboard?.departmentPerformance.length ? (
														dashboard.departmentPerformance.map(row => (
															<tr key={row.departmentName} className="border-t">
																<td className="px-4 py-3 font-medium">{row.departmentName}</td>
																<td className="px-4 py-3 text-right">
																	{formatCurrency(row.budgetAmount)}
																</td>
																<td className="px-4 py-3 text-right">
																	{formatCurrency(row.actualAmount)}
																</td>
																<td className="px-4 py-3 text-right">
																	{formatCurrency(row.varianceAmount)}
																</td>
																<td className="px-4 py-3 text-right">
																	{formatPercent(row.utilizationRate)}
																</td>
															</tr>
														))
													) : (
														<EmptyTableRow
															colSpan={5}
															message="No department variance rows are available yet."
														/>
													)}
												</tbody>
											</table>
										</ModuleTableShell>
									</CardContent>
								</Card>
							</div>

							<div className="space-y-4">
								<Card>
									<CardHeader>
										<CardTitle>
											{editingAnnotation ? "Edit Annotation" : "Add Annotation"}
										</CardTitle>
										<CardDescription>
											Collaboration notes can be linked to a widget, a KPI, or kept as general
											management context.
										</CardDescription>
									</CardHeader>
									<CardContent className="space-y-4">
										<div className="grid gap-3 md:grid-cols-2">
											<div className="space-y-1.5">
												<Label>Linked Widget</Label>
												<Select
													value={annotationForm.widgetId}
													onValueChange={value =>
														setAnnotationForm(prev => ({
															...prev,
															widgetId: value ?? NO_LINK_VALUE,
														}))
													}
												>
													<SelectTrigger>
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value={NO_LINK_VALUE}>General note</SelectItem>
														{widgets.map(widget => (
															<SelectItem key={widget.id} value={String(widget.id)}>
																{widget.title}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</div>
											<div className="space-y-1.5">
												<Label>Linked KPI</Label>
												<Select
													value={annotationForm.kpiId}
													onValueChange={value =>
														setAnnotationForm(prev => ({
															...prev,
															kpiId: value ?? NO_LINK_VALUE,
														}))
													}
												>
													<SelectTrigger>
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value={NO_LINK_VALUE}>No KPI link</SelectItem>
														{kpis.map(kpi => (
															<SelectItem key={kpi.id} value={String(kpi.id)}>
																{kpi.name}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</div>
										</div>
										<div className="space-y-1.5">
											<Label>Comment</Label>
											<textarea
												value={annotationForm.comment}
												onChange={event =>
													setAnnotationForm(prev => ({ ...prev, comment: event.target.value }))
												}
												rows={5}
												placeholder="Explain a variance, flag a risk, or leave a management note for follow-through."
												className="w-full rounded-md border px-3 py-2 text-sm"
											/>
										</div>
										<div className="flex gap-2">
											<Button onClick={() => void handleSaveAnnotation()}>
												{editingAnnotation ? "Save Annotation" : "Add Annotation"}
											</Button>
											<Button variant="outline" onClick={resetAnnotationForm}>
												Clear
											</Button>
										</div>
									</CardContent>
								</Card>

								<Card>
									<CardHeader>
										<CardTitle>Annotation Feed</CardTitle>
										<CardDescription>
											Recent collaboration notes across widgets, KPIs, and general management
											review.
										</CardDescription>
									</CardHeader>
									<CardContent className="space-y-4">
										<Input
											value={annotationSearch}
											onChange={event => setAnnotationSearch(event.target.value)}
											placeholder="Search author, note, widget, or KPI"
										/>
										<div className="space-y-3">
											{filteredAnnotations.length === 0 ? (
												<div className="bg-muted/10 text-muted-foreground rounded-lg border px-4 py-6 text-sm">
													No annotations match the current search.
												</div>
											) : (
												filteredAnnotations.map(annotation => (
													<div key={annotation.id} className="rounded-xl border p-4">
														<div className="flex items-start justify-between gap-3">
															<div>
																<p className="font-semibold">{annotation.authorName}</p>
																<p className="text-muted-foreground mt-1 text-xs">
																	{annotation.widgetTitle ?? annotation.kpiName ?? "General note"} •{" "}
																	{formatAnnotationDate(annotation.updatedAt)}
																</p>
															</div>
															<div className="flex gap-2">
																<Button
																	variant="outline"
																	className="h-8"
																	onClick={() => editAnnotation(annotation)}
																>
																	Edit
																</Button>
																<Button
																	className="h-8 bg-rose-600 text-white hover:bg-rose-700"
																	onClick={() => void handleDeleteAnnotation(annotation)}
																>
																	Delete
																</Button>
															</div>
														</div>
														<p className="mt-3 text-sm leading-6">{annotation.comment}</p>
													</div>
												))
											)}
										</div>
									</CardContent>
								</Card>
							</div>
						</div>
					</TabsContent>
				</Tabs>
			</div>
		</PsmsModulePage>
	)
}
