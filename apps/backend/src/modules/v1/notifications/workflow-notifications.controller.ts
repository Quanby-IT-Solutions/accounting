import { Body, Controller, Post, UnauthorizedException } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { NotificationsService } from "./notifications.service"

@Controller({ path: "notifications", version: "1" })
export class WorkflowNotificationsController {
	constructor(private readonly service: NotificationsService) {}

	@Post("workflow")
	async publish(@Body() body: unknown, @Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.publishWorkflow(body, session.user.id)
	}
}
