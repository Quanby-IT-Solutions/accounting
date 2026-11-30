import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ExportXReadingSchema,
	GenerateXReadingSchema,
	ListXReadingsSchema,
	PrintXReadingSchema,
	ReadingAutomationHealthSchema,
	ReviewXReadingSchema,
	SalesSummaryPdfSchema,
	SalesSummaryQuerySchema,
	SalesSummaryReadingSchema,
	UpdateXReadingSchema,
	XReadingIdSchema,
	XReadingSchema,
} from "./x-readings.schema.js"

const X_READINGS_TAG = "X Readings"

export const xReadingsContract = {
	health: oc
		.route({
			method: "GET",
			path: "/x-readings/automation-health",
			summary: "Get X-reading automation health",
			tags: [X_READINGS_TAG],
		})
		.output(ReadingAutomationHealthSchema),

	list: oc
		.route({
			method: "GET",
			path: "/x-readings",
			summary: "List X readings",
			tags: [X_READINGS_TAG],
		})
		.input(ListXReadingsSchema.optional())
		.output(z.array(XReadingSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/x-readings/{id}",
			summary: "Get X reading detail",
			tags: [X_READINGS_TAG],
		})
		.input(XReadingIdSchema)
		.output(XReadingSchema),

	generate: oc
		.route({
			method: "POST",
			path: "/x-readings",
			summary: "Generate an X reading for a terminal/shift",
			tags: [X_READINGS_TAG],
		})
		.input(GenerateXReadingSchema)
		.output(XReadingSchema),

	review: oc
		.route({
			method: "POST",
			path: "/x-readings/{id}/review",
			summary: "Mark an X reading as reviewed",
			tags: [X_READINGS_TAG],
		})
		.input(ReviewXReadingSchema)
		.output(XReadingSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/x-readings/{id}",
			summary: "Update review notes / variance reason / annotations",
			tags: [X_READINGS_TAG],
		})
		.input(UpdateXReadingSchema)
		.output(XReadingSchema),

	print: oc
		.route({
			method: "POST",
			path: "/x-readings/{id}/print",
			summary: "Record an X reading print",
			tags: [X_READINGS_TAG],
		})
		.input(PrintXReadingSchema)
		.output(XReadingSchema),

	export: oc
		.route({
			method: "POST",
			path: "/x-readings/{id}/export",
			summary: "Record an X reading export",
			tags: [X_READINGS_TAG],
		})
		.input(ExportXReadingSchema)
		.output(XReadingSchema),

	summary: oc
		.route({
			method: "GET",
			path: "/x-readings/summary/current",
			summary: "X reading sales summary for the workspace",
			tags: [X_READINGS_TAG],
		})
		.input(SalesSummaryQuerySchema)
		.output(SalesSummaryReadingSchema),

	generateSummary: oc
		.route({
			method: "POST",
			path: "/x-readings/summary/current",
			summary: "Generate an X reading sales summary for the workspace",
			tags: [X_READINGS_TAG],
		})
		.input(SalesSummaryQuerySchema)
		.output(SalesSummaryReadingSchema),

	summaryPdf: oc
		.route({
			method: "GET",
			path: "/x-readings/summary/current/pdf",
			summary: "Download the X reading sales summary PDF",
			tags: [X_READINGS_TAG],
		})
		.input(SalesSummaryQuerySchema)
		.output(SalesSummaryPdfSchema),
} as const

export type XReadingsContract = typeof xReadingsContract
