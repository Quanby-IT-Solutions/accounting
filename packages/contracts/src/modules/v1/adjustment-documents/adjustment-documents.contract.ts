import { oc } from "@orpc/contract"

import {
	AdjustmentDocumentIdSchema,
	AdjustmentDocumentSchema,
	RecordAdjustmentOutputSchema,
} from "./adjustment-documents.schema.js"

const TAG = "Adjustment Documents"

export const adjustmentDocumentsContract = {
	get: oc
		.route({
			method: "GET",
			path: "/adjustment-documents/{id}",
			summary: "Get posted adjustment document",
			tags: [TAG],
		})
		.input(AdjustmentDocumentIdSchema)
		.output(AdjustmentDocumentSchema),
	recordOutput: oc
		.route({
			method: "POST",
			path: "/adjustment-documents/{id}/output",
			summary: "Audit a print or PDF export",
			tags: [TAG],
		})
		.input(RecordAdjustmentOutputSchema)
		.output(AdjustmentDocumentSchema),
} as const
