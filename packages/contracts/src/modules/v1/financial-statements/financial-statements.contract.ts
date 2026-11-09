import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApproveFinancialStatementRunSchema,
	ArchiveFinancialStatementRunSchema,
	CreateFinancialStatementAnnotationSchema,
	ExportFinancialStatementRunSchema,
	FinancialStatementAnnotationSchema,
	FinancialStatementDocumentArtifactSchema,
	FinancialStatementExportSchema,
	FinancialStatementPreviewSchema,
	FinancialStatementRunDetailSchema,
	FinancialStatementRunIdSchema,
	FinancialStatementRunSummarySchema,
	GenerateFinancialStatementRunSchema,
	ListFinancialStatementRunsSchema,
	PreviewFinancialStatementDocumentSchema,
	PreviewFinancialStatementRunSchema,
	ReopenFinancialStatementRunSchema,
	ReviewFinancialStatementRunSchema,
} from "./financial-statements.schema.js"

const FINANCIAL_STATEMENTS_TAG = "Financial Statements"

export const financialStatementsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/financial-statements/runs",
			summary: "List financial statement runs",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(ListFinancialStatementRunsSchema.optional())
		.output(z.array(FinancialStatementRunSummarySchema)),
	get: oc
		.route({
			method: "GET",
			path: "/financial-statements/runs/{id}",
			summary: "Get financial statement run detail",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(FinancialStatementRunIdSchema)
		.output(FinancialStatementRunDetailSchema),
	generate: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs",
			summary: "Generate a financial statement from posted ledger balances",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(GenerateFinancialStatementRunSchema)
		.output(FinancialStatementRunDetailSchema),
	preview: oc
		.route({
			method: "POST",
			path: "/financial-statements/preview",
			summary: "Preview a financial statement from posted ledger balances without saving",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(PreviewFinancialStatementRunSchema)
		.output(FinancialStatementPreviewSchema),
	previewDocument: oc
		.route({
			method: "POST",
			path: "/financial-statements/preview-document",
			summary: "Preview a PDF or Excel financial statement document without saving a run",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(PreviewFinancialStatementDocumentSchema)
		.output(FinancialStatementDocumentArtifactSchema),
	review: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs/{id}/review",
			summary: "Review a generated financial statement",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(ReviewFinancialStatementRunSchema)
		.output(FinancialStatementRunDetailSchema),
	approve: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs/{id}/approve",
			summary:
				"Approve a reviewed financial statement (blocked when trial balance is out of balance)",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(ApproveFinancialStatementRunSchema)
		.output(FinancialStatementRunDetailSchema),
	reopen: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs/{id}/reopen",
			summary: "Reopen or amend a financial statement with a reason",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(ReopenFinancialStatementRunSchema)
		.output(FinancialStatementRunDetailSchema),
	archive: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs/{id}/archive",
			summary: "Archive a financial statement run",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(ArchiveFinancialStatementRunSchema)
		.output(FinancialStatementRunDetailSchema),
	annotate: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs/{id}/annotations",
			summary: "Add a financial statement annotation",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(CreateFinancialStatementAnnotationSchema)
		.output(FinancialStatementAnnotationSchema),
	export: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs/{id}/export",
			summary: "Export a financial statement as Excel or PDF",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(ExportFinancialStatementRunSchema)
		.output(FinancialStatementExportSchema),
	previewExport: oc
		.route({
			method: "POST",
			path: "/financial-statements/runs/{id}/export-preview",
			summary: "Preview an Excel or PDF export without changing statement status",
			tags: [FINANCIAL_STATEMENTS_TAG],
		})
		.input(ExportFinancialStatementRunSchema)
		.output(FinancialStatementExportSchema),
} as const

export type FinancialStatementsContract = typeof financialStatementsContract
