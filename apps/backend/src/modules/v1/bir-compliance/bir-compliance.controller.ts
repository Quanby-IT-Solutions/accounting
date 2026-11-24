import { Controller, HttpException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { AnnualWithholdingService } from "./annual-withholding.service"
import { BirComplianceService } from "./bir-compliance.service"
import { CreditableWithholdingService } from "./creditable-withholding.service"
import { EwtService } from "./expanded-witholding.service"
import { FinalWithholdingService } from "./final-withholding.service"
import { QuarterlyWithholdingService } from "./quarterly-withholding.service"

@Controller()
export class BirComplianceController {
	constructor(
		private readonly service: BirComplianceService,
		private readonly fwt: FinalWithholdingService,
		private readonly fq: QuarterlyWithholdingService,
		private readonly cwt: CreditableWithholdingService,
		private readonly af: AnnualWithholdingService,
		private readonly ewt: EwtService
	) {}

	@Implement(v1.birForms.ewtAutofill)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtAutofill(@Session() session: UserSession) {
		return implement(v1.birForms.ewtAutofill).handler(({ input }) =>
			this.run(() => this.cwt.autofill(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtSources)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtSources(@Session() session: UserSession) {
		return implement(v1.birForms.ewtSources).handler(({ input }) =>
			this.run(() => this.cwt.sources(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtBookLines)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtBookLines(@Session() session: UserSession) {
		return implement(v1.birForms.ewtBookLines).handler(({ input }) =>
			this.run(() => this.cwt.bookLines(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtPrefill)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtPrefill(@Session() session: UserSession) {
		return implement(v1.birForms.ewtPrefill).handler(({ input }) =>
			this.run(() => this.cwt.prefill(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtList)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtList(@Session() session: UserSession) {
		return implement(v1.birForms.ewtList).handler(({ input }) =>
			this.run(() => this.cwt.list(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtGet)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtGet(@Session() session: UserSession) {
		return implement(v1.birForms.ewtGet).handler(({ input }) =>
			this.run(() => this.cwt.get(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtSave)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtSave(@Session() session: UserSession) {
		return implement(v1.birForms.ewtSave).handler(({ input }) =>
			this.run(() => this.cwt.save(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtStatus)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtStatus(@Session() session: UserSession) {
		return implement(v1.birForms.ewtStatus).handler(({ input }) =>
			this.run(() => this.cwt.status(input, session.user.id))
		)
	}
	@Implement(v1.birForms.ewtOutput)
	@RequireAnyPage("/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases")
	async ewtOutput(@Session() session: UserSession) {
		return implement(v1.birForms.ewtOutput).handler(({ input }) =>
			this.run(() => this.cwt.output(input, session.user.id))
		)
	}

	@Implement(v1.birForms.afState)
	@RequireAnyPage("/accounting/bir-forms")
	async afState(@Session() session: UserSession) {
		return implement(v1.birForms.afState).handler(({ input }) =>
			this.run(() => this.af.state(input.year, session.user.id))
		)
	}

	@Implement(v1.birForms.fqState)
	@RequireAnyPage("/accounting/bir-forms")
	async fqState(@Session() session: UserSession) {
		return implement(v1.birForms.fqState).handler(({ input }) =>
			this.run(() => this.fq.state(input, session.user.id))
		)
	}
	@Implement(v1.birForms.fqReview)
	@RequireAnyPage("/accounting/bir-forms")
	async fqReview(@Session() session: UserSession) {
		return implement(v1.birForms.fqReview).handler(({ input }) =>
			this.run(() => this.fq.review(input, session.user.id))
		)
	}
	@Implement(v1.birForms.fwtState)
	@RequireAnyPage("/accounting/bir-forms")
	async fwtState(@Session() session: UserSession) {
		return implement(v1.birForms.fwtState).handler(({ input }) =>
			this.run(() => this.fwt.state(input.month, session.user.id))
		)
	}
	@Implement(v1.birForms.fwtRule)
	@RequireAnyPage("/accounting/bir-forms")
	async fwtRule(@Session() session: UserSession) {
		return implement(v1.birForms.fwtRule).handler(({ input }) =>
			this.run(() => this.fwt.addRule(input, session.user.id))
		)
	}
	@Implement(v1.birForms.fwtEvent)
	@RequireAnyPage("/accounting/bir-forms")
	async fwtEvent(@Session() session: UserSession) {
		return implement(v1.birForms.fwtEvent).handler(({ input }) =>
			this.run(() => this.fwt.addEvent(input, session.user.id))
		)
	}
	@Implement(v1.birForms.fwtRemittance)
	@RequireAnyPage("/accounting/bir-forms")
	async fwtRemittance(@Session() session: UserSession) {
		return implement(v1.birForms.fwtRemittance).handler(({ input }) =>
			this.run(() => this.fwt.addRemittance(input, session.user.id))
		)
	}

	private async run<T>(operation: () => Promise<T>): Promise<T> {
		try {
			return await operation()
		} catch (error) {
			if (error instanceof HttpException && error.getStatus() < 500) {
				const status = error.getStatus()
				const code =
					status === 404
						? "NOT_FOUND"
						: status === 403
							? "FORBIDDEN"
							: status === 409
								? "CONFLICT"
								: "BAD_REQUEST"
				throw new ORPCError(code, { message: error.message, cause: error })
			}
			throw error
		}
	}

	@Implement(v1.birReports.preview2550Q)
	async preview2550Q(@Session() session: UserSession) {
		return implement(v1.birReports.preview2550Q).handler(({ input }) =>
			this.run(() => this.service.preview2550Q(input, session.user.id))
		)
	}

	@Implement(v1.birReports.list)
	async listReports(@Session() session: UserSession) {
		return implement(v1.birReports.list).handler(({ input }) =>
			this.run(() => this.service.listReports(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.birReports.get)
	async getReport(@Session() session: UserSession) {
		return implement(v1.birReports.get).handler(({ input }) =>
			this.run(() => this.service.getReport(input.id, session.user.id))
		)
	}

	@Implement(v1.birReports.generate)
	@RequireAnyPage("/accounting/bir-forms")
	async generateReport(@Session() session: UserSession) {
		return implement(v1.birReports.generate).handler(({ input }) =>
			this.run(() => this.service.generateReport(input, session.user.id))
		)
	}

	@Implement(v1.birReports.setStatus)
	@RequireAnyPage("/accounting/bir-forms")
	async setReportStatus(@Session() session: UserSession) {
		return implement(v1.birReports.setStatus).handler(({ input }) =>
			this.run(() => this.service.setReportStatus(input, session.user.id))
		)
	}

	@Implement(v1.birReports.review)
	@RequireAnyPage("/accounting/bir-forms")
	async reviewReport(@Session() session: UserSession) {
		return implement(v1.birReports.review).handler(({ input }) =>
			this.run(() => this.service.reviewReport(input.id, session.user.id))
		)
	}

	@Implement(v1.birReports.finalize)
	@RequireAnyPage("/accounting/bir-forms")
	async finalizeReport(@Session() session: UserSession) {
		return implement(v1.birReports.finalize).handler(({ input }) =>
			this.run(() => this.service.finalizeReport(input.id, session.user.id))
		)
	}

	@Implement(v1.birReports.export)
	@RequireAnyPage("/accounting/bir-forms")
	async exportReport(@Session() session: UserSession) {
		return implement(v1.birReports.export).handler(({ input }) =>
			this.run(() => this.service.exportReport(input, session.user.id))
		)
	}

	@Implement(v1.birReports.recordOutput)
	@RequireAnyPage("/accounting/bir-forms")
	async recordReportOutput(@Session() session: UserSession) {
		return implement(v1.birReports.recordOutput).handler(({ input }) =>
			this.run(() => this.service.recordReportOutput(input, session.user.id))
		)
	}

	@Implement(v1.birForms.list)
	async listForms(@Session() session: UserSession) {
		return implement(v1.birForms.list).handler(({ input }) =>
			this.run(() => this.service.listForms(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.birForms.get)
	async getForm(@Session() session: UserSession) {
		return implement(v1.birForms.get).handler(({ input }) =>
			this.run(() => this.service.getForm(input.id, session.user.id))
		)
	}

	@Implement(v1.birForms.save)
	@RequireAnyPage("/accounting/bir-forms")
	async saveForm(@Session() session: UserSession) {
		return implement(v1.birForms.save).handler(({ input }) =>
			this.run(() => this.service.saveForm(input, session.user.id))
		)
	}

	@Implement(v1.birForms.prefill)
	@RequireAnyPage("/accounting/bir-forms")
	async prefillForm(@Session() session: UserSession) {
		return implement(v1.birForms.prefill).handler(({ input }) =>
			this.run(() => this.service.prefillForm(input, session.user.id))
		)
	}

	@Implement(v1.birForms.setStatus)
	@RequireAnyPage("/accounting/bir-forms")
	async setFormStatus(@Session() session: UserSession) {
		return implement(v1.birForms.setStatus).handler(({ input }) =>
			this.run(() => this.service.setFormStatus(input, session.user.id))
		)
	}

	@Implement(v1.birForms.delete)
	@RequireAnyPage("/accounting/bir-forms")
	async deleteForm(@Session() session: UserSession) {
		return implement(v1.birForms.delete).handler(({ input }) =>
			this.run(() => this.service.deleteForm(input, session.user.id))
		)
	}

	@Implement(v1.birForms.export)
	@RequireAnyPage("/accounting/bir-forms")
	async exportForm(@Session() session: UserSession) {
		return implement(v1.birForms.export).handler(({ input }) =>
			this.run(() => this.service.exportForm(input, session.user.id))
		)
	}

	@Implement(v1.birForms.preview0619E)
	@RequireAnyPage("/accounting/bir-forms")
	async preview0619E(@Session() session: UserSession) {
		return implement(v1.birForms.preview0619E).handler(({ input }) =>
			this.run(() => this.ewt.preview0619E(input, session.user.id))
		)
	}

	@Implement(v1.birForms.preview1601EQ)
	@RequireAnyPage("/accounting/bir-forms")
	async preview1601EQ(@Session() session: UserSession) {
		return implement(v1.birForms.preview1601EQ).handler(({ input }) =>
			this.run(() => this.ewt.preview1601EQ(input, session.user.id))
		)
	}

	@Implement(v1.birForms.preview1604E)
	@RequireAnyPage("/accounting/bir-forms")
	async preview1604E(@Session() session: UserSession) {
		return implement(v1.birForms.preview1604E).handler(({ input }) =>
			this.run(() => this.ewt.preview1604E(input, session.user.id))
		)
	}
}
