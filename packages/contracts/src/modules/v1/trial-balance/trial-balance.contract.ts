import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateTrialBalanceAnnotationSchema,
	ExportTrialBalanceRunSchema,
	GenerateTrialBalanceRunSchema,
	ListTrialBalanceRunsSchema,
	ReviewTrialBalanceRunSchema,
	SupportingScheduleInputSchema,
	SupportingScheduleSchema,
	TrialBalanceAnnotationSchema,
	TrialBalanceExportSchema,
	TrialBalanceLedgerInputSchema,
	TrialBalanceLedgerSchema,
	TrialBalanceRunDetailSchema,
	TrialBalanceRunIdSchema,
	TrialBalanceRunSummarySchema,
} from "./trial-balance.schema.js"

const TRIAL_BALANCE_TAG = "Trial Balance"

export const trialBalanceContract = {
	ledger: oc
		.route({
			method: "GET",
			path: "/trial-balance/runs/{runId}/lines/{lineId}/ledger",
			summary: "Get the saved account ledger behind a trial balance run",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(TrialBalanceLedgerInputSchema)
		.output(TrialBalanceLedgerSchema),
	supportingSchedule: oc
		.route({
			method: "GET",
			path: "/trial-balance/runs/{runId}/lines/{lineId}/supporting-schedule",
			summary: "Reconcile source-backed supporting schedule at the trial balance cutoff",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(SupportingScheduleInputSchema)
		.output(SupportingScheduleSchema),
	list: oc
		.route({
			method: "GET",
			path: "/trial-balance/runs",
			summary: "List trial balance runs",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(ListTrialBalanceRunsSchema.optional())
		.output(z.array(TrialBalanceRunSummarySchema)),
	get: oc
		.route({
			method: "GET",
			path: "/trial-balance/runs/{id}",
			summary: "Get trial balance run detail",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(TrialBalanceRunIdSchema)
		.output(TrialBalanceRunDetailSchema),
	generate: oc
		.route({
			method: "POST",
			path: "/trial-balance/runs",
			summary: "Generate a trial balance run",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(GenerateTrialBalanceRunSchema)
		.output(TrialBalanceRunDetailSchema),
	review: oc
		.route({
			method: "POST",
			path: "/trial-balance/runs/{id}/review",
			summary: "Review a balanced trial balance run",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(ReviewTrialBalanceRunSchema)
		.output(TrialBalanceRunDetailSchema),
	annotate: oc
		.route({
			method: "POST",
			path: "/trial-balance/runs/{id}/annotations",
			summary: "Add a trial balance review annotation",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(CreateTrialBalanceAnnotationSchema)
		.output(TrialBalanceAnnotationSchema),
	export: oc
		.route({
			method: "POST",
			path: "/trial-balance/runs/{id}/export",
			summary: "Export a trial balance run",
			tags: [TRIAL_BALANCE_TAG],
		})
		.input(ExportTrialBalanceRunSchema)
		.output(TrialBalanceExportSchema),
} as const

export type TrialBalanceContract = typeof trialBalanceContract
