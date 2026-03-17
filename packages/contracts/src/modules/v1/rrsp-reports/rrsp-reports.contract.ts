import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateRrspReportSchema,
	RrspIdSchema,
	RrspReportSchema,
	UpdateRrspReportSchema,
} from "./rrsp-reports.schema.js"

export const rrspReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/rrsp-reports",
			summary: "List all RRSP reports",
			tags: ["RRSP Reports"],
		})
		.output(z.array(RrspReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/rrsp-reports/{id}",
			summary: "Get RRSP report by ID",
			tags: ["RRSP Reports"],
		})
		.input(RrspIdSchema)
		.output(RrspReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/rrsp-reports",
			summary: "Create RRSP report",
			tags: ["RRSP Reports"],
		})
		.input(CreateRrspReportSchema)
		.output(RrspReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/rrsp-reports/{id}",
			summary: "Update RRSP report",
			tags: ["RRSP Reports"],
		})
		.input(UpdateRrspReportSchema)
		.output(RrspReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/rrsp-reports/{id}",
			summary: "Delete RRSP report",
			tags: ["RRSP Reports"],
		})
		.input(RrspIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.number() })),
}

export type RrspReportsContract = typeof rrspReportsContract