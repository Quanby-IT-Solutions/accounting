import { Body, Controller, Post } from "@nestjs/common"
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
		return this.service.saveStep(body, session.user.id)
	}
}
