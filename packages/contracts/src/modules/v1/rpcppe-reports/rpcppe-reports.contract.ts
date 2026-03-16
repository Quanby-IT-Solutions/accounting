import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateRpcppeReportSchema,
	RpcppeIdSchema,
	RpcppeReportSchema,
	UpdateRpcppeReportSchema,
} from "./rpcppe-reports.schema.js"

export const rpcppeReportsContract = {
	list: oc
		.route({ method: "GET", path: "/rpcppe-reports", summary: "List all RPCPPE reports", tags: ["RPCPPE Reports"] })
		.output(z.array(RpcppeReportSchema)),

	get: oc
		.route({ method: "GET", path: "/rpcppe-reports/{id}", summary: "Get RPCPPE report by No.", tags: ["RPCPPE Reports"] })
		.input(RpcppeIdSchema)
		.output(RpcppeReportSchema),

	create: oc
		.route({ method: "POST", path: "/rpcppe-reports", summary: "Create RPCPPE report", tags: ["RPCPPE Reports"] })
		.input(CreateRpcppeReportSchema)
		.output(RpcppeReportSchema),

	update: oc
		.route({ method: "PATCH", path: "/rpcppe-reports/{id}", summary: "Update RPCPPE report", tags: ["RPCPPE Reports"] })
		.input(UpdateRpcppeReportSchema)
		.output(RpcppeReportSchema),

	delete: oc
		.route({ method: "DELETE", path: "/rpcppe-reports/{id}", summary: "Delete RPCPPE report", tags: ["RPCPPE Reports"] })
		.input(RpcppeIdSchema)
		.output(z.object({ ok: z.boolean(), rpcppeNo: z.string() })),
}
