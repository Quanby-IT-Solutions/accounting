import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { DashboardSnapshotService } from "./dashboard-snapshot.service"

@Controller()
export class DashboardSnapshotController {
	constructor(private readonly service: DashboardSnapshotService) {}

	@Implement(v1.dashboard.roleSnapshot)
	async roleSnapshot() {
		return implement(v1.dashboard.roleSnapshot).handler(async ({ input }) => {
			return this.service.roleSnapshot(input)
		})
	}
}
