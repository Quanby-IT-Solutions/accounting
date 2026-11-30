import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { BirTechnicalService } from "./bir-technical.service"

@Controller()
export class BirTechnicalController {
	constructor(private readonly service: BirTechnicalService) {}

	@Implement(v1.birTechnical.version)
	async version(@Session() session: UserSession) {
		return implement(v1.birTechnical.version).handler(async () =>
			this.service.version(session.user.id)
		)
	}

	@Implement(v1.birTechnical.listReleases)
	async listReleases(@Session() session: UserSession) {
		return implement(v1.birTechnical.listReleases).handler(async () =>
			this.service.listReleases(session.user.id)
		)
	}

	@Implement(v1.birTechnical.createRelease)
	async createRelease(@Session() session: UserSession) {
		return implement(v1.birTechnical.createRelease).handler(async ({ input }) =>
			this.service.createRelease(session.user.id, input)
		)
	}

	@Implement(v1.birTechnical.ownBillingReport)
	async ownBillingReport(@Session() session: UserSession) {
		return implement(v1.birTechnical.ownBillingReport).handler(async ({ input }) =>
			this.service.ownBillingReport(session.user.id, input.companyId)
		)
	}

	@Implement(v1.birTechnical.setOwnBilling)
	async setOwnBilling(@Session() session: UserSession) {
		return implement(v1.birTechnical.setOwnBilling).handler(async ({ input }) =>
			this.service.setOwnBilling(
				session.user.id,
				input.companyId,
				input.invoiceId,
				input.ownBilling
			)
		)
	}

	@Implement(v1.birTechnical.transitionExport)
	async transitionExport(@Session() session: UserSession) {
		return implement(v1.birTechnical.transitionExport).handler(async ({ input }) =>
			this.service.transitionExport(session.user.id, input.companyId)
		)
	}

	@Implement(v1.birTechnical.recovery)
	async recovery(@Session() session: UserSession) {
		return implement(v1.birTechnical.recovery).handler(async ({ input }) =>
			this.service.recovery(session.user.id, input.companyId)
		)
	}

	@Implement(v1.birTechnical.saveRecovery)
	async saveRecovery(@Session() session: UserSession) {
		return implement(v1.birTechnical.saveRecovery).handler(async ({ input }) =>
			this.service.saveRecovery(session.user.id, input)
		)
	}

	@Implement(v1.birTechnical.incidents)
	async incidents(@Session() session: UserSession) {
		return implement(v1.birTechnical.incidents).handler(async ({ input }) =>
			this.service.incidents(session.user.id, input.companyId)
		)
	}

	@Implement(v1.birTechnical.createIncident)
	async createIncident(@Session() session: UserSession) {
		return implement(v1.birTechnical.createIncident).handler(async ({ input }) =>
			this.service.createIncident(session.user.id, input)
		)
	}

	@Implement(v1.birTechnical.incidentCsv)
	async incidentCsv(@Session() session: UserSession) {
		return implement(v1.birTechnical.incidentCsv).handler(async ({ input }) =>
			this.service.incidentCsv(session.user.id, input.companyId)
		)
	}

	@Implement(v1.birTechnical.incidentPdf)
	async incidentPdf(@Session() session: UserSession) {
		return implement(v1.birTechnical.incidentPdf).handler(async ({ input }) =>
			this.service.incidentPdf(session.user.id, input.companyId)
		)
	}

	@Implement(v1.birTechnical.notices)
	async notices(@Session() session: UserSession) {
		return implement(v1.birTechnical.notices).handler(async () =>
			this.service.notices(session.user.id)
		)
	}

	@Implement(v1.birTechnical.createNotice)
	async createNotice(@Session() session: UserSession) {
		return implement(v1.birTechnical.createNotice).handler(async ({ input }) =>
			this.service.createNotice(session.user.id, input)
		)
	}

	@Implement(v1.birTechnical.supportSettings)
	async supportSettings(@Session() session: UserSession) {
		return implement(v1.birTechnical.supportSettings).handler(async () =>
			this.service.supportSettings(session.user.id)
		)
	}

	@Implement(v1.birTechnical.saveSupportSettings)
	async saveSupportSettings(@Session() session: UserSession) {
		return implement(v1.birTechnical.saveSupportSettings).handler(async ({ input }) =>
			this.service.saveSupportSettings(session.user.id, input)
		)
	}

	@Implement(v1.birTechnical.tickets)
	async tickets(@Session() session: UserSession) {
		return implement(v1.birTechnical.tickets).handler(async ({ input }) =>
			this.service.tickets(session.user.id, input.companyId)
		)
	}

	@Implement(v1.birTechnical.createTicket)
	async createTicket(@Session() session: UserSession) {
		return implement(v1.birTechnical.createTicket).handler(async ({ input }) =>
			this.service.createTicket(session.user.id, input)
		)
	}
}
