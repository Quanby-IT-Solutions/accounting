import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { SalesSummaryService } from "../sales-summary/sales-summary.service"
import { XReadingsService } from "./x-readings.service"

@Controller()
@RequireAnyPage("/accounting/x-reading")
export class XReadingsController {
	constructor(
		private readonly service: XReadingsService,
		private readonly salesSummary: SalesSummaryService
	) {}

	@Implement(v1.xReadings.health)
	async health() {
		return implement(v1.xReadings.health).handler(async () => this.service.health())
	}

	@Implement(v1.xReadings.list)
	async list(@Session() session: UserSession) {
		return implement(v1.xReadings.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.xReadings.get)
	async get(@Session() session: UserSession) {
		return implement(v1.xReadings.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.xReadings.generate)
	async generate(@Session() session: UserSession) {
		return implement(v1.xReadings.generate).handler(async ({ input }) =>
			this.service.generate(input, session.user.id)
		)
	}

	@Implement(v1.xReadings.review)
	async review(@Session() session: UserSession) {
		return implement(v1.xReadings.review).handler(async ({ input }) =>
			this.service.review(input, session.user.id)
		)
	}

	@Implement(v1.xReadings.update)
	async update(@Session() session: UserSession) {
		return implement(v1.xReadings.update).handler(async ({ input }) =>
			this.service.update(input, session.user.id)
		)
	}

	@Implement(v1.xReadings.print)
	async print(@Session() session: UserSession) {
		return implement(v1.xReadings.print).handler(async ({ input }) =>
			this.service.print(input, session.user.id)
		)
	}

	@Implement(v1.xReadings.export)
	async export(@Session() session: UserSession) {
		return implement(v1.xReadings.export).handler(async ({ input }) =>
			this.service.export(input, session.user.id)
		)
	}

	@Implement(v1.xReadings.summary)
	async summary(@Session() session: UserSession) {
		return implement(v1.xReadings.summary).handler(async ({ input }) =>
			this.salesSummary.salesSummary(session.user.id, input, "read")
		)
	}

	@Implement(v1.xReadings.generateSummary)
	async generateSummary(@Session() session: UserSession) {
		return implement(v1.xReadings.generateSummary).handler(async ({ input }) =>
			this.salesSummary.salesSummary(session.user.id, input, "write")
		)
	}

	@Implement(v1.xReadings.summaryPdf)
	async summaryPdf(@Session() session: UserSession) {
		return implement(v1.xReadings.summaryPdf).handler(async ({ input }) =>
			this.salesSummary.salesSummaryPdf(session.user.id, {
				...input,
				title: "X Reading",
				fileName: `x-reading-${input.from}-${input.to}.pdf`,
			})
		)
	}
}
