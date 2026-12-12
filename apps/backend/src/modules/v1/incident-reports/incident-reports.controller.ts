import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { IncidentReportsService } from "./incident-reports.service"

@Controller()
@PlatformAdministration()
export class IncidentReportsController {
	constructor(private readonly service: IncidentReportsService) {}

	@Implement(v1.incidentReports.signals)
	@Header("Cache-Control", "private, no-store")
	signals(@Session() session: UserSession) {
		return implement(v1.incidentReports.signals).handler(({ input }) =>
			withHttpErrors(() => this.service.signals(session.user.id, input))
		)
	}

	@Implement(v1.incidentReports.list)
	@Header("Cache-Control", "private, no-store")
	list(@Session() session: UserSession) {
		return implement(v1.incidentReports.list).handler(({ input }) =>
			withHttpErrors(() => this.service.list(session.user.id, input))
		)
	}

	@Implement(v1.incidentReports.create)
	create(@Session() session: UserSession) {
		return implement(v1.incidentReports.create).handler(({ input }) =>
			withHttpErrors(() => this.service.create(session.user.id, input))
		)
	}

	@Implement(v1.incidentReports.progress)
	progress(@Session() session: UserSession) {
		return implement(v1.incidentReports.progress).handler(({ input }) =>
			withHttpErrors(() => this.service.progress(session.user.id, input))
		)
	}

	@Implement(v1.incidentReports.resolve)
	resolve(@Session() session: UserSession) {
		return implement(v1.incidentReports.resolve).handler(({ input }) =>
			withHttpErrors(() => this.service.resolve(session.user.id, input))
		)
	}
}
