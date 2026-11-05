import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { CompanyBiService } from "./company-bi.service"

@Controller()
@RequireAnyPage("/accounting/bi-analytics")
export class CompanyBiController {
	constructor(private readonly service: CompanyBiService) {}

	@Implement(v1.companyBiDashboard.definition)
	async definition(@Session() session: UserSession) {
		return implement(v1.companyBiDashboard.definition).handler(() =>
			this.service.getDefinition(session.user.id)
		)
	}

	@Implement(v1.companyBiDashboard.saveDefinition)
	async saveDefinition(@Session() session: UserSession) {
		return implement(v1.companyBiDashboard.saveDefinition).handler(({ input }) =>
			this.service.saveDefinition(input, session.user.id)
		)
	}

	@Implement(v1.companyBiDashboard.data)
	async data(@Session() session: UserSession) {
		return implement(v1.companyBiDashboard.data).handler(({ input }) =>
			this.service.getData(input, session.user.id)
		)
	}

	@Implement(v1.companyBiDashboard.records)
	async records(@Session() session: UserSession) {
		return implement(v1.companyBiDashboard.records).handler(({ input }) =>
			this.service.getRecords(input, session.user.id)
		)
	}

	@Implement(v1.companyBiDashboard.export)
	async exportDashboard(@Session() session: UserSession) {
		return implement(v1.companyBiDashboard.export).handler(({ input }) =>
			this.service.exportDashboard(input, session.user.id)
		)
	}
}
