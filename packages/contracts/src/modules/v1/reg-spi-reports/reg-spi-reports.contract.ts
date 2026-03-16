import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateRegSpiReportSchema,
	RegSpiIdSchema,
	RegSpiReportSchema,
	UpdateRegSpiReportSchema,
} from "./reg-spi-reports.schema.js"

export const regSpiReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/reg-spi-reports",
			summary: "List all RegSPI reports",
			tags: ["RegSPI Reports"],
		})
		.output(z.array(RegSpiReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/reg-spi-reports/{id}",
			summary: "Get RegSPI report by RegSPI No.",
			tags: ["RegSPI Reports"],
		})
		.input(RegSpiIdSchema)
		.output(RegSpiReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/reg-spi-reports",
			summary: "Create RegSPI report",
			tags: ["RegSPI Reports"],
		})
		.input(CreateRegSpiReportSchema)
		.output(RegSpiReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/reg-spi-reports/{id}",
			summary: "Update RegSPI report",
			tags: ["RegSPI Reports"],
		})
		.input(UpdateRegSpiReportSchema)
		.output(RegSpiReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/reg-spi-reports/{id}",
			summary: "Delete RegSPI report",
			tags: ["RegSPI Reports"],
		})
		.input(RegSpiIdSchema)
		.output(z.object({ ok: z.boolean(), regSpiNo: z.string() })),
}

export type RegSpiReportsContract = typeof regSpiReportsContract
