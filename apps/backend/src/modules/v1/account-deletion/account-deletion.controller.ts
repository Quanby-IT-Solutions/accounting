import { Controller, ForbiddenException, Req } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import type { CurrentActor } from "@/common/security/actor-policy"
import { AuditPageDenial, recordPageDenial } from "@/common/security/audit-page-denial"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import {
	AccountDeletionCredentialsMismatch,
	AccountDeletionService,
} from "./account-deletion.service"

const deletionAudit = { module: "account", entityName: "Account deletion request" }

type DeletionRequest = {
	currentActor?: CurrentActor
	ip?: string
	socket?: { remoteAddress?: string }
	method?: string
	path?: string
	originalUrl?: string
}

@Controller()
export class AccountDeletionController {
	constructor(private readonly service: AccountDeletionService) {}

	/**
	 * ACC-5B: close the signed-in user's own login. A missing `/account` grant
	 * is refused (403) and audited by the guard; a wrong email or password is
	 * a 403 audited here, and changes nothing.
	 */
	@Implement(v1.accountDeletion.request)
	@RequireAnyPage("/account")
	@AuditPageDenial(deletionAudit)
	request(@Session() session: UserSession, @Req() request: DeletionRequest) {
		return implement(v1.accountDeletion.request).handler(async ({ input }) =>
			withHttpErrors(async () => {
				try {
					return await this.service.request(
						session?.user?.id,
						input,
						request.ip ?? request.socket?.remoteAddress ?? "unknown"
					)
				} catch (error) {
					if (error instanceof ForbiddenException && request.currentActor)
						await recordPageDenial(
							request.currentActor,
							{ routes: ["/account"] },
							request,
							deletionAudit,
							error instanceof AccountDeletionCredentialsMismatch
								? "credentials_mismatch"
								: "page_grant"
						)
					throw error
				}
			})
		)
	}
}
