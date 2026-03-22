import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { DashboardSnapshotService } from "./dashboard-snapshot.service"

@Controller()
export class DashboardSnapshotController {
	constructor(private readonly service: DashboardSnapshotService) {}

	@Implement(v1.dashboard.roleSnapshot)
	async roleSnapshot(
		@Session()
		session: UserSession
	) {
		return implement(v1.dashboard.roleSnapshot).handler(async ({ input }) => {
			return this.service.roleSnapshot(input, {
				id: session.user.id,
				email: session.user.email ?? null,
				role: (session.user as { role?: string | null }).role ?? null,
			})
		})
	}
}
