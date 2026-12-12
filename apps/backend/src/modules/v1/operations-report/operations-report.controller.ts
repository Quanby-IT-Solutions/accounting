import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { OperationsFilingService } from "./operations-filing.service"
import { OperationsReportService } from "./operations-report.service"

@Controller()
@PlatformAdministration()
export class OperationsReportController {
	constructor(
		private readonly service: OperationsReportService,
		private readonly filingsService: OperationsFilingService
	) {}

	@Implement(v1.operationsReport.report)
	@Header("Cache-Control", "private, no-store")
	report(@Session() session: UserSession) {
		return implement(v1.operationsReport.report).handler(({ input }) =>
			withHttpErrors(() => this.service.report(session.user.id, input))
		)
	}

	@Implement(v1.operationsReport.capture)
	capture(@Session() session: UserSession) {
		return implement(v1.operationsReport.capture).handler(({ input }) =>
			withHttpErrors(() => this.service.capture(session.user.id, input))
		)
	}

	@Implement(v1.operationsReport.recordExercise)
	recordExercise(@Session() session: UserSession) {
		return implement(v1.operationsReport.recordExercise).handler(({ input }) =>
			withHttpErrors(() => this.service.recordExercise(session.user.id, input))
		)
	}

	@Implement(v1.operationsReport.prepareFiling)
	@Header("Cache-Control", "private, no-store")
	prepareFiling(@Session() session: UserSession) {
		return implement(v1.operationsReport.prepareFiling).handler(({ input }) =>
			withHttpErrors(() => this.filingsService.prepareFiling(session.user.id, input))
		)
	}

	@Implement(v1.operationsReport.filings)
	@Header("Cache-Control", "private, no-store")
	filings(@Session() session: UserSession) {
		return implement(v1.operationsReport.filings).handler(({ input }) =>
			withHttpErrors(() => this.filingsService.filings(session.user.id, input))
		)
	}

	@Implement(v1.operationsReport.filingPackage)
	@Header("Cache-Control", "private, no-store")
	filingPackage(@Session() session: UserSession) {
		return implement(v1.operationsReport.filingPackage).handler(({ input }) =>
			withHttpErrors(() => this.filingsService.filingPackage(session.user.id, input))
		)
	}

	@Implement(v1.operationsReport.recordFilingReceipt)
	@Header("Cache-Control", "private, no-store")
	recordFilingReceipt(@Session() session: UserSession) {
		return implement(v1.operationsReport.recordFilingReceipt).handler(({ input }) =>
			withHttpErrors(() => this.filingsService.recordFilingReceipt(session.user.id, input))
		)
	}

	@Implement(v1.operationsReport.publishFiling)
	@Header("Cache-Control", "private, no-store")
	publishFiling(@Session() session: UserSession) {
		return implement(v1.operationsReport.publishFiling).handler(({ input }) =>
			withHttpErrors(() => this.filingsService.publishFiling(session.user.id, input))
		)
	}
}
