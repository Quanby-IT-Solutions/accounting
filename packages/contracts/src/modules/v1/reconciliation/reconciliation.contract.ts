import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CompleteReconciliationSessionSchema,
	CreateReconciliationSessionSchema,
	ListReconciliationItemsSchema,
	ListReconciliationSessionsSchema,
	ReconciliationItemSchema,
	ReconciliationSessionSchema,
	UpdateReconciliationItemMatchStatusSchema,
} from "./reconciliation.schema.js"

const RECONCILIATION_TAG = "Reconciliation"

export const reconciliationSessionsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/reconciliation/sessions",
			summary: "List reconciliation sessions",
			tags: [RECONCILIATION_TAG],
		})
		.input(ListReconciliationSessionsSchema.optional())
		.output(z.array(ReconciliationSessionSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/reconciliation/sessions",
			summary: "Create a reconciliation session and import items",
			tags: [RECONCILIATION_TAG],
		})
		.input(CreateReconciliationSessionSchema)
		.output(ReconciliationSessionSchema),
	complete: oc
		.route({
			method: "POST",
			path: "/reconciliation/sessions/{id}/complete",
			summary: "Complete a reconciliation session",
			tags: [RECONCILIATION_TAG],
		})
		.input(CompleteReconciliationSessionSchema)
		.output(ReconciliationSessionSchema),
} as const

export const reconciliationItemsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/reconciliation/items",
			summary: "List reconciliation items",
			tags: [RECONCILIATION_TAG],
		})
		.input(ListReconciliationItemsSchema.optional())
		.output(z.array(ReconciliationItemSchema)),
	updateMatchStatus: oc
		.route({
			method: "PATCH",
			path: "/reconciliation/items/{id}/match-status",
			summary: "Update reconciliation item match status",
			tags: [RECONCILIATION_TAG],
		})
		.input(UpdateReconciliationItemMatchStatusSchema)
		.output(ReconciliationItemSchema),
} as const
