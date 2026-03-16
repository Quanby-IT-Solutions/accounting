import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateRpcspReportSchema,
	RpcspIdSchema,
	RpcspReportSchema,
	UpdateRpcspReportSchema,
} from "./rpcsp-reports.schema.js"

export const rpcspReportsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/rpcsp-reports",
			summary: "List all RPCSP reports",
			tags: ["RPCSP Reports"],
		})
		.output(z.array(RpcspReportSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/rpcsp-reports/{id}",
			summary: "Get RPCSP report by RPCSP No.",
			tags: ["RPCSP Reports"],
		})
		.input(RpcspIdSchema)
		.output(RpcspReportSchema),

	create: oc
		.route({
			method: "POST",
			path: "/rpcsp-reports",
			summary: "Create RPCSP report",
			tags: ["RPCSP Reports"],
		})
		.input(CreateRpcspReportSchema)
		.output(RpcspReportSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/rpcsp-reports/{id}",
			summary: "Update RPCSP report",
			tags: ["RPCSP Reports"],
		})
		.input(UpdateRpcspReportSchema)
		.output(RpcspReportSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/rpcsp-reports/{id}",
			summary: "Delete RPCSP report",
			tags: ["RPCSP Reports"],
		})
		.input(RpcspIdSchema)
		.output(z.object({ ok: z.boolean(), rpcspNo: z.string() })),
}

export type RpcspReportsContract = typeof rpcspReportsContract
