import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreatePpelcReportSchema,
	PpelcReportIdSchema,
	PpelcReportSchema,
	UpdatePpelcReportSchema,
} from "./ppelc-reports.schema.js"

export const ppelcReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/ppelc-reports",
			summary: "List all PPELC reports",
			description: "Retrieve all PPELC report items",
			tags: ["PPELC Reports"],
		})
		.output(z.array(PpelcReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/ppelc-reports/{id}",
			summary: "Get PPELC report by ID",
			description: "Retrieve a single PPELC report by its ID",
			tags: ["PPELC Reports"],
		})
		.input(PpelcReportIdSchema)
		.output(PpelcReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/ppelc-reports",
			summary: "Create PPELC report",
			description: "Create a new PPELC report item",
			tags: ["PPELC Reports"],
		})
		.input(CreatePpelcReportSchema)
		.output(PpelcReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/ppelc-reports/{id}",
			summary: "Update PPELC report",
			description: "Update an existing PPELC report item",
			tags: ["PPELC Reports"],
		})
		.input(UpdatePpelcReportSchema)
		.output(PpelcReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/ppelc-reports/{id}",
			summary: "Delete PPELC report",
			description: "Delete a PPELC report item by its ID",
			tags: ["PPELC Reports"],
		})
		.input(PpelcReportIdSchema)
		.output(z.object({ ok: z.boolean(), ppelcNo: z.string() })),
}

export type PpelcReportsContract = typeof ppelcReportsContract
