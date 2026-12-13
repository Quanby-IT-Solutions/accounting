import {
	BadRequestException,
	Controller,
	Get,
	Header,
	Param,
	ParseIntPipe,
	Query,
	StreamableFile,
	Version,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { PlatformAdministration } from "@/common/security/platform-administration"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { GeneralLedgerService } from "../general-ledger/general-ledger.service"
import { TaxManagementService } from "./tax-management.service"

@RequireAnyPage("/accounting/tax-management")
@Controller()
export class TaxManagementController {
	constructor(
		private readonly service: TaxManagementService,
		private readonly generalLedger: GeneralLedgerService
	) {}

	@Get("tax-management/source-lines/:source/:lineId/voucher.pdf")
	@Version("1")
	@Header("Cache-Control", "private, no-store")
	async sourceVoucher(
		@Session() session: UserSession,
		@Param("source") source: string,
		@Param("lineId", ParseIntPipe) lineId: number,
		@Query("period") period: string
	) {
		if ((source !== "AP" && source !== "AR") || !Number.isSafeInteger(lineId) || lineId < 1)
			throw new BadRequestException("Select a valid tax source line.")
		const actorId = session.user.id
		const journalId = await this.service.sourceVoucherJournalId({ source, lineId, period }, actorId)
		return new StreamableFile(await this.generalLedger.journalVoucherPdf(journalId, actorId), {
			type: "application/pdf",
			disposition: `attachment; filename="journal-entry-voucher-${journalId}.pdf"`,
		})
	}

	@Implement(v1.taxManagement.sourceLines.list)
	async listSourceLines(@Session() session: UserSession) {
		return implement(v1.taxManagement.sourceLines.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listSourceLines(input, session.user.id))
		)
	}

	@Implement(v1.taxManagement.sourceLines.assign)
	async assignSourceLine(@Session() session: UserSession) {
		return implement(v1.taxManagement.sourceLines.assign).handler(async ({ input }) =>
			withHttpErrors(() => this.service.assignSourceLine(input, session.user.id))
		)
	}

	@Implement(v1.taxManagement.sourceLines.exportReconciliation)
	exportReconciliation(@Session() session: UserSession) {
		return implement(v1.taxManagement.sourceLines.exportReconciliation).handler(({ input }) =>
			withHttpErrors(() => this.service.exportReconciliation(input, session.user.id))
		)
	}

	@Implement(v1.taxManagement.taxTypes.list)
	async listTaxTypes() {
		return implement(v1.taxManagement.taxTypes.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listTaxTypes(input ?? {}))
		)
	}

	@Implement(v1.taxManagement.taxTypes.create)
	@PlatformAdministration()
	async createTaxType() {
		return implement(v1.taxManagement.taxTypes.create).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createTaxType(input))
		)
	}

	@Implement(v1.taxManagement.taxTypes.update)
	@PlatformAdministration()
	async updateTaxType() {
		return implement(v1.taxManagement.taxTypes.update).handler(async ({ input }) =>
			withHttpErrors(() => this.service.updateTaxType(input))
		)
	}

	@Implement(v1.taxManagement.taxTypes.delete)
	@PlatformAdministration()
	async deleteTaxType() {
		return implement(v1.taxManagement.taxTypes.delete).handler(async ({ input }) =>
			withHttpErrors(() => this.service.deleteTaxType(input.id))
		)
	}

	@Implement(v1.taxManagement.taxTemplates.list)
	async listTaxTemplates() {
		return implement(v1.taxManagement.taxTemplates.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listTaxTemplates(input ?? {}))
		)
	}

	@Implement(v1.taxManagement.taxTemplates.create)
	@PlatformAdministration()
	async createTaxTemplate() {
		return implement(v1.taxManagement.taxTemplates.create).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createTaxTemplate(input))
		)
	}

	@Implement(v1.taxManagement.taxTemplates.update)
	@PlatformAdministration()
	async updateTaxTemplate() {
		return implement(v1.taxManagement.taxTemplates.update).handler(async ({ input }) =>
			withHttpErrors(() => this.service.updateTaxTemplate(input))
		)
	}

	@Implement(v1.taxManagement.taxTemplates.delete)
	@PlatformAdministration()
	async deleteTaxTemplate() {
		return implement(v1.taxManagement.taxTemplates.delete).handler(async ({ input }) =>
			withHttpErrors(() => this.service.deleteTaxTemplate(input.id))
		)
	}

	@Implement(v1.taxManagement.taxComputations.list)
	async listTaxComputations(@Session() session: UserSession) {
		return implement(v1.taxManagement.taxComputations.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listTaxComputations(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.taxManagement.taxComputations.create)
	async createTaxComputation(@Session() session: UserSession) {
		return implement(v1.taxManagement.taxComputations.create).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createTaxComputation(input, session.user.id))
		)
	}

	@Implement(v1.taxManagement.taxComputations.setStatus)
	async setTaxComputationStatus(@Session() session: UserSession) {
		return implement(v1.taxManagement.taxComputations.setStatus).handler(async ({ input }) =>
			withHttpErrors(() => this.service.setTaxComputationStatus(input, session.user.id))
		)
	}

	@Implement(v1.taxManagement.taxComputations.amend)
	async amendTaxComputation(@Session() session: UserSession) {
		return implement(v1.taxManagement.taxComputations.amend).handler(async ({ input }) =>
			withHttpErrors(() => this.service.amendTaxComputation(input, session.user.id))
		)
	}

	@Implement(v1.taxManagement.taxComputations.export)
	async exportTaxComputations(@Session() session: UserSession) {
		return implement(v1.taxManagement.taxComputations.export).handler(async ({ input }) =>
			withHttpErrors(() => this.service.exportTaxComputations(input ?? {}, session.user.id))
		)
	}
}
