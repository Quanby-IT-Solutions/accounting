import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AccountingAuditEventSchema,
	AccountingAuditExportSchema,
	ExportAccountingAuditEventsSchema,
	GetAccountingAuditEventSchema,
	ListAccountingAuditEventsSchema,
	RecordAccountingAuditOutputSchema,
} from "./accounting-audit.schema.js"

export const accountingAuditContract = {
	list: oc
		.route({ method: "GET", path: "/accounting-audit", tags: ["Accounting Audit"] })
		.input(ListAccountingAuditEventsSchema.optional())
		.output(z.array(AccountingAuditEventSchema)),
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
