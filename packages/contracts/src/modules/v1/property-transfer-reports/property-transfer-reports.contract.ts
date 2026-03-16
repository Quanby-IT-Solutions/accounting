import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreatePropertyTransferReportSchema,
	PropertyTransferReportIdSchema,
	PropertyTransferReportSchema,
	UpdatePropertyTransferReportSchema,
} from "./property-transfer-reports.schema.js"

export const propertyTransferReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/property-transfer-reports",
			summary: "List all property transfer reports",
			tags: ["Property Transfer Reports"],
		})
		.output(z.array(PropertyTransferReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/property-transfer-reports/{id}",
			summary: "Get property transfer report by ID",
			tags: ["Property Transfer Reports"],
		})
		.input(PropertyTransferReportIdSchema)
		.output(PropertyTransferReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/property-transfer-reports",
			summary: "Create property transfer report",
			tags: ["Property Transfer Reports"],
		})
		.input(CreatePropertyTransferReportSchema)
		.output(PropertyTransferReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/property-transfer-reports/{id}",
			summary: "Update property transfer report",
			tags: ["Property Transfer Reports"],
		})
		.input(UpdatePropertyTransferReportSchema)
		.output(PropertyTransferReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/property-transfer-reports/{id}",
			summary: "Delete property transfer report",
			tags: ["Property Transfer Reports"],
		})
		.input(PropertyTransferReportIdSchema)
		.output(z.object({ ok: z.boolean(), ptrNo: z.string() })),
}

export type PropertyTransferReportsContract = typeof propertyTransferReportsContract
