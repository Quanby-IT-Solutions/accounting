import {
	Body,
	ConflictException,
	Controller,
	ForbiddenException,
	Get,
	Header,
	HttpCode,
	Post,
	Req,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	type CurrentActor,
} from "@/common/security/actor-policy"
import {
	AuditPageDenial,
	recordPageDenial,
	type PageDenialAudit,
} from "@/common/security/audit-page-denial"
import { RequireAnyPage, type PageAccessRequirement } from "@/common/security/require-any-page"

import { OfflineService, OfflineWorkspaceMismatch } from "./offline"
import { OfflineAuditUserMismatch } from "./offline-audit-events"

const prepareAudit: PageDenialAudit = { module: "sales-invoice", entityName: "Offline preparation" }
const syncAudit: PageDenialAudit = { module: "sales-invoice", entityName: "Offline draft sync" }
const auditEventsAudit: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Offline draft audit trail",
}
const prepareRequirement = {
	routes: ["/accounting/sales-invoice"],
} as const satisfies PageAccessRequirement

@Controller({ path: "offline", version: "1" })
export class OfflineController {
	constructor(private readonly offline: OfflineService) {}

	@Get("context")
	@Header("Cache-Control", "private, no-store")
	context(@Session() session: UserSession) {
		return this.offline.context(session)
	}

	/**
	 * OFF-1 (mobile, additive): the same answer as `context`, for preparing a
	 * device. It needs write on `/accounting/sales-invoice` and a concrete
	 * branch. A missing grant or a read-only workspace answers 403 and is
	 * audited; "All branches" answers 409 with the reason. `context` itself is
	 * unchanged (the web keeps using it).
	 */
	@Get("prepare")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/sales-invoice")
	@AuditPageDenial(prepareAudit)
	async prepare(
		@Session() session: UserSession,
		@Req() request: { currentActor?: CurrentActor; method?: string; originalUrl?: string }
	) {
		const actor = request.currentActor
		if (actor && !isPlatformAdministrator(actor.id)) {
			if (actor.workspaceRole === "viewer") {
				await recordPageDenial(
					actor,
					prepareRequirement,
					request,
					prepareAudit,
					"read_only_workspace"
				)
				throw new ForbiddenException(
					"This client workspace is read-only, so offline capture can't be prepared."
				)
			}
			if (!canWriteCompanyAccounting(actor)) {
				await recordPageDenial(
					actor,
					prepareRequirement,
					request,
					prepareAudit,
					"read_only_company_access"
				)
				throw new ForbiddenException(
					"This account has read-only company access, so offline capture can't be prepared."
				)
			}
		}
		const context = await this.offline.context(session)
		if (context.branchId === null)
			throw new ConflictException(
				"Choose a branch before preparing offline capture. All branches can't issue invoices."
			)
		return context
	}

	/**
	 * OFF-2 (P15): a refused offline draft (no invoice page, or another
	 * company workspace) is audited; the answer is unchanged.
	 */
	@Post("sync")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	async sync(
		@Session() session: UserSession,
		@Body() body: unknown,
		@Req() request: { currentActor?: CurrentActor; method?: string; originalUrl?: string }
	) {
		try {
			return await this.offline.sync(session, body)
		} catch (error) {
			if (error instanceof ForbiddenException && request.currentActor)
				await recordPageDenial(
					request.currentActor,
					prepareRequirement,
					request,
					syncAudit,
					error instanceof OfflineWorkspaceMismatch ? "other_workspace" : "page_grant"
				)
			throw error
		}
	}

	/**
	 * RON-339 (additive): the offline draft events a phone recorded, written
	 * into `audit_logs` with the device time beside the server time. Same
	 * grant, company and branch scope as `sync`; a refusal is audited the same
	 * way (reason `other_workspace` for another company or another user).
	 */
	@Post("audit-events")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	async auditEvents(
		@Session() session: UserSession,
		@Body() body: unknown,
		@Req() request: { currentActor?: CurrentActor; method?: string; originalUrl?: string }
	) {
		try {
			return await this.offline.auditEvents(session, body)
		} catch (error) {
			if (error instanceof ForbiddenException && request.currentActor)
				await recordPageDenial(
					request.currentActor,
					prepareRequirement,
					request,
					auditEventsAudit,
					// Another user's events are another context (P03): audited as
					// another workspace, like a draft of another company.
					error instanceof OfflineWorkspaceMismatch || error instanceof OfflineAuditUserMismatch
						? "other_workspace"
						: "page_grant"
				)
			throw error
		}
	}
}
