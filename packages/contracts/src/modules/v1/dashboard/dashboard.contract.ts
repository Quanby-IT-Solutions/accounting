import { oc } from "@orpc/contract"

import {
	DashboardSnapshotSchema,
	RoleSnapshotInputSchema,
} from "./dashboard.schema.js"

export const dashboardContract = {
	roleSnapshot: oc
		.route({
			method: "GET",
			path: "/dashboard/role-snapshot",
			summary: "Role-based dashboard snapshot",
			tags: ["Dashboard"],
		})
		.input(RoleSnapshotInputSchema)
		.output(DashboardSnapshotSchema),
} as const

export type DashboardContract = typeof dashboardContract
