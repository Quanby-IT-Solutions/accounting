import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { BirComplianceService } from "./bir-compliance.service"

@Controller()
export class BirComplianceController {
	constructor(private readonly service: BirComplianceService) {}

	@Implement(v1.birReports.preview2550Q)
	async preview2550Q(@Session() session: UserSession) {
		return implement(v1.birReports.preview2550Q).handler(({ input }) =>
			this.service.preview2550Q(input, session.user.id)
		)
	}

	@Implement(v1.birReports.list)
	async listReports(@Session() session: UserSession) {
		return implement(v1.birReports.list).handler(({ input }) =>
			this.service.listReports(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.birReports.get)
	async getReport(@Session() session: UserSession) {
		return implement(v1.birReports.get).handler(({ input }) =>
			this.service.getReport(input.id, session.user.id)
		)
	}

	@Implement(v1.birReports.generate)
	async generateReport(@Session() session: UserSession) {
		return implement(v1.birReports.generate).handler(({ input }) =>
			this.service.generateReport(input, session.user.id)
		)
	}

	@Implement(v1.birReports.setStatus)
	async setReportStatus(@Session() session: UserSession) {
		return implement(v1.birReports.setStatus).handler(({ input }) =>
			this.service.setReportStatus(input, session.user.id)
		)
	}

	@Implement(v1.birReports.review)
	async reviewReport(@Session() session: UserSession) {
		return implement(v1.birReports.review).handler(({ input }) =>
			this.service.reviewReport(input.id, session.user.id)
		)
	}

	@Implement(v1.birReports.finalize)
	async finalizeReport(@Session() session: UserSession) {
		return implement(v1.birReports.finalize).handler(({ input }) =>
			this.service.finalizeReport(input.id, session.user.id)
		)
	}

	@Implement(v1.birReports.export)
	async exportReport(@Session() session: UserSession) {
		return implement(v1.birReports.export).handler(({ input }) =>
			this.service.exportReport(input, session.user.id)
		)
	}

	@Implement(v1.birReports.recordOutput)
	async recordReportOutput(@Session() session: UserSession) {
		return implement(v1.birReports.recordOutput).handler(({ input }) =>
			this.service.recordReportOutput(input, session.user.id)
		)
	}

	@Implement(v1.birForms.list)
	async listForms(@Session() session: UserSession) {
		return implement(v1.birForms.list).handler(({ input }) =>
			this.service.listForms(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.birForms.get)
	async getForm(@Session() session: UserSession) {
		return implement(v1.birForms.get).handler(({ input }) =>
			this.service.getForm(input.id, session.user.id)
		)
	}

	@Implement(v1.birForms.save)
	async saveForm(@Session() session: UserSession) {
		return implement(v1.birForms.save).handler(({ input }) =>
			this.service.saveForm(input, session.user.id)
		)
	}

	@Implement(v1.birForms.prefill)
	async prefillForm(@Session() session: UserSession) {
		return implement(v1.birForms.prefill).handler(({ input }) =>
			this.service.prefillForm(input, session.user.id)
		)
	}

	@Implement(v1.birForms.setStatus)
	async setFormStatus(@Session() session: UserSession) {
		return implement(v1.birForms.setStatus).handler(({ input }) =>
			this.service.setFormStatus(input, session.user.id)
		)
	}

	@Implement(v1.birForms.export)
	async exportForm(@Session() session: UserSession) {
		return implement(v1.birForms.export).handler(({ input }) =>
			this.service.exportForm(input, session.user.id)
		)
	}
}
