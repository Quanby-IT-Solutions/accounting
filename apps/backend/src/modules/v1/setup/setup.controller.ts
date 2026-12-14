import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	ForbiddenException,
	Get,
	Param,
	Patch,
	Post,
	Query,
	Req,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import type { CurrentActor } from "@/common/security/actor-policy"
import {
	AuditPageDenial,
	recordPageDenial,
	type PageDenialAudit,
} from "@/common/security/audit-page-denial"
import { RequireAnyPage, RequireSetupPage } from "@/common/security/require-any-page"

import { SetupService, type SaveSetupStepInput } from "./setup.service"

// Setup progress mutations (WSP-3, G08): every refusal is audited, with the
// same 403 as before. The guard audits read-only and page-grant refusals; the
// administrator rule the service applies to skip and finish (`requireAdmin`)
// is checked first here so its refusal is audited too.
const SETUP_PROGRESS_AUDIT = { module: "setup", entityName: "Setup progress" }
// Company Profile saves (SET-1): same module, their own entity name.
const COMPANY_PROFILE_AUDIT = { module: "setup", entityName: "Company profile" }
// Tax configuration edits, archive and restore (SET-4): same module, their own
// entity name. Creates go through save-step (step "tax"), already marked.
const TAX_CONFIGURATION_AUDIT = { module: "setup", entityName: "Tax configuration" }
const SETUP_PROGRESS_PAGES = { routes: ["/accounting/company-profile"] as const }
type SetupRequest = { currentActor?: CurrentActor; method?: string; path?: string; url?: string }

export async function requireSetupAdministrator(
	request: SetupRequest | undefined,
	audit: PageDenialAudit = SETUP_PROGRESS_AUDIT
) {
	const actor = request?.currentActor
	if (actor && !actor.isAdmin) {
		await recordPageDenial(actor, SETUP_PROGRESS_PAGES, request, audit, "administrator_required")
		throw new ForbiddenException("Company administrator access is required for Company Profile.")
	}
}

function requireInvoiceTaxModule(moduleKey: unknown) {
	if (moduleKey !== "tax") throw new BadRequestException("Invalid invoice setup module.")
}

@Controller({ path: "setup", version: "1" })
export class SetupController {
	constructor(private readonly service: SetupService) {}

	@Post("prepare-company-logo-upload")
	@RequireAnyPage("/accounting/company-profile")
	@AuditPageDenial(COMPANY_PROFILE_AUDIT)
	async prepareCompanyLogoUpload(
		@Session() session: UserSession,
		@Req() request?: SetupRequest
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		// The service requires an administrator; audit that refusal too (SET-2).
		await requireSetupAdministrator(request, COMPANY_PROFILE_AUDIT)
		return this.service.prepareCompanyLogoUpload(session.user.id)
	}

	@Post("save-step")
	@RequireSetupPage("step")
	@AuditPageDenial(COMPANY_PROFILE_AUDIT)
	async saveStep(
		@Body()
		body: SaveSetupStepInput,
		@Session()
		session: UserSession,
		@Req() request?: SetupRequest
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		if (body?.step !== "company" && body?.step !== "tax")
			throw new BadRequestException("Invalid invoice setup step.")
		// The service requires an administrator for the company step only.
		if (body.step === "company") await requireSetupAdministrator(request, COMPANY_PROFILE_AUDIT)
		return this.service.saveStep(body, session.user.id)
	}

	@Post("initialize-records")
	@RequireSetupPage("module")
	// SET-14: the mobile preset audits its refusals like the other tax writes.
	@AuditPageDenial(TAX_CONFIGURATION_AUDIT)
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
	@AuditPageDenial(TAX_CONFIGURATION_AUDIT)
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
	@AuditPageDenial(TAX_CONFIGURATION_AUDIT)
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
	@AuditPageDenial(TAX_CONFIGURATION_AUDIT)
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
	@AuditPageDenial(SETUP_PROGRESS_AUDIT)
	async complete(
		@Session()
		session: UserSession
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		// No administrator rule here: the service lets any writer complete setup.
		return this.service.complete(session.user.id)
	}

	@Post("skip-step")
	@RequireAnyPage("/accounting/company-profile")
	@AuditPageDenial(SETUP_PROGRESS_AUDIT)
	async skipStep(
		@Body() body: { step?: unknown } | null,
		@Session() session: UserSession,
		@Req() request?: SetupRequest
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		await requireSetupAdministrator(request)
		return this.service.skipStep(body?.step, session.user.id)
	}

	@Post("finish-onboarding")
	@RequireAnyPage("/accounting/company-profile")
	@AuditPageDenial(SETUP_PROGRESS_AUDIT)
	async finishOnboarding(@Session() session: UserSession, @Req() request?: SetupRequest) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		await requireSetupAdministrator(request)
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
