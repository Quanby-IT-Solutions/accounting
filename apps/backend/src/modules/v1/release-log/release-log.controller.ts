import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { ReleaseLogService } from "./release-log.service"

@Controller()
@PlatformAdministration()
export class ReleaseLogController {
	constructor(private readonly service: ReleaseLogService) {}

	@Implement(v1.releaseLog.list)
	list(@Session() session: UserSession) {
		return implement(v1.releaseLog.list).handler(({ input }) =>
			withHttpErrors(() => this.service.list(session.user.id, input))
		)
	}

	@Implement(v1.releaseLog.create)
	create(@Session() session: UserSession) {
		return implement(v1.releaseLog.create).handler(({ input }) =>
			withHttpErrors(() => this.service.create(session.user.id, input))
		)
	}
}
