import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateItrReportSchema,
	ItrIdSchema,
	ItrReportSchema,
	UpdateItrReportSchema,
} from "./itr-reports.schema.js"

export const itrReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/itr-reports",
			summary: "List all ITR reports",
			tags: ["ITR Reports"],
		})
		.output(z.array(ItrReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/itr-reports/{id}",
			summary: "Get ITR report by ITR No.",
			tags: ["ITR Reports"],
		})
		.input(ItrIdSchema)
		.output(ItrReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/itr-reports",
			summary: "Create ITR report",
			tags: ["ITR Reports"],
		})
		.input(CreateItrReportSchema)
		.output(ItrReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/itr-reports/{id}",
			summary: "Update ITR report",
			tags: ["ITR Reports"],
		})
		.input(UpdateItrReportSchema)
		.output(ItrReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/itr-reports/{id}",
			summary: "Delete ITR report",
			tags: ["ITR Reports"],
		})
		.input(ItrIdSchema)
		.output(z.object({ ok: z.boolean(), itrNo: z.string() })),
}

export type ItrReportsContract = typeof itrReportsContract
