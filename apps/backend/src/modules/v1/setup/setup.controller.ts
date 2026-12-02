import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Param,
	Patch,
	Post,
	Query,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage, RequireSetupPage } from "@/common/security/require-any-page"

import { SetupService, type SaveSetupStepInput } from "./setup.service"

function requireInvoiceTaxModule(moduleKey: unknown) {
	if (moduleKey !== "tax") throw new BadRequestException("Invalid invoice setup module.")
}

@Controller({ path: "setup", version: "1" })
export class SetupController {
	constructor(private readonly service: SetupService) {}

	@Post("prepare-company-logo-upload")
	@RequireAnyPage("/accounting/company-profile")
	async prepareCompanyLogoUpload(@Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.prepareCompanyLogoUpload(session.user.id)
	}

	@Post("save-step")
	@RequireSetupPage("step")
	async saveStep(
		@Body()
		body: SaveSetupStepInput,
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		if (body?.step !== "company" && body?.step !== "tax")
			throw new BadRequestException("Invalid invoice setup step.")
		return this.service.saveStep(body, session.user.id)
	}

	@Post("initialize-records")
	@RequireSetupPage("module")
	async initializeRecords(
		@Body() body: { module: string } | null,
		@Session() session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		requireInvoiceTaxModule(body?.module)
		return this.service.initializeRecords("tax", session.user.id)
	}

	@Patch("records/:module/:id")
	@RequireSetupPage("module", "params")
	async updateRecord(
		@Param("module") moduleKey: string,
		@Param("id") id: string,
		@Body() draft: Record<string, unknown>,
		@Session() session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		requireInvoiceTaxModule(moduleKey)
		return this.service.updateRecord(moduleKey, Number(id), draft, session.user.id)
	}

	@Delete("records/:module/:id")
	@RequireSetupPage("module", "params")
	async deleteRecord(
		@Param("module") moduleKey: string,
		@Param("id") id: string,
		@Session() session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		requireInvoiceTaxModule(moduleKey)
		return this.service.deleteRecord(moduleKey, Number(id), session.user.id)
	}

	@Patch("records/:module/:id/status")
	@RequireSetupPage("module", "params")
	async updateRecordStatus(
		@Param("module") moduleKey: string,
		@Param("id") id: string,
		@Body() body: { status?: unknown } | null,
		@Session() session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		requireInvoiceTaxModule(moduleKey)
		return this.service.updateRecordStatus(moduleKey, Number(id), body?.status, session.user.id)
	}

	@Post("complete")
	@RequireAnyPage("/accounting/company-profile")
	async complete(
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.complete(session.user.id)
	}

	@Post("skip-step")
	@RequireAnyPage("/accounting/company-profile")
	async skipStep(@Body() body: { step?: unknown } | null, @Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.skipStep(body?.step, session.user.id)
	}

	@Post("finish-onboarding")
	@RequireAnyPage("/accounting/company-profile")
	async finishOnboarding(@Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.finishOnboarding(session.user.id)
	}

	@Get("module-records")
	async moduleRecords(
		@Query("module")
		moduleKey: string | undefined,
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		// Invoice company and tax setup still read existing posting account options.
		// Chart records are never accepted by the mutation endpoints above.
		if (
			moduleKey !== "company-profile" &&
			moduleKey !== "tax-configuration" &&
			moduleKey !== "chart-of-accounts"
		)
			throw new BadRequestException("Invalid invoice setup module.")
		return this.service.listModuleRecords(session.user.id, moduleKey)
	}

	@Get("state")
	async state(
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.getState(session.user.id)
	}
}
