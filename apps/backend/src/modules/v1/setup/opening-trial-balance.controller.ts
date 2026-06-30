import { Body, Controller, Post, UnauthorizedException } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { SetupService, type SaveOpeningBalancesInput } from "./setup.service"

@Controller({ path: "accounting/opening-trial-balance", version: "1" })
export class OpeningTrialBalanceController {
	constructor(private readonly service: SetupService) {}

	@Post()
	async saveOpeningBalances(
		@Body()
		body: SaveOpeningBalancesInput,
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.saveOpeningBalances(body, session.user.id)
	}
}
