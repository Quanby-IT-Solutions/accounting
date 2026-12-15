import { Controller, ForbiddenException, Header, Req } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { isCompanyAdministrator, type CurrentActor } from "@/common/security/actor-policy"
import { AuditPageDenial, recordPageDenial } from "@/common/security/audit-page-denial"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { OFFLINE_AUDIT_TRAIL_DENIAL } from "./offline-audit-trail-kinds"
import {
	OFFLINE_AUDIT_TRAIL_ADMIN_MESSAGE,
	OfflineAuditTrailService,
} from "./offline-audit-trail.service"

/** The page the guard checks; a company administrator always holds it. */
export const OFFLINE_AUDIT_TRAIL_PAGES = { routes: ["/accounting/offline-reconciliation"] as const }

export type OfflineAuditTrailRequest = {
	currentActor?: CurrentActor
	method?: string
	path?: string
	url?: string
}

/**
 * The administrator rule, checked before the handler so its refusal is
 * audited (P15) with the same 403. The guard already audits a page-grant
 * refusal of this marked controller.
 */
export async function requireOfflineAuditTrailAdministrator(
	request: OfflineAuditTrailRequest | undefined
) {
	const actor = request?.currentActor
	if (!actor || isCompanyAdministrator(actor)) return
	await recordPageDenial(
		actor,
		OFFLINE_AUDIT_TRAIL_PAGES,
		request,
		OFFLINE_AUDIT_TRAIL_DENIAL,
		"administrator_required"
	)
	throw new ForbiddenException(OFFLINE_AUDIT_TRAIL_ADMIN_MESSAGE)
}

/**
 * RON-357: the offline and numbering audit trail, read-only and for company
 * administrators only. There is deliberately no write, void, retire or
 * release route: an administrator cannot void an invoice number here.
 */
@Controller()
@RequireAnyPage(...OFFLINE_AUDIT_TRAIL_PAGES.routes)
@AuditPageDenial(OFFLINE_AUDIT_TRAIL_DENIAL)
export class OfflineAuditTrailController {
	constructor(private readonly service: OfflineAuditTrailService) {}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.offlineAuditTrail.list)
	async list(@Session() session: UserSession, @Req() request?: OfflineAuditTrailRequest) {
		await requireOfflineAuditTrailAdministrator(request)
		return implement(v1.offlineAuditTrail.list).handler(({ input }) =>
			withHttpErrors(() => this.service.list(session.user.id, input))
		)
	}
}
