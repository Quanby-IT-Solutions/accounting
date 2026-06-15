import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	BiAnnotationIdSchema,
	BiAnnotationSchema,
	BiDashboardExportSchema,
	BiDashboardSchema,
	BiDashboardWidgetIdSchema,
	BiDashboardWidgetSchema,
	BiDeleteResponseSchema,
	BiKpiIdSchema,
	BiKpiSnapshotSchema,
	CreateBiAnnotationSchema,
	CreateBiDashboardWidgetSchema,
	CreateBiKpiSchema,
	ExportBiDashboardSchema,
	GetBiDashboardSchema,
	ListBiAnnotationsSchema,
	ListBiDashboardWidgetsSchema,
	ListBiKpisSchema,
	UpdateBiAnnotationSchema,
	UpdateBiDashboardWidgetSchema,
	UpdateBiKpiSchema,
} from "./bi-analytics.schema.js"

const BI_ANALYTICS_TAG = "Business Intelligence & Analytics"

export const biDashboardContract = {
	get: oc
		.route({
			method: "GET",
			path: "/bi-analytics/dashboard",
			summary: "Get BI dashboard overview",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(GetBiDashboardSchema.optional())
		.output(BiDashboardSchema),
	export: oc
		.route({
			method: "POST",
			path: "/bi-analytics/dashboard/export",
			summary: "Record a BI dashboard export",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(ExportBiDashboardSchema)
		.output(BiDashboardExportSchema),
} as const

export const biDashboardWidgetsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/bi-analytics/widgets",
			summary: "List BI dashboard widgets for the current user",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(ListBiDashboardWidgetsSchema.optional())
		.output(z.array(BiDashboardWidgetSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/bi-analytics/widgets",
			summary: "Create a BI dashboard widget for the current user",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(CreateBiDashboardWidgetSchema)
		.output(BiDashboardWidgetSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/bi-analytics/widgets/{id}",
			summary: "Update a BI dashboard widget",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(UpdateBiDashboardWidgetSchema)
		.output(BiDashboardWidgetSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/bi-analytics/widgets/{id}",
			summary: "Delete a BI dashboard widget",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(BiDashboardWidgetIdSchema)
		.output(BiDeleteResponseSchema),
} as const

export const biKpisContract = {
	list: oc
		.route({
			method: "GET",
			path: "/bi-analytics/kpis",
			summary: "List BI KPI monitor snapshots",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(ListBiKpisSchema.optional())
		.output(z.array(BiKpiSnapshotSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/bi-analytics/kpis",
			summary: "Create a BI KPI definition",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(CreateBiKpiSchema)
		.output(BiKpiSnapshotSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/bi-analytics/kpis/{id}",
			summary: "Update a BI KPI definition",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(UpdateBiKpiSchema)
		.output(BiKpiSnapshotSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/bi-analytics/kpis/{id}",
			summary: "Delete a BI KPI definition",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(BiKpiIdSchema)
		.output(BiDeleteResponseSchema),
} as const

export const biAnnotationsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/bi-analytics/annotations",
			summary: "List BI annotations",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(ListBiAnnotationsSchema.optional())
		.output(z.array(BiAnnotationSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/bi-analytics/annotations",
			summary: "Create a BI annotation",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(CreateBiAnnotationSchema)
		.output(BiAnnotationSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/bi-analytics/annotations/{id}",
			summary: "Update a BI annotation",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(UpdateBiAnnotationSchema)
		.output(BiAnnotationSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/bi-analytics/annotations/{id}",
			summary: "Delete a BI annotation",
			tags: [BI_ANALYTICS_TAG],
		})
		.input(BiAnnotationIdSchema)
		.output(BiDeleteResponseSchema),
} as const
