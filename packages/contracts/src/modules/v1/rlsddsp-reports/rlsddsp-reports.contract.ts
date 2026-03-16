import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateRlsddspReportSchema,
	RlsddspIdSchema,
	RlsddspReportSchema,
	UpdateRlsddspReportSchema,
} from "./rlsddsp-reports.schema.js"

export const rlsddspReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/rlsddsp-reports",
			summary: "List all RLSDDSP reports",
			tags: ["RLSDDSP Reports"],
		})
		.output(z.array(RlsddspReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/rlsddsp-reports/{id}",
			summary: "Get RLSDDSP report by RLSDDSP No.",
			tags: ["RLSDDSP Reports"],
		})
		.input(RlsddspIdSchema)
		.output(RlsddspReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/rlsddsp-reports",
			summary: "Create RLSDDSP report",
			tags: ["RLSDDSP Reports"],
		})
		.input(CreateRlsddspReportSchema)
		.output(RlsddspReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/rlsddsp-reports/{id}",
			summary: "Update RLSDDSP report",
			tags: ["RLSDDSP Reports"],
		})
		.input(UpdateRlsddspReportSchema)
		.output(RlsddspReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/rlsddsp-reports/{id}",
			summary: "Delete RLSDDSP report",
			tags: ["RLSDDSP Reports"],
		})
		.input(RlsddspIdSchema)
		.output(z.object({ ok: z.boolean(), rlsddspNo: z.string() })),
}

export type RlsddspReportsContract = typeof rlsddspReportsContract
