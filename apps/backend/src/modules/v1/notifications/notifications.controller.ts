import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { NotificationsService } from "./notifications.service"

@Controller()
export class NotificationsController {
	constructor(private readonly service: NotificationsService) {}

	@Implement(v1.notifications.list)
	async list(@Session() session: UserSession) {
		return implement(v1.notifications.list).handler(async ({ input }) => {
			return this.service.list(input, session.user.id)
		})
	}

	@Implement(v1.notifications.markRead)
	async markRead(@Session() session: UserSession) {
		return implement(v1.notifications.markRead).handler(async ({ input }) => {
			return this.service.markRead(input, session.user.id)
		})
	}

	@Implement(v1.notifications.markAllRead)
	async markAllRead(@Session() session: UserSession) {
		return implement(v1.notifications.markAllRead).handler(async ({ input }) => {
			return this.service.markAllRead(input, session.user.id)
		})
	}
}
