import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	SalesSummaryPdfSchema,
	SalesSummaryReadingSchema,
} from "../x-readings/x-readings.schema.js"
import {
	CloseZReadingSchema,
	CorrectZReadingSchema,
	ExportZReadingSchema,
	FileZReadingSchema,
	ListZReadingsSchema,
	PrintZReadingSchema,
	ReadingAutomationHealthSchema,
	ReviewZReadingSchema,
	UpdateZReadingSchema,
	ZReadingIdSchema,
	ZReadingSchema,
	ZReadingSummaryQuerySchema,
} from "./z-readings.schema.js"

const Z_READINGS_TAG = "Z Readings"

export const zReadingsContract = {
	health: oc
		.route({
			method: "GET",
			path: "/z-readings/automation-health",
			summary: "Get Z-reading automation health",
			tags: [Z_READINGS_TAG],
		})
		.output(ReadingAutomationHealthSchema),

	list: oc
		.route({
			method: "GET",
			path: "/z-readings",
			summary: "List Z readings",
			tags: [Z_READINGS_TAG],
		})
		.input(ListZReadingsSchema.optional())
		.output(z.array(ZReadingSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/z-readings/{id}",
			summary: "Get Z reading detail",
			tags: [Z_READINGS_TAG],
		})
		.input(ZReadingIdSchema)
		.output(ZReadingSchema),

	close: oc
		.route({
			method: "POST",
			path: "/z-readings",
			summary: "Close the business day for a terminal/date",
			tags: [Z_READINGS_TAG],
		})
		.input(CloseZReadingSchema)
		.output(ZReadingSchema),

	review: oc
		.route({
			method: "POST",
			path: "/z-readings/{id}/review",
			summary: "Mark a Z reading as reviewed",
			tags: [Z_READINGS_TAG],
		})
		.input(ReviewZReadingSchema)
		.output(ZReadingSchema),

	file: oc
		.route({
			method: "POST",
			path: "/z-readings/{id}/file",
			summary: "File a reviewed Z reading",
			tags: [Z_READINGS_TAG],
		})
		.input(FileZReadingSchema)
		.output(ZReadingSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/z-readings/{id}",
			summary: "Update variance/review notes (post-close annotations)",
			tags: [Z_READINGS_TAG],
		})
		.input(UpdateZReadingSchema)
		.output(ZReadingSchema),

	print: oc
		.route({
			method: "POST",
			path: "/z-readings/{id}/print",
			summary: "Record a Z reading print",
			tags: [Z_READINGS_TAG],
		})
		.input(PrintZReadingSchema)
		.output(ZReadingSchema),

	export: oc
		.route({
			method: "POST",
			path: "/z-readings/{id}/export",
			summary: "Record a Z reading export",
			tags: [Z_READINGS_TAG],
		})
		.input(ExportZReadingSchema)
		.output(ZReadingSchema),

	correct: oc
		.route({
			method: "POST",
			path: "/z-readings/{id}/correct",
			summary: "Attempt a post-close correction (blocked unless product-owner approved)",
			tags: [Z_READINGS_TAG],
		})
		.input(CorrectZReadingSchema)
		.output(ZReadingSchema),

	summary: oc
		.route({
			method: "GET",
			path: "/z-readings/summary/current",
			summary: "Z reading for one business day",
			tags: [Z_READINGS_TAG],
		})
		.input(ZReadingSummaryQuerySchema)
		.output(SalesSummaryReadingSchema),

	generateSummary: oc
		.route({
			method: "POST",
			path: "/z-readings/summary/current",
			summary: "Generate the Z reading for one business day",
			tags: [Z_READINGS_TAG],
		})
		.input(ZReadingSummaryQuerySchema)
		.output(SalesSummaryReadingSchema),

	summaryPdf: oc
		.route({
			method: "GET",
			path: "/z-readings/summary/current/pdf",
			summary: "Download the Z reading PDF",
			tags: [Z_READINGS_TAG],
		})
		.input(ZReadingSummaryQuerySchema)
		.output(SalesSummaryPdfSchema),
} as const

export type ZReadingsContract = typeof zReadingsContract
