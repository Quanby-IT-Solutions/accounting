import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateRspiReportSchema,
	RspiIdSchema,
	RspiReportSchema,
	UpdateRspiReportSchema,
} from "./rspi-reports.schema.js"

export const rspiReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/rspi-reports",
			summary: "List all RSPI reports",
			tags: ["RSPI Reports"],
		})
		.output(z.array(RspiReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/rspi-reports/{id}",
			summary: "Get RSPI report by RSPI No.",
			tags: ["RSPI Reports"],
		})
		.input(RspiIdSchema)
		.output(RspiReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/rspi-reports",
			summary: "Create RSPI report",
			tags: ["RSPI Reports"],
		})
		.input(CreateRspiReportSchema)
		.output(RspiReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/rspi-reports/{id}",
			summary: "Update RSPI report",
			tags: ["RSPI Reports"],
		})
		.input(UpdateRspiReportSchema)
		.output(RspiReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/rspi-reports/{id}",
			summary: "Delete RSPI report",
			tags: ["RSPI Reports"],
		})
		.input(RspiIdSchema)
		.output(z.object({ ok: z.boolean(), rspiNo: z.string() })),
}

export type RspiReportsContract = typeof rspiReportsContract
