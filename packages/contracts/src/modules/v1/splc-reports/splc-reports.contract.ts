import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateSplcReportSchema,
	SplcIdSchema,
	SplcReportSchema,
	UpdateSplcReportSchema,
} from "./splc-reports.schema.js"

export const splcReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/splc-reports",
			summary: "List all SPLC reports",
			tags: ["SPLC Reports"],
		})
		.output(z.array(SplcReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/splc-reports/{id}",
			summary: "Get SPLC report by SPLC No.",
			tags: ["SPLC Reports"],
		})
		.input(SplcIdSchema)
		.output(SplcReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/splc-reports",
			summary: "Create SPLC report",
			tags: ["SPLC Reports"],
		})
		.input(CreateSplcReportSchema)
		.output(SplcReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/splc-reports/{id}",
			summary: "Update SPLC report",
			tags: ["SPLC Reports"],
		})
		.input(UpdateSplcReportSchema)
		.output(SplcReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/splc-reports/{id}",
			summary: "Delete SPLC report",
			tags: ["SPLC Reports"],
		})
		.input(SplcIdSchema)
		.output(z.object({ ok: z.boolean(), splcNo: z.string() })),
}

export type SplcReportsContract = typeof splcReportsContract
