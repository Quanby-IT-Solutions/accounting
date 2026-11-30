import { oc } from "@orpc/contract"

import {
	AdjustmentSummaryExportSchema,
	AdjustmentSummaryFileSchema,
	AdjustmentSummaryQuerySchema,
	AdjustmentSummarySchema,
} from "./adjustment-summary.schema.js"

const TAG = "Summary of Adjustments"

export const adjustmentSummaryContract = {
	get: oc
		.route({
			method: "GET",
			path: "/adjustment-summary",
			summary: "Read the summary of adjustment documents",
			tags: [TAG],
		})
		.input(AdjustmentSummaryQuerySchema)
		.output(AdjustmentSummarySchema),
	export: oc
		.route({
			method: "GET",
			path: "/adjustment-summary/export",
			summary: "Export the summary of adjustments as CSV or PDF",
			tags: [TAG],
		})
		.input(AdjustmentSummaryExportSchema)
		.output(AdjustmentSummaryFileSchema),
} as const
