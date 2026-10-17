import { Body, Controller, Get, Header, HttpCode, Post } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { OfflineService } from "./offline"

@Controller({ path: "offline", version: "1" })
export class OfflineController {
	constructor(private readonly offline: OfflineService) {}

	@Get("context")
	@Header("Cache-Control", "private, no-store")
	context(@Session() session: UserSession) {
		return this.offline.context(session)
	}

	@Post("sync")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	sync(@Session() session: UserSession, @Body() body: unknown) {
		return this.offline.sync(session, body)
	}
}
