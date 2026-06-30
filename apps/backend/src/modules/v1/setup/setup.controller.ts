import { Body, Controller, Get, Post, Query, UnauthorizedException } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { SetupService, type SaveSetupStepInput } from "./setup.service"

@Controller({ path: "setup", version: "1" })
export class SetupController {
	constructor(private readonly service: SetupService) {}

	@Post("save-step")
	async saveStep(
		@Body()
		body: SaveSetupStepInput,
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.saveStep(body, session.user.id)
	}

	@Post("complete")
	async complete(
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.complete(session.user.id)
	}

	@Get("module-records")
	async moduleRecords(
		@Query("module")
		moduleKey: string | undefined,
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.listModuleRecords(session.user.id, moduleKey)
	}

	@Get("state")
	async state(
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.getState(session.user.id)
	}
}
