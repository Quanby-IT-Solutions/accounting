import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { AccountsReceivableService } from "./accounts-receivable.service"

@Controller()
@RequireAnyPage("/accounting/accounts-receivable")
export class AccountsReceivableController {
	constructor(private readonly service: AccountsReceivableService) {}
	@Implement(v1.arInvoices.list)
	async list(@Session() session: UserSession) {
		return implement(v1.arInvoices.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.list(input ?? {}, session?.user?.id))
		)
	}
	@Implement(v1.arInvoices.get)
	async get(@Session() session: UserSession) {
		return implement(v1.arInvoices.get).handler(async ({ input }) =>
			withHttpErrors(() => this.service.get(input.salesInvoiceId, session?.user?.id))
		)
	}
	@Implement(v1.arInvoices.agingSummary)
	async agingSummary(@Session() session: UserSession) {
		return implement(v1.arInvoices.agingSummary).handler(async ({ input }) =>
			withHttpErrors(() => this.service.getAgingReport(input ?? {}, session?.user?.id))
		)
	}
}
