import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { NotificationsService } from "./notifications.service"

@Controller()
export class NotificationsController {
	constructor(private readonly service: NotificationsService) {}

	@Implement(v1.notifications.list)
	async list() {
		return implement(v1.notifications.list).handler(async ({ input }) => {
			return this.service.list(input)
		})
	}

	@Implement(v1.notifications.publish)
	async publish() {
		return implement(v1.notifications.publish).handler(async ({ input }) => {
			return this.service.publish(input)
		})
	}

	@Implement(v1.notifications.markRead)
	async markRead() {
		return implement(v1.notifications.markRead).handler(async ({ input }) => {
			return this.service.markRead(input)
		})
	}

	@Implement(v1.notifications.markAllRead)
	async markAllRead() {
		return implement(v1.notifications.markAllRead).handler(async ({ input }) => {
			return this.service.markAllRead(input)
		})
	}
}
