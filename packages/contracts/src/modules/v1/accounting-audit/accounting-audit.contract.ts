import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AccountingAuditEventSchema,
	AccountingAuditExportSchema,
	AccountingAuditPageSchema,
	ExportAccountingAuditEventsSchema,
	GetAccountingAuditEventSchema,
	ListAccountingAuditEventsSchema,
	PageAccountingAuditEventsSchema,
	RecordAccountingAuditOutputSchema,
	SearchAccountingAuditEventsSchema,
} from "./accounting-audit.schema.js"

export const accountingAuditContract = {
	list: oc
		.route({ method: "GET", path: "/accounting-audit", tags: ["Accounting Audit"] })
		.input(ListAccountingAuditEventsSchema.optional())
		.output(z.array(AccountingAuditEventSchema)),
	/** RON-364: not under `/accounting-audit/`, where `{id}` would also match it. */
	page: oc
		.route({
			method: "GET",
			path: "/accounting-audit-entries",
			summary: "List a page of the workspace's accounting audit events",
			tags: ["Accounting Audit"],
		})
		.input(PageAccountingAuditEventsSchema)
		.output(AccountingAuditPageSchema),
	searchPage: oc
		.route({
			method: "POST",
			path: "/accounting-audit-entries/search",
			summary: "Search the workspace's accounting audit events",
			tags: ["Accounting Audit"],
		})
		.input(SearchAccountingAuditEventsSchema)
		.output(AccountingAuditPageSchema),
	get: oc
		.route({ method: "GET", path: "/accounting-audit/{id}", tags: ["Accounting Audit"] })
		.input(GetAccountingAuditEventSchema)
		.output(AccountingAuditEventSchema),
	export: oc
		.route({ method: "POST", path: "/accounting-audit/export", tags: ["Accounting Audit"] })
		.input(ExportAccountingAuditEventsSchema)
		.output(AccountingAuditExportSchema),
	recordOutput: oc
		.route({ method: "POST", path: "/accounting-audit/record-output", tags: ["Accounting Audit"] })
		.input(RecordAccountingAuditOutputSchema)
		.output(z.object({ id: z.number().int().positive() })),
} as const
