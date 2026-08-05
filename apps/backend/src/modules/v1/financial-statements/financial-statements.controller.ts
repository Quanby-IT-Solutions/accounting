import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { FinancialStatementsService } from "./financial-statements.service"

@Controller()
export class FinancialStatementsController {
	constructor(private readonly service: FinancialStatementsService) {}

	@Implement(v1.financialStatements.list)
	async list(@Session() session: UserSession) {
		return implement(v1.financialStatements.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.financialStatements.get)
	async get(@Session() session: UserSession) {
		return implement(v1.financialStatements.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.financialStatements.generate)
	async generate(@Session() session: UserSession) {
		return implement(v1.financialStatements.generate).handler(async ({ input }) =>
			this.service.generate(input, session.user.id)
		)
	}

	@Implement(v1.financialStatements.review)
	async review(@Session() session: UserSession) {
		return implement(v1.financialStatements.review).handler(async ({ input }) =>
			this.service.review(input, session.user.id)
		)
	}

	@Implement(v1.financialStatements.approve)
	async approve(@Session() session: UserSession) {
		return implement(v1.financialStatements.approve).handler(async ({ input }) =>
			this.service.approve(input, session.user.id)
		)
	}

	@Implement(v1.financialStatements.reopen)
	async reopen(@Session() session: UserSession) {
		return implement(v1.financialStatements.reopen).handler(async ({ input }) =>
			this.service.reopen(input, session.user.id)
		)
	}

	@Implement(v1.financialStatements.archive)
	async archive(@Session() session: UserSession) {
		return implement(v1.financialStatements.archive).handler(async ({ input }) =>
			this.service.archive(input, session.user.id)
		)
	}

	@Implement(v1.financialStatements.annotate)
	async annotate(@Session() session: UserSession) {
		return implement(v1.financialStatements.annotate).handler(async ({ input }) =>
			this.service.createAnnotation(input, session.user.id)
		)
	}

	@Implement(v1.financialStatements.export)
	async export(@Session() session: UserSession) {
		return implement(v1.financialStatements.export).handler(async ({ input }) =>
			this.service.exportRun(input, session.user.id)
		)
	}
}
