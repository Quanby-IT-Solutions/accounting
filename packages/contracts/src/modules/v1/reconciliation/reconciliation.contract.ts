import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AutoMatchSchema,
	CompleteReconciliationSessionSchema,
	CreateReconciliationSessionSchema,
	ExportReconciliationSessionResultSchema,
	ExportReconciliationSessionSchema,
	ImportStatementSchema,
	ListReconciliationAuditEventsSchema,
	ListReconciliationItemsSchema,
	ListReconciliationSessionsSchema,
	ManualMatchSchema,
	ReconciliationAuditEventSchema,
	ReconciliationItemSchema,
	ReconciliationSessionSchema,
	ReopenReconciliationSessionSchema,
	ResolveExceptionSchema,
	UnmatchSchema,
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
			summary: "Open a new reconciliation session for a bank account and period",
			tags: [RECONCILIATION_TAG],
		})
		.input(CreateReconciliationSessionSchema)
		.output(ReconciliationSessionSchema),
	importStatement: oc
		.route({
			method: "POST",
			path: "/reconciliation/sessions/{sessionId}/import-statement",
			summary: "Import or append bank statement items into a session",
			tags: [RECONCILIATION_TAG],
		})
		.input(ImportStatementSchema)
		.output(ReconciliationSessionSchema),
	autoMatch: oc
		.route({
			method: "POST",
			path: "/reconciliation/sessions/{sessionId}/auto-match",
			summary: "Run auto-match across statement and book items",
			tags: [RECONCILIATION_TAG],
		})
		.input(AutoMatchSchema)
		.output(ReconciliationSessionSchema),
	complete: oc
		.route({
			method: "POST",
			path: "/reconciliation/sessions/{id}/complete",
			summary: "Close the session, validate balances, and lock matched items",
			tags: [RECONCILIATION_TAG],
		})
		.input(CompleteReconciliationSessionSchema)
		.output(ReconciliationSessionSchema),
	reopen: oc
		.route({
			method: "POST",
			path: "/reconciliation/sessions/{id}/reopen",
			summary: "Reopen a closed session and unlock items",
			tags: [RECONCILIATION_TAG],
		})
		.input(ReopenReconciliationSessionSchema)
		.output(ReconciliationSessionSchema),
	exportCsv: oc
		.route({
			method: "POST",
			path: "/reconciliation/sessions/{id}/export",
			summary: "Export a reconciliation session as CSV",
			tags: [RECONCILIATION_TAG],
		})
		.input(ExportReconciliationSessionSchema)
		.output(ExportReconciliationSessionResultSchema),
	listAuditEvents: oc
		.route({
			method: "GET",
			path: "/reconciliation/sessions/{sessionId}/audit",
			summary: "List audit events for a session",
			tags: [RECONCILIATION_TAG],
		})
		.input(ListReconciliationAuditEventsSchema)
		.output(z.array(ReconciliationAuditEventSchema)),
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
	manualMatch: oc
		.route({
			method: "POST",
			path: "/reconciliation/items/match",
			summary: "Manually match a statement item to a book item",
			tags: [RECONCILIATION_TAG],
		})
		.input(ManualMatchSchema)
		.output(z.array(ReconciliationItemSchema)),
	unmatch: oc
		.route({
			method: "POST",
			path: "/reconciliation/items/{itemId}/unmatch",
			summary: "Unmatch an item and its partner",
			tags: [RECONCILIATION_TAG],
		})
		.input(UnmatchSchema)
		.output(z.array(ReconciliationItemSchema)),
	resolveException: oc
		.route({
			method: "PATCH",
			path: "/reconciliation/items/{itemId}/exception",
			summary: "Record or update an exception on an unmatched item",
			tags: [RECONCILIATION_TAG],
		})
		.input(ResolveExceptionSchema)
		.output(ReconciliationItemSchema),
} as const
