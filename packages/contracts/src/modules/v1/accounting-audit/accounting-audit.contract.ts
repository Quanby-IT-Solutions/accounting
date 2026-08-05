import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AccountingAuditEventSchema,
	ListAccountingAuditEventsSchema,
} from "./accounting-audit.schema.js"

export const accountingAuditContract = {
	list: oc
		.route({ method: "GET", path: "/accounting-audit", tags: ["Accounting Audit"] })
		.input(ListAccountingAuditEventsSchema.optional())
		.output(z.array(AccountingAuditEventSchema)),
} as const
