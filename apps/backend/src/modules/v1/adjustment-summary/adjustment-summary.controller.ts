import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { AdjustmentSummaryService } from "./adjustment-summary.service"

@Controller()
@RequireAnyPage("/accounting/adjustment-summary")
export class AdjustmentSummaryController {
	constructor(private readonly service: AdjustmentSummaryService) {}

	@Implement(v1.adjustmentSummary.get)
	async get(@Session() session: UserSession) {
		return implement(v1.adjustmentSummary.get).handler(async ({ input }) =>
			withHttpErrors(() => this.service.get(input, session.user.id))
		)
	}

	@Implement(v1.adjustmentSummary.export)
	async export(@Session() session: UserSession) {
		return implement(v1.adjustmentSummary.export).handler(async ({ input }) =>
			withHttpErrors(() => this.service.export(input, session.user.id))
		)
	}
}
