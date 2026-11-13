import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CascadeDeleteInputSchema,
	CascadeDeletePreviewInputSchema,
	CascadeDeletePreviewSchema,
	CascadeDeleteResultSchema,
	GenerateJournalBatchSchema,
	JournalBatchDetailSchema,
	JournalBatchIdSchema,
	JournalBatchSchema,
	ListJournalBatchesSchema,
	PostJournalBatchSchema,
	RetryJournalBatchSchema,
	SetJournalBatchStatusSchema,
} from "./accounting-engine.schema.js"

const ACCOUNTING_ENGINE_TAG = "Accounting Engine"

export const accountingEngineContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounting-engine/batches",
			summary: "List journal batches",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(ListJournalBatchesSchema.optional())
		.output(z.array(JournalBatchSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/accounting-engine/batches/{id}",
			summary: "Get journal batch detail with lines and audit trail",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(JournalBatchIdSchema)
		.output(JournalBatchDetailSchema),

	generate: oc
		.route({
			method: "POST",
			path: "/accounting-engine/batches",
			summary: "Generate a journal batch from a source transaction",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(GenerateJournalBatchSchema)
		.output(JournalBatchDetailSchema),

	post: oc
		.route({
			method: "POST",
			path: "/accounting-engine/batches/{id}/post",
			summary: "Post a balanced batch to the general journal",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(PostJournalBatchSchema)
		.output(JournalBatchDetailSchema),

	retry: oc
		.route({
			method: "POST",
			path: "/accounting-engine/batches/{id}/retry",
			summary: "Retry / regenerate a failed batch (reason required)",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(RetryJournalBatchSchema)
		.output(JournalBatchDetailSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/accounting-engine/batches/{id}/status",
			summary: "Mark a batch reviewed or closed",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(SetJournalBatchStatusSchema)
		.output(JournalBatchDetailSchema),

	traceSource: oc
		.route({
			method: "POST",
			path: "/accounting-engine/batches/{id}/trace",
			summary: "Record a source-trace-open audit event for a batch",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(JournalBatchIdSchema)
		.output(JournalBatchDetailSchema),

	previewCascadeDelete: oc
		.route({
			method: "POST",
			path: "/accounting-engine/cascade-delete/preview",
			summary: "Preview a cascading hard delete",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(CascadeDeletePreviewInputSchema)
		.output(CascadeDeletePreviewSchema),

	commitCascadeDelete: oc
		.route({
			method: "POST",
			path: "/accounting-engine/cascade-delete",
			summary: "Hard-delete a record and everything generated from it",
			tags: [ACCOUNTING_ENGINE_TAG],
		})
		.input(CascadeDeleteInputSchema)
		.output(CascadeDeleteResultSchema),
} as const

export type AccountingEngineContract = typeof accountingEngineContract
