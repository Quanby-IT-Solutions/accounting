import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { SupportingScheduleService } from "./supporting-schedule.service"
import { TrialBalanceService } from "./trial-balance.service"

@Controller()
export class TrialBalanceController {
	constructor(
		private readonly service: TrialBalanceService,
		private readonly schedules: SupportingScheduleService
	) {}

	@RequireAnyPage("/accounting/trial-balance")
	@Implement(v1.trialBalance.ledger)
	async ledger(@Session() session: UserSession) {
		return implement(v1.trialBalance.ledger).handler(async ({ input }) =>
			this.service.ledger(input, session.user.id)
		)
	}

	@RequireAnyPage("/accounting/trial-balance", "/accounting/schedules")
	@Implement(v1.trialBalance.supportingSchedule)
	async supportingSchedule(@Session() session: UserSession) {
		return implement(v1.trialBalance.supportingSchedule).handler(async ({ input }) =>
			this.schedules.get(input, session.user.id)
		)
	}

	@Implement(v1.trialBalance.list)
	async list(@Session() session: UserSession) {
		return implement(v1.trialBalance.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.trialBalance.get)
	async get(@Session() session: UserSession) {
		return implement(v1.trialBalance.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.trialBalance.generate)
	async generate(
		@Session()
		session: UserSession
	) {
		return implement(v1.trialBalance.generate).handler(async ({ input }) =>
			this.service.generate(input, session.user.id)
		)
	}

	@Implement(v1.trialBalance.review)
	async review(
		@Session()
		session: UserSession
	) {
		return implement(v1.trialBalance.review).handler(async ({ input }) =>
			this.service.review(input, session.user.id)
		)
	}

	@Implement(v1.trialBalance.annotate)
	async annotate(
		@Session()
		session: UserSession
	) {
		return implement(v1.trialBalance.annotate).handler(async ({ input }) =>
			this.service.createAnnotation(input, session.user.id)
		)
	}

	@Implement(v1.trialBalance.export)
	async export(
		@Session()
		session: UserSession
	) {
		return implement(v1.trialBalance.export).handler(async ({ input }) =>
			this.service.exportRun(input, session.user.id)
		)
	}
}
