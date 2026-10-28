import { Body, Controller, Get, Post, UnauthorizedException } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"

import { SetupService, type SaveOpeningBalancesInput } from "./setup.service"

@Controller({ path: "accounting/opening-trial-balance", version: "1" })
export class OpeningTrialBalanceController {
	constructor(private readonly service: SetupService) {}

	@Get()
	async getOpeningBalances(@Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.getOpeningBalances(session.user.id)
	}

	@Post()
	@RequireAnyPage("/accounting/opening-trial-balance")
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
