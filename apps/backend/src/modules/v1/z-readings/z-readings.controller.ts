import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { SalesSummaryService } from "../sales-summary/sales-summary.service"
import { ZReadingsService } from "./z-readings.service"

@Controller()
@RequireAnyPage("/accounting/z-reading")
export class ZReadingsController {
	constructor(
		private readonly service: ZReadingsService,
		private readonly salesSummary: SalesSummaryService
	) {}

	@Implement(v1.zReadings.health)
	async health() {
		return implement(v1.zReadings.health).handler(async () => this.service.health())
	}

	@Implement(v1.zReadings.list)
	async list(@Session() session: UserSession) {
		return implement(v1.zReadings.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.zReadings.get)
	async get(@Session() session: UserSession) {
		return implement(v1.zReadings.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.zReadings.close)
	async close(@Session() session: UserSession) {
		return implement(v1.zReadings.close).handler(async ({ input }) =>
			this.service.close(input, session.user.id)
		)
	}

	@Implement(v1.zReadings.review)
	async review(@Session() session: UserSession) {
		return implement(v1.zReadings.review).handler(async ({ input }) =>
			this.service.review(input, session.user.id)
		)
	}

	@Implement(v1.zReadings.file)
	async file(@Session() session: UserSession) {
		return implement(v1.zReadings.file).handler(async ({ input }) =>
			this.service.file(input, session.user.id)
		)
	}

	@Implement(v1.zReadings.update)
	async update(@Session() session: UserSession) {
		return implement(v1.zReadings.update).handler(async ({ input }) =>
			this.service.update(input, session.user.id)
		)
	}

	@Implement(v1.zReadings.print)
	async print(@Session() session: UserSession) {
		return implement(v1.zReadings.print).handler(async ({ input }) =>
			this.service.print(input, session.user.id)
		)
	}

	@Implement(v1.zReadings.export)
	async export(@Session() session: UserSession) {
		return implement(v1.zReadings.export).handler(async ({ input }) =>
			this.service.export(input, session.user.id)
		)
	}

	@Implement(v1.zReadings.correct)
	async correct(@Session() session: UserSession) {
		return implement(v1.zReadings.correct).handler(async ({ input }) =>
			this.service.correct(input, session.user.id)
		)
	}

	@Implement(v1.zReadings.summary)
	async summary(@Session() session: UserSession) {
		return implement(v1.zReadings.summary).handler(async ({ input }) =>
			this.salesSummary.salesSummary(
				session.user.id,
				{ from: input.businessDate, to: input.businessDate },
				"read"
			)
		)
	}

	@Implement(v1.zReadings.generateSummary)
	async generateSummary(@Session() session: UserSession) {
		return implement(v1.zReadings.generateSummary).handler(async ({ input }) =>
			this.salesSummary.salesSummary(
				session.user.id,
				{ from: input.businessDate, to: input.businessDate },
				"write"
			)
		)
	}

	@Implement(v1.zReadings.summaryPdf)
	async summaryPdf(@Session() session: UserSession) {
		return implement(v1.zReadings.summaryPdf).handler(async ({ input }) =>
			this.salesSummary.salesSummaryPdf(session.user.id, {
				from: input.businessDate,
				to: input.businessDate,
				title: "Z Reading",
				fileName: `z-reading-${input.businessDate}.pdf`,
			})
		)
	}
}
