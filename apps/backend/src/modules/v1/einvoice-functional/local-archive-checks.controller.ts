import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { LocalArchiveChecksService } from "./local-archive-checks.service"

@Controller()
export class LocalArchiveChecksController {
	constructor(private readonly service: LocalArchiveChecksService) {}

	/** RON-365: read-only, with the page grants of `BirEisController`. */
	@Implement(v1.einvoiceFunctional.localArchiveChecks)
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	@AuditPageDenial({ module: "offline-reconciliation", entityName: "Local archive checks" })
	localArchiveChecks(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.localArchiveChecks).handler(({ input }) =>
			withHttpErrors(() => this.service.list(input, session.user.id))
		)
	}
}
