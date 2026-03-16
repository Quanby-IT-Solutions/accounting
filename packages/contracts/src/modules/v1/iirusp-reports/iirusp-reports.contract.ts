import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateIiruspReportSchema,
	IiruspIdSchema,
	IiruspReportSchema,
	UpdateIiruspReportSchema,
} from "./iirusp-reports.schema.js"

export const iiruspReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/iirusp-reports",
			summary: "List all IIRUSP reports",
			tags: ["IIRUSP Reports"],
		})
		.output(z.array(IiruspReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/iirusp-reports/{id}",
			summary: "Get IIRUSP report by IIRUSP No.",
			tags: ["IIRUSP Reports"],
		})
		.input(IiruspIdSchema)
		.output(IiruspReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/iirusp-reports",
			summary: "Create IIRUSP report",
			tags: ["IIRUSP Reports"],
		})
		.input(CreateIiruspReportSchema)
		.output(IiruspReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/iirusp-reports/{id}",
			summary: "Update IIRUSP report",
			tags: ["IIRUSP Reports"],
		})
		.input(UpdateIiruspReportSchema)
		.output(IiruspReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/iirusp-reports/{id}",
			summary: "Delete IIRUSP report",
			tags: ["IIRUSP Reports"],
		})
		.input(IiruspIdSchema)
		.output(z.object({ ok: z.boolean(), iiruspNo: z.string() })),
}

export type IiruspReportsContract = typeof iiruspReportsContract
