import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateRpciReportSchema,
	RpciIdSchema,
	RpciReportSchema,
	UpdateRpciReportSchema,
} from "./rpci-reports.schema.js"

export const rpciReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/rpci-reports",
			summary: "List all RPCI reports",
			tags: ["RPCI Reports"],
		})
		.output(z.array(RpciReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/rpci-reports/{id}",
			summary: "Get RPCI report by RPCI No.",
			tags: ["RPCI Reports"],
		})
		.input(RpciIdSchema)
		.output(RpciReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/rpci-reports",
			summary: "Create RPCI report",
			tags: ["RPCI Reports"],
		})
		.input(CreateRpciReportSchema)
		.output(RpciReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/rpci-reports/{id}",
			summary: "Update RPCI report",
			tags: ["RPCI Reports"],
		})
		.input(UpdateRpciReportSchema)
		.output(RpciReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/rpci-reports/{id}",
			summary: "Delete RPCI report",
			tags: ["RPCI Reports"],
		})
		.input(RpciIdSchema)
		.output(z.object({ ok: z.boolean(), rpciNo: z.string() })),
}

export type RpciReportsContract = typeof rpciReportsContract
