import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { SecurityEventsService } from "./security-events.service"

@PlatformAdministration()
@Controller()
export class SecurityEventsController {
	constructor(private readonly service: SecurityEventsService) {}

	@Implement(v1.securityEvents.list)
	async list() {
		return implement(v1.securityEvents.list).handler(async ({ input }) => {
			return this.service.list(input)
		})
	}

	@Implement(v1.securityEvents.securityReports)
	async securityReports() {
		return implement(v1.securityEvents.securityReports).handler(async ({ input }) => {
			return this.service.listSecurityReports(input)
		})
	}
}
